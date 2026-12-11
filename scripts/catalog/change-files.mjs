// AD-121: data change files, catalog/changes/NNNN-name.json. Each file is the operations list of one change set
// (docs/engineering/catalog-admin.md §3), published once as one revision. Used by catalog:seed (scripts/catalog-fixture.mjs),
// catalog:changes (scripts/catalog/changes.mjs) and the deploy job on Fly (AD-119).
//
// Which files a catalogue already has is read from its change-set titles, which start with the file name and the
// first 12 hex digits of the file's SHA-256:
//   0003-sofa-prices-dec.json sha256:0123456789ab #41 @abc1234 AD-121          (#direct when no pull request)
// The deploy job (scripts/catalog-fly-helper.mjs) reads the file name as everything before the first space.
//
// File-name rules across commits (numbers only go up, files never change) are scripts/check-migrations.mjs (AD-119);
// here: the folder's own contents, so a broken file never reaches a database even without git.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { admin } from '../../server/catalog-admin.js';
import { LOGGED_TABLES, tableColumns } from './log-triggers.mjs';

export const CHANGES_DIR = fileURLToPath(new URL('../../catalog/changes/', import.meta.url));
export const CHANGE_FILE = /^\d{4}-[a-z0-9-]{1,48}\.json$/;
export const MAX_BYTES = 256 * 1024;
export const MAX_OPS = 2000;
/** The author of every change set made from a file; the approver is the person (gh:<login>), so self-approval works. */
export const FILE_AUTHOR = 'catalog:changes';
const TITLE = /^(\d{4}-[a-z0-9-]{1,48}\.json) sha256:([0-9a-f]{12}) /;
/** Columns that differ between two catalogues with the same rows: the revision that first published an item. */
const NOT_COMPARED = { item: ['introduced_in'] };

const short = (hash) => hash.slice(0, 12);
const rel = (name) => `catalog/changes/${name}`;

/**
 * The change files in `dir`, sorted by name: [{ name, hash (sha256 hex), ops }], and the problems found.
 * Dot files are ignored; README.md is allowed; anything else is a problem.
 */
export function readChangeFiles(dir = CHANGES_DIR) {
  const files = [], problems = [];
  if (!existsSync(dir)) return { files, problems };
  const seen = new Map();
  for (const name of readdirSync(dir).filter((n) => !n.startsWith('.')).sort()) {
    if (name === 'README.md') continue;
    if (!CHANGE_FILE.test(name)) {
      problems.push(`${rel(name)}: not a change file. Only NNNN-name.json (lower-case letters, digits, dashes) and README.md belong here, e.g. 0003-sofa-prices-dec.json.`);
      continue;
    }
    const number = name.slice(0, 4);
    if (seen.has(number)) {
      problems.push(`${rel(name)}: number ${number} is already used by ${rel(seen.get(number))}. Rename the later one to the next unused number.`);
      continue;
    }
    seen.set(number, name);
    const bytes = readFileSync(join(dir, name));
    if (bytes.length > MAX_BYTES) {
      problems.push(`${rel(name)}: ${bytes.length} bytes, at most ${MAX_BYTES}. Split it into several files.`);
      continue;
    }
    let ops;
    try { ops = JSON.parse(bytes.toString('utf8')); } catch (error) {
      problems.push(`${rel(name)}: not valid JSON (${error.message}). Fix the file.`);
      continue;
    }
    const shape = opsShape(ops);
    if (shape) { problems.push(`${rel(name)}: ${shape}`); continue; }
    files.push({ name, hash: createHash('sha256').update(bytes).digest('hex'), ops });
  }
  return { files, problems };
}

function opsShape(ops) {
  if (!Array.isArray(ops)) return 'must be a JSON array of operations ({ "op", "table", "key", "values" }).';
  if (!ops.length) return 'has no operations. Remove the file or add operations.';
  if (ops.length > MAX_OPS) return `${ops.length} operations, at most ${MAX_OPS}. Split it into several files.`;
  const bad = ops.findIndex((o) => !o || typeof o !== 'object' || Array.isArray(o) || !o.op || !o.table || !o.key);
  return bad >= 0 ? `operation ${bad + 1} needs "op", "table" and "key" (docs/engineering/catalog-admin.md §3).` : null;
}

/** The change-set title for a file. `pr` a number or null (direct push); `commit` the commit that brought the file. */
export function titleFor({ file, pr = null, commit = null }) {
  const sha = typeof commit === 'string' && /^[0-9a-f]{7,40}$/.test(commit) ? commit.slice(0, 7) : (commit ? String(commit).replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'unknown' : 'unknown');
  return `${file.name} sha256:${short(file.hash)} #${Number.isSafeInteger(pr) && pr > 0 ? pr : 'direct'} @${sha} AD-121`;
}

/**
 * What a catalogue has of each file, from its change-set titles: Map name → { published: { id, hash12, revision } | null,
 * open: [{ id, state, hash12 }] } (open = draft, in review or approved, made by catalog:changes: an earlier run that
 * stopped half-way).
 */
