import { furnitureBounds } from '../prototype/fast-route/lib/layout.js';

const categories = ['sofa', 'coffee_table', 'armchair'];
const approvedAvailability = ['in_stock', 'made_to_order'];
const isText = value => typeof value === 'string' && value.trim() === value && value.length > 0;
const isPositive = value => Number.isFinite(value) && value > 0;
const isHttps = value => {
  if (!isText(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
};
const isTimestamp = value => {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return false;
  return new Date(value).toISOString() === value;
};

export function validateCatalog(catalog) {
  if (catalog?.version !== 1 || !Array.isArray(catalog.products)) {
    throw new Error('Expected a version 1 catalog with a products array');
  }
  const ids = new Set();
  const sellerSkus = new Set();
  for (const product of catalog.products) {
    const { id, sellerId, sku, name, variant, category, dimensionsMm, specUrl, image, styleTags, status, offer } = product ?? {};
    const sellerSku = JSON.stringify([sellerId, sku]);
    if (![id, sellerId, sku, name, variant].every(isText) || !categories.includes(category) ||
        !['draft', 'approved', 'retired'].includes(status) ||
        !['width', 'depth', 'height'].every(key =>
          Number.isSafeInteger(dimensionsMm?.[key]) && dimensionsMm[key] > 0) ||
        !Array.isArray(styleTags) || !styleTags.every(isText) ||
        !isHttps(specUrl) || !isHttps(image?.url) || typeof image.displayApproved !== 'boolean' ||
        (image.displayApproved && !isText(image.evidenceRef)) ||
        typeof offer?.saleApproved !== 'boolean' || (offer.saleApproved && (!isText(offer.evidenceRef) || !isHttps(offer.orderUrl))) ||
        !['in_stock', 'made_to_order', 'unavailable', 'unknown'].includes(offer.availability) ||
        !Array.isArray(offer.deliveryZones) || !offer.deliveryZones.every(isText) ||
        (offer.priceTwd !== null && (!Number.isSafeInteger(offer.priceTwd) || offer.priceTwd <= 0)) ||
        !isTimestamp(offer.checkedAt) || !isTimestamp(offer.validUntil) || offer.checkedAt >= offer.validUntil) {
      throw new Error('Invalid product record: ' + (id ?? '(missing id)'));
    }
    if (ids.has(id) || sellerSkus.has(sellerSku)) throw new Error('Duplicate product ID or seller SKU: ' + id);
    ids.add(id);
    sellerSkus.add(sellerSku);
  }
  return catalog;
}

// Slots are obstacle-free boxes supplied by the room planner, in metres with a floor-centre origin.
export function selectCandidates(catalog, { deliveryZone, slots, now = new Date().toISOString() }) {
  validateCatalog(catalog);
  if (!isText(deliveryZone) || !isTimestamp(now) || !Array.isArray(slots)) {
    throw new Error('Expected a delivery zone, UTC timestamp and slots array');
  }
  const available = catalog.products.filter(product => {
    const { offer } = product;
    return product.status === 'approved' && product.image.displayApproved &&
      offer.saleApproved && approvedAvailability.includes(offer.availability) && offer.priceTwd !== null &&
      offer.deliveryZones.includes(deliveryZone) && offer.checkedAt <= now && now < offer.validUntil;
  });
  return selectSlotCandidates(available.map(product => ({ ...product, priceTwd: product.offer.priceTwd })), slots);
}

export function selectSlotCandidates(products, slots) {
  const slotIds = new Set();
  return slots.map(slot => {
    const { id, category, x, z, width, depth, height } = slot ?? {};
    if (!isText(id) || slotIds.has(id) || !categories.includes(category) || ![x, z].every(Number.isFinite) ||
        ![width, depth, height].every(isPositive)) {
      throw new Error('Invalid or duplicate furniture slot: ' + (id ?? '(missing id)'));
    }
    slotIds.add(id);
    const candidates = products.filter(product => product.category === category)
      .flatMap(product => fittingOrientations(product, slot));
    return { slotId: id, category, candidates };
  });
}

function fittingOrientations(product, slot) {
  const { width, depth, height } = product.dimensionsMm;
  const heightM = height / 1000;
  if (heightM > slot.height) return [];
  return [0, 90, 180, 270].flatMap(rotationDegrees => {
    const sideways = rotationDegrees % 180 === 90;
    const placement = {
      x: slot.x, z: slot.z, sx: (sideways ? depth : width) / 1000, sz: (sideways ? width : depth) / 1000,
      height: heightM, rotationDegrees,
    };
    if (placement.sx > slot.width || placement.sz > slot.depth) return [];
    return [{
      productId: product.id,
      name: product.name,
      variant: product.variant,
      styleTags: [...product.styleTags],
      placement,
      priceTwd: product.priceTwd,
    }];
  });
}

// AI chooses only the offered ID and orientation per slot. Recheck against the current catalog.
export function resolveSelection(catalog, request, selections) {
  const slots = selectCandidates(catalog, request);
  const result = resolveSlotChoices(slots, selections);
  const products = new Map(catalog.products.map(product => [product.id, product]));
  const items = result.items.map(candidate => {
    const product = products.get(candidate.productId);
    return {
      ...candidate, sellerId: product.sellerId, sku: product.sku, dimensionsMm: { ...product.dimensionsMm },
      imageUrl: product.image.url, specUrl: product.specUrl, orderUrl: product.offer.orderUrl,
      availability: product.offer.availability, offerValidUntil: product.offer.validUntil,
    };
  });
  return { ...result, items };
}

export function resolveSlotChoices(slots, selections) {
  if (!Array.isArray(selections)) throw new Error('Expected a selections array');
  const choices = new Map();
  for (const selection of selections) {
    const { slotId, productId, rotationDegrees } = selection ?? {};
    if (choices.has(slotId)) throw new Error('Duplicate selection for slot: ' + slotId);
    const candidate = slots.find(slot => slot.slotId === slotId)?.candidates
      .find(item => item.productId === productId && item.placement.rotationDegrees === rotationDegrees);
    if (!candidate) throw new Error('Selection is not an eligible candidate: ' + slotId);
    choices.set(slotId, candidate);
  }
  const items = [...choices].map(([slotId, candidate]) => ({ slotId, ...candidate }));
  const footprints = items.map(item => furnitureBounds([item.placement]));
  for (const [index, footprint] of footprints.entries()) {
    const collisionIndex = footprints.findIndex((other, otherIndex) => otherIndex > index &&
      footprint.minX < other.maxX && footprint.maxX > other.minX &&
      footprint.minZ < other.maxZ && footprint.maxZ > other.minZ);
    if (collisionIndex >= 0) {
      throw new Error('Furniture overlaps: ' + items[index].slotId + ' and ' + items[collisionIndex].slotId);
    }
  }
  return { items, unfilledSlotIds: slots.filter(slot => !choices.has(slot.slotId)).map(slot => slot.slotId) };
}
