// AD-072: writing the furniture catalogue — change sets, reviews and revisions (catalog-schema-assessment.md §4.2–4.3).
//
//   draft (the editor builds a list of row operations, can change it)
//     → in_review (submitted: the checks below pass; contents frozen)
//     → approved (by someone other than the author)
//     → published (one transaction: rows applied, revision r<N+1>, every change logged under it)
//   in_review / approved → rejected (with a note) → draft again when edited.
//
// A change set holds operations, not rows, so owners and the read API never see a draft:
//   { op: 'insert', table, key: { <primary key> }, values: { <other columns> } }
//   { op: 'update', table, key, values }            only the columns given change
//   { op: 'delete', table, key }                    only link rows (tags, rooms, …); everything else sets status
// Columns ending in _json take a JSON value (object, array, …) and are stored as text. An inserted item gets
// introduced_in = the revision that publishes it.
//
// The database itself refuses deletes, id changes and changes to published geometry, and logs every change
// (migrations 0001, 0004). This module adds the checks that look across rows, run on submit and again on publish:
// foreign keys, variant indexes only appended, variant 0 present, size against the model's measured box and the
// supplier's stated size (±30 mm, ±10 mm for pieces that must stand against or hang on a wall, AD-045 §8.1),
// `range` only on generated or stretchable models, only approved assets on active items, aliases resolve.
//
// One writer at a time: WAL, BEGIN IMMEDIATE and a 5 s busy timeout, so two publishes queue instead of failing or
// corrupting (readers are never blocked). Only this module opens the catalogue for writing.
//
// Every publish to the master is backed up first (user decision 2026-12-02, AD-073): a consistent copy (VACUUM INTO)
// in backups/before-publish/ next to the master (CATALOG_BACKUP_DIR to choose another, also for a copy), checked with
// integrity_check, named catalog-<date>-<time>-publish-r<N>.sqlite, never pruned. Its own folder, so
// catalog-backup.sh (newest backups/catalog-*.sqlite → preview/) never mistakes it for the newest state. No backup,
// no publish. Model files are not copied: they are only ever added, never overwritten.
import { randomUUID } from 'node:crypto';
import { chmodSync, linkSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { catalogDb, isMasterPath, prodDir } from './catalog-db.js';
import { DELETABLE_TABLES, LOGGED_TABLES, tableColumns } from '../scripts/catalog/log-triggers.mjs';

const MIGRATION_COUNT = readdirSync(new URL('../catalog/migrations/', import.meta.url)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).length;
export const TOLERANCE_MM = Object.freeze({ default: 30, fixed: 10 });   // fixed: wall require / mounted
const FIXED_WALLS = new Set(['require', 'mounted']);
const MAX_OPS = 2000;
const STATES = ['draft', 'in_review', 'approved', 'published', 'rejected'];

export class AdminError extends Error {
  constructor(status, code, message, problems) {
    super(message ?? code);
    Object.assign(this, { status, code, problems });
  }
}

/** A writable connection to the configured catalogue. Refuses a database whose schema is not current. */
export function openCatalogWriter(config = catalogDb()) {
  const db = new DatabaseSync(config.dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    const version = Object.values(db.prepare('PRAGMA user_version').get())[0];
    if (version !== MIGRATION_COUNT) {
      throw new AdminError(503, 'schema-not-current', `catalogue schema is ${version}, this code needs ${MIGRATION_COUNT}; run catalog:migrate`);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

const quote = (name) => `"${name}"`;
const schemaCache = new WeakMap();
function schemaOf(db) {
  let s = schemaCache.get(db);
  if (!s) {
    s = new Map(LOGGED_TABLES.map((t) => [t, tableColumns(db, t)]));
    schemaCache.set(db, s);
  }
  return s;
}

/** Problems with the shape of a list of operations (before anything is applied). */
export function validateOps(db, ops) {
  if (!Array.isArray(ops)) return ['ops must be an array'];
  if (ops.length > MAX_OPS) return [`at most ${MAX_OPS} operations per change set`];
  const schema = schemaOf(db);
  const problems = [];
  ops.forEach((o, i) => {
    const at = `ops[${i}]`;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return problems.push(`${at}: not an object`);
    const extra = Object.keys(o).filter((k) => !['op', 'table', 'key', 'values'].includes(k));
    if (extra.length) problems.push(`${at}: unknown fields ${extra.join(', ')}`);
    if (!['insert', 'update', 'delete'].includes(o.op)) return problems.push(`${at}: op must be insert, update or delete`);
    const t = schema.get(o.table);
    if (!t) return problems.push(`${at}: ${o.table} is not a catalogue table`);
    if (o.op === 'delete' && !DELETABLE_TABLES.includes(o.table)) {
      problems.push(`${at}: ${o.table} rows are never deleted; set status (or in_stock) instead`);
    }
    const key = o.key && typeof o.key === 'object' && !Array.isArray(o.key) ? o.key : null;
    if (!key || t.key.some((c) => key[c] === undefined || key[c] === null) || Object.keys(key).some((c) => !t.key.includes(c))) {
      problems.push(`${at}: key must give exactly ${t.key.join(', ')}`);
    }
    const values = o.values ?? {};
    if (typeof values !== 'object' || Array.isArray(values)) return problems.push(`${at}: values must be an object`);
    const unknown = Object.keys(values).filter((c) => !t.columns.includes(c));
    if (unknown.length) problems.push(`${at}: ${o.table} has no column ${unknown.join(', ')}`);
    if (Object.keys(values).some((c) => t.key.includes(c))) problems.push(`${at}: key columns go in key, and never change`);
    if (o.op === 'update' && !Object.keys(values).length) problems.push(`${at}: update without values`);
    if (o.op === 'delete' && Object.keys(values).length) problems.push(`${at}: delete takes no values`);
    for (const [c, v] of Object.entries(values)) {
      if (!c.endsWith('_json') && v !== null && !['string', 'number', 'boolean'].includes(typeof v)) problems.push(`${at}: ${c} must be a plain value`);
      if (typeof v === 'number' && !Number.isFinite(v)) problems.push(`${at}: ${c} must be a finite number`);
    }
  });
  return problems;
}

const sqlValue = (column, v) => {
  if (column.endsWith('_json')) return v === null ? null : JSON.stringify(v);
  return typeof v === 'boolean' ? (v ? 1 : 0) : v;
};

/** Apply the operations to the open transaction. Returns { problems, touched }. */
function applyOps(db, ops, revision) {
  const schema = schemaOf(db);
  const problems = [];
  const touched = { items: new Set(), assets: new Set(), aliases: [] };
  ops.forEach((o, i) => {
    const t = schema.get(o.table);
    const where = t.key.map((c) => `${quote(c)} = ?`).join(' AND ');
    const keyArgs = t.key.map((c) => o.key[c]);
    try {
      let changes;
      if (o.op === 'insert') {
        const row = { ...o.key, ...Object.fromEntries(Object.entries(o.values ?? {}).map(([c, v]) => [c, sqlValue(c, v)])) };
        if (o.table === 'item') row.introduced_in = revision;
        const cols = Object.keys(row);
        changes = db.prepare(`INSERT INTO ${quote(o.table)} (${cols.map(quote).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
          .run(...cols.map((c) => row[c])).changes;
      } else if (o.op === 'update') {
        const cols = Object.keys(o.values);
        changes = db.prepare(`UPDATE ${quote(o.table)} SET ${cols.map((c) => `${quote(c)} = ?`).join(', ')} WHERE ${where}`)
          .run(...cols.map((c) => sqlValue(c, o.values[c])), ...keyArgs).changes;
      } else {
        changes = db.prepare(`DELETE FROM ${quote(o.table)} WHERE ${where}`).run(...keyArgs).changes;
      }
      if (changes !== 1) problems.push(`ops[${i}]: no ${o.table} row ${JSON.stringify(o.key)}`);
    } catch (error) {
      problems.push(`ops[${i}] ${o.op} ${o.table} ${JSON.stringify(o.key)}: ${error.message}`);
    }
    if (o.key.item_id) touched.items.add(o.key.item_id);
    if (o.table === 'item') touched.items.add(o.key.id);
    if (o.table === 'asset') touched.assets.add(o.key.id);
    if (o.table === 'alias') touched.aliases.push(o.key);
  });
  return { problems, touched };
}

/** The checks across rows, on the database as it would be after the change set. Returns a list of problems. */
export function catalogueChecks(db, touched) {
  const problems = [];
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  for (const fk of all('PRAGMA foreign_key_check')) problems.push(`foreign key: ${fk.table} row ${fk.rowid} → ${fk.parent} missing`);
  // Items using a touched asset are touched too: a new box or a lost approval affects them.
  for (const assetId of touched.assets) {
    for (const r of all('SELECT id FROM item WHERE asset_id = ? UNION SELECT item_id FROM variant WHERE asset_id = ?', assetId, assetId)) touched.items.add(r.id);
  }
  for (const itemId of touched.items) {
    const item = db.prepare('SELECT * FROM item WHERE id = ?').get(itemId);
    if (!item) continue;   // reported by the operation itself
    const variants = all('SELECT * FROM variant WHERE item_id = ? ORDER BY idx', itemId);
    if (!variants.length || variants[0].idx !== 0) problems.push(`${itemId}: needs variant 0`);
    variants.forEach((v, n) => { if (v.idx !== n) problems.push(`${itemId}: variant indexes are only appended (found ${v.idx} where ${n} was next)`); });
    if (item.replaced_by === item.id) problems.push(`${itemId}: replaced_by points to itself`);
    const tol = FIXED_WALLS.has(item.wall) ? TOLERANCE_MM.fixed : TOLERANCE_MM.default;
    for (const v of variants) {
      const assetId = v.asset_id ?? item.asset_id;
      const asset = assetId ? db.prepare('SELECT * FROM asset WHERE id = ?').get(assetId) : null;
      const where = `${itemId}#${v.idx}`;
      if (asset && item.status === 'active' && v.status === 'active' && asset.review_state !== 'approved') {
        problems.push(`${where}: asset ${assetId} is ${asset.review_state}; only approved assets can be on sale`);
      }
      if (asset && item.size_mode === 'range' && asset.kind !== 'procedural' && asset.stretchable !== 1) {
        problems.push(`${itemId}: size_mode range needs a generated (procedural) or stretchable asset, ${assetId} is neither`);
      }
      if (asset && v.w_mm != null && asset.kind === 'model' && asset.stretchable !== 1 && asset.bbox_w_mm != null &&
          ['fixed', 'variants'].includes(item.size_mode)) {
        const off = outside(v, { w_mm: asset.bbox_w_mm, d_mm: asset.bbox_d_mm, h_mm: asset.bbox_h_mm }, tol);
        if (off) problems.push(`${where}: size ${off} from the measured model box of ${assetId} (±${tol} mm)`);
      }
      for (const o of all('SELECT * FROM offer WHERE item_id = ? AND variant_idx = ?', itemId, v.idx)) {
        if (v.w_mm == null || o.stated_w_mm == null) continue;
        const off = outside(v, { w_mm: o.stated_w_mm, d_mm: o.stated_d_mm, h_mm: o.stated_h_mm }, tol);
        if (off) problems.push(`${where}: offer ${o.supplier_id}/${o.sku} states a size ${off} (±${tol} mm); add a new variant instead`);
      }
    }
  }
  const TARGET = { item: 'item', finish: 'finish', style: 'style', look: 'look', category: 'category' };
  for (const key of touched.aliases) {
    const a = db.prepare('SELECT * FROM alias WHERE scope = ? AND legacy = ?').get(key.scope, key.legacy);
    if (a && !db.prepare(`SELECT 1 FROM ${quote(TARGET[a.target_kind])} WHERE id = ?`).get(a.target_id)) {
      problems.push(`alias ${a.scope}/${a.legacy}: ${a.target_kind} ${a.target_id} does not exist`);
    }
  }
  return problems;
}

/** "w 2140 vs 2190" for the first side outside the tolerance, or null. Each side on its own (AD-045 §8.1). */
function outside(size, other, tol) {
  for (const side of ['w_mm', 'd_mm', 'h_mm']) {
    if (other[side] != null && Math.abs(size[side] - other[side]) > tol) return `${side[0]} ${size[side]} vs ${other[side]} mm`;
  }
  return null;
}

function view(row) {
  if (!row) return null;
  return {
    id: row.id, title: row.title, state: row.state, createdBy: row.created_by, reviewedBy: row.reviewed_by ?? null,
    reviewNote: row.review_note ?? null, ops: JSON.parse(row.pending_json), createdUtc: row.created_utc, updatedUtc: row.updated_utc,
    revision: row.revision ?? null,
  };
}
const getRow = (db, id) => db.prepare(`SELECT c.*, r.revision FROM change_set c LEFT JOIN catalog_revision r ON r.change_set_id = c.id
  WHERE c.id = ?`).get(id);
function mustGet(db, id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new AdminError(400, 'invalid-input', 'id must be a positive integer');
  const row = getRow(db, id);
  if (!row) throw new AdminError(404, 'not-found', `no change set ${id}`);
  return row;
}
function mustBe(row, ...states) {
  if (!states.includes(row.state)) throw new AdminError(409, 'wrong-state', `change set ${row.id} is ${row.state}, needs ${states.join(' or ')}`);
}

/**
 * Apply a change set's operations as revision r<N+1> inside one IMMEDIATE transaction and run the checks.
 * `keep` commits (publish); otherwise everything is rolled back (the checks of submit and of a dry run).
 */
const headRevision = (db) => db.prepare('SELECT max(revision) AS r FROM catalog_revision').get().r ?? 0;

/** Where a publish backs up first: CATALOG_BACKUP_DIR, or backups/before-publish/ next to the master; null for a copy. */
export function backupDirFor(dbPath, env = process.env) {
  if (env.CATALOG_BACKUP_DIR?.trim()) return resolve(env.CATALOG_BACKUP_DIR.trim());
  return isMasterPath(dbPath, env) ? join(dirname(prodDir(env)), 'backups', 'before-publish') : null;
}

const pad = (n) => String(n).padStart(2, '0');
/**
 * A checked copy of the catalogue as it is now, in `dir`. Each call gets a file of its own: the copy is made under a
 * per-call temporary name and then hard-linked to the first free final name (a link never replaces an existing file,
 * so two publishes in the same minute for the same revision never share or overwrite a backup). Throws, leaving only
 * failed-* behind, on failure.
 */
export function backupCatalogue(db, { dir, revision, date = new Date() }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  const base = `catalog-${stamp}-publish-r${revision}`;
  const tmp = join(dir, `.${base}.${process.pid}.${randomUUID()}.tmp`);
  try {
    db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);   // a consistent snapshot, recent writes in -wal included
    const copy = new DatabaseSync(tmp, { readOnly: true });
    let ok;
    try { ok = Object.values(copy.prepare('PRAGMA integrity_check').get())[0]; } finally { copy.close(); }
    if (ok !== 'ok') {
      linkSync(tmp, join(dir, `failed-${base}.${randomUUID()}.sqlite`));
      throw new Error(`the backup did not pass integrity_check: ${ok}`);
    }
    chmodSync(tmp, 0o600);
    for (let i = 1; ; i++) {
      const path = join(dir, `${i === 1 ? base : `${base}-${i}`}.sqlite`);
      try { linkSync(tmp, path); return path; } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}

function trial(db, row, { actor, now, keep, expectHead }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const head = headRevision(db);
    if (expectHead !== undefined && head !== expectHead) {
      // Another publish came in after this one's backup: the backup would not hold it. Nothing written; try again.
      throw new AdminError(503, 'busy', 'another publish came first; try again');
    }
    const revision = head + 1;
    db.prepare('INSERT INTO catalog_revision (revision, change_set_id, published_by, published_utc) VALUES (?, ?, ?, ?)').run(revision, row.id, actor, now);
    db.prepare('UPDATE catalog_writer SET revision = ? WHERE id = 1').run(revision);
    const ops = JSON.parse(row.pending_json);
    const shape = validateOps(db, ops);
    const { problems, touched } = shape.length ? { problems: shape, touched: null } : applyOps(db, ops, revision);
    if (!problems.length) problems.push(...catalogueChecks(db, touched));
    db.prepare('UPDATE catalog_writer SET revision = NULL WHERE id = 1').run();
    if (problems.length || !keep) {
      db.exec('ROLLBACK');
      return { revision, problems };
    }
    db.prepare("UPDATE change_set SET state = 'published', updated_utc = ? WHERE id = ?").run(now, row.id);
    db.exec('COMMIT');
    return { revision, problems };
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

/** The management operations. `actor` is who holds the key (api/catalog-admin.js); `now` an ISO time. */
export const admin = {
  create(db, { actor, now, title, ops = [] }) {
    if (typeof title !== 'string' || !title.trim() || title.length > 200) throw new AdminError(400, 'invalid-input', 'title: 1–200 characters');
    const problems = validateOps(db, ops);
    if (problems.length) throw new AdminError(400, 'invalid-ops', problems[0], problems);
    const { lastInsertRowid } = db.prepare(`INSERT INTO change_set (title, state, created_by, pending_json, created_utc, updated_utc)
      VALUES (?, 'draft', ?, ?, ?, ?)`).run(title.trim(), actor, JSON.stringify(ops), now, now);
    return view(getRow(db, Number(lastInsertRowid)));
  },

  get(db, { id }) { return view(mustGet(db, id)); },

  list(db, { state, limit = 50 } = {}) {
    if (state !== undefined && !STATES.includes(state)) throw new AdminError(400, 'invalid-input', `state is one of ${STATES.join(', ')}`);
    const n = Math.min(Math.max(Number.isSafeInteger(limit) ? limit : 50, 1), 200);
    const rows = db.prepare(`SELECT c.*, r.revision FROM change_set c LEFT JOIN catalog_revision r ON r.change_set_id = c.id
      WHERE ?1 IS NULL OR c.state = ?1 ORDER BY c.id DESC LIMIT ?2`).all(state ?? null, n);
    return rows.map((r) => ({ ...view(r), ops: undefined, opCount: JSON.parse(r.pending_json).length }));
  },

  /** Replace the operations of a draft (or of a rejected set, which becomes a draft again). Only its author. */
  update(db, { actor, now, id, ops, title }) {
    const row = mustGet(db, id);
    mustBe(row, 'draft', 'rejected');
    if (row.created_by !== actor) throw new AdminError(403, 'not-author', 'only the author edits a change set');
    const problems = validateOps(db, ops);
    if (problems.length) throw new AdminError(400, 'invalid-ops', problems[0], problems);
    if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.length > 200)) throw new AdminError(400, 'invalid-input', 'title: 1–200 characters');
    db.prepare(`UPDATE change_set SET pending_json = ?, title = coalesce(?, title), state = 'draft', reviewed_by = NULL, updated_utc = ?
      WHERE id = ?`).run(JSON.stringify(ops), title?.trim() ?? null, now, id);
    return view(getRow(db, id));
  },

  /** Run the checks without changing anything (any state but published). */
  check(db, { actor, now, id }) {
    const row = mustGet(db, id);
    mustBe(row, 'draft', 'in_review', 'approved', 'rejected');
    const { revision, problems } = trial(db, row, { actor, now, keep: false });
    return { id, wouldBeRevision: `r${revision}`, ok: problems.length === 0, problems };
  },

  /** draft → in_review when every check passes. Only its author. */
  submit(db, { actor, now, id }) {
    const row = mustGet(db, id);
    mustBe(row, 'draft');
    if (row.created_by !== actor) throw new AdminError(403, 'not-author', 'only the author submits a change set');
    if (!JSON.parse(row.pending_json).length) throw new AdminError(400, 'invalid-ops', 'nothing to submit');
    const { problems } = trial(db, row, { actor, now, keep: false });
    if (problems.length) throw new AdminError(422, 'checks-failed', problems[0], problems);
    db.prepare("UPDATE change_set SET state = 'in_review', updated_utc = ? WHERE id = ? AND state = 'draft'").run(now, id);
    return view(getRow(db, id));
  },

  /** in_review → approved, by someone other than the author. */
  approve(db, { actor, now, id, note }) {
    const row = mustGet(db, id);
    mustBe(row, 'in_review');
    if (row.created_by === actor) throw new AdminError(409, 'same-reviewer', 'the author cannot approve their own change set');
    db.prepare("UPDATE change_set SET state = 'approved', reviewed_by = ?, review_note = ?, updated_utc = ? WHERE id = ?")
      .run(actor, typeof note === 'string' ? note.slice(0, 2000) : null, now, id);
    return view(getRow(db, id));
  },

  /** in_review or approved → rejected with a reason, by someone other than the author. */
  reject(db, { actor, now, id, note }) {
    const row = mustGet(db, id);
    mustBe(row, 'in_review', 'approved');
    if (row.created_by === actor) throw new AdminError(409, 'same-reviewer', 'the author cannot review their own change set; edit it instead');
    if (typeof note !== 'string' || !note.trim()) throw new AdminError(400, 'invalid-input', 'a rejection needs a note');
    db.prepare("UPDATE change_set SET state = 'rejected', reviewed_by = ?, review_note = ?, updated_utc = ? WHERE id = ?")
      .run(actor, note.trim().slice(0, 2000), now, id);
    return view(getRow(db, id));
  },

  /**
   * approved → published: revision r<N+1>. The checks run again on the catalogue as it is now. A publish to the master
   * (or with a backup folder set) backs up first and stops when the backup fails. The third argument is never from a
   * request body: `backupDir` overrides where, `afterBackup` runs between the backup and the write (tests).
   */
  publish(db, { actor, now, id }, { backupDir = backupDirFor(db.location()), afterBackup } = {}) {
    const row = mustGet(db, id);
    mustBe(row, 'approved');
    let backup = null, expectHead;
    if (backupDir) {
      expectHead = headRevision(db);
      try { backup = backupCatalogue(db, { dir: backupDir, revision: expectHead + 1 }); } catch (error) {
        throw new AdminError(503, 'backup-failed', `nothing was published: the backup before publishing failed (${error.message})`);
      }
      afterBackup?.(backup);   // tests: another publish can run here
    }
    let result;
    try { result = trial(db, row, { actor, now, keep: true, expectHead }); } catch (error) {
      if (backup) rmSync(backup, { force: true });   // nothing changed, so this call's own backup is not needed
      throw error;
    }
    if (result.problems.length) {
      if (backup) rmSync(backup, { force: true });
      throw new AdminError(422, 'checks-failed', result.problems[0], result.problems);
    }
    if (backup) console.log(`catalog-admin: r${result.revision} published after backup ${backup}`);
    return { ...view(getRow(db, id)), revision: `r${result.revision}` };
  },

  /** The logged changes of one revision, in order. */
  changes(db, { revision }) {
    const n = typeof revision === 'string' && /^r[1-9][0-9]*$/.test(revision) ? Number(revision.slice(1)) : NaN;
    if (!Number.isSafeInteger(n)) throw new AdminError(400, 'invalid-input', 'revision is r<N>');
    const rev = db.prepare('SELECT * FROM catalog_revision WHERE revision = ?').get(n);
    if (!rev) throw new AdminError(404, 'not-found', `no revision ${revision}`);
    const rows = db.prepare('SELECT tbl, row_key, op, before_json, after_json, at_utc FROM catalog_change WHERE revision = ? ORDER BY id LIMIT 10001').all(n);
    return {
      revision, changeSet: rev.change_set_id, publishedBy: rev.published_by, publishedUtc: rev.published_utc, truncated: rows.length > 10000,
      changes: rows.slice(0, 10000).map((r) => ({ table: r.tbl, key: r.row_key, op: r.op, before: r.before_json && JSON.parse(r.before_json),
        after: r.after_json && JSON.parse(r.after_json), at: r.at_utc })),
    };
  },
};
