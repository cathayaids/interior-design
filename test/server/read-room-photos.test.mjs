import assert from 'node:assert/strict';
import test from 'node:test';
import readPlan from '../../api/read-plan.js';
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

async function submit(body, origin = 'https://' + hostname) {
  let data;
  const response = {setHeader() {},end(value) {data = JSON.parse(value);}};
  await readPlan({method:'POST',headers:{host:hostname,origin},body},response);
  return {status:response.statusCode,data};
}

function model(t, answers, quota = 'allowed') {
  const env = {OPENAI_API_KEY:process.env.OPENAI_API_KEY,OPENAI_BASE_URL:process.env.OPENAI_BASE_URL};
  process.env.OPENAI_API_KEY = 'offline-fixture-key';
  process.env.OPENAI_BASE_URL = 'https://model.example.test/v1';
  setQuotaBackend(() => quota);
  t.after(() => {
    setQuotaBackend(null);
    for (const [key,value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const calls = [];
  t.mock.method(globalThis,'fetch', async (request, init) => {
    assert.equal(String(request.url ?? request),'https://model.example.test/v1/responses');
    calls.push(JSON.parse(init.body));
    assert.ok(answers.length);
    return Response.json({status:'completed',output:[],output_text:JSON.stringify(answers.shift())});
  });
  return calls;
}

const album = photos => ({mode:'room-photos',photos});

test('an album is read in one vision request, with one rounded, source-linked estimate', async t => {
  const calls = model(t,[sameRoom,sameRoom]);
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
  const calls = model(t,[],'unavailable');
  for (const files of [shots.slice(0,2), shots, [shots[0],shots[0],shots[1]],
    [shots[0],shots[1],{...shots[2],media:'application/pdf'}]]) {
    assert.equal((await submit(album(files))).status,400);
  }
  assert.equal((await submit(album([shots[0],shots[1],{...shots[2],data:'/9j/' + 'A'.repeat(350_000)}]))).status,413);
  assert.equal((await submit(album(shots.slice(0,3)),'https://unrelated.example.test')).status,403);
  assert.equal((await submit(album(shots.slice(0,3)),null)).status,403);
  assert.equal((await submit(album(shots.slice(0,3)))).status,503);
  assert.equal(calls.length,0);
});

test('the existing plan and single-photo endpoints keep their existing response formats', async t => {
  const calls = model(t,[houseAAnalysis,{is_floor_plan:false,rooms:[],photo}],'unavailable');
  const plan = await submit(shots[0]);
  assert.equal(plan.status,200);
  assert.equal(plan.data.homeModel.source.kind,'plan');
  const single = await submit({...shots[0],allowPhoto:true});
  assert.equal(single.status,200);
  assert.equal(single.data.photo.room,'客廳');
  assert.equal(single.data.estimate,undefined);
  assert.deepEqual(calls.map(call => call.text.format.name),['floor_plan','floor_plan']);
});
