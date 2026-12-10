// AD-123: scripts/access-keys.mjs (new / list / update). Dummy keys only, never deployment secrets.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { accessKeys, hasAccess } from '../../server/api-access.js';
import { addDays, listKeys, main, newKey, taiwanDate, updateKeys } from '../../scripts/access-keys.mjs';

const digest = k => createHash('sha256').update(k).digest('hex');
const alice = 'test-alice-'.padEnd(43, 'a'), bob = 'test-bob-'.padEnd(43, 'b');
// 2026-12-11 10:00 Taiwan time.
const NOW = Date.parse('2026-12-11T10:00:00+08:00');

async function run(argv, { env = {}, stdin = '' } = {}) {
  const out = [], err = [];
  const input = Readable.from([stdin]);
  const code = await main(argv, { env, stdin: input, out: x => out.push(x), err: x => err.push(x), now: NOW });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

test('taiwanDate and addDays use Taiwan calendar days', () => {
  assert.equal(taiwanDate(Date.parse('2026-12-11T15:59:59Z')), '2026-12-11');
  assert.equal(taiwanDate(Date.parse('2026-12-11T16:00:00Z')), '2026-12-12');
  assert.equal(addDays('2026-12-11', 90), '2027-03-11');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('new: default 90 days, its own date or day count, and an entry the server accepts and matches', async () => {
  const { key, entry } = newKey({ name: 'alice', now: NOW });
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(entry, { alice: { hash: digest(key), expires: '2027-03-11' } });
  const keys = accessKeys(JSON.stringify(entry));
  assert.equal(hasAccess({ headers: { authorization: 'Bearer ' + key } }, keys, NOW), true);
  assert.equal(newKey({ name: 'a', days: '30', now: NOW }).entry.a.expires, '2027-01-10');
  assert.equal(newKey({ name: 'a', expires: '2027-06-30', now: NOW }).entry.a.expires, '2027-06-30');
  assert.notEqual(newKey({ name: 'a', now: NOW }).key, key, 'a fresh key every time');

  const printed = await run(['new', '--name', 'alice']);
  assert.equal(printed.code, 0);
  const lines = printed.out.split('\n');
  const line = JSON.parse(lines.at(-1));
  assert.equal(digest(lines[1]), line.alice.hash, 'the line to send carries only the hash of the printed key');
  assert.ok(!lines.at(-1).includes(lines[1]), 'the line to send does not contain the key');
  for (const args of [[], ['--name', 'bad/name'], ['--name', 'a', '--days', '0'], ['--name', 'a', '--days', '367'], ['--name', 'a', '--days', '1.5'],
    ['--name', 'a', '--expires', '2027-02-30'], ['--name', 'a', '--expires', '2026-12-10'], ['--name', 'a', '--days', '9', '--expires', '2027-01-01'], ['--name', 'a', '--bogus', '1'], ['--name', '__proto__']]) {
    const r = await run(['new', ...args]);
    assert.equal(r.code, 2, args.join(' '));
    assert.equal(r.out, '', 'nothing printed on a usage error');
  }
});

test('list: names and dates only, from the environment or stdin; status and days left in Taiwan days', async () => {
  const setting = JSON.stringify({
    alice: { hash: digest(alice), expires: '2026-12-10' },   // ended last night
    bob: { hash: digest(bob), expires: '2026-12-11' },       // works until tonight
    carol: { hash: digest('c'.repeat(43)), expires: '2026-12-24' }, // 13 days
    dave: { hash: digest('d'.repeat(43)), expires: '2026-12-25' },  // 14 days
    erin: digest('e'.repeat(43)),
  });
  const { rows, summary } = listKeys(setting, NOW);
  assert.deepEqual(rows.map(r => [r.name, r.expires, r.daysLeft, r.status]), [
    ['alice', '2026-12-10', -1, 'expired'], ['bob', '2026-12-11', 0, 'expiring'], ['carol', '2026-12-24', 13, 'expiring'],
    ['dave', '2026-12-25', 14, 'ok'], ['erin', null, null, 'no-expiry'],
  ]);
  assert.deepEqual(summary, { total: 5, noExpiry: 1, tooFar: 0, expired: 1, expiringSoon: 2 });

  const text = await run(['list'], { env: { API_ACCESS_KEYS: setting } });
  assert.equal(text.code, 0);
  assert.match(text.out, /alice\s+2026-12-10\s+-1\s+expired/);
  assert.match(text.out, /erin\s+— \(legacy, no expiry\)/);
  assert.match(text.out, /5 key\(s\): 1 expired, 2 expiring within 14 days, 1 without an expiry date, 0 more than 366 days ahead\./);
  const json = JSON.parse((await run(['list', '--json', '--stdin'], { stdin: setting })).out);
  assert.equal(json.gate, 'on'); assert.equal(json.today, '2026-12-11'); assert.equal(json.keys.length, 5);
  for (const output of [text.out, JSON.stringify(json)]) for (const secret of [digest(alice), digest(bob), alice, bob]) assert.ok(!output.includes(secret));

  assert.deepEqual(JSON.parse((await run(['list', '--json'])).out), { gate: 'off', keys: [] });
  assert.match((await run(['list'])).out, /not set: the gate is off/);
  const bad = await run(['list'], { env: { API_ACCESS_KEYS: '{"alice":{"hash":"sensitive","expires":"2027-01-01"}}' } });
  assert.equal(bad.code, 1); assert.match(bad.err, /API_ACCESS_KEYS must be/); assert.doesNotMatch(bad.err + bad.out, /sensitive/);
});

test('update: reissue replaces one entry, revoke removes one, others untouched; refuses to empty the gate or reuse a hash', async () => {
  const current = JSON.stringify({ alice: digest(alice), bob: { hash: digest(bob), expires: '2027-01-31' } });
  const { entry } = newKey({ name: 'alice', now: NOW });
  const reissued = updateKeys(current, { set: [JSON.stringify(entry)] }, NOW);
  assert.deepEqual(JSON.parse(reissued.text), { alice: entry.alice, bob: { hash: digest(bob), expires: '2027-01-31' } });
  assert.deepEqual(reissued.changes, ['replaced alice (expires 2027-03-11)']);
  const keys = accessKeys(reissued.text);
  assert.equal(hasAccess({ headers: { authorization: 'Bearer ' + alice } }, keys, NOW), false, 'the old key stops working');
  assert.equal(hasAccess({ headers: { authorization: 'Bearer ' + bob } }, keys, NOW), true, 'bob is not affected');

  const revoked = await run(['update', '--remove', 'alice'], { stdin: current });
  assert.equal(revoked.code, 0); assert.match(revoked.err, /removed alice/);
  assert.deepEqual(JSON.parse(revoked.out), { bob: { hash: digest(bob), expires: '2027-01-31' } });

  for (const [args, code] of [
    [['--remove', 'alice', '--remove', 'bob'], 2], [['--remove', 'nobody'], 2], [[], 2],
    [['--set', 'not json'], 2], [['--set', '{"a":{"hash":"x","expires":"2027-01-01"},"b":{}}'], 2],
    [['--set', JSON.stringify({ carol: { hash: digest(bob), expires: '2027-01-01' } })], 1],
    [['--set', JSON.stringify({ carol: { hash: digest('c'), expires: '2026-12-10' } })], 2],
    [['--set', JSON.stringify({ carol: { hash: digest('c'), expires: '2027-02-30' } })], 1],
    [['--set', '{"__proto__":{"hash":"' + digest('p') + '","expires":"2027-03-01"}}'], 1],
  ]) {
    const r = await run(['update', ...args], { stdin: current });
    assert.equal(r.code, code, args.join(' ')); assert.equal(r.out, '', 'no partial setting printed');
  }
  assert.equal((await run(['update', '--remove', 'alice'], { stdin: '' })).code, 2, 'no current setting on stdin');
});

test('the command runs through a symlinked path, and a usage error exits non-zero', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'access-keys-'));
  try {
    const link = join(dir, 'repo');
    await symlink(resolve('.'), link);
    const env = { PATH: process.env.PATH, API_ACCESS_KEYS: JSON.stringify({ alice: { hash: digest(alice), expires: addDays(taiwanDate(), 30) } }) };
    const listed = spawnSync(process.execPath, ['--no-warnings', join(link, 'scripts/access-keys.mjs'), 'list', '--json'], { env, encoding: 'utf8' });
    assert.equal(listed.status, 0, listed.stderr);
    assert.equal(JSON.parse(listed.stdout).keys[0].daysLeft, 30);
    const usage = spawnSync(process.execPath, ['--no-warnings', 'scripts/access-keys.mjs', 'nope'], { env, encoding: 'utf8' });
    assert.equal(usage.status, 2); assert.match(usage.stderr, /unknown command/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('AD-123 QA: no expiry more than 366 days ahead from new or update --set; list reports existing ones as too-far', async () => {
  // NOW is 2026-12-11 in Taiwan: the latest allowed last day is 2027-12-12.
  assert.equal(newKey({ name: 'a', expires: '2027-12-12', now: NOW }).entry.a.expires, '2027-12-12');
  assert.equal(newKey({ name: 'a', days: '366', now: NOW }).entry.a.expires, '2027-12-12');
  const tooFar = await run(['new', '--name', 'a', '--expires', '2027-12-13']);
  assert.equal(tooFar.code, 2); assert.match(tooFar.err, /at most 366 days from today \(2027-12-12\)/); assert.equal(tooFar.out, '');

  const current = JSON.stringify({ bob: { hash: digest(bob), expires: '2027-01-31' } });
  const line = expires => JSON.stringify({ alice: { hash: digest(alice), expires } });
  assert.equal((await run(['update', '--set', line('2027-12-12')], { stdin: current })).code, 0, 'today + 366 is allowed');
  for (const expires of ['2027-12-13', '9999-12-31']) {
    const r = await run(['update', '--set', line(expires)], { stdin: current });
    assert.equal(r.code, 2, expires); assert.equal(r.out, '', 'no setting printed');
    assert.match(r.err, /--set alice: the expiry date can be at most 366 days from today \(2027-12-12\)/);
  }

  const setting = JSON.stringify({ alice: { hash: digest(alice), expires: '9999-12-31' }, bob: { hash: digest(bob), expires: '2027-12-12' } });
  const { rows, summary } = listKeys(setting, NOW);
  assert.deepEqual(rows.map(r => [r.name, r.status]), [['alice', 'too-far'], ['bob', 'ok']]);
  assert.deepEqual(summary, { total: 2, noExpiry: 0, tooFar: 1, expired: 0, expiringSoon: 0 });
  const json = JSON.parse((await run(['list', '--json'], { env: { API_ACCESS_KEYS: setting } })).out);
  assert.equal(json.summary.tooFar, 1); assert.equal(json.keys[0].status, 'too-far');
  assert.match((await run(['list'], { env: { API_ACCESS_KEYS: setting } })).out, /1 more than 366 days ahead\./);
  assert.equal((await run(['update', '--remove', 'bob'], { stdin: setting })).code, 0, 'an existing too-far entry does not block other changes');
});
