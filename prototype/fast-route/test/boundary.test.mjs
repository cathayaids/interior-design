// AD-113 (AD-047 §5, §6 step 0): the shared layer stays free of pages, DOM and the network.
//   The shared layer is every prototype/fast-route/lib module that server/ or api/ imports, directly or through other
//   modules, plus SHARED below (modules meant for both sides before the server uses them). Such a module may not:
//     - import the wireframe pages, three.js or the vendored browser libraries;
//     - use the browser's globals (document, window, localStorage, sessionStorage, indexedDB, navigator) or fetch.
//   Globals are found in esbuild's minified output: it renames local names (a parameter called `window`), not globals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const lib = join(repo, 'prototype/fast-route/lib');
/** Shared before the server imports them (AD-047 §2): checked as if it did. */
const SHARED = ['home-model.js', 'room-inputs.js'];
const GLOBALS = ['document', 'window', 'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'fetch'];

const specifiers = text => [...text.matchAll(/(?:^|[;\s])(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s*['"]([^'"]+)['"]/gm)]
  .map(match => match[1] ?? match[2] ?? match[3]);

function sharedModules() {
  const queue = SHARED.map(name => join(lib, name)), seen = new Set();
  for (const dir of ['server', 'api']) for (const name of readdirSync(join(repo, dir))) {
    if (!name.endsWith('.js')) continue;
    const file = join(repo, dir, name);
    for (const spec of specifiers(readFileSync(file, 'utf8'))) {
      if (!spec.startsWith('.')) continue;
      const target = resolve(dirname(file), spec);
      if (target.startsWith(lib + '/')) queue.push(target);
    }
  }
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of specifiers(readFileSync(file, 'utf8'))) if (spec.startsWith('.')) queue.push(resolve(dirname(file), spec));
  }
  return [...seen].sort();
}

const modules = sharedModules();

test('the shared layer is found: the edit commands, the editing step, the layout and the home model are in it', () => {
  for (const name of ['edit-commands.js', 'edit-commands-v2.js', 'edit-session.js', 'layout.js', 'home-model.js', 'room-inputs.js']) assert.ok(modules.includes(join(lib, name)), name);
  for (const file of modules) assert.ok(existsSync(file), relative(repo, file));
});

test('shared modules stay inside the shared layer: no pages, three.js or vendored libraries', () => {
  const wrong = [];
  for (const file of modules) for (const spec of specifiers(readFileSync(file, 'utf8'))) {
    const target = spec.startsWith('.') ? resolve(dirname(file), spec) : spec;
    const inLib = spec.startsWith('.') && target.startsWith(lib + '/');
    // Bare specifiers: node: built-ins only (a server-side helper); anything else (three, a package) is a browser or build dependency.
    if (!(inLib || spec.startsWith('node:'))) wrong.push(`${relative(lib, file)} -> ${spec}`);
  }
  assert.deepEqual(wrong, []);
});

/** The browser globals a module reads: minified (locals renamed), strings dropped, object keys (`{window:…}`) skipped. */
function globalsUsed(source) {
  const {code} = transformSync(source, {loader:'js', format:'esm', minify:true, legalComments:'none'});
  const bare = code.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  return GLOBALS.filter(name => new RegExp(`(?<![\\w$.])${name}(?![\\w$]|:(?!:))`).test(bare));
}

test('shared modules use no browser globals and no fetch', () => {
  const wrong = [];
  for (const file of modules) for (const name of globalsUsed(readFileSync(file, 'utf8'))) wrong.push(`${relative(lib, file)}: ${name}`);
  assert.deepEqual(wrong, []);
});

// AD-047 §1.2: the wireframe's modules split out of oak.js (AD-113) and the layers each may import.
const wireframe = join(repo, 'prototype/wireframe');
const pageModules = dir => existsSync(join(wireframe, dir))
  ? readdirSync(join(wireframe, dir), {recursive:true}).filter(name => name.endsWith('.js')).map(name => join(wireframe, dir, name)) : [];

test('ui/ is the lowest layer: its modules import only each other', () => {
  const files = pageModules('ui'), wrong = [];
  assert.ok(files.length >= 2, 'ui/dom.js and ui/icons.js');
  for (const file of files) for (const spec of specifiers(readFileSync(file, 'utf8'))) {
    if (!spec.startsWith('.') || !resolve(dirname(file), spec).startsWith(join(wireframe, 'ui') + '/')) wrong.push(`${relative(wireframe, file)} -> ${spec}`);
  }
  assert.deepEqual(wrong, []);
});

