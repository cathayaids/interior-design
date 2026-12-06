// Draft storage for the wireframe (ARCHITECTURE.md §4, PR #57).
//
// Every accepted design change is one operation with an id that is never reused. The operation is first written,
// synchronously, to its own localStorage key (the pending record), then committed in ONE IndexedDB read-write
// transaction that covers the project, its revision and the list of handled operations:
//   - an operation id that was already handled returns the recorded result (replay is idempotent);
//   - the base revision still is the project's revision      -> the project advances;
//   - another writer committed other content in the meantime -> the project stays, this snapshot becomes a
//     conflict copy that opens on its own; the tab's later operations continue on the copy (parent chain).
// A reload, a closed page and a browser without Web Locks all use this same path: whatever reached a pending record
// is replayed by any tab. Consistency comes from the transaction, not from locks.
//
// The older stores (interior-design.projects.v1, interior-design.project.v2:<id>) are read-only import sources.
// The only cleanup of these sources is when the homeowner explicitly deletes a home.
//
// The module has no DOM or browser dependency: the transaction backend and the key-value store are passed in, so the
// same code runs in the unit tests with a backend that can pause and fail at chosen points.

import { normalizeStillAnnotation } from './still-annotation.js';

export const PENDING_PREFIX = 'interior-design.pending.v3:';
export const V1_KEY = 'interior-design.projects.v1';
export const V2_PREFIX = 'interior-design.project.v2:';
export const STORES = ['projects', 'ops', 'imports', 'meta', 'media'];
/** A project nobody signed in for stays on this device for this long after its last activity (SPEC G3). */
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** #120 ①: the meta record of a project's latest plan pick ({key, projectId, gen, token, tab, name, mime, at}). */
export const PLAN_READ_PREFIX = 'planRead|';
export const planReadKey = projectId => PLAN_READ_PREFIX + projectId;
/** A home the homeowner deleted (G3). Ids are never reused, so the record stays. */
export const REMOVED_PREFIX = 'removed|';
const SIGNED_IN = 'signedIn';
const photoRenderKey = (id, gen) => 'photo-render|' + id + '|' + gen;
const homeCoverKey = id => 'home-cover|' + id;
export const LEGACY_COVER_PREFIXES = ['interior-design.thumb.v2:', 'interior-design.thumb.v1:'];
export const OPENED_PREFIX = 'interior-design.opened.v1:';   // last-opened times written by an earlier S6 build (read-only)
/** Seven full days after the last activity the project is over: at that instant, not one millisecond later. */
const isExpired = (project, now) => !project.claimed && project.activeAt != null && now - project.activeAt >= KEEP_MS;
/**
 * The revision a project starts at when its id has none stored. After an expiry the id continues above the revision
 * it had, so two tabs that both still hold the expired version cannot both look like its first writer.
 */
async function firstRev(tx, id) {
  const gone = await tx.get('meta', 'expired|' + id);
  return (Number(gone?.rev) || 0) + 1;
}
async function removeExpired(tx, project, now) {
  await tx.delete('projects', project.id);
  if (project.gen) await tx.delete('meta', photoRenderKey(project.id, project.gen));
  await tx.delete('meta', homeCoverKey(project.id));
  await dropCoordination(tx, project.id);
  await tx.put('meta', { key: 'expired|' + project.id, at: now, rev: project.rev });
}

/* ---- #108 design jobs: one sender per project generation, stage and input ----
 * A request to the design service (B2 reading a sentence, B4 drawing the first draft) is a job, kept in the meta store
 * beside the project it belongs to. Its key is the project id, the project generation, the stage, the format and a
 * digest of the exact request: identifiers only, never the request text. Every decision is made in one read-write
 * transaction, so of two tabs that ask at the same moment exactly one becomes the sender; the other follows.
 *  - claimJob    reserve the right to send (or follow the job already there, or read its finished result)
 *  - dispatchJob the sender's short second transaction, reserved → dispatched; only then does it send
 *  - settleJob   the answer of one attempt: stored on its job, and merged into the project only while the project still
 *                points at that job and the caller confirms its input still matches
 *  - readJobs    what a page shows
 * An attempt id tells answers apart: the answer of an attempt that was replaced is never written. A job sent by a tab
 * that is gone is not sent again on its own (its result is unknown); only a reservation that was never sent can be
 * taken over. Job records do not change the design revision or the project's last activity.
 * A press of 先看初稿 before the sentence is read is an intent: an id owned by one living tab, consumed once in the same
 * transaction that claims the draft. */
export const JOB_FORMAT = 1;
const COORDINATION = ['job', 'current', 'intent'];
const LIVE_WITHOUT_LOCKS_MS = 100000;   // without Web Locks a sender counts as alive for the service's own time limit
const JOB_KEEP_MS = 24 * 60 * 60 * 1000;
const INTENT_KEEP_MS = 60 * 60 * 1000;
export const jobKeyOf = ({projectId, gen, stage, digest}) => ['job', projectId, gen, stage, JOB_FORMAT, digest].join('|');
const pointerKeyOf = (projectId, gen, stage) => ['current', projectId, gen, stage].join('|');
const intentKeyOf = (projectId, gen, intentId) => ['intent', projectId, gen, intentId].join('|');
function coordinationOf(key) {
  const [kind, projectId, gen] = String(key).split('|');
  return COORDINATION.includes(kind) && projectId && gen ? {kind, projectId, gen} : null;
}
/** Remove the jobs, pointers and intents of a project (of every generation, or of every generation but `keepGen`). */
async function dropCoordination(tx, projectId, keepGen = null) {
  if (typeof tx.keys !== 'function') return;
  for (const key of await tx.keys('meta')) {
    const found = coordinationOf(key);
    if (found && found.projectId === projectId && found.gen !== keepGen) await tx.delete('meta', key);
  }
}
async function liveProject(tx, projectId, gen, at) {
  const project = await tx.get('projects', projectId);
  return project && gen != null && project.gen === gen && !isExpired(project, at) ? project : null;
}
const senderAlive = (job, owner, alive, at) => job.owner === owner
  || (alive ? alive.includes(job.owner) : at - (job.dispatchedAt ?? job.at ?? 0) < LIVE_WITHOUT_LOCKS_MS);
const planReading = async (tx, projectId, gen) => (await tx.get('meta', planReadKey(projectId)))?.gen === gen;
/** Merge a finished job into the project when the project still points at it and `merge` returns the new draft. */
async function mergeInto(tx, project, job, merge) {
  const pointer = await tx.get('meta', pointerKeyOf(job.projectId, job.gen, job.stage));
  if (pointer?.job !== job.key || typeof merge !== 'function') return {merged:false, rev:project.rev};
  if (job.stage === 'confirmed' && await planReading(tx, job.projectId, job.gen)) return {merged:false, rev:project.rev};
  const draft = merge(project, job);
  if (!draft) return {merged:false, rev:project.rev};
  const rev = project.rev + 1;
  await tx.put('projects', {...project, draft, rev});
  return {merged:true, rev};
}

/**
 * @param request {projectId, gen, stage, digest, owner, alive: living tab ids or null, rev: the revision `patch` was
 *   computed on, patch(draft) → draft: this press's own design change (written by the sender; with carry, also when
 *   the press meets the same request already sent or finished but the home does not have its inputs yet), merge(project, job)
 *   → draft|null: reading a finished job back into the project, explicit: a press (moves the project's pointer),
 *   intent: the waiting press this claim consumes, retryOf: the attempt id the person chose to retry,
 *   checkRevision: bind this confirmation to the given revision through dispatch}
 * @returns {{status:'own'|'follow'|'done'|'failed'|'unknown'|'stale'|'gone'|'not-owner'|'plan-reading', key?, job?, rev?, merged?}}
 */
export async function claimJob(tx, request, at, attemptId) {
  const {projectId, gen, stage, digest, owner, alive = null, rev = null, patch = null, carry = false, merge = null, explicit = true, intent = null, retryOf = null, checkRevision = false} = request;
  const project = await liveProject(tx, projectId, gen, at);
  if (!project) return {status:'gone'};
  if (stage === 'confirmed' && await planReading(tx, projectId, gen)) return {status:'plan-reading'};
  if (checkRevision && rev !== project.rev) return {status:'stale', rev:project.rev};
  const intentKey = intent ? intentKeyOf(projectId, gen, intent) : null;
  if (intentKey && (await tx.get('meta', intentKey))?.owner !== owner) return {status:'not-owner'};
  const key = jobKeyOf({projectId, gen, stage, digest});
  const job = await tx.get('meta', key);
  const living = job && senderAlive(job, owner, alive, at);
  let status;
  if (!job) status = 'own';
  else if (job.state === 'done') status = 'done';
  // Never sent: may be replaced when its tab is gone, or when its own attempt is retried (its dispatch never committed).
  else if (job.state === 'reserved') status = living && retryOf !== job.attemptId ? 'follow' : 'own';
  else if (job.state === 'dispatched') status = living ? 'follow' : retryOf === job.attemptId ? 'own' : 'unknown';
  else status = retryOf === job.attemptId ? 'own' : job.state;                      // 'failed' | 'unknown'
  // A press made on an older revision than the home has now neither writes nor moves what the home follows.
  if ((status === 'own' && patch && rev !== project.rev) || (explicit && rev !== null && rev !== project.rev && ['follow', 'done'].includes(status))) {
    return {status:'stale', rev:project.rev};
  }
  let current = job, written = project, merged = false, carried = false;
  if (status === 'own') {
    if (patch) { written = {...project, draft:patch(project.draft), rev:project.rev + 1}; await tx.put('projects', written); }
    current = {key, kind:'job', projectId, gen, stage, digest, attemptId, state:'reserved', owner, at,
      attempts:(job?.attempts ?? 0) + 1, ...(checkRevision ? {dispatchRev:written.rev} : {})};
    await tx.put('meta', current);
  } else if (carry && patch && explicit && rev === project.rev && ['follow', 'done'].includes(status)) {
    // The same request is already sent or finished, but this press asks for more than the home has (a taste typed
    // again): its own change goes in with it, on the revision it was made on, so the draft and its inputs stay together.
    written = {...project, draft:patch(project.draft), rev:project.rev + 1};
    await tx.put('projects', written);
    carried = true;
  }
  if (explicit && ['own', 'follow', 'done'].includes(status)) {
    await tx.put('meta', {key:pointerKeyOf(projectId, gen, stage), kind:'current', projectId, gen, stage, job:key, at});
  }
  let rev2 = written.rev;
  if (status === 'done' && explicit) ({merged, rev:rev2} = await mergeInto(tx, written, job, merge));
  if (intentKey && ['own', 'follow', 'done'].includes(status)) await tx.delete('meta', intentKey);
  return {status, key, job:current, rev:rev2, ...(merged ? {merged} : {}), ...(carried ? {carried} : {})};
}
/** The sender's second transaction: only an attempt still reserved for it may be sent. */
export async function dispatchJob(tx, {key, attemptId, owner}, at) {
  const job = await tx.get('meta', key);
  if (!job || job.attemptId !== attemptId || job.owner !== owner || job.state !== 'reserved') return false;
  const project = await liveProject(tx, job.projectId, job.gen, at);
  if (!project) { await tx.delete('meta', key); return false; }
  if (job.stage === 'confirmed' && await planReading(tx, job.projectId, job.gen)) {
    await tx.delete('meta', key);
    return 'plan-reading';
  }
  if (job.dispatchRev !== undefined && job.dispatchRev !== project.rev) {
    await tx.delete('meta', key);
    const pointer = pointerKeyOf(job.projectId, job.gen, job.stage);
    if ((await tx.get('meta', pointer))?.job === key) await tx.delete('meta', pointer);
    return 'stale';
  }
  await tx.put('meta', {...job, state:'dispatched', dispatchedAt:at});
  return true;
}
/**
 * The answer of one attempt. outcome: {ok:true, result} | {ok:false, known:boolean, kind, message}. A known failure
 * (the service answered) can be retried by anyone; an unknown one (no trustworthy answer) is only sent again on request.
 */
