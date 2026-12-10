// Styled dollhouse of the accepted HomeModel. The plan stays in world metres so a shared partition is drawn
// once, with the same openings as the plan and room views. Each room wears its own look: the floor and wall
// materials of its style and the same furniture the single-room view builds (scene.js), so the whole home and
// a room read as one design. Walls are cut at a real height so the rooms stay visible from above.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slabGeometry } from './home-shell.js';
import { STYLES } from './taste.js';
import { roomLayout } from './layout.js';
import { fitToShape, shapePieces } from './home-model.js';
import { buildScene, loadHomeAssets, assetNames, catalogModelNames, proceduralSurface } from './scene.js';
import { finishRoughness } from './style-palettes.js';
import { createPainter, isSurface } from './materials3d.js';
import { createModelLibrary } from './model-library.js';
import { COVER_ASPECT, fitHomeOverview, renderSceneCover, scheduleSceneCover } from './scene-cover.js';
import { TALL_HEIGHT, tagCut, createCutaway, outwardNormal, buildRoomDecor } from './home-cutaway.js';
export { fitHomeOverview } from './scene-cover.js';

/** Walls are drawn at true scale and cut here (metres), so furniture and rooms stay visible from above. */
export const CUT_HEIGHT = 1.1;
const FLOOR_DEPTH = 0.10;
const CAP_DEPTH = 0.012;
const SPAN_EPSILON = 1e-7;
const WALL_TILE = 1.6;
const SUN_DIRECTION = new T.Vector3(-0.45, 1, 0.35);
const BASE_MARGIN = 0.32;   // the floor slab the home stands on reaches this far past the outer walls (metres)
const BASE_DEPTH = 0.22;

/**
 * #184 light presets for the whole home. The sun keeps the day framing (fitHomeViewport uses SUN_DIRECTION); a preset
 * only changes colour, strength and direction of the light, the environment, and whether the rooms' lamps are on.
 */
export const HOME_LIGHTS = {
  day: {label:'白天', sun:'#fff1dc', sunPower:3.1, dir:[-0.55, 1, 0.42], sky:'#f6f2ea', ground:'#a39582', hemi:0.42, env:0.42,
    exposure:1.0, lamps:0, clear:null},
  evening: {label:'傍晚', sun:'#ffb47a', sunPower:2.3, dir:[1.25, 0.62, 0.35], sky:'#f3d6bb', ground:'#6a5948', hemi:0.32, env:0.28,
    exposure:1.02, lamps:0.55, clear:null},
  night: {label:'夜晚', sun:'#9db4e6', sunPower:0.32, dir:[0.45, 1, 0.6], sky:'#40507a', ground:'#1d1a17', hemi:0.3, env:0.1,
    exposure:1.12, lamps:1, clear:'#22262e'},
};

/** Room kind from its type or name: decides the floor finish when the owner has not picked one. */
export function floorKind(room) {
  const text = `${room.type ?? ''} ${room.name ?? ''}`;
  if (/衛|浴|廁/.test(text)) return 'bath';
  if (/廚/.test(text)) return 'kitchen';
  if (/陽台|露台|陽臺/.test(text)) return 'balcony';
  return 'room';
}
const TILE_TINT = {bath:'#e6e2dc', kitchen:'#ece6dc', balcony:'#cfc8bd'};
/** AESTHETIC-BAR palette: walls warm off-white, not grey. A pale, near-neutral style wall turns into WARM_WHITE. */
const WARM_WHITE = '#f3eee6';
function warmWall(tint) {
  const hsl = tint.getHSL({});
  return hsl.l > 0.78 && hsl.s < 0.35 ? new T.Color(WARM_WHITE).lerp(tint, 0.25) : tint;
}
/** Wood floors a touch richer (mid oak) in the whole-home view, multiplied over the style's scan or planks. */
const FLOOR_WARMTH = '#ecd5b6';

function wallParts(length, height, openings) {
  const cuts = openings.map(opening => ({
    opening,
    start: Math.max(0, opening.offset - opening.width / 2),
    end: Math.min(length, opening.offset + opening.width / 2),
    sill: Math.max(0, opening.sill ?? 0),
    head: Math.min(height, (opening.sill ?? 0) + opening.height),
  })).filter(cut => cut.end - cut.start > SPAN_EPSILON && cut.head - cut.sill > SPAN_EPSILON)
    .sort((a, b) => a.start - b.start);

  const parts = [];
  const add = (start, end, bottom, top) => {
    if (end - start > SPAN_EPSILON && top - bottom > SPAN_EPSILON) parts.push({start, end, bottom, top});
  };
  let cursor = 0;
  for (const cut of cuts) {
    const start = Math.max(cursor, cut.start);
    add(cursor, start, 0, height);
    add(start, cut.end, 0, cut.sill);
    add(start, cut.end, cut.head, height);
    cursor = Math.max(cursor, cut.end);
  }
  add(cursor, length, 0, height);
  return {parts, cuts};
}

const color = (value, fallback) => new T.Color(value ?? fallback);
const matte = value => new T.MeshStandardMaterial({color: value, roughness: 0.87});
/** Planks, tiles or plaster painted in `tint` (a T.Color): the floor and walls before their scans arrive. */
const drawnSurface = (kind, tint) => new T.MeshStandardMaterial({...proceduralSurface(kind), color: tint});

/** Box whose UVs are in metres / tile, so a wall texture keeps its real scale on every face. */
function worldBox(w, h, d, tile = WALL_TILE) {
  const g = new T.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [su, sv] = ax > 0.5 ? [d, h] : ay > 0.5 ? [w, d] : [w, h];
    uv.setXY(i, uv.getX(i) * su / tile, uv.getY(i) * sv / tile);
  }
  return g;
}

/** One partition, with a separate material on each room face. Local -Z faces the left room. */
function wallGeometry(parts, thickness) {
  const boxes = parts.map(({start, end, bottom, top}) =>
    worldBox(end - start, top - bottom, thickness).translate((start + end) / 2, (bottom + top) / 2, 0));
  const geometry = mergeGeometries(boxes);
  const indices = geometry.getIndex().array;
  const ordered = new indices.constructor(indices.length);
  let offset = 0, leftCount = 0, rightOffset = indices.length - boxes.length * 6;
  for (const box of boxes) {
    const rightFace = box.groups[4]; // BoxGeometry lists +Z before -Z.
    const start = offset + rightFace.start, end = start + rightFace.count;
    ordered.set(indices.subarray(offset, start), leftCount);
    leftCount += rightFace.start;
    const next = offset + box.index.count;
    ordered.set(indices.subarray(end, next), leftCount);
    leftCount += next - end;
    ordered.set(indices.subarray(start, end), rightOffset);
    rightOffset += rightFace.count;
    offset = next;
    box.dispose();
  }
  indices.set(ordered);
  geometry.addGroup(0, leftCount, 0);
  geometry.addGroup(leftCount, indices.length - leftCount, 1);
  return geometry;
}

/**
 * A scanned material from loadAssets(look), tinted so its average colour matches `tint` (same rule as scene.js).
 * Returns null when the assets do not carry it, so the caller keeps a plain colour.
 */
function scanned(assets, name, tint, extra = {}) {
  const texture = name && assets?.tex?.[name];
  if (!texture) return null;
  const c = new T.Color('#ffffff');
  const mean = assets.mean?.[name];
  if (tint && mean) {
    const want = new T.Color(tint), have = new T.Color(mean);
    c.setRGB(Math.min(2.2, want.r / Math.max(have.r, 0.02)), Math.min(2.2, want.g / Math.max(have.g, 0.02)), Math.min(2.2, want.b / Math.max(have.b, 0.02)));
  }
  // Without its roughness map (phones) a finish takes its table constant, as in scene.js.
  return new T.MeshStandardMaterial({map: texture.diff, normalMap: texture.nor, roughnessMap: texture.rough,
    roughness: texture.rough ? 1 : finishRoughness(name) ?? 1, color: c, ...extra});
}

/** `polygon` ([x, z] corners) moved `d` metres inwards along each edge, mitred at the corners. */
export function insetPolygon(polygon, d) {
  const n = polygon.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const [x0, z0] = polygon[i], [x1, z1] = polygon[(i + 1) % n]; area += x0 * z1 - x1 * z0; }
  const side = area > 0 ? 1 : -1;
  const normal = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l * side, dx / l * side]; };
  return polygon.map((p, i) => {
    const na = normal(polygon[(i + n - 1) % n], p), nb = normal(p, polygon[(i + 1) % n]);
    const k = d / Math.max(0.2, 1 + na[0] * nb[0] + na[1] * nb[1]);
    return [p[0] + (na[0] + nb[0]) * k, p[1] + (na[1] + nb[1]) * k];
  });
}

