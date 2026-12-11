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

test('#217: wrangler.jsonc serves dist/ with a trailing slash on pages and a 404 for unknown paths, like vercel.json', () => {
  const {assets} = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(JSON.parse(read('vercel.json')).trailingSlash, true);
  assert.deepEqual(assets, {directory:'./dist', html_handling:'force-trailing-slash', not_found_handling:'none'});
});