export async function settleJob(tx, {key, attemptId, outcome, merge = null}, at) {
  const job = await tx.get('meta', key);
  if (!job || job.attemptId !== attemptId) return {status:'superseded'};
  const project = await liveProject(tx, job.projectId, job.gen, at);
  if (!project) { await tx.delete('meta', key); return {status:'gone'}; }   // an expired or reused id is never rebuilt
  if (!outcome.ok) {
    const state = outcome.known ? 'failed' : 'unknown';
    await tx.put('meta', {...job, state, failure:{kind:String(outcome.kind ?? ''), message:String(outcome.message ?? '').slice(0, 160)}, settledAt:at});
    return {status:state};
  }
  const done = {...job, state:'done', result:outcome.result, settledAt:at};
  delete done.failure;
  await tx.put('meta', done);
  return {status:'done', ...await mergeInto(tx, project, done, merge)};
}
/** Merge a finished job again (the caller's input check was made on a revision that moved on meanwhile). */
export async function mergeJob(tx, {key, merge}, at) {
  const job = await tx.get('meta', key);
  if (job?.state !== 'done') return {merged:false};
  const project = await liveProject(tx, job.projectId, job.gen, at);
  return project ? mergeInto(tx, project, job, merge) : {merged:false};
}
export async function readJobs(tx, {projectId, gen, stage, keys = []}, at) {
  const project = await liveProject(tx, projectId, gen, at);
  if (!project) return null;
  const pointer = await tx.get('meta', pointerKeyOf(projectId, gen, stage));
  const jobs = {};
  for (const key of new Set([...keys, pointer?.job].filter(Boolean))) {
    const job = await tx.get('meta', key);
    if (job && job.projectId === projectId && job.gen === gen) jobs[key] = job;
  }
  return {rev:project.rev, pointer:pointer?.job ?? null, jobs};
}
export async function createIntent(tx, {projectId, gen, owner}, at, intentId) {
  if (!await liveProject(tx, projectId, gen, at)) return null;
  await tx.put('meta', {key:intentKeyOf(projectId, gen, intentId), kind:'intent', projectId, gen, intentId, owner, at});
  return intentId;
}
/**
 * Whose waiting press this is. `from` is the tab that wrote it, as handed over by this tab's own reload; a press can only
 * move from a tab that is no longer alive, and a copy of the session values alone never proves that.
 * @returns {'mine'|'adopted'|'copy'|'orphan'|'gone'}
 */
export async function adoptIntent(tx, {projectId, gen, intentId, owner, from = null, alive = null}, at) {
  const key = intentKeyOf(projectId, gen, intentId);
  const held = await tx.get('meta', key);
  if (!held || !await liveProject(tx, projectId, gen, at)) return 'gone';
  if (held.owner === owner) return 'mine';
  // Without Web Locks a press goes back to the reload of the page that made it (the handoff); its age says nothing then.
  if (!alive && from && held.owner === from) { await tx.put('meta', {...held, owner, at}); return 'adopted'; }
  const ownerAlive = alive ? alive.includes(held.owner) : at - held.at < LIVE_WITHOUT_LOCKS_MS;
  if (ownerAlive) return 'copy';
  if (from && held.owner === from) { await tx.put('meta', {...held, owner, at}); return 'adopted'; }
  await tx.delete('meta', key);
  return 'orphan';
}
export async function cancelIntent(tx, {projectId, gen, intentId, owner}) {
  const key = intentKeyOf(projectId, gen, intentId);
  if ((await tx.get('meta', key))?.owner === owner) await tx.delete('meta', key);
}
/**
 * Coordination records whose project is gone, expired or made anew under the same id, intents left for an hour, and
 * jobs nobody points at a day after they ended (a finished result the project or its pointer still uses stays).
 */
export async function sweepCoordination(tx, at) {
  if (typeof tx.keys !== 'function') return 0;
  let removed = 0;
  for (const key of await tx.keys('meta')) {
    const found = coordinationOf(key);
    if (!found) continue;
    const project = await tx.get('projects', found.projectId);
    const record = await tx.get('meta', key);
    let drop = !project || project.gen !== found.gen || isExpired(project, at);
    if (!drop && found.kind === 'intent') drop = at - (record?.at ?? 0) >= INTENT_KEEP_MS;
    if (!drop && found.kind === 'current') drop = !record?.job || !await tx.get('meta', record.job);
    if (!drop && found.kind === 'job') {
      const pointer = await tx.get('meta', pointerKeyOf(found.projectId, found.gen, record.stage));
      const used = pointer?.job === key || project.draft?.firstDraft?.job === key || project.draft?.briefJob === key;
      drop = !used && at - (record.settledAt ?? record.dispatchedAt ?? record.at ?? 0) >= JOB_KEEP_MS;
    }
    if (drop) { await tx.delete('meta', key); removed++; }
  }
  return removed;
}
export const CONFLICT_SUFFIX = '（另一個分頁的版本）';
export const SOURCE_SUFFIX = { v1: '（舊版草稿）', v2: '（舊版草稿）', file: '（匯入的草稿）' };

/** JSON with sorted keys, so two snapshots of the same design compare equal whatever order their keys were written in. */
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map((item) => canonical(item === undefined ? null : item)).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).filter((key) => value[key] !== undefined).sort()
      .map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value ?? null);
}
export function textHash(text) {
  let a = 5381, b = 52711;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; }
  return a.toString(36) + b.toString(36) + text.length.toString(36);
}
/** The undo history is not part of what makes two designs the same or different. */
const design = (record) => { const { history, future, ...rest } = record.draft ?? {}; return canonical([record.name ?? '', rest]); };
const sameDesign = (a, b) => design(a) === design(b);
const withoutHistory = (draft) => ({ ...draft, history: [], future: [] });

/** The file cap includes base64 expansion and project JSON. Incomplete downloads keep a usable draft. */
export const MAX_DRAFT_BACKUP_BYTES = 48 * 1024 * 1024;
const MAX_BACKUP_MEDIA_BYTES = 32 * 1024 * 1024;
const MAX_BACKUP_MEDIA_ITEMS = 128;
const BACKUP_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
const validMediaId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(id);

function mediaRefs(draft) {
  const refs = new Map();
  const add = (item, kind) => {
    const id = item?.mediaId;
    if (typeof id !== 'string' || !id || refs.has(id)) return;
    const name = typeof item.name === 'string' && item.name.trim().slice(0, 120);
    refs.set(id, {id, name:name || (kind === 'plan' ? '整戶原圖' : '空間照片'), kind});
  };
  add(draft?.wholePlan, 'plan');
  for (const space of Array.isArray(draft?.spaces) ? draft.spaces : []) {
    for (const photo of Array.isArray(space?.photos) ? space.photos : []) add(photo, 'photo');
    for (const photo of Array.isArray(space?.capturePhotos) ? space.capturePhotos : []) add(photo, 'photo');
  }
  return refs;
}

function mediaIds(draft) {
  const ids = new Set(mediaRefs(draft).keys());
  // Older drafts put results inline. Keep their bytes locally without treating results as original photos for backup.
  for (const space of Array.isArray(draft?.spaces) ? draft.spaces : []) {
    for (const render of Array.isArray(space?.photoRenders) ? space.photoRenders : []) {
      if (typeof render?.mediaId === 'string' && render.mediaId) ids.add(render.mediaId);
    }
  }
  return ids;
}
const allowedMime = (mime, kind) => BACKUP_MEDIA_TYPES.has(mime) && (kind !== 'photo' || mime.startsWith('image/'));
const hasMediaBytes = record => Boolean(record?.blob?.size || record?.bytes?.byteLength);

function unpackMedia(record) {
  if (!(record?.bytes instanceof ArrayBuffer)) return record;
  const {bytes, ...media} = record;
  return {...media, blob:new Blob([bytes], {type:media.mime})};
}

async function projectForMedia(tx, {projectId, gen, rev}) {
  const project = await tx.get('projects', projectId);
  // For a tab that has not learnt the generation, require its exact committed (nonzero) revision. Recreated
  // projects start above the revision of the previous generation. Never fall back from a known mismatching gen.
  return project && (gen != null ? project.gen === gen : rev > 0 && project.rev === rev) ? project : null;
}

async function backupRecords(draft, read) {
  const refs = mediaRefs(draft), records = new Map();
  let total = 0;
  for (const ref of refs.values()) {
    if (!validMediaId(ref.id) || records.size >= MAX_BACKUP_MEDIA_ITEMS) continue;
    const record = await read(ref.id);
    const size = record?.bytes?.byteLength ?? record?.blob?.size;
    const mime = record?.mime || record?.blob?.type;
    if (!size || !allowedMime(mime, ref.kind) || total + size > MAX_BACKUP_MEDIA_BYTES) continue;
    records.set(ref.id, {record, mime});
    total += size;
  }
  return {draft, refs, records};
}

