import { fitsCuration, slotLabels } from './curation.js';
import { halfExtents, isQuarter, normAngle, quarter } from './layout.js';
import { frameTurn } from './catalog-frame.js';
import { fitsRoomShell } from './room-shell.js';

export const furnitureCategories = { sofa: 'sofa', table: 'coffee_table', chair: 'armchair' };

export function isCatalogProduct(product) {
  return typeof product?.id === 'string' && typeof product.name === 'string' &&
    typeof product.variant === 'string' && Object.values(furnitureCategories).includes(product.category) &&
    Number.isSafeInteger(product.priceTwd) && product.priceTwd > 0 &&
    ['width', 'depth', 'height'].every(key =>
      Number.isSafeInteger(product.dimensionsMm?.[key]) && product.dimensionsMm[key] > 0);
}

/**
 * Where one product stands when it replaces the piece at `anchor`, or null when it cannot stand there.
 * A piece at a quarter turn follows the selection rule of a whole set (axis-aligned, clear of the reserved zones and of
 * `otherPieces`). A piece the homeowner turned to another angle keeps that angle: its turned outline must stay inside
 * the room and clear of the reserved zones; the other pieces, the door and the walkway are then checked by the
 * editor's collision test (replacementVerdict), which works on turned outlines.
 * `sx`/`sz` are the footprint for the nearest quarter turn, as the room layout expects; the angle is in rotationDegrees.
 */
/** The angle a product of this slot stands at when nothing says otherwise: the chair faces the sofa, the rest lie along the wall. */
const defaultAngle = slotId => (slotId === 'chair' ? 270 : 90);
/**
 * The angle (whole degrees, 0–359) a product takes over from the piece it replaces, as that piece stands in the room
 * layout. A product keeps its own angle. An illustrative piece is drawn facing the way a product does at its default
 * angle, so the turn the homeowner gave it is added to that.
 */
export function replacementAngle(slotId, piece) {
  const turned = Math.round((piece?.turn ?? 0) * 180 / Math.PI);
  return (((piece?.curated ? turned : defaultAngle(slotId) + turned) % 360) + 360) % 360;
}

/**
 * AD-102: the inverse of replacementAngle for a RoomState v2 placement. A trial product standing in for a piece goes
 * back to the illustrative piece facing the same way: the piece's rotationY (catalogue frame, see catalog-frame.js)
 * for a product at `productRotationY` (radians).
 */
export function pieceRotation(slotId, productRotationY) {
  const turned = (productRotationY ?? 0) - defaultAngle(slotId) * Math.PI / 180;
  return normAngle(turned + frameTurn(slotId));
}

/** The other way: the rotationY a trial product takes over from the piece at `pieceRotationY` (replacementAngle). */
export function productRotation(slotId, pieceRotationY) {
  return normAngle((pieceRotationY ?? 0) - frameTurn(slotId) + defaultAngle(slotId) * Math.PI / 180);
}

export function catalogPlacement(product, slotId, anchor, otherPieces, request) {
  if (!anchor || !isCatalogProduct(product) || product.category !== furnitureCategories[slotId]) return null;
  const rotationDegrees = anchor.rotationDegrees ?? defaultAngle(slotId);
  const turn = rotationDegrees * Math.PI / 180;
  const { width, depth, height } = product.dimensionsMm;
  const sideways = quarter(turn) % 2 === 1;
  const placement = { x: anchor.x, z: anchor.z, height: height / 1000, rotationDegrees,
    sx: (sideways ? depth : width) / 1000, sz: (sideways ? width : depth) / 1000 };
  if (isQuarter(turn)) {
    const reserved = [...request.reserved, ...otherPieces.map(p => ({
      x: p.x, z: p.z, width: p.sx, depth: p.sz,
    }))];
    if (!fitsCuration([{ placement }], { ...request, reserved })) return null;
  } else {
    const [hx, hz] = halfExtents({ ...placement, turn });
    const outline = { x: placement.x, z: placement.z, width: hx * 2, depth: hz * 2 };
    const touches = area => Math.abs(outline.x - area.x) < (outline.width + area.width) / 2
      && Math.abs(outline.z - area.z) < (outline.depth + area.depth) / 2;
    if (![placement.x, placement.z, hx, hz, placement.height].every(Number.isFinite) || !Number.isFinite(rotationDegrees)
        || !(placement.height > 0 && placement.height <= request.room.height)
        || Math.abs(placement.x) + hx > request.room.width / 2 + 1e-9 || Math.abs(placement.z) + hz > request.room.depth / 2 + 1e-9
        || (request.shell && !fitsRoomShell(request.shell, { ...placement, sx: outline.width, sz: outline.depth }))
        || request.reserved.some(touches)) return null;
  }
  return { slotId, productId: product.id, name: product.name, variant: product.variant,
    quantity: 1, unitPriceTwd: product.priceTwd, subtotalTwd: product.priceTwd, placement };
}

export function readCatalogChoices(choices) {
  if (!choices || typeof choices !== 'object' || Array.isArray(choices)) return {};
  return Object.fromEntries(Object.entries(choices).filter(([id, room]) =>
    /^(single|r\d{1,3})$/.test(id) && typeof room?.sizeKey === 'string' &&
    room.sizeKey.length < 40 && Array.isArray(room.rows) && room.rows.length <= 3
    && new Set(room.rows.map(row => row?.slotId)).size === room.rows.length
    && room.rows.every(row => Object.hasOwn(slotLabels, row?.slotId) && isCatalogProduct(row.product))));
}
