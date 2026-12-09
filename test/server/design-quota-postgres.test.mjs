import assert from 'node:assert/strict';
import {beforeEach, describe, test} from 'node:test';
import generateSpace from '../../api/generate-space.js';
import readPlan, {clientKey, resetRateWindow} from '../../api/read-plan.js';
import {closeDb, query} from '../../server/db.js';
import {reserveWithCount} from '../../server/design-quota.js';
import {DEFAULT_TEST_URL, resetTestDatabase} from '../../scripts/db-test-reset.mjs';

const target = new URL(process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL);
target.pathname = target.pathname.replace(/_test$/, '_design_quota_test');
let url;
try {
  url = await resetTestDatabase(target.href);
} catch (error) {
  if (error.code !== 'ECONNREFUSED' || process.env.TEST_DATABASE_URL) throw error;
}

const postgres = {postgresIfNoRedis:true};
const layoutKey = 'interior-design:generative-layout:understand:v1';
const albumKey = 'interior-design:room-photo-album:v1';
const modelURL = 'https://model.example.test/v1';

function fixtures(t, database = url) {
  const env = {
    DATABASE_URL:database,
    UPSTASH_REDIS_REST_URL:undefined,
    UPSTASH_REDIS_REST_TOKEN:undefined,
    VERCEL_ENV:'production',
    OPENAI_API_KEY:'offline-fixture-key',
    OPENAI_BASE_URL:modelURL,
  };
  const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  function apply(values) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  apply(env);
  t.after(async () => {
    await closeDb();
    apply(before);
  });
}

async function submit(handler, body) {
  const host = 'design.example.test';
  let data;
  const response = {setHeader() {}, end(value) { data = JSON.parse(value); }};
  await handler({method:'POST', headers:{host, origin:'https://' + host, 'sec-fetch-site':'same-origin'}, body}, response);
  return {status:response.statusCode, data};
}

const understand = {step:'understand', idea:'我想設計書房'};
const album = {
  mode:'room-photos',
  photos:Array.from({length:3}, (_, index) => ({
    media:'image/jpeg',
    data:Buffer.from([255,216,255,index,255,217]).toString('base64'),
  })),
};

