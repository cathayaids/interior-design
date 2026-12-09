import assert from 'node:assert/strict';
import {test, beforeEach, afterEach} from 'node:test';
import handler, {resetRateWindow} from '../../api/read-plan.js';
import {setQuotaBackend} from '../../server/design-quota.js';

const file = {media:'image/jpeg',data:'/9j/'};
let saved;
beforeEach(() => {
  saved = {...process.env}; resetRateWindow(); setQuotaBackend(null);
  for (const key of ['OPENAI_API_KEY','ANTHROPIC_API_KEY','READ_PLAN_IP_HOURLY_LIMIT','READ_PLAN_DAILY_LIMIT']) delete process.env[key];
  Object.assign(process.env,{OPENAI_API_KEY:'offline-fixture-key',OPENAI_BASE_URL:'https://model.example.test/v1',
    UPSTASH_REDIS_REST_URL:'https://quota.example.test',UPSTASH_REDIS_REST_TOKEN:'offline-fixture-token',VERCEL_ENV:'production'});
});
afterEach(() => {process.env = saved; setQuotaBackend(null); resetRateWindow();});
async function submit(body = file) {
  const res = {setHeader() {},end(raw) {this.body = JSON.parse(raw);}};
  await handler({method:'POST',headers:{host:'design.test',origin:'https://design.test'},body},res);
  return {status:res.statusCode,...res.body};
}

test('Redis reservations run before the provider and reject or fail closed without a model call', async t => {
  let replies, keys, models;
  t.mock.method(globalThis,'fetch',async (request,init) => {
    if (String(request) === 'https://quota.example.test/') {
      keys.push(JSON.parse(init.body)[3]);
      const result = replies.shift();
      return result instanceof Response ? result : Response.json({result});
    }
    models++;
    return Response.json({status:'completed',output:[],output_text:'{"is_floor_plan":false}'});
  });
  for (const [results,expected,n] of [
    [[0],{status:429,error:'busy',limit:'hour'},1],
    [[1,0],{status:429,error:'busy',limit:'day'},2],
    [[new Response(null,{status:503})],{status:503,error:'unavailable'},1],
    [[1,null],{status:503,error:'unavailable'},2],
    [[1,1],{status:200,error:'notplan'},2],
  ]) {
    replies = results; keys = []; models = 0;
    assert.deepEqual(await submit(),expected);
    assert.equal(models,expected.status === 200 ? 1 : 0);
    assert.equal(keys.length,n);
    assert.match(keys[0],/^interior-design:read-plan:ip:[a-f0-9]{16}$/);
    if (n === 2) assert.equal(keys[1],'interior-design:read-plan:v1');
  }
});

test('both SDKs make one HTTP attempt per reservation on transient provider errors', async t => {
  t.mock.method(console,'error',() => {});
  for (const provider of ['openai','anthropic']) for (const status of [401,403,408,429,500,503]) {
    resetRateWindow(); let reservations = 0, models = 0;
    setQuotaBackend(() => {reservations++; return 'allowed';});
    delete process.env.OPENAI_API_KEY; delete process.env.ANTHROPIC_API_KEY;
    process.env[provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'] = 'offline-fixture-key';
    process.env.ANTHROPIC_BASE_URL = 'https://model.example.test';
    t.mock.method(globalThis,'fetch',async (_request,init) => {
      models++;
      const body = JSON.parse(init.body);
      assert.equal(body.fallbacks,undefined);
      assert.ok(init.signal);
      return Response.json({error:{message:'private-provider-detail'}},{status,headers:{'retry-after-ms':'1'}});
    });
    const expected = status === 401 || status === 403 ? [503,'nokey'] : status === 408 ? [504,'timeout']
      : status === 429 ? [429,'busy'] : [502,'busy'];
    assert.deepEqual(await submit(),{status:expected[0],error:expected[1]},`${provider} ${status}`);
    assert.deepEqual([reservations,models],[2,1],`${provider} ${status}: no automatic retries`);
  }
});