async function encodeBackupMedia(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function decodeBackupMedia(draft, entries, at) {
  if (entries === undefined) return [];
  if (!Array.isArray(entries) || entries.length > MAX_BACKUP_MEDIA_ITEMS) return null;
  const refs = mediaRefs(draft), seen = new Set(), records = [];
  let total = 0;
  for (const entry of entries) {
    const {id, mime, data} = entry ?? {};
    const ref = refs.get(id);
    if (!ref || !validMediaId(id) || seen.has(id) || !allowedMime(mime, ref.kind) || typeof data !== 'string'
      || data.length < 4 || data.length % 4 !== 0 || data.length > Math.ceil(MAX_BACKUP_MEDIA_BYTES / 3) * 4) return null;
    const size = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
    total += size;
    if (total > MAX_BACKUP_MEDIA_BYTES || !/^[a-zA-Z0-9+/]+={0,2}$/.test(data)) return null;
    const text = atob(data);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    records.push({id, blob:new Blob([bytes], {type:mime}), mime, size, at});
    seen.add(id);
  }
  return records;
}

export function remapMediaRefs(draft, aliases) {
  if (!draft || !aliases.size) return draft;
  const remap = id => aliases.get(id) ?? id;
  const wholePlan = draft.wholePlan?.mediaId && aliases.has(draft.wholePlan.mediaId)
    ? {...draft.wholePlan, mediaId:remap(draft.wholePlan.mediaId)} : draft.wholePlan;
  const remapPhotos = photos => Array.isArray(photos) && photos.some(photo => aliases.has(photo?.mediaId))
    ? photos.map(photo => aliases.has(photo?.mediaId) ? {...photo, mediaId:remap(photo.mediaId)} : photo) : photos;
  const spaces = Array.isArray(draft.spaces) ? draft.spaces.map(space => {
    const photos = remapPhotos(space?.photos);
    const capturePhotos = remapPhotos(space?.capturePhotos);
    if (photos === space?.photos && capturePhotos === space?.capturePhotos) return space;
    return {
      ...space,
      ...(photos ? {photos} : {}),
      ...(capturePhotos ? {capturePhotos} : {}),
      ...(aliases.has(space.activePhotoId) ? {activePhotoId:remap(space.activePhotoId)} : {}),
      ...(space.photoApplied ? {photoApplied:Object.fromEntries(Object.entries(space.photoApplied).map(([field, id]) => [field, remap(id)]))} : {}),
    };
  }) : draft.spaces;
  const changedSpaces = Array.isArray(spaces) && spaces.some((space, index) => space !== draft.spaces[index]);
  if (wholePlan === draft.wholePlan && !changedSpaces) return draft;
  return {
    ...draft,
    ...(draft.wholePlan ? {wholePlan} : {}),
    ...(Array.isArray(draft.spaces) ? {spaces} : {}),
  };
}

/**
 * A file may reuse an ID mentioned by other projects. Even a missing attachment reserves its ID until this project
 * is isolated. Usable shared originals stay in place; only a new placement or a missing original can be reassigned.
 */
function draftMediaWriter(tx, draft, projectId, key) {
  const refs = mediaRefs(draft), aliases = new Map(), assigned = new Set(refs.keys());
  let otherRefs;
  async function write(id, record) {
    const existing = projectId !== null;
    const stored = await tx.get('media', id);
    if (existing && hasMediaBytes(stored)) return 'present';
    if (existing && !record) return 'missing';
    if (!otherRefs) {
      otherRefs = new Set();
      for (const project of await tx.all('projects')) {
        if (project.id !== projectId) for (const ref of mediaIds(project.draft)) otherRefs.add(ref);
        for (const attachment of retainedPhotoRenders(project)) otherRefs.add(attachment.mediaId);
      }
    }
    let target = id;
    if ((!existing && stored) || otherRefs.has(id)) {
      const prefix = 'backup-' + textHash(key + '|' + id);
      for (let index = 1; ; index++) {
        target = prefix + '-' + index;
        if (!assigned.has(target) && !otherRefs.has(target) && !await tx.get('media', target)) break;
      }
      assigned.add(target);
      aliases.set(id, target);
    }
    if (!record) return 'missing';
    await tx.put('media', record.id === target ? record : {...record, id:target});
    return 'restored';
  }
  return {refs, aliases, write};
}

async function saveMediaAliases(tx, project, aliases) {
  if (!aliases.size) return;
  const previous = new Map(project.mediaAliases);
  // Keep past references usable by an old picker and queued snapshots. Import receipts refer to those same IDs,
  // so the original receipt continues to resolve to this project and its newest media.
  const mediaAliases = new Map([...previous].map(([from, current]) => [from, aliases.get(current) ?? current]));
  for (const [from, current] of aliases) mediaAliases.set(from, current);
  await tx.put('projects', {...project, rev:(Number(project.rev) || 0) + 1,
    draft:remapMediaRefs(project.draft, aliases), mediaAliases:[...mediaAliases]});
}

/** Writes only attachments referenced by this imported draft, within the same transaction as its project. */
async function restoreBackupMedia(tx, target, records, {key, aliases = new Map(), existing = false} = {}) {
  const current = new Map(target.mediaAliases);
  const writer = draftMediaWriter(tx, target.draft, existing ? target.id : null, key);
  const incoming = new Map(records.map(record => {
    const initiallyStored = aliases.get(record.id) ?? record.id;
    return [current.get(initiallyStored) ?? initiallyStored, record];
  }));
  const missingMedia = [];
  for (const ref of writer.refs.values()) {
    const result = await writer.write(ref.id, incoming.get(ref.id));
    if (result === 'missing') missingMedia.push({...ref, id:writer.aliases.get(ref.id) ?? ref.id});
  }
  if (existing) await saveMediaAliases(tx, target, writer.aliases);
  return {draft:remapMediaRefs(target.draft, writer.aliases), aliases:writer.aliases, missingMedia};
}

function retainedPhotoRenders(project, draft = project.draft) {
  if (!Array.isArray(project.photoRenders) || !project.photoRenders.length || !Array.isArray(draft?.spaces)) return [];
  const rooms = new Set(draft.spaces.map(room => room?.id));
  return project.photoRenders.filter(render => rooms.has(render.roomId));
}

/** Only the capture page advances a room's sweep. Keep that state beside a new design of the same room. */
function carryRoomCaptures(draft, storedDraft) {
  const roomCaptures = [];
  if (!Array.isArray(draft?.spaces) || !Array.isArray(storedDraft?.spaces)) return {draft, roomCaptures};
  const captured = new Map(storedDraft.spaces.filter(room => room?.id && room.capture).map(room => [room.id, room]));
  const spaces = draft.spaces.map(room => {
    const latest = captured.get(room?.id);
    if (!latest) return room;
    const capture = latest.capture, capturePhotos = latest.capturePhotos ?? [];
    if (canonical([room.capture, room.capturePhotos ?? []]) === canonical([capture, capturePhotos])) return room;
    roomCaptures.push({roomId:room.id, capture, capturePhotos});
    return {...room, capture, capturePhotos};
  });
  return {draft:roomCaptures.length ? {...draft, spaces} : draft, roomCaptures};
}

// Ephemeral WebKit IndexedDB rejects Blob and File values. Retry the same
// transaction with original bytes, while keeping Blob records where supported.
async function withPhotoFallback(media, write) {
  try { return await write(media); } catch (error) {
    if (!media.length || !['DataCloneError', 'UnknownError'].includes(error?.name)) throw error;
    const encoded = await Promise.all(media.map(async ({blob, ...record}) => ({
      ...record, mime:record.mime || blob.type, bytes:await blob.arrayBuffer(),
    })));
    return write(encoded);
  }
}

/** A child keeps the actual destination of its parent, including a conflict copy. */
function operationDestination(tx, op) {
  return op.parent ? tx.get('ops', op.parent) : {projectId:op.projectId, rev:op.baseRev ?? 0, gen:op.gen};
}
async function rejectRemovedOperation(tx, opId, projectId) {
  const result = {projectId, rev:0, gen:null, removed:true};
  await tx.put('ops', {opId, ...result});
  return result;
}

/**
 * Commit one operation. Runs inside one read-write transaction (tx.get / tx.put only).
 * @returns {{projectId:string, rev:number, gen?:string|null, conflict?:boolean, repeated?:boolean, mediaAliases?:[string,string][],
 *   roomCaptures?:{roomId:string, capture:object, capturePhotos:object[]}[]}|{deferred:true}}
 */
export async function commitOp(tx, op, { requireParent = false, media = [] } = {}) {
  const done = await tx.get('ops', op.opId);
  if (done?.removed) return { projectId: done.projectId, rev: 0, gen: null, removed: true, repeated: true };
  if (done) return { projectId: done.projectId, rev: done.rev, ...(done.conflict ? { conflict: true } : {}),
    gen:done.gen ?? null, ...(done.mediaAliases ? {mediaAliases:done.mediaAliases} : {}),
    ...(done.roomCaptures ? {roomCaptures:done.roomCaptures} : {}), repeated:true };
  const destination = await operationDestination(tx, op);
  if (!destination && requireParent) return { deferred: true };
  const target = destination?.projectId ?? op.projectId;
  const base = destination?.rev ?? op.baseRev ?? 0;
  const gen = destination?.gen ?? op.gen;
  const main = await tx.get('projects', target);
  // The homeowner deleted this home (G3): a change still on its way from any tab never brings it back.
  if (!main && await tx.get('meta', REMOVED_PREFIX + target)) return rejectRemovedOperation(tx, op.opId, target);
  for (const record of media) await tx.put('media', record);
  const sameGeneration = gen == null || main?.gen === gen;
  const aliasedDraft = main?.mediaAliases && sameGeneration ? remapMediaRefs(op.draft, new Map(main.mediaAliases)) : op.draft;
  const captureWrites = main?.captureWrites;
  const onlyCapturesChanged = gen != null && sameGeneration && Number.isInteger(captureWrites?.baseRev)
    && base >= captureWrites.baseRev && base < main.rev;
  const roomIds = new Set(Array.isArray(aliasedDraft?.spaces) ? aliasedDraft.spaces.map(room => room?.id) : []);
  const removesNewCapture = onlyCapturesChanged && Object.entries(captureWrites.rooms)
    .some(([roomId, rev]) => rev > base && !roomIds.has(roomId));
  // A capture can be carried forward without changing the design. An older removal that would discard
  // a newly captured room is a conflict, so the current project keeps the room and its photos.
  const canAdvance = main && sameGeneration && (main.rev === base || (onlyCapturesChanged && !removesNewCapture));
  const {draft, roomCaptures} = canAdvance ? carryRoomCaptures(aliasedDraft, main.draft) : {draft:aliasedDraft, roomCaptures:[]};
  const previousMedia = mediaIds(main?.draft);
  for (const id of mediaIds(draft)) {
    if (!previousMedia.has(id) && !await tx.get('media', id)) throw new Error('Missing draft media');
  }
  // A design change is activity. A project is claimed once this device signed in; it then never expires.
  const claimed = Boolean(main?.claimed || await tx.get('meta', SIGNED_IN));
  const fields = { name: op.name, number: op.number ?? 0, page: op.page ?? 'project', draft, at: op.at ?? 0,
    activeAt: Math.max(main?.activeAt ?? 0, op.at ?? 0), ...(claimed ? { claimed: true } : {}) };
  let result;
  if (!main) {
    const rev = await firstRev(tx, target);
    await tx.put('projects', { id: target, ...fields, rev, gen: op.opId });
    result = { projectId: target, rev };
  } else if (canAdvance) {
    // A change queued before its tab learnt that it continues on a copy still carries the plain name: the copy keeps its own.
    const name = main.origin?.of && main.name !== fields.name && main.name.startsWith(fields.name) ? main.name : fields.name;
    const renders = main.photoRenders && {photoRenders:retainedPhotoRenders(main, draft)};
    const rev = main.rev + 1;
    const next = {...main, ...fields, ...renders, name, rev};
    delete next.captureWrites;
    await tx.put('projects', next);
    result = {projectId:target, rev, ...(roomCaptures.length ? {roomCaptures} : {})};
  } else if (sameGeneration && sameDesign(main, {...op, draft:{...draft, editedAt:main.draft?.editedAt}})) {
    // Two tabs can arrive at the same design at different times, without creating another home.
    result = { projectId: target, rev: main.rev };
  } else {
    const copyId = target.split('~')[0] + '~c' + textHash(op.opId);
    await tx.put('projects', { id: copyId, ...fields, name: (op.name ?? '草稿').replace(CONFLICT_SUFFIX, '') + CONFLICT_SUFFIX, rev: 1,
      gen: op.opId, origin: { kind: 'conflict', of: target },
      ...(sameGeneration && main.mediaAliases ? {mediaAliases:main.mediaAliases} : {}) });
    result = { projectId: copyId, rev: 1, conflict: true };
  }
  if (aliasedDraft !== op.draft) result.mediaAliases = main.mediaAliases;
  result.gen = (await tx.get('projects', result.projectId))?.gen ?? null;
  await tx.put('ops', { opId: op.opId, ...result });
  return result;
}

/**
 * Import one snapshot of an older source ({id, name, draft, page, number, kind}). Runs inside one transaction.
 * The same content of the same project is imported once; other content of a project that exists becomes a copy.
 */
/**
 * Import one snapshot of a source ({id, name, draft, page, number, kind, activeAt?, explicit?}). One transaction.
 * A snapshot is identified by its project id and content. The import record remembers which project it became and
 * that project's generation (`gen`: a project made anew under a reused id is another work).
 *  - Background scans and storage events (not explicit): a snapshot seen before is never imported again. If it
 *    carries a later last-opened time, that time moves forward on the same, still valid work; nothing else renews.
 *    A dated snapshot whose seven days are already over is only remembered, never listed.
 *  - A file the user imports (explicit): brought back when its project no longer exists; saved next to the current
 *    project when the id now holds another work; sending the same file again adds nothing.
 */
export async function importSource(tx, source, now = 0, media = []) {
  if (!source.explicit && await tx.get('meta', REMOVED_PREFIX + source.id)) {
    return {projectId:null, repeated:true, removed:true};
  }
  const hash = textHash(design(source));
  const key = source.id + '|' + hash;
  const seen = await tx.get('imports', key);
  const signedIn = await tx.get('meta', SIGNED_IN);
  const known = Number.isFinite(source.activeAt) && source.activeAt > 0 && source.activeAt <= now;
  // Signed in itself, or imported by hand, or covered by the device's sign-in. The sign-in covers what was still
  // valid when it happened: a dated draft that had already expired by then is not claimed after the fact.
  const validAtSignIn = Boolean(signedIn) && !(known && !source.explicit && (signedIn.at ?? now) - source.activeAt >= KEEP_MS);
  const claimed = Boolean(source.draft?.signedIn === true || validAtSignIn);
  const activeAt = known && !source.explicit ? source.activeAt : now;
  const fields = { name: source.name ?? '草稿', number: source.number ?? 0, page: source.page ?? 'project', draft: source.draft ?? {}, at: source.at ?? 0,
    activeAt, ...(claimed ? { claimed: true } : {}) };
  const gen = 'import:' + key + '@' + now;
  const suffix = SOURCE_SUFFIX[source.kind] ?? SOURCE_SUFFIX.v1;
  const addMedia = (target, options = {}) => source.explicit && source.kind === 'file'
    ? restoreBackupMedia(tx, target, media, {key, ...options})
    : {draft:target.draft, aliases:new Map(), missingMedia:[]};
  const missingFields = list => list.length ? {missingMedia:list} : {};
  const imported = placed => ({
    key, projectId:placed.projectId, gen:placed.gen,
    ...(placed.aliases?.size ? {mediaAliases:[...placed.aliases]} : {}),
  });

  // Where this content goes when it has no project yet: its own id if that is free, else the first copy id that is
  // free. An id that holds the same content is that content (nothing is written); an id that holds any other work is
  // never written over. First imports and repeated imports share this.
  const place = async () => {
    const candidates = function* () { yield source.id; for (let n = 1; ; n++) yield sourceCopyId(source, hash) + (n > 1 ? '-' + n : ''); };
    for (const id of candidates()) {
      // A backup deliberately imported after deletion gets a fresh id; old tabs stay blocked at the deleted id.
      if (await tx.get('meta', REMOVED_PREFIX + id)) continue;
      const there = await tx.get('projects', id);
      if (there && !sameDesign(there, source)) continue;
      // The same content is already there. For a file the user imports, "there" must also still be valid: one whose
      // seven days are over (and that nothing has cleaned up yet) is expired here, by the same rule, and written anew.
      if (there && source.explicit && isExpired(there, now)) await removeExpired(tx, there, now);
      else if (there) {
        const {missingMedia} = await addMedia(there, {existing:true});
        return {projectId:id, gen:there.gen, missingMedia};
      }
      const {draft, aliases, missingMedia} = await addMedia(fields);
      const copy = id !== source.id;
      await tx.put('projects', {id, ...fields, draft, name:copy ? fields.name + suffix : fields.name, rev:await firstRev(tx, id), gen,
        origin:copy ? {kind:source.kind, of:source.id} : {kind:source.kind}});
      return {projectId:id, gen, made:true, aliases, missingMedia};
    }
  };

  if (seen) {
    let target = seen.projectId ? await tx.get('projects', seen.projectId) : null;
    let sameWork = Boolean(target && target.gen === seen.gen);
    if (!source.explicit) {
      // The same work was really opened again by an earlier build: its last activity moves forward, never back.
      if (sameWork && known && source.activeAt > (target.activeAt ?? 0) && !isExpired(target, source.activeAt)) {
        await tx.put('projects', { ...target, activeAt: source.activeAt });
      }
      return { projectId: sameWork ? seen.projectId : null, repeated: true, ...(sameWork ? {} : { gone: true }) };
    }
    // The user imports this file again. Still there and still valid: nothing to do. Its seven days are over but
    // nothing has cleaned up yet: it is expired now, by the same rule, and then brought back like any expired work.
    if (sameWork && isExpired(target, now)) { await removeExpired(tx, target, now); target = null; sameWork = false; }
    if (sameWork) {
      const {missingMedia} = await addMedia(target, {existing:true, aliases:new Map(seen.mediaAliases)});
      return {projectId:seen.projectId, repeated:true, ...missingFields(missingMedia)};
    }
    const placed = await place();
    await tx.put('imports', imported(placed));
    return {projectId:placed.projectId, ...(placed.made ? {restored:true} : {repeated:true}), ...missingFields(placed.missingMedia)};
  }
  // First time this content is seen. A dated draft nobody signed in for whose seven days are over stays out.
  if (!source.explicit && isExpired({ activeAt, claimed }, now)) {
    await tx.put('imports', { key, projectId: null, gen: null, expiredAt: now });
    return { projectId: null, expired: true };
  }
  const placed = await place();
  await tx.put('imports', imported(placed));
  return {projectId:placed.projectId, ...missingFields(placed.missingMedia)};
}
/**
 * The address of a snapshot that is not imported yet: '<project>~i<content id>'. It is not the id of any stored
 * project (stored copies are '<project>~s<content id>[-n]'), so it can never be taken for another work. Earlier
 * builds used the '~s' form for both; importKeyOf reads either.
 */
export const waitingSourceId = (source) => source.id.split('~')[0] + '~i' + textHash(design(source));
export const importKeyOf = (waitingId) => { const m = /^(.*)~[is]([0-9a-z]+)$/.exec(waitingId ?? ''); return m ? m[1] + '|' + m[2] : null; };
/** The user opened the project (activity). False when it is not stored: never saved, or expired, also if not yet removed. */
export async function touchProject(tx, id, at) {
  const main = await tx.get('projects', id);
  if (!main) return false;
  if (isExpired(main, at)) { await removeExpired(tx, main, at); return false; }
  if ((main.activeAt ?? 0) < at) await tx.put('projects', { ...main, activeAt: at });
  return true;
}
/**
 * Signing in claims every project on this device that is still valid, and every project made on it afterwards.
 * What already expired is removed here, by the same rule as expireProjects: a sign-in on day eight claims nothing old.
 */
export async function claimProjects(tx, at) {
  const claimed = [];
  for (const project of await tx.all('projects')) {
    if (project.claimed) continue;
    if (isExpired(project, at)) { await removeExpired(tx, project, at); continue; }
    await tx.put('projects', { ...project, claimed: true });
    claimed.push(project.id);
  }
  await tx.put('meta', { key: SIGNED_IN, at });
  return claimed;
}
/**
 * Remove the projects nobody signed in for whose last activity is seven days ago or more. The decision is made on
 * what the transaction reads, so a change or a sign-in another tab just committed is never lost to it. What was
 * imported from an older source stays marked as imported, so an expired draft does not come back from its source;
 * other content written to that source later is new content and is imported.
 */
export async function expireProjects(tx, now) {
  const signedIn = await tx.get('meta', SIGNED_IN);
  const gone = [];
  for (const project of await tx.all('projects')) {
    if (project.claimed) continue;
    if (project.activeAt == null) { await tx.put('projects', { ...project, activeAt: now, ...(signedIn ? { claimed: true } : {}) }); continue; }
    // Made after the sign-in (the sign-in itself already removed what had expired by then).
    if (signedIn && project.activeAt >= signedIn.at) { await tx.put('projects', { ...project, claimed: true }); continue; }
    if (!isExpired(project, now)) continue;
    await removeExpired(tx, project, now);
    gone.push(project.id);
  }
  return gone;
}
export const sourceCopyId = (source, hash = textHash(design(source))) => source.id.split('~')[0] + '~s' + hash;

/** A dated snapshot nobody signed in for whose seven days are over: not to be listed or opened, wherever it is read. */
export const sourceExpired = (source, now) => source.draft?.signedIn !== true && Number.isFinite(source.activeAt)
  && source.activeAt > 0 && source.activeAt <= now && now - source.activeAt >= KEEP_MS;

/** Snapshots held by the older stores, newest format first. Reads only. */
export function readSources(local) {
  const out = [];
  const number = (id) => Number(/^demo-(\d+)/.exec(id)?.[1]) || 0;
  const parse = (text) => { try { return JSON.parse(text ?? 'null'); } catch { return null; } };
  for (const key of keysOf(local)) {
    if (!key.startsWith(V2_PREFIX)) continue;
    const record = parse(local.getItem(key));
    if (record?.id && key === V2_PREFIX + record.id) out.push({ id: record.id, name: record.name, draft: record.draft ?? {}, page: record.page, number: record.number || number(record.id), kind: 'v2' });
  }
  out.push(...sourcesOfV1(local.getItem(V1_KEY)));
  return out.map((source) => withOpened(local, source));
}
/** The last time an earlier build recorded that the user opened this project, when it recorded one. */
export function withOpened(local, source) {
  let opened = NaN;
  try { opened = Number(JSON.parse(local.getItem(OPENED_PREFIX + source.id) ?? 'null')); } catch { /* no usable time */ }
  return Number.isFinite(opened) && opened > 0 ? { ...source, activeAt: opened } : source;
}
export function sourcesOfV1(text) {
  let list;
  try { list = JSON.parse(text ?? 'null'); } catch { list = null; }
  const number = (id) => Number(/^demo-(\d+)/.exec(id)?.[1]) || 0;
  return (Array.isArray(list?.projects) ? list.projects : []).filter((project) => project?.id)
    .map((project) => ({ id: project.id, name: project.name, draft: project.draft ?? {}, page: project.page, number: number(project.id), kind: 'v1' }));
}
export function sourceOfV2(text) {
  let record;
  try { record = JSON.parse(text ?? 'null'); } catch { record = null; }
  return record?.id ? [{ id: record.id, name: record.name, draft: record.draft ?? {}, page: record.page, number: record.number || 0, kind: 'v2' }] : [];
}
function keysOf(local) {
  const keys = [];
  try { for (let i = 0; i < local.length; i++) { const key = local.key(i); if (key != null) keys.push(key); } } catch { /* storage unavailable */ }
  return keys;
}

function legacyHomeCover(local, id) {
  try {
    const [v2, v1] = LEGACY_COVER_PREFIXES;
    let picture;
    try { picture = JSON.parse(local.getItem(v2 + id))?.picture; } catch { /* try the original format */ }
    return typeof picture === 'string' && picture ? picture : local.getItem(v1 + id);
  } catch { return null; }
}

/** Remove only this home's entries from the older import sources after its removal is durable. */
function forgetLegacyHome(local, id) {
  try { local.removeItem(V2_PREFIX + id); } catch { /* the removal record still blocks import */ }
  try { local.removeItem(OPENED_PREFIX + id); } catch { /* opening times are optional */ }
  try {
    const record = JSON.parse(local.getItem(V1_KEY));
    if (!Array.isArray(record?.projects)) return;
    const projects = record.projects.filter(project => project?.id !== id);
    if (projects.length !== record.projects.length) local.setItem(V1_KEY, JSON.stringify({...record, projects}));
  } catch { /* keep unreadable entries rather than guessing what belongs to this home */ }
}

/**
 * @param backend  {tx(mode, fn)}: runs fn(tx) in one transaction; tx has get(store, key), put(store, value), all(store)
 * @param local    a Storage (localStorage)
 * @param isTabAlive async (tabId) => boolean, when the browser can tell (Web Locks); else null
 */
export function createDraftStore({ backend, local, now = () => Date.now(), isTabAlive = null, orphanAfterMs = 10000,
  onCommitted = () => {}, onChange = () => {}, liveTabs = null, onJob = () => {},
  makeId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36) }) {
  /** This tab's operations that are not committed yet: opId -> {op, stored}. Insertion order is edit order. */
  const open = new Map();
  let chain = Promise.resolve();
  const pendingKey = (opId) => PENDING_PREFIX + opId;

  /** Write the pending record now (synchronously). Falls back to the snapshot without its undo history. */
  function writePending(op) {
    for (const draft of [op.draft, withoutHistory(op.draft)]) {
      try { local.setItem(pendingKey(op.opId), JSON.stringify({ ...op, draft })); return true; } catch { /* try the smaller form */ }
    }
    return false;
  }
  function clearPending(opId) { try { local.removeItem(pendingKey(opId)); } catch { /* it is deduplicated by its id */ } }

  function waitsForPhoto(op) {
    for (let parent = open.get(op.parent); parent; parent = open.get(parent.op.parent)) {
      if (parent.media.length) return true;
    }
    return false;
  }

  function scopedPendingMedia({projectId, gen, rev}) {
    const records = new Map();
    if (!projectId) return records;
    for (const entry of open.values()) {
      if (!entry.media.length) continue;
      let lead = entry;
      const visited = new Set([lead.op.opId]);
      while (open.has(lead.op.parent) && !visited.has(lead.op.parent)) {
        lead = open.get(lead.op.parent);
        visited.add(lead.op.opId);
      }
      const owner = lead.committedParent ?? {projectId:lead.op.projectId, gen:lead.op.gen, rev:lead.op.baseRev ?? 0};
      if (owner.projectId !== projectId || (gen != null ? owner.gen !== gen : owner.gen != null || owner.rev !== rev)) continue;
      const refs = mediaIds(entry.op.draft);
      for (const record of entry.media) if (refs.has(record.id)) records.set(record.id, record);
    }
    return records;
  }

  async function commitOwn(opId) {
    const entry = open.get(opId);
    if (!entry) return;
    const { op, media } = entry;
    // A change is committed after the change it was made on, never before.
    if (op.parent && open.has(op.parent)) {
      await commitOwn(op.parent);
      if (open.has(op.parent)) return;
    }
    if (!entry.stored && !media.length) entry.stored = writePending(op);
    let result;
    try {
      result = await withPhotoFallback(media, records => backend.tx('readwrite', tx => commitOp(tx, op, {media:records})));
    } catch {
      // The transaction is not available. Without a pending record the full snapshot may still fit without its history.
      if (!entry.stored && !media.length) entry.stored = writePending(op);
      entry.failed = true;
      onChange();
      return;
    }
    open.delete(opId);
    for (const pending of open.values()) if (pending.op.parent === opId) {
      // A child belongs to the committed destination, including when its parent made a conflict copy.
      pending.committedParent = {projectId:result.projectId, gen:result.gen, rev:result.rev};
    }
    clearPending(opId);
    onCommitted(op, result);
    onChange();
  }

  /** One job transaction; `alive` (the living tabs, when the browser can tell) is read before it opens. */
  async function jobTx(projectId, work, {notify = true, live = false} = {}) {
    let alive = null;
    if (live && liveTabs) { try { alive = await liveTabs(); } catch { alive = null; } }
    const out = await backend.tx('readwrite', tx => work(tx, alive, now()));
    if (notify) onJob(projectId);
    return out;
  }

  return {
    /** #108 design jobs (see claimJob above). A store that cannot be written answers {status:'unavailable'}. */
    async claimJob(request) {
      try { return await jobTx(request.projectId, (tx, alive, at) => claimJob(tx, {...request, alive}, at, makeId()), {live:true}); }
      catch { return {status:'unavailable'}; }
    },
    async dispatchJob(request, projectId) {
      // false: not this attempt's to send any more; 'unavailable': the store could not mark it sent (nothing was sent).
      try { return await jobTx(projectId, (tx, alive, at) => dispatchJob(tx, request, at)); } catch { return 'unavailable'; }
    },
    async settleJob(request, projectId) {
      try { return await jobTx(projectId, (tx, alive, at) => settleJob(tx, request, at)); } catch { return {status:'unavailable'}; }
    },
    async mergeJob(request, projectId) {
      try { return await jobTx(projectId, (tx, alive, at) => mergeJob(tx, request, at)); } catch { return {merged:false, unavailable:true}; }
    },
    async readJobs(request) {
      try { return await backend.tx('readonly', tx => readJobs(tx, request, now())); } catch { return undefined; }
    },
    async liveTabs() { try { return liveTabs ? await liveTabs() : null; } catch { return null; } },
    async createIntent(request) {
      try { return await jobTx(request.projectId, (tx, alive, at) => createIntent(tx, request, at, makeId()), {notify:false}); } catch { return undefined; }
    },
    async adoptIntent(request) {
      try { return await jobTx(request.projectId, (tx, alive, at) => adoptIntent(tx, {...request, alive}, at), {notify:false, live:true}); } catch { return 'unavailable'; }
    },
    async cancelIntent(request) {
      try { await jobTx(request.projectId, tx => cancelIntent(tx, request), {notify:false}); } catch { /* it lapses within the hour */ }
    },
    saveMedia(record) {
      return withPhotoFallback([record], ([photo]) => backend.tx('readwrite', tx => tx.put('media', photo)));
    },
    async readMedia(id) {
      return unpackMedia(await backend.tx('readonly', tx => tx.get('media', id)));
    },
    /** Read a source only through a verified project snapshot or a matching upload still queued by this tab. */
    async readProjectMedia(id, scope = {}) {
      if (typeof scope.projectId !== 'string' || !scope.projectId || !validMediaId(id)) return undefined;
      const queued = scopedPendingMedia(scope);
      try {
        const record = await backend.tx('readonly', async tx => {
          const project = await projectForMedia(tx, scope);
          if (!project) return queued.get(id);
          const currentId = new Map(project.mediaAliases).get(id) ?? id;
          const original = queued.get(currentId) ?? queued.get(id);
          if (original) return original;
          return mediaRefs(project.draft).has(currentId) ? tx.get('media', currentId) : undefined;
        });
        return unpackMedia(record);
      } catch {
        return unpackMedia(queued.get(id));
      }
    },
    /** The saved sweep follows the room when a project is copied or restored. */
    async readRoomCapture({projectId, gen, roomId}) {
      try {
        return await backend.tx('readonly', async tx => {
          const project = await tx.get('projects', projectId);
          if (!project || project.gen !== gen || isExpired(project, now())) return null;
          const capture = project.draft?.spaces?.find(room => room.id === roomId)?.capture;
          return capture ? {...capture, projectId, roomId} : null;
        });
      } catch { return null; }
    },
    /** Save a capture and its original together, comparing revisions on the current project generation. */
    async commitRoomCapture({projectId, gen, roomId}, {snapshot, previousRevision, attachment}) {
      if (!gen || !roomId || snapshot.projectId !== projectId || snapshot.roomId !== roomId || snapshot.revision !== previousRevision + 1) return 'conflict';
      const {projectId: capturedProject, roomId: capturedRoom, ...capture} = snapshot;
      const at = now();
      await chain;
      try {
        const result = await withPhotoFallback(attachment ? [attachment] : [], ([media]) => backend.tx('readwrite', async tx => {
          const project = await tx.get('projects', capturedProject);
          if (!project || project.gen !== gen || isExpired(project, at)) return 'conflict';
          const rooms = project.draft?.spaces ?? [];
          const room = rooms.find(item => item.id === capturedRoom);
          if (!room || (room.capture?.revision ?? 0) !== previousRevision) return 'conflict';
          let capturePhotos = room.capturePhotos;
          if (media) {
            if (!validMediaId(media.id) || !allowedMime(media.mime, 'photo') || !hasMediaBytes(media)
              || !capture.frames.some(frame => frame.shotId === media.shotId) || await tx.get('media', media.id)) return 'conflict';
            await tx.put('media', media);
            capturePhotos = [...(capturePhotos ?? []), {mediaId:media.id, name:media.name, captureShotId:media.shotId}];
          }
          const updated = {...room, capture, ...(capturePhotos ? {capturePhotos} : {})};
          const draft = {...project.draft, editedAt:at, spaces:rooms.map(item => item === room ? updated : item)};
          const rev = project.rev + 1;
          const captureWrites = {baseRev:project.captureWrites?.baseRev ?? project.rev,
            rooms:{...project.captureWrites?.rooms, [capturedRoom]:rev}};
          await tx.put('projects', {...project, draft, activeAt:Math.max(project.activeAt ?? 0, at), rev, captureWrites});
          return true;
        }));
        if (result === true) onChange();
        return result;
      } catch { return false; }
    },
    /** Read all eligible originals and the project's aliases from one consistent snapshot; keep this tab's edits. */
    async backupMedia(draft, scope = {}) {
      const scoped = typeof scope.projectId === 'string' && scope.projectId;
      const queued = scopedPendingMedia(scope);
      const queuedOnly = () => backupRecords(draft, id => queued.get(id));
      let snapshot;
      try {
        snapshot = scoped && await backend.tx('readonly', async tx => {
          const project = await projectForMedia(tx, scope);
          if (!project) return queuedOnly();
          const aliases = new Map(project.mediaAliases);
          const localDraft = remapMediaRefs(draft, aliases);
          const {draft:currentDraft} = carryRoomCaptures(localDraft, project.draft);
          const owned = mediaIds(project.draft);
          const pending = new Map([...queued].map(([id, record]) => [aliases.get(id) ?? id, record]));
          return backupRecords(currentDraft, id => pending.get(id) ?? (owned.has(id) ? tx.get('media', id) : undefined));
        });
      } catch { /* With no consistent durable snapshot, only use known pending files. */ }
      snapshot ||= await queuedOnly();

      const media = [], missingMedia = [];
      for (const ref of snapshot.refs.values()) {
        const matched = snapshot.records.get(ref.id);
        if (matched) try {
          media.push({id:ref.id, mime:matched.mime, data:await encodeBackupMedia(unpackMedia(matched.record).blob)});
          continue;
        } catch { /* The remaining originals can still be included. */ }
        missingMedia.push(ref);
      }
      return {draft:snapshot.draft, media, missingMedia};
    },
    /** Relink an unavailable original without changing the room, photo analysis or floor plan from its draft. */
    async repairMedia(projectId, id, file) {
      if (typeof projectId !== 'string' || !projectId || !validMediaId(id) || !(file instanceof Blob)
        || !file.size || file.size > MAX_BACKUP_MEDIA_BYTES) return 'invalid';
      const mime = file.type || (/\.pdf$/i.test(file.name ?? '') ? 'application/pdf' : '');
      const at = now();
      const blob = file.type === mime ? file : file.slice(0, file.size, mime);
      const record = {id, blob, mime, size:file.size, at};
      try {
        const result = await withPhotoFallback([record], ([media]) => backend.tx('readwrite', async tx => {
          const project = await tx.get('projects', projectId);
          if (!project || isExpired(project, at)) return 'invalid';
          const currentId = new Map(project.mediaAliases).get(id) ?? id;
          const writer = draftMediaWriter(tx, project.draft, project.id, 'repair:' + project.gen);
          const ref = writer.refs.get(currentId);
          if (!ref || !allowedMime(mime, ref.kind)) return 'invalid';
          const result = await writer.write(currentId, media);
          await saveMediaAliases(tx, project, writer.aliases);
          return result;
        }));
        if (result === 'restored') onChange();
        return result;
      } catch {
        return 'unavailable';
      }
    },
    discardMedia(id) { return backend.tx('readwrite', tx => tx.delete('media', id)); },
    /**
     * #120 ①: the plan file picked last for a project, stored with the token of its reading. A later pick, in any tab,
     * replaces it. The file stays until that reading is committed or given up, so a reload can read it again.
     */
    async beginPlanRead({projectId, gen, token, tab = null, file, retryToken = null}) {
      if (typeof projectId !== 'string' || !projectId || !gen || !validMediaId(token) || !(file instanceof Blob) || !file.size) return false;
      const at = now();
      const mime = file.type || (/\.pdf$/i.test(file.name ?? '') ? 'application/pdf' : '');
      if (!allowedMime(mime, 'plan')) return false;
      await chain;   // this tab's saved changes come first
      try {
        return await withPhotoFallback([{id:token, blob:file, mime, size:file.size, at}], ([media]) => backend.tx('readwrite', async tx => {
          const project = await tx.get('projects', projectId);
          if (!project || project.gen !== gen || isExpired(project, at)) return false;
          const key = planReadKey(projectId), before = await tx.get('meta', key);
          if (retryToken && (before?.token !== retryToken || before.gen !== gen)) return false;
          if (before?.token && before.token !== token && !mediaIds(project.draft).has(before.token)) await tx.delete('media', before.token);
          await tx.put('media', media);
          await tx.put('meta', {key, projectId, gen, token, tab, name:String(file.name ?? '').slice(0, 120), mime, at});
          return true;
        }));
      } catch { return false; }
    },
    /** The reading still waiting for this project ({token, name, tab, at}), or null. */
    async readPlanRead(projectId) {
      try {
        return await backend.tx('readonly', async tx => {
          const latest = await tx.get('meta', planReadKey(projectId));
          const project = latest && await tx.get('projects', projectId);
          return project && project.gen === latest.gen ? latest : null;
        });
      } catch { return null; }
    },
    /** The file of the reading still waiting, so it can be read again (a reload, another home opened meanwhile). */
    async readPlanReadFile(projectId, token) {
      try {
        const record = await backend.tx('readonly', async tx => {
          const latest = await tx.get('meta', planReadKey(projectId));
          return latest?.token === token ? tx.get('media', token) : undefined;
        });
        return unpackMedia(record);
      } catch { return undefined; }
    },
    /** Give up the reading `token` (unreadable file, or the earlier plan kept). Nothing when another pick replaced it. */
    async clearPlanRead(projectId, token) {
      try {
        return await backend.tx('readwrite', async tx => {
          const key = planReadKey(projectId), latest = await tx.get('meta', key);
          if (latest?.token !== token) return false;
          const project = await tx.get('projects', projectId);
          if (!mediaIds(project?.draft).has(token)) await tx.delete('media', token);
          await tx.delete('meta', key);
          return true;
        });
      } catch { return false; }
    },
    /**
     * Commit a reading in one transaction: only while `token` is still the latest pick of the project, applied to the
     * stored design (whatever looks were picked meanwhile, in any tab) by `apply(project) -> {draft}`, which runs
     * synchronously inside the transaction. The answer of an earlier pick never replaces a later one.
     * @returns {Promise<{status:'done', record:object}|{status:'stale'}|{status:'unavailable'}>}
     */
    async commitPlanRead({projectId, gen, token}, apply) {
      const run = chain.then(() => backend.tx('readwrite', async tx => {
        const at = now(), key = planReadKey(projectId);
        const latest = await tx.get('meta', key);
        const project = await tx.get('projects', projectId);
        if (latest?.token !== token || !project || project.gen !== gen || isExpired(project, at)) return {status:'stale'};
        const change = apply(project);
        if (!change?.draft) return {status:'stale'};
        const refs = mediaIds(change.draft), previous = mediaIds(project.draft);
        if (!refs.has(token)) await tx.delete('media', token);
        for (const id of refs) if (!previous.has(id) && !await tx.get('media', id)) throw new Error('Missing draft media');
        const record = {...project, draft:change.draft, at, activeAt:Math.max(project.activeAt ?? 0, at), rev:(Number(project.rev) || 0) + 1};
        delete record.captureWrites;
        await tx.put('projects', record);
        await tx.delete('meta', key);
        return {status:'done', record};
      }));
      // This tab's later changes are made on the committed reading, so they wait for it.
      chain = run.then(() => {}, () => {});
      try {
        const out = await run;
        if (out.status === 'done') onChange();
        return out;
      } catch { return {status:'unavailable'}; }
    },
    /** A source switch or local 3D result cannot replace the source another tab is reading. */
    async updateQuickDesign({projectId, gen, rev}, update) {
      const run = chain.then(() => backend.tx('readwrite', async tx => {
        const at = now(), project = await tx.get('projects', projectId);
        if (!project?.draft?.quickDesign || project.gen !== gen || isExpired(project, at)) return {status:'stale'};
        if (await planReading(tx, projectId, gen)) return {status:'plan-reading'};
        if (project.rev !== rev) return {status:'stale'};
        const draft = update(project);
        if (!draft) return {status:'stale'};
        const record = {...project, draft, rev:rev + 1, at, activeAt:Math.max(project.activeAt ?? 0, at)};
        delete record.captureWrites;
        await tx.put('projects', record);
        return {status:'done', record};
      }));
      chain = run.then(() => {}, () => {});
      try {
        const result = await run;
        if (result.status === 'done') onChange();
        return result;
      } catch { return {status:'unavailable'}; }
    },
    /**
     * #102: the photo-render identity (secret key, import id, the service's project id) of this project's generation,
     * made at most once in one transaction, so two tabs opening it together get the same one. Null when the project is
     * not committed yet. `make` returns the new {secret, importId} synchronously.
     */
    photoRenderIdentity(projectId, make, expectedGen) {
      return backend.tx('readwrite', async tx => {
        const project = await tx.get('projects', projectId);
        if (!project?.gen || isExpired(project, now()) || (expectedGen !== undefined && project.gen !== expectedGen)) return null;
        const key = photoRenderKey(projectId, project.gen);
        const known = await tx.get('meta', key);
        if (known?.secret) return { ...known, gen: project.gen };
        const made = { key, ...make(), registered: {} };
        await tx.put('meta', made);
        return { ...made, gen: project.gen };
      });
    },
    /** Change that identity (the service's project id, registered photos); nothing when the generation moved on. */
    updatePhotoRenderIdentity(projectId, gen, change) {
      return backend.tx('readwrite', async tx => {
        const project = await tx.get('projects', projectId);
        if (!gen || project?.gen !== gen || isExpired(project, now())) return null;
        const known = await tx.get('meta', photoRenderKey(projectId, gen));
        if (!known) return null;
        const next = { ...known, ...change(known), key: known.key };
        await tx.put('meta', next);
        return { ...next, gen };
      });
    },
    /**
     * #102: save the finished image beside the latest design. Its attachment and bytes commit together, without
     * advancing the design revision or sending another tab through the design conflict path.
     */
    async attachPhotoRender(projectId, gen, roomId, entry, media) {
      const {requestId, sourceMediaId, styleId, createdAt, mediaId} = entry ?? {};
      if (!gen || !roomId || !requestId || !sourceMediaId || !mediaId || media?.id !== mediaId) return null;
      return withPhotoFallback([media], ([record]) => backend.tx('readwrite', async tx => {
        const project = await tx.get('projects', projectId);
        if (!project || project.gen !== gen || isExpired(project, now())) return null;
        const room = project.draft?.spaces?.find(space => space.id === roomId);
        if (!room?.photos?.some(photo => photo.mediaId === sourceMediaId)) return null;

        const renders = project.photoRenders ?? [];
        const existing = renders.find(render => render.requestId === requestId);
        if (existing) {
          if (existing.roomId !== roomId || existing.sourceMediaId !== sourceMediaId) return null;
          const saved = await tx.get('media', existing.mediaId);
          if (!(saved?.blob?.size > 0 || saved?.bytes?.byteLength > 0)) {
            await tx.put('media', { ...record, id: existing.mediaId });
          }
          return existing;
        }

        if (await tx.get('media', mediaId)) return null;
        const attachment = { roomId, requestId, sourceMediaId, styleId, createdAt, mediaId };
        await tx.put('media', record);
        await tx.put('projects', { ...project, photoRenders: [...renders, attachment] });
        return attachment;
      }));
    },
    /** Commit the stills of one capture together, beside the design's revision. */
    async saveModelStills(projectId, gen, shots, isCurrent) {
      if (!gen || !shots.length || shots.length > 4) return false;
      const at = now();
      const records = shots.map(({id, blob}) => ({id, blob, mime:'image/jpeg', size:blob?.size, at}));
      if (new Set(records.map(({id}) => id)).size !== records.length ||
        records.some(({id, blob}) => !validMediaId(id) || blob?.type !== 'image/jpeg' || !blob.size)) return false;
      try {
        return await withPhotoFallback(records, media => backend.tx('readwrite', async tx => {
          const project = await tx.get('projects', projectId);
          if (!project || project.gen !== gen || isExpired(project, now()) || !project.draft?.unlocked) return false;
          const rooms = project.draft.spaces;
          if (shots.some(({roomId}) => rooms?.length ? !rooms.some(room => room.id === roomId) : roomId != null)) return false;
          for (const record of media) if (await tx.get('media', record.id)) return false;
          if (!isCurrent()) return false;
          const writes = media.map(record => tx.put('media', record));
          const entries = shots.map(({id, roomId, label, angle, light}) => ({id, roomId, label, angle, light, at}));
          await Promise.all([...writes, tx.put('projects', {...project, modelStills:[...entries, ...(project.modelStills ?? [])]})]);
          return true;
        }));
      } catch { return false; }
    },
    async readModelStills(projectId, gen) {
      try {
        return await backend.tx('readonly', async tx => {
          const project = await tx.get('projects', projectId);
          return gen && project?.gen === gen && !isExpired(project, now()) && project.draft?.unlocked
            ? project.modelStills ?? [] : null;
        });
      } catch { return null; }
    },
    async readModelStill(projectId, gen, id) {
      try {
        return await backend.tx('readonly', async tx => {
          const project = await tx.get('projects', projectId);
          if (!gen || project?.gen !== gen || isExpired(project, now()) || !project.draft?.unlocked ||
            !project.modelStills?.some(shot => shot.id === id)) return null;
          return unpackMedia(await tx.get('media', id))?.blob ?? null;
        });
      } catch { return null; }
    },
    /** Save only this still's markup. A stale annotation must not overwrite another tab's save. */
    async saveModelStillAnnotation(projectId, gen, id, annotation, expectedRevision) {
      const markup = normalizeStillAnnotation(annotation);
      if (!gen || !validMediaId(id) || !markup || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        return {status:'unavailable'};
      }
      try {
        return await backend.tx('readwrite', async tx => {
          const project = await tx.get('projects', projectId);
          if (project?.gen !== gen || isExpired(project, now()) || !project.draft?.unlocked) return {status:'missing'};
          const entries = project.modelStills ?? [];
          const still = entries.find(shot => shot.id === id);
          if (!still || !await tx.get('media', id)) return {status:'missing'};
          if ((still.annotation?.revision ?? 0) !== expectedRevision) return {status:'changed'};
          const next = {...markup, revision:expectedRevision + 1};
          const modelStills = entries.map(shot => shot === still ? {...shot, annotation:next} : shot);
          await tx.put('projects', {...project, modelStills});
          return {status:'saved', annotation:next};
        });
      } catch { return {status:'unavailable'}; }
    },
    /** Accept a design change: pending record now, transaction next. Returns whether the pending record was written. */
    submit(op, {media = []} = {}) {
      // IndexedDB commits the design and its new photos together. The localStorage fallback cannot carry Blobs.
      const stored = !media.length && !waitsForPhoto(op) && writePending(op);
      open.set(op.opId, { op, media, stored, failed: false });
      chain = chain.then(() => commitOwn(op.opId));
      return stored;
    },
    /** Try again everything of this tab that is not committed. */
    retry() {
      for (const opId of [...open.keys()]) chain = chain.then(() => commitOwn(opId));
      return chain;
    },
    idle: () => chain,
    /** Changes of this tab that are neither committed nor in a pending record: they live in memory only. */
    unsaved: () => [...open.values()].filter((entry) => entry.failed && !entry.stored).map((entry) => entry.op),
    /** Changes of this tab that wait in their pending record for the transaction. */
    waiting: () => [...open.values()].filter((entry) => entry.failed && entry.stored).map((entry) => entry.op),
    isOpen: (opId) => open.has(opId),

    /** Pending records of every tab, parents before children. */
    pending() {
      const ops = new Map();
      for (const key of keysOf(local)) {
        if (!key.startsWith(PENDING_PREFIX)) continue;
        try { const op = JSON.parse(local.getItem(key)); if (op?.opId && key === pendingKey(op.opId)) ops.set(op.opId, op); } catch { /* not ours */ }
      }
      const ordered = [], seen = new Set();
      const visit = (op) => {
        if (seen.has(op.opId)) return;
        seen.add(op.opId);
        if (op.parent && ops.has(op.parent)) visit(ops.get(op.parent));
        ordered.push(op);
      };
      [...ops.values()].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).forEach(visit);
      return ordered;
    },
    /**
     * Commit the pending records left by any tab (a reload, a closed page, an interrupted transaction). Safe to run
     * any number of times and from several tabs at once: every operation is deduplicated by its id.
     */
    async replay() {
      const results = [], deferred = new Set();
      for (const op of this.pending()) {
        if (open.has(op.opId)) continue;   // this tab's own queue commits it, in order
        if (op.parent && deferred.has(op.parent)) { deferred.add(op.opId); continue; }
        // A record whose parent is neither committed nor pending waits while its tab may still commit the parent.
        const alive = isTabAlive ? await isTabAlive(op.tab) : now() - (op.at ?? 0) < orphanAfterMs;
        let result;
        try { result = await backend.tx('readwrite', (tx) => commitOp(tx, op, { requireParent: alive })); }
        catch { results.push({ op, failed: true }); deferred.add(op.opId); continue; }
        if (result.deferred) { deferred.add(op.opId); continue; }
        clearPending(op.opId);
        results.push({ op, result });
      }
      if (results.some((entry) => entry.result)) onChange();
      return results;
    },
    /** Import snapshots of older sources or of a downloaded file. One transaction each; failures are returned. */
    async importSources(sources) {
      const results = [];
      for (const source of sources) {
        const at = now();
        let media;
        try { media = source.kind === 'file' && source.explicit ? decodeBackupMedia(source.draft, source.media, at) : []; }
        catch { media = null; }
        if (!media) { results.push({source, invalidMedia:true}); continue; }
        try {
          const result = await withPhotoFallback(media, records => backend.tx('readwrite', tx => importSource(tx, source, at, records)));
          results.push({source, result});
        } catch { results.push({source, failed:true}); }
      }
      if (results.some((entry) => entry.result && !entry.result.repeated)) onChange();
      return results;
    },
    /** The user opened this project (activity). */
    async touch(id) {
      try { return await backend.tx('readwrite', (tx) => touchProject(tx, id, now())); } catch { return null; }
    },
    /** The user signed in: every project on this device is theirs and no longer expires. */
    async claim() {
      try { const claimed = await backend.tx('readwrite', (tx) => claimProjects(tx, now())); onChange(); return claimed; } catch { return null; }
    },
    /**
     * G3: the homeowner deletes one home. One transaction removes the home, its photo-render identity, its design jobs,
     * its waiting plan pick and the files only it used, and leaves a removal record, so a change still waiting in any tab
     * (or in a pending record) is refused instead of making the home again. Claimed homes are deleted the same way: they
     * live on this device only. This tab's own uncommitted changes of the home are dropped.
     * Resolves to 'done', 'gone' (nothing was stored; the record still guards it) or null (the store is unavailable).
     */
    async removeProject(projectId) {
      // This tab's changes made before the press are committed first, then removed with the home; later ones wait.
      const run = chain.then(() => backend.tx('readwrite', async tx => {
        const at = now();
        const project = await tx.get('projects', projectId);
        const pick = await tx.get('meta', planReadKey(projectId));
        await tx.put('meta', { key: REMOVED_PREFIX + projectId, at, gen: project?.gen ?? null, rev: project?.rev ?? 0 });
        if (pick) await tx.delete('meta', pick.key);
        await tx.delete('meta', homeCoverKey(projectId));
        const waiting = new Map(this.pending().map(op => [op.opId, op]));
        for (const {op} of open.values()) waiting.set(op.opId, op);
        const discarded = [], kept = [];
        for (const op of waiting.values()) {
          const committed = await tx.get('ops', op.opId);
          const destination = committed ?? await operationDestination(tx, op);
          if (destination?.projectId !== projectId) {
            // An unresolved parent may still commit to a surviving copy. Protect its files until replay decides.
            kept.push(op);
            continue;
          }
          if (!committed) await rejectRemovedOperation(tx, op.opId, projectId);
          discarded.push(op.opId);
        }
        if (!project) return {status:'gone', discarded};
        await tx.delete('projects', projectId);
        if (project.gen) await tx.delete('meta', photoRenderKey(projectId, project.gen));
        await dropCoordination(tx, projectId);
        // Files: only those no other home (a conflict copy can share them) and no waiting change still uses.
        const mine = new Set([...mediaIds(project.draft), ...retainedPhotoRenders(project).map(item => item.mediaId),
          ...(project.modelStills ?? []).map(still => still.id)]);
        if (pick?.token) mine.add(pick.token);
        const others = [...await tx.all('projects'), ...kept];
        for (const other of others) {
          for (const id of mediaIds(other.draft)) mine.delete(id);
          for (const item of retainedPhotoRenders(other)) mine.delete(item.mediaId);
          for (const still of other.modelStills ?? []) mine.delete(still.id);
        }
        for (const record of await tx.all('meta')) {
          if (String(record?.key).startsWith(PLAN_READ_PREFIX) && record.token) mine.delete(record.token);
        }
        for (const id of mine) if (id) await tx.delete('media', id);
        return {status:'done', discarded};
      }));
      chain = run.then(() => {}, () => {});
      let out;
      try { out = await run; } catch { return null; }
      for (const opId of out.discarded) {
        open.delete(opId);
        clearPending(opId);
      }
      forgetLegacyHome(local, projectId);
      onChange();
      return out.status;
    },
    /** Remove what expired. Run it after replay(), so a change that waits in a pending record counts first. */
    async expire() {
      try {
        const gone = await backend.tx('readwrite', async tx => {
          const at = now();
          const expired = await expireProjects(tx, at);
          await sweepCoordination(tx, at);
          const storedIds = await tx.keys('media');
          if (!storedIds.length) return expired;
          const referenced = new Set();
          const drafts = [...await tx.all('projects'), ...this.pending(), ...[...open.values()].map(entry => entry.op)];
          // A plan file waiting for its reading (#120 ①) is kept while its project is.
          const projectIds = new Set(drafts.map(project => project.id ?? project.projectId));
          for (const record of await tx.all('meta')) {
            if (!String(record?.key).startsWith(PLAN_READ_PREFIX)) continue;
            if (projectIds.has(record.projectId)) referenced.add(record.token);
            else await tx.delete('meta', record.key);
          }
          for (const project of drafts) {
            for (const id of mediaIds(project.draft)) referenced.add(id);
            for (const attachment of retainedPhotoRenders(project)) referenced.add(attachment.mediaId);
            for (const still of project.modelStills ?? []) referenced.add(still.id);
          }
          // The picker stages its Blob before journalling the design operation.
          for (const id of storedIds) {
            if (referenced.has(id)) continue;
            const record = await tx.get('media', id);
            if (record && at - record.at >= orphanAfterMs) await tx.delete('media', id);
          }
          return expired;
        });
        if (gone.length) onChange();
        return gone;
      } catch { return null; }
    },
    async signedIn() {
      try { return Boolean(await backend.tx('readonly', (tx) => tx.get('meta', SIGNED_IN))); } catch { return false; }
    },
    /** The import record of a snapshot address ({projectId, gen} or null), whatever became of the project. */
    async importRecord(waitingId) {
      const key = importKeyOf(waitingId);
      if (!key) return null;
      try { return (await backend.tx('readonly', (tx) => tx.get('imports', key))) ?? null; } catch { return null; }
    },
    /** The project a not-yet-imported snapshot became ('<project>~s<content id>'), or null. */
    async importedAs(waitingId) {
      const key = importKeyOf(waitingId);
      if (!key) return null;
      try {
        return await backend.tx('readonly', async (tx) => {
          const record = await tx.get('imports', key);
          const project = record?.projectId ? await tx.get('projects', record.projectId) : null;
          // The id may hold another work by now (the imported one expired and the id was used again).
          return project && project.gen === record.gen ? record.projectId : null;
        });
      } catch { return null; }
    },
    /**
     * Where an operation ended up ({projectId, rev}), or null when it is not committed. Addresses written by an
     * earlier build carry only the first characters of the id: such a prefix resolves when exactly one committed
     * operation of that project starts with it and the project it became still exists.
     */
    async resultOf(opId, projectId = null) {
      try {
        return await backend.tx('readonly', async (tx) => {
          // An operation only leads to the work it was made on. The id may hold another work by now: the recorded
          // generation proves it; for records of an earlier build, an expiry at or after that revision disproves it.
          const proven = async (op) => {
            const project = op && await tx.get('projects', op.projectId);
            if (!project) return null;
            if (op.gen != null) return project.gen === op.gen ? op : null;
            const gone = await tx.get('meta', 'expired|' + op.projectId);
            return gone && (Number(gone.rev) || 0) >= op.rev ? null : op;
          };
          const exact = await tx.get('ops', opId);
          if (exact) return proven(exact);
          if (!projectId || opId.length < 8) return null;
          const matches = (await tx.all('ops')).filter((op) => op.opId.startsWith(opId)
            && (op.projectId === projectId || op.projectId.startsWith(projectId + '~')));
          return matches.length === 1 ? proven(matches[0]) : null;
        });
      } catch { return null; }
    },
    /** Replace the cover independently of draft edits. A later-opening view wins regardless of write order. */
    async saveHomeCover({projectId, gen, openedAt, picture}, isCurrent = () => true) {
      if (!Number.isFinite(openedAt) || typeof picture !== 'string' || !picture.startsWith('data:image/jpeg;base64,')) return false;
      try {
        return await backend.tx('readwrite', async tx => {
          const project = await tx.get('projects', projectId);
          if (!project || (project.gen ?? null) !== gen || isExpired(project, now())) return false;
          const key = homeCoverKey(projectId);
          const previous = await tx.get('meta', key);
          if ((previous?.gen === gen && previous.openedAt >= openedAt) || !isCurrent()) return false;
          await tx.put('meta', {key, gen, openedAt, picture});
          return true;
        });
      } catch { return false; }
    },
    async readHomeCover(projectId, gen) {
      try {
        return await backend.tx('readonly', async tx => {
          const project = await tx.get('projects', projectId);
          if (!project || (project.gen ?? null) !== gen || isExpired(project, now())) return null;
          const cover = await tx.get('meta', homeCoverKey(projectId));
          if (cover?.gen === gen) return cover.picture;
          // Older covers are linked only by ID. An expired ID can now belong to a different home.
          return await tx.get('meta', 'expired|' + projectId) ? null : legacyHomeCover(local, projectId);
        });
      } catch { return null; }
    },
    /** Every committed project, or null when the transaction store cannot be read. */
    async readAll() {
      try { return await backend.tx('readonly', (tx) => tx.all('projects')); } catch { return null; }
    },
    async read(id) {
      try { return (await backend.tx('readonly', (tx) => tx.get('projects', id))) ?? null; } catch { return null; }
    },
  };
}

