// Apply db/migrations/*.sql in name order, once each, recording them in schema_migrations.
// A migration that was already applied and has since been edited stops the run (write a new file instead).
// Two files with the same number stop the run before it connects (AD-115: main and this line once both used 0003, 0004).
//
//   node scripts/db-migrate.mjs                    uses DATABASE_URL_UNPOOLED, else DATABASE_URL
//   node scripts/db-migrate.mjs --url <postgres>   explicit target (e.g. the local test database)
//
// Uses a direct (unpooled) connection: each migration runs in its own transaction.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { isMain } from './lib/is-main.mjs';

const defaultDir = new URL('../db/migrations/', import.meta.url);
const MIGRATION_NAME = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Throws when two migration files share their four-digit number; the error names every clash. */
export function assertUniqueNumbers(files) {
  const byNumber = new Map();
  for (const name of files) byNumber.set(name.slice(0, 4), [...(byNumber.get(name.slice(0, 4)) ?? []), name]);
  const clashes = [...byNumber.values()].filter((names) => names.length > 1);
  if (clashes.length) {
    throw new Error(`migration numbers must be unique: ${clashes.map((names) => names.join(' and ')).join('; ')}; ` +
      'renumber the new file (never one that a shared database has already applied)');
  }
}

/** The migration file names in a directory, in the order they run. Throws for a duplicate number. */
export async function migrationFiles(dir = defaultDir) {
  const files = (await readdir(dir)).filter((f) => MIGRATION_NAME.test(f)).sort();
  assertUniqueNumbers(files);
  return files;
}

export async function migrate(url, { log = console.log, dir = defaultDir } = {}) {
  const files = await migrationFiles(dir);   // before connecting: a clash never touches the database
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`create table if not exists schema_migrations (
      name text primary key, sha256 text not null, applied_at timestamptz not null default now())`);
    const done = new Map((await client.query('select name, sha256 from schema_migrations')).rows.map((r) => [r.name, r.sha256]));
    const applied = [];
    for (const name of files) {
      const sql = await readFile(new URL(name, dir), 'utf8');
      const sha = createHash('sha256').update(sql).digest('hex');
      if (done.has(name)) {
        if (done.get(name) !== sha) throw new Error(`${name} was applied but has changed since; add a new migration instead`);
        continue;
      }
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name, sha256) values ($1, $2)', [name, sha]);
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw new Error(`${name}: ${error.message}`);
      }
      applied.push(name);
      log(`applied ${name}`);
    }
    if (!applied.length) log('database is up to date');
    return applied;
  } finally {
    await client.end();
  }
}

if (isMain(import.meta.url)) {
  const i = process.argv.indexOf('--url');
  const url = i > 0 ? process.argv[i + 1] : process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) { console.error('Set DATABASE_URL_UNPOOLED (or DATABASE_URL), or pass --url.'); process.exit(2); }
  migrate(url).catch((error) => { console.error('migration failed:', error.message); process.exit(1); });
}
