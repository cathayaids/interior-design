// ALLOWED_ORIGINS (AD-004 shared API): listed origins may call the project API from another site; everything else keeps
// the strict same-host check. No database: a request that passes the origin check reaches the DB and answers 503,
// one that does not answers 403.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, before, describe, test } from 'node:test';

const owner = 'o'.repeat(43);
const project = `p_${'z'.repeat(22)}`;
const listed = 'http://127.0.0.1:5182', other = 'http://127.0.0.1:5183';
const body = JSON.stringify({ ownerKey: owner, name: '新家', rooms: [{ key: 'living', space: '客廳', geometry: { w: 5, d: 4, h: 2.8 }, state: { v: 1 } }] });
const editBody = JSON.stringify({ projectId: project, room: 'living', action: 'apply', operationId: '6f1c1f4e-8d2b-4a51-9b7e-1f0c2a3b4c5d',
  baseVersion: 1, commands: [{ op: 'reset' }] });

function startServer(env) {
  const child = spawn(process.execPath, ['scripts/dev-server.mjs'], {
    env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', ...env }, stdio: ['ignore', 'pipe', 'pipe'],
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
    child.once('close', () => reject(new Error(`dev server exited: ${output}`)));
  });
  return { ready, output: () => output, stop: async () => { child.kill(); await closed; } };
}

function requests(base) {
  const auth = { authorization: `Bearer ${owner}` };
  const json = { 'content-type': 'application/json' };
  return {
    createProject: (headers) => fetch(`${base}/api/projects`, { method: 'POST', headers: { ...json, ...headers }, body }),
    readProject: (headers) => fetch(`${base}/api/projects?id=${project}`, { headers: { ...auth, ...headers } }),
    editRoom: (headers) => fetch(`${base}/api/room-edit`, { method: 'POST', headers: { ...json, ...auth, ...headers }, body: editBody }),
    roomHistory: (headers) => fetch(`${base}/api/room-history?id=${project}&room=living`, { headers: { ...auth, ...headers } }),
  };
}
const crossSite = (origin) => ({ origin, 'sec-fetch-site': 'cross-site' });

describe('with ALLOWED_ORIGINS', () => {
  let server, base;
  before(async () => {
    server = startServer({ ALLOWED_ORIGINS: ` ${listed} , *, http://*.example.com, https://a.example/, ftp://files.example` });
    base = await server.ready;
  });
  after(() => server?.stop());

  test('a listed origin passes on every project route, even cross-site, and gets CORS headers', async () => {
    for (const [name, call] of Object.entries(requests(base))) {
      const response = await call(crossSite(listed));
      assert.equal(response.status, 503, `${name}: ${await response.text()}`);
      assert.equal(response.headers.get('access-control-allow-origin'), listed, name);
      assert.match(response.headers.get('access-control-expose-headers'), /x-api-version/);
      assert.equal(response.headers.get('vary'), 'Origin');
    }
  });

  test('an origin that is not listed, or a cross-site request without one, is still 403 with no CORS headers', async () => {
    for (const [name, call] of Object.entries(requests(base))) {
      for (const headers of [crossSite(other), { origin: other }, { origin: 'https://a.example' }, crossSite('http://x.example.com'),
        { origin: `${listed}/` }, { origin: 'null' }]) {
        const response = await call(headers);
        assert.equal(response.status, 403, `${name} ${JSON.stringify(headers)}`);
        assert.equal(response.headers.get('access-control-allow-origin'), null);
      }
    }
  });

  test('same-host requests work as before', async () => {
    const { createProject, readProject } = requests(base);
    assert.equal((await createProject({ origin: base })).status, 503);
    assert.equal((await readProject({})).status, 503);
  });

  test('preflight: 204 with the allowed methods and headers for a listed origin, 403 otherwise', async () => {
    for (const [path, methods] of [['/api/projects', 'GET, POST'], ['/api/room-edit', 'POST'], ['/api/room-history', 'GET']]) {
      const ok = await fetch(base + path, { method: 'OPTIONS', headers: { origin: listed, 'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization, content-type' } });
      assert.equal(ok.status, 204, path);
      assert.equal(ok.headers.get('access-control-allow-origin'), listed);
      assert.equal(ok.headers.get('access-control-allow-methods'), methods);
      assert.equal(ok.headers.get('access-control-allow-headers'), 'authorization, content-type');
      const no = await fetch(base + path, { method: 'OPTIONS', headers: { origin: other, 'access-control-request-method': 'POST' } });
      assert.equal(no.status, 403, path);
      assert.equal(no.headers.get('access-control-allow-origin'), null);
    }
  });

  test('ai-status answers a listed origin with CORS, so the page can learn whether projects are on', async () => {
    const response = await fetch(`${base}/api/ai-status`, { headers: crossSite(listed) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), listed);
    assert.deepEqual(await response.json(), { live: false, projects: false });
    assert.equal((await fetch(`${base}/api/ai-status`, { headers: crossSite(other) })).headers.get('access-control-allow-origin'), null);
  });

  test('entries that are not exact origins are ignored and logged', () => {
    for (const entry of ['*', 'http://*.example.com', 'https://a.example/', 'ftp://files.example']) {
      assert.ok(server.output().includes(`ignoring "${entry}"`), entry);
    }
  });
});

describe('without ALLOWED_ORIGINS (the default)', () => {
  let server, base;
  before(async () => { server = startServer({}); base = await server.ready; });
  after(() => server?.stop());

  test('only the same host passes; any other origin is 403', async () => {
    for (const [name, call] of Object.entries(requests(base))) {
      const response = await call(crossSite(listed));
      assert.equal(response.status, 403, name);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
      assert.equal((await call({ origin: listed })).status, 403, name);
    }
    assert.equal((await requests(base).createProject({ origin: base })).status, 503);
    assert.equal((await fetch(`${base}/api/projects`, { method: 'OPTIONS', headers: { origin: listed } })).status, 403);
  });
});
