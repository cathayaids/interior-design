// AD-121: data change files (catalog/changes/), the seed that applies them, catalog:changes check / status / apply,
// and the fixture refresh. Every test works on copies in a temporary folder; the repo's fixture is only read.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIXTURE, fixtureHeader, refreshedText, refreshFixture, seedCatalog, verifyRefresh } from '../../scripts/catalog-fixture.mjs';
import { fileError, ledger, readChangeFiles, titleFor } from '../../scripts/catalog/change-files.mjs';
import { apply, applyMarkdown, check, checkMarkdown, prsFromEnv, statusOf } from '../../scripts/catalog/changes.mjs';
import { logTriggerSql } from '../../scripts/catalog/log-triggers.mjs';
import { isMain } from '../../scripts/lib/is-main.mjs';
import { admin } from '../../server/catalog-admin.js';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const MIGRATIONS = join(REPO, 'catalog/migrations');
const CHAIR = { item_id: 'mock-chair-01', variant_idx: 0, supplier_id: 'mock', sku: 'mock-chair-01' };
const price = (twd) => [{ op: 'update', table: 'offer', key: CHAIR, values: { price_twd: twd } }];
const tag = (t) => [{ op: 'insert', table: 'item_tag', key: { item_id: 'lib:bigPlant', tag: t } }];

let root, base;
let n = 0;
const fresh = (name) => join(root, `${name}-${++n}`);
/** A folder of change files: { 'NNNN-x.json': ops or raw text }. */
function changes(files) {
  const dir = fresh('changes');
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  return dir;
}
/** A copy of "Fly": the fixture alone, no change files. */
function fly() {
  const path = join(fresh('fly'), 'catalog.sqlite');
  mkdirSync(join(path, '..'), { recursive: true });
  copyFileSync(base, path);
  return path;
}
const read = (path, sql, ...args) => {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
};
const chairPrice = (path) => read(path, 'SELECT price_twd FROM offer WHERE item_id = ? AND sku = ?', CHAIR.item_id, CHAIR.sku)[0].price_twd;
const head = (path) => read(path, 'SELECT max(revision) AS r FROM catalog_revision')[0].r;
const run = (opts) => apply({ approver: 'gh:alice', legacy: false, backupDir: null, ...opts });

before(() => {
  root = mkdtempSync(join(tmpdir(), 'catalog-changes-'));
  base = join(root, 'base.sqlite');
  seedCatalog({ db: base, changes: false });
});
after(() => rmSync(root, { recursive: true, force: true }));

describe('change files', () => {
  test('only NNNN-name.json and README.md; numbers once; a JSON array of operations', () => {
    const dir = changes({
      'README.md': '# notes', '.DS_Store': 'x', '0001-ok.json': price(5000), '0001-again.json': price(1),
      '0002-Upper.json': price(1), 'notes.txt': 'x', '0003-bad-json.json': '[{', '0004-object.json': '{}',
      '0005-empty.json': [], '0006-no-key.json': [{ op: 'update', table: 'offer' }],
      '0007-many.json': JSON.stringify(Array.from({ length: 2001 }, () => ({ op: 'delete', table: 'item_tag', key: { item_id: 'a', tag: 'b' } }))),
      '0008-huge.json': `${' '.repeat(300 * 1024)}[]`,
    });
    const { files, problems } = readChangeFiles(dir);
    assert.deepEqual(files.map((f) => f.name), ['0001-again.json'], 'the first name in order keeps the number');
    assert.match(files[0].hash, /^[0-9a-f]{64}$/);
    const text = problems.join('\n');
    for (const pattern of [/0001-ok\.json: number 0001 is already used by catalog\/changes\/0001-again\.json/, /0002-Upper\.json: not a change file/,
      /notes\.txt: not a change file/, /0003-bad-json\.json: not valid JSON/, /0004-object\.json: must be a JSON array/,
      /0005-empty\.json: has no operations/, /0006-no-key\.json: operation 1 needs "op", "table" and "key"/, /0007-many\.json: 2001 operations, at most 2000/, /0008-huge\.json: \d+ bytes, at most 262144/]) {
      assert.match(text, pattern);
    }
    assert.equal(problems.length, 9);
  });

  test('the change-set title starts with the file name (what the deploy job reads), then the hash, PR and commit', () => {
    const file = { name: '0003-sofa-prices-dec.json', hash: 'ab'.repeat(32) };
    assert.equal(titleFor({ file, pr: 41, commit: '0123456789abcdef' }), '0003-sofa-prices-dec.json sha256:abababababab #41 @0123456 AD-121');
    assert.equal(titleFor({ file }), '0003-sofa-prices-dec.json sha256:abababababab #direct @unknown AD-121');
    assert.equal(titleFor({ file, pr: 41 }).split(' ')[0], file.name);
  });
});

