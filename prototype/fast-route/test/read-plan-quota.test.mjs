import assert from 'node:assert/strict';
import {test, beforeEach, afterEach} from 'node:test';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import handler, {clientKey, resetRateWindow} from '../../../api/read-plan.js';
import {setQuotaBackend} from '../../../server/design-quota.js';
import {MAX_BYTES} from '../lib/plan.js';

const file = {media:'image/jpeg',data:'/9j/'};
let reservations, modelCalls, saved;
beforeEach(() => {
  saved = {...process.env};
  for (const key of ['ANTHROPIC_API_KEY','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','DATABASE_URL',
    'READ_PLAN_IP_HOURLY_LIMIT','READ_PLAN_DAILY_LIMIT','READ_PLAN_TIMEOUT_MS']) delete process.env[key];
  process.env.OPENAI_API_KEY = 'offline-fixture';
  process.env.VERCEL_ENV = 'production';
  resetRateWindow(); reservations = []; modelCalls = 0;
  setQuotaBackend((...args) => {reservations.push(args); return 'allowed';});
});
afterEach(() => {process.env = saved; setQuotaBackend(null); resetRateWindow();});
async function submit(body = file, headers = {}, method = 'POST') {
  const res = {headers:{},setHeader(k,v) {this.headers[k] = v;},end(raw) {this.body = JSON.parse(raw);}};
  await handler({method,body,headers:{host:'design.test',origin:'https://design.test',...headers}},res);
  assert.equal(res.headers['cache-control'],'no-store');
  return {status:res.statusCode,...res.body};
}
function provider(t) {
  t.mock.method(OpenAI.Responses.prototype,'create',async () => {modelCalls++; return {status:'completed',output_text:'{"is_floor_plan":false}'};});
}

test('valid plan, PDF and single photo share hashed hourly then daily reservations', async t => {
  provider(t);
  for (const body of [file,{...file,media:'application/pdf'},{...file,allowPhoto:true}]) {
    assert.deepEqual(await submit(body,{'x-forwarded-for':'203.0.113.7, 10.0.0.1'}),{status:200,error:'notplan'});
  }
  const hash = clientKey({headers:{'x-forwarded-for':'203.0.113.7'}});
  assert.match(hash,/^[a-f0-9]{16}$/);
  assert.deepEqual(reservations,Array.from({length:3},() => [
    [`interior-design:read-plan:ip:${hash}`,20,3600,{postgresIfNoRedis:true}],
    ['interior-design:read-plan:v1',200,86400,{postgresIfNoRedis:true}],
  ]).flat());
  assert.equal(modelCalls,3);
  assert.equal(clientKey({headers:{},socket:{remoteAddress:'203.0.113.7'}}),hash);
});

test('invalid methods, origins and files cost no quota or provider calls', async t => {
  provider(t);
  assert.equal((await submit(file,{},'GET')).status,405);
  for (const origin of [undefined,'null','invalid','http://design.test','https://other.test','https://design.test:8443']) {
    assert.equal((await submit(file,{origin})).status,403);
  }
  assert.equal((await submit(file,{'sec-fetch-site':'same-site'})).status,403);
  for (const body of [{},{...file,media:'text/plain'},{...file,data:'!'}]) assert.equal((await submit(body)).status,400);
  assert.equal((await submit({...file,data:'A'.repeat(Math.ceil(MAX_BYTES / .75) + 4)})).status,413);
  delete process.env.OPENAI_API_KEY;
  assert.deepEqual(await submit(),{status:503,error:'nokey'});
  assert.deepEqual(reservations,[]);
  assert.equal(modelCalls,0);
});

test('IP and daily rejection fail closed and do not take a minute slot', async t => {
  provider(t);
  for (const stage of ['hour','day']) for (const state of ['limited','unavailable']) {
    let calls = 0;
    setQuotaBackend(() => {calls++; return stage === 'hour' || calls % 2 === 0 ? state : 'allowed';});
    for (let i = 0; i < 15; i++) assert.deepEqual(await submit(),state === 'limited'
      ? {status:429,error:'busy',limit:stage} : {status:503,error:'unavailable'});
    assert.equal(calls,stage === 'hour' ? 15 : 30);
  }
  assert.equal(modelCalls,0);
  setQuotaBackend(() => 'allowed');
  for (let i = 0; i < 12; i++) assert.equal((await submit()).status,200);
  assert.deepEqual(await submit(),{status:429,error:'busy',limit:'minute'});
  assert.equal(modelCalls,12);
  t.mock.method(Date,'now',() => new Date('2100-01-01').getTime());
  assert.equal((await submit()).status,200);
});

test('custom positive integer limits are used; invalid limits use defaults', async t => {
  provider(t);
  process.env.READ_PLAN_IP_HOURLY_LIMIT = '3'; process.env.READ_PLAN_DAILY_LIMIT = '7';
  await submit();
  assert.deepEqual(reservations.map(row => row[1]),[3,7]);
  for (const value of ['0','-1','NaN','1.5','Infinity','2147483648']) {
    process.env.READ_PLAN_IP_HOURLY_LIMIT = value; process.env.READ_PLAN_DAILY_LIMIT = value;
    reservations.length = 0; await submit();
    assert.deepEqual(reservations.map(row => row[1]),[20,200]);
  }
});

test('missing quota backend fails closed before calling either provider', async t => {
  provider(t); setQuotaBackend(null);
  assert.deepEqual(await submit(),{status:503,error:'unavailable'});
  assert.equal(modelCalls,0);
});

test('provider errors and malformed answers retain safe error responses with one charged attempt', async t => {
  const cases = [
    [new OpenAI.AuthenticationError(401,{},'',new Headers()),503,'nokey'],
    [new Anthropic.PermissionDeniedError(403,{},'',new Headers()),503,'nokey'],
    [new OpenAI.RateLimitError(429,{},'',new Headers()),429,'busy'],
    [new Anthropic.APIError(413,{},'',new Headers()),502,'toobig'],
    [new OpenAI.APIError(503,{},'',new Headers()),502,'busy'],
    [new OpenAI.APIError(400,{},'',new Headers()),502,'failed'],
    [new OpenAI.APIConnectionTimeoutError(),504,'timeout'],
    [new OpenAI.APIConnectionError({}),503,'unreachable'],
    [new Anthropic.APIConnectionError({}),503,'unreachable'],
    [new OpenAI.APIError(402,{},'',new Headers()),503,'credits'],
    [new Error('private-provider-detail'),500,'failed'],
    [{status:'incomplete'},502,'failed'],
    [{status:'completed',output_text:'not JSON'},502,'failed'],
    [{status:'completed',output_text:'{}'},502,'failed'],
  ];
  t.mock.method(console,'error',() => {});
  for (const [answer,status,error] of cases) {
    resetRateWindow(); reservations.length = 0;
    t.mock.method(OpenAI.Responses.prototype,'create',async () => {if (answer instanceof Error) throw answer; return answer;});
    assert.deepEqual(await submit(),{status,error});
    assert.equal(reservations.length,2);
  }
});


test('parallel admissions cannot exceed the minute cap while awaiting durable counters', async t => {
  provider(t);
  setQuotaBackend(async () => {await new Promise(resolve => setImmediate(resolve)); return 'allowed';});
  const results = await Promise.all(Array.from({length:13},() => submit()));
  assert.equal(results.filter(result => result.status === 200).length,12);
  assert.deepEqual(results.filter(result => result.status !== 200),[{status:429,error:'busy',limit:'minute'}]);
  assert.equal(modelCalls,12);
});
