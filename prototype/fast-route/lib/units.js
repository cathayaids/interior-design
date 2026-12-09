// Units for the furniture catalogue (catalog-schema-assessment.md 3.2, user decision 2026-12-02):
//   stored   whole millimetres (`*_mm` fields in the catalogue database, dimensionsMm in saved rooms)
//   runtime  metres (3D, layout, validate, HomeModel, RoomState positions)
//   shown    centimetres (formatted on screen only, never stored)
// Convert only where data crosses those lines (export for today's front end, the server reading the catalogue,
// writes into the catalogue), and always through these functions, so nothing rounds twice.

/** Whole millimetres → metres. Exact: mm / 1000 is the double nearest the decimal, so 987 → 0.987 and back. */
export function mmToM(mm) {
  if (!Number.isFinite(mm)) throw new TypeError(`mmToM: not a number: ${mm}`);
  return mm / 1000;
}

/**
 * Metres → whole millimetres, rounded half away from zero (so −0.0005 → −1, like +0.0005 → 1, and never −0).
 * For sizes and positions about to be stored; a value that is already whole millimetres comes back unchanged.
 */
export function mToMm(m) {
  if (!Number.isFinite(m)) throw new TypeError(`mToMm: not a number: ${m}`);
  const mm = Math.sign(m) * Math.round(Math.abs(m) * 1000);
  return mm === 0 ? 0 : mm;
}

/** Whole millimetres → centimetres for display: 2140 → "214", 987 → "98.7" (one decimal only when needed). */
export function formatCm(mm) {
  if (!Number.isFinite(mm)) throw new TypeError(`formatCm: not a number: ${mm}`);
  const tenths = Math.sign(mm) * Math.round(Math.abs(mm));   // whole mm = tenths of a centimetre
  const cm = Math.trunc(tenths / 10), rest = Math.abs(tenths % 10);
  return rest ? `${tenths < 0 && cm === 0 ? '-' : ''}${cm}.${rest}` : String(cm);
}

/** Is `v` a whole number of millimetres, as the catalogue stores (a guard for writes and imports)? */
export const isWholeMm = (v) => Number.isSafeInteger(v);
