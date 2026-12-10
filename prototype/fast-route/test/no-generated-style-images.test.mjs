// #161 (user 12/09): no generated style picture on any page. The old pictures stay in the repo
// (prototype/wireframe/imagery/styles/*.webp and imagery/case-*.webp) but no page may point at them: a style shows a
// real room photo (assets/rooms, credits.json) or its material board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const prototype = fileURLToPath(new URL('../../', import.meta.url));
const skip = new Set(['node_modules', 'test', 'e2e', 'imagery', 'assets', 'dist']);
function* pageFiles(dir) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    if (entry.isDirectory()) { if (!skip.has(entry.name)) yield* pageFiles(join(dir, entry.name)); continue; }
    // Page code only: .js, .html and .css. Node scripts and browser tests are .mjs.
    if (/\.(js|html|css)$/.test(entry.name)) yield join(dir, entry.name);
  }
}
// In a string or url(): a path into imagery/styles/ or to imagery/case-*, a bare case-*.webp, or 'styles/' + key.
const GENERATED = [/(['"`]|url\()[^'"`()\n]*imagery\/(styles\/|case-)/, /['"`]case-[\w-]+\.webp/, /['"`]styles\/['"`]\s*\+/];
// A trailing // comment is left out first, so code before it that merely has a quote is not flagged by the comment.
const flagged = line => GENERATED.some(pattern => pattern.test(line.replace(/(^|\s)\/\/\s.*$/, '')));

test('no page points at a generated style picture (imagery/styles/*.webp, imagery/case-*.webp)', () => {
  const files = [...pageFiles(prototype)];
  assert.ok(files.some(file => file.endsWith('wireframe/oak.js')) && files.some(file => file.endsWith('lib/style-cases.js')));
  const hits = files.flatMap(file => readFileSync(file, 'utf8').split('\n').flatMap((line, i) =>
    flagged(line) ? [`${relative(prototype, file)}:${i + 1}: ${line.trim().slice(0, 120)}`] : []));
  assert.deepEqual(hits, []);
});

test('the guard catches the old forms', () => {
  for (const line of [`const stylePhoto = (photo, size) => './imagery/styles/' + photo`, `image:'case-japanese-wood.webp'`,
    `image:'styles/' + photo + '-1000.webp'`, `background:url(imagery/case-quiet-luxe.webp)`, `src="./imagery/styles/wabi-600.webp"`])
    assert.ok(flagged(line), line);
  assert.ok(!flagged('// picked from its wall photo (imagery/styles/<key>-1000.webp): the median'));
  assert.ok(!flagged("const tone = 'oak'; // was imagery/styles/oak-1000.webp"));
});
