// Rough room sizes for people who have no drawing, photo or measurements yet.
// Pure functions: the page offers three sizes and two shapes per room and stores the result in the same
// length / width fields (metres) that typed measurements use, so layout, 3D, drawings and estimates need no new input.
import { LIMITS } from './layout.js';

/** Floor area relative to the usual size of that kind of room. */
export const ROUGH_SIZES = { 小: 0.7, 中: 1, 大: 1.4 };
/** Length : width. */
export const ROUGH_SHAPES = { 方正: 1.15, 長形: 1.7 };

const PING_M2 = 3.3058;
const clamp = (value, [low, high]) => Math.max(low, Math.min(high, value));
const round1 = (value) => Math.round(value * 10) / 10;

/**
 * @param {[number, number]} usual the usual length and width of this kind of room, in metres
 * @param {keyof typeof ROUGH_SIZES} size
 * @param {keyof typeof ROUGH_SHAPES} shape
 * @returns {{w:number, d:number, ping:number}} w = 長, d = 寬 (metres, one decimal, inside the limits the 3D room accepts)
 */
export function roughRoomSize(usual, size = '中', shape = '方正') {
  if (!Object.hasOwn(ROUGH_SIZES, size)) throw new Error(`unknown size ${size}`);
  if (!Object.hasOwn(ROUGH_SHAPES, shape)) throw new Error(`unknown shape ${shape}`);
  const area = usual[0] * usual[1] * ROUGH_SIZES[size];
  const w = round1(clamp(Math.sqrt(area * ROUGH_SHAPES[shape]), LIMITS.w));
  const d = round1(clamp(area / w, LIMITS.d));
  return { w, d, ping: round1((w * d) / PING_M2) };
}
