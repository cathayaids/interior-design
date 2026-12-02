import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRoomAnswer, createPhotoRenderClient, errorKind } from '../lib/photo-render-client.js';
import { createPhotoRenderFixture } from '../../wireframe/fixtures/photo-render-fixture.mjs';

// The identity as draftStore keeps it (one per project generation), in memory here.
const identity = () => {
  const items = new Map();
  return {
    get:async localId => { if (!items.has(localId)) items.set(localId, {secret:'s'.repeat(43), importId:crypto.randomUUID(), registered:{}, gen:'g1'}); return items.get(localId); },
    update:async (localId, gen, change) => { const item = items.get(localId); if (!item || item.gen !== gen) return null; Object.assign(item, change(item)); return item; },
  };
};
const wire = fixture => async (url, init = {}) => {
  const answer = fixture.handle({method:init.method ?? 'GET', url, headers:init.headers ?? {}, body:init.body ? JSON.parse(init.body) : undefined});
  return answer.body ? new Response(answer.body, {status:answer.status}) : new Response(JSON.stringify(answer.json), {status:answer.status});
};
const photo = (size = 1000, type = 'image/jpeg') => new Blob([new Uint8Array(size).fill(7)], {type});
const setup = (options = {}) => {
  const fixture = createPhotoRenderFixture({image:Buffer.from('img'), ...options});
  const client = createPhotoRenderClient({fetchImpl:wire(fixture), identity:identity(), shrink:async blob => photo(500)});
  return {fixture, client};
};
const room = {localId:'oak', roomId:'space-1', mediaId:'media-1'};

test("answers are checked; errors are put in the page's words", () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  assert.deepEqual(cleanRoomAnswer({remaining:2, actionToken:id, requests:[{requestId:id, state:'succeeded', styleId:'霧灰', createdAt:5}, {requestId:'x', state:'succeeded'}]}),
    {remaining:2, actionToken:id, requests:[{requestId:id, state:'succeeded', mediaId:'', styleId:'霧灰', createdAt:5}]});
  assert.equal(cleanRoomAnswer({remaining:9, actionToken:'nope'}).remaining, null);
  assert.deepEqual([errorKind(429, {error:'room_limit'}), errorKind(429, {error:'daily_limit'}), errorKind(429, {error:'registration_limit'}), errorKind(409, {}), errorKind(503, {error:'unavailable'}), errorKind(502, {}), errorKind(400, {})],
    ['exhausted', 'busy', 'busy', 'changed', 'interrupted', 'interrupted', 'failed']);
});

test('three per room with one ticket each; the fourth is refused; another room has its own', async () => {
  const {fixture, client} = setup();
  const blob = photo();
  assert.match((await client.register({...room, blob})).projectId, /^p_[A-Za-z0-9_-]{22}$/);
  let status = await client.status(room);
  assert.equal(status.remaining, 3);
  for (const left of [2, 1, 0]) {
    const answer = await client.generate({...room, actionToken:status.actionToken, styleId:'靜謐橡木', blob});
    assert.deepEqual([answer.remaining, answer.requests.at(-1).state], [left, 'succeeded']);
    status = answer;
  }
  assert.equal(status.actionToken, null, '額滿沒有票');
  const register = fixture.calls.find(call => call.action === 'register');
  assert.ok(register.body.importId && !register.body.uploadSha256 && /^[0-9a-f]{64}$/.test(register.body.sourceSha256));
  await client.register({...room, roomId:'space-2', mediaId:'media-2', blob:photo(900)});
  assert.equal((await client.status({...room, roomId:'space-2'})).remaining, 3);
  assert.match(fixture.calls.filter(call => call.action === 'register').at(-1).body.projectId, /^p_/, '之後用服務的 projectId');
  assert.equal((await client.result({...room, requestId:status.requests[0].requestId})).blob.size, 3);
});

test('a second press is the same request; a used ticket is not sent again; a request in doubt only gets status', async () => {
  const {fixture, client} = setup({plan:() => 'uncertain'});
  const blob = photo();
  await client.register({...room, blob});
  const {actionToken} = await client.status(room);
  const [a, b] = [client.generate({...room, actionToken, styleId:'霧灰', blob}), client.generate({...room, actionToken, styleId:'霧灰', blob})];
  assert.equal(a, b);
  const answer = await a;
  assert.deepEqual([answer.requests.at(-1).state, answer.actionToken], ['uncertain', null]);
  assert.equal(fixture.calls.filter(call => call.action === 'generate').length, 1);
  assert.equal((await client.generate({...room, actionToken, styleId:'霧灰', blob})).error, 'changed', '舊票 409');
  fixture.finish('succeeded');
  const later = await client.status(room);
  assert.deepEqual([later.remaining, later.requests[0].state, Boolean(later.actionToken)], [2, 'succeeded', true]);
});