describe('seed: fixture → later migrations → change files the fixture does not hold', () => {
  test('without change files the seed is the fixture, as before', () => {
    const r = seedCatalog({ db: join(fresh('seed'), 'c.sqlite'), changesDir: changes({}) });
    const header = fixtureHeader(readFileSync(FIXTURE, 'utf8'));
    assert.equal(r.revision, header.revision);
    assert.deepEqual([r.migrated, r.applied], [[], []]);
  });

  test('each change file is one published revision, in file-name order', () => {
    const db = join(fresh('seed'), 'c.sqlite');
    const r = seedCatalog({ db, changesDir: changes({ '0002-tag.json': tag('綠意'), '0001-price.json': price(5200) }) });
    assert.deepEqual(r.applied, [{ name: '0001-price.json', revision: 'r6' }, { name: '0002-tag.json', revision: 'r7' }]);
    assert.equal(chairPrice(db), 5200);
    assert.equal(read(db, "SELECT count(*) AS n FROM item_tag WHERE tag = '綠意'")[0].n, 1);
    assert.equal(read(db, 'PRAGMA journal_mode')[0].journal_mode, 'delete');
  });

  test('a broken change file stops the seed with the file name and the operation', () => {
    const dir = changes({ '0001-missing.json': [{ op: 'update', table: 'offer', key: { ...CHAIR, sku: 'nope' }, values: { price_twd: 1 } }] });
    assert.throws(() => seedCatalog({ db: join(fresh('seed'), 'c.sqlite'), changesDir: dir }),
      (e) => e.file === '0001-missing.json' && /catalog\/changes\/0001-missing\.json: not published/.test(e.message) && /operation 1: no offer row/.test(e.message));
  });

  test('a migration and a change file in one pull request: the file can fill the new column', () => {
    const migrations = fresh('migrations');
    mkdirSync(migrations);
    for (const f of readdirSync(MIGRATIONS)) copyFileSync(join(MIGRATIONS, f), join(migrations, f));
    // 0006 adds item.colour and regenerates item's log triggers, as docs/engineering/catalog-admin.md asks.
    const scratch = new DatabaseSync(':memory:');
    for (const f of readdirSync(MIGRATIONS).sort()) scratch.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
    scratch.exec('ALTER TABLE item ADD COLUMN colour TEXT');
    const triggers = logTriggerSql(scratch, 'item');
    scratch.close();
    writeFileSync(join(migrations, '0006_item_colour.sql'), ['PRAGMA user_version = 6;', 'ALTER TABLE item ADD COLUMN colour TEXT;',
      'DROP TRIGGER item_log_insert;', 'DROP TRIGGER item_log_update;', ...triggers].join('\n'));
    const dir = changes({ '0001-colour.json': [{ op: 'update', table: 'item', key: { id: 'lib:bigPlant' }, values: { colour: 'green' } }] });

    const r = check({ changesDir: dir, migrationsDir: migrations });
    assert.ok(r.ok, r.problems.join('\n'));
    assert.deepEqual(r.migrated, ['0006_item_colour.sql']);
    const md = checkMarkdown(r);
    assert.match(md, /Migrations after the fixture: `0006_item_colour\.sql`/);
    assert.match(md, /\| item \| lib:bigPlant \| update \| colour \| ∅ \| green \|/);

    const db = join(fresh('seed'), 'c.sqlite');
    const s = seedCatalog({ db, changesDir: dir, migrationsDir: migrations });
    assert.deepEqual(s.migrated, ['0006_item_colour.sql']);
    assert.equal(read(db, "SELECT colour FROM item WHERE id = 'lib:bigPlant'")[0].colour, 'green');
  });
});

