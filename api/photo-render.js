import { createHash } from 'node:crypto';
import {
  createPhotoRenderProvider,
  isPhotoRenderStyle,
  PhotoRenderImageError,
  PHOTO_RENDER_MAX_SOURCE_BYTES,
  preparePhotoRenderSource,
} from '../server/photo-render-image.js';
import { createPhotoRenderStore, PhotoRenderStoreError } from '../server/photo-render-store.js';

export const config = { maxDuration: 120 };

const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const projectIdPattern = /^p_[a-zA-Z0-9_-]{22}$/;
const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sha256Pattern = /^[a-f0-9]{64}$/;
const base64Pattern = /^[a-zA-Z0-9+/]+={0,2}$/;
const photoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const isId = (value) => typeof value === 'string' && idPattern.test(value);
const isProjectId = (value) => typeof value === 'string' && projectIdPattern.test(value);
const isUuid = (value) => typeof value === 'string' && uuidPattern.test(value);
const isSha256 = (value) => typeof value === 'string' && sha256Pattern.test(value);
const pending = (request) => request.state === 'dispatching' || request.state === 'uncertain';

function send(res, status, value) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(value));
}

function sendRequest(res, { request, remaining, actionToken }) {
  return send(res, pending(request) ? 202 : 200, { request, remaining, actionToken });
}

function sendImage(res, { imageBytes, contentType, sha256 }) {
  res.statusCode = 200;
  res.setHeader('content-type', contentType);
  res.setHeader('content-length', String(imageBytes.length));
  res.setHeader('content-digest', `sha-256=:${Buffer.from(sha256, 'hex').toString('base64')}:`);
  return res.end(imageBytes);
}

function originAllowed(req, vercel) {
  const { host, origin, 'sec-fetch-site': fetchSite } = req.headers;
  if (!host || (fetchSite && fetchSite !== 'same-origin')) return false;
  if (!origin) return req.method === 'GET';
  try {
    const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/i.test(host);
    const scheme = local && !vercel && !req.socket?.encrypted ? 'http' : 'https';
    return origin === new URL(`${scheme}://${host}`).origin;
  } catch {
    return false;
  }
}

function authorization({ authorization }) {
  const token = /^Bearer ([a-zA-Z0-9_-]{43})$/i.exec(authorization ?? '')?.[1];
  if (!token || Buffer.from(token, 'base64url').toString('base64url') !== token) return null;
  return token;
}

function parseLimit(raw) {
  return typeof raw === 'string' && /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : null;
}

function uploadedBytes(data) {
  if (typeof data !== 'string') throw new PhotoRenderImageError(400, 'photo_data');
  if (data.length > 4 * Math.ceil(PHOTO_RENDER_MAX_SOURCE_BYTES / 3)) throw new PhotoRenderImageError(413, 'photo_too_large');
  if (!base64Pattern.test(data) || data.length % 4 !== 0) throw new PhotoRenderImageError(400, 'photo_data');
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > PHOTO_RENDER_MAX_SOURCE_BYTES) throw new PhotoRenderImageError(413, 'photo_too_large');
  if (bytes.toString('base64') !== data) throw new PhotoRenderImageError(400, 'photo_data');
  return bytes;
}

function jsonBody(req) {
  try {
    return req.body;
  } catch {
    throw new PhotoRenderImageError(400, 'input');
  }
}

async function persistImage(store, identity, image) {
  const result = { ...identity, imageBytes: image.bytes, contentType: image.contentType, providerRequestId: image.providerRequestId };
  try {
    return await store.succeed(result);
  } catch {
    // A write or its acknowledgement can fail after the provider has made the image.
    const { request, remaining, actionToken } = await store.status(identity);
    if (!pending(request)) return { request, remaining, actionToken };
    return store.succeed(result);
  }
}

async function dispatch(store, provider, identity, source, styleId, reserved) {
  const requestIdentity = { ...identity, requestId: reserved.request.requestId };
  let image;
  try {
    image = await provider.edit({
      source, styleId, safetyIdentifier: identity.projectId, requestId: requestIdentity.requestId,
    });
    return await persistImage(store, requestIdentity, image);
  } catch (error) {
    try {
      const resolution = { ...requestIdentity, providerRequestId: image?.providerRequestId ?? error?.providerRequestId };
      return !image && error?.noImage === true
        ? await store.failNoImage(resolution)
        : await store.markUncertain(resolution);
    } catch {
      // The original ticket remains reserved. Polling can find it after storage recovers.
      return reserved;
    }
  }
}

