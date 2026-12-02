import assert from 'node:assert/strict';
import test from 'node:test';
import readPlan from '../../api/read-plan.js';
import generateSpace from '../../api/generate-space.js';
import {setQuotaBackend} from '../../server/design-quota.js';
import {houseAAnalysis} from '../../prototype/fast-route/test/fixtures/plan/house-a.mjs';

const hostname = 'design.example.test';
const shots = Array.from({length:7}, (_, index) => ({
  media:'image/jpeg',data:Buffer.from([255,216,255,index,255,217]).toString('base64'),
}));
const photo = {room:'客廳',floorMaterial:'木紋地板',wallMaterial:'白漆面牆',observations:['窗邊有座位'],
  windowType:null,largeFurniture:[],confidence:{room:'high',floorMaterial:'high',wallMaterial:'medium'}};
const dimensions = {length_m:4.51,width_m:3.77,basis:'door',sources:[3,1]};
const sameRoom = {scene:'same-room',photo,estimate:dimensions};

async function submit(body, origin = 'https://' + hostname, {host = hostname, headers = {}, socket, handler = readPlan} = {}) {
  let data;
  const response = {setHeader() {},end(value) {data = JSON.parse(value);}};
  await handler({method:'POST',headers:{host,origin,...headers},socket,body},response);
  return {status:response.statusCode,data};
}

