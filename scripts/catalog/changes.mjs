#!/usr/bin/env node
// AD-121: data change files (catalog/changes/NNNN-name.json) — check them on a fresh test catalogue, see which ones a
// catalogue has, and publish the missing ones (the deploy job on Fly, AD-119). One file = one change set = one revision.
// Rules and examples: docs/engineering/catalog-changes.md.
//
//   npm run catalog:changes -- lint                       the folder's own rules (names, numbers, JSON shape); no database
//   npm run catalog:changes -- check                      seed the fixture, run the later migrations, publish every file the
//                                                         fixture does not hold; print the summary (what CI runs on a PR)
//   npm run catalog:changes -- status --db <catalogue>    which files it has published, which are pending
//   node scripts/catalog/changes.mjs apply --db <catalogue> [--allow-master] [--no-legacy]
//       publish the pending files to that catalogue. First on a scratch copy: the result must equal a fresh seed of
//       the fixture + every change file (drift check), else nothing is written. Then file by file, each backed up first
//       (as every publish to the master), stopping at the first failure; then the transitional catalog.js and
//       library.json are written again, as after a publish through the API.
//
// apply reads (none of them secret):
//   CATALOG_APPROVER            GitHub login of the person who approved the deploy (required); recorded as gh:<login>
//   CATALOG_APPROVAL            approved (default) or none. none (AD-128): fly-catalog has no required reviewers during
//                               early development, so CATALOG_APPROVER is the person whose push or merge into main
//                               started the run, and the change set says 未設核准，由 gh:<login> 觸發 instead
//   CATALOG_RUN_URL             the workflow run, recorded on each change set
//   CATALOG_CHANGES_PRS_FILE    JSON file {"0003-x.json": {"pr": 41, "author": "login", "commit": "<sha>"}} (all optional);
//                               a file not in it is a direct push and is applied all the same
//   CATALOG_CHANGES_PRS         the same JSON inline; CATALOG_PR_NUMBER / CATALOG_PR_AUTHOR for every pending file
//   CATALOG_COMMIT              the deployed commit, for files whose commit the table does not give
// The change sets are written by catalog:changes and approved and published by gh:<approver>, so the person who
// wrote a file may approve its deploy (user decision 2026-12-10). Without reviewers (AD-128, user decision 2026-12-11)
// the same person is recorded, as the one who triggered it; reviewers are to be reconsidered before AD-026.
//
// Output: the Markdown summary between the lines CATALOG_SUMMARY_BEGIN and CATALOG_SUMMARY_END (also appended to
// $GITHUB_STEP_SUMMARY when set). Exit code: 0 done or nothing to do, 1 failed, 2 bad arguments.
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backupDirFor, openCatalogWriter } from '../../server/catalog-admin.js';
import { isMasterPath } from '../../server/catalog-db.js';
import { writeLegacyFiles } from '../../server/catalog-legacy.js';
import { seedCatalog } from '../catalog-fixture.mjs';
import { isMain } from '../lib/is-main.mjs';
import {
  CHANGES_DIR, changesMarkdown, compareCatalogues, differencesMarkdown, fileError, planFiles, publishFile, readChangeFiles, titleFor,
} from './change-files.mjs';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
/** How the deploy was let through, for the change set note: approved by a reviewer, or (AD-128) no reviewers set. */
const APPROVALS = ['approved', 'none'];
const approvalText = (approver, approval) => (approval === 'none' ? `未設核准，由 ${approver} 觸發` : `deploy approved by ${approver}`);
const one = (db, sql) => Object.values(db.prepare(sql).get() ?? {})[0];
const quote = (p) => `'${p.replaceAll("'", "''")}'`;