test('missing or malformed database configuration fails closed before contacting a provider', async t => {
  fixtures(t, 'missing-postgres-connection');
  const model = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected fetch'); });
  for (const database of [undefined, '', 'missing-postgres-connection']) {
    if (database === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = database;
    assert.deepEqual(await submit(generateSpace, understand), {status:503,data:{error:'unavailable'}});
    assert.deepEqual(await submit(readPlan, album), {status:503,data:{error:'busy'}});
    assert.deepEqual(await submit(readPlan, album.photos[0]), {status:503,data:{error:'unavailable'}});
  }
  assert.equal(model.mock.callCount(), 0);
});

describe('durable layout and room-photo quotas in PostgreSQL', {skip:!url}, () => {
  beforeEach(async t => {
    fixtures(t);
    resetRateWindow();
    await query('truncate ai_request_quota');
  });

  test('parallel reservations stop at the cap, preserve the deadline, and reset the expired row once', async () => {
    const states = await Promise.all(Array.from({length:32}, () => reserveWithCount(layoutKey, 6, 60, postgres)));
    assert.deepEqual(states.flatMap(answer => answer.used ?? []).sort((a,b) => a-b), [1,2,3,4,5,6]);
    assert.equal(states.filter(answer => answer.state === 'limited').length, 26);

    await closeDb();
    const [initial] = await query('select used, expires_at from ai_request_quota where key = $1', [layoutKey]);
    assert.equal(initial.used, 6);
    assert.deepEqual(await reserveWithCount(layoutKey, 6, 120, postgres), {state:'limited'});
    assert.deepEqual(await query('select used, expires_at from ai_request_quota where key = $1', [layoutKey]), [initial]);

    await query("update ai_request_quota set expires_at = statement_timestamp() - interval '1 second' where key = $1", [layoutKey]);
    const reopened = await Promise.all(Array.from({length:8}, () => reserveWithCount(layoutKey, 2, 60, postgres)));
    assert.deepEqual(reopened.flatMap(answer => answer.used ?? []).sort((a,b) => a-b), [1,2]);
    assert.equal(reopened.filter(answer => answer.state === 'limited').length, 6);
    const [afterReset] = await query('select used, expires_at from ai_request_quota where key = $1', [layoutKey]);
    assert.equal(afterReset.used, 2);
    assert.ok(afterReset.expires_at.getTime() > Date.now());
    assert.deepEqual(await reserveWithCount(layoutKey, 3, 120, postgres), {state:'allowed',used:3});
    const [afterFollowup] = await query('select expires_at from ai_request_quota where key = $1', [layoutKey]);
    assert.deepEqual(afterFollowup.expires_at, afterReset.expires_at);
  });

  test('layout, album and single-photo routes enforce separate durable counters', async t => {
    const responses = [
      {scope:'room',summary:'一間書房',rooms:[{id:'study',name:'書房',kind:'書房'}],needs:[],questions:[],requiredDoors:[]},
      {scene:'other'},
      {is_floor_plan:false},
    ];
    const model = t.mock.method(globalThis,'fetch', async request => {
      assert.equal(String(request.url ?? request), modelURL + '/responses');
      assert.notEqual(responses.length,0);
      return Response.json({status:'completed',output:[],output_text:JSON.stringify(responses.shift())});
    });
    assert.equal((await submit(generateSpace, understand)).status, 200);
    assert.deepEqual(await submit(readPlan, album), {status:200,data:{error:'notplan'}});
    assert.deepEqual(await query('select key, used from ai_request_quota order by key'),
      [{key:layoutKey,used:1}, {key:albumKey,used:1}]);

    await query('update ai_request_quota set used = 200');
    assert.deepEqual(await submit(generateSpace, understand), {status:429,data:{error:'busy'}});
    assert.deepEqual(await submit(readPlan, album), {status:429,data:{error:'busy'}});
    assert.equal(model.mock.callCount(), 2);
    assert.deepEqual(await submit(readPlan, album.photos[0]), {status:200,data:{error:'notplan'}});
    assert.equal(model.mock.callCount(), 3);
    assert.equal((await query('select used from ai_request_quota where key = $1', ['interior-design:read-plan:v1']))[0].used, 1);
  });


  test('plan IP and daily limits survive reconnect and block before any provider call', async t => {
    process.env.READ_PLAN_IP_HOURLY_LIMIT = '2';
    process.env.READ_PLAN_DAILY_LIMIT = '3';
    t.after(() => {delete process.env.READ_PLAN_IP_HOURLY_LIMIT; delete process.env.READ_PLAN_DAILY_LIMIT;});
    const model = t.mock.method(globalThis, 'fetch', async () => Response.json({status:'completed',output:[],output_text:'{"is_floor_plan":false}'}));
    const ipKey = `interior-design:read-plan:ip:${clientKey({headers:{}})}`;
    const dayKey = 'interior-design:read-plan:v1';
    assert.equal((await submit(readPlan, album.photos[0])).status,200);
    await closeDb();
    assert.equal((await submit(readPlan, {...album.photos[0],allowPhoto:true})).status,200);
    assert.deepEqual(await submit(readPlan, album.photos[0]),{status:429,data:{error:'busy',limit:'hour'}});
    assert.equal((await query('select used from ai_request_quota where key = $1',[dayKey]))[0].used,2);
    await query("update ai_request_quota set expires_at = statement_timestamp() - interval '1 second' where key = $1",[ipKey]);
    assert.equal((await submit(readPlan, {...album.photos[0],media:'application/pdf'})).status,200);
    await closeDb();
    assert.deepEqual(await submit(readPlan, album.photos[0]),{status:429,data:{error:'busy',limit:'day'}});
    assert.equal(model.mock.callCount(),3);
    assert.equal((await query('select used from ai_request_quota where key = $1',[dayKey]))[0].used,3);
  });

  test('missing migration fails both opted-in routes closed without dispatching to a provider', async t => {
    await closeDb();
    const unmigrated = new URL(url);
    unmigrated.searchParams.set('options', '-csearch_path=quota_unmigrated');
    process.env.DATABASE_URL = unmigrated.href;
    const model = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected fetch'); });
    assert.deepEqual(await submit(generateSpace, understand), {status:503,data:{error:'unavailable'}});
    assert.deepEqual(await submit(readPlan, album), {status:503,data:{error:'busy'}});
    assert.deepEqual(await submit(readPlan, album.photos[0]), {status:503,data:{error:'unavailable'}});
    assert.equal(model.mock.callCount(), 0);
  });

  test('Redis takes precedence and a misconfigured or failed Redis request never charges PostgreSQL', async t => {
    const redis = t.mock.method(globalThis, 'fetch', async request => {
      assert.equal(String(request), 'https://quota.example.test/');
      return Response.json({result:7});
    });
    process.env.UPSTASH_REDIS_REST_URL = 'https://quota.example.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'offline-fixture-token';
    assert.deepEqual(await reserveWithCount(layoutKey, 200, 60, postgres), {state:'allowed',used:7});
    redis.mock.mockImplementation(async () => new Response(null,{status:503}));
    assert.deepEqual(await reserveWithCount(layoutKey, 200, 60, postgres), {state:'unavailable'});
    process.env.UPSTASH_REDIS_REST_URL = 'bad-redis';
    assert.deepEqual(await reserveWithCount(layoutKey, 200, 60, postgres), {state:'unavailable'});
    delete process.env.UPSTASH_REDIS_REST_URL;
    assert.deepEqual(await reserveWithCount(layoutKey, 200, 60, postgres), {state:'unavailable'});
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    assert.deepEqual(await reserveWithCount('interior-design:ai-proposal:v1', 200), {state:'unavailable'});
    assert.deepEqual(await reserveWithCount(layoutKey, 200, 60, {...postgres,calendarDay:true}), {state:'unavailable'});
    assert.equal(redis.mock.callCount(), 2);
    assert.deepEqual(await query('select key from ai_request_quota'), []);
  });
});