export function createPhotoRenderHandler({
  env = process.env,
  store = createPhotoRenderStore(),
  makeProvider = createPhotoRenderProvider,
} = {}) {
  return async function handler(req, res) {
    res.setHeader('cache-control', 'private, no-store');
    res.setHeader('cross-origin-resource-policy', 'same-origin');
    res.setHeader('x-content-type-options', 'nosniff');
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('allow', 'GET, POST');
      return send(res, 405, { error: 'method' });
    }
    const params = new URL(req.url, 'http://localhost').searchParams;
    const action = params.get('action');
    const enabled = env.PHOTO_RENDER_ENABLED === '1';
    const paused = env.PHOTO_RENDER_PAUSED === '1';
    if (!originAllowed(req, Boolean(env.VERCEL))) return send(res, 403, { error: 'origin' });
    if (req.method === 'GET' && action === 'availability') return send(res, 200, { enabled, ...(paused ? { paused } : {}) });
    if (!enabled) return send(res, 404, { error: 'disabled' });
    const ownerKey = authorization(req.headers);
    if (!ownerKey) {
      res.setHeader('www-authenticate', 'Bearer');
      return send(res, 401, { error: 'authorization' });
    }

    try {
      if (req.method === 'GET') {
        if (action !== 'status' && action !== 'result') return send(res, 404, { error: 'action' });
        const projectId = params.get('projectId');
        const roomId = params.get('roomId');
        const requestId = params.get('requestId');
        if (!isProjectId(projectId) || !isId(roomId) || (requestId !== null && !isUuid(requestId))) {
          return send(res, 400, { error: 'input' });
        }
        const identity = { projectId, roomId, ownerKey, ...(requestId ? { requestId } : {}) };
        if (action === 'status') return send(res, 200, await store.status(identity));
        if (!requestId) return send(res, 400, { error: 'input' });
        return sendImage(res, await store.result(identity));
      }

      if (!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type'] ?? '')) {
        return send(res, 415, { error: 'json_required' });
      }
      const body = jsonBody(req);
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        return send(res, 400, { error: 'input' });
      }
      const { projectId, roomId, mediaId } = body;
      if (!isId(roomId) || !isId(mediaId)) return send(res, 400, { error: 'input' });
      const identity = { projectId, roomId, ownerKey };

      if (action === 'register') {
        const { importId, sourceSha256, uploadSha256 } = body;
        const validProject = importId === undefined ? isProjectId(projectId) : projectId === undefined && isUuid(importId);
        if (!validProject || !isSha256(sourceSha256) || (uploadSha256 !== undefined && !isSha256(uploadSha256))) {
          return send(res, 400, { error: 'input' });
        }
        const registrationDailyLimit = parseLimit(env.PHOTO_RENDER_REGISTRATION_DAILY_LIMIT);
        return send(res, 200, await store.register({
          ...identity, importId, mediaId, sourceSha256, uploadSha256, registrationDailyLimit, allowNew: !paused,
        }));
      }

      if (action !== 'generate') return send(res, 404, { error: 'action' });
      const { actionToken, styleId } = body;
      if (!isProjectId(projectId) || !isUuid(actionToken) || typeof styleId !== 'string' || !styleId || styleId.length > 64) {
        return send(res, 400, { error: 'input' });
      }
      const bytes = uploadedBytes(body.data);
      const uploadSha256 = createHash('sha256').update(bytes).digest('hex');
      const operation = { ...identity, mediaId, actionToken, styleId, uploadSha256 };
      // An exact retry still works when generation is paused or its provider is
      // unavailable. The store also rechecks inside the reservation transaction.
      const prior = await store.replay(operation);
      if (prior) return sendRequest(res, prior);
      const dailyLimit = parseLimit(env.PHOTO_RENDER_DAILY_LIMIT);
      if (paused || !dailyLimit) return send(res, 503, { error: 'unavailable' });
      if (!isPhotoRenderStyle(styleId)) return send(res, 400, { error: 'input' });
      if (!photoTypes.has(body.contentType)) return send(res, 415, { error: 'photo_type' });
      const provider = makeProvider({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_PHOTO_RENDER_MODEL });
      const source = await preparePhotoRenderSource(bytes, body.contentType);
      const reserved = await store.reserve({
        ...operation, dailyLimit,
        model: provider.model, promptVersion: provider.promptVersion,
      });
      if (!reserved.dispatch) return sendRequest(res, reserved);
      return sendRequest(res, await dispatch(store, provider, identity, source, styleId, reserved));
    } catch (error) {
      if (error instanceof PhotoRenderStoreError || error instanceof PhotoRenderImageError) {
        return send(res, error.status, { error: error.code });
      }
      // Keep headers, media, owner keys and provider responses out of function logs.
      console.error('photo-render service unavailable');
      return send(res, 503, { error: 'unavailable' });
    }
  };
}

export default createPhotoRenderHandler();