test('app/state/ calls no page code: it imports only app/state/ (persist-local gets the page\'s rules passed in)', () => {
  const files = pageModules('app/state'), wrong = [];
  assert.ok(files.length >= 3, 'store.js, persist-local.js and new-draft.js');
  for (const file of files) for (const spec of specifiers(readFileSync(file, 'utf8'))) {
    if (!spec.startsWith('.') || !resolve(dirname(file), spec).startsWith(join(wireframe, 'app/state') + '/')) wrong.push(`${relative(wireframe, file)} -> ${spec}`);
  }
  assert.deepEqual(wrong, []);
  // The store has no DOM and no network (AD-047 §1.2).
  assert.deepEqual(globalsUsed(readFileSync(join(wireframe, 'app/state/store.js'), 'utf8')), []);
});

/** Writes to the open draft, the open project's id and the project list: code without comments and strings. */
function stateWrites(source) {
  const {code} = transformSync(source, {loader:'js', format:'esm', legalComments:'none'});
  const bare = code.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  const patterns = [
    /(?<![\w$.])draft(?:\s*(?:\.\s*[\w$]+|\[[^\]]*\]))+\s*(?:[-+*/%|&^]|\*\*|<<|>>>?|\?\?|\|\||&&)?=(?!=)/g,   // draft.x = …, draft[k] += …, draft.a.b ??= …
    /(?<![\w$.])draft(?:\s*(?:\.\s*[\w$]+|\[[^\]]*\]))+\s*(?:\+\+|--)|(?:\+\+|--)\s*draft\b/g,                // draft.n++, --draft.n
    /\bdelete\s+draft\b/g, /\bObject\.assign\(\s*draft\s*,/g,
    /(?<![\w$.])draft(?:\s*(?:\??\.\s*[\w$]+|(?:\?\.)?\[[^\]]*\]))+?\s*\??\.\s*(?:add|delete|set|clear|push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)\s*\(/g,  // draft.dismissed.add(k), draft.list?.push(x)
    /(?<![\w$.])(?:draft|projectId|projectCount|projects)\s*=(?!=)/g,                                    // rebinding (an import cannot be)
    /(?<![\w$.])projects\s*\.\s*(?:set|delete|clear)\s*\(/g,
  ];
  return patterns.flatMap(pattern => bare.match(pattern) ?? []);
}

test('only the store writes the draft, the open project and the project list (AD-047 §1.2, §5)', () => {
  const pages = ['oak.js', ...pageModules('ui'), ...pageModules('app')].map(file => file.startsWith('/') ? file : join(wireframe, file))
    .filter(file => file !== join(wireframe, 'app/state/store.js'));
  const wrong = pages.flatMap(file => stateWrites(readFileSync(file, 'utf8')).map(found => `${relative(wireframe, file)}: ${found}`));
  assert.deepEqual(wrong, []);
});

test('the write check catches each form of write and lets reads and look-alikes pass', () => {
  const caught = ['draft.menu = null;', 'draft[key] = 1;', 'draft.n += 2;', 'draft.n++;', 'draft.a.b ??= c;', 'delete draft.x;',
    'Object.assign(draft, {a:1});', 'draft = other;', 'projectId = id;', 'projects.set(id, p);', 'projects.delete(id);',
    'draft.dismissed.add(key);', 'draft.dismissed.delete(key);', 'draft.seen.set(k, v);', 'draft.history.push(step);', 'draft.a[k].splice(0, 1);',
    'draft.dismissed?.add(key);', 'draft?.seen?.delete(k);', 'draft.a?.[k].push(x);'];
  for (const source of caught) assert.equal(stateWrites(source).length, 1, source);
  const passes = ['const a = draft.menu === null;', 'f(draft.x == 1, draft[k] != 2);', 'state.draft = d;', 'project.draft.menu = null;',
    'const label = "draft.menu = null";', 'putDraft("menu", null);', 'projects.get(id);', 'const myProjects = new Map();',
    'changeDraft($draft => $draft.dismissed.add(key));', 'draft.dismissed.has(key);', 'const list = draft.history.slice();'];
  for (const source of passes) assert.deepEqual(stateWrites(source), [], source);
});

test('the check catches a global and lets a local, a key or a word in a string pass', () => {
  assert.deepEqual(globalsUsed('export const f = () => document.title;'), ['document']);
  assert.deepEqual(globalsUsed('export const f = k => localStorage.getItem(k) ?? fetch(k);'), ['localStorage', 'fetch']);
  assert.deepEqual(globalsUsed('export const f = () => typeof window === "undefined";'), ['window']);
  assert.deepEqual(globalsUsed('export function f(window) { return window.x0 + window.x1; }'), []);
  assert.deepEqual(globalsUsed('export const f = o => ({window:o, kind:"window", t:`a window`}).window;'), []);
});
