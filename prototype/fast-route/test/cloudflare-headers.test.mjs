// #217: Cloudflare (Workers static assets) answers with the same response headers and trailing slash as Vercel.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');

/** Headers Vercel sends for a path: every matching rule in order, a later value replacing an earlier one. */
function vercelHeaders(path) {
  const headers = {};
  for (const rule of JSON.parse(read('vercel.json')).headers) {
    if (!new RegExp('^' + rule.source + '$').test(path)) continue;
    for (const {key, value} of rule.headers) headers[key.toLowerCase()] = value;
  }
  return headers;
}

/** Headers Cloudflare sends for a path from a _headers file: matching blocks in order, `! Name` removes a header, and a
 *  header set again without removing it first is joined with a comma (as Cloudflare does). */
function cloudflareHeaders(path, file) {
  const headers = {};
  let applies = false;
  for (const line of file.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      applies = new RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(path);
      continue;
    }
    if (!applies) continue;
    const detach = line.trim().match(/^!\s*(.+)$/);
    if (detach) { delete headers[detach[1].toLowerCase()]; continue; }
    const [, key, value] = line.trim().match(/^([^:]+):\s*(.*)$/);
    const name = key.toLowerCase();
    headers[name] = headers[name] === undefined ? value : headers[name] + ', ' + value;
  }
  return headers;
}

test('#217: the Cloudflare _headers file sends what vercel.json sends, including the camera-only policy on /capture/', () => {
  const file = read('deploy/cloudflare/_headers');
  for (const path of ['/', '/oak.js', '/fast-route/', '/style-studio/prototype/', '/capture/', '/capture/room-capture.js']) {
    assert.deepEqual(cloudflareHeaders(path, file), vercelHeaders(path), path);
  }
  assert.match(vercelHeaders('/capture/')['permissions-policy'], /camera=\(self\)/);
  assert.match(vercelHeaders('/')['permissions-policy'], /camera=\(\)/);
});

test('#217: wrangler.jsonc deploys the live Worker, serves dist/ with a trailing slash on folders and a 404 for unknown paths', () => {
  const {name, assets} = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(name, 'interior-design', 'another name would deploy a second Worker beside the live one');
  assert.equal(JSON.parse(read('vercel.json')).trailingSlash, true);
  // auto, not force: force sends looks.html to looks/, where its relative catalog.js and room3d.js are 404s.
  assert.deepEqual(assets, {directory:'./dist', html_handling:'auto-trailing-slash', not_found_handling:'none'});
});

test('#217: the deploy uses an exact wrangler version from its own lockfile', () => {
  const {wrangler} = JSON.parse(read('deploy/cloudflare/package.json')).dependencies;
  assert.match(wrangler, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('deploy/cloudflare/package-lock.json')).packages['node_modules/wrangler'].version, wrangler);
  const workflow = read('.github/workflows/cloudflare.yml');
  assert.doesNotMatch(workflow, /npx/, 'npx would resolve wrangler again in the step that holds the token');
  assert.match(workflow, /npm ci --prefix deploy\/cloudflare/);
});