export function ledger(db) {
  const out = new Map();
  const rows = db.prepare(`SELECT c.id, c.title, c.state, c.created_by, r.revision FROM change_set c
    LEFT JOIN catalog_revision r ON r.change_set_id = c.id ORDER BY c.id`).all();
  for (const row of rows) {
    const m = TITLE.exec(row.title ?? '');
    if (!m) continue;
    const entry = out.get(m[1]) ?? { published: null, open: [] };
    if (row.state === 'published') entry.published ??= { id: row.id, hash12: m[2], revision: row.revision };
    else if (['draft', 'in_review', 'approved'].includes(row.state) && row.created_by === FILE_AUTHOR) entry.open.push({ id: row.id, state: row.state, hash12: m[2] });
    out.set(m[1], entry);
  }
  return out;
}

/**
 * Compare the files with a catalogue: { published: [{ file, revision }], pending: [{ file, resume }], problems, notes }.
 * A published file whose content changed is a problem (nothing is published then). `resume` is an open change set
 * of the same content, to carry on with instead of making a second one.
 */
export function planFiles(db, files) {
  const have = ledger(db);
  const published = [], pending = [], problems = [], notes = [];
  for (const file of files) {
    const entry = have.get(file.name);
    if (entry?.published) {
      if (entry.published.hash12 !== short(file.hash)) {
        problems.push(`${rel(file.name)}: published in r${entry.published.revision} (sha256 ${entry.published.hash12}…), but the file is now sha256 ${short(file.hash)}…. A published file never changes. Put it back as it was and write a new file for the correction.`);
      } else {
        published.push({ file, revision: entry.published.revision });
      }
      continue;
    }
    const resume = entry?.open.filter((o) => o.hash12 === short(file.hash)).at(-1) ?? null;
    pending.push({ file, resume });
  }
  const names = new Set(files.map((f) => f.name));
  for (const [name, entry] of have) {
    if (entry.published && !names.has(name)) notes.push(`${rel(name)} is published in r${entry.published.revision} but is not in this commit.`);
  }
  const newest = published.map((p) => p.file.name).sort().at(-1);
  for (const { file } of pending) {
    if (newest && file.name < newest) notes.push(`${rel(file.name)} comes after ${rel(newest)} although its number is lower (two pull requests at once); it is applied now.`);
  }
  return { published, pending, problems, notes };
}

/**
 * Publish one file as one change set: create (or resume) → submit → approve → publish. Returns { id, revision }.
 * Throws the AdminError of the step that failed; a set made before that stays (draft or in review) and is resumed
 * by the next run with the same content.
 */
export function publishFile(db, { file, resume = null }, { approver, title, note = null, backupDir = null, now = () => new Date().toISOString() }) {
  let id = resume?.id, state = resume?.state;
  if (!id) {
    ({ id } = admin.create(db, { actor: FILE_AUTHOR, now: now(), title: title ?? titleFor({ file }), ops: file.ops }));
    state = 'draft';
  }
  if (state === 'draft') { admin.submit(db, { actor: FILE_AUTHOR, now: now(), id }); state = 'in_review'; }
  if (state === 'in_review') admin.approve(db, { actor: approver, now: now(), id, note });
  const { revision } = admin.publish(db, { actor: approver, now: now(), id }, { backupDir });
  return { id, revision };
}

// What to do after a failed file, by error code. Only the codes of the file's own content (its operations fail a
// check) send the engineer back to the file; the others are the catalogue or the machine, and the file is fine.
const FIX_THE_FILE = '  Fix the file in its pull request. Once merged and not yet published, it may only be fixed in a pull request with the label catalog-change-fix.';
const NEXT_STEP = {
  'invalid-ops': FIX_THE_FILE,
  'checks-failed': FIX_THE_FILE,
  'invalid-input': FIX_THE_FILE,
  'backup-failed': '  The file is fine: the copy of the catalogue taken before publishing could not be written (the reason is above). ' +
    'Make room or fix the permissions of the backup folder (next to the catalogue, backups/; it needs about the catalogue\'s size free), then run the deploy again. It carries on from this file.',
  busy: '  The file is fine: another publish (the management API or another deploy) held the catalogue at the same moment. Run the deploy again once it has finished.',
  'schema-not-current': '  The file is fine: the catalogue is on an older schema than this commit. Run npm run catalog:migrate on it (the deploy does this before applying), then apply again.',
};
const OTHER_STEP = '  This is not a problem in the file\'s operations. Run the deploy again; if it fails the same way, send this summary to the catalogue owner (dev-backend).';

