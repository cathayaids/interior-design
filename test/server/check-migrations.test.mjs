// AD-119: scripts/check-migrations.mjs, the file rules CI applies before any migration or catalogue change file
// reaches Fly. Each case builds a throwaway git repository.
import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';
import { checkAll, checkFiles } from '../../scripts/check-migrations.mjs';

const SCRIPT = fileURLToPath(new URL('../../scripts/check-migrations.mjs', import.meta.url));
const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'ad119-check-'));
  dirs.push(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  const write = (entries) => {
    for (const [path, text] of Object.entries(entries)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
  };
  write(files);
  git('add', '-A');
  git('commit', '-qm', 'base');
  return { root, base: git('rev-parse', 'HEAD'), write, git, rm: (p) => rmSync(join(root, p)), mv: (a, b) => renameSync(join(root, a), join(root, b)) };
}

const BASE = {
  'catalog/migrations/0001_catalog.sql': 'create table a (x);\nPRAGMA user_version = 1;\n',
  'catalog/migrations/0002_placement.sql': 'PRAGMA user_version = 2; -- placement\n',
  'db/migrations/0001_init.sql': 'select 1;',
  'db/migrations/0005_receipt.sql': 'select 5;',
  'catalog/changes/README.md': '# changes',
  'catalog/changes/0001-first.json': '[]',
  'catalog/changes/0004-sofa-prices.json': '[]',
};

describe('check-migrations: files on disk', () => {
  test('a clean tree passes, with and without a base', () => {
    const r = repo(BASE);
    assert.deepEqual(checkFiles(r.root), []);
    assert.deepEqual(checkAll({ root: r.root, base: r.base }), []);
  });

  test('the repository itself passes', () => {
    assert.deepEqual(checkFiles(), []);
  });

  test('a catalogue migration number used twice fails', () => {
    const r = repo(BASE);
    r.write({ 'catalog/migrations/0002_other.sql': 'x' });
    assert.match(checkFiles(r.root).join('\n'), /catalog\/migrations: number 0002 is used by 0002_other\.sql and 0002_placement\.sql/);
  });

  test('a gap in catalogue migrations fails', () => {
    const r = repo(BASE);
    r.write({ 'catalog/migrations/0004_skip.sql': 'x' });
    assert.match(checkFiles(r.root).join('\n'), /expected 0003 next but found 0004/);
  });

  test('a PostgreSQL migration number used twice fails (AD-115), but a gap is fine', () => {
    const r = repo(BASE);
    r.write({ 'db/migrations/0005_other.sql': 'x' });
    assert.match(checkFiles(r.root).join('\n'), /db\/migrations: number 0005 is used by/);
    const ok = repo(BASE);
    ok.write({ 'db/migrations/0009_later.sql': 'x' });
    assert.deepEqual(checkFiles(ok.root), []);
  });

  test('a change file number used twice fails; a gap is fine', () => {
    const r = repo(BASE);
    r.write({ 'catalog/changes/0004-other.json': '[]' });
    assert.match(checkFiles(r.root).join('\n'), /catalog\/changes: number 0004 is used by/);
    const ok = repo(BASE);
    ok.write({ 'catalog/changes/0010-later.json': '[]' });
    assert.deepEqual(checkFiles(ok.root), []);
  });

  test('badly named files and folders fail', () => {
    const r = repo(BASE);
    r.write({
      'catalog/changes/0005_Sofa.json': '[]',
      'catalog/changes/notes.txt': 'x',
      'catalog/changes/0006-sub/a.json': '[]',
      'catalog/migrations/3_short.sql': 'x',
      'db/migrations/0007_Upper.sql': 'x',
    });
    const text = checkFiles(r.root).join('\n');
    assert.match(text, /catalog\/changes\/0005_Sofa\.json: the name must look like/);
    assert.match(text, /catalog\/changes\/notes\.txt: the name must look like/);
    assert.match(text, /catalog\/changes\/0006-sub: folders are not allowed here/);
    assert.match(text, /catalog\/migrations\/3_short\.sql: the name must look like/);
    assert.match(text, /db\/migrations\/0007_Upper\.sql: the name must look like/);
  });

  test('a catalogue migration must set PRAGMA user_version to its own number, last', () => {
    const r = repo(BASE);
    r.write({ 'catalog/migrations/0003_none.sql': 'alter table a add column c;' });
    assert.match(checkFiles(r.root).join('\n'), /0003_none\.sql: must set PRAGMA user_version = 3; \(found none\)/);
    r.write({ 'catalog/migrations/0003_none.sql': 'PRAGMA user_version = 2;' });
    assert.match(checkFiles(r.root).join('\n'), /0003_none\.sql: must set PRAGMA user_version = 3; \(found 2\)/);
    r.write({ 'catalog/migrations/0003_none.sql': '-- PRAGMA user_version = 3;\nPRAGMA user_version = 3;' });
    assert.deepEqual(checkFiles(r.root), []);
  });

  test('missing folders count as empty', () => {
    const r = repo({ 'catalog/migrations/0001_catalog.sql': 'pragma USER_VERSION=1;' });
    assert.deepEqual(checkFiles(r.root), []);
  });
});

describe('check-migrations: compared with the base', () => {
  for (const folder of ['catalog/migrations/0001_catalog.sql', 'db/migrations/0001_init.sql', 'catalog/changes/0001-first.json']) {
    test(`editing ${folder} fails`, () => {
      const r = repo(BASE);
      r.write({ [folder]: 'changed' });
      assert.match(checkAll({ root: r.root, base: r.base }).join('\n'), new RegExp(`${folder.replace('.', '\\.')}: already exists in \\w{7} and was edited`));
    });
  }

  test('deleting and renaming an existing file fail', () => {
    const r = repo(BASE);
    r.rm('db/migrations/0005_receipt.sql');
    r.mv('catalog/changes/0004-sofa-prices.json', 'catalog/changes/0009-sofa-prices.json');
    r.git('add', '-A'); // as in CI, where the rename is committed; an untracked new name shows up as a deletion
    const text = checkAll({ root: r.root, base: r.base }).join('\n');
    assert.match(text, /db\/migrations\/0005_receipt\.sql: .* was deleted/);
    assert.match(text, /catalog\/changes\/0004-sofa-prices\.json: .* was renamed to catalog\/changes\/0009-sofa-prices\.json/);
  });

  test('the label catalog-change-fix allows editing a change file, and only a change file', () => {
    const r = repo(BASE);
    r.write({ 'catalog/changes/0004-sofa-prices.json': '[{"fixed":true}]' });
    assert.deepEqual(checkAll({ root: r.root, base: r.base, allowChangeFix: true }), []);
    r.write({ 'catalog/migrations/0002_placement.sql': 'changed' });
    assert.match(checkAll({ root: r.root, base: r.base, allowChangeFix: true }).join('\n'), /0002_placement\.sql: .* was edited/);
  });

  test('the label does not allow deleting a change file', () => {
    const r = repo(BASE);
    r.rm('catalog/changes/0001-first.json');
    assert.match(checkAll({ root: r.root, base: r.base, allowChangeFix: true }).join('\n'), /0001-first\.json: .* was deleted/);
  });

  test('a new file must be numbered above the highest in the base', () => {
    const r = repo(BASE);
    r.write({ 'catalog/changes/0002-late.json': '[]', 'db/migrations/0003_late.sql': 'x' });
    const text = checkAll({ root: r.root, base: r.base }).join('\n');
    assert.match(text, /catalog\/changes\/0002-late\.json: new files need a number above 0004/);
    assert.match(text, /db\/migrations\/0003_late\.sql: new files need a number above 0005/);
  });

  test('new files with the next numbers pass, including a folder the base did not have', () => {
    const { 'catalog/changes/README.md': _r, 'catalog/changes/0001-first.json': _a, 'catalog/changes/0004-sofa-prices.json': _b, ...noChanges } = BASE;
    const r = repo(noChanges);
    r.write({
      'catalog/migrations/0003_colour.sql': 'alter table a add column c;\nPRAGMA user_version = 3;\n',
      'db/migrations/0006_more.sql': 'x',
      'catalog/changes/README.md': '#',
      'catalog/changes/0001-first.json': '[]',
    });
    assert.deepEqual(checkAll({ root: r.root, base: r.base }), []);
  });

  test('two branches that both add 0003: the second one fails after the first is merged', () => {
    const r = repo(BASE);
    r.write({ 'catalog/migrations/0003_first.sql': 'x' });
    r.git('add', '-A');
    r.git('commit', '-qm', 'first');
    const afterFirst = r.git('rev-parse', 'HEAD');
    r.write({ 'catalog/migrations/0003_second.sql': 'y' });
    const text = checkAll({ root: r.root, base: afterFirst }).join('\n');
    assert.match(text, /number 0003 is used by 0003_first\.sql and 0003_second\.sql/);
    assert.match(text, /0003_second\.sql: new files need a number above 0003/);
  });
});

describe('check-migrations: command line', () => {
  test('exit 0 when clean, 1 with problems, 2 for a bad base', () => {
    const r = repo(BASE);
    const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: r.root, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } });
    // The command checks the repository it lives in, so these only test the exit codes on this repository.
    assert.equal(run().status, 0);
    assert.equal(run('--base', 'not-a-commit').status, 2);
    assert.equal(run('--base').status, 2);
  });
});
