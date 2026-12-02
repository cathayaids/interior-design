// #102 WP3-B: the result page's 「看我的照片換成這個風格」 (a 2D sample made from the room's own photo and its look).
// Generation and the per-room allowance are the Owner's service: one route, /api/photo-render?action=…
//   GET  availability                         (no credentials)    → {enabled}
//   POST register {importId|projectId, roomId, mediaId, sourceSha256}  → {projectId}
//   GET  status   ?projectId&roomId                                   → {remaining, actionToken, requests}
//   POST generate {projectId, roomId, actionToken, mediaId, styleId, contentType, data}
//                                    → 200/202 {remaining, actionToken, request:{requestId, state, mediaId, styleId, createdAt}}
//   GET  result   ?projectId&roomId&requestId                         → the image bytes
// Every call but availability carries `Authorization: Bearer <key>`: a random 32-byte key per local project generation,
// made once and kept with the service's projectId by `identity` (draftStore's IndexedDB meta, one transaction, so two
// tabs share it); without it nothing is registered. What the page shows as remaining comes from the last answer.
// A request in doubt (dispatching / uncertain) is only looked up again with status; it is never sent a second time.

export const PHOTO_RENDER_LIMIT = 3;
export const PHOTO_RENDER_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_RENDER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ENDPOINT = '/api/photo-render';
const STATES = ['dispatching', 'uncertain', 'succeeded', 'failed_no_image'];
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SERVER_PROJECT = /^p_[A-Za-z0-9_-]{22}$/;

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const base64 = bytes => { let text = ''; for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000)); return btoa(text); };
export const newProjectKey = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export async function sha256Hex(blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** A photo over 2 MiB is sent as a smaller copy (long edge 1280, JPEG, as the photo reader does); the original stays. */
export async function shrinkPhoto(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const ratio = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), {width:Math.max(1, Math.round(bitmap.width * ratio)), height:Math.max(1, Math.round(bitmap.height * ratio))});
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.76, 0.64, 0.5]) {
      const copy = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (copy && copy.size <= PHOTO_RENDER_MAX_BYTES) return copy;
    }
    return null;
  } finally { bitmap.close(); }
}

/** One request record from the service, or null when it is not well formed. */
export function cleanRequest(raw) {
  if (!raw || !UUID.test(raw.requestId) || !STATES.includes(raw.state)) return null;
  return {requestId:raw.requestId, state:raw.state, mediaId:typeof raw.mediaId === 'string' ? raw.mediaId : '',
    styleId:typeof raw.styleId === 'string' ? raw.styleId.slice(0, 40) : '', createdAt:Number.isFinite(raw.createdAt) ? raw.createdAt : Date.parse(raw.createdAt) || 0};
}

/** A status or generate answer: remaining 0–3 (null when not given), the action ticket, the requests. */
export function cleanRoomAnswer(raw) {
  const remaining = Number.isInteger(raw?.remaining) && raw.remaining >= 0 && raw.remaining <= PHOTO_RENDER_LIMIT ? raw.remaining : null;
  const actionToken = UUID.test(raw?.actionToken) ? raw.actionToken : null;
  const requests = [...(Array.isArray(raw?.requests) ? raw.requests : []), ...(raw?.request ? [raw.request] : [])].map(cleanRequest).filter(Boolean);
  const request = cleanRequest(raw?.request);
  return {remaining, actionToken, requests:[...new Map(requests.map(item => [item.requestId, item])).values()], ...(request ? {request} : {})};
}

/** Error answers in the words the page uses: none left, busy for now, changed (look again), or failed. */
export function errorKind(status, body) {
  if (status === 429 && body?.error === 'room_limit') return 'exhausted';
  // A 5xx may have been taken by the service before the answer broke: like a lost connection, look the room up.
  if (status >= 500) return 'interrupted';
  if (['daily_limit', 'unavailable', 'registration_limit'].includes(body?.error)) return 'busy';
  if (status === 409) return 'changed';
  if (status === 401 || status === 403) return 'auth';
  return 'failed';
}

/**
 * @param {{fetchImpl?:typeof fetch, identity:{get:(localId:string, gen?:string) => Promise<object|null>, update:(localId:string, gen:string, change:(item:object) => object) => Promise<object|null>}, shrink?:(blob:Blob) => Promise<Blob|null>}} options
 */
