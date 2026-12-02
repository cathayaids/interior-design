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
// The older stores (interior-design.projects.v1, interior-design.project.v2:<id>) are read-only sources. Each distinct
// content of a source is imported once, inside a transaction; nothing in them is overwritten or removed.
//
// The module has no DOM or browser dependency: the transaction backend and the key-value store are passed in, so the
// same code runs in the unit tests with a backend that can pause and fail at chosen points.

export const PENDING_PREFIX = 'interior-design.pending.v3:';
export const V1_KEY = 'interior-design.projects.v1';
export const V2_PREFIX = 'interior-design.project.v2:';
export const STORES = ['projects', 'ops', 'imports', 'meta', 'media'];
/** A project nobody signed in for stays on this device for this long after its last activity (SPEC G3). */
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const SIGNED_IN = 'signedIn';
const photoRenderKey = (id, gen) => 'photo-render|' + id + '|' + gen;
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
  await tx.put('meta', { key: 'expired|' + project.id, at: now, rev: project.rev });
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

function photoIds(draft) {
  const ids = new Set();
  // A room's own photos and its photo-render images (#102) are kept on this device with the design.
  for (const space of draft?.spaces ?? []) for (const photo of [...(space.photos ?? []), ...(space.photoRenders ?? [])]) {
    if (photo.mediaId) ids.add(photo.mediaId);
  }
  return ids;
}

