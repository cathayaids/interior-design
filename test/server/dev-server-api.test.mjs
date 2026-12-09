// The dev server must tell a missing API route (404) from one that exists but fails to load (500, logged).
// A broken import used to be swallowed as 404, which hid a moved module behind "route not found".
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';

const script = resolve('scripts/dev-server.mjs');
let dir, child, closed, base, output = '';

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dev-server-api-'));
  await mkdir(join(dir, 'api'));
  await writeFile(join(dir, 'api', 'ok.js'), 'export default (req, res) => res.end("ok");\n');
  await writeFile(join(dir, 'api', 'broken.js'), "import { nope } from './does-not-exist.js';\nexport default () => nope;\n");
  await writeFile(join(dir, 'api', 'throws.js'), "throw new Error('boom on load');\n");
  child = spawn(process.execPath, [script], {
    cwd: dir, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', EDIT_AI_LOG_DIR: join(dir, 'ai-log') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  closed = once(child, 'close');
  child.stderr.on('data', (chunk) => { output += chunk; });
  base = await new Promise((ok, fail) => {
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/dev server (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) ok(match[1]);
    });
    child.once('close', () => fail(new Error(`dev server exited: ${output}`)));
  });
});

after(async () => {
  child?.kill();
  await closed;
  await rm(dir, { recursive: true, force: true });
});

test('a route that loads answers normally', async () => {
  const response = await fetch(`${base}/api/ok`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ok');
});

test('a route file that does not exist is 404', async () => {
  assert.equal((await fetch(`${base}/api/missing`)).status, 404);
});

test('a route whose import is missing is 500 and logged, not 404', async () => {
  const response = await fetch(`${base}/api/broken`);
  assert.equal(response.status, 500);
  assert.equal((await response.json()).error.code, 'internal');
  assert.match(output, /api\/broken\.js failed to load/);
  assert.match(output, /does-not-exist\.js/);
});

test('a route that throws while loading is 500 and logged', async () => {
  const response = await fetch(`${base}/api/throws`);
  assert.equal(response.status, 500);
  assert.match(output, /api\/throws\.js failed to load[\s\S]*boom on load/);
});

// AD-079: a request target the URL parser cannot take used to throw outside the handler and stop the dev server.
const raw = (target, host = '127.0.0.1') => new Promise((ok, fail) => {
  const { port } = new URL(base);
  const socket = connect(Number(port), '127.0.0.1', () => {
    socket.write(`GET ${target} HTTP/1.1\r\n${host === null ? '' : `Host: ${host}\r\n`}Connection: close\r\n\r\n`);
  });
  let text = '';
  socket.on('data', (chunk) => { text += chunk; });
  socket.on('end', () => ok(Number(text.match(/^HTTP\/1\.1 (\d{3})/)?.[1])));
  socket.on('error', fail);
});

test('odd request targets get an answer and the server keeps running', async () => {
  await mkdir(join(dir, 'dist'), { recursive: true });
  await writeFile(join(dir, 'dist', 'index.html'), 'home');
  assert.equal(await raw('//'), 200);                       // the site's root page, not a crash
  assert.equal(await raw('//index.html'), 200);             // a path, never read as the host "index.html"
  assert.equal(await raw('/%E0%A4%A'), 400);                 // malformed %-escape
  assert.equal(await raw('/api/ok', 'bad host[]'), 200);     // the Host header is not used to parse the path
  assert.equal(await raw('*'), 400);                         // not a URL
  assert.equal(child.exitCode, null);
  assert.equal((await fetch(`${base}/api/ok`)).status, 200);
});