function model(t, answers, {quota = 'allowed', provider = 'openai'} = {}) {
  const env = Object.fromEntries(['OPENAI_API_KEY','OPENAI_BASE_URL','ANTHROPIC_API_KEY','ANTHROPIC_BASE_URL','VERCEL','VERCEL_ENV']
    .map(key => [key,process.env[key]]));
  const base = 'https://model.example.test';
  const openai = provider === 'openai';
  process.env.VERCEL_ENV = 'production';
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  process.env[openai ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'] = 'offline-fixture-key';
  process.env[openai ? 'OPENAI_BASE_URL' : 'ANTHROPIC_BASE_URL'] = base + (openai ? '/v1' : '');
  let reservations = 0;
  setQuotaBackend(() => { reservations++; return quota; });
  t.after(() => {
    setQuotaBackend(null);
    for (const [key,value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const calls = [];
  t.mock.method(globalThis,'fetch', async (request, init) => {
    const url = new URL(String(request.url ?? request));
    assert.equal(url.origin,base);
    assert.equal(url.pathname,openai ? '/v1/responses' : '/v1/messages');
    calls.push(JSON.parse(init.body));
    assert.ok(answers.length);
    const answer = answers.shift();
    if (answer instanceof Response) return answer;
    return Response.json({status:'completed',output:[],output_text:JSON.stringify(answer)});
  });
  return {calls,reservations:() => reservations};
}

const album = photos => ({mode:'room-photos',photos});

test('an album is read in one vision request, with one rounded, source-linked estimate', async t => {
  const {calls} = model(t,[sameRoom,sameRoom]);
  for (const count of [3,6]) {
    const files = shots.slice(0,count);
    const result = await submit(album(files));
    assert.equal(result.status,200);
    assert.equal(result.data.photo.room,'客廳');
    assert.equal(result.data.photo.floorMaterial,'木紋地板');
    assert.deepEqual(result.data.estimate,{lengthM:4.5,widthM:3.8,basis:'參考照片中的門',sources:[1,3]});
    const call = calls.at(-1);
    assert.equal(call.store,false);
    assert.equal(call.text.format.name,'room_photos');
    assert.deepEqual(call.input[0].content.filter(item => item.type === 'input_image').map(item => item.image_url),
      files.map(file => 'data:image/jpeg;base64,' + file.data));
  }
  assert.equal(calls.length,2);
});

test('unrelated photos give no estimate, and poor scale still leaves usable visual observations', async t => {
  model(t,[{...sameRoom,scene:'other'}, {...sameRoom,estimate:null},
    {...sameRoom,estimate:{...dimensions,sources:[1,1]}},
    {...sameRoom,estimate:{...dimensions,sources:[1,4]}},
    {...sameRoom,estimate:{...dimensions,length_m:150}}]);
  assert.deepEqual(await submit(album(shots.slice(0,3))),{status:200,data:{error:'notplan'}});
  for (let index = 0; index < 4; index++) {
    const result = await submit(album(shots.slice(0,3)));
    assert.equal(result.data.estimate,null);
    assert.deepEqual(result.data.photo.observations,['窗邊有座位']);
  }
});

test('album validation and quota failures do not call the vision service', async t => {
  const {calls,reservations} = model(t,[],{quota:'unavailable'});
  for (const files of [shots.slice(0,2), shots, [shots[0],shots[0],shots[1]],
    [shots[0],shots[1],{...shots[2],media:'application/pdf'}]]) {
    assert.equal((await submit(album(files))).status,400);
  }
  assert.equal((await submit(album([shots[0],shots[1],{...shots[2],data:'/9j/' + 'A'.repeat(350_000)}]))).status,413);
  assert.equal((await submit(album(shots.slice(0,3)),'https://unrelated.example.test')).status,403);
  assert.equal((await submit(album(shots.slice(0,3)),null)).status,403);
  assert.equal((await submit(album(shots.slice(0,3)))).status,503);
  assert.equal(calls.length,0);
  assert.equal(reservations(),1);
});

test('album dimensions keep their named axes through generation when one axis is measured', async t => {
  const room = {id:'living',name:'客廳',kind:'客廳'};
  const {calls} = model(t,[{...sameRoom,estimate:{...dimensions,length_m:3.2,width_m:5.1}},
    {rooms:[{...room,x:0,z:0,w:3.2,d:3.2,h:2.8}],doors:[],finishes:[],notes:[]}]);
  const estimated = await submit(album(shots.slice(0,3)));
  assert.deepEqual([estimated.data.estimate.lengthM,estimated.data.estimate.widthM],[3.2,5.1]);
  const design = await submit({step:'generate',styleIndex:0,brief:{scope:'room',summary:'客廳',rooms:[room]},
    conditions:{rooms:[{...room,w:3.2}],sizeHints:[{id:room.id,d:estimated.data.estimate.widthM}]}},
  undefined,{handler:generateSpace});
  assert.equal(design.status,200);
  assert.deepEqual(JSON.parse(calls[1].input).sizeHints,[{id:room.id,d:5.1}]);
  assert.deepEqual(design.data.homeModel.rooms[0].polygon[2],[3.2,5.1]);
  assert.deepEqual(design.data.homeModel.rooms[0].dimensions,{w:'stated',d:'estimated',h:'estimated'});
});

test('hosted and local album requests must match the full origin before reserving quota', async t => {
  const {calls,reservations} = model(t,[sameRoom,sameRoom]);
  const body = album(shots.slice(0,3));
  assert.equal((await submit(body,'http://' + hostname)).status,403);
  assert.equal((await submit(body,'https://' + hostname + ':8443')).status,403);
  assert.equal((await submit(body,'https://' + hostname,{headers:{'sec-fetch-site':'same-site'}})).status,403);
  assert.equal(reservations(),0);
  assert.equal((await submit(body,'https://' + hostname,{headers:{'sec-fetch-site':'same-origin'}})).status,200);
  process.env.VERCEL_ENV = 'development';
  process.env.VERCEL = '1';
  const host = '127.0.0.1:3189';
  assert.equal((await submit(body,'https://' + host,{host})).status,403);
  assert.equal((await submit(body,'http://' + host,{host})).status,200);
  assert.equal(calls.length,2);
  assert.equal(reservations(),2);
});

test('the album limit uses decoded bytes even with Base64 padding', async t => {
  const {calls} = model(t,[sameRoom,sameRoom]);
  for (const [bytes,status] of [[255_999,200],[256_000,200],[256_001,413]]) {
    const jpeg = Buffer.alloc(bytes);
    jpeg.set([255,216,255]);
    const file = {media:'image/jpeg',data:jpeg.toString('base64')};
    assert.equal((await submit(album([file,...shots.slice(1,3)]))).status,status);
  }
  assert.equal(calls.length,2);
});

test('each album reserves quota for a single provider attempt when a service is temporarily unavailable', async t => {
  for (const provider of ['openai','anthropic']) await t.test(provider,async subtest => {
    const unavailable = () => Response.json({error:{message:'temporarily unavailable'}},{status:503,headers:{'retry-after-ms':'1'}});
    const {calls,reservations} = model(subtest,[unavailable(),unavailable(),unavailable()],{provider});
    assert.deepEqual(await submit(album(shots.slice(0,3))),{status:502,data:{error:'busy'}});
    assert.equal(reservations(),1);
    assert.equal(calls.length,1);
  });
});

test('the existing plan and single-photo endpoints keep their existing response formats', async t => {
  const {calls} = model(t,[houseAAnalysis,{is_floor_plan:false,rooms:[],photo}],{quota:'unavailable'});
  const plan = await submit(shots[0]);
  assert.equal(plan.status,200);
  assert.equal(plan.data.homeModel.source.kind,'plan');
  const single = await submit({...shots[0],allowPhoto:true});
  assert.equal(single.status,200);
  assert.equal(single.data.photo.room,'客廳');
  assert.equal(single.data.estimate,undefined);
  assert.deepEqual(calls.map(call => call.text.format.name),['floor_plan','floor_plan']);
});
