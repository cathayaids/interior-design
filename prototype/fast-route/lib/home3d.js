// Architectural cutaway of the accepted HomeModel. The plan stays in world metres so a shared partition is
// drawn once, with the same openings as the plan and room views. The accessible room picker lives beside it.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slabGeometry } from './home-shell.js';
import { STYLES } from './taste.js';
import { roomLayout, fromFrame } from './layout.js';
import { fitToShape, shapePieces } from './home-model.js';

// Compress the vertical axis of the cutaway so the rooms stay visible, including the wall above a doorway.
const WALL_RISE = 0.42;
const FLOOR_DEPTH = 0.10;
const SPAN_EPSILON = 1e-7;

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

const overviewPieces = {
  bed:[.55,'sofa'], sofa:[.75,'sofa'], chair:[.7,'chairFabric'],
  table:[.46,'woodAccent'], dtable:[.75,'woodAccent'], dchair:[.55,'chairFabric'],
  desk:[.75,'woodAccent'], sideboard:[.5,'cabinet'], cabinet:[1.85,'cabinet'],
  counter:[.9,'cabinet'], island:[.9,'cabinet'], fridge:[1.7,'metal'],
  vanity:[.85,'cabinet'], toilet:[.55,'wall'], shower:[.1,'accent'],
  petPerch:[.86,'cabinet'], storageWall:[1.85,'cabinet'],
};

function furnishRoom(model, room, size, look) {
  if (!size?.shape || size.shape.roomId !== room.id) return;
  const geometry = roomLayout(size);
  const excluded = new Set(fitToShape(size, geometry).map(issue => issue.key));
  const pieces = shapePieces(geometry);
  const furnished = new T.Group();
  furnished.name = `furniture:${room.id}`;
  const frame = size.shape.frame;
  for (const piece of pieces) {
    const type = piece.key.split(':')[0];
    const definition = overviewPieces[type];
    if (!definition || excluded.has(piece.key) || piece.hanging) continue;
    const height = piece.h ?? definition[0];
    const quarter = Math.abs(Math.round(piece.turn / (Math.PI / 2))) % 2;
    const sizes = quarter ? [piece.sz,piece.sx] : [piece.sx,piece.sz];
    const [x,z] = fromFrame([piece.x,piece.z],frame);
    const base = new T.Mesh(new T.BoxGeometry(sizes[0],height * WALL_RISE,sizes[1]),
      matte(color(look[definition[1]],STYLES.muji.cabinet)));
    base.position.set(x,height / 2 * WALL_RISE,z);
    base.rotation.y = frame.rotation + (frame.mirror ? -piece.turn : piece.turn);
    base.name = piece.key;
    furnished.add(base);
  }
  model.add(furnished);
}

