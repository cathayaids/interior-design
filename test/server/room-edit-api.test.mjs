// POST /api/room-edit and GET /api/room-history through the real dev server, against a local test Postgres.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, describe, test } from 'node:test';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { closeDb, query } from '../../server/db.js';

const owner = 'o'.repeat(43), other = 'a'.repeat(43);
const auth = { authorization: `Bearer ${owner}` };
const sketch = 'data:image/png;base64,iVBORw0KGgo=';
const living = { key: 'living', name: '客廳', space: '客廳', geometry: { w: 5.6, d: 4.7, h: 2.8 }, state: { v: 1 } };
const study = { key: 'study', name: '書房', space: '書房', geometry: { w: 3.6, d: 3.2, h: 2.8 }, state: { v: 1 } };

function startServer(databaseUrl) {
  const child = spawn(process.execPath, ['scripts/dev-server.mjs'], {
    env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', DATABASE_URL: databaseUrl, PROJECT_STORAGE_ENABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let output = '';
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const address = output.match(/dev server (http:\/\/127\.0\.0\.1:\d+)/);
      if (address) resolve(address[1]);
    });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.once('close', () => reject(new Error(`Development server exited before listening: ${output}`)));
  });
  return { ready, stop: async () => { child.kill(); await closed; } };
}

let url;
try { url = await resetTestDatabase(); } catch (error) {
  if (error.code !== 'ECONNREFUSED') throw error;
  console.log('# skipped: no local test database (ECONNREFUSED)');
}

