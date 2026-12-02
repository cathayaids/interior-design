// AD-077: the trial products' models are approved through one change set (author ≠ approver), and afterwards a
// change set that touches any of those products passes the submit checks.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { FIXTURE, fixtureHeader, seedCatalog } from '../../scripts/catalog-fixture.mjs';
import { admin, openCatalogWriter } from '../../server/catalog-admin.js';
import { approvalOps, loadReview } from '../../scripts/catalog/approve-trial-models.mjs';

const review = loadReview();
const head = fixtureHeader(readFileSync(FIXTURE, 'utf8')).revision;
const now = '2026-12-02T15:00:00.000Z';
let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), 'trial-approval-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

/** A seeded copy of the test catalogue; `unreview` puts the 24 trial models back to normalised (the state before AD-077). */
function copy(name, { unreview = false } = {}) {
  const path = join(dir, name);
  seedCatalog({ db: path });
  if (unreview) {
    const raw = new DatabaseSync(path);
    raw.prepare(`UPDATE asset SET review_state = 'normalised', reviewed_by = NULL, reviewed_at = NULL WHERE id GLOB 'asset:mock-*'`).run();
    raw.close();
  }
  return openCatalogWriter({ dbPath: path });
}
const rename = (w, actor = '3D') => admin.create(w, { actor, now, title: 'rename one trial product',
  ops: [{ op: 'update', table: 'item', key: { id: 'mock-chair-04' }, values: { name: '寬座扶手椅（黑）' } }] }).id;

test('the review covers all 24 trial products, each with its size, front and verdict', () => {
  assert.equal(review.models.length, 24);
  assert.equal(new Set(review.models.map((m) => m.item)).size, 24);
  for (const m of review.models) {
    assert.ok(m.sizeOk && m.front === '+z' && m.triangles > 0 && /^[0-9a-f]{64}$/.test(m.sha256), m.item);
    assert.ok(m.verdict === 'approve' || m.verdict === 'issue', m.item);
    if (m.followUp) assert.ok(m.note, `${m.item}: a follow-up says why`);
  }
});

test('before approval a change set touching a trial product fails; the approval change set fixes that', () => {
  const w = copy('before.sqlite', { unreview: true });
  try {
    const blocked = rename(w);
    assert.throws(() => admin.submit(w, { actor: '3D', now, id: blocked }), (e) => /only approved assets can be on sale/.test(e.message));

    const ops = approvalOps(w, review);
    assert.equal(ops.length, 24);
    const { id } = admin.create(w, { actor: '3D', now, title: 'AD-077: approve', ops });
    admin.submit(w, { actor: '3D', now, id });
    assert.throws(() => admin.approve(w, { actor: '3D', now, id }), /author cannot approve/);
    admin.approve(w, { actor: 'QA', now, id });
    assert.equal(admin.publish(w, { actor: 'QA', now, id }, { backupDir: join(dir, 'backups') }).revision, `r${head + 1}`);
    assert.deepEqual(approvalOps(w, review), [], 'nothing left to approve');

    const later = rename(w);
    admin.submit(w, { actor: '3D', now, id: later });
  } finally { w.close(); }
});

test('the test catalogue already has the 24 approved: a change set touching one passes the checks', () => {
  const w = copy('fixture.sqlite');
  try {
    assert.deepEqual(approvalOps(w, review), []);
    const id = rename(w);
    admin.submit(w, { actor: '3D', now, id });
    admin.approve(w, { actor: 'QA', now, id });
    assert.equal(admin.publish(w, { actor: 'QA', now, id }, { backupDir: join(dir, 'backups') }).revision, `r${head + 1}`);
  } finally { w.close(); }
});

test('only the reviewed file is approved: a different file in the catalogue stops the change set', () => {
  const w = copy('changed.sqlite', { unreview: true });
  try {
    const changed = { ...review, models: review.models.map((m, n) => (n === 0 ? { ...m, sha256: '0'.repeat(64) } : m)) };
    assert.throws(() => approvalOps(w, changed), /review the new file first/);
  } finally { w.close(); }
});
