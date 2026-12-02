// Local, per-room capture. Pixels can suggest exposure, scene changes and similar frames. They cannot tell
// camera pose, metric depth, or whether a space has been covered. Device permissions and storage live in callers.
const GRID_W = 16;
const GRID_H = 12;
const SIGNATURE_LENGTH = GRID_W * GRID_H * 3;
const MIN_SAMPLE_INTERVAL = 80;
const STEADY_FOR = 260;
const MAX_SAMPLE_GAP = 700;
const FRAME_FRESH_FOR = 1200;
const MIN_FRAMES = 3;
const MAX_FRAMES = 6;
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const FILE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MEDIA_ID = /^[a-zA-Z0-9_-]{1,96}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const roomKey = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 120;

function sampleFrame(image) {
  const {width, height, data} = image ?? {};
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < GRID_W || height < GRID_H
    || width > 8192 || height > 8192 || !(data instanceof Uint8ClampedArray) || data.length !== width * height * 4) return null;
  const signature = [];
  let luminance = 0, dark = 0, clipped = 0, opaque = 0;
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      // Four points per cell blend small movements and avoid relying on a single pixel per area.
      let r = 0, g = 0, b = 0;
      for (const row of [.31, .73]) for (const column of [.27, .69]) {
        const offset = (Math.floor((y + row) * height / GRID_H) * width + Math.floor((x + column) * width / GRID_W)) * 4;
        r += data[offset]; g += data[offset + 1]; b += data[offset + 2];
        if (data[offset + 3] >= 224) opaque++;
      }
      r = Math.round(r / 4); g = Math.round(g / 4); b = Math.round(b / 4);
      signature.push(r, g, b);
      const luma = .213 * r + .715 * g + .072 * b;
      luminance += luma;
      if (luma <= 42) dark++;
      if (luma >= 235) clipped++;
    }
  }
  const n = GRID_W * GRID_H;
  const metrics = {meanLuma:Math.round(luminance / n), darkFraction:dark / n, clippedFraction:clipped / n, coverage:opaque / (4 * n)};
  const problem = metrics.coverage < .9 ? 'low-coverage'
    : metrics.meanLuma < 56 || metrics.darkFraction > .72 ? 'dark'
    : metrics.meanLuma > 232 || metrics.clippedFraction > .76 ? 'overexposed' : null;
  return {signature, metrics, problem};
}

function sceneDifference(a, b, ignoreExposure = false) {
  const shifts = [0, 0, 0];
  const n = SIGNATURE_LENGTH / 3;
  if (ignoreExposure) {
    // A lighting change alone should not turn the same picture into another accepted view.
    for (let i = 0; i < SIGNATURE_LENGTH; i++) shifts[i % 3] += (a[i] - b[i]) / n;
  }
  let total = 0, changed = 0;
  for (let i = 0; i < SIGNATURE_LENGTH; i += 3) {
    const delta = (Math.abs(a[i] - b[i] - shifts[0]) + Math.abs(a[i + 1] - b[i + 1] - shifts[1])
      + Math.abs(a[i + 2] - b[i + 2] - shifts[2])) / 3;
    total += delta;
    if (delta > 20) changed++;
  }
  return {mean:total / n, fraction:changed / n};
}

const looksSimilar = (a, b) => {
  const {mean, fraction} = sceneDifference(a, b, true);
  return mean < 12 && fraction < .23;
};
const changedQuickly = (a, b) => {
  const {mean, fraction} = sceneDifference(a, b);
  return mean > 9 || fraction > .16;
};
const validSignature = signature => Array.isArray(signature) && signature.length === SIGNATURE_LENGTH
  && signature.every(value => Number.isInteger(value) && value >= 0 && value <= 255);
const copySnapshot = snapshot => snapshot && {...snapshot, frames:snapshot.frames.map(frame => ({...frame, signature:frame.signature.slice()}))};