/** The IndexedDB backend. Every call is one transaction over the three stores. */
export function indexedDbBackend(name = 'interior-design.drafts', factory = globalThis.indexedDB) {
  let opening = null;
  const openDb = () => opening ??= new Promise((resolve, reject) => {
    const request = factory.open(name, 2);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [store,keyPath] of Object.entries({projects:'id',ops:'opId',imports:'key',meta:'key',media:'id'})) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, {keyPath});
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'));
    request.onblocked = () => { blocked = true; reject(new Error('indexedDB blocked')); };
  }).catch((error) => { opening = null; throw error; });
  const asPromise = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return {
    async tx(mode, fn) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        let out, t;
        try { t = db.transaction(STORES, mode); } catch (error) { opening = null; reject(error); return; }
        const api = {
          get: (store, key) => asPromise(t.objectStore(store).get(key)),
          put: (store, value) => asPromise(t.objectStore(store).put(value)),
          all: (store) => asPromise(t.objectStore(store).getAll()),
          keys: (store) => asPromise(t.objectStore(store).getAllKeys()),
          delete: (store, key) => asPromise(t.objectStore(store).delete(key)),
        };
        t.oncomplete = () => resolve(out);
        t.onabort = t.onerror = event => reject(event.target.error ?? t.error ?? new Error('transaction aborted'));
        Promise.resolve().then(() => fn(api)).then((value) => { out = value; }, (error) => { try { t.abort(); } catch { /* already over */ } reject(error); });
      });
    },
  };
}
