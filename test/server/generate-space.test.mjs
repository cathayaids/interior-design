import assert from 'node:assert/strict';
import test from 'node:test';
import generateSpace from '../../api/generate-space.js';
import { planResponseFromAnalysis } from '../../prototype/fast-route/lib/plan.js';
import { houseAAnalysis } from '../../prototype/fast-route/test/fixtures/plan/house-a.mjs';

const host = 'design.example.test';
const quotaURL = 'https://quota.example.test/';
const modelURL = 'https://model.example.test/v1/responses';
const incomplete = {status:'incomplete',output:[]};
const completed = answer => ({status:'completed',output:[],output_text:JSON.stringify(answer)});

function requestFixture() {
  const {homeModel} = planResponseFromAnalysis(houseAAnalysis);
  const {id,name,type:kind} = homeModel.rooms.find(room => room.type === '書房');
  const room = {id,name,kind};
  return {
    step:'generate',
    styleIndex:0,
    brief:{scope:'room',summary:'想改造書房',rooms:[room],requiredDoors:[],needs:[],questions:[]},
    conditions:{homeModel,rooms:[room]},
  };
}

function mockProviders(t, {modelReplies = [], quotaReplies = [], redis = 'shared'} = {}) {
  const env = {
    VERCEL_ENV:'production',
    OPENAI_API_KEY:'offline-fixture-key',
    OPENAI_BASE_URL:'https://model.example.test/v1',
    DATABASE_URL:undefined,
    UPSTASH_REDIS_REST_URL:redis === 'missing' ? undefined : quotaURL,
    UPSTASH_REDIS_REST_TOKEN:redis === 'shared' ? 'offline-fixture-token' : undefined,
  };
  const before = Object.fromEntries(Object.keys(env).map(key => [key,process.env[key]]));
  const setEnvs = values => {
    for (const [key,value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  setEnvs(env);
  t.after(() => setEnvs(before));

  const calls = [];
  t.mock.method(globalThis,'fetch', async (request, init) => {
    const url = String(request.url ?? request);
    if (url === quotaURL) {
      const key = JSON.parse(init.body)[3];
      calls.push({provider:'quota',key});
      return Response.json({result:quotaReplies.shift() ?? 1});
    }
    assert.equal(url,modelURL);
    const body = JSON.parse(init.body);
    calls.push({provider:'model',input:JSON.parse(body.input)});
    assert.ok(modelReplies.length, 'a paid model request must have an expected reply');
    return Response.json(modelReplies.shift());
  });
  return calls;
}

async function submit(body) {
  let data;
  const response = {setHeader() {}, end(value) { data = JSON.parse(value); }};
  await generateSpace({method:'POST',headers:{host,origin:'https://' + host,'sec-fetch-site':'same-origin'},body},response);
  return {status:response.statusCode,data};
}

test('measured plan retries an incomplete answer and returns the exact plan on success', async t => {
  const body = requestFixture();
  body.brief.scope = 'home';
  body.brief.rooms.push({id:'old-master',name:'舊需求的主臥',kind:'臥室'});
  const room = body.conditions.rooms[0];
  body.conditions.sizeHints = [{id:room.id,w:6.7,d:5.6}];
  const original = structuredClone(body);
  const calls = mockProviders(t,{modelReplies:[incomplete,completed({
    rooms:[],doors:[],notes:['保留原圖隔間。'],finishes:[{id:room.id,palette:'sage',floor:'style',desk:'side'}],
  })]});

  const result = await submit(body);
  assert.equal(result.status,200);
  assert.deepEqual(result.data.homeModel,original.conditions.homeModel);
  assert.deepEqual(result.data.rooms.map(room => room.id),[room.id]);
  assert.equal(result.data.rooms[0].finishes.palette,'sage');
  assert.deepEqual(result.data.notes,['保留原圖隔間。']);
  assert.deepEqual(body,original);
  assert.deepEqual(calls.map(call => call.provider),['quota','model','quota','model']);
  assert.equal(calls[1].input.confirmedPlan,true);
  assert.equal(calls[1].input.homeModel,undefined);
  assert.equal(calls[1].input.brief,undefined, '原始文字房間名單不會跟著已測平面圖送入模型');
  assert.equal(calls[1].input.sizeHints,undefined, '暫估尺寸不會傳入已測平面圖案');
  assert.deepEqual(calls[1].input.rooms.map(item => item.id),[room.id]);
  assert.equal(calls[1].input.validationFeedback,undefined);
  assert.match(calls[3].input.validationFeedback,/incomplete/);
});

test('C2 estimates affect the compiled geometry while confirmed axes retain priority', async t => {
  const room = {id:'living',name:'客廳',kind:'客廳'};
  const body = {step:'generate',styleIndex:0,
    brief:{scope:'room',summary:'想設計客廳',rooms:[room]},
    conditions:{rooms:[room]}};
  const sameModelAnswer = completed({rooms:[{...room,x:0,z:0,w:5.6,d:4.7,h:2.8}],doors:[],finishes:[],notes:[]});
  const calls = mockProviders(t,{modelReplies:[sameModelAnswer,sameModelAnswer,sameModelAnswer]});
  for (const [w,d] of [[4.5,3.8],[6.7,5.6]]) {
    body.conditions.sizeHints = [{id:room.id,w,d},{id:'unrelated',w:55}];
    const result = await submit(body);
    assert.equal(result.status,200);
    assert.deepEqual(result.data.homeModel.rooms[0].polygon,[[0,0],[w,0],[w,d],[0,d]]);
    assert.deepEqual(result.data.homeModel.rooms[0].dimensions,{w:'estimated',d:'estimated',h:'estimated'});
  }
  const modelCalls = calls.filter(call => call.provider === 'model');
  assert.deepEqual(modelCalls.map(call => call.input.sizeHints),[[{id:room.id,w:4.5,d:3.8}],[{id:room.id,w:6.7,d:5.6}]]);
  assert.ok(modelCalls.every(call => !Object.hasOwn(call.input.rooms[0],'w') && !Object.hasOwn(call.input.rooms[0],'d')));

  body.conditions.rooms[0] = {...room,d:3.2};
  const mixed = await submit(body);
  assert.equal(mixed.status,200);
  assert.deepEqual(mixed.data.homeModel.rooms[0].polygon[2],[6.7,3.2]);
  assert.deepEqual(mixed.data.homeModel.rooms[0].dimensions,{w:'estimated',d:'stated',h:'estimated'});
  assert.deepEqual(calls.at(-1).input.sizeHints,[{id:room.id,w:6.7}]);
});

test('C2 estimate may be dropped if it cannot coexist with a confirmed axis and area target', async t => {
  const room = {id:'living',name:'客廳',kind:'客廳'};
  const body = {step:'generate',styleIndex:0,
    brief:{scope:'room',summary:'想設計客廳',rooms:[room]},
    conditions:{rooms:[{...room,d:2}],areaPing:20,sizeHints:[{id:room.id,w:4.5}]}};
  const largeEnough = completed({rooms:[{...room,x:0,z:0,w:33,d:2,h:2.8}],doors:[],finishes:[],notes:[]});
  const calls = mockProviders(t,{modelReplies:[largeEnough]});
  const result = await submit(body);
  assert.equal(result.status,200);
  assert.equal(result.data.rooms[0].d,2);
  assert.ok(result.data.rooms[0].w * 2 / 3.3058 >= 16);
  assert.equal(calls.filter(call => call.provider === 'model').length,1);
});

test('a suggested ceiling height guides the draft but only an adopted height is locked', async t => {
  const room = {id:'study',name:'書房',kind:'書房'};
  const body = {step:'generate',phase:'draft',styleIndex:0,idea:'書房天花板高約三公尺',
    brief:{scope:'room',summary:'設計書房',rooms:[room]},
    conditions:{rooms:[room],sizeHints:[{id:room.id,h:3}]}};
  const answer = completed({rooms:[{...room,x:0,z:0,w:4,d:3,h:2.8}],doors:[],finishes:[],notes:[]});
  const calls = mockProviders(t,{modelReplies:[answer,answer]});

  const draft = await submit(body);
  assert.equal(draft.status,200);
  assert.equal(draft.data.rooms[0].h,3);
  assert.equal(draft.data.homeModel.rooms[0].dimensions.h,'estimated');
  assert.deepEqual(calls[1].input.sizeHints,[{id:room.id,h:3}]);
  assert.equal(calls[1].input.rooms[0].h,undefined);

  body.phase = 'confirmed';
  body.conditions.rooms = [{...room,h:3}];
  const confirmed = await submit(body);
  assert.equal(confirmed.status,200);
  assert.equal(confirmed.data.rooms[0].h,3);
  assert.equal(confirmed.data.homeModel.rooms[0].dimensions.h,'stated');
  assert.equal(calls[3].input.sizeHints,undefined);
});

test('two incomplete replies yield an error without reporting a generated design', async t => {
  const body = requestFixture();
  const original = structuredClone(body);
  const calls = mockProviders(t,{modelReplies:[incomplete,incomplete]});

  assert.deepEqual(await submit(body),{status:502,data:{error:'unavailable'}});
  assert.deepEqual(body,original);
  assert.deepEqual(calls.map(call => call.provider),['quota','model','quota','model']);
});

test('a measured plan selection does not apply the old request for a different room', async t => {
  const body = requestFixture();
  const {id,name,type:kind} = body.conditions.homeModel.rooms.find(room => room.type === '客廳');
  body.idea = '只有書房要收納牆';
  body.conditions.rooms = [{id,name,kind}];
  body.conditions.preferences = ['書房需要收納牆','養寵物'];
  const calls = mockProviders(t,{modelReplies:[completed({rooms:[],doors:[],notes:[],
    finishes:[{id,palette:'style',floor:'style',desk:'none',storageWall:false}]})]});
  const result = await submit(body);
  assert.equal(result.status,200);
  assert.equal(calls[1].input.idea,undefined);
  assert.deepEqual(calls[1].input.preferences,['養寵物']);
  assert.equal(result.data.rooms[0].finishes.storageWall,false);
});

test('generation never calls the model when production has no shared quota configuration', async t => {
  const body = requestFixture();
  for (const redis of ['missing','partial']) {
    await t.test(redis, async subtest => {
      const calls = mockProviders(subtest,{redis});
      assert.deepEqual(await submit(body),{status:503,data:{error:'unavailable'}});
      assert.deepEqual(calls,[]);
    });
  }
});

test('production reserves a separate quota entry before retrying, and stops when it is full', async t => {
  const calls = mockProviders(t,{modelReplies:[incomplete],quotaReplies:[1,0]});
  assert.deepEqual(await submit(requestFixture()),{status:429,data:{error:'busy'}});
  assert.deepEqual(calls.map(call => call.provider),['quota','model','quota']);
  assert.equal(calls[0].key,calls[2].key);
});
