// Tests and the test reset may only touch a database on this machine (AD-004: once a shared API and database exist,
// a wrong URL must not let `npm run test:server` drop a teammate's data).
//
// Local means: 127.0.0.1, localhost or ::1, or a unix socket (an empty host, a host that is a socket path, or a
// `host=/path` parameter). Anything else, including other 127.x addresses and host names that resolve to this machine,
// is refused: the check reads the URL only, it does not resolve names.
//
//   node scripts/db-local-guard.mjs     exits 1 with the reason when TEST_DATABASE_URL (or the default) or an inherited
//                                       DATABASE_URL is not local; `npm run test:server` runs it first.
import { isMain } from './lib/is-main.mjs';
export const DEFAULT_TEST_URL = 'postgres://interior:interior-local-only@127.0.0.1:55432/interior_test';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const localHost = (host) => host === '' || LOCAL_HOSTS.has(host.toLowerCase()) || host.startsWith('/');

/** Whether a PostgreSQL connection URL points at this machine. Unparseable URLs are not local. */
export function isLocalDatabaseUrl(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  if (!['postgres:', 'postgresql:', 'socket:'].includes(parsed.protocol)) return false;
  if (parsed.protocol === 'socket:') return true;   // socket:/path/to/dir?db=…: always a unix socket
  if (!localHost(decodeURIComponent(parsed.hostname))) return false;
  // libpq lets host= in the query override the URL's host (several hosts separated by commas).
  return parsed.searchParams.getAll('host').every((value) => value.split(',').every((host) => localHost(host.trim())));
}

/** Where a URL points, for messages: host and database only, never the password. */
export function describeDatabase(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.searchParams.get('host') ?? decodeURIComponent(parsed.hostname) ?? '';
    return `${host || '(default socket)'}${parsed.port ? `:${parsed.port}` : ''}/${decodeURIComponent(parsed.pathname.slice(1))}`;
  } catch {
    return '(unparseable URL)';
  }
}

export class NonLocalDatabaseError extends Error {
  constructor(name, url) {
    super(`${name} points at ${describeDatabase(url)}, which is not on this machine. Tests and the test reset only run ` +
      'against 127.0.0.1, localhost, ::1 or a unix socket, so they cannot drop a shared database. Point it at the local ' +
      `Docker database (${describeDatabase(DEFAULT_TEST_URL)}) or unset it.`);
    this.code = 'NON_LOCAL_DATABASE';
  }
}

export function assertLocalDatabase(url, name = 'DATABASE_URL') {
  if (!isLocalDatabaseUrl(url)) throw new NonLocalDatabaseError(name, url);
}

/** The databases a test run would touch: the reset target, and any DATABASE_URL a test process inherits. */
export function checkTestEnvironment(env = process.env) {
  assertLocalDatabase(env.TEST_DATABASE_URL || DEFAULT_TEST_URL, env.TEST_DATABASE_URL ? 'TEST_DATABASE_URL' : 'the default test URL');
  if (env.DATABASE_URL) assertLocalDatabase(env.DATABASE_URL, 'DATABASE_URL');
  if (env.DATABASE_URL_UNPOOLED) assertLocalDatabase(env.DATABASE_URL_UNPOOLED, 'DATABASE_URL_UNPOOLED');
}

if (isMain(import.meta.url)) {
  try {
    checkTestEnvironment();
  } catch (error) {
    console.error(`refusing to run the database tests: ${error.message}`);
    process.exit(1);
  }
}
