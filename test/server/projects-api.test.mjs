import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { closeDb, query } from '../../server/db.js';
import { sha256, writeRoomState } from '../../server/rooms-sql.js';
import { checkHome, homeFromLegacy } from '../../prototype/fast-route/lib/home-model.js';

const owner = 'o'.repeat(43), other = 'a'.repeat(43), token = 't'.repeat(43);
const auth = { authorization: `Bearer ${owner}` };
const sketch = 'data:image/png;base64,iVBORw0KGgo=';
const room = (key = 'living') => ({
  key, name: '客廳', space: '客廳', geometry: { w: 5.6, d: 4.7, h: 12, windowType: '無窗' },
  state: { v: 1, positions: { sofa: { x: 1, z: 2 } } },
});
const body = (overrides = {}) => ({ ownerKey: owner, name: '新家', rooms: [room()], ...overrides });

function startServer(databaseUrl) {
  // Do not load .env.local or any credentials. Run the real route through dev-server.
  const env = { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', PROJECT_STORAGE_ENABLED: '1' };
  if (databaseUrl !== undefined) env.DATABASE_URL = databaseUrl;
  const child = spawn(process.execPath, ['scripts/dev-server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  let output = '';
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const address = output.match(/dev server (http:\/\/127\.0\.0\.1:\d+)/);
      if (address) resolve(address[1]);
    });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.once('error', reject);
    child.once('close', () => reject(new Error(`Development server exited before listening: ${output}`)));
  });
  return { ready, stop: async () => { child.kill(); await closed; } };
}

async function api(base, { method = 'GET', suffix = '', headers = {}, payload, raw } = {}) {
  const response = await fetch(base + '/api/projects' + suffix, {
    method,
    headers: { ...(method === 'POST' && { origin: base, 'content-type': 'application/json' }), ...headers },
    body: raw ?? (payload === undefined ? undefined : JSON.stringify(payload)),
  });
  assert.equal(response.headers.get('x-api-version'), '1');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-type'), /^application\/json/);
  return { status: response.status, catalog: response.headers.get('x-catalog-version'), data: await response.json() };
}

function error(result, status, code) {
  assert.equal(result.status, status, JSON.stringify(result.data));
  assert.deepEqual(Object.keys(result.data.error).sort(), ['code', 'message']);
  assert.equal(result.data.error.code, code);
  assert.match(result.data.error.message, /^[\p{Script=Han}，。]+$/u);
}

function chunkedRequest(base, raw) {
  return new Promise((resolve, reject) => {
    const req = request(base + '/api/projects', { method: 'POST', headers: { origin: base } }, (res) => {
      res.setEncoding('utf8');
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(body) }));
    });
    req.on('error', reject);
    req.write(raw.slice(0, 128 * 1024));
    req.end(raw.slice(128 * 1024));
  });
}

let url;
try { url = await resetTestDatabase(); } catch (error) {
  if (error.code !== 'ECONNREFUSED') throw error;
  console.log('# skipped: no local test database (ECONNREFUSED)');
}

