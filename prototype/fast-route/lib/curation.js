import { fitsRoomShell } from './room-shell.js';
import { roomEntry, roomLayout } from './layout.js';

export const slotLabels = { sofa: '沙發', table: '茶几', chair: '單椅' };
const footprint = ({ x, z, sx, sz }) => ({ x, z, width: sx, depth: sz });
const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2
  && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2;

export function curationRequest({ w, d, h, style, budgetTwd, wall, roomRef }) {
  const { layout, cabinet, shell } = roomLayout({ w, d, h, roomRef });
  const entry = roomEntry(d);
  const reserved = shell ? [] : [
    { x: (cabinet.x0 + cabinet.x1) / 2, z: -d / 2 + cabinet.depth / 2,
      width: cabinet.x1 - cabinet.x0, depth: cabinet.depth },
    { x: w / 2 - 0.45, z: (entry.start + entry.end) / 2, width: 0.9, depth: entry.end - entry.start },
  ];
  if (layout.sideboard) reserved.push(footprint(layout.sideboard));
  return { room: { width: w, depth: d, height: h, ...(shell ? { roomRef } : {}) }, shell, reserved, budgetTwd, style,
    wallTags: wall === '自然搭配' ? [] : [wall] };
}

export function fitsCuration(items, { room, reserved, shell }) {
  const boxes = [];
  for (const { placement: p } of items) {
    if (!p || ![p.x, p.z, p.sx, p.sz, p.height].every(Number.isFinite) ||
        !(p.sx > 0 && p.sz > 0 && p.height > 0 && p.height <= room.height) ||
        ![0, 90, 180, 270].includes(p.rotationDegrees) ||
        Math.abs(p.x) + p.sx / 2 > room.width / 2 + 1e-9 ||
        Math.abs(p.z) + p.sz / 2 > room.depth / 2 + 1e-9) return false;
    if (shell && !fitsRoomShell(shell, p)) return false;
    const bounds = footprint(p);
    if (reserved.some(area => overlaps(bounds, area)) || boxes.some(area => overlaps(bounds, area))) return false;
    boxes.push(bounds);
  }
  return true;
}

export function readCuration(value, request) {
  const quote = value?.furnitureQuote;
  if (value?.room?.width !== request.room.width || value.room.depth !== request.room.depth ||
      value.room.height !== request.room.height || value.room.roomRef !== request.room.roomRef || value.styleSet?.style !== request.style ||
      typeof value.styleSet.id !== 'string' || typeof value.styleSet.name !== 'string' ||
      !Number.isSafeInteger(value.styleSet.version) || value.styleSet.version < 1 ||
      quote?.mode !== 'mock_quote' || quote.budgetTwd !== request.budgetTwd ||
      !Array.isArray(quote.items) || quote.items.length !== Object.keys(slotLabels).length) return null;
  const seen = new Set();
  let total = 0;
  for (const row of quote.items) {
    if (!Object.hasOwn(slotLabels, row?.slotId) || seen.has(row.slotId) ||
        typeof row.productId !== 'string' || typeof row.name !== 'string' ||
        !Number.isSafeInteger(row.unitPriceTwd) || row.unitPriceTwd <= 0 || row.quantity !== 1 ||
        row.unitPriceTwd !== row.subtotalTwd) return null;
    seen.add(row.slotId);
    total += row.subtotalTwd;
  }
  return total === quote.totalTwd && total <= request.budgetTwd && fitsCuration(quote.items, request) ? value : null;
}

export function moveCuration(result, input, slotId, dx, dz) {
  const furnitureQuote = { ...result.furnitureQuote, items: result.furnitureQuote.items.map(item => {
    if (item.slotId !== slotId) return item;
    const p = item.placement;
    return { ...item, placement: { ...p, x: p.x + dx, z: p.z + dz } };
  }) };
  const request = curationRequest({ ...input, budgetTwd: furnitureQuote.budgetTwd, wall: '自然搭配' });
  return readCuration({ ...result, furnitureQuote }, request);
}