/** One error message for a failed file: the problems, then what to do. */
export function fileError(file, error) {
  const problems = error.problems?.length ? error.problems : [error.message];
  const list = problems.slice(0, 10).map((p) => `  - ${p.replace(/^ops\[(\d+)\]/, (_, i) => `operation ${Number(i) + 1}`)}`);
  if (problems.length > 10) list.push(`  - … and ${problems.length - 10} more`);
  return `${rel(file.name)}: not published (${error.code ?? 'error'}).\n${list.join('\n')}\n${NEXT_STEP[error.code] ?? OTHER_STEP}`;
}

/**
 * The differences between two catalogues' content tables (every logged table, `introduced_in` left out), the second
 * attached to the first as `exp`. Returns { total, rows: [{ table, key, column?, expected, actual }] } (at most `limit`).
 */
export function compareCatalogues(db, expectedPath, { limit = 20 } = {}) {
  db.prepare('ATTACH DATABASE ? AS exp').run(expectedPath);
  try {
    let total = 0;
    const rows = [];
    for (const table of LOGGED_TABLES) {
      const mine = tableColumns(db, table);
      const theirs = db.prepare('SELECT name FROM exp.pragma_table_info(?) ORDER BY cid').all(table).map((c) => c.name);
      if (mine.columns.join() !== theirs.join()) {
        total++;
        rows.push({ table, key: '(columns)', expected: theirs.join(', '), actual: mine.columns.join(', ') });
        continue;
      }
      const cols = mine.columns.filter((c) => !(NOT_COMPARED[table] ?? []).includes(c)).map((c) => `"${c}"`).join(', ');
      const keyCols = mine.key.map((c) => `"${c}"`).join(', ');
      const differing = new Map();
      for (const [a, b] of [['main', 'exp'], ['exp', 'main']]) {
        const sql = `SELECT ${keyCols} FROM (SELECT ${cols} FROM ${a}."${table}" EXCEPT SELECT ${cols} FROM ${b}."${table}")`;
        for (const k of db.prepare(sql).all()) differing.set(JSON.stringify(mine.key.map((c) => k[c])), k);
      }
      total += differing.size;
      const where = mine.key.map((c) => `"${c}" = ?`).join(' AND ');
      for (const k of [...differing.values()].slice(0, Math.max(0, limit - rows.length))) {
        const args = mine.key.map((c) => k[c]);
        const key = args.join('#');
        const actual = db.prepare(`SELECT * FROM main."${table}" WHERE ${where}`).get(...args);
        const expected = db.prepare(`SELECT * FROM exp."${table}" WHERE ${where}`).get(...args);
        if (!actual || !expected) { rows.push({ table, key, expected: expected ? 'present' : 'missing', actual: actual ? 'present' : 'missing' }); continue; }
        for (const c of mine.columns) {
          if ((NOT_COMPARED[table] ?? []).includes(c) || actual[c] === expected[c]) continue;
          rows.push({ table, key, column: c, expected: expected[c], actual: actual[c] });
        }
      }
    }
    return { total, rows: rows.slice(0, limit) };
  } finally {
    db.exec('DETACH DATABASE exp');
  }
}

const cell = (v) => {
  const s = v === null || v === undefined ? '∅' : typeof v === 'string' ? v : JSON.stringify(v);
  return (s.length > 80 ? `${s.slice(0, 79)}…` : s).replaceAll('|', '\\|').replaceAll('\n', ' ');
};

/** Markdown for the logged changes of one revision (admin.changes): changed columns only, at most `limit` rows. */
export function changesMarkdown(db, revision, { limit = 100 } = {}) {
  const { changes, truncated } = admin.changes(db, { revision });
  const lines = ['| Table | Row | Change | Column | Before | After |', '|---|---|---|---|---|---|'];
  let n = 0;
  for (const c of changes) {
    const cols = c.op === 'update'
      ? Object.keys(c.after).filter((k) => JSON.stringify(c.before[k]) !== JSON.stringify(c.after[k]))
      : c.op === 'insert' ? Object.keys(c.after).filter((k) => c.after[k] !== null) : [''];
    for (const col of cols) {
      if (n++ >= limit) break;
      lines.push(`| ${c.table} | ${cell(c.key)} | ${c.op} | ${col} | ${col ? cell(c.before?.[col] ?? null) : ''} | ${col ? cell(c.after?.[col] ?? null) : ''} |`);
    }
  }
  if (n > limit || truncated) lines.push('', `(${changes.length} row changes in all; the first ${limit} column changes are shown.)`);
  return { markdown: lines.join('\n'), rows: changes.length };
}

/** Markdown for the result of compareCatalogues. */
export function differencesMarkdown({ total, rows }) {
  const lines = ['| Table | Row | Column | Expected (fixture + change files) | On this catalogue |', '|---|---|---|---|---|'];
  for (const r of rows) lines.push(`| ${r.table} | ${cell(r.key)} | ${r.column ?? ''} | ${cell(r.expected)} | ${cell(r.actual)} |`);
  if (total > rows.length) lines.push('', `(${total} rows differ; the first ${rows.length} differences are shown.)`);
  return lines.join('\n');
}
