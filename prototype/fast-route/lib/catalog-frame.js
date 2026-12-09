// AD-069: one frame for furniture outside the drawing code. In the catalogue and the placement engine every piece faces
// +z and w is its front width, d its depth front to back (AD-045 §3, the same as every normalised model).
//
// layout.js draws eight program pieces backed against the left wall with their front towards +x and no `ry`. Its boxes
// give sx × sz along the room axes and `ry` turns the drawing. This module is the only place that converts between
// the two frames; the drawing itself is unchanged.
export const FRONT_PLUS_X = Object.freeze(['bed', 'sofa', 'desk', 'counter', 'upper', 'fridge', 'vanity', 'toilet']);
const sideways = new Set(FRONT_PLUS_X);
const QUARTER = Math.PI / 2;
const oddQuarter = (turn) => Math.abs(Math.round(turn / QUARTER)) % 2 === 1;

/** Turn (radians about +Y, the editor's convention) that takes the catalogue frame to the layout's unturned drawing. */
export const frameTurn = (key) => (sideways.has(key) ? QUARTER : 0);

/** Catalogue footprint { w, d } of a size measured in the layout's unturned frame (w along x, d along z). */
export function catalogueFootprint(key, { w, d }) {
  return sideways.has(key) ? { w: d, d: w } : { w, d };
}

/**
 * The engine's placement fields for a layout box { x, z, sx, sz, ry? } in metres: position, the turn that takes the
 * catalogue frame (front +z) to the room, and the footprint in the catalogue frame. Layout boxes are axis-aligned, so
 * `ry` must be a whole number of quarter turns (the armchair's slant is drawing only, not in its box).
 */
export function placementFromLayout(key, { x, z, sx, sz, ry }) {
  const own = Number(ry) || 0;
  if (Math.abs(own / QUARTER - Math.round(own / QUARTER)) > 1e-9) throw new RangeError(`${key}: layout ry must be quarter turns`);
  const turn = own + frameTurn(key);
  return { x, z, turn, size: oddQuarter(turn) ? { w: sz, d: sx } : { w: sx, d: sz } };
}
