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
      return {rooms, homeModel, layoutStatus};
    }
    const photo = response.ok && allowPhoto && !pdf && photoFromAnalysis(body.photo);
    return photo ? {photo} : {error:body.error ?? 'failed'};
  } catch {
    return {error:'failed'};
  }
}
