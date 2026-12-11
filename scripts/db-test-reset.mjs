// Recreate the local test database and apply every migration.
// Only ever touches a database on this machine (scripts/db-local-guard.mjs) whose name ends in _test, so it cannot drop
// anything real or shared.
//
//   docker compose up -d db
//   node scripts/db-test-reset.mjs        prints the TEST_DATABASE_URL to use
//
// TEST_DATABASE_URL overrides the default (postgres://interior:interior-local-only@127.0.0.1:55432/interior_test).
import pg from 'pg';
import { migrate } from './db-migrate.mjs';
import { assertLocalDatabase, DEFAULT_TEST_URL } from './db-local-guard.mjs';
import { isMain } from './lib/is-main.mjs';

export { DEFAULT_TEST_URL };

/** Drops and recreates a local *_test database, empty (no migrations). Returns the URL. */
export async function recreateTestDatabase(url = process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL) {
  assertLocalDatabase(url, process.env.TEST_DATABASE_URL ? 'TEST_DATABASE_URL' : 'the test URL');
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[a-z0-9_]+_test$/.test(name)) throw new Error(`refusing to reset "${name}": the name must end in _test`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.href });
  await client.connect();
  try {
    await client.query(`drop database if exists ${name} with (force)`);
    await client.query(`create database ${name}`);
  } finally {
    await client.end();
  }
  return url;
}

export async function resetTestDatabase(url = process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL, { log = () => {} } = {}) {
  await recreateTestDatabase(url);
  await migrate(url, { log });
  return url;
}

if (isMain(import.meta.url)) {
  resetTestDatabase(undefined, { log: console.log })
    .then((url) => console.log(`TEST_DATABASE_URL=${url}`))
    .catch((error) => { console.error('reset failed:', error.message); process.exit(1); });
}
