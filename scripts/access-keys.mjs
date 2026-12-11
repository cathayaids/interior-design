#!/usr/bin/env node
// AD-123: per-person API access keys with an expiry date (the gate itself is server/api-access.js, AD-106).
//
//   node scripts/access-keys.mjs new --name <label> [--days 90 | --expires YYYY-MM-DD]
//       On the person's own computer. Prints the private key and the one line to send to SRE (hash and expiry only).
//   node scripts/access-keys.mjs list [--json] [--stdin]
//       Read-only. Names and expiry dates of API_ACCESS_KEYS (or the JSON on stdin); never keys or hashes.
//   node scripts/access-keys.mjs update [--set '<line from new>'] [--remove <label>] [--today YYYY-MM-DD] < current.json
//       Offline. Reads the current API_ACCESS_KEYS JSON on stdin and prints the new JSON. Never touches a server.
//
// Dates are Taiwan dates. `expires` is the last day the key works; it is refused from 00:00 the next day (UTC+8).
// Exit codes: 0 success, 1 invalid setting or input, 2 usage error.
import { createHash, randomBytes } from 'node:crypto';
import { accessKeys, addDays, expiryInstant, latestExpiry, MAX_DAYS, taiwanDate } from '../server/api-access.js';
import { isMain } from './lib/is-main.mjs';

export const DEFAULT_DAYS = 90;
export const SOON_DAYS = 14;
const DAY_MS = 86_400_000;
const NAME = /^[\w .-]{1,40}$/;

class UsageError extends Error {}

export { addDays, taiwanDate };

function parseArgs(argv, spec) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const name = arg.slice(2);
    if (!(name in spec)) throw new UsageError(`unknown option ${arg}`);
    if (spec[name] === 'flag') { out[name] = true; continue; }
    if (i + 1 >= argv.length) throw new UsageError(`${arg} needs a value`);
    const value = argv[++i];
    if (spec[name] === 'list') (out[name] ??= []).push(value); else out[name] = value;
  }
  return out;
}

function expiryFrom({ days, expires }, today) {
  if (days !== undefined && expires !== undefined) throw new UsageError('use --days or --expires, not both');
  if (expires !== undefined) {
    if (Number.isNaN(expiryInstant(expires))) throw new UsageError('--expires must be a real date, YYYY-MM-DD');
    if (expires < today) throw new UsageError('--expires is already in the past');
    if (expires > addDays(today, MAX_DAYS)) throw new UsageError(`--expires can be at most ${MAX_DAYS} days from today (${addDays(today, MAX_DAYS)})`);
    return expires;
  }
  const n = days === undefined ? DEFAULT_DAYS : Number(days);
  if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) throw new UsageError(`--days must be a whole number from 1 to ${MAX_DAYS}`);
  return addDays(today, n);
}

/** `new`: a fresh key and the entry for it. The key is returned for printing on the person's own computer only. */
export function newKey({ name, days, expires, now = Date.now() } = {}) {
  if (typeof name !== 'string' || !NAME.test(name) || name === '__proto__') throw new UsageError('--name is required: 1–40 letters, digits, space, _ . -');
  const key = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(key).digest('hex');
  const entry = { [name]: { hash, expires: expiryFrom({ days, expires }, taiwanDate(now)) } };
  return { key, entry };
}

/** `list`: one row per key, in the order of the setting. Never includes keys or hashes. */
export function listKeys(value, now = Date.now()) {
  const keys = accessKeys(value);
  if (keys === null) return null;
  const rows = keys.map(({ name, expires, notAfter }) => {
    if (notAfter === null) return { name, expires: null, daysLeft: null, status: 'no-expiry' };
    // Whole Taiwan days from today to the last valid day: 0 means it stops working tonight.
    const daysLeft = Math.round((Date.parse(`${expires}T00:00:00Z`) - Date.parse(`${taiwanDate(now)}T00:00:00Z`)) / DAY_MS);
    const status = notAfter <= now ? 'expired' : expires > latestExpiry(now) ? 'too-far' : daysLeft < SOON_DAYS ? 'expiring' : 'ok';
    return { name, expires, daysLeft, status };
  });
  const count = status => rows.filter(r => r.status === status).length;
  return { rows, summary: { total: rows.length, noExpiry: count('no-expiry'), tooFar: count('too-far'), expired: count('expired'), expiringSoon: count('expiring') } };
}

function formatList({ rows }) {
  const header = ['name', 'expires (Taiwan)', 'days left', 'status'];
  const cells = rows.map(r => [r.name, r.expires ?? '— (legacy, no expiry)', r.daysLeft === null ? '—' : String(r.daysLeft), r.status]);
  const width = header.map((h, i) => Math.max(h.length, ...cells.map(c => c[i].length)));
  const line = c => c.map((x, i) => x.padEnd(width[i])).join('  ').trimEnd();
  return [line(header), ...cells.map(line)].join('\n');
}