describe('room-edit API with local Postgres', { skip: !url }, () => {
  let server, base;

  async function call(path, { method = 'POST', payload, headers = {}, raw } = {}) {
    const all = { ...(method === 'POST' && { origin: base, 'content-type': 'application/json' }), ...auth, ...headers };
    const response = await fetch(base + path, {
      method,
      headers: Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined)),
      body: raw ?? (payload === undefined ? undefined : JSON.stringify(payload)),
    });
    assert.equal(response.headers.get('x-api-version'), '1');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return { status: response.status, headers: response.headers, data: await response.json() };
  }
  const edit = (projectId, body, options) => call('/api/room-edit', { payload: { projectId, operationId: randomUUID(), ...body }, ...options });
  const history = (projectId, room, suffix = '', headers) => call(`/api/room-history?id=${projectId}&room=${room}${suffix}`, { method: 'GET', headers });
  function error(result, status, code) {
    assert.equal(result.status, status, JSON.stringify(result.data));
    assert.equal(result.data.error.code, code);
    assert.match(result.data.error.message, /^[\p{Script=Han}，。]+$/u);
  }
  async function project(rooms = [living, study]) {
    const got = await call('/api/projects', { payload: { ownerKey: owner, name: '新家', rooms } });
    assert.equal(got.status, 201, JSON.stringify(got.data));
    return got.data.project.id;
  }
  const stored = async (id, room) => (await query('select state, geometry, version from rooms where project_id = $1 and room_key = $2', [id, room]))[0];
  const events = async (id) => (await query('select count(*)::int as n from layout_events where project_id = $1', [id]))[0].n;

  before(async () => {
    process.env.DATABASE_URL = url;
    server = startServer(url);
    base = await server.ready;
  });
  after(async () => { await server?.stop(); await closeDb(); });

  test('apply writes the new state at the next version, with results and one event', async () => {
    const id = await project();
    const got = await edit(id, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'move', target: 'table', x: -0.9, z: 0.5 }] });
    assert.equal(got.status, 200, JSON.stringify(got.data));
    assert.match(got.headers.get('x-catalog-version'), /^[0-9a-f]{12}$/);
    const { version, eventId, state, label, results, adjusted, room } = got.data;
    assert.deepEqual([version, room, label, adjusted], [2, 'living', '茶几已移動', []]);
    assert.ok(Number.isInteger(eventId));
    assert.deepEqual(results.map(({ ok }) => ok), [true]);
    assert.deepEqual(state.positions.table, { x: -0.9, z: 0.5 });
    const saved = await stored(id, 'living');
    assert.deepEqual([saved.version, saved.state.positions.table], [2, { x: -0.9, z: 0.5 }]);
    const [event] = await query("select kind, actor, label, commands from layout_events where id = $1", [eventId]);
    assert.deepEqual(event, { kind: 'apply', actor: 'owner', label: '茶几已移動', commands: [{ op: 'move', target: 'table', x: -0.9, z: 0.5 }] });
  });

  test('a stale baseVersion is 409 version_conflict with currentVersion, and nothing is written', async () => {
    const id = await project();
    const move = (baseVersion) => edit(id, { room: 'living', action: 'apply', baseVersion, commands: [{ op: 'move', target: 'table', x: -1, z: 0 }] });
    assert.equal((await move(1)).status, 200);
    const before = await events(id);
    const stale = await move(1);
    error(stale, 409, 'version_conflict');
    assert.equal(stale.data.currentVersion, 2);
    assert.equal(await events(id), before);
    error(await edit(id, { room: 'nope', action: 'apply', baseVersion: 1, commands: [{ op: 'reset' }] }), 404, 'not_found');
  });

  test('a retried operation returns its receipt; the same id with another request is 409 operation_id_reused', async () => {
    const id = await project();
    const body = { projectId: id, operationId: randomUUID(), room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'remove', target: 'plant' }] };
    const first = await call('/api/room-edit', { payload: body });
    assert.equal(first.status, 200, JSON.stringify(first.data));
    await edit(id, { room: 'living', action: 'apply', baseVersion: 2, commands: [{ op: 'remove', target: 'lamp' }] });
    const again = await call('/api/room-edit', { payload: { commands: body.commands, baseVersion: 1, action: 'apply', room: 'living', operationId: body.operationId, projectId: id } });
    assert.equal(again.status, 200);
    assert.deepEqual(again.data, first.data);
    error(await call('/api/room-edit', { payload: { ...body, commands: [{ op: 'remove', target: 'sofa' }] } }), 409, 'operation_id_reused');
    assert.equal((await stored(id, 'living')).version, 3);
  });

  test('concurrent retries of one operation all get its single receipt; a different request with that id never does', async () => {
    const id = await project();
    const before = await events(id);
    // Several rounds: a retry can lose at the write's version check, at the unique operation id, or already when it
    // reads the room after the winner committed. Each round alternates removing and restoring the table.
    for (let round = 0; round < 5; round++) {
      const body = { projectId: id, operationId: randomUUID(), room: 'living', action: 'apply', baseVersion: round + 1,
        commands: [{ op: round % 2 ? 'restore' : 'remove', target: 'table' }] };
      const same = await Promise.all(Array.from({ length: 8 }, () => call('/api/room-edit', { payload: body })));
      assert.deepEqual(same.map(({ status }) => status), Array(8).fill(200), JSON.stringify(same.map(({ data }) => data.error)));
      for (const { data } of same) assert.deepEqual(data, same[0].data);
      assert.equal(await events(id), before + round + 1);
      assert.equal((await stored(id, 'living')).version, round + 2);
    }
    // The table is removed again (rounds 0, 2, 4), at version 6.
    const base = 6;

    // Racing requests that share an id but differ: one commits, every other one is operation_id_reused, never a replay.
    const operationId = randomUUID();
    const targets = ['plant', 'lamp', 'sidetable', 'rug', 'chair', 'sofa'];
    const mixed = await Promise.all(targets.map((target) => call('/api/room-edit', { payload:
      { projectId: id, operationId, room: 'living', action: 'apply', baseVersion: base, commands: [{ op: 'remove', target }] } })));
    const statuses = mixed.map(({ status, data }) => (status === 200 ? 200 : data.error.code));
    assert.equal(statuses.filter((status) => status === 200).length, 1, JSON.stringify(statuses));
    assert.equal(statuses.filter((status) => status === 'operation_id_reused').length, targets.length - 1, JSON.stringify(statuses));
    const winner = mixed.find(({ status }) => status === 200).data;
    assert.deepEqual(winner.state.removed.filter((key) => targets.includes(key)), [targets[mixed.findIndex(({ status }) => status === 200)]]);
    assert.equal(await events(id), before + 6);

    // Different operations racing on one base version: one wins, the rest are version conflicts.
    // (Putting the table back is valid whatever the previous race removed.)
    const racing = await Promise.all([1, 2, 3].map(() => edit(id, { room: 'living', action: 'apply', baseVersion: base + 1,
      commands: [{ op: 'restore', target: 'table' }] })));
    const codes = racing.map(({ status, data }) => (status === 200 ? 200 : data.error.code)).sort();
    assert.deepEqual(codes, [200, 'version_conflict', 'version_conflict'].sort());
  });

  test('only valid commands are applied; none valid is 422 no_valid_commands with every reason', async () => {
    const id = await project();
    const mixed = await edit(id, { room: 'living', action: 'apply', baseVersion: 1,
      commands: [{ op: 'remove', target: 'plant' }, { op: 'remove', target: 'nothing' }, { op: 'fly' }] });
    assert.equal(mixed.status, 200, JSON.stringify(mixed.data));
    assert.deepEqual(mixed.data.results.map(({ ok }) => ok), [true, false, false]);
    assert.ok(mixed.data.results[1].reason.length > 0);
    const none = await edit(id, { room: 'living', action: 'apply', baseVersion: 2, commands: [{ op: 'fly' }] });
    error(none, 422, 'no_valid_commands');
    assert.deepEqual(none.data.results.map(({ ok }) => ok), [false]);
    assert.equal((await stored(id, 'living')).version, 2);
  });

  test("the living room's sofa and chair colourways stay on the page", async () => {
    const id = await project();
    const got = await edit(id, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'swap', target: 'sofa', variant: 1 }] });
    error(got, 422, 'no_valid_commands');
    assert.match(got.data.results[0].reason, /只能在頁面上改/);
  });

  test('an own piece keeps its sketch in room_sketches, not in the state', async () => {
    const id = await project();
    const got = await edit(id, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'own', w: 60, d: 40, h: 80, label: '舊書櫃', sketch }] });
    assert.equal(got.status, 200, JSON.stringify(got.data));
    const [piece] = got.data.state.own;
    assert.equal(piece.sketch, undefined);
    assert.deepEqual(await query('select piece_id, data_url from room_sketches where project_id = $1', [id]), [{ piece_id: piece.id, data_url: sketch }]);
  });

  test('undo and redo are project-wide, write new versions and keep the history', async () => {
    const id = await project();
    const a = await edit(id, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'remove', target: 'plant' }] });
    const b = await edit(id, { room: 'study', action: 'apply', baseVersion: 1, commands: [{ op: 'remove', target: 'plant' }] });
    assert.deepEqual([a.status, b.status], [200, 200]);

    // The newest edit was in the study: undo there first, even when the client asks from the living room.
    const wrongRoom = await edit(id, { room: 'living', action: 'undo', baseVersion: 2 });
    error(wrongRoom, 409, 'version_conflict');
    assert.deepEqual([wrongRoom.data.currentVersion, wrongRoom.data.room], [2, 'study']);
    const undoB = await edit(id, { action: 'undo', baseVersion: 2 });
    assert.equal(undoB.status, 200, JSON.stringify(undoB.data));
    assert.deepEqual([undoB.data.room, undoB.data.version, undoB.data.label], ['study', 3, b.data.label]);
    assert.ok(!undoB.data.state.removed.includes('plant'));
    const undoA = await edit(id, { room: 'living', action: 'undo', baseVersion: 2 });
    assert.deepEqual([undoA.data.room, undoA.data.version], ['living', 3]);
    assert.ok(!undoA.data.state.removed.includes('plant'));
    error(await edit(id, { action: 'undo', baseVersion: 3 }), 409, 'nothing_to_undo');

    // Redo replays the newest undo first.
    const redoA = await edit(id, { action: 'redo', baseVersion: 3 });
    assert.deepEqual([redoA.data.room, redoA.data.version], ['living', 4]);
    assert.ok(redoA.data.state.removed.includes('plant'));
    const redoB = await edit(id, { action: 'redo', baseVersion: 3 });
    assert.deepEqual([redoB.data.room, redoB.data.version], ['study', 4]);
    error(await edit(id, { action: 'redo', baseVersion: 4 }), 409, 'nothing_to_redo');
    // Undo again, then a new edit in that room ends its redo.
    await edit(id, { action: 'undo', baseVersion: 4 });
    await edit(id, { room: 'study', action: 'apply', baseVersion: 5, commands: [{ op: 'remove', target: 'plant' }] });
    assert.equal((await stored(id, 'study')).version, 6);
    error(await edit(id, { action: 'redo', baseVersion: 6 }), 409, 'nothing_to_redo');

    const kinds = await query('select room_key, version, kind, reverted from layout_events where project_id = $1 order by id', [id]);
    assert.deepEqual(kinds.map(({ room_key, version, kind }) => `${room_key}:${version}:${kind}`), [
      'living:1:import', 'study:1:import', 'living:2:apply', 'study:2:apply', 'study:3:undo', 'living:3:undo',
      'living:4:redo', 'study:4:redo', 'study:5:undo', 'study:6:apply']);
  });

  test('resize follows the furniture-outside rule: ask first, then clamp or remove; a nudge is just adjusted', async () => {
    const id = await project();
    const placed = await edit(id, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'move', target: 'chair', x: 2.3, z: 0.2 }] });
    assert.equal(placed.status, 200, JSON.stringify(placed.data));
    const chair = placed.data.state.positions.chair;
    const shrink = (body) => edit(id, { room: 'living', action: 'resize', baseVersion: 2, geometry: { w: 3.6, d: 3.4 }, ...body });

    const asked = await shrink();
    error(asked, 422, 'furniture_outside');
    assert.deepEqual(asked.data.pieces.map(({ id: key }) => key), ['chair']);
    assert.equal((await stored(id, 'living')).version, 2);

    const kept = await shrink({ clampOutside: true });
    assert.equal(kept.status, 200, JSON.stringify(kept.data));
    assert.deepEqual(kept.data.geometry, { w: 3.6, d: 3.4, h: 2.8 });
    assert.deepEqual(kept.data.replaced, ['chair']);
    assert.deepEqual(kept.data.adjusted, [{ room: 'living', id: 'chair', from: chair, to: { x: 1.375, z: 0.2 } }]);
    const saved = await stored(id, 'living');
    assert.deepEqual([saved.version, saved.geometry.w, saved.state.positions.chair], [3, 3.6, { x: 1.375, z: 0.2 }]);

    // Undo the chair move after the shrink: the restored state is checked against the new size too.
    const undo = await edit(id, { action: 'undo', baseVersion: 3 });
    assert.equal(undo.status, 200, JSON.stringify(undo.data));
    assert.equal(undo.data.state.positions.chair, undefined);

    // Small overhang after a resize: pulled back and written without asking.
    const id2 = await project();
    await edit(id2, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'move', target: 'table', x: 2.3, z: 0 }] });
    const nudge = await edit(id2, { room: 'living', action: 'resize', baseVersion: 2, geometry: { w: 4.9 } });
    assert.equal(nudge.status, 200, JSON.stringify(nudge.data));
    assert.deepEqual(nudge.data.adjusted.map(({ id: key, to }) => [key, to]), [['table', { x: 2.14, z: 0 }]]);

    const removed = await edit(id2, { room: 'living', action: 'resize', baseVersion: 3, geometry: { w: 2.2 }, removeOutside: [{ room: 'living', id: 'chair' }] });
    error(removed, 400, 'invalid_request');   // no chair is outside: the removal names nothing to remove
    error(await edit(id2, { room: 'living', action: 'resize', baseVersion: 3, geometry: { w: 99 } }), 400, 'invalid_request');
  });

  test('history lists one room newest first, with a cursor', async () => {
    const id = await project();
    let version = 1;
    for (const target of ['plant', 'lamp', 'sidetable']) {
      const got = await edit(id, { room: 'living', action: 'apply', baseVersion: version, commands: [{ op: 'remove', target }] });
      assert.equal(got.status, 200, JSON.stringify(got.data));
      version = got.data.version;
    }
    const page = await history(id, 'living', '&limit=2');
    assert.equal(page.status, 200);
    assert.deepEqual(page.data.items.map(({ version: v, kind }) => `${v}:${kind}`), ['4:apply', '3:apply']);
    const item = page.data.items[0];
    assert.deepEqual(Object.keys(item).sort(), ['actor', 'aiSentence', 'createdAt', 'eventId', 'kind', 'label', 'version']);
    assert.equal(item.actor, 'owner');
    const rest = await history(id, 'living', `&limit=2&cursor=${page.data.nextCursor}`);
    assert.deepEqual(rest.data.items.map(({ version: v, kind }) => `${v}:${kind}`), ['2:apply', '1:import']);
    assert.equal(rest.data.nextCursor, null);
    error(await history(id, 'living', '', { authorization: undefined }), 401, 'unauthorized');
    error(await history(id, 'living', '', { authorization: `Bearer ${other}` }), 404, 'not_found');
    error(await history(id, 'nope'), 404, 'not_found');
    error(await history(id, 'living', '&limit=101'), 400, 'invalid_request');
    error(await history(id, 'living', '&cursor=x'), 400, 'invalid_request');
    error(await history(id, 'living', '', { origin: 'https://other.example' }), 403, 'forbidden');
  });

  // AD-097: api/room-edit.js serves room-history through the vercel.json rewrite. These also pass on the old
  // two-function layout: the public route answers exactly as before.
  test('room-history through the rewrite: same answers with a trailing slash; methods stay apart', async () => {
    const id = await project();
    const got = await edit(id, { room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'remove', target: 'plant' }] });
    assert.equal(got.status, 200, JSON.stringify(got.data));
    const plain = await call(`/api/room-history?id=${id}&room=living&limit=1`, { method: 'GET' });
    const slash = await call(`/api/room-history/?id=${id}&room=living&limit=1`, { method: 'GET' });
    assert.equal(plain.status, 200);
    assert.equal(slash.status, 200);
    assert.deepEqual(slash.data, plain.data);
    assert.equal(plain.data.items.length, 1);
    assert.equal(plain.data.items[0].version, 2);
    assert.equal(typeof plain.data.nextCursor, 'string');
    error(await call(`/api/room-history/?id=${id}&room=nope`, { method: 'GET' }), 404, 'not_found');
    error(await call(`/api/room-history?id=${id}&room=living&extra=1`, { method: 'GET' }), 400, 'invalid_request');
    error(await call(`/api/room-history?id=${id}&room=living&room=living`, { method: 'GET' }), 400, 'invalid_request');
    const post = await call(`/api/room-history?id=${id}&room=living`, { payload: {} });
    error(post, 405, 'invalid_request');
    assert.equal(post.headers.get('allow'), 'GET');
    const get = await call(`/api/room-edit?id=${id}&room=living`, { method: 'GET' });
    error(get, 405, 'invalid_request');
    assert.equal(get.headers.get('allow'), 'POST');
  });

  test('requests need the owner key, a matching Origin and a well-formed, bounded body', async () => {
    const id = await project();
    const body = { projectId: id, operationId: randomUUID(), room: 'living', action: 'apply', baseVersion: 1, commands: [{ op: 'reset' }] };
    const before = await events(id);
    error(await call('/api/room-edit', { payload: body, headers: { authorization: undefined } }), 401, 'unauthorized');
    error(await call('/api/room-edit', { payload: body, headers: { authorization: `Bearer ${other}` } }), 404, 'not_found');
    error(await call('/api/room-edit', { payload: body, headers: { origin: 'https://other.example' } }), 403, 'forbidden');
    error(await call('/api/room-edit', { payload: body, headers: { 'sec-fetch-site': 'cross-site' } }), 403, 'forbidden');
    error(await call(`/api/room-edit?t=${owner}`, { payload: body }), 403, 'forbidden');
    error(await call('/api/room-edit', { method: 'GET' }), 405, 'invalid_request');
    for (const bad of [
      { ...body, operationId: 'x' }, { ...body, baseVersion: 0 }, { ...body, action: 'fly' }, { ...body, extra: 1 },
      { ...body, commands: [] }, { ...body, commands: ['move'] }, { ...body, room: undefined },
      { ...body, source: 'ai', proposalId: randomUUID() },                          // no such AI request
      { ...body, proposalId: randomUUID() },                                         // a proposal needs source ai
      { ...body, clampOutside: 'yes' },
    ]) error(await call('/api/room-edit', { payload: bad }), 400, 'invalid_request');
    error(await call('/api/room-edit', { raw: '{' }), 400, 'invalid_request');
    error(await call('/api/room-edit', { payload: { ...body, commands: Array.from({ length: 21 }, () => ({ op: 'reset' })) } }), 413, 'too_large');
    error(await call('/api/room-edit', { raw: JSON.stringify({ ...body, pad: 'x'.repeat(260 * 1024) }) }), 413, 'too_large');
    assert.equal(await events(id), before);
  });

  test('writes are limited to 120 per project per minute', async () => {
    const id = await project();
    const stale = () => edit(id, { room: 'living', action: 'apply', baseVersion: 99, commands: [{ op: 'reset' }] });
    // The local counter is a fixed one-minute window: a rollover during the loop may allow up to 120 more.
    let allowed = 0, limited;
    while (allowed <= 240) {
      const got = await stale();
      if (got.status === 429) { limited = got; break; }
      assert.equal(got.status, 409);
      allowed++;
    }
    assert.ok(allowed >= 120 && allowed <= 240, `${allowed} writes before 429`);
    error(limited, 429, 'busy');
    assert.equal(limited.data.error.limit, 'project-write');
    assert.equal(limited.headers.get('retry-after'), '60');
  });
});