/** Build the scene without a renderer, so the geometry and pointer behaviour are independently testable. */
export function buildHomeOverview(home, {selectedRoomId, selectableRoomIds, lookForRoom = () => STYLES.muji, sizeForRoom} = {}) {
  const model = new T.Group();
  const rooms = new Map();
  const looks = new Map();
  const targets = [];
  const selectables = selectableRoomIds == null ? null : new Set(selectableRoomIds);
  const storeys = new Map((home.storeys ?? []).map(storey => [storey.id, storey]));
  const defaultHeight = home.storeys?.[0]?.height ?? 2.8;
  let selected = null, disposed = false;

  for (const room of home.rooms) {
    const look = lookForRoom(room) ?? STYLES.muji;
    looks.set(room.id, look);
    const circulation = room.type === '走道';
    const selectable = !circulation && (!selectables || selectables.has(room.id));
    const tint = color(circulation ? look.wall : look.floor, STYLES.muji.floor);
    const floor = new T.Mesh(slabGeometry(room.polygon, {depth: FLOOR_DEPTH}), matte(tint));
    floor.name = `floor:${room.id}`;
    if (selectable) floor.userData.roomId = room.id;
    model.add(floor);
    targets.push(floor);
    if (!selectable) continue;
    if (sizeForRoom) furnishRoom(model,room,sizeForRoom(room),look);

    const outline = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(room.polygon.map(([x, z]) => new T.Vector3(x, 0.015, z))),
      new T.LineBasicMaterial({color: '#3f5246'}),
    );
    outline.name = `selection:${room.id}`;
    outline.visible = false;
    model.add(outline);
    rooms.set(room.id, {floor, tint, outline});
  }

  const openingsByWall = new Map();
  for (const opening of home.openings ?? []) {
    if (!openingsByWall.has(opening.wall)) openingsByWall.set(opening.wall, []);
    openingsByWall.get(opening.wall).push(opening);
  }
  const glass = new T.MeshStandardMaterial({color: '#8fafb9', roughness: 0.24, transparent: true, opacity: 0.66});
  const threshold = matte('#947756');
  const wallHeight = new Map(home.rooms.map(room => [room.id, room.ceiling ?? storeys.get(room.storey)?.height ?? defaultHeight]));

  for (const wall of home.walls ?? []) {
    const [x, z] = wall.a;
    const dx = wall.b[0] - x, dz = wall.b[1] - z;
    const length = Math.hypot(dx, dz);
    if (length <= SPAN_EPSILON) continue;
    const height = wall.height ?? (Math.max(wallHeight.get(wall.left) ?? 0, wallHeight.get(wall.right) ?? 0) || defaultHeight);
    const {parts, cuts} = wallParts(length, height, openingsByWall.get(wall.id) ?? []);
    const feel = looks.get(wall.left) ?? looks.get(wall.right);
    const otherFeel = looks.get(wall.right);
    const tint = color(feel?.wall, STYLES.muji.wall);
    if (otherFeel && otherFeel !== feel) tint.lerp(color(otherFeel.wall, STYLES.muji.wall), 0.5);
    const wallGroup = new T.Group();
    wallGroup.name = `wall:${wall.id}`;
    wallGroup.position.set(x, 0, z);
    wallGroup.rotation.y = Math.atan2(-dz, dx);
    model.add(wallGroup);
    if (parts.length) {
      const pieces = parts.map(({start, end, bottom, top}) =>
        new T.BoxGeometry(end - start, (top - bottom) * WALL_RISE, wall.thickness)
          .translate((start + end) / 2, (bottom + top) / 2 * WALL_RISE, 0));
      const geometry = mergeGeometries(pieces);
      for (const piece of pieces) piece.dispose();
      const solid = new T.Mesh(geometry, matte(tint));
      wallGroup.add(solid);
      targets.push(solid);
    }
    for (const {opening, start, end, sill, head} of cuts) {
      // A threshold marks a door or passage without guessing a swing. A window has a thin pane inside its cut.
      const window = opening.kind === 'window';
      const insert = new T.Mesh(new T.BoxGeometry(end - start, window ? (head - sill) * WALL_RISE : 0.006,
        window ? Math.min(0.02, wall.thickness * 0.45) : wall.thickness), window ? glass : threshold);
      insert.name = `opening:${opening.id}`;
      insert.position.set((start + end) / 2, window ? (sill + head) / 2 * WALL_RISE : sill * WALL_RISE + 0.003, 0);
      wallGroup.add(insert);
      targets.push(insert);
    }
  }

  const columnMaterial = matte(STYLES.muji.wall);
  for (const column of home.columns ?? []) {
    const height = (column.height ?? storeys.get(column.storey)?.height ?? defaultHeight) * WALL_RISE;
    const solid = new T.Mesh(slabGeometry(column.polygon, {depth: height, up: false}), columnMaterial);
    solid.name = `column:${column.id}`;
    model.add(solid);
    targets.push(solid);
  }

  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model);
  const ray = new T.Raycaster();
  function setSelectedRoom(id) {
    if (selected) {
      selected.outline.visible = false;
      selected.floor.material.color.copy(selected.tint);
    }
    selected = rooms.get(id) ?? null;
    if (selected) {
      selected.outline.visible = true;
      selected.floor.material.color.copy(selected.tint).lerp(color('#819984'), 0.55);
    }
  }
  setSelectedRoom(selectedRoomId);
  return {
    model, bounds, setSelectedRoom,
    roomAt(camera, pointer) {
      ray.setFromCamera(pointer, camera);
      return ray.intersectObjects(targets, false)[0]?.object.userData.roomId ?? null;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const materials = new Set([glass, threshold, columnMaterial]);
      model.traverse(object => {
        object.geometry?.dispose();
        if (object.material) materials.add(object.material);
      });
      for (const material of materials) material.dispose();
      targets.length = 0;
      model.clear();
    },
  };
}