export function createPhotoRenderClient({fetchImpl = (...args) => globalThis.fetch(...args), identity, shrink = shrinkPhoto} = {}) {
  // The bytes that are sent for a photo, made once per original (the same copy is registered and generated).
  // Keyed by the photo's media id: every read of the stored photo is a new Blob, and the copy must stay the same bytes.
  const uploads = new Map();
  const uploadOf = async (blob, mediaId) => {
    const key = mediaId + '\u0000' + blob.size;
    if (!uploads.has(key)) uploads.set(key, (async () => {
      if (!PHOTO_RENDER_TYPES.includes(blob.type)) return {error:'type'};
      if (blob.size <= PHOTO_RENDER_MAX_BYTES) return {blob, copy:false};
      const copy = await shrink(blob).catch(() => null);
      return copy && copy.size <= PHOTO_RENDER_MAX_BYTES ? {blob:copy, copy:true} : {error:'toobig'};
    })());
    return uploads.get(key);
  };
  const who = async (localId, gen) => {
    const entry = await identity.get(localId, gen).catch(() => null);
    return entry && (!gen || entry.gen === gen) ? entry : null;
  };
  // Only cap lookups and downloads. A submitted generation must be allowed
  // to run up to the service's longer deadline.
  const readSignal = () => AbortSignal.timeout?.(20_000);
  const call = async (secret, action, {method = 'GET', query = {}, body, signal} = {}) => {
    const url = ENDPOINT + '?' + new URLSearchParams({action, ...query});
    const response = await fetchImpl(url, {method, headers:{authorization:'Bearer ' + secret, ...(body ? {'content-type':'application/json'} : {})},
      ...(body ? {body:JSON.stringify(body)} : {}), signal});
    const json = await response.json().catch(() => null);
    if (!response.ok && response.status !== 202) return {error:errorKind(response.status, json), status:response.status};
    return {status:response.status, json};
  };
  const inflight = new Map();
  const once = (key, run) => {
    if (inflight.has(key)) return inflight.get(key);
    const job = run().finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job;
  };
  const safe = run => run().catch(() => ({error:'network'}));
  return {
    async availability() {
      try {
        const response = await fetchImpl(ENDPOINT + '?action=availability', {signal:readSignal()});
        const json = await response.json().catch(() => null);
        return response.ok && typeof json?.enabled === 'boolean' ? {enabled:json.enabled, paused:json.paused === true} : {error:'busy'};
      } catch { return {error:'network'}; }
    },
    /** Make sure this room's current photo is known to the service (again when the photo changed). */
    register:({localId, gen, roomId, mediaId, blob}) => safe(async () => {
      if (!ID.test(roomId) || !ID.test(mediaId)) return {error:'failed'};
      const me = await who(localId, gen);
      if (!me) return {error:'identity'};
      const upload = await uploadOf(blob, mediaId);
      if (upload.error) return upload;
      const uploadSha256 = await sha256Hex(upload.blob);
      const known = me.registered?.[roomId];
      if (me.projectId && known?.mediaId === mediaId && known?.uploadSha256 === uploadSha256) return {projectId:me.projectId, gen:me.gen};
      const sourceSha256 = upload.copy ? await sha256Hex(blob) : uploadSha256;
      const answer = await call(me.secret, 'register', {method:'POST',
        body:{...(me.projectId ? {projectId:me.projectId} : {importId:me.importId}), roomId, mediaId, sourceSha256, ...(upload.copy ? {uploadSha256} : {})}});
      if (answer.error) return answer;
      if (!SERVER_PROJECT.test(answer.json?.projectId)) return {error:'failed'};
      const saved = await identity.update(localId, me.gen, item => ({projectId:answer.json.projectId,
        registered:{...item.registered, [roomId]:{mediaId, uploadSha256}}})).catch(() => null);
      if (!saved) return {error:'identity'};
      return {projectId:answer.json.projectId, gen:me.gen};
    }),
    status:({localId, gen, roomId}) => safe(async () => {
      const me = await who(localId, gen);
      if (!me?.projectId) return {error:me ? 'failed' : 'identity'};
      const answer = await call(me.secret, 'status', {query:{projectId:me.projectId, roomId}, signal:readSignal()});
      if (answer.error) return answer;
      return answer.json ? cleanRoomAnswer(answer.json) : {error:'interrupted'};
    }),
    /** One press is one ticket: a second press for the same room while it runs gets the same answer. */
    generate:({localId, gen, roomId, actionToken, mediaId, styleId, blob}) => once(JSON.stringify([localId, gen, roomId]), () => safe(async () => {
      const me = await who(localId, gen);
      if (!me?.projectId) return {error:me ? 'failed' : 'identity'};
      if (!actionToken) return {error:'changed'};
      const upload = await uploadOf(blob, mediaId);
      if (upload.error) return upload;
      const data = base64(new Uint8Array(await upload.blob.arrayBuffer()));
      const answer = await call(me.secret, 'generate', {method:'POST', body:{projectId:me.projectId, roomId, actionToken, mediaId, styleId, contentType:upload.blob.type, data}});
      if (answer.error) return answer;
      const room = cleanRoomAnswer(answer.json);
      // Accepted but unreadable: the request may exist, so it is looked up, never sent again.
      return room.request ? room : {error:'interrupted'};
    })),
    busy:({localId, gen, roomId}) => inflight.has(JSON.stringify([localId, gen, roomId])),
    /** The image of a finished request, as a blob (the service keeps it private). */
    result:({localId, gen, roomId, requestId}) => safe(async () => {
      const me = await who(localId, gen);
      if (!me?.projectId) return {error:me ? 'failed' : 'identity'};
      const response = await fetchImpl(ENDPOINT + '?' + new URLSearchParams({action:'result', projectId:me.projectId, roomId, requestId}),
        {headers:{authorization:'Bearer ' + me.secret}, signal:readSignal()});
      if (!response.ok) return {error:response.status === 410 ? 'expired' : errorKind(response.status, null)};
      return {blob:await response.blob()};
    }),
  };
}
