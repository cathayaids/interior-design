// Tests and the test reset refuse databases that are not on this machine (scripts/db-local-guard.mjs).
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { checkTestEnvironment, describeDatabase, isLocalDatabaseUrl } from '../../scripts/db-local-guard.mjs';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';

test('local means 127.0.0.1, localhost, ::1 or a unix socket', () => {
  for (const url of [
    'postgres://u:p@127.0.0.1:55432/interior_test', 'postgres://u:p@localhost/interior_test', 'postgresql://u:p@LOCALHOST:5432/x',
    'postgres://u:p@[::1]:5432/x', 'postgres:///interior_test', 'postgres://u@%2Fvar%2Frun%2Fpostgresql/x',
    'postgres:///x?host=/var/run/postgresql', 'postgres://u:p@localhost/x?host=/tmp', 'socket:/var/run/postgresql?db=x',
  ]) assert.equal(isLocalDatabaseUrl(url), true, url);
});

test('anything else is not local, including a host= override and other 127.x addresses', () => {
  for (const url of [
    'postgres://u:p@db.internal:5432/interior_test', 'postgres://u:p@192.168.1.20:5432/x', 'postgres://u:p@10.0.0.5/x',
    'postgres://u:p@127.0.0.2/x', 'postgres://u:p@localhost.example.com/x', 'postgres://u:p@localhost/x?host=db.internal',
    'postgres://u:p@localhost/x?host=/tmp,db.internal', 'postgres:///x?host=10.0.0.5', 'mysql://u:p@localhost/x',
    'not a url', '',
  ]) assert.equal(isLocalDatabaseUrl(url), false, url);
});

test('messages name the host and database, never the password', () => {
  assert.equal(describeDatabase('postgres://u:secret@db.internal:5432/shared'), 'db.internal:5432/shared');
  assert.throws(() => checkTestEnvironment({ DATABASE_URL: 'postgres://u:secret@db.internal:5432/shared' }),
    (error) => error.code === 'NON_LOCAL_DATABASE' && /DATABASE_URL points at db\.internal:5432\/shared/.test(error.message) &&
      !error.message.includes('secret'));
});

test('the test environment check covers the reset target and any inherited database URL', () => {
  assert.doesNotThrow(() => checkTestEnvironment({}));
  assert.doesNotThrow(() => checkTestEnvironment({ DATABASE_URL: 'postgres://u:p@127.0.0.1:55432/interior_dev' }));
  for (const env of [
    { TEST_DATABASE_URL: 'postgres://u:p@db.internal/interior_test' },
    { DATABASE_URL: 'postgres://u:p@db.internal/interior' },
    { DATABASE_URL_UNPOOLED: 'postgres://u:p@db.internal/interior' },
  ]) assert.throws(() => checkTestEnvironment(env), { code: 'NON_LOCAL_DATABASE' }, JSON.stringify(env));
});

test('npm run test:server stops before any test when a database URL is not local', () => {
  const run = (env) => spawnSync(process.execPath, ['scripts/db-local-guard.mjs'], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  const refused = run({ DATABASE_URL: 'postgres://u:secret@db.internal:5432/shared' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /refusing to run the database tests: DATABASE_URL points at db\.internal:5432\/shared/);
  assert.doesNotMatch(refused.stderr, /secret/);
  assert.equal(run({ TEST_DATABASE_URL: 'postgres://u:p@10.0.0.5/interior_test' }).status, 1);
  assert.equal(run({}).status, 0);
  const script = JSON.parse(spawnSync('npm', ['pkg', 'get', 'scripts.test:server'], { encoding: 'utf8' }).stdout);
  assert.match(script, /^node scripts\/db-local-guard\.mjs && /);
});

test('the reset refuses a remote database before connecting to it', async () => {
  // An unroutable address: if the guard did not stop it first, this would hang or fail with a network error instead.
  await assert.rejects(resetTestDatabase('postgres://u:p@10.255.255.1:5432/shared_test'), { code: 'NON_LOCAL_DATABASE' });
  await assert.rejects(resetTestDatabase('postgres://u:p@127.0.0.1:55432/interior_dev'), /must end in _test/);
});
