// AD-073 (dev-frontend review): what the deployment needs from the repo.
//   Vercel Hobby without a framework allows 12 functions: every api/*.js not starting with _ or . is one.
//   vercel.json rewrites and function settings name files that exist; the dev server serves the same /api paths.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const at = (p) => new URL(`../../${p}`, import.meta.url);
const vercel = JSON.parse(readFileSync(at('vercel.json'), 'utf8'));
const MAX_FUNCTIONS = 12;

test(`at most ${MAX_FUNCTIONS} Vercel functions (api/*.js)`, () => {
  const entries = readdirSync(at('api/')).filter((f) => /\.(m?js|ts)$/.test(f) && !/^[_.]/.test(f));
  assert.ok(entries.length <= MAX_FUNCTIONS, `${entries.length} functions: ${entries.join(', ')}; merge routes behind a rewrite (see api/catalog.js)`);
});

test('vercel.json names only functions that exist, and every /api rewrite goes to one', () => {
  for (const file of Object.keys(vercel.functions ?? {})) assert.ok(existsSync(at(file)), file);
  for (const r of (vercel.rewrites ?? []).filter((x) => x.source.startsWith('/api/'))) {
    const name = new URL(r.destination, 'http://x').pathname.slice(5);
    assert.ok(existsSync(at(`api/${name}.js`)), `${r.source} → ${r.destination}`);
  }
});

test('the dev server serves the rewritten catalogue paths, with and without a trailing slash', { skip: process.env.CATALOG_DB_PATH && 'CATALOG_DB_PATH is set' }, async () => {
  const env = { ...process.env, PORT: '0', HOST: '127.0.0.1' };
  delete env.CATALOG_DB_PATH;
  const child = spawn(process.execPath, ['--no-warnings', 'scripts/dev-server.mjs'], { cwd: new URL('../../', import.meta.url), env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const base = await new Promise((ok, fail) => {
      let out = '';
      child.stdout.on('data', (d) => { out += d; const m = /dev server (http:\/\/[^/\s]+)\//.exec(out); if (m) ok(m[1]); });
      child.on('exit', (code) => fail(new Error(`dev server exited ${code}`)));
      setTimeout(() => fail(new Error('dev server did not start')), 15000);
    });
    const doc = await (await fetch(`${base}/api/catalog-document/`)).json();
    const model = doc.assets.find((a) => a.file).file;
    for (const path of ['/api/catalog', '/api/catalog/', '/api/catalog-document', '/api/catalog-document/', model, model.replace('?', '/?')]) {
      assert.equal((await fetch(base + path)).status, 200, path);
    }
  } finally { child.kill(); }
});
