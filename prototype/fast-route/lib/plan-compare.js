// #235 對照原圖: lays the uploaded plan under the home's top-down plan, says what the reading found and where the model
// and the drawing disagree. Pure functions: numbers and plain records, no DOM.
import { signedArea } from './home-model.js';
import { MASTER_BATH } from './plan.js';
import { DEED_INDOOR, PING } from './quick-plan.js';

/** The share a room's model area may differ from the size read off the drawing before it is flagged. */
export const AREA_TOLERANCE = 0.15;
const tenth = value => Math.round(value * 10) / 10;

/**
 * Where the uploaded image sits in the home's metres: the reader traced it on a canvas the image's shape, 1000 units
 * on its long side, and the scale says how many metres a canvas unit is. Null for a home not read from an image (a
 * template, a brief), so the comparison is never offered there.
 */
export function sourceImageFrame(home) {
  const box = home?.source?.kind === 'plan' ? home.source.imageBox : null;
  const {a, b, metres} = home?.scale ?? {};
  const units = Array.isArray(a) && Array.isArray(b) ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
  if (!(box?.width > 0 && box?.height > 0 && metres > 0 && units > 0)) return null;
  const factor = metres / units;
  return {x:0, z:0, width:box.width * factor, height:box.height * factor};
}

/**
 * 「讀到：N 房 N 廳 N 衛，權狀 X 坪／室內 Y 坪」 as parts, each with where it came from: `plan` (read off the drawing),
 * `owner` (typed or confirmed by the owner) or `estimate` (暫估). `spaces` are the project's rooms, `size` the home's
 * total ({ping, source, basis}) or undefined, `measuredPing` the model's floor area in 坪
 * (an indoor total worked out from the drawing's scale: nothing printed, so 暫估) for a plan with no total.
 */
export function readSummary(spaces, size, measuredPing = null) {
  const read = spaces.filter(space => space.kind !== '走道');
  const from = space => space.source === 'plan' && !space.roomChosenByOwner ? 'plan' : 'owner';
  const count = (rooms, label) => ({label, n:rooms.length, source:rooms.some(space => from(space) === 'owner') ? 'owner' : 'plan'});
  const baths = read.filter(space => space.kind === '衛浴');
  const masters = baths.filter(space => MASTER_BATH.test(space.name)).length;
  const total = size?.ping > 0 ? size : measuredPing > 0 ? {ping:measuredPing, source:'measured'} : null;
  const source = {printed:'plan', confirmed:'owner'}[total?.source] ?? 'estimate';
  const deed = total?.basis === 'deed';
  return {
    counts:[count(read.filter(space => space.kind === '臥室'), '房'), count(read.filter(space => ['客廳', '餐廳'].includes(space.kind)), '廳'),
      count(baths, '衛')],
    baths:masters && baths.length > 1 ? {master:masters, guest:baths.length - masters} : null,
    deed:total && {ping:deed ? total.ping : tenth(total.ping / DEED_INDOOR), source:deed ? source : 'estimate'},
    indoor:total && {ping:deed ? tenth(total.ping * DEED_INDOOR) : total.ping, source:deed ? 'estimate' : source},
  };
}

/**
 * The rooms where the model and the drawing disagree: a room read off the plan that the model has no outline for
 * (`missing`), or one whose outline differs from the size read off the drawing by more than AREA_TOLERANCE (`area`,
 * both in 坪, `from` says whether that size is the drawing's or one the owner typed). Rooms the owner added by hand are not on the drawing and are never flagged.
 */
export function planMismatches(home, spaces) {
  const outlines = new Map((home?.rooms ?? []).filter(room => room.polygon?.length >= 3).map(room => [room.id, room.polygon]));
  return spaces.filter(space => space.source === 'plan' && space.kind !== '走道').flatMap(space => {
    const polygon = outlines.get(space.id);
    if (!polygon) return [{id:space.id, name:space.name, kind:'missing'}];
    const read = Number(space.w) * Number(space.d), model = Math.abs(signedArea(polygon));
    if (!(read > 0) || Math.abs(model - read) / read <= AREA_TOLERANCE) return [];
    // A size the owner typed (kept over a new read) is theirs, not the drawing's.
    const typed = ['w', 'd'].some(field => space.manualDimensions?.has?.(field));
    return [{id:space.id, name:space.name, kind:'area', read:tenth(read / PING), model:tenth(model / PING), from:typed ? 'owner' : 'plan'}];
  });
}