describe('projects API with local Postgres', { skip: !url }, () => {
  let server, base, projectId;
  const post = (payload, options) => api(base, { method: 'POST', payload, ...options });
  const get = (id, headers = auth, suffix = '') => api(base, { suffix: `?id=${id}${suffix}`, headers });

  before(async () => {
    process.env.DATABASE_URL = url;
    server = startServer(url);
    base = await server.ready;
    const created = await post(body());
    assert.equal(created.status, 201, JSON.stringify(created.data));
    projectId = created.data.project.id;
  });
  after(async () => { await server?.stop(); await closeDb(); });

  test('creates rooms, a legacy HomeModel and import events, with only a hashed owner key', async () => {
    const first = room();
    first.state.added = [{ id: '2', item: 'lib:missing' }];
    first.state.own = [{ id: '3', w: 1, d: 1, h: 1, sketch }];
    const second = room('study');
    second.geometry.h = 2;
    const got = await post(body({ rooms: [first, second], meta: { style: 0, plan: sketch, nested: [sketch, 1] } }));
    assert.equal(got.status, 201, JSON.stringify(got.data));
    const { project, rooms, dropped } = got.data;
    assert.match(got.catalog, /^[0-9a-f]{12}$/);
    assert.match(project.id, /^p_[A-Za-z0-9_-]{22}$/);
    assert.deepEqual(project, { id: project.id, name: '新家', metaVersion: 1, homeVersion: 1, catalogVersion: got.catalog });
    assert.deepEqual(rooms, [{ key: 'living', version: 1 }, { key: 'study', version: 1 }]);
    assert.deepEqual(dropped, [{ room: 'living', id: 'lib:missing' }]);
    const [stored] = await query('select owner_key_hash, meta from projects where id = $1', [project.id]);
    assert.deepEqual(stored.owner_key_hash, sha256(owner));
    assert.deepEqual(stored.meta, { style: 0, nested: [1] });
    const persisted = await query('select room_key, state from rooms where project_id = $1 order by position', [project.id]);
    assert.deepEqual(persisted.map(({ room_key }) => room_key), ['living', 'study']);
    assert.deepEqual(persisted[0].state.own, [{ id: '3', w: 1, d: 1, h: 1 }]);
    assert.deepEqual(persisted[0].state.added, []);
    assert.deepEqual(await query('select piece_id, data_url from room_sketches where project_id = $1', [project.id]),
      [{ piece_id: '3', data_url: sketch }]);
    assert.equal((await query('select count(*)::int as count from layout_events where project_id = $1', [project.id]))[0].count, 2);
    const [home] = await query('select model from home_versions where project_id = $1', [project.id]);
    assert.deepEqual(home.model.rooms.map(({ id }) => id), ['living', 'study']);
    assert.deepEqual(checkHome(home.model).errors, []);
  });

  test('valid explicit HomeModel is persisted with the source checksum', async () => {
    const home = homeFromLegacy([{ ...room().geometry, id: 'living', space: '客廳' }]);
    home.source.sha256 = 'ab'.repeat(32);
    const got = await post(body({ home }));
    assert.equal(got.status, 201, JSON.stringify(got.data));
    assert.deepEqual(await query("select encode(source_sha256, 'hex') as sha from home_versions where project_id = $1", [got.data.project.id]),
      [{ sha: home.source.sha256 }]);
  });

  test('concurrent imports create one project; the exact receipt survives edits and other keys get 409', async () => {
    const importId = randomUUID();
    const payload = body({ importId });
    const results = await Promise.all(Array.from({ length: 5 }, () => post(payload)));
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 200, 200, 200, 201]);
    const created = results.find(({ status }) => status === 201).data;
    for (const result of results) assert.deepEqual(result.data, created);
    await query("update projects set name = 'Updated', meta_version = 2 where id = $1", [created.project.id]);
    const replay = await post(body({ importId, name: 'Different request', rooms: [] }));
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.data, created);
    error(await post(body({ importId, ownerKey: other })), 409, 'already_imported');
    assert.equal((await query('select count(*)::int as count from rooms where project_id = $1', [created.project.id]))[0].count, 1);
  });

  test('owner and share token can read updated room state, and share is read-only', async () => {
    const state = { v: 1, positions: { sofa: { x: 4, z: 2 } } };
    await writeRoomState({ projectId, roomKey: 'living', baseVersion: 1, state, kind: 'apply', actor: 'owner' });
    await query('update projects set share_token_hash = $2 where id = $1', [projectId, sha256(token)]);
    const got = await get(projectId);
    assert.equal(got.status, 200);
    assert.equal(got.data.project.readOnly, false);
    assert.equal(got.catalog, got.data.project.catalogVersion);
    assert.deepEqual(got.data.rooms[0].state, state);
    assert.equal(got.data.rooms[0].version, 2);
    assert.ok(Number.isFinite(Date.parse(got.data.rooms[0].updatedAt)));
    assert.equal(got.data.undo.room, 'living');
    const share = await get(projectId, {}, `&t=${token}`);
    assert.equal(share.status, 200);
    assert.equal(share.data.project.readOnly, true);
    assert.deepEqual(share.data.rooms, got.data.rooms);
    assert.equal(share.data.undo, null);
    assert.equal(JSON.stringify(share.data).includes(token), false);
    error(await post(body(), { suffix: `?id=${projectId}&t=${token}` }), 403, 'forbidden');
  });

  test('missing credentials get 401 and wrong credentials match the unknown-project response', async () => {
    error(await get(projectId, {}), 401, 'unauthorized');
    const missing = await get(`p_${'z'.repeat(22)}`);
    error(missing, 404, 'not_found');
    assert.deepEqual(await get(projectId, { authorization: `Bearer ${other}` }), missing);
    assert.deepEqual(await get(projectId, {}, `&t=${other}`), missing);
    assert.deepEqual(await get(projectId, { authorization: 'Basic invalid' }), missing);
  });

  test('GET may omit Origin; POST requires it and both reject mismatched or cross-site requests', async () => {
    assert.equal((await get(projectId)).status, 200);
    assert.equal((await get(projectId, { ...auth, origin: base })).status, 200);
    error(await get(projectId, { ...auth, origin: 'https://other.example' }), 403, 'forbidden');
    error(await get(projectId, { ...auth, 'sec-fetch-site': 'cross-site' }), 403, 'forbidden');
    error(await post(body(), { headers: { origin: base, 'sec-fetch-site': 'cross-site' } }), 403, 'forbidden');
    error(await post(body(), { headers: { origin: 'https://other.example' } }), 403, 'forbidden');
    const noOrigin = await fetch(base + '/api/projects', { method: 'POST', body: JSON.stringify(body()) });
    error({ status: noOrigin.status, data: await noOrigin.json() }, 403, 'forbidden');
  });

  test('rejects invalid fields, room states, geometry and payload limits without writes', async () => {
    const counts = () => query(`select (select count(*) from projects) as projects,
      (select count(*) from rooms) as rooms, (select count(*) from layout_events) as events,
      (select count(*) from home_versions) as homes, (select count(*) from room_sketches) as sketches`);
    const before = await counts();
    for (const payload of [
      body({ ownerKey: 'short' }), body({ importId: 'no' }), body({ name: 1 }), body({ rooms: [room(), room()] }),
      body({ rooms: [{ ...room(), state: { v: 2 } }] }),
      body({ rooms: [{ ...room(), state: { v: 1, own: [{ w: {}, d: 1, h: 1 }] } }] }),
      body({ rooms: [{ ...room(), state: { v: 1, positions: { sofa: { x: '1', z: 0 } } } }] }),
      body({ rooms: [{ ...room(), state: { v: 1, positions: { sofa: { x: 1 } } } }] }),
      body({ rooms: [{ ...room(), geometry: { ...room().geometry, h: 12.1 } }] }),
      body({ home: { schema: 'homemodel/1', units: 'm', rooms: [null], walls: [], openings: [], storeys: [] } }),
    ]) error(await post(payload), 400, 'invalid_request');
    error(await post(undefined, { raw: '{' }), 400, 'invalid_request');
    const home = homeFromLegacy([{ ...room().geometry, id: 'living', space: '客廳' }]);
    home.rooms[0].polygon.reverse();
    error(await post(body({ home })), 422, 'invalid_home');
    error(await post(body({ rooms: Array.from({ length: 31 }, (_, i) => room(`room-${i}`)) })), 413, 'too_large');
    error(await post(body({ rooms: [{ ...room(), state: { v: 1, materials: { wall: '牆'.repeat(24_000) } } }] })), 413, 'too_large');
    error(await post(body({ rooms: [{ ...room(), sketches: { '3': sketch + 'a'.repeat(201 * 1024) } }] })), 413, 'too_large');
    const oversized = JSON.stringify(body({ meta: { note: 'x'.repeat(256 * 1024) } }));
    error(await post(undefined, { raw: oversized }), 413, 'too_large');
    error(await chunkedRequest(base, oversized), 413, 'too_large');
    assert.deepEqual(await counts(), before);
  });

  describe('furniture outside the room', () => {
    // 客廳 5.6 × 4.7 (walls at x = ±2.8). The coffee table is 0.62 wide: at x = 2.8 exactly half of it is outside.
    const placed = (state, geometry = {}) => ({ ...room(), geometry: { ...room().geometry, ...geometry }, state: { v: 1, ...state } });
    const counts = async () => (await query(`select (select count(*) from projects) as projects, (select count(*) from rooms) as rooms,
      (select count(*) from layout_events) as events, (select count(*) from room_sketches) as sketches`))[0];
    const stored = async (id) => (await query('select state from rooms where project_id = $1', [id]))[0].state;

    test('at most half outside is pulled back in, written, and listed in adjusted', async () => {
      const got = await post(body({ rooms: [placed({ positions: { table: { x: 2.8, z: 0 } } })] }));
      assert.equal(got.status, 201, JSON.stringify(got.data));
      assert.deepEqual(got.data.adjusted, [{ room: 'living', id: 'table', from: { x: 2.8, z: 0 }, to: { x: 2.49, z: 0 } }]);
      assert.deepEqual((await stored(got.data.project.id)).positions.table, { x: 2.49, z: 0 });
    });

    test('more than half outside answers 422 furniture_outside and writes nothing', async () => {
      const before = await counts();
      for (const state of [
        { positions: { table: { x: 2.81, z: 0 } } },                                         // slightly more than half
        { positions: { table: { x: 999, z: -999 } } },                                       // entirely outside
        { positions: { chair: { x: 2.9, z: 0 } }, rotations: { chair: Math.PI / 4 } },       // turned 45°
      ]) {
        const got = await post(body({ rooms: [placed(state)] }));
        error(got, 422, 'furniture_outside');
        const [piece] = got.data.pieces;
        assert.deepEqual(Object.keys(piece).sort(), ['id', 'label', 'outsideRatio', 'removable', 'room']);
        assert.equal(piece.room, 'living');
        assert.ok(piece.outsideRatio > 0.5 && piece.outsideRatio <= 1);
      }
      assert.deepEqual(await counts(), before);
    });

    test('removeOutside deletes the named pieces (and their sketches), then the rest of the rule applies', async () => {
      const state = { positions: { table: { x: 999, z: 0 }, sofa: { x: -2.6, z: 0 } }, own: [{ id: '7', w: 100, d: 100, h: 50, x: 9, z: 0, sketch }] };
      const got = await post(body({ rooms: [placed(state)], removeOutside: [{ room: 'living', id: 'table' }, { room: 'living', id: 'own:7' }] }));
      assert.equal(got.status, 201, JSON.stringify(got.data));
      assert.deepEqual(got.data.adjusted.map(({ id }) => id), ['sofa']);
      const saved = await stored(got.data.project.id);
      assert.ok(saved.removed.includes('table'));
      assert.equal(saved.positions.table, undefined);
      assert.deepEqual(saved.own, []);
      assert.deepEqual(await query('select piece_id from room_sketches where project_id = $1', [got.data.project.id]), []);
    });

    test('clampOutside pulls pieces that are more than half outside back in', async () => {
      const got = await post(body({ rooms: [placed({ positions: { table: { x: 999, z: -999 } } })], clampOutside: true }));
      assert.equal(got.status, 201, JSON.stringify(got.data));
      assert.deepEqual(got.data.adjusted, [{ room: 'living', id: 'table', from: { x: 999, z: -999 }, to: { x: 2.49, z: -1.825 } }]);
    });

    test('removeOutside naming no such piece, room, or a piece that is not mostly outside is 400 without writes', async () => {
      const before = await counts();
      const outside = placed({ positions: { table: { x: 999, z: 0 } } });
      for (const extra of [
        { removeOutside: [{ room: 'living', id: 'nope' }] },
        { removeOutside: [{ room: 'study', id: 'table' }] },
        { removeOutside: [{ room: 'living', id: 'sofa' }], clampOutside: true },
        { removeOutside: ['table'] },
        { removeOutside: [{ room: 'living', id: 'table', extra: 1 }] },
        { clampOutside: 'yes' },
      ]) error(await post(body({ rooms: [outside], ...extra })), 400, 'invalid_request');
      assert.deepEqual(await counts(), before);
    });

    test('a retried import returns the same adjusted list', async () => {
      const importId = randomUUID();
      const payload = body({ importId, rooms: [placed({ positions: { table: { x: 2.8, z: 0 } } })] });
      const first = await post(payload);
      const again = await post(payload);
      assert.deepEqual([first.status, again.status], [201, 200]);
      assert.deepEqual(again.data, first.data);
      assert.equal(first.data.adjusted.length, 1);
    });

    test('a room made smaller after furnishing is saved after the homeowner chooses', async () => {
      // The editor keeps positions when the room size changes: an armchair placed at (2.2, 1.8) in 5.6 × 4.7 is
      // mostly outside a 3.6 × 3.4 room. The first save asks; either answer then saves.
      const shrunk = placed({ positions: { chair: { x: 2.2, z: 1.8 } } }, { w: 3.6, d: 3.4 });
      const asked = await post(body({ rooms: [shrunk] }));
      error(asked, 422, 'furniture_outside');
      assert.deepEqual(asked.data.pieces.map(({ id }) => id), ['chair']);
      const kept = await post(body({ rooms: [shrunk], clampOutside: true }));
      assert.equal(kept.status, 201, JSON.stringify(kept.data));
      assert.deepEqual((await stored(kept.data.project.id)).positions.chair, { x: 1.375, z: 1.275 });
      const deleted = await post(body({ rooms: [shrunk], removeOutside: [{ room: 'living', id: 'chair' }] }));
      assert.equal(deleted.status, 201, JSON.stringify(deleted.data));
      assert.ok((await stored(deleted.data.project.id)).removed.includes('chair'));
    });
  });

  test('older imported projects without a receipt can be read and replayed', async () => {
    const importId = randomUUID();
    await query('update projects set import_id = $2 where id = $1', [projectId, importId]);
    const got = await post(body({ importId }));
    assert.equal(got.status, 200);
    assert.equal(got.data.project.id, projectId);
    assert.equal(got.data.rooms[0].key, 'living');
  });
});

test('the API returns safe 503 errors for an absent or unreachable database', async (t) => {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  for (const databaseUrl of [undefined, `postgres://interior@127.0.0.1:${port}/interior_test`]) {
    const server = startServer(databaseUrl);
    t.after(server.stop);
    const base = await server.ready;
    error(await api(base, { method: 'POST', payload: body() }), 503, 'db_unavailable');
    error(await api(base, { suffix: `?id=p_${'z'.repeat(22)}`, headers: auth }), 503, 'db_unavailable');
    // A second request also reaches the live HTTP handler after the database error.
    error(await api(base, { suffix: `?id=p_${'z'.repeat(22)}` }), 401, 'unauthorized');
  }
});
