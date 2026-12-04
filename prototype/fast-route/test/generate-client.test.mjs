import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBrief, cleanGenerated, generateSpace, GenerateError, GENERATIVE_CONVERTER, pruneBrief } from '../lib/generate-client.js';
import { wholeHomeFromBrief } from '../lib/whole-home-brief.js';

test('a brief keeps only real rooms and in-range sizes; unknown sizes stay unknown', () => {
  const brief = cleanBrief({brief:{scope:'home', summary:'三房兩廳', needs:['安靜書房', ''], questions:['主臥要衛浴嗎？'],
    rooms:[{id:'a', name:'主臥', kind:'臥室', w:4.2, d:'3.6', h:99}, {name:'客廳'}, {id:'a', name:'次臥'}, {name:''}, null]}});
  assert.equal(brief.scope, 'home');
  assert.deepEqual(brief.rooms.map(room => [room.id, room.name, room.w, room.d, room.h]),
    [['a', '主臥', 4.2, 3.6, undefined], ['room-2', '客廳', undefined, undefined, undefined], ['a-2', '次臥', undefined, undefined, undefined]]);
  assert.deepEqual(brief.needs, ['安靜書房']);
  assert.equal(cleanBrief({brief:{scope:'x', rooms:[]}}).scope, 'unknown');
  assert.throws(() => cleanBrief({}), GenerateError);
});

test('a generated home must pass the model check and match its rooms; it is marked as generated', () => {
  const spaces = [{id:'r1', name:'客廳', kind:'客廳', defaults:[5, 4]}, {id:'r2', name:'主臥', kind:'臥室', defaults:[4, 3.5]}];
  const home = wholeHomeFromBrief(spaces, '我想設計整戶，客廳和主臥');
  const out = cleanGenerated({homeModel:home, rooms:[{id:'r1', name:'客廳'}, {id:'r2', name:'主臥'}], notes:['靠窗放書桌']});
  assert.equal(out.homeModel.source.converter, GENERATIVE_CONVERTER);
  assert.equal(out.homeModel.source.kind, 'brief');
  assert.deepEqual(out.notes, ['靠窗放書桌']);
  assert.throws(() => cleanGenerated({homeModel:home, rooms:[{id:'x', name:'廚房'}]}), /對不上/);
  assert.throws(() => cleanGenerated({homeModel:{schema:'nope'}, rooms:[{id:'r1', name:'客廳'}]}), /檢查/);
  assert.equal(cleanGenerated({rooms:[{id:'r1', name:'書房', w:3.2}]}).homeModel, null, '單間可以沒有整戶模型');
});

test('failures keep their kind', async () => {
  const fail = kind => generateSpace({step:'understand', idea:'x'}, {fetchImpl:async () => { throw new Error(kind); }, timeoutMs:1000});
  await assert.rejects(fail('net'), error => error.kind === 'network');
  await assert.rejects(generateSpace({step:'understand', idea:'x'}, {fetchImpl:async () => ({ok:false, status:503, json:async () => ({error:'quota'})})}),
    error => error.kind === 'server' && error.message === '設計服務暫時無法完成。');
  await assert.rejects(generateSpace({step:'generate'}, {fetchImpl:async () => ({ok:false, status:400, json:async () => ({error:'input'})})}),
    error => error.kind === 'input' && error.message === '請核對房間、尺寸或需求，再繼續。');
  const rejected = status => generateSpace({step:'generate'}, {fetchImpl:async () => ({ok:false, status, json:async () => ({error:'input'})})});
  await assert.rejects(rejected(413), error => error.kind === 'input' && /資料太多/.test(error.message));
  await assert.rejects(rejected(429), error => error.kind === 'busy');
  await assert.rejects(rejected(504), error => error.kind === 'timeout');
  await assert.rejects(generateSpace({step:'understand', idea:'x'}, {timeoutMs:20,
    fetchImpl:(url, {signal}) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('abort'))))}),
    error => error.kind === 'timeout');
  const ok = await generateSpace({step:'understand', idea:'x'}, {fetchImpl:async () => ({ok:true, json:async () => ({brief:{scope:'room', rooms:[{name:'書房'}]}})})});
  assert.equal(ok.rooms[0].name, '書房');
});

test('generated rooms keep their finishes and a known window; anything else is dropped', () => {
  const out = cleanGenerated({rooms:[{id:'r1', name:'書房', window:'落地窗', finishes:{palette:'warm', floor:'oak', desk:'window', extra:'x'}},
    {id:'r2', name:'衛浴', window:'天窗', finishes:{}}]});
  assert.deepEqual(out.rooms[0].finishes, {palette:'warm', floor:'oak', desk:'window'});
  assert.equal(out.rooms[0].window, '落地窗');
  assert.equal(out.rooms[1].window, undefined);
  assert.equal(out.rooms[1].finishes, undefined);
});