function retainedPhotoRenders(project, draft = project.draft) {
  if (!Array.isArray(project.photoRenders) || !project.photoRenders.length || !Array.isArray(draft?.spaces)) return [];
  const rooms = new Set(draft.spaces.map(room => room?.id));
  return project.photoRenders.filter(render => rooms.has(render.roomId));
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

/**
 * Commit one operation. Runs inside one read-write transaction (tx.get / tx.put only).
 * @returns {{projectId:string, rev:number, conflict?:boolean, repeated?:boolean}|{deferred:true}}
 */
export async function commitOp(tx, op, { requireParent = false } = {}) {
  const done = await tx.get('ops', op.opId);
  if (done) return { projectId: done.projectId, rev: done.rev, ...(done.conflict ? { conflict: true } : {}), repeated: true };
  let target = op.projectId, base = op.baseRev ?? 0;
  if (op.parent) {
    const parent = await tx.get('ops', op.parent);
    // Later changes of a tab continue on whatever its previous change became (the project, or its conflict copy).
    if (parent) { target = parent.projectId; base = parent.rev; }
    else if (requireParent) return { deferred: true };
  }
  const main = await tx.get('projects', target);
  const previousPhotos = photoIds(main?.draft);
  for (const id of photoIds(op.draft)) {
    if (!previousPhotos.has(id) && !await tx.get('media', id)) throw new Error('Missing draft photo');
  }
  // A design change is activity. A project is claimed once this device signed in; it then never expires.
  const claimed = Boolean(main?.claimed || await tx.get('meta', SIGNED_IN));
  const fields = { name: op.name, number: op.number ?? 0, page: op.page ?? 'project', draft: op.draft, at: op.at ?? 0,
    activeAt: Math.max(main?.activeAt ?? 0, op.at ?? 0), ...(claimed ? { claimed: true } : {}) };
  let result;
  if (!main) {
    const rev = await firstRev(tx, target);
    await tx.put('projects', { id: target, ...fields, rev, gen: op.opId });
    result = { projectId: target, rev };
  } else if (main.rev === base) {
    // A change queued before its tab learnt that it continues on a copy still carries the plain name: the copy keeps its own.
    const name = main.origin?.of && main.name !== fields.name && main.name.startsWith(fields.name) ? main.name : fields.name;
    const renders = main.photoRenders && { photoRenders: retainedPhotoRenders(main, fields.draft) };
    await tx.put('projects', { ...main, ...fields, ...renders, name, rev: base + 1 });
    result = { projectId: target, rev: base + 1 };
  } else if (sameDesign(main, op)) {
    result = { projectId: target, rev: main.rev };
  } else {
    const copyId = target.split('~')[0] + '~c' + textHash(op.opId);
    await tx.put('projects', { id: copyId, ...fields, name: (op.name ?? '草稿').replace(CONFLICT_SUFFIX, '') + CONFLICT_SUFFIX, rev: 1,
      gen: op.opId, origin: { kind: 'conflict', of: target } });
    result = { projectId: copyId, rev: 1, conflict: true };
  }
  await tx.put('ops', { opId: op.opId, ...result, gen: (await tx.get('projects', result.projectId))?.gen ?? null });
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
export async function importSource(tx, source, now = 0) {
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
  const asCopy = async (id) => tx.put('projects', { id, ...fields, name: fields.name + suffix, rev: await firstRev(tx, id), gen, origin: { kind: source.kind, of: source.id } });
  const asMain = async () => tx.put('projects', { id: source.id, ...fields, rev: await firstRev(tx, source.id), gen, origin: { kind: source.kind } });

  // Where this content goes when it has no project yet: its own id if that is free, else the first copy id that is
  // free. An id that holds the same content is that content (nothing is written); an id that holds any other work is
  // never written over. First imports and repeated imports share this.
  const place = async () => {
    const candidates = function* () { yield source.id; for (let n = 1; ; n++) yield sourceCopyId(source, hash) + (n > 1 ? '-' + n : ''); };
    for (const id of candidates()) {
      const there = await tx.get('projects', id);
      if (there && !sameDesign(there, source)) continue;
      // The same content is already there. For a file the user imports, "there" must also still be valid: one whose
      // seven days are over (and that nothing has cleaned up yet) is expired here, by the same rule, and written anew.
      if (there && source.explicit && isExpired(there, now)) await removeExpired(tx, there, now);
      else if (there) return { projectId: id, gen: there.gen };
      if (id === source.id) await asMain(); else await asCopy(id);
      return { projectId: id, gen, made: true };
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
    if (sameWork) return { projectId: seen.projectId, repeated: true };
    const placed = await place();
    await tx.put('imports', { key, projectId: placed.projectId, gen: placed.gen });
    return { projectId: placed.projectId, ...(placed.made ? { restored: true } : { repeated: true }) };
  }
  // First time this content is seen. A dated draft nobody signed in for whose seven days are over stays out.
  if (!source.explicit && isExpired({ activeAt, claimed }, now)) {
    await tx.put('imports', { key, projectId: null, gen: null, expiredAt: now });
    return { projectId: null, expired: true };
  }
  const placed = await place();
  await tx.put('imports', { key, projectId: placed.projectId, gen: placed.gen });
  return { projectId: placed.projectId };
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

/**
 * @param backend  {tx(mode, fn)}: runs fn(tx) in one transaction; tx has get(store, key), put(store, value), all(store)
 * @param local    a Storage (localStorage)
 * @param isTabAlive async (tabId) => boolean, when the browser can tell (Web Locks); else null
 */
export function createDraftStore({ backend, local, now = () => Date.now(), isTabAlive = null, orphanAfterMs = 10000,
  onCommitted = () => {}, onChange = () => {} }) {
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
      result = await withPhotoFallback(media, records => backend.tx('readwrite', async tx => {
        for (const record of records) await tx.put('media', record);
        return commitOp(tx, op);
      }));
    } catch {
      // The transaction is not available. Without a pending record the full snapshot may still fit without its history.
      if (!entry.stored && !media.length) entry.stored = writePending(op);
      entry.failed = true;
      onChange();
      return;
    }
    open.delete(opId);
    clearPending(opId);
    onCommitted(op, result);
    onChange();
  }

  return {
    saveMedia(record) {
      return withPhotoFallback([record], ([photo]) => backend.tx('readwrite', tx => tx.put('media', photo)));
    },
    async readMedia(id) {
      const record = await backend.tx('readonly', tx => tx.get('media', id));
      if (!(record?.bytes instanceof ArrayBuffer)) return record;
      const {bytes, ...photo} = record;
      return {...photo, blob:new Blob([bytes], {type:photo.mime})};
    },
    discardMedia(id) { return backend.tx('readwrite', tx => tx.delete('media', id)); },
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
        try { results.push({ source, result: await backend.tx('readwrite', (tx) => importSource(tx, source, now())) }); }
        catch { results.push({ source, failed: true }); }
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
    /** Remove what expired. Run it after replay(), so a change that waits in a pending record counts first. */
    async expire() {
      try {
        const gone = await backend.tx('readwrite', async tx => {
          const at = now();
          const expired = await expireProjects(tx, at);
          const mediaIds = await tx.keys('media');
          if (!mediaIds.length) return expired;
          const referenced = new Set();
          const drafts = [...await tx.all('projects'), ...this.pending(), ...[...open.values()].map(entry => entry.op)];
          for (const project of drafts) {
            for (const id of photoIds(project.draft)) referenced.add(id);
            for (const attachment of retainedPhotoRenders(project)) referenced.add(attachment.mediaId);
          }
          // The picker stages its Blob before journalling the design operation.
          for (const id of mediaIds) {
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
