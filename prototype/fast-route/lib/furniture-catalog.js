import { fitsCuration, slotLabels } from './curation.js';

export const furnitureCategories = { sofa: 'sofa', table: 'coffee_table', chair: 'armchair' };

export function isCatalogProduct(product) {
  return typeof product?.id === 'string' && typeof product.name === 'string' &&
    typeof product.variant === 'string' && Object.values(furnitureCategories).includes(product.category) &&
    Number.isSafeInteger(product.priceTwd) && product.priceTwd > 0 &&
    ['width', 'depth', 'height'].every(key =>
      Number.isSafeInteger(product.dimensionsMm?.[key]) && product.dimensionsMm[key] > 0);
}

export function catalogPlacement(product, slotId, anchor, otherPieces, request) {
  if (!anchor || !isCatalogProduct(product) || product.category !== furnitureCategories[slotId]) return null;
  const rotationDegrees = anchor.rotationDegrees ?? (slotId === 'chair' ? 270 : 90);
  const { width, depth, height } = product.dimensionsMm;
  const sideways = rotationDegrees % 180 !== 0;
  const placement = { x: anchor.x, z: anchor.z, height: height / 1000, rotationDegrees,
    sx: (sideways ? depth : width) / 1000, sz: (sideways ? width : depth) / 1000 };
  const reserved = [...request.reserved, ...otherPieces.map(p => ({
    x: p.x, z: p.z, width: p.sx, depth: p.sz,
  }))];
  if (!fitsCuration([{ placement }], { ...request, reserved })) return null;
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