/** Project the model bounds onto the camera axes, then center and fit them to the current viewport. */
export function fitHomeOverview(camera, bounds, aspect, direction = new T.Vector3(0.85, 1.75, 1.25)) {
  const center = bounds.getCenter(new T.Vector3());
  const distance = Math.max(bounds.getSize(new T.Vector3()).length(), 1) * 2;
  camera.position.copy(direction).normalize().multiplyScalar(distance).add(center);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const point = new T.Vector3();
  let halfWidth = 0, halfHeight = 0;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
    for (const z of [bounds.min.z, bounds.max.z]) {
      point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      halfWidth = Math.max(halfWidth, Math.abs(point.x));
      halfHeight = Math.max(halfHeight, Math.abs(point.y));
    }
  }
  halfHeight = Math.max(halfHeight, halfWidth / aspect) * 1.18;
  camera.left = -halfHeight * aspect;
  camera.right = halfHeight * aspect;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.near = 0.01;
  camera.far = distance * 3;
  camera.updateProjectionMatrix();
  return center;
}

/** Mount a demand-rendered viewport. Returns null when WebGL is unavailable so the caller can keep its 2D plan. */
export function mountHome3D(container, home, options = {}) {
  if (!home?.rooms?.length) return null;
  let renderer;
  try { renderer = new T.WebGLRenderer({alpha: true, antialias: true}); } catch { return null; }
  const overview = buildHomeOverview(home, options);
  const scene = new T.Scene();
  scene.add(overview.model, new T.HemisphereLight('#ffffff', '#a3998a', 2.1));
  const light = new T.DirectionalLight('#fff5e3', 2.0);
  light.position.set(-4, 8, 3);
  scene.add(light);
  const camera = new T.OrthographicCamera();
  const canvas = renderer.domElement;
  canvas.className = 'home-overview-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {display: 'block', width: '100%', height: '100%'});
  container.append(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minPolarAngle = 0.1;
  controls.maxPolarAngle = Math.PI * 0.38;
  controls.minZoom = 0.65;
  controls.maxZoom = 3;
  let frame = null, gesture = null, disposed = false;
  const invalidate = () => {
    if (disposed || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      renderer.render(scene, camera);
    });
  };
  const resize = () => {
    const {width, height} = container.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    const direction = camera.position.clone().sub(controls.target);
    const center = fitHomeOverview(camera, overview.bounds, width / height, direction.lengthSq() ? direction : undefined);
    controls.target.copy(center);
    controls.update();
    invalidate();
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
    observer.disconnect();
    controls.removeEventListener('change', invalidate);
    controls.dispose();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('webglcontextlost', onLost);
    overview.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  controls.addEventListener('change', invalidate);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('webglcontextlost', onLost);
  // Choose the initial oblique camera before the first resize. Later resizes keep the user's orbit angle.
  controls.target.copy(fitHomeOverview(camera, overview.bounds, 1));
  observer.observe(container);
  resize();
  return {
    setSelectedRoom(id) {
      if (disposed) return;
      overview.setSelectedRoom(id);
      invalidate();
    },
    dispose,
  };
}
