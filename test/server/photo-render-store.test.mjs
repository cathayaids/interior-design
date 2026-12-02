import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import pg from 'pg';
import { DEFAULT_TEST_URL, resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { createPhotoRenderStore, PHOTO_RENDER_MAX_RESULT_BYTES } from '../../server/photo-render-store.js';

const target = new URL(process.env.TEST_DATABASE_URL || DEFAULT_TEST_URL);
target.pathname = target.pathname.replace(/_test$/, '_photo_render_test');
let url;
try {
  url = await resetTestDatabase(target.href);
} catch (error) {
  // Follow the existing test runner's opt-in to a local database, but surface
  // setup and migration errors when PostgreSQL is actually available.
  if (error.code !== 'ECONNREFUSED' || process.env.TEST_DATABASE_URL) throw error;
}

describe('photo render ledger with two PostgreSQL pools', { skip: !url }, () => {
  const pool = url && new pg.Pool({ connectionString: url });
  const otherPool = url && new pg.Pool({ connectionString: url });
  const first = createPhotoRenderStore({ pool });
  const second = createPhotoRenderStore({ pool: otherPool });
  const ownerKey = randomBytes(32).toString('base64url');
  const sourceSha256 = '1'.repeat(64);
  // Provider image decoding is checked above the ledger. These fixture bytes
  // let the test compare the exact private result retrieved through either pool.
  const file = { imageBytes: Buffer.from('rendered fixture'), contentType: 'image/jpeg' };

  beforeEach(() => pool.query(`truncate photo_render_requests, photo_render_source_payloads, photo_render_sources,
    photo_render_rooms, photo_render_projects, photo_render_daily_quota`));
  after(() => Promise.all([pool?.end(), otherPool?.end()]));

  function makeRegistration(overrides = {}) {
    return { importId: randomUUID(), roomId: 'living', mediaId: 'photo-1', ownerKey,
      sourceSha256, registrationDailyLimit: 100, ...overrides };
  }

  async function register(overrides) {
    const registration = makeRegistration(overrides);
    const { projectId } = await first.register(registration);
    return { projectId, roomId: registration.roomId, ownerKey: registration.ownerKey };
  }

  async function generationFor(scope, overrides = {}) {
    const { actionToken } = await first.status(scope);
    return { ...scope, actionToken, uploadSha256: sourceSha256, mediaId: 'photo-1', styleId: 'oak',
      model: 'image-test', promptVersion: 'v1', dailyLimit: 100, ...overrides };
  }

  async function used(kind) {
    const { rows } = await pool.query('select used from photo_render_daily_quota where kind = $1', [kind]);
    return rows[0]?.used ?? 0;
  }

  test('registers a shared anonymous identity once and accepts exact duplicates after registration limit', async () => {
    const registration = makeRegistration({ registrationDailyLimit: 1 });
    const attempts = await Promise.all(Array.from({ length: 20 }, (_, index) =>
      (index % 2 ? first : second).register(registration)));
    const { projectId } = attempts[0];
    assert.match(projectId, /^p_[A-Za-z0-9_-]{22}$/);
    assert.ok(attempts.every(attempt => attempt.projectId === projectId));
    assert.equal(await used('registration'), 1);
    assert.deepEqual(await second.register(registration), { projectId });
    await assert.rejects(first.register({ ...registration, ownerKey: randomBytes(32).toString('base64url') }), { code: 'not_found' });
    await assert.rejects(first.register({ ...registration, sourceSha256: '2'.repeat(64) }), { code: 'source_conflict' });
    await assert.rejects(second.register(makeRegistration({ registrationDailyLimit: 1 })), { code: 'registration_limit' });
    await assert.rejects(second.register({ ...registration, roomId: 'bedroom' }), { code: 'registration_limit' });
    const { rows } = await pool.query('select (select count(*)::int from photo_render_projects) projects, (select count(*)::int from photo_render_rooms) rooms');
    assert.deepEqual(rows, [{ projects: 1, rooms: 1 }]);
  });

  test('a shared ticket reserves exactly one dispatch across 20 attempts and recovers identical private bytes', async () => {
    const scope = await register();
    const payload = await generationFor(scope);
    assert.equal(payload.actionToken, (await second.status(scope)).actionToken);
    const attempts = await Promise.all(Array.from({ length: 20 }, (_, index) =>
      (index % 2 ? first : second).reserve(payload)));
    const [winner] = attempts.filter(attempt => attempt.dispatch);
    assert.equal(attempts.filter(attempt => attempt.dispatch).length, 1);
    assert.ok(attempts.every(attempt => attempt.request.requestId === winner.request.requestId));
    assert.ok(attempts.every(attempt => attempt.remaining === 2 && attempt.actionToken === null));
    assert.equal(await used('dispatch'), 1);
    await assert.rejects(second.reserve({ ...payload, styleId: 'gray' }), { code: 'request_conflict' });
    const request = { ...scope, requestId: winner.request.requestId };
    const settled = await first.succeed({ ...request, ...file });
    const replay = await second.reserve({ ...payload, model: 'upgraded', promptVersion: 'v2' });
    assert.equal(replay.dispatch, false);
    assert.deepEqual(replay.request, settled.request);
    assert.notEqual(settled.actionToken, payload.actionToken);
    assert.deepEqual(await second.result(request), { ...file, sha256: createHash('sha256').update(file.imageBytes).digest('hex') });
    await assert.rejects(second.succeed({ ...request, ...file, imageBytes: Buffer.from('other bytes') }), { code: 'request_conflict' });
    await assert.rejects(second.result({ ...request, roomId: 'elsewhere' }), { code: 'not_found' });
    await assert.rejects(second.result({ ...request, ownerKey: randomBytes(32).toString('base64url') }), { code: 'not_found' });
    const otherProject = await register();
    await assert.rejects(second.status({ ...otherProject, requestId: request.requestId }), { code: 'not_found' });
    await assert.rejects(second.result({ ...otherProject, requestId: request.requestId }), { code: 'not_found' });
  });

  test('rejects a fourth render while another room keeps its own quota across a daily reset', async () => {
    const room = await register();
    let last;
    for (let index = 0; index < 3; index++) {
      const payload = await generationFor(room);
      const { request } = await first.reserve(payload);
      last = payload;
      await first.succeed({ ...room, requestId: request.requestId, ...file });
    }
    await pool.query("update photo_render_daily_quota set taipei_day = taipei_day - 1 where kind = 'dispatch'");
    assert.equal((await second.status(room)).remaining, 0);
    assert.equal((await second.status(room)).actionToken, null);
    assert.equal((await second.reserve(last)).request.state, 'succeeded');
    await assert.rejects(second.reserve({ ...last, actionToken: randomUUID() }), { code: 'room_limit' });
    const otherRoom = { ...room, roomId: 'bedroom' };
    await second.register({ ...otherRoom, mediaId: 'photo-1', sourceSha256, registrationDailyLimit: 100 });
    assert.equal((await first.status(otherRoom)).remaining, 3);
    const otherPayload = await generationFor(otherRoom);
    await assert.rejects(second.reserve({ ...otherPayload, uploadSha256: '2'.repeat(64) }), { code: 'source_mismatch' });
    const fresh = await second.reserve(otherPayload);
    assert.equal(fresh.remaining, 2);
    assert.equal(fresh.dispatch, true);
  });

  test('purging one stored image keeps its counted use and closing a project prevents its resurrection', async () => {
    const registration = makeRegistration();
    const { projectId } = await first.register(registration);
    const scope = { projectId, roomId: registration.roomId, ownerKey: registration.ownerKey };
    const { request } = await first.reserve(await generationFor(scope));
    await first.succeed({ ...scope, requestId: request.requestId, ...file, providerRequestId: 'req_photo_fixture' });
    const { rows: [result] } = await pool.query(`
      update photo_render_requests set image_bytes = null, image_purged_at = now()
      where id = $1 returning provider_request_id`, [request.requestId]);
    assert.equal(result.provider_request_id, 'req_photo_fixture');
    assert.equal((await second.status(scope)).remaining, 2);
    await assert.rejects(first.result({ ...scope, requestId: request.requestId }), { code: 'result_expired' });

    await pool.query('update photo_render_projects set closed_at = now() where id = $1', [projectId]);
    await assert.rejects(second.status(scope), { code: 'project_closed' });
    await assert.rejects(second.register(registration), { code: 'project_closed' });
    await assert.rejects(second.register({ ...registration, ownerKey: randomBytes(32).toString('base64url') }), { code: 'not_found' });
  });

  test('charges the shared daily budget only for fresh dispatch authority and releases an unmade image once', async () => {
    const [a, b] = await Promise.all([register(), register()]);
    const payloads = await Promise.all([generationFor(a, { dailyLimit: 1 }), generationFor(b, { dailyLimit: 1 })]);
    const [resultA, resultB] = await Promise.allSettled([first.reserve(payloads[0]), second.reserve(payloads[1])]);
    const winner = resultA.status === 'fulfilled' ? resultA : resultB;
    const loser = winner === resultA ? resultB : resultA;
    const payload = payloads[winner === resultA ? 0 : 1];
    assert.equal(winner.value.dispatch, true);
    assert.equal(loser.reason.code, 'daily_limit');
    assert.equal(await used('dispatch'), 1);
    const request = { ...payload, requestId: winner.value.request.requestId };
    const failed = await second.failNoImage(request);
    assert.equal(failed.remaining, 3);
    assert.equal(failed.request.state, 'failed_no_image');
    assert.notEqual(failed.actionToken, payload.actionToken);
    assert.deepEqual(await first.failNoImage(request), failed);
    assert.deepEqual(await second.reserve(payload), { ...failed, dispatch: false });
    await assert.rejects(first.reserve({ ...payload, actionToken: failed.actionToken }), { code: 'daily_limit' });
    assert.equal((await first.reserve({ ...payload, dailyLimit: 2, actionToken: failed.actionToken })).dispatch, true);
    assert.equal(await used('dispatch'), 2);
  });

  test('an acknowledged-by-PostgreSQL but unconfirmed commit never grants another dispatch', async () => {
    const scope = await register();
    const payload = await generationFor(scope);
    const wrappedPool = {
      async connect() {
        const connection = await pool.connect();
        return {
          async query(text, params) {
            const rows = await connection.query(text, params);
            if (text === 'commit') throw new Error('lost commit response');
            return rows;
          },
          release: discard => connection.release(discard),
        };
      },
    };
    await assert.rejects(createPhotoRenderStore({ pool: wrappedPool }).reserve(payload), /lost commit response/);
    const replay = await second.reserve(payload);
    assert.equal(replay.dispatch, false);
    assert.equal(replay.request.state, 'dispatching');
    await pool.query("update photo_render_requests set created_at = now() - interval '191 seconds' where id = $1", [replay.request.requestId]);
    const request = { ...scope, requestId: replay.request.requestId };
    const status = await second.status(request);
    assert.equal(status.request.state, 'uncertain');
    assert.equal(status.remaining, 2);
    assert.equal(status.actionToken, null);
    assert.equal((await first.reserve(payload)).dispatch, false);
    assert.equal((await pool.query('select state from photo_render_requests where id = $1', [request.requestId])).rows[0].state, 'dispatching');
    assert.equal(await used('dispatch'), 1);
    await assert.rejects(second.result(request), { code: 'result_pending' });
    await assert.rejects(second.succeed({ ...request, ...file,
      imageBytes: Buffer.alloc(PHOTO_RENDER_MAX_RESULT_BYTES + 1) }), { code: 'invalid_result' });
    assert.equal((await second.status(request)).request.state, 'uncertain');
    await first.markUncertain(request);
    const success = await second.succeed({ ...request, ...file });
    assert.equal(success.request.state, 'succeeded');
    assert.deepEqual(await first.markUncertain(request), success);
    assert.equal((await first.result(request)).imageBytes.compare(file.imageBytes), 0);
  });
});
