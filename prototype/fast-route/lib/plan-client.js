import { MAX_BYTES, MAX_EDGE, photoFromAnalysis, roomsFromPlan } from './plan.js';
import { usableHomePlan } from './home-model.js';

const base64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

async function resizeImage(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), {
      width: Math.max(1, Math.round(bitmap.width * ratio)),
      height: Math.max(1, Math.round(bitmap.height * ratio)),
    });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  } finally {
    bitmap.close();
  }
}

export function readPlan(file, signal) {
  return readImage(file, signal, false);
}

export function readSpaceImage(file, signal) {
  return readImage(file, signal, true);
}

async function readImage(file, signal, allowPhoto) {
  try {
    const pdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
    const blob = pdf ? file : await resizeImage(file);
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
