// Integration tests against a real local Postgres (docker compose up -d db). Skipped when it is not running.
//   node --test test/server/*.test.mjs
import { strict as assert } from 'node:assert';
import { after, before, describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { migrate } from '../../scripts/db-migrate.mjs';

let url = null;
try { url = await resetTestDatabase(); } catch (error) {
  if (error.code === 'NON_LOCAL_DATABASE') throw error;   // never skip quietly past the guard
  console.log(`# skipped: no local test database (${error.code ?? error.message})`);
}

describe('rooms-sql against Postgres', { skip: !url }, () => {
  let sql, db, closeDb, query;
  const key = 'k'.repeat(43), other = 'o'.repeat(43);
  const room = (k, x = 0) => ({ key: k, space: '客廳', name: '客廳', geometry: { w: 5.6, d: 4.7, h: 2.8 }, state: { v: 1, positions: { sofa: { x, z: 0 } } } });

  before(async () => {
    process.env.DATABASE_URL = url;
    ({ db, closeDb, query } = await import('../../server/db.js'));
    sql = await import('../../server/rooms-sql.js');
  });
  after(async () => { await closeDb?.(); });

  test('migrations are recorded and a second run applies nothing', async () => {
    const rows = await query('select name from schema_migrations order by name');
    assert.deepEqual(rows.map((r) => r.name), [
      '0001_init.sql', '0002_room_state_shape.sql', '0003_photo_renders.sql', '0003_project_import_receipt.sql',
      '0004_ai_request_quota.sql', '0004_room_edit_receipts.sql',
    ]);
    assert.deepEqual(await migrate(url, { log() {} }), []);
  });

  test('create writes the project, its rooms at version 1, an import event each and HomeModel v1', async () => {
    const home = { schema: 'homemodel/1', source: { kind: 'legacy' }, rooms: [] };
    const got = await sql.createProject({ name: '新家 1', ownerKey: key, catalogVersion: 'c1', rooms: [room('living'), room('s1')], home });
    assert.equal(got.created, true);
    assert.match(got.id, /^p_[A-Za-z0-9_-]{22}$/);
    const rooms = await query('select room_key, position, version from rooms where project_id = $1 order by position', [got.id]);
    assert.deepEqual(rooms, [{ room_key: 'living', position: 0, version: 1 }, { room_key: 's1', position: 1, version: 1 }]);
    const events = await query("select room_key, kind, version from layout_events where project_id = $1 order by id", [got.id]);
    assert.deepEqual(events.map((e) => [e.room_key, e.kind, e.version]), [['living', 'import', 1], ['s1', 'import', 1]]);
    const homes = await query('select version, status, source_kind from home_versions where project_id = $1', [got.id]);
    assert.deepEqual(homes, [{ version: 1, status: 'confirmed', source_kind: 'legacy' }]);
    assert.equal((await query('select home_version from projects where id = $1', [got.id]))[0].home_version, 1);
  });

  test('an import retried with the same key returns the same project; a different key is a conflict', async () => {
    const importId = '7d1f3c1e-8a55-4c1b-9a6e-2f0c4b1d9e01';
    const first = await sql.createProject({ name: '舊專案', ownerKey: key, importId, catalogVersion: 'c1', rooms: [room('living')] });
    const again = await sql.createProject({ name: '舊專案', ownerKey: key, importId, catalogVersion: 'c1', rooms: [room('living')] });
    assert.deepEqual(again, { id: first.id, created: false });
    assert.deepEqual(await sql.createProject({ name: '舊專案', ownerKey: other, importId, catalogVersion: 'c1', rooms: [room('living')] }), { conflict: 'already_imported' });
    assert.equal((await query('select count(*)::int as n from rooms where project_id = $1', [first.id]))[0].n, 1);
  });

  test('only the owner key opens a project', async () => {
    const { id } = await sql.createProject({ name: 'p', ownerKey: key, catalogVersion: 'c1', rooms: [room('living')] });
    assert.equal((await sql.ownedProject(id, key))?.id, id);
    assert.equal(await sql.ownedProject(id, other), null);
    assert.equal(await sql.ownedProject(id, 'short'), null);
    assert.equal(await sql.ownedProject('p_' + 'x'.repeat(22), key), null);
  });

  test('a write at the current version succeeds once; the second writer gets the current version back', async () => {
    const { id } = await sql.createProject({ name: 'p', ownerKey: key, catalogVersion: 'c1', rooms: [room('living')] });
    const write = (x) => sql.writeRoomState({ projectId: id, roomKey: 'living', baseVersion: 1, state: room('living', x).state, kind: 'apply', actor: 'owner', commands: [{ op: 'move', target: 'sofa', x, z: 0 }], label: '沙發已移動' });
    // Hold the row until both writers are waiting, so they start from the same version.
    const blocker = await db().connect();
    let writes;
    let waiting = 0;
    try {
      await blocker.query('begin');
      await blocker.query('select 1 from rooms where project_id = $1 and room_key = $2 for update', [id, 'living']);
      writes = Promise.allSettled([write(1), write(2)]);
      const deadline = Date.now() + 5000;
      do {
        const [activity] = await query("select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'");
        waiting = activity.waiting;
        if (waiting < 2) await delay(20);
      } while (waiting < 2 && Date.now() < deadline);
    } finally {
      try { await blocker.query('rollback'); } finally { blocker.release(); }
    }
    const [a, b] = (await writes).map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    assert.equal(waiting, 2, 'both writers must wait on the locked room');
    const wins = [a, b].filter((r) => r.version === 2), loses = [a, b].filter((r) => 'conflict' in r);
    assert.equal(wins.length, 1);
    assert.deepEqual(loses, [{ conflict: 2 }]);
    assert.deepEqual(await sql.writeRoomState({ projectId: id, roomKey: 'nope', baseVersion: 1, state: {}, kind: 'apply', actor: 'owner' }), { conflict: null });
  });

  test('undo finds the newest apply with the state before it, and marks it reverted', async () => {
    const { id } = await sql.createProject({ name: 'p', ownerKey: key, catalogVersion: 'c1', rooms: [room('living', 0), room('s1', 0)] });
    await sql.writeRoomState({ projectId: id, roomKey: 'living', baseVersion: 1, state: room('living', 1).state, kind: 'apply', actor: 'owner' });
    await sql.writeRoomState({ projectId: id, roomKey: 's1', baseVersion: 1, state: room('s1', 3).state, kind: 'apply', actor: 'ai' });
    const target = await sql.undoTarget(id);
    assert.equal(target.room_key, 's1');                                   // project-wide: the newest edit in any room
    assert.deepEqual(target.state_before, room('s1', 0).state);
    const undone = await sql.writeRoomState({ projectId: id, roomKey: 's1', baseVersion: 2, state: target.state_before, kind: 'undo', actor: 'owner', revertsEventId: target.id });
    assert.equal(undone.version, 3);
    assert.equal((await sql.undoTarget(id)).room_key, 'living');
  });

  test('old snapshots are trimmed to commands and labels', async () => {
    const { id } = await sql.createProject({ name: 'p', ownerKey: key, catalogVersion: 'c1', rooms: [room('living')] });
    for (let v = 1; v <= 5; v++) await sql.writeRoomState({ projectId: id, roomKey: 'living', baseVersion: v, state: room('living', v).state, kind: 'apply', actor: 'owner', label: `#${v}` });
    await sql.trimSnapshots(id, 'living', 3);
    const rows = await query('select version, state_after is not null as snap, label from layout_events where project_id = $1 order by version', [id]);
    assert.deepEqual(rows.map((r) => [r.version, r.snap]), [[1, false], [2, false], [3, false], [4, true], [5, true], [6, true]]);
    assert.ok(rows.every((r) => r.version === 1 || r.label));
  });

  test('expired AI sentences are erased, cost rows stay', async () => {
    await query(`insert into ai_requests (mode, outcome, latency_ms, sentence, sentence_expires_at, cost_usd)
      values ('hybrid', 'ok', 900, '沙發往窗邊', now() - interval '1 day', 0.0012), ('hybrid', 'ok', 800, '牆換暖白', now() + interval '29 days', 0.001)`);
    assert.equal(await sql.purgeExpiredSentences(), 1);
    const rows = await query('select sentence, cost_usd::text as cost from ai_requests order by latency_ms desc');
    assert.deepEqual(rows, [{ sentence: null, cost: '0.001200' }, { sentence: '牆換暖白', cost: '0.001000' }]);
  });

  test('RoomState validation rejects invalid JSONB and keeps position maps optional', async () => {
    const { id } = await sql.createProject({ name: 'p', ownerKey: key, catalogVersion: 'c1', rooms: [room('living')] });
    const save = (state) => sql.writeRoomState({ projectId: id, roomKey: 'living', baseVersion: 1, state,
      kind: 'apply', actor: 'owner' });

    await assert.rejects(query('update rooms set state = $2::jsonb where project_id = $1', [id, '[]']),
      { code: '23514', constraint: 'room_state_v1_shape' });

    for (const state of [
      {}, { v: '1' }, { v: 2 }, { v: 1, positions: null }, { v: 1, positions: [] },
      { v: 1, positions: { sofa: null } }, { v: 1, positions: { sofa: { x: '1', z: 0 } } },
      { v: 1, positions: { sofa: { x: 1 } } },
    ]) {
      await assert.rejects(save(state), { code: '23514', constraint: 'room_state_v1_shape' });
    }

    assert.equal((await save({ v: 1 })).version, 2);
    const events = await query('select version from layout_events where project_id = $1 order by version', [id]);
    assert.deepEqual(events.map(({ version }) => version), [1, 2]);
  });

  test('schema rejects bad data instead of storing it', async () => {
    await assert.rejects(query("insert into projects (id, name, owner_key_hash, catalog_version) values ('bad', 'x', '\\x00', 'c')"), /check constraint/);
    await assert.rejects(query("insert into ai_requests (mode, outcome, latency_ms, sentence) values ('live', 'ok', 1, 'no expiry')"), /check constraint/);
  });
});
