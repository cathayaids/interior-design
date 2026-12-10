// AD-119: the shell helpers fly-test-deploy.yml sources (scripts/fly-ci.sh). Only the parts that do not talk to Fly.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';

const SCRIPT = resolve('scripts/fly-ci.sh');
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function tree({ migrations = 5, changes = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fly-ci-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'catalog/migrations'), { recursive: true });
  mkdirSync(join(dir, 'catalog/changes'), { recursive: true });
  for (let i = 1; i <= migrations; i += 1) writeFileSync(join(dir, `catalog/migrations/${String(i).padStart(4, '0')}_m.sql`), '');
  for (const f of changes) writeFileSync(join(dir, 'catalog/changes', f), '{}');
  writeFileSync(join(dir, 'catalog/changes/README.md'), '');
  return dir;
}

const bash = (cwd, body, ...args) => spawnSync('bash', ['-c', `set -eo pipefail; . "${SCRIPT}"; ${body}`, 'x', ...args], { cwd, encoding: 'utf8' });
const pending = (cwd, inv) => {
  const r = bash(cwd, 'fly_pending "$1"', JSON.stringify(inv));
  return { status: r.status, stderr: r.stderr, out: Object.fromEntries(r.stdout.trim().split('\n').filter(Boolean).map((l) => l.split(/=(.*)/s).slice(0, 2))) };
};

test('nothing waiting when Fly has every migration and change file', () => {
  const r = pending(tree({ changes: ['0001-a.json'] }), { schema: 5, published: ['0001-a.json'] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.out, { repo_schema: '5', fly_schema: '5', migrations: 'false', changes: '' });
});

test('new migrations and unpublished change files are listed, comma separated, README ignored', () => {
  const r = pending(tree({ migrations: 6, changes: ['0001-a.json', '0003-c.json', '0002-b.json'] }), { schema: 5, published: ['0001-a.json'] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.out, { repo_schema: '6', fly_schema: '5', migrations: 'true', changes: '0002-b.json,0003-c.json' });
});

test('the output can be sourced and is a valid GITHUB_OUTPUT', () => {
  const dir = tree({ changes: ['0002-b.json', '0003-c.json'] });
  const r = bash(dir, 'fly_pending "$1" > p; . ./p; echo "$migrations|$changes"', JSON.stringify({ schema: 5, published: [] }));
  assert.equal(r.stdout.trim(), 'false|0002-b.json,0003-c.json');
});

test('no changes folder yet', () => {
  const dir = tree();
  rmSync(join(dir, 'catalog/changes'), { recursive: true });
  const r = pending(dir, { schema: 5, published: [] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.changes, '');
});

test('Fly ahead of this commit is an error', () => {
  const r = pending(tree({ migrations: 4 }), { schema: 5, published: [] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /has 5 migrations but this commit has only 4/);
});

test('an unreadable inventory is an error, never a pending list', () => {
  const dir = tree({ changes: ['0001-a.json'] });
  for (const inv of ['CATALOG_INVENTORY {"schema":5,"published":[]}', '', '{"schema":"5","published":[]}', '{"schema":5}', '{"schema":5,"published":[1]}']) {
    const r = bash(dir, 'fly_pending "$1"', inv);
    assert.equal(r.status, 1, inv);
    assert.match(r.stderr, /Could not read Fly's catalogue inventory/, inv);
    assert.equal(r.stdout, '', inv);
  }
});

test('a change file name that is not NNNN-lowercase-words.json stops the run before anything is sourced', () => {
  for (const name of ['0002-$(touch pwned).json', '0002-B.json', '0002_b.json', '2-b.json', '0002-b;x.json', `0002-${'a'.repeat(49)}.json`]) {
    const dir = tree({ changes: ['0001-a.json'] });
    writeFileSync(join(dir, 'catalog/changes', name), '{}');
    const r = bash(dir, 'fly_pending "$1" > p; . ./p', JSON.stringify({ schema: 5, published: [] }));
    assert.equal(r.status, 1, name);
    assert.match(r.stderr, /Change file names must look like/, name);
    assert.equal(spawnSync('ls', [dir], { encoding: 'utf8' }).stdout.includes('pwned'), false, name);
  }
});

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'fly-ci-git-'));
  dirs.push(dir);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = (m) => { git('commit', '-q', '--allow-empty', '-m', m); return git('rev-parse', 'HEAD'); };
  const a = commit('a'); const b = commit('b');
  git('checkout', '-q', '-b', 'other', a); const c = commit('c');
  return { dir, a, b, c };
}

test('fly_is_older: the same or an older running commit passes; a newer or unrelated one stops the run', () => {
  const { dir, a, b, c } = repo();
  const older = (tag, sha) => bash(dir, 'fly_is_older "$1" "$2"', tag, sha);
  assert.equal(older(a.slice(0, 7), b).status, 0);
  assert.equal(older(b.slice(0, 7), b).status, 0);
  const late = older(b.slice(0, 7), a);
  assert.equal(late.status, 1);
  assert.match(late.stderr, /does not contain/);
  assert.equal(older(c.slice(0, 7), b).status, 1);
  const first = older('deployment-01ABC', b);
  assert.equal(first.status, 0);
  assert.match(first.stdout, /not a commit of this branch/);
  assert.equal(older('', b).status, 0);
});

test('fly_line takes the last marker line and ignores connection noise and carriage returns', () => {
  const out = 'Connecting to fdaa::1...\nCATALOG_INVENTORY {"schema":4}\nwarning\nCATALOG_INVENTORY {"schema":5}\n';
  assert.equal(bash(tree(), 'fly_line CATALOG_INVENTORY "$1"', out).stdout, '{"schema":5}\n');
  const missing = bash(tree(), 'fly_line CATALOG_BACKUP "$1"', out);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /no CATALOG_BACKUP line/);
});

test('fly_run strips carriage returns and keeps the exit code', () => {
  const dir = tree();
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin/flyctl'), '#!/bin/sh\nprintf "a\\r\\nCATALOG_X {}\\r\\n"; exit 3\n', { mode: 0o755 });
  writeFileSync(join(dir, 'bin/curl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const r = spawnSync('bash', ['-c', `. "${SCRIPT}"; out=$(fly_run "x") || echo "rc=$?"; printf '%s' "$out" | od -c | grep -c '\\\\r' || true`], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, APP: 'a' },
  });
  assert.match(r.stdout, /rc=3/);
  assert.match(r.stdout.trim().split('\n').at(-1), /^0$/);
});

test('shellcheck is clean (when installed)', (t) => {
  try { execFileSync('shellcheck', ['--version']); } catch { t.skip('shellcheck not installed'); return; }
  execFileSync('shellcheck', ['-s', 'bash', SCRIPT]);
});
