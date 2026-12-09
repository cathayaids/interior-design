// Styled dollhouse of the accepted HomeModel. The plan stays in world metres so a shared partition is drawn
// once, with the same openings as the plan and room views. Each room wears its own look: the floor and wall
// materials of its style and the same furniture the single-room view builds (scene.js), so the whole home and
// a room read as one design. Walls are cut at a real height so the rooms stay visible from above.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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
export { fitHomeOverview } from './scene-cover.js';

/** Walls are drawn at true scale and cut here (metres), so furniture and rooms stay visible from above. */
export const CUT_HEIGHT = 1.1;
const FLOOR_DEPTH = 0.10;
const CAP_DEPTH = 0.012;
const SPAN_EPSILON = 1e-7;
const WALL_TILE = 1.6;
const SUN_DIRECTION = new T.Vector3(-0.45, 1, 0.35);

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
  const band = Math.min(0.14, span * 0.08), edge = 0.07;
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
};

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
function furnishRoom(room, size, look, assets, materials, request) {
  if (!size?.shape || size.shape.roomId !== room.id) return null;
  const geometry = roomLayout(size);
  const excluded = new Set(fitToShape(size, geometry).map(issue => issue.key));
  const group = frameGroup(size.shape.frame);
  group.name = `furniture:${room.id}`;
  group.userData.roomId = room.id;
  let built = null;
  let painter = null;
  const surfaces = new Map();
  const moved = [];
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
      if (excluded.has(key) || item.hanging || item.wall || item.hidden) continue;
      moved.push(pivot);
    }
    for (const pivot of moved) group.add(pivot);
  } catch {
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
    ink: new T.MeshBasicMaterial({color: '#1f1d1a', opacity: 0.88, transparent: true, depthWrite: false}),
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
    return scanned(assets, look.floorTex, look.floor, {envMapIntensity: 0.6}) || drawnSurface(look.floorType, tint);
  };
  const renderPieces = ({room, size, look, assets, materials}) => furnishRoom(room, size, look, assets, materials, requestRender);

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
  const glass = new T.MeshPhysicalMaterial({color: '#bcd3da', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.38});
  const threshold = matte('#947756');
  const capMaterial = matte('#3b3631');
  const wallHeight = new Map(home.rooms.map(room => [room.id, room.ceiling ?? storeys.get(room.storey)?.height ?? defaultHeight]));
  const wallMaterials = new Map();
  const wallMaterial = (feel, assets) => {
    const key = [feel?.wall, feel?.wallTex, assets?.tex?.[feel?.wallTex]?.diff?.uuid].join('|');
    if (wallMaterials.has(key)) return wallMaterials.get(key);
    const tint = color(feel?.wall, STYLES.muji.wall);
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

  for (const wall of home.walls ?? []) {
    const [x, z] = wall.a;
    const dx = wall.b[0] - x, dz = wall.b[1] - z;
    const length = Math.hypot(dx, dz);
    if (length <= SPAN_EPSILON) continue;
    const fullHeight = wall.height ?? (Math.max(wallHeight.get(wall.left) ?? 0, wallHeight.get(wall.right) ?? 0) || defaultHeight);
    const height = Math.min(fullHeight, CUT_HEIGHT);
    const {parts, cuts} = wallParts(length, height, openingsByWall.get(wall.id) ?? []);
    const leftId = wall.left ?? wall.right;
    const rightId = wall.right ?? wall.left;
    const wallGroup = new T.Group();
    wallGroup.name = `wall:${wall.id}`;
    wallGroup.position.set(x, 0, z);
    wallGroup.rotation.y = Math.atan2(-dz, dx);
    model.add(wallGroup);
    if (parts.length) {
      const geometry = wallGeometry(parts, wall.thickness);
      const solid = new T.Mesh(geometry, capMaterial);
      const neighbors = [rooms.get(leftId), rooms.get(rightId)];
      const wallView = {id: wall.id, solid, rooms: neighbors};
      refreshWall(wallView);
      for (const room of new Set(neighbors)) room?.walls.push(wallView);
      solid.castShadow = solid.receiveShadow = true;
      wallGroup.add(solid);
      targets.push(solid);
      // A dark band on the cut edge reads as a drawn section, like the plan's wall line.
      const tops = parts.filter(part => Math.abs(part.top - height) < 1e-6);
      if (tops.length) {
        const caps = tops.map(({start, end}) => new T.BoxGeometry(end - start, CAP_DEPTH, wall.thickness + 0.004)
          .translate((start + end) / 2, height + CAP_DEPTH / 2, 0));
        const capGeometry = mergeGeometries(caps);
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
      insert.name = `opening:${opening.id}`;
      insert.position.set((start + end) / 2, window ? sill + paneHeight / 2 : sill + 0.003, 0);
      wallGroup.add(insert);
      targets.push(insert);
    }
  }

  const columnMaterial = matte(STYLES.muji.wall);
  for (const column of home.columns ?? []) {
    const height = Math.min(column.height ?? storeys.get(column.storey)?.height ?? defaultHeight, CUT_HEIGHT);
    const solid = new T.Mesh(slabGeometry(column.polygon, {depth: height, up: false}), columnMaterial);
    solid.name = `column:${column.id}`;
    solid.castShadow = true;
    model.add(solid);
    targets.push(solid);
  }

  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model);
  const ray = new T.Raycaster();
  function setSelectedRoom(id) {
    if (selected) selected.visible = false;
    selected = rooms.get(id)?.highlight ?? null;
    if (selected) selected.visible = true;
  }
  setSelectedRoom(selectedRoomId);
  return {
    model, bounds, setSelectedRoom,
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
      if (previous) {
        model.remove(previous.group);
        previous.release();
      }
      if (view.pieces) {
        model.add(view.pieces.group);
        view.pieces.group.updateWorldMatrix(false, true);
      }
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
      for (const {pieces} of rooms.values()) {
        if (pieces) {
          model.remove(pieces.group);
          pieces.release();
        }
      }
      rooms.clear();
      const geometries = new Set();
      const materials = new Set([glass, threshold, capMaterial, columnMaterial, ...Object.values(selectionMaterials), ...wallMaterials.values()]);
      model.traverse(object => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) for (const material of [object.material].flat()) materials.add(material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      targets.length = 0;
      model.clear();
    },
  };
}

