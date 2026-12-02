import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { newProjectId, OWNER_KEY, sha256 } from './rooms-sql.js';
import { taipeiDate } from './taipei-day.js';

export const PHOTO_RENDER_MAX_RESULT_BYTES = 2 * 1024 * 1024;
const ROOM_LIMIT = 3;
const UNCERTAIN_AFTER_MS = 3 * 60 * 1000;

export class PhotoRenderStoreError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function required(row) {
  if (!row) throw new PhotoRenderStoreError('not_found', 404);
  return row;
}

function ownerHash(ownerKey) {
  if (!OWNER_KEY.test(ownerKey ?? '')) throw new PhotoRenderStoreError('not_found', 404);
  return sha256(ownerKey);
}

function verifyOwner(project, keyHash) {
  if (!project || !timingSafeEqual(project.owner_key_hash, keyHash)) {
    throw new PhotoRenderStoreError('not_found', 404);
  }
  if (project.closed_at) throw new PhotoRenderStoreError('project_closed', 410);
  return project.id;
}

async function authorize(connection, { projectId, ownerKey }) {
  const keyHash = ownerHash(ownerKey);
  const { rows } = await connection.query(
    'select id, owner_key_hash, closed_at from photo_render_projects where id = $1', [projectId]);
  return verifyOwner(rows[0], keyHash);
}