function restoreSnapshot(saved, projectId, roomId) {
  if (typeof saved === 'string') {
    if (saved.length > 64000) return null;
    try { saved = JSON.parse(saved); } catch { return null; }
  }
  if (saved?.version !== 1 || saved.projectId !== projectId || saved.roomId !== roomId
    || !Number.isSafeInteger(saved.revision) || saved.revision <= 0 || saved.revision >= Number.MAX_SAFE_INTEGER
    || !['capturing', 'paused', 'complete'].includes(saved.phase) || !Array.isArray(saved.frames) || saved.frames.length > MAX_FRAMES
    || (saved.phase === 'complete' && saved.frames.length < MIN_FRAMES)) return null;
  const frames = [], seen = new Set();
  for (const frame of saved.frames) {
    if (!frame || typeof frame.digest !== 'string' || !DIGEST.test(frame.digest)
      || frame.shotId !== 'capture-' + frame.digest || seen.has(frame.digest) || !validSignature(frame.signature)
      || !['camera','file'].includes(frame.source) || typeof frame.name !== 'string' || !frame.name || frame.name.length > 120
      || !Number.isFinite(frame.capturedAt) || frame.capturedAt < 0) return null;
    frames.push({shotId:frame.shotId, digest:frame.digest, name:frame.name, source:frame.source,
      signature:frame.signature.slice(), capturedAt:frame.capturedAt});
    seen.add(frame.digest);
  }
  return {version:1, projectId, roomId, revision:saved.revision, phase:saved.phase, frames};
}