/** `update`: apply --set lines and --remove labels to the current setting. Returns the new JSON text. */
export function updateKeys(current, { set = [], remove = [] } = {}, now = Date.now()) {
  if (!current) throw new UsageError('pipe the current API_ACCESS_KEYS JSON on stdin');
  accessKeys(current); // the current setting must itself be valid
  if (!set.length && !remove.length) throw new UsageError('nothing to do: give --set or --remove');
  // A null-prototype object: a label can never reach Object.prototype or silently vanish from the output.
  const config = Object.assign(Object.create(null), JSON.parse(current));
  const changes = [];
  for (const name of remove) {
    if (!Object.hasOwn(config, name)) throw new UsageError(`--remove ${name}: no key with that name`);
    delete config[name];
    changes.push(`removed ${name}`);
  }
  const today = taiwanDate(now);
  for (const line of set) {
    let parsed;
    try { parsed = JSON.parse(line); } catch { throw new UsageError('--set takes the one-line JSON printed by `new`'); }
    const entries = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.entries(parsed) : [];
    if (entries.length !== 1) throw new UsageError('--set takes the one-line JSON printed by `new`');
    const [[name, entry]] = entries;
    if (!entry || typeof entry !== 'object' || typeof entry.expires !== 'string') throw new UsageError(`--set ${name}: the entry needs a hash and an expiry date`);
    if (entry.expires < today) throw new UsageError(`--set ${name}: that key has already expired`);
    if (entry.expires > addDays(today, MAX_DAYS)) throw new UsageError(`--set ${name}: the expiry date can be at most ${MAX_DAYS} days from today (${addDays(today, MAX_DAYS)}); ask for a new line with \`new\``);
    changes.push(`${Object.hasOwn(config, name) ? 'replaced' : 'added'} ${name} (expires ${entry.expires})`);
    config[name] = entry;
  }
  if (!Object.keys(config).length) throw new UsageError('that would remove every key; an unset gate is open to everyone, so keep at least one');
  const text = JSON.stringify(config);
  const labels = accessKeys(text).map(k => k.name); // the server's own validation: bad hash, bad date, duplicate hash
  for (const line of set) if (!labels.includes(Object.keys(JSON.parse(line))[0])) throw new Error('a --set entry is missing from the result');
  return { text, changes };
}

async function readStdin(stdin) {
  if (stdin.isTTY) throw new UsageError('pipe the API_ACCESS_KEYS JSON on stdin');
  let text = '';
  for await (const chunk of stdin) text += chunk;
  return text.trim();
}

export async function main(argv = process.argv.slice(2), { env = process.env, stdin = process.stdin, out = console.log, err = console.error, now = Date.now() } = {}) {
  const [command, ...rest] = argv;
  try {
    if (command === 'new') {
      const args = parseArgs(rest, { name: 'value', days: 'value', expires: 'value' });
      const { key, entry } = newKey({ ...args, now });
      out('Your private key. Keep it on this computer and paste it only into the app. Never send it to anyone:');
      out(key);
      out('');
      out('Send only this line to SRE (hash and expiry date, not the key):');
      out(JSON.stringify(entry));
      return 0;
    }
    if (command === 'list') {
      const args = parseArgs(rest, { json: 'flag', stdin: 'flag' });
      const value = args.stdin ? await readStdin(stdin) : env.API_ACCESS_KEYS;
      const result = listKeys(value, now);
      if (result === null) { args.json ? out(JSON.stringify({ gate: 'off', keys: [] })) : out('API_ACCESS_KEYS is not set: the gate is off and the API is open.'); return 0; }
      if (args.json) out(JSON.stringify({ gate: 'on', today: taiwanDate(now), keys: result.rows, summary: result.summary }));
      else {
        out(formatList(result));
        const { total, noExpiry, tooFar, expired, expiringSoon } = result.summary;
        out(`\n${total} key(s): ${expired} expired, ${expiringSoon} expiring within ${SOON_DAYS} days, ${noExpiry} without an expiry date, ${tooFar} more than ${MAX_DAYS} days ahead.`);
      }
      return 0;
    }
    if (command === 'update') {
      const args = parseArgs(rest, { set: 'list', remove: 'list' });
      const { text, changes } = updateKeys(await readStdin(stdin), args, now);
      for (const change of changes) err(change);
      out(text);
      return 0;
    }
    throw new UsageError(`unknown command ${command ?? '(none)'}; use new, list or update`);
  } catch (error) {
    // Configuration errors never echo the setting (accessKeys' message is generic).
    err(`access-keys: ${error.message}`);
    return error instanceof UsageError ? 2 : 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = await main();