describe('catalog:changes check (the pull request job)', () => {
  test('lists every file with its before and after, from the revision log', () => {
    const r = check({ changesDir: changes({ '0001-price.json': price(5200), '0002-tag.json': tag('綠意') }) });
    assert.ok(r.ok);
    const md = checkMarkdown(r);
    assert.match(md, /Change files published: `0001-price\.json` as r6, `0002-tag\.json` as r7/);
    assert.match(md, /\| offer \| mock-chair-01#0#mock#mock-chair-01 \| update \| price_twd \| 4800 \| 5200 \|/);
    assert.match(md, /\| item_tag \| lib:bigPlant#綠意 \| insert \| tag \| ∅ \| 綠意 \|/);
  });

  test('stops at the first file that fails the checks, and says which and why', () => {
    const r = check({ changesDir: changes({ '0001-price.json': price(5200), '0002-bad.json': [{ op: 'delete', table: 'item', key: { id: 'lib:bigPlant' } }], '0003-tag.json': tag('x') }) });
    assert.equal(r.ok, false);
    assert.deepEqual(r.files.map((f) => f.name), ['0001-price.json']);
    assert.match(r.problems.join('\n'), /0002-bad\.json: not published \(invalid-ops\)\.\n {2}- operation 1: item rows are never deleted/);
    assert.match(checkMarkdown(r), /Result: \*\*failed\*\*/);
  });
});

describe('catalog:changes apply (the deploy job on Fly)', () => {
  test('publishes each pending file as one revision; the author of a file may approve its deploy', () => {
    const db = fly();
    const backups = fresh('backups');
    const dir = changes({ '0001-price.json': price(5200), '0002-tag.json': tag('綠意') });
    const prs = { map: new Map([['0001-price.json', { pr: 41, author: 'alice', commit: 'abcdef1234' }]]), single: null };
    const r = run({ db, changesDir: dir, prs, commit: '9999999aaaa', runUrl: 'https://github.com/o/r/actions/runs/1', backupDir: backups });
    assert.ok(r.ok, r.problems.join('\n'));
    assert.deepEqual(r.done.map((d) => [d.name, d.revision]), [['0001-price.json', 'r6'], ['0002-tag.json', 'r7']]);
    assert.equal(chairPrice(db), 5200);
    const sets = read(db, "SELECT c.title, c.created_by, c.reviewed_by, c.review_note, r.published_by FROM change_set c JOIN catalog_revision r ON r.change_set_id = c.id WHERE r.revision > 5 ORDER BY r.revision");
    assert.match(sets[0].title, /^0001-price\.json sha256:[0-9a-f]{12} #41 @abcdef1 AD-121$/);
    assert.match(sets[1].title, /^0002-tag\.json sha256:[0-9a-f]{12} #direct @9999999 AD-121$/);
    for (const s of sets) assert.deepEqual([s.created_by, s.reviewed_by, s.published_by], ['catalog:changes', 'gh:alice', 'gh:alice']);
    assert.match(sets[0].review_note, /PR #41 by gh:alice\); deploy approved by gh:alice in https:\/\/github\.com\/o\/r\/actions\/runs\/1/);
    assert.match(sets[1].review_note, /direct push \(9999999\)/);
    assert.equal(readdirSync(backups).filter((f) => f.endsWith('.sqlite')).length, 2, 'one backup before each publish');
    const md = applyMarkdown(r);
    assert.match(md, /r5 → r7/);
    assert.match(md, /Rehearsal on a copy: the result equals the fixture \+ change files/);
    assert.match(md, /\*\*published 2\*\*/);

    const again = run({ db, changesDir: dir });
    assert.ok(again.ok);
    assert.equal(again.done.length, 0);
    assert.match(applyMarkdown(again), /\*\*nothing to do\*\*/);
    assert.equal(head(db), 7);
    assert.deepEqual(statusOf({ db, changesDir: dir }).rows, [{ name: '0001-price.json', state: 'published r6' }, { name: '0002-tag.json', state: 'published r7' }]);
  });

  test('a published file that was edited stops everything', () => {
    const db = fly();
    run({ db, changesDir: changes({ '0001-price.json': price(5200) }) });
    const r = run({ db, changesDir: changes({ '0001-price.json': price(5300), '0002-tag.json': tag('x') }) });
    assert.equal(r.ok, false);
    assert.match(r.problems[0], /0001-price\.json: published in r6 .* A published file never changes/);
    assert.equal(head(db), 6);
  });

  test('drift: a change made without a change file stops the deploy before anything is written', () => {
    const db = fly();
    const w = new DatabaseSync(db);
    const { id } = admin.create(w, { actor: 'someone', now: '2026-12-10T00:00:00Z', title: 'by hand', ops: price(9999) });
    admin.submit(w, { actor: 'someone', now: '2026-12-10T00:00:00Z', id });
    admin.approve(w, { actor: 'other', now: '2026-12-10T00:00:00Z', id });
    admin.publish(w, { actor: 'other', now: '2026-12-10T00:00:00Z', id }, { backupDir: null });
    w.close();
    const r = run({ db, changesDir: changes({ '0001-tag.json': tag('綠意') }) });
    assert.equal(r.ok, false);
    assert.match(r.problems[0], /^Drift: after the pending files, .* would differ from the fixture \+ change files in 1 rows/);
    assert.deepEqual(r.drift.rows, [{ table: 'offer', key: 'mock-chair-01#0#mock#mock-chair-01', column: 'price_twd', expected: 4800, actual: 9999 }]);
    assert.match(applyMarkdown(r), /\| offer \| mock-chair-01#0#mock#mock-chair-01 \| price_twd \| 4800 \| 9999 \|/);
    assert.equal(head(db), 6);
    assert.equal(read(db, "SELECT count(*) AS n FROM item_tag WHERE tag = '綠意'")[0].n, 0);
  });

  test('a file that fails is caught on the copy: nothing is written, later files do not run', () => {
    const db = fly();
    const r = run({ db, changesDir: changes({ '0001-price.json': price(5200), '0002-bad.json': [{ op: 'update', table: 'item', key: { id: 'nope' }, values: { name: 'x' } }] }) });
    assert.equal(r.ok, false);
    assert.match(r.problems[0], /^Rehearsal on a copy \(nothing was written to .*\):\ncatalog\/changes\/0002-bad\.json: not published \(checks-failed\)/);
    assert.equal(head(db), 5);
    assert.equal(chairPrice(db), 4800);
  });

  test('carries on with the change set an interrupted run left in review, instead of making a second one', () => {
    const db = fly();
    const dir = changes({ '0001-price.json': price(5200) });
    const [file] = readChangeFiles(dir).files;
    const w = new DatabaseSync(db);
    const { id } = admin.create(w, { actor: 'catalog:changes', now: '2026-12-10T00:00:00Z', title: titleFor({ file, pr: 7 }), ops: file.ops });
    admin.submit(w, { actor: 'catalog:changes', now: '2026-12-10T00:00:00Z', id });
    w.close();
    assert.match(statusOf({ db, changesDir: dir }).rows[0].state, /pending \(change set \d+ in_review\)/);
    const r = run({ db, changesDir: dir });
    assert.ok(r.ok, r.problems.join('\n'));
    assert.equal(r.done[0].id, id);
    assert.equal(read(db, 'SELECT count(*) AS n FROM change_set')[0].n, 2);
    assert.equal(ledger(new DatabaseSync(db, { readOnly: true })).get('0001-price.json').published.revision, 6);
  });

  test('a file merged after a higher-numbered one is applied, with a note', () => {
    const db = fly();
    run({ db, changesDir: changes({ '0005-tag.json': tag('a') }) });
    const r = run({ db, changesDir: changes({ '0005-tag.json': tag('a'), '0004-price.json': price(5200) }) });
    assert.ok(r.ok, r.problems.join('\n'));
    assert.deepEqual(r.done.map((d) => d.name), ['0004-price.json']);
    assert.match(r.notes.join('\n'), /0004-price\.json comes after catalog\/changes\/0005-tag\.json/);
  });

  test('AD-128: with no reviewers on fly-catalog, the person who triggered the run is recorded as such', () => {
    const db = fly();
    const dir = changes({ '0001-price.json': price(5200) });
    const r = run({ db, changesDir: dir, approver: 'gh:bob', approval: 'none', commit: 'abcdef1234', runUrl: 'https://github.com/o/r/actions/runs/3' });
    assert.ok(r.ok, r.problems.join('\n'));
    assert.equal(chairPrice(db), 5200);
    const [set] = read(db, 'SELECT c.reviewed_by, c.review_note, r.published_by FROM change_set c JOIN catalog_revision r ON r.change_set_id = c.id WHERE r.revision > 5');
    assert.deepEqual([set.reviewed_by, set.published_by], ['gh:bob', 'gh:bob']);
    assert.match(set.review_note, /; 未設核准，由 gh:bob 觸發 in https:\/\/github\.com\/o\/r\/actions\/runs\/3$/);
    assert.doesNotMatch(set.review_note, /approved/);
    const md = applyMarkdown(r);
    assert.match(md, /^- 未設核准，由 gh:bob 觸發 \(\[run\]/m);
    assert.doesNotMatch(md, /Approved by/);
    assert.match(applyMarkdown(run({ db: fly(), changesDir: changes({}) })), /^- Approved by gh:alice\.$/m);
    const bad = run({ db: fly(), changesDir: dir, approval: 'skip' });
    assert.match(bad.problems[0], /CATALOG_APPROVAL must be approved or none/);
    assert.equal(chairPrice(bad.db), chairPrice(base), "nothing written");
  });

  test('refuses the master copy without --allow-master, and a run without an approver', () => {
    const prod = fresh('prod');
    mkdirSync(prod);
    copyFileSync(base, join(prod, 'catalog.sqlite'));
    const env = { CATALOG_PROD_DIR: prod };
    const r = run({ db: join(prod, 'catalog.sqlite'), changesDir: changes({ '0001-price.json': price(5200) }), env });
    assert.match(r.problems[0], /is the master copy; only the deploy job applies to it/);
    const ok = run({ db: join(prod, 'catalog.sqlite'), changesDir: changes({ '0001-price.json': price(5200) }), env, allowMaster: true });
    assert.ok(ok.ok, ok.problems.join('\n'));
    assert.match(run({ db: fly(), approver: '', changesDir: changes({}) }).problems[0], /CATALOG_APPROVER/);
  });

  test('writes the transitional catalog.js and library.json again after publishing', () => {
    const legacyRoot = fresh('legacy');
    mkdirSync(legacyRoot);
    const r = run({ db: fly(), changesDir: changes({ '0001-price.json': price(5200) }), legacy: true, legacyRoot });
    assert.ok(r.ok, r.problems.join('\n'));
    assert.ok(r.legacy.length >= 2);
    for (const f of r.legacy) assert.ok(existsSync(join(legacyRoot, f)), f);
  });

  test('the pull request table: a file, inline JSON, or one PR for every file', () => {
    const path = join(root, 'prs.json');
    writeFileSync(path, JSON.stringify({ '0001-a.json': { pr: 41, author: 'alice' }, '0002-b.json': { commit: 'abcdef1' } }));
    const fromFile = prsFromEnv({ CATALOG_CHANGES_PRS_FILE: path });
    assert.deepEqual(fromFile.map.get('0001-a.json'), { pr: 41, author: 'alice', commit: null });
    assert.deepEqual(fromFile.map.get('0002-b.json'), { pr: null, author: null, commit: 'abcdef1' });
    assert.deepEqual(prsFromEnv({ CATALOG_PR_NUMBER: '9', CATALOG_PR_AUTHOR: 'bob' }).single, { pr: 9, author: 'bob', commit: null });
    assert.throws(() => prsFromEnv({ CATALOG_CHANGES_PRS: '{"0001-a.json": {"pr": -1}}' }), /pr must be a positive number/);
    assert.throws(() => prsFromEnv({ CATALOG_CHANGES_PRS: '{"0001-a.json": {"author": "a b"}}' }), /not a GitHub login/);
  });

  test('the command prints the summary between the markers and exits 0 when there is nothing to do', () => {
    const db = fly();
    const env = { ...process.env, CATALOG_APPROVER: 'alice', CATALOG_RUN_URL: 'https://github.com/o/r/actions/runs/2' };
    delete env.GITHUB_STEP_SUMMARY;
    const ok = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog/changes.mjs', 'apply', '--db', db, '--no-legacy'], { cwd: REPO, env, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    const summary = /CATALOG_SUMMARY_BEGIN\n([\s\S]*)\nCATALOG_SUMMARY_END/.exec(ok.stdout)?.[1];
    assert.match(summary, /Approved by gh:alice \(\[run\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/2\)\)/);
    const noApprover = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog/changes.mjs', 'apply', '--db', db], { cwd: REPO, env: { ...env, CATALOG_APPROVER: '' }, encoding: 'utf8' });
    assert.equal(noApprover.status, 2);
    const none = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog/changes.mjs', 'apply', '--db', db, '--no-legacy'], { cwd: REPO, env: { ...env, CATALOG_APPROVAL: 'none' }, encoding: 'utf8' });
    assert.equal(none.status, 0, none.stderr);
    assert.match(none.stdout, /^- 未設核准，由 gh:alice 觸發 \(\[run\]/m);
    const badApproval = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog/changes.mjs', 'apply', '--db', db], { cwd: REPO, env: { ...env, CATALOG_APPROVAL: 'yes' }, encoding: 'utf8' });
    assert.equal(badApproval.status, 2);
    assert.match(badApproval.stderr, /CATALOG_APPROVAL must be approved or none/);
    const badUsage = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog/changes.mjs', 'nope'], { cwd: REPO, env, encoding: 'utf8' });
    assert.equal(badUsage.status, 2);
  });
});

describe('catalog:fixture-refresh', () => {
  test('folds the change files into the fixture; the next seed applies nothing and gives the same rows', () => {
    const fixture = join(fresh('fixture'), 'catalog.sql');
    mkdirSync(join(fixture, '..'));
    copyFileSync(FIXTURE, fixture);
    const dir = changes({ '0001-price.json': price(5200), '0002-tag.json': tag('綠意') });
    const { before, after } = refreshFixture({ fixture, changesDir: dir });
    assert.equal(before.revision, 5);
    assert.equal(after.revision, 7);
    assert.deepEqual(after.changes.map((c) => c.name), ['0001-price.json', '0002-tag.json']);
    const db = join(fresh('seed'), 'c.sqlite');
    const r = seedCatalog({ db, fixture, changesDir: dir });
    assert.deepEqual(r.applied, []);
    assert.equal(chairPrice(db), 5200);
    // An already-folded file that changes is refused, by the seed and by check.
    const edited = changes({ '0001-price.json': price(1), '0002-tag.json': tag('綠意') });
    assert.throws(() => seedCatalog({ db: join(fresh('seed'), 'c.sqlite'), fixture, changesDir: edited }), /0001-price\.json is already in the fixture with other content/);
    assert.match(check({ fixture, changesDir: edited }).problems.join('\n'), /0001-price\.json is already in the fixture with other content/);
    // Fly that published both files one by one equals the refreshed fixture: no drift, nothing to do.
    const flyDb = fly();
    assert.ok(run({ db: flyDb, changesDir: dir }).ok);
    const third = changes({ '0001-price.json': price(5200), '0002-tag.json': tag('綠意'), '0003-tag.json': tag('b') });
    const r3 = run({ db: flyDb, changesDir: third, fixture });
    assert.ok(r3.ok, r3.problems.join('\n'));
    assert.deepEqual(r3.done.map((d) => d.revision), ['r8']);
  });

  // QA F5: the same base fixture and change files give the same file, byte for byte.
  test('is reproducible: two refreshes of one fixture are the same bytes, with made-up times after the base', () => {
    const base = readFileSync(FIXTURE, 'utf8');
    const dir = changes({ '0001-price.json': price(5200), '0002-tag.json': tag('綠意') });
    const one = refreshedText(base, { changesDir: dir });
    assert.equal(refreshedText(base, { changesDir: dir }), one);
    const h = fixtureHeader(one), b = fixtureHeader(base);
    assert.equal(h.revision, 7);
    assert.ok(Date.parse(h.published) > Date.parse(b.published));
    // Refreshing a refreshed fixture changes nothing.
    assert.equal(refreshedText(one, { changesDir: dir }), one);
  });

  // QA F1: the CI check rebuilds from the base branch's fixture, so a row edited by hand after the refresh fails.
  test('verify-refresh: a clean refresh passes; a row edited by hand after the refresh fails, with the line', () => {
    const fixture = join(fresh('fixture'), 'catalog.sql');
    mkdirSync(join(fixture, '..'));
    copyFileSync(FIXTURE, fixture);
    const base = readFileSync(FIXTURE, 'utf8');
    const dir = changes({ '0001-price.json': price(5200) });
    refreshFixture({ fixture, changesDir: dir });
    assert.deepEqual(verifyRefresh({ base, fixture, changesDir: dir }), { ok: true, differences: [] });

    const clean = readFileSync(fixture, 'utf8');
    const handEdited = clean.replace(/^(INSERT INTO offer .*'mock-chair-02', )7600,/m, '$17950,');
    assert.notEqual(handEdited, clean);
    writeFileSync(fixture, handEdited);
    // The old check (refresh the pull request's own fixture, then compare) let this through: a refresh keeps the row.
    refreshFixture({ fixture, changesDir: dir });
    assert.equal(readFileSync(fixture, 'utf8'), handEdited);
    const r = verifyRefresh({ base, fixture, changesDir: dir });
    assert.equal(r.ok, false);
    assert.equal(r.differences.length, 1);
    assert.match(r.differences[0].expected, /'mock-chair-02', 7600,/);
    assert.match(r.differences[0].actual, /'mock-chair-02', 7950,/);

    // A change file merged on the base after the refresh also fails it: the fixture does not hold it.
    writeFileSync(fixture, clean);
    const later = changes({ '0001-price.json': price(5200), '0002-tag.json': tag('綠意') });
    assert.equal(verifyRefresh({ base, fixture, changesDir: later }).ok, false);
  });

  test('verify-refresh command: exit 0 for the repo fixture, exit 1 with the differences for an edited base', () => {
    const ok = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog-fixture.mjs', 'verify-refresh', '--base', FIXTURE], { cwd: REPO, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    const edited = join(root, 'edited-base.sql');
    writeFileSync(edited, readFileSync(FIXTURE, 'utf8').replace(/^(INSERT INTO offer .*'mock-chair-02', )7600,/m, '$17950,'));
    const bad = spawnSync(process.execPath, ['--no-warnings', 'scripts/catalog-fixture.mjs', 'verify-refresh', '--base', edited], { cwd: REPO, encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /is not what npm run catalog:fixture-refresh writes from the base branch's fixture/);
    assert.match(bad.stderr, /'mock-chair-02', 7950,[\s\S]*→ .*'mock-chair-02', 7600,/);
  });
});

// QA F4: only a problem in the file's operations sends the engineer back to the file.
describe('what a failed file asks for', () => {
  test('backup-failed says the file is fine and what to fix, and nothing is published', () => {
    const db = fly();
    const notADir = join(root, 'not-a-folder');
    writeFileSync(notADir, '');
    const r = run({ db, changesDir: changes({ '0001-price.json': price(5200) }), backupDir: join(notADir, 'backups') });
    assert.equal(r.ok, false);
    const text = r.problems.join('\n');
    assert.match(text, /not published \(backup-failed\)/);
    assert.match(text, /The file is fine: the copy of the catalogue taken before publishing could not be written/);
    assert.doesNotMatch(text, /Fix the file/);
    assert.equal(head(db), 5);
    assert.equal(chairPrice(db), 4800);
  });

  test('each code gets its own next step; an unknown code does not blame the file', () => {
    const file = { name: '0001-x.json' };
    const say = (code) => fileError(file, Object.assign(new Error('x'), { code }));
    assert.match(say('checks-failed'), /Fix the file in its pull request/);
    assert.match(say('invalid-ops'), /Fix the file in its pull request/);
    assert.match(say('busy'), /The file is fine: another publish/);
    assert.match(say('schema-not-current'), /The file is fine: .*catalog:migrate/);
    assert.match(say(undefined), /not a problem in the file's operations/);
    assert.doesNotMatch(say(undefined), /Fix the file/);
  });
});

// QA F2: a script started through a symlinked path ran nothing and exited 0.
describe('scripts started through a symlink', () => {
  test('isMain compares real paths', () => {
    const link = join(root, 'repo-link');
    symlinkSync(REPO, link, 'dir');
    const script = join(REPO, 'scripts/catalog/changes.mjs');
    const url = new URL(`file://${script}`).href;
    assert.equal(isMain(url, script), true);
    assert.equal(isMain(url, join(link, 'scripts/catalog/changes.mjs')), true);
    assert.equal(isMain(url, join(REPO, 'scripts/catalog-fixture.mjs')), false);
    assert.equal(isMain(url, undefined), false);
  });

  test('catalog:changes apply through a symlink still checks its input (exit 2), not a silent exit 0', () => {
    const link = join(root, 'repo-link-2');
    symlinkSync(REPO, link, 'dir');
    const env = { ...process.env, CATALOG_APPROVER: '' };
    delete env.GITHUB_STEP_SUMMARY;
    const r = spawnSync(process.execPath, ['--no-warnings', join(link, 'scripts/catalog/changes.mjs'), 'apply', '--db', fly()], { env, encoding: 'utf8' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /CATALOG_APPROVER/);
  });

  test('no script compares import.meta.url with process.argv[1] itself; they all use isMain', () => {
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : /\.(mjs|js|cjs)$/.test(e.name) ? [join(dir, e.name)] : []);
    const offenders = walk(join(REPO, 'scripts')).filter((f) => !f.endsWith('lib/is-main.mjs'))
      // AD-119: copied to the Fly machine alone, so it carries its own copy of the real-path check (tested there).
      .filter((f) => !f.endsWith('catalog-fly-helper.mjs'))
      .filter((f) => /process\.argv\[1\]/.test(readFileSync(f, 'utf8')) && /import\.meta\.url/.test(readFileSync(f, 'utf8'))
        && /^if \(.*process\.argv\[1\]/m.test(readFileSync(f, 'utf8')));
    assert.deepEqual(offenders, []);
  });
});
