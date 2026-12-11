import { MAX_BYTES, MAX_EDGE, photoFromAnalysis, roomsFromPlan } from './plan.js';
import { usableHomePlan } from './home-model.js';

const MOBILE_PHOTO_EDGE = 1280;
const MOBILE_PHOTO_TARGET = 200 * 1024;

const base64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

async function resizeImage(file, {mobilePhoto = false} = {}) {
  const bitmap = await createImageBitmap(file);
  try {
    const edge = mobilePhoto ? MOBILE_PHOTO_EDGE : MAX_EDGE;
    const ratio = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), {
      width: Math.max(1, Math.round(bitmap.width * ratio)),
      height: Math.max(1, Math.round(bitmap.height * ratio)),
    });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encode = quality => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    let result = await encode(0.88);
    if (!mobilePhoto) return result;
    for (const quality of [0.76, 0.64, 0.50, 0.38]) {
      if (!result || result.size <= MOBILE_PHOTO_TARGET) break;
      result = await encode(quality);
    }
    return result;
  } finally {
    bitmap.close();
  }
}

export function readPlan(file, signal) {
  return readImage(file, signal, false);
}

export function readSpaceImage(file, signal, options) {
  return readImage(file, signal, true, options);
}

async function readImage(file, signal, allowPhoto, options) {
  try {
    const pdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
    const blob = pdf ? file : await resizeImage(file, options);
    if (!blob || blob.size > MAX_BYTES) return {error:'toobig'};
    const response = await fetch('/api/read-plan', {
      method:'POST',
      headers:{'content-type':'application/json'},
      signal:AbortSignal.any([signal, AbortSignal.timeout(75000)]),
      body:JSON.stringify({media:pdf ? 'application/pdf' : 'image/jpeg', data:await base64(blob), ...(allowPhoto && !pdf ? {allowPhoto:true} : {})}),
    });
    const body = await response.json();
    const rooms = response.ok && Array.isArray(body.rooms) ? roomsFromPlan({
      is_floor_plan:true,
      rooms:body.rooms.map(room => ({
        name:room.name, identityAmbiguous:room.identityAmbiguous, length_m:Number(room.len), width_m:Number(room.wid), size_source:room.unsure ? 'scaled' : 'labeled',
      })),
    }) : null;
    if (rooms) {
      const homeModel = body.homeModel?.source?.kind === 'plan' && usableHomePlan(body.homeModel) ? body.homeModel : undefined;
      const layoutStatus = ['no-trace','scale','rooms','walls','openings','topology'].includes(body.layoutStatus) ? body.layoutStatus : undefined;
      // #222: the total size printed on the plan, in 坪; the server already dropped sums and guesses.
      const printedPing = Number.isFinite(body.printedPing) && body.printedPing >= 3 && body.printedPing <= 300 ? body.printedPing : undefined;
      return {rooms, homeModel, layoutStatus, ...(printedPing ? {printedPing} : {})};
    }
    const photo = response.ok && allowPhoto && !pdf && photoFromAnalysis(body.photo);
    return photo ? {photo} : {error:body.error ?? 'failed'};
  } catch {
    return {error:'failed'};
  }
}

/* ---------- v120 C4 相簿: 3–6 photos of one room, read together ---------- */
export const ALBUM_MIN = 3;
export const ALBUM_MAX = 6;
export const ALBUM_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALBUM_PHOTO_BYTES = 256000;

/** A file's content digest, so the same photo picked twice (even renamed) is counted once. */
export async function photoDigest(file) {
  const bytes = await file.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The service's answer for an album, checked: the photo reading as for one photo, and an estimate only when its
 * numbers, basis and photo numbers (1-based, within the album) all hold. A bad estimate becomes null, not a guess.
 * @returns {{photo:object, estimate:{lengthM:number, widthM:number, basis:string, sources:number[]}|null}|{error:string}}
 */
export function roomPhotosAnswer(body, count, ok = true) {
  const photo = ok && photoFromAnalysis(body?.photo);
  if (!photo) return {error:typeof body?.error === 'string' ? body.error : 'failed'};
  const raw = body.estimate;
  const metres = value => Number.isFinite(value) && value >= 1 && value <= 60 ? Math.round(value * 100) / 100 : null;
  const basis = typeof raw?.basis === 'string' ? raw.basis.replace(/[<>]/g, '').trim().slice(0, 160) : '';
  const sources = Array.isArray(raw?.sources) ? [...new Set(raw.sources)].filter(n => Number.isInteger(n) && n >= 1 && n <= count) : [];
  const [lengthM, widthM] = [metres(raw?.lengthM), metres(raw?.widthM)];
  // As the service checks it: at least two photos must support the estimate.
  const estimate = raw && lengthM && widthM && basis && sources.length >= 2 ? {lengthM, widthM, basis, sources:sources.sort((a, b) => a - b)} : null;
  return {photo, estimate};
}

const bytesBase64 = async blob => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};

/** POST the album (each photo compressed like a phone photo: long edge 1280, about 200 KB). */
export async function readRoomPhotos(files, signal, {fetchImpl = globalThis.fetch, compress = file => resizeImage(file, {mobilePhoto:true})} = {}) {
  try {
    const blobs = await Promise.all(files.map(compress));
    // The album service takes at most 256 000 bytes per JPEG.
    if (blobs.some(blob => !blob || blob.size > ALBUM_PHOTO_BYTES)) return {error:'toobig'};
    const photos = await Promise.all(blobs.map(async blob => ({media:'image/jpeg', data:await bytesBase64(blob)})));
    const response = await fetchImpl('/api/read-plan', {
      method:'POST',
      headers:{'content-type':'application/json'},
      signal:AbortSignal.any([signal, AbortSignal.timeout(90000)]),
      body:JSON.stringify({mode:'room-photos', photos}),
    });
    const body = await response.json().catch(() => null);
    return roomPhotosAnswer(body, files.length, response.ok);
  } catch (error) {
    return {error:signal?.aborted ? 'aborted' : 'failed'};
  }
}