function unobstructedAreas(view, controls) {
  let areas = [{left:0, top:0, right:view.width, bottom:view.height}];
  for (const control of controls) {
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    // Reserve a small gap outside the card and its shadow.
    const left = box.left - view.left - 8, top = box.top - view.top - 8;
    const right = box.right - view.left + 8, bottom = box.bottom - view.top + 8;
    areas = areas.flatMap(area => {
      if (left >= area.right || right <= area.left || top >= area.bottom || bottom <= area.top) return [area];
      return [
        {...area, right:left},
        {...area, left:right},
        {...area, bottom:top},
        {...area, top:bottom},
      ].filter(rect => rect.right > rect.left && rect.bottom > rect.top);
    });
  }
  return areas;
}

/** Fit the visible frame to the current orbit, including where the sun projects the model onto the ground. */
function fitHomeViewport(camera, bounds, view, groundY, padding, areas) {
  camera.updateMatrixWorld();
  const extent = new T.Box2();
  const point = new T.Vector3();
  const shadowDrop = (bounds.max.y - groundY) / SUN_DIRECTION.y;
  for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) {
    extent.expandByPoint(point.set(x, bounds.min.y, z).applyMatrix4(camera.matrixWorldInverse));
    extent.expandByPoint(point.set(x, bounds.max.y, z).applyMatrix4(camera.matrixWorldInverse));
    extent.expandByPoint(point.set(x - SUN_DIRECTION.x * shadowDrop, groundY, z - SUN_DIRECTION.z * shadowDrop)
      .applyMatrix4(camera.matrixWorldInverse));
  }
  const size = extent.getSize(new T.Vector2());
  const center = extent.getCenter(new T.Vector2());
  const midX = view.width / 2, midY = view.height / 2;
  let fit;
  for (const {left, top, right, bottom} of areas) {
    const scale = Math.min((right - left) / size.x, (bottom - top) / size.y) / padding;
    const halfWidth = size.x * scale / 2, halfHeight = size.y * scale / 2;
    const x = T.MathUtils.clamp(midX, left + halfWidth, right - halfWidth);
    const y = T.MathUtils.clamp(midY, top + halfHeight, bottom - halfHeight);
    const shift = (x - midX) ** 2 + (y - midY) ** 2;
    if (!fit || scale > fit.scale || (scale === fit.scale && shift < fit.shift)) fit = {scale, x, y, shift};
  }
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
  return acrossX ? new T.Vector3(0.35, 1.45, 1) : new T.Vector3(1, 1.45, 0.35);
}

/** Aim the sun's shadow camera at the whole home so every room casts and receives soft shadows. */
function aimSun(sun, bounds) {
  const center = bounds.getCenter(new T.Vector3());
  const radius = Math.max(bounds.getSize(new T.Vector3()).length() / 2, 1);
  sun.position.copy(SUN_DIRECTION).normalize().multiplyScalar(radius * 2.2).add(center);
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
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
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
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
  scene.add(new T.HemisphereLight('#fffaf2', '#b8ab98', 0.75));
  const sun = new T.DirectionalLight('#fff3df', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const ground = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({opacity: 0.16}));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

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
  const startOrbit = () => { orbiting = true; };
  const endOrbit = () => { orbiting = false; inputIdleAt = performance.now() + 80; };
  const invalidate = () => {
    if (disposed || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (!view) return;
      fitHomeViewport(camera, overview.bounds, view, ground.position.y, framePadding, frameAreas);
      renderer.render(scene, camera);
    });
  };
  requestPaint = invalidate;
  const settle = () => {
    aimSun(sun, overview.bounds);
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
    frameAreas = unobstructedAreas(bounds, frameControls);
    aspect = width / height;
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, coarse ? 1.5 : 1.75));
    renderer.setSize(width, height, false);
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
      fitHomeOverview(coverCamera, overview.bounds, COVER_ASPECT, initialDirection(overview.bounds, COVER_ASPECT));
      overview.setSelectedRoom(null);
      try { return renderSceneCover(renderer, scene, coverCamera); }
      finally { overview.setSelectedRoom(selectedId); }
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
  observer.observe(container);
  for (const control of frameControls) observer.observe(control);
  resize();
  upgrade();
  return {
    setSelectedRoom(id) {
      if (disposed) return;
      selectedId = id;
      overview.setSelectedRoom(id);
      invalidate();
    },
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