/** A flat ring on the floor between two insets of the room's outline. */
function floorBand(polygon, from, to, material) {
  const shape = new T.Shape(insetPolygon(polygon, from).map(([x, z]) => new T.Vector2(x, -z)));
  shape.holes.push(new T.Path(insetPolygon(polygon, to).map(([x, z]) => new T.Vector2(x, -z))));
  const mesh = new T.Mesh(new T.ShapeGeometry(shape, 1).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 2;
  return mesh;
}

/** The chosen room's outline: an ink band just inside the walls with a paper edge, so it reads on light and dark floors alike. */
function selectionOutline(room, materials) {
  const xs = room.polygon.map(([x]) => x), zs = room.polygon.map(([, z]) => z);
  const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  // Inset past the wall's half thickness so the band reads as one clean ring on the floor, not dark slivers at the wall foot.
  const band = Math.min(0.1, span * 0.06), edge = Math.min(0.18, span * 0.1);
  const outline = new T.Group();
  outline.add(floorBand(room.polygon, edge, edge + band, materials.ink));
  outline.add(floorBand(room.polygon, edge + band, edge + band + 0.035, materials.paper));
  return outline;
}

const overviewPieces = {
  bed:[.55,'sofa'], sofa:[.75,'sofa'], chair:[.7,'chairFabric'],
  table:[.46,'woodAccent'], dtable:[.75,'woodAccent'], dchair:[.55,'chairFabric'],
  desk:[.75,'woodAccent'], sideboard:[.5,'cabinet'], cabinet:[1.85,'cabinet'],
  counter:[.9,'cabinet'], island:[.9,'cabinet'], fridge:[1.7,'metal'],
  vanity:[.85,'cabinet'], toilet:[.55,'wall'], shower:[.1,'accent'],
  petPerch:[.86,'cabinet'], storageWall:[1.85,'cabinet'],
  wardrobe:[2.01,'cabinet'], tvunit:[.48,'cabinet'], bookshelf:[2.02,'cabinet'],
};

// Lamp shades and bulbs glow with the lamps (setLamps); a little by day so a shade still reads as fabric with light behind it.
const GLOW_DAY = 0.12, GLOW_NIGHT = 1.25, SHADE_GLOW = '#ffc07a';
const GLOWS = /^(lamp|night|pendant)/;
/**
 * The one hanging piece the whole-home view keeps: the dining pendant over its table. The kitchen's upper run stays out:
 * above walls cut at 1.1 m it floats as a white block that hides the room behind it.
 */
const keepHanging = (key, room) => key === 'pendant' && room.type === '餐廳';
/** #184 cutaway: the kitchen's wall cabinets come along hidden; the room's decor hangs them on a full-height wall. */
const isUpper = (key, item) => /^upper(:|$)/.test(key) || item.t === 'upper';
const underHung = part => { for (let p = part; p; p = p.parent) if (p.userData.hung) return true; return false; };

/** A material's look, so code-built pieces that made their own copy of the same finish share one draw call. */
function finishKey(material) {
  if (material.type !== 'MeshStandardMaterial') return material.uuid;
  const m = material, hex = c => c ? c.getHexString() : '-', id = t => t?.uuid ?? '-';
  return [m.type, hex(m.color), m.roughness, m.metalness, hex(m.emissive), m.emissiveIntensity, m.transparent, m.opacity,
    m.side, m.vertexColors, m.depthWrite, m.alphaTest, m.envMapIntensity, m.bumpScale, m.userData.glow ?? '-',
    id(m.map), id(m.normalMap), id(m.roughnessMap), id(m.bumpMap), id(m.emissiveMap), id(m.metalnessMap), id(m.aoMap)].join('|');
}
/** The attribute layout a merge needs to match (names, sizes and an index or not); null when it cannot merge. */
function layoutKey(geometry) {
  if (Object.keys(geometry.morphAttributes).length) return null;
  return Object.keys(geometry.attributes).sort().map(name => `${name}:${geometry.attributes[name].itemSize}`).join(',')
    + (geometry.index ? ':i' : ':n');
}
/** A plain float copy of a geometry: scanned models keep quantised or interleaved attributes that cannot take a bake. */
function floatGeometry(geometry) {
  const copy = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const {count, itemSize} = attribute, array = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) array[i * itemSize + k] = attribute.getComponent(i, k);
    copy.setAttribute(name, new T.BufferAttribute(array, itemSize));
  }
  if (geometry.index) copy.setIndex(geometry.index.clone());
  return copy;
}

/**
 * tech-plan §draw calls: bake a furnished room's static meshes into one mesh per finish (and shadow flags). The
 * originals stay in place but hidden, so picking a room, the lamps' glow and release() work on them as before.
 * Returns the merged meshes (the caller frees their geometry).
 */
