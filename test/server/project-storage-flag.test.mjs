// PROJECT_STORAGE_ENABLED (docs/engineering/backend-api.md): the project routes stay off unless it is exactly "1", even
// with DATABASE_URL set, and room-edit writes nothing without a counter backend. Against a local test Postgres.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { after, describe, test } from 'node:test';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { closeDb, query } from '../../server/db.js';
import { setQuotaBackend } from '../../server/design-quota.js';
import { createAppServer } from '../../server/http-server.js';

const owner = 'o'.repeat(43);
const auth = { authorization: `Bearer ${owner}` };
const living = { key: 'living', name: '客廳', space: '客廳', geometry: { w: 5.6, d: 4.7, h: 2.8 }, state: { v: 1 } };
const missing = `p_${'z'.repeat(22)}`;

function startDevServer(env) {
  // No .env.local and no credentials: only what the test passes.
  const child = spawn(process.execPath, ['scripts/dev-server.mjs'], {
    env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let output = '';
  const ready = new Promise((ok, fail) => {
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const address = output.match(/dev server (http:\/\/127\.0\.0\.1:\d+)/);
      if (address) ok(address[1]);
    });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.once('close', () => fail(new Error(`dev server exited: ${output}`)));
  });
  return { ready, stop: async () => { child.kill(); await closed; } };
}

async function call(base, path, { method = 'GET', payload, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(method === 'POST' && { origin: base, 'content-type': 'application/json' }), ...auth, ...headers },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { status: response.status, data: await response.json() };
}
function unavailable(result, name) {
  assert.equal(result.status, 503, `${name}: ${JSON.stringify(result.data)}`);
  assert.equal(result.data.error.code, 'db_unavailable', name);
  assert.equal(result.data.error.message, '目前無法連線至資料庫，請稍後再試。', name);
}
const projectCount = async () => (await query('select count(*)::int as n from projects'))[0].n;

let url;
try { url = await resetTestDatabase(); } catch (error) {
  if (error.code !== 'ECONNREFUSED' || process.env.TEST_DATABASE_URL) throw error;
  console.log('# skipped: no local test database (ECONNREFUSED)');
}

describe('PROJECT_STORAGE_ENABLED with local Postgres', { skip: !url }, () => {
  after(async () => { setQuotaBackend(null); await closeDb(); });

  for (const flag of [undefined, '', '0', 'true', ' 1']) {
    test(`flag ${JSON.stringify(flag)}: every project route answers 503 and ai-status reports projects:false, with DATABASE_URL set`, async (t) => {
      process.env.DATABASE_URL = url;
      const server = startDevServer({ DATABASE_URL: url, ...(flag !== undefined && { PROJECT_STORAGE_ENABLED: flag }) });
      t.after(server.stop);
      const base = await server.ready;
      const before = await projectCount();
      unavailable(await call(base, '/api/projects', { method: 'POST', payload: { ownerKey: owner, name: '新家', rooms: [living] } }), 'create');
      unavailable(await call(base, `/api/projects?id=${missing}`), 'read');
      unavailable(await call(base, '/api/room-edit', { method: 'POST',
        payload: { projectId: missing, room: 'living', action: 'apply', operationId: randomUUID(), baseVersion: 1, commands: [{ op: 'reset' }] } }), 'room-edit');
      unavailable(await call(base, `/api/room-history?id=${missing}&room=living`), 'room-history');
      assert.equal(await projectCount(), before, 'nothing was written');
      assert.deepEqual((await call(base, '/api/ai-status')).data, { live: false, projects: false });
    });
  }

  test('flag "1": the routes reach the database and ai-status reports projects:true', async (t) => {
    const server = startDevServer({ DATABASE_URL: url, PROJECT_STORAGE_ENABLED: '1' });
    t.after(server.stop);
    const base = await server.ready;
    const created = await call(base, '/api/projects', { method: 'POST', payload: { ownerKey: owner, name: '新家', rooms: [living] } });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.deepEqual((await call(base, '/api/ai-status')).data, { live: false, projects: true });
  });

  test('room-edit without a counter backend fails closed: 503 and the room is not written', async (t) => {
    // In process, without the dev server's local counter and without Upstash, so reserveWithCount has no backend.
    const keys = ['DATABASE_URL', 'PROJECT_STORAGE_ENABLED', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];
    const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    t.after(() => { for (const key of keys) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; });
    Object.assign(process.env, { DATABASE_URL: url, PROJECT_STORAGE_ENABLED: '1' });
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    setQuotaBackend(null);
    const server = createAppServer({ root: resolve('dist'), apiDir: resolve('api') }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((done) => server.close(done)));
    const base = `http://127.0.0.1:${server.address().port}`;

    const created = await call(base, '/api/projects', { method: 'POST', payload: { ownerKey: owner, name: '新家', rooms: [living] } });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.project.id;
    const events = async () => (await query('select count(*)::int as n from layout_events where project_id = $1', [id]))[0].n;
    const eventsBefore = await events();
    const edited = await call(base, '/api/room-edit', { method: 'POST',
      payload: { projectId: id, room: 'living', action: 'apply', operationId: randomUUID(), baseVersion: 1, commands: [{ op: 'move', target: 'table', x: -0.9, z: 0.5 }] } });
    unavailable(edited, 'room-edit with no counter');
    const [row] = await query('select version from rooms where project_id = $1 and room_key = $2', [id, 'living']);
    assert.equal(row.version, 1, 'the room stays at its first version');
    assert.equal(await events(), eventsBefore, 'no new event');

    // The same request with a counter goes through, so the 503 above came from the missing counter.
    setQuotaBackend(() => 'allowed');
    const retried = await call(base, '/api/room-edit', { method: 'POST',
      payload: { projectId: id, room: 'living', action: 'apply', operationId: randomUUID(), baseVersion: 1, commands: [{ op: 'move', target: 'table', x: -0.9, z: 0.5 }] } });
    assert.equal(retried.status, 200, JSON.stringify(retried.data));
  });
});
