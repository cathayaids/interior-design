#!/usr/bin/env node
// AD-119: the file rules for everything that changes the furniture catalogue or the PostgreSQL schema. CI runs this on
// every pull request and on every push to feat/3d-asset-manager before anything is deployed.
//
//   node scripts/check-migrations.mjs [--base <git commit>] [--allow-change-fix]
//
// Always (no git needed):
//   catalog/migrations/  NNNN_name.sql, numbered 0001, 0002, … with no gap or repeat (PRAGMA user_version counts them,
//                        so catalog:migrate refuses a gap). Each one ends by setting its own number:
//                        PRAGMA user_version = N; (catalog:migrate rolls back a run that does not).
//   db/migrations/       NNNN_name.sql, no number used twice (AD-115: main and this line once both used 0003, 0004).
//   catalog/changes/     only NNNN-name.json (AD-121) and README.md; no number used twice; gaps are fine.
// With --base (the commit this change is compared with: the pull request's base, or the commit before the push):
//   - a file that exists in --base may not be edited, renamed or deleted in any of the three folders. The catalogue
//     does not record the text of a migration it ran, so an edited one would never reach Fly. Write a new file.
//     Exception: with --allow-change-fix (the pull request has the label catalog-change-fix) an existing
//     catalog/changes file may be edited, to fix one that failed and was never published; the deploy refuses one that
//     was published (AD-121 compares its hash).
//   - every new file's number must be higher than the highest number of its folder in --base, so a branch that is
//     behind cannot slip in an old number.
// The duplicate rule for db/migrations is the same as db-migrate.mjs's assertUniqueNumbers, written again here so this
// check runs without the pg package.
// Exit code: 0 all good, 1 a rule is broken (each problem is printed), 2 bad arguments or git failed.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FOLDERS = {
  'catalog/migrations': { pattern: /^\d{4}_[A-Za-z0-9_]+\.sql$/, example: '0006_add_colour.sql', sequential: true },
  'db/migrations': { pattern: /^\d{4}_[a-z0-9_]+\.sql$/, example: '0007_add_table.sql', sequential: false },
  'catalog/changes': { pattern: /^\d{4}-[a-z0-9-]{1,48}\.json$/, example: '0003-sofa-prices-dec.json', sequential: false, extra: ['README.md'] },
};
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const number = (name) => Number(name.slice(0, 4));

function listFolder(root, folder) {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => !name.startsWith('.')).sort();
}

/** Rules that need only the files on disk. Returns a list of problems (strings). */
export function checkFiles(root = ROOT) {
  const problems = [];
  for (const [folder, rule] of Object.entries(FOLDERS)) {
    const names = listFolder(root, folder);
    const numbered = [];
    for (const name of names) {
      if (rule.extra?.includes(name)) continue;
      if (statSync(join(root, folder, name)).isDirectory()) {
        problems.push(`${folder}/${name}: folders are not allowed here`);
      } else if (!rule.pattern.test(name)) {
        problems.push(`${folder}/${name}: the name must look like ${rule.example}`);
      } else {
        numbered.push(name);
      }
    }
    const byNumber = new Map();
    for (const name of numbered) byNumber.set(name.slice(0, 4), [...(byNumber.get(name.slice(0, 4)) ?? []), name]);
    for (const [n, same] of byNumber) {
      if (same.length > 1) problems.push(`${folder}: number ${n} is used by ${same.join(' and ')}; give the newer file the next free number`);
    }
    if (rule.sequential) {
      const numbers = [...byNumber.keys()].map(Number).sort((a, b) => a - b);
      const gap = numbers.findIndex((n, i) => n !== i + 1);
      if (gap >= 0) {
        problems.push(`${folder}: expected ${String(gap + 1).padStart(4, '0')} next but found ${String(numbers[gap]).padStart(4, '0')}; catalogue migrations have no gaps`);
      }
      for (const name of numbered) {
        const set = [...readFileSync(join(root, folder, name), 'utf8').matchAll(/^\s*PRAGMA\s+user_version\s*=\s*(\d+)\s*;/gim)].map((m) => Number(m[1]));
        if (set.at(-1) !== number(name)) problems.push(`${folder}/${name}: must set PRAGMA user_version = ${number(name)}; (found ${set.length ? set.join(', ') : 'none'})`);
      }
    }
  }
  return problems;
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Rules that compare the working tree (committed or not) with a base commit. Returns a list of problems (strings). */
export function checkAgainstBase(root = ROOT, base, { allowChangeFix = false } = {}) {
  const problems = [];
  const folders = Object.keys(FOLDERS);
  // Edits, deletions and renames of files the base has (git diff base → working tree, renames detected).
  const out = git(root, ['diff', '--name-status', '-M', '--no-color', base, '--', ...folders]);
  for (const line of out.split('\n').filter(Boolean)) {
    const [status, from, to] = line.split('\t');
    const folder = folders.find((f) => from.startsWith(`${f}/`));
    if (!folder || status === 'A') continue;
    if (status === 'M' && folder === 'catalog/changes' && allowChangeFix) continue; // an unpublished file being fixed
    const what = status === 'D' ? 'deleted' : status.startsWith('R') ? `renamed to ${to}` : 'edited';
    const hint = folder === 'catalog/changes'
      ? 'write a new change file instead (only an unpublished file may be fixed, with the label catalog-change-fix)'
      : 'write a new migration instead';
    problems.push(`${from}: already exists in ${base.slice(0, 7)} and was ${what}; ${hint}`);
  }
  // New files (committed or not) must be numbered above everything in the base folder.
  for (const folder of folders) {
    // A folder the base does not have yet (e.g. before the first catalog/changes file) counts as empty.
    const before = folderExistsAt(root, base, folder)
      ? git(root, ['ls-tree', '--name-only', `${base}:${folder}`]).split('\n').filter(Boolean)
      : [];
    const highest = Math.max(0, ...before.filter((name) => FOLDERS[folder].pattern.test(name)).map(number));
    for (const name of listFolder(root, folder)) {
      if (!before.includes(name) && FOLDERS[folder].pattern.test(name) && number(name) <= highest) {
        problems.push(`${folder}/${name}: new files need a number above ${String(highest).padStart(4, '0')}, the highest in ${base.slice(0, 7)}; renumber it`);
      }
    }
  }
  return problems;
}

function folderExistsAt(root, base, folder) {
  try {
    git(root, ['cat-file', '-e', `${base}:${folder}`]);
    return true;
  } catch {
    return false;
  }
}

/** Both kinds of checks. */
export function checkAll({ root = ROOT, base, allowChangeFix = false } = {}) {
  return [...checkFiles(root), ...(base ? checkAgainstBase(root, base, { allowChangeFix }) : [])];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--base');
  const base = i >= 0 ? args[i + 1] : undefined;
  if (i >= 0 && !base) { console.error('usage: node scripts/check-migrations.mjs [--base <commit>] [--allow-change-fix]'); process.exit(2); }
  let problems;
  try {
    if (base) git(ROOT, ['cat-file', '-e', `${base}^{commit}`]);
    problems = checkAll({ base, allowChangeFix: args.includes('--allow-change-fix') });
  } catch (error) {
    console.error(`check-migrations: git failed: ${error.stderr?.toString().trim() || error.message}`);
    process.exit(2);
  }
  if (problems.length) {
    for (const p of problems) console.error(process.env.GITHUB_ACTIONS ? `::error::${p}` : `✗ ${p}`);
    process.exit(1);
  }
  console.log(`check-migrations: ok${base ? ` (compared with ${base.slice(0, 7)})` : ''}`);
}