function mergeRoom(group, accept = () => true) {
  group.updateMatrixWorld(true);
  const toGroup = new T.Matrix4().copy(group.matrixWorld).invert(), relative = new T.Matrix4();
  const buckets = new Map();
  group.traverse(part => {
    if (!part.isMesh || part.isInstancedMesh || part.isSkinnedMesh || Array.isArray(part.material) || !part.visible || !accept(part)) return;
    const layout = layoutKey(part.geometry);
    if (!layout) return;
    relative.multiplyMatrices(toGroup, part.matrixWorld);
    if (relative.determinant() <= 0) return;
    const key = `${finishKey(part.material)}#${layout}#${part.castShadow}${part.receiveShadow}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({part, matrix: relative.clone()});
  });
  const merged = [];
  for (const parts of buckets.values()) {
    if (parts.length < 2) continue;
    const geometries = parts.map(({part, matrix}) => floatGeometry(part.geometry).applyMatrix4(matrix));
    const geometry = mergeGeometries(geometries, false);
    for (const g of geometries) g.dispose();
    if (!geometry) continue;
    const mesh = new T.Mesh(geometry, parts[0].part.material);
    mesh.castShadow = parts[0].part.castShadow;
    mesh.receiveShadow = parts[0].part.receiveShadow;
    mesh.name = 'merged';
    mesh.raycast = () => {};
    for (const {part} of parts) part.visible = false;
    group.add(mesh);
    merged.push(mesh);
  }
  return merged;
}

/** A soft round falloff (warm centre to clear edge) for the floor light pools; data, so no canvas is needed. */
function poolTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
    const a = r >= 1 ? 0 : Math.pow(1 - r, 1.8) * (0.55 + 0.45 * Math.cos(Math.min(1, r) * Math.PI / 2));
    data.set([255, 255, 255, Math.round(255 * a)], (y * size + x) * 4);
  }
  const texture = new T.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The room's frame as a transform: a child at frame [x, z] lands where fromFrame puts it. */
function frameGroup(frame = {}) {
  const group = new T.Group();
  group.position.set(frame.origin?.[0] ?? 0, 0, frame.origin?.[1] ?? 0);
  group.rotation.y = frame.rotation ?? 0;
  if (frame.mirror) group.scale.x = -1;
  return group;
}

/** Simple style-coloured blocks: the fallback when the room's furniture cannot be built. */
function furnishWithBlocks(group, pieces, excluded, look) {
  for (const piece of pieces) {
    const type = piece.key.split(':')[0];
    const definition = overviewPieces[type];
    if (!definition || excluded.has(piece.key) || piece.hanging) continue;
    const height = piece.h ?? definition[0];
    const quarter = Math.abs(Math.round(piece.turn / (Math.PI / 2))) % 2;
    const sizes = quarter ? [piece.sz,piece.sx] : [piece.sx,piece.sz];
    const block = new T.Mesh(new T.BoxGeometry(sizes[0], height, sizes[1]), matte(color(look[definition[1]], STYLES.muji.cabinet)));
    block.position.set(piece.x, height / 2, piece.z);
    block.rotation.y = piece.turn;
    block.castShadow = block.receiveShadow = true;
    block.name = piece.key;
    group.add(block);
  }
}

/**
 * Furnish one room with the single-room view's own pieces (scene.js buildScene): the same models, fabrics and
 * woods as that room in 3D. Only floor pieces are kept; hanging lamps, wall art and the room's own shell stay out.
 * Returns {group, release} where release() frees what the build made, or null when the room has no shape.
 */
/**
 * AESTHETIC-BAR palette for the whole-home view only: one or two muted accents per room on its textiles (sofa, duvet,
 * cushions and throw, rug), IKEA warm Scandinavian. The single-room view keeps the style's own colours.
 */
const TEXTILES = {
  客廳: [{sofa:'#8f9b80', accent:'#c0714f', rug:'#c4ab86', chairFabric:'#c9a26b'}, {sofa:'#b8785b', accent:'#7f909e', rug:'#c9b694', chairFabric:'#a9b39a'}],
  臥室: [{bed:'#9eafbd', accent:'#c8955a', rug:'#c2ae90'}, {bed:'#a9b397', accent:'#b9704f', rug:'#c6b293'},
    {bed:'#d4b68c', accent:'#7d93a4', rug:'#bfae95'}, {bed:'#c9a59b', accent:'#8e9a7f', rug:'#c5b498'}],
  書房: [{accent:'#c8955a', rug:'#c0ae92'}],
  餐廳: [{accent:'#8f9b80'}],
};
/** The n-th room of a type gets the n-th textile set, so a home's bedrooms differ and keep their colours on every load. */
function textileLook(look, room, order = 0) {
  const choices = TEXTILES[room.type];
  if (!choices || !look) return look;
  return {...look, ...choices[order % choices.length]};
}

function furnishRoom(room, size, look, assets, materials, request) {
  if (!size?.shape || size.shape.roomId !== room.id) return null;
  const geometry = roomLayout({...size, dress: true});
  const excluded = new Set(fitToShape(size, geometry).map(issue => issue.key));
  const group = frameGroup(size.shape.frame);
  group.name = `furniture:${room.id}`;
  group.userData.roomId = room.id;
  let built = null;
  let painter = null;
  const surfaces = new Map();
  const moved = [];
  let merged = [];
  try {
    const targets = Object.keys(materials ?? {});
    built = buildScene(look, {size, geometry, assets, furnitureOnly: !targets.some(isSurface)});
    if (targets.length) {
      painter = createPainter({request});
      painter.set(built, materials);
      // Reuse the room view's grouped wall and floor treatments on the overview shell.
      for (const target of targets.filter(isSurface)) {
        for (const {mesh, i} of painter.slotsFor(built, target)) {
          const surface = i === null ? mesh.userData.surface : mesh.userData.faceSurfaces[i];
          if (surface?.startsWith('floor:') || /^wall:[^:]+:(left|right)$/.test(surface ?? '')) {
            surfaces.set(surface, i === null ? mesh.material : mesh.material[i]);
          }
        }
      }
    }
    for (const [key, pivot] of built.pieces) {
      const item = pivot.userData.item ?? {};
      const upper = item.hanging && isUpper(key, item);
      if (excluded.has(key) || item.wall || item.hidden || (item.hanging && !keepHanging(key, room) && !upper)) continue;
      if (upper) { pivot.userData.hung = true; pivot.visible = false; }
      moved.push(pivot);
    }
    for (const pivot of moved) dressPivot(pivot);
    for (const pivot of moved) group.add(pivot);
    merged = mergeRoom(group, part => !underHung(part));
  } catch {
    for (const mesh of merged) { group.remove(mesh); mesh.geometry.dispose(); }
    merged = [];
    painter?.dispose();
    painter = null;
    surfaces.clear();
    for (const pivot of moved) built?.scene.add(pivot);
    built?.dispose();
    built = null;
    moved.length = 0;
    group.clear();
    furnishWithBlocks(group, shapePieces(geometry), excluded, look);
  }
  const release = () => {
    for (const mesh of merged) { group.remove(mesh); mesh.geometry.dispose(); }
    merged = [];
    painter?.dispose();
    if (built) {
      // Hand the pieces back to their build so its own dispose frees exactly what it made, once.
      for (const pivot of moved) built.scene.add(pivot);
      built.dispose();
      built = null;
    } else {
      group.traverse(part => { part.geometry?.dispose(); part.material?.dispose?.(); });
    }
    group.clear();
  };
  return {group, release, surfaces};
}

/**
 * Ready one room piece for the whole home: its own point lights go (the home lights each room once, and pools of
 * light on the floor stand in for the lamps), its shades and bulbs are tagged to glow with setLamps, a pendant gets a
 * bulb under its shade.
 */
function dressPivot(pivot) {
  const lights = [];
  pivot.traverse(part => { if (part.isLight) lights.push(part); });
  for (const light of lights) { light.removeFromParent(); light.dispose?.(); }
  const key = pivot.userData.key ?? pivot.name;
  if (GLOWS.test(key)) {
    pivot.traverse(part => {
      if (!part.isMesh || part.userData.shared) return;
      for (const material of [part.material].flat()) if (material?.emissive && material.emissiveIntensity > 0) {
        material.userData.glow = material.userData.glow ?? material.emissiveIntensity;
        material.emissive.set(SHADE_GLOW);
        material.emissiveIntensity = GLOW_DAY;
      }
    });
  }
  if (key === 'pendant') {
    pivot.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(pivot);
    if (!box.isEmpty()) {
      const bulb = new T.Mesh(new T.SphereGeometry(0.07, 16, 10), new T.MeshStandardMaterial({color:'#fff6e6', emissive:'#ffcf8f', emissiveIntensity:GLOW_DAY, roughness:1}));
      bulb.material.userData.glow = 1;
      bulb.position.set(0, box.min.y + 0.05, 0);
      bulb.name = 'pendant:bulb';
      pivot.add(bulb);
    }
  }
}

/**
 * Build the scene without a renderer, so the geometry and pointer behaviour are independently testable.
 * `assetsForRoom(room)` provides scanned assets when available; without it the rooms use their
 * style colours and the hand-built furniture, which needs no download.
 */
export function buildHomeOverview(home, {
  selectedRoomId, selectableRoomIds, lookForRoom = () => STYLES.muji, sizeForRoom,
  materialsForRoom, assetsForRoom = () => null, requestRender,
} = {}) {
  const model = new T.Group();
  const rooms = new Map();
  const targets = [];
  // The chosen room gets an outline, never a fill: a tinted floor reads as a green floor.
  const selectionMaterials = {
    // A warm terracotta ring, not black ink: it marks the room without drawing a black outline into the model.
    ink: new T.MeshBasicMaterial({color: '#c4704c', opacity: 0.9, transparent: true, depthWrite: false}),
    paper: new T.MeshBasicMaterial({color: '#f6f4ef', opacity: 0.95, transparent: true, depthWrite: false}),
  };
  const selectables = selectableRoomIds == null ? null : new Set(selectableRoomIds);
  const storeys = new Map((home.storeys ?? []).map(storey => [storey.id, storey]));
  const defaultHeight = home.storeys?.[0]?.height ?? 2.8;
  let selected = null, disposed = false;

  const floorMaterial = ({room, look, assets, pieces}) => {
    const painted = pieces?.surfaces.get(`floor:${room.id}`);
    if (painted) return painted.clone();
    const tint = color(look.floor, STYLES.muji.floor);
    // A hallway shares the home's colour, a little lighter so it reads as passage.
    if (room.type === '走道') return drawnSurface(look.floorType, tint.lerp(new T.Color('#ffffff'), 0.3));
    // Kitchens, bathrooms and balconies get tiles, the way they are built, unless the owner chose a floor there.
    const kind = floorKind(room);
    if (kind !== 'room') {
      const tile = new T.MeshStandardMaterial({...proceduralSurface(kind === 'balcony' ? 'concrete' : 'tile'), color: new T.Color(TILE_TINT[kind])});
      tile.roughness = kind === 'bath' ? 0.35 : 0.5;
      return tile;
    }
    const wood = scanned(assets, look.floorTex, look.floor, {envMapIntensity: 0.6}) || drawnSurface(look.floorType, tint);
    if (!['tile', 'carpet', 'concrete'].includes(look.floorType)) wood.color.multiply(new T.Color(FLOOR_WARMTH));
    return wood;
  };
  const textileOrder = new Map(), seen = {};
  for (const room of home.rooms ?? []) textileOrder.set(room.id, (seen[room.type] = (seen[room.type] ?? -1) + 1));
  const renderPieces = ({room, size, look, assets, materials}) =>
    furnishRoom(room, size, textileLook(look, room, textileOrder.get(room.id)), assets, materials, requestRender);

  for (const room of home.rooms) {
    const look = lookForRoom(room) ?? STYLES.muji;
    const assets = assetsForRoom(room) ?? null;
    const selectable = room.type !== '走道' && (!selectables || selectables.has(room.id));
    const size = selectable ? sizeForRoom?.(room) : null;
    const view = {room, look, assets, size, materials: size ? materialsForRoom?.(room) : null, walls: []};
    view.pieces = size ? renderPieces(view) : null;
    const floor = new T.Mesh(slabGeometry(room.polygon, {depth: FLOOR_DEPTH}), floorMaterial(view));
    view.floor = floor;
    rooms.set(room.id, view);
    floor.name = `floor:${room.id}`;
    floor.receiveShadow = true;
    if (selectable) floor.userData.roomId = room.id;
    model.add(floor);
    targets.push(floor);
    if (!selectable) continue;
    if (view.pieces) model.add(view.pieces.group);

    // The floor stays its own colour. A line on the polygon edge would hide under the walls, so the band sits just inside.
    const highlight = selectionOutline(room, selectionMaterials);
    highlight.name = `selection:${room.id}`;
    highlight.position.y = 0.012;
    highlight.visible = false;
    model.add(highlight);
    view.highlight = highlight;
  }

  const openingsByWall = new Map();
  for (const opening of home.openings ?? []) {
    if (!openingsByWall.has(opening.wall)) openingsByWall.set(opening.wall, []);
    openingsByWall.get(opening.wall).push(opening);
  }
  const glass = new T.MeshPhysicalMaterial({color: '#c9dde3', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, envMapIntensity: 1.4});
  const threshold = matte('#947756');
  // The cut top of a wall reads as fresh plaster, not a drawn line: light, so the home does not look framed in ink.
  const capMaterial = matte(WARM_WHITE);
  const frameMaterial = new T.MeshStandardMaterial({color:'#f7f5f0', roughness:0.55});
  const sillMaterial = new T.MeshStandardMaterial({color:'#e9e4dc', roughness:0.6});
  const wallHeight = new Map(home.rooms.map(room => [room.id, room.ceiling ?? storeys.get(room.storey)?.height ?? defaultHeight]));
  const wallMaterials = new Map();
  const wallMaterial = (feel, assets) => {
    const key = [feel?.wall, feel?.wallTex, assets?.tex?.[feel?.wallTex]?.diff?.uuid].join('|');
    if (wallMaterials.has(key)) return wallMaterials.get(key);
    const tint = warmWall(color(feel?.wall, STYLES.muji.wall));
    const wallKind = feel?.wallType === 'tile' || feel?.wallType === 'concrete' ? feel.wallType : 'plaster';
    const material = scanned(assets, feel?.wallTex, '#' + tint.getHexString()) || drawnSurface(wallKind, tint);
    wallMaterials.set(key, material);
    return material;
  };
  const refreshWall = (wall) => {
    for (const material of wall.painted ?? []) material?.dispose();
    wall.painted = wall.rooms.map((room, index) =>
      room?.pieces?.surfaces.get(`wall:${wall.id}:${index ? 'right' : 'left'}`)?.clone());
    const [left, right] = wall.rooms.map((room, index) => wall.painted[index] ?? wallMaterial(room?.look, room?.assets));
    wall.solid.material = left === right ? left : [left, right];
  };

  const roomsById = new Map(home.rooms.map(room => [room.id, room]));
  const cutWalls = new Map();   // room id → its full-height outer walls, for the decor that hangs on them
  const tallSolids = [];
  for (const wall of home.walls ?? []) {
    const [x, z] = wall.a;
    const dx = wall.b[0] - x, dz = wall.b[1] - z;
    const length = Math.hypot(dx, dz);
    if (length <= SPAN_EPSILON) continue;
    const fullHeight = wall.height ?? (Math.max(wallHeight.get(wall.left) ?? 0, wallHeight.get(wall.right) ?? 0) || defaultHeight);
    // #184 cutaway: an outer wall is built at full height and lowers when it faces the camera (setView). Partitions
    // stay cut: standing tall between small rooms they would hide them from the overview's angle.
    const outside = outwardNormal(wall, roomsById);
    const cutaway = outside && floorKind(roomsById.get(wall.left ?? wall.right)) !== 'balcony' && fullHeight > CUT_HEIGHT + 0.2;
    const height = cutaway ? Math.min(fullHeight, TALL_HEIGHT) : Math.min(fullHeight, CUT_HEIGHT);
    const [nx, nz] = cutaway ? outside : [0, 0];
    const tag = (geometry, depth = 0) => tagCut(geometry, nx, nz, cutaway ? height : 0, depth);
    const {parts, cuts} = wallParts(length, height, openingsByWall.get(wall.id) ?? []);
    if (cutaway) {
      const info = {a: wall.a, u: [dx / length, dz / length], n: outside, length, thickness: wall.thickness, tall: height,
        cuts: cuts.map(({start, end, sill, head}) => ({start, end, sill, head}))};
      for (const id of new Set([wall.left, wall.right])) if (id) { if (!cutWalls.has(id)) cutWalls.set(id, []); cutWalls.get(id).push(info); }
    }
    const leftId = wall.left ?? wall.right;
    const rightId = wall.right ?? wall.left;
    const wallGroup = new T.Group();
    wallGroup.name = `wall:${wall.id}`;
    wallGroup.position.set(x, 0, z);
    wallGroup.rotation.y = Math.atan2(-dz, dx);
    model.add(wallGroup);
    if (parts.length) {
      const geometry = wallGeometry(parts, wall.thickness);
      if (cutaway) tag(geometry);
      const solid = new T.Mesh(geometry, capMaterial);
      const neighbors = [rooms.get(leftId), rooms.get(rightId)];
      const wallView = {id: wall.id, solid, rooms: neighbors};
      refreshWall(wallView);
      for (const room of new Set(neighbors)) room?.walls.push(wallView);
      solid.castShadow = solid.receiveShadow = true;
      wallGroup.add(solid);
      targets.push(solid);
      if (cutaway) tallSolids.push(solid);
      // A dark band on the cut edge reads as a drawn section, like the plan's wall line.
      // A window cut through the section line gets the same light cap, so the wall top reads unbroken instead of a dark slot.
      const tops = [...parts.filter(part => Math.abs(part.top - height) < 1e-6),
        ...cuts.filter(cut => cut.opening.kind === 'window' && cut.head >= height - 1e-6)];
      if (tops.length) {
        const caps = tops.map(({start, end}) => new T.BoxGeometry(end - start, CAP_DEPTH, wall.thickness + 0.004)
          .translate((start + end) / 2, height + CAP_DEPTH / 2, 0));
        const capGeometry = tag(mergeGeometries(caps));
        for (const cap of caps) cap.dispose();
        const cap = new T.Mesh(capGeometry, capMaterial);
        cap.name = `cap:${wall.id}`;
        wallGroup.add(cap);
      }
    }
    for (const {opening, start, end, sill, head} of cuts) {
      // A threshold marks a door or passage without guessing a swing. A window has a thin pane inside its cut.
      const window = opening.kind === 'window';
      const paneHeight = Math.max(0.01, head - sill);
      const insert = new T.Mesh(new T.BoxGeometry(end - start, window ? paneHeight : 0.006,
        window ? Math.min(0.02, wall.thickness * 0.45) : wall.thickness), window ? glass : threshold);
      tag(insert.geometry);
      insert.name = `opening:${opening.id}`;
      insert.position.set((start + end) / 2, window ? sill + paneHeight / 2 : sill + 0.003, 0);
      wallGroup.add(insert);
      targets.push(insert);
      if (window) {
        // A window reads as a window: a white frame round the pane and a sill that sticks out a little on both sides.
        const w = end - start, mid = (start + end) / 2, f = 0.05, depth = Math.min(0.08, wall.thickness * 0.8);
        const top = Math.min(head, height);
        const pieces = [
          [w, f, depth, mid, sill + f / 2], [f, top - sill, depth, start + f / 2, (sill + top) / 2], [f, top - sill, depth, end - f / 2, (sill + top) / 2],
          [f * 0.6, top - sill, depth * 0.6, mid, (sill + top) / 2],
        ];
        if (head <= height) pieces.push([w, f, depth, mid, head - f / 2]);
        for (const [sx, sy, sz, px, py] of pieces) {
          if (sy <= 0) continue;
          const bar = new T.Mesh(tag(new T.BoxGeometry(sx, sy, sz)), frameMaterial);
          bar.position.set(px, py, 0);
          bar.name = `frame:${opening.id}`;
          bar.castShadow = true;
          wallGroup.add(bar);
        }
        const ledge = new T.Mesh(tag(new T.BoxGeometry(w + 0.08, 0.03, wall.thickness + 0.06)), sillMaterial);
        ledge.position.set(mid, sill - 0.015, 0);
        ledge.name = `sill:${opening.id}`;
        ledge.receiveShadow = ledge.castShadow = true;
        wallGroup.add(ledge);
      }
    }
  }

  // The walls' caps, window frames, sills, panes and door thresholds share five finishes: one draw call each.
  const trims = new Set([capMaterial, frameMaterial, sillMaterial, threshold, glass]);
  const trimMeshes = mergeRoom(model, part => trims.has(part.material) && part.name !== 'merged');
  for (const mesh of trimMeshes) mesh.name = 'merged:trim';

  const columnMaterial = matte(warmWall(color(STYLES.muji.wall)));
  for (const column of home.columns ?? []) {
    const height = Math.min(column.height ?? storeys.get(column.storey)?.height ?? defaultHeight, CUT_HEIGHT);
    const solid = new T.Mesh(slabGeometry(column.polygon, {depth: height, up: false}), columnMaterial);
    solid.name = `column:${column.id}`;
    solid.castShadow = true;
    model.add(solid);
    targets.push(solid);
  }

  // The home stands on its own floor slab, a little wider than the outer walls, so it reads as a built model.
  const footprint = new T.Box3();
  for (const room of home.rooms) for (const [x, z] of room.polygon) footprint.expandByPoint(new T.Vector3(x, 0, z));
  const baseMaterial = new T.MeshStandardMaterial({color:'#ebe6de', roughness:0.9});
  if (!footprint.isEmpty()) {
    const size = footprint.getSize(new T.Vector3()), center = footprint.getCenter(new T.Vector3());
    const base = new T.Mesh(new T.BoxGeometry(size.x + BASE_MARGIN * 2, BASE_DEPTH, size.z + BASE_MARGIN * 2), baseMaterial);
    base.position.set(center.x, -FLOOR_DEPTH - BASE_DEPTH / 2 + 0.002, center.z);
    base.name = 'base';
    base.receiveShadow = base.castShadow = true;
    model.add(base);
  }

  // One warm ceiling light per room (off by day): the evening and night presets turn them on. The light stays at
  // ceiling height so it falls on the floor and the furniture as a room's own light does.
  const lamps = [];
  for (const view of rooms.values()) {
    if (view.room.type === '走道') continue;
    const xs = view.room.polygon.map(([x]) => x), zs = view.room.polygon.map(([, z]) => z);
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs);
    const lamp = new T.PointLight('#ffc98a', 0, Math.max(w, d) * 1.4 + 1.5, 1.6);
    lamp.position.set((Math.max(...xs) + Math.min(...xs)) / 2, 2.1, (Math.max(...zs) + Math.min(...zs)) / 2);
    lamp.name = `lamp:${view.room.id}`;
    lamp.userData.power = 2.2 + w * d * 0.35;
    model.add(lamp);
    lamps.push(lamp);
  }

  // Balconies get a few code-built potted plants along their walls (no download; a CC0 plant GLB can replace them).
  const potMaterial = new T.MeshStandardMaterial({color:'#b9886a', roughness:0.85});
  const leafMaterial = new T.MeshStandardMaterial({color:'#5f7d4e', roughness:0.8});
  const potGeometry = new T.CylinderGeometry(0.17, 0.13, 0.34, 16);
  const leafGeometry = new T.IcosahedronGeometry(0.26, 1);
  for (const view of rooms.values()) {
    if (floorKind(view.room) !== 'balcony') continue;
    const xs = view.room.polygon.map(([x]) => x), zs = view.room.polygon.map(([, z]) => z);
    const [x0, x1, z0, z1] = [Math.min(...xs) + 0.3, Math.max(...xs) - 0.3, Math.min(...zs) + 0.3, Math.max(...zs) - 0.3];
    const spots = x1 - x0 >= z1 - z0 ? [[x0, z0], [(x0 + x1) / 2, z0], [x1, z0]] : [[x0, z0], [x0, (z0 + z1) / 2], [x0, z1]];
    spots.forEach(([x, z], i) => {
      const plant = new T.Group();
      plant.name = `plant:${view.room.id}:${i}`;
      const pot = new T.Mesh(potGeometry, potMaterial);
      pot.position.y = 0.17;
      const crown = new T.Mesh(leafGeometry, leafMaterial);
      crown.position.y = 0.55 + (i % 2) * 0.12;
      crown.scale.set(1, 1.25 + (i % 2) * 0.3, 1);
      for (const part of [pot, crown]) { part.castShadow = part.receiveShadow = true; plant.add(part); }
      plant.position.set(x, 0, z);
      model.add(plant);
    });
  }

  // Night: a soft warm pool of light on the floor under each lamp, bedside lamp and kept pendant, faked with one
  // instanced additive decal (no lights, no shadows), so phones get the look for one draw call.
  let lampLevel = 0;
  const POOL_MAX = 160;
  const pools = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({
    map: poolTexture(), color: '#ff9d4d', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), POOL_MAX);
  pools.name = 'light-pools';
  pools.frustumCulled = false;
  pools.raycast = () => {};
  pools.visible = false;
  pools.count = 0;
  model.add(pools);
  // Night: a soft halo round each lit shade and bulb, so the light source itself reads at plan scale (one draw call,
  // drawn over its own shade; size follows the camera, see setHaloScale).
  const halos = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({map: pools.material.map, color: '#ffc68a', size: 30,
    sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: T.AdditiveBlending}));
  halos.name = 'lamp-halos';
  halos.frustumCulled = false;
  halos.raycast = () => {};
  halos.visible = false;
  halos.renderOrder = 3;
  model.add(halos);
  const POOL_SIZE = [[/^pendant/, 2.8, 1.3], [/^lamp/, 2.4, 1.4], [/^night/, 1.5, 1.1]];
  function refreshPools() {
    const at = new T.Vector3(), place = new T.Matrix4(), tint = new T.Color(), floorBox = new T.Box3(), pieceBox = new T.Box3();
    const glows = [];
    let n = 0;
    for (const view of rooms.values()) for (const pivot of view.pieces?.group.children ?? []) {
      const rule = POOL_SIZE.find(([test]) => test.test(pivot.userData.key ?? ''));
      if (!rule || n >= POOL_MAX) continue;
      pivot.updateWorldMatrix(true, false);
      pivot.getWorldPosition(at);
      // keep the pool on this room's floor: a lamp by an outer wall would otherwise glow on the slab outside
      floorBox.setFromObject(view.floor);
      const inside = Math.min(at.x - floorBox.min.x, floorBox.max.x - at.x, at.z - floorBox.min.z, floorBox.max.z - at.z);
      const size = Math.max(0.6, Math.min(rule[1], 2 * inside + 0.2));
      place.compose(at.setY(at.y + 0.03), new T.Quaternion(), new T.Vector3(size, 1, size));
      pieceBox.setFromObject(pivot);
      if (!pieceBox.isEmpty()) {
        const center = pieceBox.getCenter(new T.Vector3());
        // a pendant's bulb hangs at its bottom; a lamp's shade is its top
        glows.push(center.x, /^pendant/.test(pivot.userData.key ?? '') ? pieceBox.min.y + 0.05 : pieceBox.max.y - 0.12, center.z);
      }
      pools.setMatrixAt(n, place);
      pools.setColorAt(n, tint.setScalar(rule[2]));
      n += 1;
    }
    pools.count = n;
    pools.instanceMatrix.needsUpdate = true;
    if (pools.instanceColor) pools.instanceColor.needsUpdate = true;
    pools.visible = lampLevel > 0.01 && n > 0;
    halos.geometry.dispose();
    halos.geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(glows, 3));
    halos.visible = pools.visible && glows.length > 0;
  }
  refreshPools();

  // #184 dollhouse cutaway: every wall part tagged above moves with the camera (setView). The decor that hangs on the
  // full-height walls (prints, air conditioners, the kitchen's wall cabinets, lamp light at night) moves with them.
  const cutaway = createCutaway(CUT_HEIGHT);
  model.traverse(part => { if (part.isMesh) cutaway.add(part); });
  const decorGroup = new T.Group();
  decorGroup.name = 'wall-decor';
  model.add(decorGroup);
  const decorMaterial = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.82});
  const washMaterial = new T.MeshBasicMaterial({map: pools.material.map, color: '#ff9d4d', transparent: true, opacity: 0,
    depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
  washMaterial.visible = false;
  const decorOrder = new Map();
  for (const view of rooms.values()) if (view.highlight && /客廳|臥/.test(`${view.room.type}${view.room.name ?? ''}`)) decorOrder.set(view.room.id, decorOrder.size);
  const dropDecor = view => {
    for (const mesh of view.decor ?? []) { decorGroup.remove(mesh); cutaway.remove(mesh); mesh.geometry.dispose(); }
    view.decor = [];
  };
  const hangDecor = view => {
    dropDecor(view);
    if (!view.highlight) return;
    model.updateMatrixWorld(true);
    const {meshes, washes} = buildRoomDecor({room: view.room, walls: cutWalls.get(view.room.id) ?? [], pieces: view.pieces,
      order: decorOrder.get(view.room.id) ?? 0, decorMaterial, washMaterial, modelSpace: model});
    for (const mesh of meshes) { decorGroup.add(mesh); cutaway.add(mesh, {hung: mesh !== washes}); }
    view.decor = meshes;
  };
  for (const view of rooms.values()) hangDecor(view);

  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model);
  const ray = new T.Raycaster();
  function setSelectedRoom(id) {
    if (selected) selected.visible = false;
    selected = rooms.get(id)?.highlight ?? null;
    if (selected) selected.visible = true;
  }
  /** Lamps on at `level` (0 off … 1 full); the furniture lamps' shades glow and pool light on the floor with them. */
  function setLamps(level) {
    lampLevel = level;
    // the rooms' ceiling lights stay soft at night so the lamps' own pools read, as in a lived-in evening
    for (const lamp of lamps) lamp.intensity = lamp.userData.power * level * 0.6;
    for (const view of rooms.values()) view.pieces?.group.traverse(part => {
      if (!part.isMesh) return;
      for (const material of [part.material].flat()) if (material?.userData.glow !== undefined) {
        material.emissiveIntensity = GLOW_DAY + level * GLOW_NIGHT * (material.userData.glow > 1 ? 1.6 : 1);
      }
    });
    pools.material.opacity = Math.min(1, level);
    pools.visible = level > 0.01 && pools.count > 0;
    halos.material.opacity = Math.min(1, level) * 0.85;
    halos.visible = pools.visible && halos.geometry.attributes.position?.count > 0;
    // keep the cut wall tops readable as light plaster at night, as the reference does
    capMaterial.emissive.set(WARM_WHITE);
    capMaterial.emissiveIntensity = level * 0.3;
    washMaterial.opacity = Math.min(1, level) * 0.5;
    washMaterial.visible = level > 0.01;
  }
  /** Halo size in CSS pixels for one metre on screen (the camera's current scale). */
  function setHaloScale(pixelsPerMetre) {
    halos.material.size = Math.max(6, 0.75 * pixelsPerMetre);
  }
  setSelectedRoom(selectedRoomId);
  /**
   * Corners of every visible mesh's box: a much tighter outline than the home's one box, whose far top corners
   * (lifted to the tallest wardrobe) are empty air and would make the framing leave a band of empty view.
   */
  function framePoints() {
    const points = [], box = new T.Box3();
    model.updateMatrixWorld(true);
    model.traverseVisible(part => {
      if (!part.isMesh || part.name.startsWith('selection:')) return;
      box.setFromObject(part);
      if (box.isEmpty()) return;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points.push(new T.Vector3(x, y, z));
    });
    // #184 cutaway: a raised outer wall throws a long shadow on the ground; keep it in the frame (day sun, so the
    // framing does not jump between light presets)
    const sun = new T.Vector3(...HOME_LIGHTS.day.dir);
    for (const solid of tallSolids) {
      box.setFromObject(solid);
      if (box.isEmpty() || box.max.y < CUT_HEIGHT + 0.05) continue;
      const t = box.max.y / sun.y;
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) points.push(new T.Vector3(x - sun.x * t, 0, z - sun.z * t));
    }
    return points.length ? points : null;
  }
  return {
    model, bounds, setSelectedRoom, lamps, framePoints,
    setLamps, setHaloScale,
    /** Raise the walls on the far side of `direction` (target → camera) and lower the near ones; true when any moved. */
    setView: direction => cutaway.setView(direction ?? null),
    /** How tall an outer wall with outward normal [nx, nz] stands now, 0 (cut) … 1 (full height). */
    wallRise: (nx, nz) => cutaway.factor(nx, nz),
    applyRoomAssets(id, assets) {
      const view = rooms.get(id);
      if (disposed || !view || view.room.type === '走道' || view.assets === assets) return;
      const previous = view.pieces;
      view.assets = assets;
      view.pieces = view.size ? renderPieces(view) : null;
      const oldFloor = view.floor.material;
      view.floor.material = floorMaterial(view);
      for (const wall of view.walls) refreshWall(wall);
      oldFloor.dispose();
      dropDecor(view);
      if (previous) {
        model.remove(previous.group);
        previous.release();
      }
      if (view.pieces) {
        model.add(view.pieces.group);
        view.pieces.group.updateWorldMatrix(false, true);
      }
      hangDecor(view);
      refreshPools();
      if (view.pieces) setLamps(lampLevel);
    },
    roomAt(camera, pointer) {
      ray.setFromCamera(pointer, camera);
      // Furniture belongs to its room; a wall or window in front blocks the pick.
      const pickables = [...targets];
      for (const view of rooms.values()) if (view.pieces) pickables.push(view.pieces.group);
      for (let part = ray.intersectObjects(pickables, true)[0]?.object; part && part !== model; part = part.parent) {
        if (part.userData.roomId) return part.userData.roomId;
      }
      return null;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const view of rooms.values()) dropDecor(view);
      for (const {pieces} of rooms.values()) {
        if (pieces) {
          model.remove(pieces.group);
          pieces.release();
        }
      }
      rooms.clear();
      const geometries = new Set();
      const materials = new Set([glass, threshold, capMaterial, frameMaterial, sillMaterial, baseMaterial, columnMaterial, decorMaterial, washMaterial, ...Object.values(selectionMaterials), ...wallMaterials.values()]);
      model.traverse(object => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) for (const material of [object.material].flat()) materials.add(material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      pools.material.map.dispose();   // the halos share it; their geometry and material go with the model above
      targets.length = 0;
      model.clear();
    },
  };
}

/** The page's cards over the 3D area, as rectangles in the container's pixels, with a small gap round each. */
function obstacleRects(view, controls) {
  const rects = [];
  for (const control of controls) {
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const rect = {left:box.left - view.left - 8, top:box.top - view.top - 8, right:box.right - view.left + 8, bottom:box.bottom - view.top + 8};
    if (rect.right > 0 && rect.left < view.width && rect.bottom > 0 && rect.top < view.height) rects.push(rect);
  }
  return rects;
}

/** Convex hull (counter-clockwise) of 2D points, monotone chain. */
function hull2(points) {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Separating-axis test: does the convex polygon (screen pixels, y down) overlap the rectangle? */
function hullHitsRect(poly, rect) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const q of poly) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
  if (maxX <= rect.left || minX >= rect.right || maxY <= rect.top || minY >= rect.bottom) return false;
  const corners = [[rect.left, rect.top], [rect.right, rect.top], [rect.right, rect.bottom], [rect.left, rect.bottom]];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], nx = b.y - a.y, ny = a.x - b.x;
    const side = poly.reduce((s, q) => s + (q.x - a.x) * nx + (q.y - a.y) * ny, 0);
    // every rectangle corner on the far side of this edge (away from the polygon) separates them
    if (corners.every(([x, y]) => ((x - a.x) * nx + (y - a.y) * ny) * side >= 0 ? false : true)) return false;
  }
  return true;
}

/**
 * Fit the visible frame to the current orbit as large as the free space allows. The home's real outline (the hull of
 * its box corners as seen from the camera), not its bounding rectangle, has to keep clear of the page's cards, so the
 * empty corners of an oblique view may tuck in beside a card. The ground shadow may run under a card.
 */
function fitHomeViewport(camera, bounds, view, padding, obstacles, points = null) {
  camera.updateMatrixWorld();
  const extent = new T.Box2();
  const point = new T.Vector3();
  const corners = [];
  const world = points ?? [];
  if (!points) for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) for (const y of [bounds.min.y, bounds.max.y]) world.push(new T.Vector3(x, y, z));
  for (const p of world) {
    point.copy(p).applyMatrix4(camera.matrixWorldInverse);
    extent.expandByPoint(point);
    corners.push({x:point.x, y:point.y});
  }
  const size = extent.getSize(new T.Vector2());
  const center = extent.getCenter(new T.Vector2());
  const midX = view.width / 2, midY = view.height / 2;
  const outline = hull2(corners);
  const margin = Math.min(view.width, view.height) * (padding - 1) / 2;
  const place = (scale, x, y) => outline.map(q => ({x:x + (q.x - center.x) * scale, y:y - (q.y - center.y) * scale}));
  const steps = 18;
  const fits = scale => {
    const halfWidth = size.x * scale / 2, halfHeight = size.y * scale / 2;
    const [x0, x1] = [margin + halfWidth, view.width - margin - halfWidth], [y0, y1] = [margin + halfHeight, view.height - margin - halfHeight];
    if (x0 > x1 || y0 > y1) return null;
    let best = null;
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
      const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * j / steps;
      const shift = (x - midX) ** 2 + (y - midY) ** 2;
      if (best && shift >= best.shift) continue;
      const poly = place(scale, x, y);
      if (!obstacles.some(rect => hullHitsRect(poly, rect))) best = {scale, x, y, shift};
    }
    return best;
  };
  let low = 0, high = Math.min((view.width - 2 * margin) / size.x, (view.height - 2 * margin) / size.y), fit = null;
  if ((fit = fits(high))) low = high;
  else for (let k = 0; k < 9; k++) { const mid = (low + high) / 2, found = fits(mid); if (found) { fit = found; low = mid; } else high = mid; }
  const {scale, x, y} = fit ?? {scale:Math.min(view.width / size.x, view.height / size.y) / padding, x:midX, y:midY};
  const offsetScale = scale * camera.zoom;
  const cameraX = center.x + (midX - x) / offsetScale, cameraY = center.y + (y - midY) / offsetScale;
  camera.left = cameraX - midX / scale;
  camera.right = cameraX + midX / scale;
  camera.top = cameraY + midY / scale;
  camera.bottom = cameraY - midY / scale;
  camera.updateProjectionMatrix();
}

/**
 * An oblique view that lays the home's long side along the screen's long side: across it on a wide screen,
 * along it on a portrait phone, so the home fills the viewport either way.
 */
export function initialDirection(bounds, aspect = 1) {
  const size = bounds.getSize(new T.Vector3());
  const acrossX = (size.x >= size.z) === (aspect >= 1);
  return acrossX ? new T.Vector3(0.6, 0.85, 1) : new T.Vector3(1, 0.85, 0.35);
}

/** Aim the sun's shadow camera at the whole home so every room casts and receives soft shadows. */
function aimSun(sun, bounds, direction = SUN_DIRECTION) {
  const center = bounds.getCenter(new T.Vector3());
  const radius = Math.max(bounds.getSize(new T.Vector3()).length() / 2, 1);
  sun.position.copy(direction).normalize().multiplyScalar(radius * 2.2).add(center);
  sun.target.position.copy(center);
  sun.target.updateMatrixWorld();
  const shadow = sun.shadow.camera;
  shadow.left = shadow.bottom = -radius * 1.1;
  shadow.right = shadow.top = radius * 1.1;
  shadow.near = 0.1;
  shadow.far = radius * 5;
  shadow.updateProjectionMatrix();
}

/**
 * Mount a demand-rendered viewport. Returns null when WebGL is unavailable so the caller can keep its 2D plan.
 * The home shows at once in its style colours and hand-built furniture, then each room switches to its scanned
 * materials and models as they arrive (cached for the session). `update()` rebuilds from the same options, so a
 * caller that changed a room (furniture, finishes) can show the change without remounting.
 */
export function mountHome3D(container, home, options = {}) {
  if (!home?.rooms?.length) return null;
  let renderer;
  try { renderer = new T.WebGLRenderer({alpha: true, antialias: true}); } catch { return null; }
  if (!renderer.getContext?.()) { renderer.dispose(); return null; }
  const coarse = globalThis.matchMedia?.('(pointer: coarse), (max-width: 720px)')?.matches ?? false;
  const mountedAt = performance.now();
  // tech-plan §stats: count every pass of a frame, so reset by hand before each frame.
  renderer.info.autoReset = false;
  const stats = {frames: 0, firstFrameMs: null};
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  const environment = pmrem.fromScene(roomEnvironment, 0.04);
  roomEnvironment.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.42;
  const hemi = new T.HemisphereLight('#fffaf2', '#b8ab98', 0.42);
  scene.add(hemi);
  const sun = new T.DirectionalLight('#fff3df', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  // The single-room view's apartment light (Poly Haven CC0, 100 KB) for reflections and soft fill, once it arrives.
  let hdri = null;
  new EXRLoader().loadAsync(new URL('../assets/env/apartment.exr', import.meta.url).href).then(texture => {
    if (disposed) { texture.dispose(); return; }
    texture.mapping = T.EquirectangularReflectionMapping;
    const generator = new T.PMREMGenerator(renderer);
    hdri = generator.fromEquirectangular(texture);
    generator.dispose();
    texture.dispose();
    scene.environment = hdri.texture;
    invalidate();
  }).catch(() => {});
  const ground = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({opacity: 0.22}));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Ambient occlusion (contact shadows in corners and under furniture) on larger screens only; phones skip it.
  let composer = null, ao = null;
  const wantAO = !coarse && options.ambientOcclusion !== false;
  const buildComposer = () => {
    if (composer || !wantAO) return;
    composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, samples: 4}));
    composer.addPass(new RenderPass(scene, camera));
    ao = new GTAOPass(scene, camera, 1, 1);
    ao.blendIntensity = 0.85;
    ao.updateGtaoMaterial({radius: 0.35, distanceExponent: 1.3, thickness: 1, scale: 1, samples: 12});
    ao.updatePdMaterial({lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12});
    composer.addPass(ao);
    composer.addPass(new OutputPass());
  };
  const containerLook = {background: container.style.background, borderRadius: container.style.borderRadius};
  let lightName = HOME_LIGHTS[options.light] ? options.light : 'day';
  const paintLight = () => {
    const preset = HOME_LIGHTS[lightName];
    sun.color.set(preset.sun);
    sun.intensity = preset.sunPower;
    hemi.color.set(preset.sky);
    hemi.groundColor.set(preset.ground);
    hemi.intensity = preset.hemi;
    if ('environmentIntensity' in scene) scene.environmentIntensity = preset.env;
    renderer.toneMappingExposure = preset.exposure;
    // Keep the canvas see-through and tint the container instead, so night reads as a rounded card, not a hard box.
    renderer.setClearColor('#000000', 0);
    container.style.background = preset.clear ?? containerLook.background;
    container.style.borderRadius = preset.clear ? '20px' : containerLook.borderRadius;
    container.style.transition = 'background .4s ease';
    overview?.setLamps?.(preset.lamps);
    aimSun(sun, overview.bounds, new T.Vector3(...preset.dir));
    renderer.shadowMap.needsUpdate = true;
    container.dataset.homeLight = lightName;
    for (const button of toolbar?.querySelectorAll('[data-home-light]') ?? []) button.setAttribute('aria-pressed', String(button.dataset.homeLight === lightName));
  };
  // Spike: a small pill toolbar inside the viewport. The real one belongs to the page (#184).
  let toolbar = null;
  if (options.lightToolbar !== false) {
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    toolbar = document.createElement('div');
    toolbar.className = 'home-light-pills';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', '光線');
    // top-right corner, out of the way of the home (the framing tucks the home's outline beside it)
    Object.assign(toolbar.style, {position:'absolute', right:'12px', top:'12px', display:'flex', gap:'2px',
      padding:'4px', borderRadius:'999px', background:'rgba(255,255,255,.88)', boxShadow:'0 4px 18px rgba(30,25,20,.14)', zIndex:'2',
      backdropFilter:'blur(8px)', font:'500 13px/1 system-ui, sans-serif'});
    for (const [name, preset] of Object.entries(HOME_LIGHTS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.homeLight = name;
      button.textContent = preset.label;
      Object.assign(button.style, {border:'0', borderRadius:'999px', padding:'7px 11px', cursor:'pointer', background:'transparent', color:'#2b2722'});
      button.addEventListener('click', () => setLight(name));
      toolbar.append(button);
    }
    const style = () => { for (const b of toolbar.children) Object.assign(b.style, b.dataset.homeLight === lightName ? {background:'#1f1d1a', color:'#fff'} : {background:'transparent', color:'#2b2722'}); };
    toolbar.addEventListener('click', () => queueMicrotask(style));
    queueMicrotask(style);
  }
  const setLight = name => {
    if (disposed || !HOME_LIGHTS[name]) return;
    lightName = name;
    paintLight();
    invalidate();
  };

  // One look per room, asked for once, so the colours, the scanned materials and later updates agree.
  let looks = new Map(), sizes = new Map();
  let assets = null;
  let assetKey = '';
  const library = createModelLibrary();
  let requestPaint = () => {};
  const readRooms = () => {
    const selectables = options.selectableRoomIds == null ? null : new Set(options.selectableRoomIds);
    looks = new Map(home.rooms.map(room => [room.id, options.lookForRoom?.(room) ?? STYLES.muji]));
    sizes = new Map(home.rooms.filter(room => room.type !== '走道' && (!selectables || selectables.has(room.id)))
      .map(room => [room.id, options.sizeForRoom?.(room)]));
  };
  readRooms();
  let selectedId = options.selectedRoomId;
  const build = () => buildHomeOverview(home, {...options, selectedRoomId: selectedId,
    lookForRoom: room => looks.get(room.id), sizeForRoom: room => sizes.get(room.id),
    assetsForRoom: () => assets, requestRender: () => requestPaint()});
  let overview = build();
  scene.add(overview.model);

  const camera = new T.OrthographicCamera();
  const canvas = renderer.domElement;
  canvas.className = 'home-overview-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {display: 'block', width: '100%', height: '100%'});
  container.append(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minPolarAngle = 0.1;
  controls.maxPolarAngle = Math.PI * 0.4;
  controls.minZoom = 0.65;
  controls.maxZoom = 4;
  const framePadding = options.framePadding ?? 1.12;
  const frameControls = options.frameControls ?? [];
  let aspect = 1;
  let view, frameAreas;
  let frame = null, gesture = null, disposed = false, generation = 0;
  let assetFrame = null, assetTimer = null, coverTimer, orbiting = false, inputIdleAt = 0;
  // tech-plan mobile tier: draw at 1x while a finger drags, back to 1.5x when it lets go.
  const baseRatio = () => Math.min(globalThis.devicePixelRatio || 1, coarse ? 1.5 : 1.75);
  const applyRatio = ratio => {
    if (!view || renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(view.width, view.height, false);
    if (composer) { composer.setPixelRatio(ratio); composer.setSize(view.width, view.height); }
  };
  const startOrbit = () => { orbiting = true; if (coarse) applyRatio(1); };
  // #184 cutaway: on a phone the walls' shadows catch up when the finger lets go, not on every frame of the drag.
  let shadowsBehind = false;
  const endOrbit = () => {
    orbiting = false; inputIdleAt = performance.now() + 80; if (coarse) applyRatio(baseRatio());
    if (shadowsBehind) { renderer.shadowMap.needsUpdate = true; shadowsBehind = false; }
    invalidate();
  };
  const invalidate = () => {
    if (disposed || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (!view) return;
      // the walls on the camera's side lower and the far ones rise as the view turns
      if (overview.setView?.(camera.position.clone().sub(controls.target))) {
        if (orbiting && coarse) shadowsBehind = true;
        else renderer.shadowMap.needsUpdate = true;
      }
      fitHomeViewport(camera, overview.bounds, view, framePadding, frameAreas, overview.framePoints?.());
      overview.setHaloScale?.(view.height * camera.zoom / (camera.top - camera.bottom));
      renderer.info.reset();
      // AO only on a still frame: a drag skips the AO pass, the frame after it lets go adds the contact shadows. Stay on
      // the composer either way: drawing straight to the screen needs other shader variants and stalls the first drag.
      if (ao) ao.enabled = !orbiting;
      if (composer) composer.render();
      else renderer.render(scene, camera);
      stats.frames += 1;
      if (stats.firstFrameMs === null) stats.firstFrameMs = Math.round(performance.now() - mountedAt);
    });
  };
  requestPaint = invalidate;
  const settle = () => {
    aimSun(sun, overview.bounds, new T.Vector3(...HOME_LIGHTS[lightName].dir));
    const size = overview.bounds.getSize(new T.Vector3());
    const center = overview.bounds.getCenter(new T.Vector3());
    ground.scale.set(size.x * 2 + 4, size.z * 2 + 4, 1);
    ground.position.set(center.x, overview.bounds.min.y + 0.001, center.z);
    renderer.shadowMap.needsUpdate = true;
  };
  const resize = () => {
    const bounds = container.getBoundingClientRect();
    const {width, height} = bounds;
    if (width <= 0 || height <= 0) return;
    view = bounds;
    frameAreas = obstacleRects(bounds, toolbar ? [...frameControls, toolbar] : frameControls);
    aspect = width / height;
    const ratio = orbiting && coarse ? 1 : baseRatio();
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    buildComposer();
    if (composer) { composer.setPixelRatio(ratio); composer.setSize(width, height); }
    const direction = camera.position.clone().sub(controls.target);
    const center = fitHomeOverview(camera, overview.bounds, aspect, direction.lengthSq() ? direction : undefined, framePadding);
    controls.target.copy(center);
    controls.update();
    invalidate();
  };
  const swap = () => {
    const next = build();
    scene.remove(overview.model);
    overview.dispose();
    overview = next;
    scene.add(overview.model);
    settle();
    paintLight();
    invalidate();
  };
  const cancelAssetWork = () => {
    if (assetFrame !== null) cancelAnimationFrame(assetFrame);
    if (assetTimer !== null) clearTimeout(assetTimer);
    assetFrame = assetTimer = null;
  };
  const queueAssetWork = (work, delay = 0) => {
    // Give the browser a paint and an input turn between rooms. Do the CPU work outside its paint callback.
    assetFrame = requestAnimationFrame(() => {
      assetFrame = null;
      assetTimer = setTimeout(() => { assetTimer = null; work(); }, delay);
    });
  };
  const queueCover = isCurrent => {
    if (!options.onCover || !isCurrent()) return;
    clearTimeout(coverTimer);
    coverTimer = scheduleSceneCover(container, () => {
      if (!isCurrent() || renderer.getContext().isContextLost()) return null;
      if (orbiting || performance.now() < inputIdleAt) { queueCover(isCurrent); return null; }
      const coverCamera = new T.OrthographicCamera();
      const coverDirection = initialDirection(overview.bounds, COVER_ASPECT);
      fitHomeOverview(coverCamera, overview.bounds, COVER_ASPECT, coverDirection);
      overview.setSelectedRoom(null);
      if (overview.setView?.(coverDirection)) renderer.shadowMap.needsUpdate = true;
      try { return renderSceneCover(renderer, scene, coverCamera); }
      finally {
        overview.setSelectedRoom(selectedId);
        if (overview.setView?.(camera.position.clone().sub(controls.target))) renderer.shadowMap.needsUpdate = true;
      }
    }, image => { if (isCurrent()) options.onCover(image); });
  };
  // Let the drawn version take the first frame before fetching scans. Keep the shell and camera during upgrades.
  const upgrade = () => {
    const uniqueLooks = [...new Map(home.rooms.filter(room => room.type !== '走道').map(room => {
      const look = looks.get(room.id);
      return [JSON.stringify(assetNames(look)), look];
    })).values()];
    const roomSizes = [...sizes.values()];
    const catalogModels = catalogModelNames(roomSizes.flatMap(size => size?.curatedItems ?? size?.edits?.curatedItems ?? []));
    const libraryIds = [...new Set(roomSizes.flatMap(size => (size?.edits?.added ?? []).map(item => item.model)))].filter(id => id && library.has(id));
    const nextKey = JSON.stringify([uniqueLooks.map(assetNames), catalogModels, libraryIds]);
    if (nextKey === assetKey) return;
    assetKey = nextKey;
    cancelAssetWork();
    const mine = ++generation;
    const isCurrent = () => !disposed && mine === generation;
    queueAssetWork(() => {
      if (!isCurrent()) return;
      loadHomeAssets(uniqueLooks, catalogModels, libraryIds, library, isCurrent).then(found => {
        if (!isCurrent()) return;
        if (![found.models, found.tex, found.library].some(records => Object.keys(records).length)) { queueCover(isCurrent); return; }
        assets = found;
        const pending = home.rooms.filter(room => room.type !== '走道').map(room => room.id);
        const nextRoom = () => {
          if (!isCurrent()) return;
          if (orbiting || performance.now() < inputIdleAt) {
            queueAssetWork(nextRoom, 50);
            return;
          }
          overview.applyRoomAssets(pending.shift(), found);
          overview.setLamps(HOME_LIGHTS[lightName].lamps);
          if (pending.length) queueAssetWork(nextRoom, 32);
          else {
            overview.bounds.setFromObject(overview.model);
            settle();
            queueCover(isCurrent);
          }
          invalidate();
        };
        if (pending.length) queueAssetWork(nextRoom);
        else queueCover(isCurrent);
      }).catch(() => queueCover(isCurrent));
    });
  };
  const onDown = event => {
    gesture = event.isPrimary && event.button === 0 ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null;
  };
  const onMove = event => {
    if (gesture?.id === event.pointerId && Math.hypot(gesture.x - event.clientX, gesture.y - event.clientY) > 5) gesture = null;
  };
  const onUp = event => {
    const pressed = gesture;
    gesture = null;
    if (pressed?.id !== event.pointerId || Math.hypot(pressed.x - event.clientX, pressed.y - event.clientY) > 5) return;
    const {left, top, width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const pointer = new T.Vector2((event.clientX - left) / width * 2 - 1, 1 - (event.clientY - top) / height * 2);
    const id = overview.roomAt(camera, pointer);
    if (id !== null) options.onSelectRoom?.(id);
  };
  const onCancel = () => { gesture = null; };
  const onLost = event => {
    event.preventDefault();
    dispose();
    options.onContextLost?.();
  };
  const observer = new ResizeObserver(resize);
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frame !== null) cancelAnimationFrame(frame);
    cancelAssetWork();
    clearTimeout(coverTimer);
    observer.disconnect();
    controls.removeEventListener('change', invalidate);
    controls.removeEventListener('start', startOrbit);
    controls.removeEventListener('end', endOrbit);
    controls.dispose();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('webglcontextlost', onLost);
    overview.dispose();
    library.dispose();
    toolbar?.remove();
    Object.assign(container.style, containerLook);
    if (globalThis.home3D?.stats === readStats) delete globalThis.home3D;
    composer?.dispose?.();
    ao?.dispose?.();
    hdri?.dispose();
    sun.shadow.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  controls.addEventListener('change', invalidate);
  controls.addEventListener('start', startOrbit);
  controls.addEventListener('end', endOrbit);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('webglcontextlost', onLost);
  // Choose the initial oblique camera before the first resize, looking across the home's long side so it fills a
  // wide screen. Later resizes keep the user's orbit angle.
  const box = container.getBoundingClientRect();
  aspect = box.width > 0 && box.height > 0 ? box.width / box.height : 1;
  controls.target.copy(fitHomeOverview(camera, overview.bounds, aspect, initialDirection(overview.bounds, aspect), framePadding));
  settle();
  if (toolbar) container.append(toolbar);
  paintLight();
  observer.observe(container);
  for (const control of frameControls) observer.observe(control);
  resize();
  upgrade();
  const readStats = () => ({ready: !disposed && stats.frames > 0, frames: stats.frames, calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio(), tier: coarse ? 'phone' : 'desktop',
    firstFrameMs: stats.firstFrameMs, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
    framing: readFraming()});
  // AESTHETIC-BAR framing: the share of the 3D area's width and height the home's outline spans (walls and slab, no shadow).
  const readFraming = () => {
    if (!view) return null;
    const ndc = new T.Box2(), p = new T.Vector3();
    for (const q of overview.framePoints()) ndc.expandByPoint(p.copy(q).project(camera));
    const w = Math.min(ndc.max.x, 1) - Math.max(ndc.min.x, -1), h = Math.min(ndc.max.y, 1) - Math.max(ndc.min.y, -1);
    return {width: +(w / 2).toFixed(3), height: +(h / 2).toFixed(3)};
  };
  globalThis.home3D = {stats: readStats};
  return {
    stats: readStats,
    setSelectedRoom(id) {
      if (disposed) return;
      selectedId = id;
      overview.setSelectedRoom(id);
      invalidate();
    },
    /** #184 light preset: 'day' | 'evening' | 'night'. */
    setLight,
    light: () => lightName,
    /** Rebuild from the caller's current looks and room sizes (after an edit). Scanned assets stay cached. */
    update() {
      if (disposed) return;
      readRooms();
      swap();
      upgrade();
    },
    dispose,
  };
}