test('brief links and corridor choice survive cleaning; taking a room out drops its links and rescopes', () => {
  const brief = cleanBrief({brief:{scope:'home', allowCorridor:false, rooms:[{id:'k', name:'廚房'}, {id:'l', name:'客廳'}, {id:'b', name:'衛浴', w:1.2, d:'1.65'}],
    requiredDoors:[{from:'k', to:'l', kind:'opening'}, {from:'k', to:'x'}]}});
  assert.deepEqual(brief.requiredDoors, [{from:'k', to:'l', kind:'opening'}]);
  assert.equal(brief.allowCorridor, false);
  assert.deepEqual([brief.rooms[2].w, brief.rooms[2].d], [1.2, 1.65], '衛浴可以窄到 1 公尺，保留公釐');
  assert.equal(cleanBrief({brief:{rooms:[{name:'客廳', w:1.5}]}}).rooms[0].w, undefined, '一般房間仍至少 2 公尺');
  const pruned = pruneBrief({...brief, rooms:brief.rooms.filter(room => room.id !== 'l')});
  assert.equal(pruned.requiredDoors, undefined);
  assert.equal(pruned.scope, 'home');
  assert.equal(pruneBrief({...brief, rooms:[brief.rooms[0]]}).scope, 'room');
});

test('a verified plan sent with generate comes back unchanged', () => {
  const spaces = [{id:'r1', name:'客廳', kind:'客廳', defaults:[5, 4]}, {id:'r2', name:'主臥', kind:'臥室', defaults:[4, 3.5]}];
  const plan = {...wholeHomeFromBrief(spaces, '我想設計整戶，客廳和主臥'), source:{kind:'plan', converter:'plan/1'}};
  const out = cleanGenerated({homeModel:plan, rooms:[{id:'r1', name:'客廳', w:5.123}]}, {planHome:plan});
  assert.equal(out.homeModel, plan);
  assert.equal(out.rooms[0].w, 5.123);
});

test('#108: a failure says whether the service itself answered (known) or the outcome is unknown', async () => {
  const answer = (status, body, type = 'application/json') => async () => new Response(body, {status, headers:{'content-type':type}});
  const fail = fetchImpl => generateSpace({step:'understand', idea:'x'}, {fetchImpl, timeoutMs:1000}).then(() => null, error => error);
  const busy = await fail(answer(503, JSON.stringify({error:'unavailable'})));
  assert.deepEqual([busy.kind, busy.status, busy.known], ['server', 503, true]);
  // QA T5: a proxy's 503 with JSON of its own (upstream timeout) is not the service's answer.
  for (const body of [{error:'upstream timeout'}, {error:'busy'}, {message:'x'}]) {
    const proxy = await fail(answer(503, JSON.stringify(body)));
    assert.deepEqual([proxy.kind, proxy.status, proxy.known], ['server', 503, false], JSON.stringify(body));
  }
  // A status the service never sends, with no JSON or no error code, is not its answer either.
  for (const [status, body, type] of [[500, 'Internal error', 'text/plain'], [404, '<html>Not found</html>', 'text/html'], [500, JSON.stringify({message:'x'}), 'application/json'], [520, '', 'text/plain']]) {
    const page = await fail(answer(status, body, type));
    assert.equal(page.known, false, status + ' ' + body);
  }
  const notJson = await generateSpace({step:'understand', idea:'x'}, {fetchImpl:answer(200, 'ok', 'text/plain'), timeoutMs:1000}).then(() => null, error => error);
  assert.equal(notJson.known, false, '200 不是 JSON：不明');
  const ok200 = await fail(answer(200, JSON.stringify({error:'unavailable'})));
  assert.equal(ok200.known, false, '200 帶 error 不是本服務的失敗回覆');
  const gateway = await fail(answer(502, '<html>Bad gateway</html>', 'text/html'));
  assert.deepEqual([gateway.kind, gateway.status, gateway.known], ['server', 502, false]);
  const lost = await fail(async () => { throw new TypeError('Failed to fetch'); });
  assert.deepEqual([lost.kind, lost.known], ['network', false]);
  const unusable = await fail(answer(200, JSON.stringify({brief:null})));
  assert.deepEqual([unusable.kind, unusable.known], ['invalid', true]);
  // #110's kinds: rejections before any work are known; a gateway that gave up waiting is not.
  for (const [status, body, kind, known] of [[400, {error:'input'}, 'input', true], [413, {error:'input'}, 'input', true],
    [422, {error:'layout'}, 'invalid', true], [429, {error:'busy'}, 'busy', true], [429, {error:'quota'}, 'busy', false],
    [413, {error:'too large'}, 'input', false], [502, {error:'unavailable'}, 'server', true], [400, {error:'bad'}, 'server', false],
    [504, {error:'timeout'}, 'timeout', false]]) {
    const error = await fail(answer(status, JSON.stringify(body)));
    assert.deepEqual([error.kind, error.status, error.known], [kind, status, known], String(status));
    assert.ok(!error.message.includes(JSON.stringify(body)), '不顯示原始回覆');
  }
});