/** The pull request table from the environment: Map name → { pr, author, commit }. Throws on a malformed one. */
export function prsFromEnv(env = process.env) {
  let raw = null;
  if (env.CATALOG_CHANGES_PRS_FILE?.trim()) raw = readFileSync(env.CATALOG_CHANGES_PRS_FILE.trim(), 'utf8');
  else if (env.CATALOG_CHANGES_PRS?.trim()) raw = env.CATALOG_CHANGES_PRS;
  const map = new Map();
  if (raw !== null) {
    let parsed;
    try { parsed = JSON.parse(raw); } catch (error) { throw new Error(`the pull request table is not JSON: ${error.message}`); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('the pull request table must be an object {"<file>": {"pr": 41, "author": "login"}}');
    for (const [name, v] of Object.entries(parsed)) map.set(name, cleanSource(v, name));
  }
  const single = env.CATALOG_PR_NUMBER?.trim() ? cleanSource({ pr: Number(env.CATALOG_PR_NUMBER), author: env.CATALOG_PR_AUTHOR?.trim() || null }, 'CATALOG_PR_NUMBER') : null;
  return { map, single };
}

function cleanSource(v, where) {
  if (!v || typeof v !== 'object') throw new Error(`${where}: expected {"pr": <number>, "author": "<login>"}`);
  const pr = v.pr === undefined || v.pr === null ? null : Number(v.pr);
  if (pr !== null && (!Number.isSafeInteger(pr) || pr < 1)) throw new Error(`${where}: pr must be a positive number`);
  if (v.author != null && !LOGIN.test(String(v.author))) throw new Error(`${where}: author is not a GitHub login`);
  if (v.commit != null && !/^[0-9a-f]{7,40}$/.test(String(v.commit))) throw new Error(`${where}: commit is not a commit hash`);
  return { pr, author: v.author ?? null, commit: v.commit ?? null };
}

const sourceText = (s) => (s.pr ? `PR #${s.pr}${s.author ? ` by gh:${s.author}` : ''}` : `direct push${s.commit ? ` (${s.commit.slice(0, 7)})` : ''}`);

/** Seed a scratch copy of the fixture (+ later migrations, without change files) and publish the files on it. */
export function check({ changesDir = CHANGES_DIR, fixture, migrationsDir } = {}) {
  const { files, problems } = readChangeFiles(changesDir);
  const out = { ok: false, migrated: [], files: [], problems, fixture: null };
  if (problems.length) return out;
  const dir = mkdtempSync(join(tmpdir(), 'catalog-check-'));
  try {
    const dbPath = join(dir, 'catalog.sqlite');
    const header = seedCatalog({ db: dbPath, changes: false, ...(fixture ? { fixture } : {}), ...(migrationsDir ? { migrationsDir } : {}) });
    out.fixture = header;
    out.migrated = header.migrated;
    const held = new Map(header.changes.map((c) => [c.name, c.hash12]));
    for (const f of files) {
      if (held.has(f.name) && held.get(f.name) !== f.hash.slice(0, 12)) {
        problems.push(`catalog/changes/${f.name} is already in the fixture with other content (sha256 ${held.get(f.name)}…). A merged file never changes; put it back and write a new file.`);
      }
    }
    if (problems.length) return out;
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL');
      for (const file of files.filter((f) => !held.has(f.name))) {
        try {
          const { revision } = publishFile(db, { file }, { approver: 'ci:check', title: titleFor({ file, commit: 'check' }) });
          out.files.push({ name: file.name, revision, ops: file.ops.length, ...changesMarkdown(db, revision) });
        } catch (error) {
          problems.push(fileError(file, error));
          break;
        }
      }
    } finally {
      db.close();
    }
    out.held = [...held.keys()];
    out.ok = problems.length === 0;
    return out;
  } catch (error) {
    problems.push(error.message);
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function checkMarkdown(r) {
  const lines = ['## Furniture catalogue: change files on the test catalogue (AD-121)', ''];
  if (r.fixture) lines.push(`- Start: fixture r${r.fixture.revision}, schema ${r.fixture.schema}${r.held?.length ? `, already holding ${r.held.length} change files` : ''}.`);
  lines.push(`- Migrations after the fixture: ${r.migrated.length ? r.migrated.map((m) => `\`${m}\``).join(', ') : 'none'}.`);
  lines.push(`- Change files published: ${r.files.length ? r.files.map((f) => `\`${f.name}\` as ${f.revision}`).join(', ') : 'none'}.`);
  lines.push(`- Result: ${r.ok ? '**passed**' : '**failed**'}`);
  if (r.problems.length) lines.push('', '```text', ...r.problems, '```');
  for (const f of r.files) lines.push('', `<details><summary><code>${f.name}</code> → ${f.revision}: ${f.ops} operations, ${f.rows} row changes</summary>`, '', f.markdown, '', '</details>');
  return lines.join('\n');
}

/** Publish the pending files to the catalogue at `db` (see the header). Returns a result for applyMarkdown. */
export function apply({
  db: dbPath, allowMaster = false, approver, approval = 'approved', runUrl = null, prs = { map: new Map(), single: null }, commit = null,
  changesDir = CHANGES_DIR, fixture, legacy = true, legacyRoot, backupDir, env = process.env, now,
}) {
  const r = { ok: false, db: dbPath, approver, approval, runUrl, schema: null, from: null, to: null, published: [], pending: [], done: [], problems: [], notes: [], drift: null, legacy: null };
  if (isMasterPath(dbPath, env) && !allowMaster) { r.problems.push(`${dbPath} is the master copy; only the deploy job applies to it (--allow-master)`); return r; }
  if (!existsSync(dbPath)) { r.problems.push(`no database at ${dbPath}`); return r; }
  if (!approver || !/^[a-z]+:[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(approver)) { r.problems.push('CATALOG_APPROVER: the GitHub login of the person who approved the deploy is needed'); return r; }
  if (!APPROVALS.includes(approval)) { r.problems.push(`CATALOG_APPROVAL must be ${APPROVALS.join(' or ')}`); return r; }
  const { files, problems } = readChangeFiles(changesDir);
  if (problems.length) { r.problems.push(...problems); return r; }
  let db;
  try { db = openCatalogWriter({ dbPath }); } catch (error) { r.problems.push(error.message); return r; }
  const scratch = mkdtempSync(join(tmpdir(), 'catalog-apply-'));
  try {
    r.schema = one(db, 'PRAGMA user_version');
    r.from = r.to = one(db, 'SELECT max(revision) FROM catalog_revision') ?? 0;
    const plan = planFiles(db, files);
    r.published = plan.published.map((p) => ({ name: p.file.name, revision: p.revision }));
    r.notes.push(...plan.notes);
    if (plan.problems.length) { r.problems.push(...plan.problems); return r; }
    const source = (name) => {
      const s = prs.map.get(name) ?? prs.single ?? { pr: null, author: null, commit: null };
      return { ...s, commit: s.commit ?? commit };
    };
    r.pending = plan.pending.map((p) => ({ name: p.file.name, resume: p.resume?.id ?? null, source: source(p.file.name) }));
    if (!plan.pending.length) { r.ok = true; return r; }
    const note = (name) => `AD-121 ${name} (${sourceText(source(name))}); ${approvalText(approver, approval)}${runUrl ? ` in ${runUrl}` : ''}`.slice(0, 2000);
    const title = (file) => { const s = source(file.name); return titleFor({ file, pr: s.pr, commit: s.commit }); };

    // 1. Rehearsal on a scratch copy, compared with a fresh seed of the fixture + every change file.
    const copy = join(scratch, 'rehearsal.sqlite');
    db.exec(`VACUUM INTO ${quote(copy)}`);
    const rehearsal = new DatabaseSync(copy);
    try {
      rehearsal.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
      for (const p of plan.pending) {
        try { publishFile(rehearsal, p, { approver, title: title(p.file), note: note(p.file.name), backupDir: null, now }); } catch (error) {
          r.problems.push(`Rehearsal on a copy (nothing was written to ${dbPath}):\n${fileError(p.file, error)}`);
          return r;
        }
      }
      const expected = join(scratch, 'expected.sqlite');
      try { seedCatalog({ db: expected, changesDir, ...(fixture ? { fixture } : {}) }); } catch (error) {
        r.problems.push(`Could not build the expected catalogue (fixture + change files), so nothing was written: ${error.message}`);
        return r;
      }
      const diff = compareCatalogues(rehearsal, expected);
      if (diff.total) {
        r.drift = diff;
        r.problems.push(`Drift: after the pending files, ${dbPath} would differ from the fixture + change files in ${diff.total} rows, so nothing was written. Someone changed this catalogue without a change file. Ask SRE, then write a change file that brings the two together (or refresh the fixture from this catalogue).`);
        return r;
      }
    } finally {
      rehearsal.close();
    }

    // 2. The real thing, file by file; each publish backs up first.
    const dir = backupDir !== undefined ? backupDir : (backupDirFor(dbPath, env) ?? (allowMaster ? join(dirname(resolve(dbPath)), 'backups', 'before-publish') : null));
    for (const p of plan.pending) {
      try {
        const { id, revision } = publishFile(db, p, { approver, title: title(p.file), note: note(p.file.name), backupDir: dir, now });
        r.done.push({ name: p.file.name, id, revision, ops: p.file.ops.length, source: source(p.file.name), ...changesMarkdown(db, revision) });
        r.to = Number(revision.slice(1));
      } catch (error) {
        r.problems.push(fileError(p.file, error) + (r.done.length ? `\n  Published before it: ${r.done.map((d) => `${d.name} as ${d.revision}`).join(', ')}. Run the deploy again after the fix; it carries on from this file.` : ''));
        return r;
      }
    }

    // 3. The transitional files, as after a publish through the API.
    if (legacy) {
      try {
        r.legacy = writeLegacyFiles(db, legacyRoot ? { root: legacyRoot } : {});
      } catch (error) {
        r.problems.push(`Published, but catalog.js / library.json were not written again (${error.message}). Run: npm run catalog:generate -- --db ${dbPath}`);
        return r;
      }
    }
    r.ok = true;
    return r;
  } finally {
    db.close();
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function applyMarkdown(r) {
  const lines = ['## Furniture catalogue: change files on Fly (AD-121)', ''];
  lines.push(`- Catalogue: \`${r.db}\`${r.schema !== null ? `, schema ${r.schema}` : ''}${r.from !== null ? `, r${r.from}${r.to !== r.from ? ` → r${r.to}` : ''}` : ''}.`);
  lines.push(`- ${r.approval === 'none' ? approvalText(r.approver ?? '—', 'none') : `Approved by ${r.approver ?? '—'}`}${r.runUrl ? ` ([run](${r.runUrl}))` : ''}.`);
  lines.push(`- Already published: ${r.published.length}. Pending: ${r.pending.length ? r.pending.map((p) => `\`${p.name}\` (${sourceText(p.source)}${p.resume ? `, carrying on with change set ${p.resume}` : ''})`).join(', ') : 'none'}.`);
  if (r.pending.length && !r.problems.length) lines.push('- Rehearsal on a copy: the result equals the fixture + change files.');
  lines.push(`- Result: ${r.ok ? (r.done.length ? `**published ${r.done.length}**` : '**nothing to do**') : '**failed**'}`);
  for (const n of r.notes) lines.push(`- Note: ${n}`);
  if (r.problems.length) lines.push('', '```text', ...r.problems, '```');
  if (r.drift) lines.push('', differencesMarkdown(r.drift));
  for (const d of r.done) lines.push('', `<details><summary><code>${d.name}</code> → ${d.revision} (${sourceText(d.source)}): ${d.ops} operations, ${d.rows} row changes</summary>`, '', d.markdown, '', '</details>');
  if (r.legacy) lines.push('', `Written again: ${r.legacy.join(', ')}.`);
  return lines.join('\n');
}

export function statusOf({ db: dbPath, changesDir = CHANGES_DIR }) {
  const { files, problems } = readChangeFiles(changesDir);
  if (!existsSync(dbPath)) return { problems: [`no database at ${dbPath}`], rows: [] };
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const plan = planFiles(db, files);
    const rows = [
      ...plan.published.map((p) => ({ name: p.file.name, state: `published r${p.revision}` })),
      ...plan.pending.map((p) => ({ name: p.file.name, state: p.resume ? `pending (change set ${p.resume.id} ${p.resume.state})` : 'pending' })),
    ].sort((a, b) => a.name.localeCompare(b.name));
    return { problems: [...problems, ...plan.problems], notes: plan.notes, rows, schema: one(db, 'PRAGMA user_version') };
  } finally {
    db.close();
  }
}

function printSummary(markdown, env = process.env) {
  console.log('CATALOG_SUMMARY_BEGIN');
  console.log(markdown);
  console.log('CATALOG_SUMMARY_END');
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

if (isMain(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  const usage = 'usage: catalog:changes -- lint | check | status --db <catalogue> | apply --db <catalogue> [--allow-master] [--no-legacy]';
  try {
    if (command === 'lint') {
      const { files, problems } = readChangeFiles();
      for (const p of problems) console.error(p);
      console.log(problems.length ? `${problems.length} problems` : `${files.length} change files, all well-formed`);
      process.exit(problems.length ? 1 : 0);
    } else if (command === 'check') {
      const r = check();
      printSummary(checkMarkdown(r));
      process.exit(r.ok ? 0 : 1);
    } else if (command === 'status' && opt('db')) {
      const s = statusOf({ db: opt('db') });
      if (s.schema !== undefined) console.log(`schema ${s.schema}`);
      for (const row of s.rows) console.log(`${row.name}  ${row.state}`);
      if (!s.rows.length && !s.problems.length) console.log('no change files');
      for (const n of s.notes ?? []) console.log(`note: ${n}`);
      for (const p of s.problems) console.error(p);
      process.exit(s.problems.length ? 1 : 0);
    } else if (command === 'apply' && opt('db')) {
      const env = process.env;
      const login = env.CATALOG_APPROVER?.trim();
      if (!login || !LOGIN.test(login)) { console.error('CATALOG_APPROVER: the GitHub login of the person who approved the deploy'); process.exit(2); }
      const approval = env.CATALOG_APPROVAL?.trim() || 'approved';
      if (!APPROVALS.includes(approval)) { console.error(`CATALOG_APPROVAL must be ${APPROVALS.join(' or ')}`); process.exit(2); }
      const runUrl = env.CATALOG_RUN_URL?.trim() || null;
      if (runUrl && !/^https:\/\/\S+$/.test(runUrl)) { console.error('CATALOG_RUN_URL must be an https:// address'); process.exit(2); }
      const commit = env.CATALOG_COMMIT?.trim() || null;
      if (commit && !/^[0-9a-f]{7,40}$/.test(commit)) { console.error('CATALOG_COMMIT must be a commit hash'); process.exit(2); }
      const prs = prsFromEnv(env);
      const r = apply({ db: opt('db'), allowMaster: args.includes('--allow-master'), approver: `gh:${login}`, approval, runUrl, prs, commit, legacy: !args.includes('--no-legacy') });
      printSummary(applyMarkdown(r));
      process.exit(r.ok ? 0 : 1);
    } else {
      console.error(usage);
      process.exit(2);
    }
  } catch (error) {
    console.error(`catalog:changes: ${error.message}`);
    process.exit(1);
  }
}