async function inTransaction(pool, operation) {
  const connection = await pool.connect();
  let discard = false;
  try {
    await connection.query('begin isolation level read committed');
    const response = await operation(connection);
    // If this rejects, the caller cannot establish that it won a dispatch.
    await connection.query('commit');
    return response;
  } catch (error) {
    try {
      await connection.query('rollback');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    connection.release(discard);
  }
}

async function authorizeRoom(connection, scope, { lock = false } = {}) {
  await authorize(connection, scope);
  const { rows } = await connection.query(
    'select room_id from photo_render_rooms where project_id = $1 and room_id = $2' + (lock ? ' for update' : ''),
    [scope.projectId, scope.roomId]);
  required(rows[0]);
}

function requestSummary(row) {
  const expiredDispatch = row.state === 'dispatching' && Date.now() - row.created_at.getTime() >= UNCERTAIN_AFTER_MS;
  return {
    requestId: row.id,
    state: expiredDispatch ? 'uncertain' : row.state,
    mediaId: row.media_id,
    styleId: row.style_id,
    createdAt: row.created_at.toISOString(),
  };
}

async function roomSnapshot(connection, { projectId, roomId }) {
  // Read the ticket and the requests from one snapshot. A concurrent settlement
  // cannot pair the old ticket with the new result.
  const { rows } = await connection.query(`
    select room.action_token, request.*
    from photo_render_rooms room
    left join lateral (
      select id, state, media_id, style_id, created_at from photo_render_requests
      where project_id = room.project_id and room_id = room.room_id
        and state in ('dispatching', 'uncertain', 'succeeded')
      union all
      (select id, state, media_id, style_id, created_at from photo_render_requests
       where project_id = room.project_id and room_id = room.room_id and state = 'failed_no_image'
       order by created_at desc, id desc limit 1)
    ) request on true
    where room.project_id = $1 and room.room_id = $2
    order by request.created_at desc, request.id desc`, [projectId, roomId]);
  const room = required(rows[0]);
  const requests = rows.filter(row => row.id).map(requestSummary);
  const remaining = ROOM_LIMIT - requests.filter(request => request.state !== 'failed_no_image').length;
  const active = requests.some(request => request.state === 'dispatching' || request.state === 'uncertain');
  return { remaining, actionToken: remaining > 0 && !active ? room.action_token : null, requests };
}

async function requestInRoom(connection, { projectId, roomId, requestId }) {
  const { rows } = await connection.query(`
    select id, state, media_id, style_id, created_at, image_sha256, content_type
    from photo_render_requests where project_id = $1 and room_id = $2 and id = $3`,
  [projectId, roomId, requestId]);
  return required(rows[0]);
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function priorRequest(connection, { projectId, roomId, actionToken, mediaId, uploadSha256, styleId }) {
  const { rows: [prior] } = await connection.query(`
    select id, state, media_id, style_id, created_at, input_sha256 from photo_render_requests
    where project_id = $1 and room_id = $2 and action_token = $3`, [projectId, roomId, actionToken]);
  if (prior && prior.input_sha256 !== sha256Hex(JSON.stringify([mediaId, uploadSha256, styleId]))) {
    throw new PhotoRenderStoreError('request_conflict', 409);
  }
  return prior;
}

async function chargeDaily(connection, kind, limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 2147483647) {
    throw new PhotoRenderStoreError('quota_unavailable', 503);
  }
  const { rowCount } = await connection.query(`
    insert into photo_render_daily_quota as quota (taipei_day, kind, used) values ($1, $2, 1)
    on conflict (taipei_day, kind) do update set used = quota.used + 1
      where quota.used < $3`, [taipeiDate(), kind, limit]);
  if (!rowCount) {
    throw new PhotoRenderStoreError(kind === 'registration' ? 'registration_limit' : 'daily_limit', 429);
  }
}

async function roomReply(connection, scope, request) {
  const { remaining, actionToken, requests } = await roomSnapshot(connection, scope);
  const matchingRequest = requests.find(({ requestId }) => requestId === request.id);
  return { remaining, actionToken, request: matchingRequest ?? requestSummary(request) };
}

export function createPhotoRenderStore({ pool } = {}) {
  const database = () => pool ?? db();
  const transaction = operation => inTransaction(database(), operation);

  async function register(scope) {
    const { importId, ownerKey, roomId, mediaId, sourceSha256, uploadSha256 = sourceSha256, registrationDailyLimit, allowNew = true } = scope;
    return transaction(async connection => {
      let projectId;
      if (importId) {
        const keyHash = ownerHash(ownerKey);
        await connection.query(`
          insert into photo_render_projects (id, import_id, owner_key_hash) values ($1, $2, $3)
          on conflict (import_id) do nothing`, [newProjectId(), importId, keyHash]);
        // An INSERT may wait for another transaction. A subsequent READ COMMITTED
        // statement can see the winner even if the INSERT could not return it.
        const { rows } = await connection.query(
          'select id, owner_key_hash, closed_at from photo_render_projects where import_id = $1', [importId]);
        projectId = verifyOwner(rows[0], keyHash);
      } else {
        projectId = await authorize(connection, scope);
      }
      await connection.query(`
        insert into photo_render_rooms (project_id, room_id, action_token) values ($1, $2, $3)
        on conflict (project_id, room_id) do nothing`, [projectId, roomId, randomUUID()]);
      const sourceKey = [projectId, roomId, mediaId];
      await connection.query(`
        insert into photo_render_sources (project_id, room_id, media_id, source_sha256) values ($1, $2, $3, $4)
        on conflict (project_id, room_id, media_id) do nothing`, [...sourceKey, sourceSha256]);
      const { rows: [source] } = await connection.query(`
        select source_sha256 from photo_render_sources where project_id = $1 and room_id = $2 and media_id = $3`, sourceKey);
      if (required(source).source_sha256 !== sourceSha256) throw new PhotoRenderStoreError('source_conflict', 409);
      const { rowCount } = await connection.query(`
        insert into photo_render_source_payloads (project_id, room_id, media_id, upload_sha256) values ($1, $2, $3, $4)
        on conflict (project_id, room_id, media_id, upload_sha256) do nothing`, [...sourceKey, uploadSha256]);
      if (rowCount) {
        if (!allowNew) throw new PhotoRenderStoreError('unavailable', 503);
        // New identities, sources and payloads are bounded. A rejection rolls the
        // preceding inserts back, while an unchanged retry remains available.
        await chargeDaily(connection, 'registration', registrationDailyLimit);
      }
      return { projectId };
    });
  }

  async function status(scope) {
    const connection = database();
    await authorize(connection, scope);
    const snapshot = await roomSnapshot(connection, scope);
    if (scope.requestId) {
      snapshot.request = snapshot.requests.find(request => request.requestId === scope.requestId)
        ?? requestSummary(await requestInRoom(connection, scope));
    }
    return snapshot;
  }

  async function reserve(scope) {
    const { projectId, roomId, mediaId, uploadSha256, styleId, actionToken, model, promptVersion, dailyLimit } = scope;
    // Exclude the server's deployment settings so an old ticket survives an upgrade.
    const inputHash = sha256Hex(JSON.stringify([mediaId, uploadSha256, styleId]));
    return transaction(async connection => {
      await authorizeRoom(connection, scope, { lock: true });
      const prior = await priorRequest(connection, scope);
      if (prior) {
        return { ...await roomReply(connection, scope, prior), dispatch: false };
      }

      const before = await roomSnapshot(connection, scope);
      if (before.remaining === 0 && before.requests.every(request =>
        request.state === 'succeeded' || request.state === 'failed_no_image')) {
        throw new PhotoRenderStoreError('room_limit', 429);
      }
      if (!before.actionToken || before.actionToken !== actionToken) throw new PhotoRenderStoreError('stale_action', 409);
      const { rows: [source] } = await connection.query(`
        select exists (
          select 1 from photo_render_source_payloads
          where project_id = $1 and room_id = $2 and media_id = $3 and upload_sha256 = $4
        ) as matches from photo_render_sources
        where project_id = $1 and room_id = $2 and media_id = $3`, [projectId, roomId, mediaId, uploadSha256]);
      if (!required(source).matches) throw new PhotoRenderStoreError('source_mismatch', 409);

      await chargeDaily(connection, 'dispatch', dailyLimit);
      const { rows: [request] } = await connection.query(`
        insert into photo_render_requests
          (id, project_id, room_id, media_id, action_token, input_sha256, style_id, model, prompt_version, state)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'dispatching')
        returning id, state, media_id, style_id, created_at`,
      [randomUUID(), projectId, roomId, mediaId, actionToken, inputHash, styleId, model, promptVersion]);
      return { dispatch: true, request: requestSummary(request), remaining: before.remaining - 1, actionToken: null };
    });
  }

  async function replay(scope) {
    const connection = database();
    await authorizeRoom(connection, scope);
    const prior = await priorRequest(connection, scope);
    if (prior) return roomReply(connection, scope, prior);
    return null;
  }

  async function settle(scope, state, image = {}) {
    const providerRequestId = typeof scope.providerRequestId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(scope.providerRequestId)
      ? scope.providerRequestId : null;
    return transaction(async connection => {
      await authorizeRoom(connection, scope, { lock: true });
      const prior = await requestInRoom(connection, scope);
      if (prior.state === state && state === 'succeeded' &&
        (prior.image_sha256 !== image.hash || prior.content_type !== image.contentType)) {
        throw new PhotoRenderStoreError('request_conflict', 409);
      }
      if (prior.state === state || prior.state === 'succeeded' || prior.state === 'failed_no_image') {
        return roomReply(connection, scope, prior);
      }
      const { rows: [request] } = await connection.query(`
        update photo_render_requests set state = $4, image_bytes = $5, image_sha256 = $6, content_type = $7,
          provider_request_id = coalesce(provider_request_id, $8)
        where project_id = $1 and room_id = $2 and id = $3
        returning id, state, media_id, style_id, created_at`,
      [scope.projectId, scope.roomId, scope.requestId, state, image.bytes, image.hash, image.contentType, providerRequestId]);
      if (state !== 'uncertain') {
        await connection.query(`update photo_render_rooms set action_token = $3 where project_id = $1 and room_id = $2`,
          [scope.projectId, scope.roomId, randomUUID()]);
      }
      return roomReply(connection, scope, request);
    });
  }

  async function succeed(scope) {
    const { imageBytes, contentType } = scope;
    if (!Buffer.isBuffer(imageBytes) || !imageBytes.length || imageBytes.length > PHOTO_RENDER_MAX_RESULT_BYTES ||
      !['image/jpeg', 'image/webp'].includes(contentType)) {
      throw new PhotoRenderStoreError('invalid_result', 502);
    }
    return settle(scope, 'succeeded', { bytes: imageBytes, hash: sha256Hex(imageBytes), contentType });
  }

  async function result(scope) {
    const connection = database();
    await authorize(connection, scope);
    const { rows } = await connection.query(`
      select state, image_bytes, image_sha256, content_type, image_purged_at from photo_render_requests
      where project_id = $1 and room_id = $2 and id = $3`, [scope.projectId, scope.roomId, scope.requestId]);
    const request = required(rows[0]);
    if (request.state === 'failed_no_image') throw new PhotoRenderStoreError('not_found', 404);
    if (request.state !== 'succeeded') throw new PhotoRenderStoreError('result_pending', 409);
    if (request.image_purged_at) throw new PhotoRenderStoreError('result_expired', 410);
    return { imageBytes: request.image_bytes, contentType: request.content_type, sha256: request.image_sha256 };
  }

  return {
    register, status, replay, reserve, succeed, result,
    failNoImage: scope => settle(scope, 'failed_no_image'),
    markUncertain: scope => settle(scope, 'uncertain'),
  };
}
