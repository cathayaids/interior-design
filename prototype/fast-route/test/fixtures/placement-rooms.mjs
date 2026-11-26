const deepFreeze = (value) => {
  for (const child of Object.values(value)) if (child && typeof child === 'object') deepFreeze(child);
  return Object.freeze(value);
};

export const access = (cm, shareable = false) => ({ cm, kind: 'access', shareable });
export const placement = (id, category, x, z, { w = 1, d = 0.6, h = 1, y, turn, item = {}, variant, mechanism } = {}) => ({
  id, x, z, y, turn, variant, mechanism,
  item: { id: `sample:${id}`, category, size: { w: w * 100, d: d * 100, h: h * 100 }, sizeSource: 'measured', ...item },
});

export const baseline = deepFreeze({
  bufferCm: 2,
  version: 'fixture-r1',
  categories: {
    rug: { overlap: 'underlay' },
    chair: { overlap: 'tuck-under' },
    dtable: { supportsTuckUnder: true },
    'hinged-wardrobe': { publication: 'frozen',
      clearance: { front: access(60) }, clearanceSource: 'written',
      source: { kind: 'internal', reference: 'Synthetic acceptance case only' } },
    dchair: { publication: 'frozen', overlap: 'tuck-under', clearance: { front: access(75, true) }, clearanceSource: 'written',
      source: { kind: 'internal', reference: 'Synthetic acceptance case only' } },
  },
});

const room = { bounds: { x: 0, z: 0, w: 5, d: 5, h: 3, source: 'measured' } };

export const fixtureRooms = deepFreeze([
  { id: 'wardrobe-gap-50', geometry: room, requiredIds: ['wardrobe', 'bed'], placements: [
    placement('wardrobe', 'hinged-wardrobe', 0, 0, { h: 2 }),
    placement('bed', 'bed', 0, 1.1),
  ] },
  { id: 'wardrobe-gap-58', geometry: room, requiredIds: ['wardrobe'], placements: [
    placement('wardrobe', 'hinged-wardrobe', 0, 0, { h: 2 }),
    placement('bed', 'bed', 0, 1.18),
  ] },
  { id: 'dining-walkway', geometry: {
    ...room, zones: [{ id: 'aisle-a', kind: 'aisle', x: 0, z: 0.7, w: 1, d: 0.5, y: 0, h: 2, source: 'measured' }],
  }, requiredIds: ['chair'], placements: [placement('chair', 'dchair', 0, 0)] },
  { id: 'unavailable-wall-span', requiredIds: ['cabinet'], geometry: {
    ...room, walls: [{ id: 'wall-a', segment: [[-0.3, -0.3], [0.3, -0.3]], y: 0, h: 3 }],
  }, placements: [placement('cabinet', 'cabinet', 0, 0, { h: 2, item: { wall: 'require' } })] },
  { id: 'aisle-width-58', geometry: { ...room, measurements: {
    aisleWidths: [{ aisleId: 'main-walkway', widthCm: 58, source: 'measured' }],
  } }, placements: [] },
  { id: 'door-bed-gap-90', geometry: { ...room, measurements: {
    doorBedGaps: [{ doorId: 'bedroom-door', bedId: 'bed', gapCm: 90, source: 'measured' }],
  } }, placements: [placement('bed', 'bed', 0, 0)] },
  { id: 'layers', geometry: room, requiredIds: ['sofa', 'table'], placements: [
    placement('rug', 'rug', -1.4, -1.6, { h: 0.03 }),
    placement('sofa', 'sofa', -1.4, -1.6),
    placement('chair', 'chair', 1.4, 1.5, { w: 0.5, d: 0.5 }),
    placement('table', 'dtable', 1.4, 1.5, { w: 1.4, d: 1.2, h: 0.75 }),
    placement('cabinet', 'cabinet', 0, 0, { h: 1.3 }),
    placement('art', 'decor', 0, 0, { h: 0.35, y: 1.45, item: { wall: 'mounted' } }),
  ] },
]);