async function digestOf(blob) {
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * commit({snapshot, previousRevision, attachment}) applies one per-room change atomically with optional exact
 * original Blob. Compare previousRevision and project/room before writing. Resolve 'conflict' on a stale save,
 * false/'unavailable' on a failed store, or true/undefined once durable. Do not overwrite an existing attachment.
 * Link photo.captureShotId to frame.shotId so aliases or restored media IDs don't break capture history.
 */
export function createSpaceCapture({projectId, roomId, saved = null, commit, createMediaId = () =>
  globalThis.crypto.randomUUID().replaceAll('-', ''), now = () => Date.now()} = {}) {
  if (!roomKey(projectId) || !roomKey(roomId) || typeof commit !== 'function') {
    throw new TypeError('A capture needs a project, room and commit callback');
  }
  let state = saved == null ? null : restoreSnapshot(saved, projectId, roomId);
  const invalidSnapshot = saved != null && !state;
  let active = false, busy = false, lastError = null;
  let latest = null, steady = null;

  const phase = () => state?.phase === 'complete' ? 'complete' : active ? 'capturing' : state ? 'paused' : 'idle';
  const similarToSaved = signature => state?.frames.some(frame => looksSimilar(frame.signature, signature)) ?? false;
  function status() {
    const count = state?.frames.length ?? 0;
    const currentPhase = phase();
    const fresh = latest && now() - latest.receivedAt <= FRAME_FRESH_FOR;
    const quality = currentPhase !== 'capturing' ? 'idle' : count >= MAX_FRAMES ? 'full'
      : !fresh ? 'awaiting-frame' : latest.quality === 'ready' && similarToSaved(latest.signature) ? 'duplicate' : latest.quality;
    return {phase:currentPhase, count, minimum:MIN_FRAMES, maximum:MAX_FRAMES, busy, quality,
      error:invalidSnapshot ? 'invalid-snapshot' : lastError,
      metrics:fresh && latest.metrics ? {...latest.metrics} : null,
      canCapture:!busy && quality === 'ready',
      canAddFile:!busy && active && count < MAX_FRAMES,
      canFinish:!busy && active && count >= MIN_FRAMES};
  }
  const snapshot = () => copySnapshot(state);
  const result = reason => ({ok:!reason, ...(reason ? {reason} : {}), snapshot:snapshot(), status:status()});
  const usable = () => invalidSnapshot ? 'invalid-snapshot' : busy ? 'busy' : null;

  function observe(imageData, {at = now()} = {}) {
    if (!active || !Number.isFinite(at) || latest && at - latest.at < MIN_SAMPLE_INTERVAL) return status();
    const sampled = sampleFrame(imageData);
    let quality = sampled?.problem ?? (sampled ? 'hold-still' : 'invalid-frame');
    if (quality !== 'hold-still') {
      steady = null;
    } else if (!steady || at - latest.at > MAX_SAMPLE_GAP) {
      steady = {at, count:1, signature:sampled.signature};
    } else if (changedQuickly(sampled.signature, latest.signature) || changedQuickly(sampled.signature, steady.signature)) {
      quality = 'moving';
      steady = {at, count:1, signature:sampled.signature};
    } else {
      steady.count++;
      if (steady.count >= 3 && at - steady.at >= STEADY_FOR) quality = 'ready';
    }
    latest = {...sampled, quality, at, receivedAt:now()};
    return status();
  }

  async function write(nextPhase, frames, attachment = null) {
    const previousRevision = state?.revision ?? 0;
    if (previousRevision >= Number.MAX_SAFE_INTEGER - 1) return 'invalid-snapshot';
    const next = {version:1, projectId, roomId, revision:previousRevision + 1, phase:nextPhase, frames};
    let saved;
    try { saved = await commit({snapshot:copySnapshot(next), previousRevision, attachment}); }
    catch { return 'storage-error'; }
    if (saved === 'conflict') return 'conflict';
    if (saved !== true && saved !== undefined) return 'storage-error';
    state = next;
    active = nextPhase === 'capturing';
    return null;
  }

  async function run(change) {
    busy = true;
    let reason;
    try { reason = await change(); }
    finally { busy = false; }
    if (!reason || reason === 'storage-error' || reason === 'conflict') lastError = reason;
    return result(reason);
  }

  function changePhase(nextPhase) {
    return run(async () => {
      const reason = await write(nextPhase, state?.frames ?? []);
      if (!reason) { latest = null; steady = null; }
      return reason;
    });
  }

  return {
    snapshot, status, observe,
    async start() {
      const reason = usable() ?? (state ? 'already-started' : null);
      return reason ? result(reason) : changePhase('capturing');
    },
    async resume() {
      const reason = usable() ?? (phase() !== 'paused' ? 'not-paused' : null);
      return reason ? result(reason) : changePhase('capturing');
    },
    async pause() {
      const reason = usable() ?? (!active ? 'not-capturing' : null);
      return reason ? result(reason) : changePhase('paused');
    },
    async finish() {
      const reason = usable() ?? (!active ? 'not-capturing' : state.frames.length < MIN_FRAMES ? 'too-few-frames' : null);
      return reason ? result(reason) : changePhase('complete');
    },
    // imageData must be sampled or decoded from this exact file; the stored Blob itself is never transformed.
    async addFrame(file, {imageData, source = 'camera', name} = {}) {
      const guard = usable() ?? (!active ? 'not-capturing' : state.frames.length >= MAX_FRAMES ? 'full' : null);
      if (guard) return result(guard);
      if (!(file instanceof Blob) || !FILE_TYPES.has(file.type) || !file.size || file.size > MAX_FILE_BYTES
        || !['camera','file'].includes(source)) return result('invalid-file');
      const sampled = sampleFrame(imageData);
      if (!sampled || sampled.problem) return result(sampled?.problem ?? 'invalid-frame');
      if (similarToSaved(sampled.signature)) return result('duplicate');
      if (source === 'camera') {
        const {quality} = status();
        if (quality !== 'ready') return result(quality);
        if (changedQuickly(sampled.signature, latest.signature)) return result('moving');
      }
      return run(async () => {
        let digest, id;
        try { digest = await digestOf(file); id = createMediaId(); }
        catch { return 'invalid-file'; }
        if (state.frames.some(frame => frame.digest === digest)) return 'duplicate';
        if (typeof id !== 'string' || !MEDIA_ID.test(id)) return 'invalid-file';
        const shotId = 'capture-' + digest;
        const supplied = typeof name === 'string' && name.trim() || typeof file.name === 'string' && file.name.trim();
        const filename = supplied ? supplied.slice(0, 120) : '空間照片 ' + (state.frames.length + 1);
        const at = now();
        const frames = [...state.frames, {shotId, digest, name:filename, source, signature:sampled.signature, capturedAt:at}];
        return write('capturing', frames, {id, shotId, name:filename, blob:file, mime:file.type, size:file.size, at});
      });
    },
  };
}