test('a definite failure gives the try back; over 2 MiB is sent as a copy with uploadSha256', async () => {
  const {fixture, client} = setup({plan:() => 'failed_no_image'});
  const big = photo(2 * 1024 * 1024 + 10);
  await client.register({...room, blob:big});
  const register = fixture.calls.find(call => call.action === 'register');
  assert.ok(/^[0-9a-f]{64}$/.test(register.body.uploadSha256) && register.body.uploadSha256 !== register.body.sourceSha256);
  const {actionToken} = await client.status(room);
  const failed = await client.generate({...room, actionToken, styleId:'墨綠', blob:big});
  assert.deepEqual([failed.remaining, failed.request.state, Boolean(failed.actionToken)], [3, 'failed_no_image', true]);
  assert.equal(fixture.calls.find(call => call.action === 'generate').body.data, Math.ceil(500 / 3) * 4, '送的是壓縮副本');
  assert.equal((await client.register({...room, mediaId:'media-9', blob:photo(10, 'image/gif')})).error, 'type');
});

test('no identity, no registration; a 503 is looked up, not counted as free; a re-encoded copy registers again', async () => {
  const fixture = createPhotoRenderFixture({image:Buffer.from('img'), plan:() => 'interrupted'});
  const none = createPhotoRenderClient({fetchImpl:wire(fixture), identity:{get:async () => null, update:async () => null}});
  assert.equal((await none.register({...room, blob:photo()})).error, 'identity');
  assert.equal(fixture.calls.length, 0, '沒有身分就不送註冊');
  let n = 0;
  const client = createPhotoRenderClient({fetchImpl:wire(fixture), identity:identity(), shrink:async () => photo(500 + ++n)});
  const big = photo(2 * 1024 * 1024 + 10);
  await client.register({...room, blob:big});
  const {actionToken} = await client.status(room);
  assert.equal((await client.generate({...room, actionToken, styleId:'霧灰', blob:big})).error, 'interrupted');
  const after = await client.status(room);
  assert.deepEqual([after.requests[0].state, after.actionToken, after.remaining], ['dispatching', null, 2], '503 後查狀態：已占位');
  await client.register({...room, blob:big});
  assert.equal(fixture.calls.filter(call => call.action === 'register').length, 1, '同一份副本不重註冊');
  await client.register({...room, blob:photo(2 * 1024 * 1024 + 20)});
  assert.equal(fixture.calls.filter(call => call.action === 'register').length, 2, '重新編碼的副本重新註冊');
});

test('an accepted answer that cannot be read is looked up, not resent', async () => {
  const fixture = createPhotoRenderFixture({image:Buffer.from('img')});
  const wired = wire(fixture);
  const client = createPhotoRenderClient({identity:identity(), fetchImpl:async (url, init) => url.includes('action=generate')
    ? (await wired(url, init), new Response('not json', {status:202})) : wired(url, init)});
  const blob = photo();
  await client.register({...room, blob});
  const {actionToken} = await client.status(room);
  assert.equal((await client.generate({...room, actionToken, styleId:'霧灰', blob})).error, 'interrupted');
  assert.equal((await client.status(room)).remaining, 2, '已占位，查狀態就看得到');
});

test('a stale dialog cannot use another generation of the same local project', async () => {
  const {fixture, client} = setup();
  const stale = {...room, gen:'old-generation'};
  const blob = photo();
  const registered = await client.register({...room, gen:'g1', blob});
  assert.match(registered.projectId, /^p_/);
  const {actionToken} = await client.status({...room, gen:'g1'});
  const sent = fixture.calls.length;
  const results = await Promise.all([
    client.register({...stale, blob}), client.status(stale),
    client.generate({...stale, actionToken, styleId:'霧灰', blob}),
    client.result({...stale, requestId:crypto.randomUUID()}),
  ]);
  assert.deepEqual(results.map(result => result.error), ['identity', 'identity', 'identity', 'identity']);
  assert.equal(fixture.calls.length, sent);
});
