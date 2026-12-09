import { STYLE_PARTS } from './style-library.js';
import { adaptEditFurniture } from './edit-furniture-catalog.js';

function lookFunctions({ PARTS, STYLES, FURN, LOOKS }) {
  const AX_CURVE = { 圓弧: 1, 直線: -1 };
  const AX_NATURE = { 木: 1, 植物: 1, 編織: 1, 陶瓷: 1, 自然: 1, 黑鐵: -1, 水泥: -1, 玻璃: -1, 工業: -1 };
  const light = { day: .25, golden: 0, dusk: -.3 };
  const designX = (design) => {
    const values = PARTS.map(({ k, list }) => {
      const { c, p } = list[design[k]];
      const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
      const luminance = (.3 * r + .59 * g + .11 * b) / 255;
      return [clamp((r - b) / 90), (p - 2) * .6, clamp((luminance - .6) * 3)];
    });
    return STYLES[design.style].x.map((value, i) => .5 * value + .5 * values.reduce((sum, v) => sum + v[i], 0) / values.length);
  };
  const lookX = look => {
    const values = designX(look);
    values[2] = clamp(values[2] + light[look.light]);
    return values;
  };
  const lookItems = look => {
    const furniture = { ...STYLES[look.style].furn, ...look.furn };
    return [...PARTS.map(({ k, list }) => list[look[k]]), ...Object.values(furniture).filter(k => k && FURN[k]).map(k => FURN[k])];
  };
  const rawAxes = items => [AX_CURVE, AX_NATURE].map(axis => items.reduce((sum, item) =>
    sum + item.tags.reduce((score, tag) => score + (axis[tag] || 0), 0), 0) / Math.max(1, items.length));
  const lookAxes = LOOKS.map(look => rawAxes(lookItems(look)));
  const scale = [0, 1].map(i => 1 / Math.max(1e-6, ...lookAxes.map(v => Math.abs(v[i]))));
  const axesOf = items => rawAxes(items).map((value, i) => clamp(value * scale[i]));
  return { AX_CURVE, AX_NATURE, designX, lookX, lookItems, axesOf };
}

const clamp = value => Math.max(-1, Math.min(1, value));
const LOOK_CAMS = [
  { pos: [1.95, 1.45, 1.6], look: [-0.75, 0.7, -1.2], fov: 58 },
  { pos: [1.9, 1.35, 1.85], look: [-1.3, .7, -1.3], fov: 56 },
  { pos: [-0.2, 1.55, 1.95], look: [-0.45, 0.6, -1.6], fov: 60 },
];

/** Convert the API projection into the editor's synchronous catalogue and shared references. */
export function adaptCatalogDocument(document) {
  const { codes, lists, PARTS, LOOKS, LOOK_FURN, library, ...data } = document.editor;
  const listsByExport = Object.fromEntries(Object.entries(STYLE_PARTS).map(([key, name]) => [name, lists[key]]));
  const parts = PARTS.map(part => ({ ...part, list: lists[part.k] }));
  const partMap = Object.fromEntries(parts.map(part => [part.k, part]));
  const looks = LOOKS.map(look => {
    const furniture = LOOK_FURN[`${look.style}·${look.name}`];
    return furniture ? { ...look, furn: furniture } : look;
  });
  if (Object.keys(STYLE_PARTS).some(key => !partMap[key]?.list?.length) || !looks.length || !library?.items || !library.atlas) {
    throw new TypeError('Incomplete editor catalogue');
  }
  const catalogue = { ...Object.fromEntries(codes), ...data, ...listsByExport, PARTS: parts, PART: partMap, LOOKS: looks, LOOK_CAMS };
  Object.assign(catalogue, lookFunctions(catalogue));
  return { document, catalogue, library, furniture: adaptEditFurniture(document), revision: document.revision };
}
