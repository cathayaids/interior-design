// Real-time room preview (Three.js, WebGL). Built to look good and stay light:
//  - demand rendering: a frame is drawn only when the camera or the look changes
//  - while dragging: plain pass at a lower pixel ratio; once settled: full detail + ambient occlusion
//  - one shadow map, rendered once (the scene is static)
//  - procedural materials, one 100KB HDRI for reflections; everything is disposed on unmount
// This module is loaded lazily (dynamic import) so the first screen never pays for it.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRenderScheduler } from './render-scheduler.js';
import { COVER_ASPECT, fitHomeOverview, renderSceneCover, renderSceneImage, scheduleSceneCover } from './scene-cover.js';
import { buildScene, loadAssets, loadCatalogModels, loadRoomShell, pieceItems } from './scene.js';
import { pieceInfo, piecesFor, ADDABLE, RESIZE } from './edit-furniture-catalog.js';
import { snapSize } from './edit-commands.js';
import { createPainter, isSurface } from './materials3d.js';
import { createModelLibrary } from './model-library.js';
import { createMinimap } from './minimap.js';
import { usesShape, frameShape, shapeRoomId, shapeExtent, snapToShape, cutAway, pointIn, slabGeometry, wallGeometry, cornerExtensions } from './home-shell.js';

import { movableObjects, roomEntry, roomLayout, quarter, turnAbout, ROOM as DEFAULT_ROOM } from './layout.js';

/* ---------------- editing in 3D: pure helpers (exported for tests) ---------------- */
/**
 * Which material groups of a multi-face surface mesh (a HomeModel wall: [left, right, edges]) a target names, or null
 * when the whole mesh is meant (plain surfaces, or a target such as wall:<id> that covers every face).
 */
export function faceGroupsFor(mesh, target) {
  const ud = mesh.userData;
  if (!target || !ud.faceSurfaces) return null;
  const hit = ud.faceSurfaces.map((k, i) => (k === target || ud.faceAliases?.[i]?.includes(target) ? i : -1)).filter((i) => i >= 0);
  return hit.length && hit.length < ud.faceSurfaces.length ? hit : null;
}
/** A geometry holding only the triangles of the given groups (an indexed source is expanded first). */
export function groupSubset(geo, groups) {
  const flat = geo.index ? geo.toNonIndexed() : geo, pos = flat.attributes.position, parts = [];
  for (const i of groups) { const gr = flat.groups.find((x) => x.materialIndex === i); if (gr) parts.push(pos.array.subarray(gr.start * 3, (gr.start + gr.count) * 3)); }
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  if (flat !== geo) flat.dispose();
  return new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(out, 3));
}
const QUARTER = Math.PI / 2;
const cm = (v) => Math.round(v * 100) / 100;
/** Arrow keys move the selected piece this far (metres). */
export const STEP = 0.05;
/** A dragged piece is pulled flat against a wall once its edge comes this close (metres). */
export const WALL_SNAP = 0.12;
// Pieces that only move with another one: picking them picks their owner (see roomLayout companions).
// Bedside tables are picked on their own (they follow the bed until moved on their own, see layout.js).
const OWNER = {};
const COMPANIONS = { sofa: ['lamp', 'sidetable'], bed: ['nightA', 'nightB'] };

/** The piece a pick or a command acts on: bedside tables belong to the bed, dining / desk chairs to their table. */
export function ownerOf(key, layout) {
  if (OWNER[key]) return OWNER[key];
  if (key?.startsWith('dchair:') && layout?.anchor?.key) return layout.anchor.key;
  return key;
}
/** Keys that move and turn together with `key`, among `keys` (an item map drops companions placed on their own). */
export function companionsOf(key, keys) {
  const items = Array.isArray(keys) ? null : keys, list0 = items ? Object.keys(items) : keys;
  const list = COMPANIONS[key] ?? (key === 'dtable' || key === 'desk' ? list0.filter((k) => k.startsWith('dchair:')) : []);
  return list.filter((k) => list0.includes(k) && !items?.[k]?.detached);
}
/**
 * Resize by dragging an edge grip: the piece grows on both sides of its centre along the grip's axis ('x' or 'z' of
 * the piece's own, unturned frame). `local` is the pointer's distance from the centre along that axis (metres).
 * Returns the snapped {w, d} (RESIZE rules), or null when the piece cannot be resized.
 */
export function resizeFromGrip(key, { bx, bz }, axis, local) {
  const half = Math.abs(local);
  return axis === 'x' ? snapSize(key, 2 * half, bz) : snapSize(key, bx, 2 * half);
}
/** The axes a piece can be resized along: the rug both, the bed only across its width (the shorter side). */
export function gripAxes(key, { bx, bz }) {
  const spec = RESIZE[key];
  if (!spec) return [];
  return spec.widths ? [bx <= bz ? 'x' : 'z'] : ['x', 'z'];
}
/** Keep a footprint inside the room and pull it flat against a wall when it comes within `snap`. Positions in whole centimetres. */
export function snapToWalls({ x, z }, { sx, sz }, room, snap = WALL_SNAP) {
  const fit = (c, s, half) => {
    const lo = -half + s / 2, hi = half - s / 2;
    if (lo >= hi) return 0;
    const v = Math.min(hi, Math.max(lo, c));
    return v - lo < snap ? lo : hi - v < snap ? hi : cm(v);
  };
  return { x: fit(x, sx, room.w / 2), z: fit(z, sz, room.d / 2) };
}
/**
 * Arrow key → one STEP along the room axis closest to that direction on screen.
 * `forward` is where the camera looks, flattened onto the floor.
 */
export function arrowStep(key, forward) {
  const dir = { ArrowUp: [forward.x, forward.z], ArrowDown: [-forward.x, -forward.z],
    ArrowRight: [-forward.z, forward.x], ArrowLeft: [forward.z, -forward.x] }[key];
  if (!dir) return null;
  const [vx, vz] = dir;
  return Math.abs(vx) >= Math.abs(vz) ? { x: Math.sign(vx) * STEP, z: 0 } : { x: 0, z: Math.sign(vz) * STEP };
}
const TAU = Math.PI * 2;
/** An angle in [0, 2π), with float noise near a whole turn folded to 0. */
export const normAngle = (a) => { const r = ((a % TAU) + TAU) % TAU; return r > TAU - 1e-9 ? 0 : r; };
/** Absolute angle after one more quarter turn (R, the 90° button), in [0, 2π). */
export const nextTurn = (turn = 0) => normAngle(turn + QUARTER);
/** The rotation ring's default step. */
export const RING_STEP = Math.PI / 12;
/** Snap an absolute angle to the ring's 15° steps unless `free` (Shift held). */
export const snapAngle = (ry, free = false, step = RING_STEP) => normAngle(free ? ry : Math.round(ry / step) * step);
/** Whole degrees for the angle label. */
export const degrees = (ry) => Math.round(T.MathUtils.radToDeg(normAngle(ry))) % 360;
/** A piece's size before any turn: roomLayout swaps sx / sz for odd quarter turns. */
export const baseSize = (it) => (quarter(it.turn ?? 0) % 2 === 1 ? { bx: it.sz, bz: it.sx } : { bx: it.sx, bz: it.sz });
/** Half extents of a piece's footprint turned by `turn` (axis-aligned box around the turned rectangle). */
const halfExtent = ({ bx, bz }, turn) => { const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn)); return { hx: (bx * c + bz * s) / 2, hz: (bx * s + bz * c) / 2 }; };
/** Turn point `p` about `centre` by `angle` (three.js rotation.y convention). */
export const rotateAbout = (p, centre, angle) => {
  const c = Math.cos(angle), s = Math.sin(angle), dx = p.x - centre.x, dz = p.z - centre.z;
  return { x: centre.x + dx * c + dz * s, z: centre.z - dx * s + dz * c };
};

/**
 * Where `cmd` would put a piece and its companions: [{key, x, z, turn}]. `at` overrides a move's target
 * (the validator's clamped spot); `room` ({w, d}) slides a turned group back inside the walls as roomLayout does.
 * Null for commands that do not place an existing piece.
 */
export function ghostPoses(cmd, items, at = null, room = null) {
  if (cmd?.op === 'moveGroup') {   // AD-099: every member and the companions that go along, all by the same shift
    const out = new Map();
    for (const target of cmd.targets ?? []) {
      if (!items[target]) continue;
      for (const k of [target, ...companionsOf(target, items)]) if (items[k] && !out.has(k)) out.set(k, { key: k, x: items[k].x + cmd.dx, z: items[k].z + cmd.dz, turn: items[k].turn ?? 0 });
    }
    return out.size ? [...out.values()] : null;
  }
  const main = items[cmd?.target];
  if (!main) return null;
  const keys = [cmd.target, ...(cmd.op === 'remove' ? [] : companionsOf(cmd.target, items))];
  if (cmd.op === 'move') {
    const dx = (at?.x ?? cmd.x) - main.x, dz = (at?.z ?? cmd.z) - main.z;
    return keys.map((k) => ({ key: k, x: items[k].x + dx, z: items[k].z + dz, turn: items[k].turn ?? 0 }));
  }
  if (cmd.op === 'rotate') {
    // any angle: companions turn about the main piece's centre (exact quarter turns go through roomLayout's own turnAbout)
    const delta = cmd.ry - (main.turn ?? 0), q = Math.abs(delta / QUARTER - Math.round(delta / QUARTER)) < 1e-9 ? quarter(delta) : null;
    const poses = keys.map((k) => {
      const p = q !== null ? turnAbout(items[k], main, q) : rotateAbout(items[k], main, delta);
      const turn = normAngle((items[k].turn ?? 0) + delta);
      return { key: k, x: p.x, z: p.z, turn, ...halfExtent(baseSize(items[k]), turn) };
    });
    if (!room) return poses.map(({ key, x, z, turn }) => ({ key, x, z, turn }));
    // like roomLayout: a turned group that would stick through a wall slides back in
    const span = (a, h) => [Math.min(...poses.map((p) => p[a] - p[h])), Math.max(...poses.map((p) => p[a] + p[h]))];
    const push = ([lo, hi], half) => (lo < -half ? -half - lo : hi > half ? half - hi : 0);
    const dx = push(span('x', 'hx'), room.w / 2), dz = push(span('z', 'hz'), room.d / 2);
    return poses.map((p) => ({ key: p.key, x: p.x + dx, z: p.z + dz, turn: p.turn }));
  }
  if (cmd.op === 'remove' || cmd.op === 'restore') return keys.map((k) => ({ key: k, x: items[k].x, z: items[k].z, turn: items[k].turn ?? 0 }));
  return null;
}

// What has to be rebuilt rather than moved: the shell, and each piece's base size / kind.
const shellOf = (g) => JSON.stringify([g.room, g.window, g.cabinet, g.space ?? null, Boolean(g.layout.noCabinet), Boolean(g.layout.noCurtain), g.shape && !g.shape.legacy ? g.shape : null]);
const shapeOf = (it) => {
  const { bx, bz } = baseSize(it);
  return [bx, bz, it.h, it.t, it.label, it.ry, it.own, it.model, it.productId, it.variant]
    .map((v) => (typeof v === 'number' ? Math.round(v * 1000) : v ?? '')).join('|');
};
const sameAngle = (a, b) => { const d = Math.abs(normAngle(a ?? 0) - normAngle(b ?? 0)); return Math.min(d, TAU - d) < 1e-4; };
const samePose = (a, b) => Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.z - b.z) < 1e-4 && sameAngle(a.turn, b.turn);

/**
 * How to get from the built scene to `next` (both roomLayout results). `built` maps key → item for every pivot in
 * the scene, with `hidden:true` for pieces that are currently taken out. Moves, turns, removals and restores of
 * built pieces are transform / visibility changes; a new piece, a new size or a different shell needs a rebuild.
 * @returns {{rebuild:boolean, moved:string[], hidden:string[], shown:string[]}}
 */
export function diffPieces(builtGeometry, built, next) {
  const out = { rebuild: false, moved: [], hidden: [], shown: [] };
  if (shellOf(builtGeometry) !== shellOf(next)) return { ...out, rebuild: true };
  // a piece the homeowner hid (room list) is treated like one taken out: still built, just not shown
  const after = Object.fromEntries(Object.entries(pieceItems(next)).filter(([, it]) => !it.hidden));
  for (const [key, it] of Object.entries(after)) {
    const was = built[key];
    if (!was || shapeOf(was) !== shapeOf(it)) return { ...out, rebuild: true };
    if (was.hidden) out.shown.push(key);
    if (!samePose(was, it)) out.moved.push(key);
  }
  for (const [key, was] of Object.entries(built)) if (!after[key] && !was.hidden) out.hidden.push(key);
  return out;
}

/* ---------------- editing in 3D: selection, drag, keyboard, touch, AI preview ---------------- */
const TONE = { ok: '#3c9a62', blocked: '#d2453b', remove: '#d4892b', change: '#d4892b' };
const INK = '#29251f', PAPER = '#fff4dc';
const HANDLE_PX = 44;        // touch-sized rotate button, CSS pixels
const LONG_PRESS_MS = 450;

function roundedRect(w, d, r) {
  const s = new T.Shape(), x0 = -w / 2, z0 = -d / 2;
  s.moveTo(x0 + r, z0); s.lineTo(x0 + w - r, z0); s.quadraticCurveTo(x0 + w, z0, x0 + w, z0 + r);
  s.lineTo(x0 + w, z0 + d - r); s.quadraticCurveTo(x0 + w, z0 + d, x0 + w - r, z0 + d);
  s.lineTo(x0 + r, z0 + d); s.quadraticCurveTo(x0, z0 + d, x0, z0 + d - r);
  s.lineTo(x0, z0 + r); s.quadraticCurveTo(x0, z0, x0 + r, z0);
  return s;
}
/** A flat rounded frame lying on the floor around a sx × sz footprint. */
function frameGeometry(sx, sz, width, pad) {
  const ow = sx + pad * 2, od = sz + pad * 2, r = Math.min(0.09, ow / 4, od / 4);
  const outer = roundedRect(ow, od, r);
  outer.holes.push(new T.Path(roundedRect(ow - width * 2, od - width * 2, Math.max(0.002, r - width)).getPoints(6)));
  return new T.ShapeGeometry(outer, 6).rotateX(Math.PI / 2);
}
function handleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(41,37,31,.88)'; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
  x.strokeStyle = PAPER; x.lineWidth = 9; x.lineCap = 'round';
  const a0 = -Math.PI * 0.2, a1 = Math.PI * 1.35, r = 29;
  x.beginPath(); x.arc(64, 64, r, a0, a1); x.stroke();
  // arrow head at the end of the arc, pointing along it (clockwise)
  const hx = 64 + r * Math.cos(a1), hy = 64 + r * Math.sin(a1), tx = -Math.sin(a1), ty = Math.cos(a1);
  x.fillStyle = PAPER; x.beginPath();
  x.moveTo(hx + tx * 17, hy + ty * 17); x.lineTo(hx - ty * 14 - tx * 4, hy + tx * 14 - ty * 4); x.lineTo(hx + ty * 14 - tx * 4, hy - tx * 14 - ty * 4);
  x.closePath(); x.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/**
 * The editing layer of the live view. It reads the scene's keyed pivots and the current geometry; it never writes
 * the room: every change leaves as an EditCommand through `onCommand`, after `validate` said it is fine.
 */
function createEditor(ctx) {
  const { canvas, camera, controls, scheduler, renderer } = ctx;
  const { onCommand, validate, validateGroup, onGroup, dragValidate, onSelect, onReject, onContextMenu, onPinClick } = ctx.options;
  const ghosts = new T.Scene(), marks = new T.Scene();
  const ghostRoot = new T.Group(), markRoot = new T.Group();
  ghosts.add(new T.HemisphereLight('#ffffff', '#8c8378', 2.2), ghostRoot);
  const key = new T.DirectionalLight('#ffffff', 1.1); key.position.set(2, 5, 3); ghosts.add(key);
  marks.add(markRoot);
  const depthOnly = new T.MeshBasicMaterial({ colorWrite: false });
  const ghostMat = Object.fromEntries(Object.entries(TONE).flatMap(([k, c]) => [[k, 0.5], [`${k}-faint`, 0.22]].map(([name, opacity]) => [name,
    new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.32, transparent: true, opacity, depthWrite: false })])));
  const flat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: T.DoubleSide, toneMapped: false });
  const inkMat = flat(INK, 0.55), paperMat = flat(PAPER, 0.96);
  const toneMat = Object.fromEntries(Object.entries(TONE).map(([k, c]) => [k, flat(c, 0.95)]));
  const edgeMat = new T.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.5, depthTest: false, toneMapped: false });
  const handleMap = handleTexture();
  const handle = new T.Sprite(new T.SpriteMaterial({ map: handleMap, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
  handle.renderOrder = 10; handle.visible = false; marks.add(handle);
  const accentLine = new T.LineBasicMaterial({ color: '#e8a35a', transparent: true, opacity: 0.95, depthTest: false, toneMapped: false });
  const hoverLine = new T.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.75, depthTest: false, toneMapped: false });
  const hoverMat = flat(PAPER, 0.7);
  const ringHitMat = new T.MeshBasicMaterial({ visible: false, side: T.DoubleSide });
  const edgeCache = new Map();   // surface mesh → its outline (kept until the room is rebuilt)
  // the rotation ring's live angle, next to the pointer
  const label = document.createElement('div');
  Object.assign(label.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', display: 'none', zIndex: '3',
    padding: '3px 9px', borderRadius: '999px', background: 'rgba(41,37,31,.88)', color: PAPER, font: '600 13px/1.2 system-ui, sans-serif',
    transform: 'translate(-50%, calc(-100% - 14px))', whiteSpace: 'nowrap' });
  label.setAttribute('aria-hidden', 'true');
  ctx.container?.append(label);
  const pinTex = {};
  const owned = new Set();   // geometries this layer made (ghost clones share the room's geometry and are not listed)
  const mine = (g) => { owned.add(g); return g; };
  const forget = (root) => root.traverse((o) => { if (o.geometry && owned.delete(o.geometry)) o.geometry.dispose(); });

  let selected = null, selection = null, drag = null, press = null, hoverQueued = false, flashTimer = null, disposed = false;
  let together = new Set(), multiMode = false, groupMarks = null;   // AD-099: pieces picked to move together
  let grips = [], sizing = null;   // resize grips of the selected piece, and the resize gesture in progress
  // what the page asked for last: re-applied when the scene is (re)built, so a call made before the room is ready is not lost
  let wanted = null, lastPreview = null;
  const slots = {};          // 'drag' | 'flash' | 'preview:<n>' → {keys, group, tone}
  const ray = new T.Raycaster(), ndc = new T.Vector2();

  const room = () => ctx.room();
  const geo = () => ctx.geometry();
  const items = () => ctx.items();
  const pivotOf = (k) => room()?.pieces?.get(k);
  // surface meshes of the current room: `loose` ones are hit-tested directly, the rest live inside a keyed piece
  let surfaceCache = { room: null, all: [], loose: [] };
  const surfaces = () => {
    const r = room();
    if (surfaceCache.room !== r) {
      const all = [], loose = [];
      r?.scene?.traverse((o) => {
        if (!o.isMesh || !o.userData.surface) return;
        all.push(o);
        let inPiece = false;
        for (let q = o.parent; q && q !== r.scene; q = q.parent) if (q.userData?.key && q.parent === r.scene) inPiece = true;
        if (!inPiece) loose.push(o);
      });
      surfaceCache = { room: r, all, loose };
    }
    return surfaceCache;
  };
  const surfaceMeshes = (target) => surfaces().all.filter((m) => (m.userData.surface === target || m.userData.faceSurfaces?.includes(target) || m.userData.aliases?.includes(target) || m.userData.faceAliases?.some((list) => list?.includes(target))) && visibleInRoom(m));
  const visibleInRoom = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const pickable = (k) => {
    if (isSurface(k)) return true;   // also the ones the cut-away hides (wall:south): the page can select them from its list
    const it = items()[k], p = pivotOf(k); return Boolean(it && p?.visible && !it.hanging && !it.wall);
  };
  const isPiece = (k) => Boolean(k && !isSurface(k) && items()[k]);
  const infoOf = (k) => piecesFor(geo().space ?? '客廳')[String(k).split(':')[0]] ?? pieceInfo(k);
  // locked pieces keep still: no drag, no ring, no 90° button (the validator refuses their commands too)
  const movable = (k) => { const i = infoOf(k); return Boolean(i?.movable && !i.fixed && !items()[k]?.locked); };
  const check = (cmd, via = validate) => {
    if (!via) return { ok: true, reason: '', warnings: [] };
    try { return via(cmd) ?? { ok: false, reason: '', warnings: [] }; } catch (error) { return { ok: false, reason: String(error?.message ?? error), warnings: [] }; }
  };
  const stop = (event) => { event.stopImmediatePropagation(); event.preventDefault(); };
  // The page usually re-renders inside these callbacks and may detach and re-attach the stage, which drops keyboard
  // focus to <body>. Take it back (only from <body>, so a deliberate focus move by the page wins) so R / Delete /
  // arrows keep working right after a click or an edit.
  const tell = (callback, ...args) => {
    const had = document.activeElement === canvas;
    callback?.(...args);
    if (!had) return;
    const back = () => { if (canvas.isConnected && (document.activeElement === document.body || !document.activeElement)) canvas.focus({ preventScroll: true }); };
    back();
    requestAnimationFrame(back);
  };

  /* ----- picking ----- */
  const aim = (event) => {
    const r = canvas.getBoundingClientRect();
    ndc.set((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2);
    ray.setFromCamera(ndc, camera);
  };
  /**
   * What is under the pointer: a pin, the 90° button, the rotation ring, or a piece / surface. `target` is what a click
   * selects (a piece wins over its own surfaces, so the kitchen counter still moves as one), `menuTarget` what a
   * right-click is about (the exact surface: the counter's door, top or handle).
   */
  const pick = (event) => {
    aim(event);
    const pin = pinSprites.length ? ray.intersectObjects(pinSprites, false)[0] : null;
    if (pin) return { pin: pin.object.userData.pinId };
    if (handle.visible && ray.intersectObject(handle, false).length) return { handle: true };
    const grip = grips.length ? ray.intersectObjects(grips.map((g) => g.hit), false)[0] : null;
    if (grip) return { grip: grip.object.userData.grip };
    const scene = room()?.scene;
    const list = [...[...(room()?.pieces?.values() ?? [])].filter((p) => pickable(p.userData.key)), ...surfaces().loose.filter(visibleInRoom)];
    const hit = ray.intersectObjects(list, true).find((h) => h.object.isMesh && h.object.material?.visible !== false);
    // the ring lies on the floor: it wins over the floor and walls behind it, never over a piece standing in front of it
    const ringHit = ring && ray.intersectObject(ring.hit, false)[0];
    if (ringHit && (!hit || ringHit.distance < hit.distance)) return { ring: true };
    if (!hit) return null;
    let pivot = null;
    for (let q = hit.object; q && q !== scene; q = q.parent) if (q.userData?.key && q.parent === scene) pivot = q;
    const key = pivot ? ownerOf(pivot.userData.key, geo().layout) : null, surface = hit.object.userData.surface ?? null;
    const face = hit.object.userData.faceSurfaces?.[hit.face?.materialIndex] ?? surface;   // HomeModel walls: the face under the pointer
    return { key, surface, target: key ?? surface, menuTarget: face ?? key, point: hit.point };
  };
  const floorAt = (event, y) => { aim(event); return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), new T.Vector3()); };

  /* ----- marks: selection frame, box and rotate handle ----- */
  const clearSelectionMarks = () => { if (selection) { forget(selection); selection.removeFromParent(); selection = null; } if (groupMarks) { forget(groupMarks); groupMarks.removeFromParent(); groupMarks = null; } handle.visible = false; ring = null; grips = []; };
  /** Outline of a surface: the edges of each of its meshes, drawn through everything. */
  const outline = (meshes, material, target = null) => {
    const g = new T.Group();
    for (const m of meshes) {
      // a HomeModel wall is one solid with a material group per face: outline only the face(s) the target names
      const faces = faceGroupsFor(m, target), key = faces ? `${m.uuid}:${faces.join(',')}` : m;
      let e = edgeCache.get(key);
      if (!e) {
        const src = faces ? groupSubset(m.geometry, faces) : m.geometry;
        e = new T.EdgesGeometry(src, 30); edgeCache.set(key, e);
        if (faces) src.dispose();
      }
      m.updateWorldMatrix(true, false);
      const line = new T.LineSegments(e, material);
      line.matrixAutoUpdate = false; line.matrix.copy(m.matrixWorld); line.renderOrder = 6;
      g.add(line);
    }
    return g;
  };
  /** Floor frame of a piece, turned with it (any angle). */
  const footFrame = (it, width, pad, material, y = 0.008) => {
    const { bx, bz } = baseSize(it);
    const m = new T.Mesh(mine(frameGeometry(bx, bz, width, pad)), material);
    m.position.set(it.x, y, it.z); m.rotation.y = it.turn ?? 0; m.renderOrder = 5;
    return m;
  };
  /** Box of a piece in its own turned frame, so a piece at 30° gets a tight box. */
  const pieceBox = (pivot) => {
    pivot.updateWorldMatrix(true, true);
    const inv = pivot.matrixWorld.clone().invert(), box = new T.Box3(), part = new T.Box3(), m4 = new T.Matrix4(), top = new T.Box3();
    pivot.traverse((o) => {
      if (o.isSprite) top.expandByObject(o);
      if (!o.isMesh) return;
      o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
      box.union(part.copy(o.geometry.boundingBox).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)));
    });
    return { box, top };
  };
  /** The rotation ring: lies on the floor around the piece; 15° ticks, a knob at the piece's front, a wide invisible grip. */
  const ringFor = (it) => {
    const { bx, bz } = baseSize(it), r = Math.hypot(bx, bz) / 2 + 0.16, g = new T.Group();
    const band = (a, b, mat) => new T.Mesh(mine(new T.RingGeometry(a, b, 96).rotateX(-Math.PI / 2)), mat);
    g.add(band(r - 0.04, r + 0.04, inkMat), band(r - 0.02, r + 0.02, paperMat));
    const ticks = [];
    for (let i = 0; i < 24; i++) {
      const a = i * RING_STEP, len = i % 6 === 0 ? 0.1 : 0.05, c = Math.cos(a), sn = Math.sin(a);
      ticks.push(c * (r + 0.03), 0, -sn * (r + 0.03), c * (r + 0.03 + len), 0, -sn * (r + 0.03 + len));
    }
    const tickGeo = mine(new T.BufferGeometry()); tickGeo.setAttribute('position', new T.Float32BufferAttribute(ticks, 3));
    g.add(new T.LineSegments(tickGeo, hoverLine));
    const knob = new T.Mesh(mine(new T.CircleGeometry(0.055, 24).rotateX(-Math.PI / 2)), paperMat);
    const knobRim = new T.Mesh(mine(new T.CircleGeometry(0.075, 24).rotateX(-Math.PI / 2)), inkMat);
    const turn = it.turn ?? 0;
    for (const k of [knobRim, knob]) { k.position.set(Math.sin(turn) * r, 0.001, Math.cos(turn) * r); g.add(k); }
    const hit = new T.Mesh(mine(new T.RingGeometry(r - 0.1, r + 0.12, 64).rotateX(-Math.PI / 2)), ringHitMat);
    g.add(hit);
    g.position.set(it.x, 0.012, it.z);
    g.traverse((o) => { o.renderOrder = 7; });
    g.updateMatrixWorld(true);
    return { group: g, hit, radius: r };
  };
  // Resize grips: only with a fine pointer on a wide screen; phones get −／＋ buttons in the page's 「選中」 panel instead.
  const fineUI = () => typeof matchMedia !== 'function' || !matchMedia('(max-width: 720px), (pointer: coarse)').matches;
  const resizable = (k) => Boolean(RESIZE[k] && infoOf(k) && !items()[k]?.locked);
  /** Square grips at the middle of the edges the piece can be resized along, turned with it, with a wide invisible grip. */
  const gripsFor = (it) => {
    const size = baseSize(it), g = new T.Group(), out = [];
    for (const axis of gripAxes(it.key, size)) for (const sign of [-1, 1]) {
      const at = axis === 'x' ? [sign * (size.bx / 2 + 0.04), 0.02, 0] : [0, 0.02, sign * (size.bz / 2 + 0.04)];
      const rim = new T.Mesh(mine(new T.PlaneGeometry(0.16, 0.16).rotateX(-Math.PI / 2)), inkMat);
      const face = new T.Mesh(mine(new T.PlaneGeometry(0.11, 0.11).rotateX(-Math.PI / 2)), paperMat);
      const hit = new T.Mesh(mine(new T.PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2)), ringHitMat);
      for (const m of [rim, face, hit]) { m.position.set(...at); g.add(m); }
      face.position.y += 0.001;
      hit.userData.grip = { axis, sign };
      out.push({ hit, axis, sign });
    }
    g.position.set(it.x, 0, it.z); g.rotation.y = it.turn ?? 0;
    g.traverse((o) => { o.renderOrder = 8; });
    g.updateMatrixWorld(true);
    return { group: g, grips: out };
  };
  let ring = null;
  const refreshSelection = () => {
    clearSelectionMarks();
    if (selected && !pickable(selected)) selected = null;
    for (const k of [...together]) if (!isPiece(k) || !pickable(k)) together.delete(k);
    if (together.size >= 2) {   // a group shows only its feet frames: no ring, grips or 90° button for one member
      groupMarks = new T.Group();
      for (const k of together) groupMarks.add(footFrame(items()[k], 0.05, 0.05, inkMat), footFrame(items()[k], 0.026, 0.038, paperMat));
      markRoot.add(groupMarks);
      return;
    }
    if (!selected) return;
    const group = new T.Group();
    if (isSurface(selected)) {
      group.add(outline(surfaceMeshes(selected), accentLine, selected));
    } else {
      const it = items()[selected], pivot = pivotOf(selected);
      group.add(footFrame(it, 0.05, 0.05, inkMat), footFrame(it, 0.026, 0.038, paperMat));
      group.children[1].renderOrder = 6;
      const { box, top } = pieceBox(pivot);
      if (!box.isEmpty()) {
        const size = box.getSize(new T.Vector3()), centre = box.getCenter(new T.Vector3());
        const edges = new T.LineSegments(mine(new T.EdgesGeometry(new T.BoxGeometry(size.x + 0.02, size.y + 0.02, size.z + 0.02))), edgeMat);
        edges.matrixAutoUpdate = false; edges.matrix.copy(pivot.matrixWorld).multiply(new T.Matrix4().makeTranslation(centre.x, centre.y, centre.z));
        edges.renderOrder = 4; group.add(edges);
        if (movable(selected)) {
          // the 90° button floats above the piece (and above its tag); the free-angle ring lies on the floor
          const above = new T.Vector3(centre.x, box.max.y, centre.z).applyMatrix4(pivot.matrixWorld);
          handle.position.set(above.x, Math.max(above.y + 0.3, top.isEmpty() ? 0 : top.max.y + 0.22), above.z); handle.visible = true;
          ring = ringFor(it);
          group.add(ring.group);
        }
        if (resizable(selected) && fineUI() && !sizing) {
          const made = gripsFor(it);
          group.add(made.group);
          grips = made.grips;
        }
      }
    }
    markRoot.add(group);
    selection = group;
  };
  // hover: a lighter version of the selection marks, for what a click would pick
  let hovered = null, hoverMarks = null;
  const setHover = (t) => {
    if (t === hovered) return;
    hovered = t;
    if (hoverMarks) { forget(hoverMarks); hoverMarks.removeFromParent(); hoverMarks = null; }
    if (t && t !== selected && pickable(t)) {
      hoverMarks = isSurface(t) ? outline(surfaceMeshes(t), hoverLine, t) : footFrame(items()[t], 0.018, 0.03, hoverMat, 0.006);
      markRoot.add(hoverMarks);
    }
    scheduler.request();
  };
  const setSelected = (k, user = false) => {
    k = k && !isSurface(k) ? ownerOf(k, geo().layout) : k ?? null;
    wanted = k;
    if (k && !pickable(k)) k = null;
    if (together.size && !(k && together.has(k))) setTogether([], user);
    if (k === selected) return;
    selected = k;
    if (hovered === k) setHover(null);
    refreshSelection();
    scheduler.request();
    if (user) tell(onSelect, k);
  };

  /* ----- several pieces to move together (AD-099): Shift-click, or the page's multi-select mode ----- */
  const setTogether = (keys, user = false) => {
    together = new Set(keys);
    refreshSelection();
    scheduler.request();
    if (user) tell(onGroup, [...together]);
  };
  const toggleTogether = (k) => {
    const next = new Set(together);
    if (!next.size && selected && isPiece(selected) && selected !== k) next.add(selected);   // the piece already picked joins
    if (next.has(k)) next.delete(k); else next.add(k);
    if (next.size < 2) {   // one piece left is a plain selection
      together = new Set();
      const only = [...next][0] ?? null;
      selected = null;     // so the page hears the selection again
      setSelected(only, true);
      tell(onGroup, []);
      return;
    }
    together = next;
    selected = null;
    tell(onSelect, null);
    refreshSelection();
    scheduler.request();
    tell(onGroup, [...together]);
  };

  /* ----- ghosts ----- */
  const ghostOf = (pivot, tone) => {
    const g = pivot.clone(true), drop = [];
    g.traverse((o) => { if (o.isLight || o.isSprite) drop.push(o); else if (o.isMesh) { o.material = ghostMat[tone]; o.castShadow = o.receiveShadow = false; } });
    drop.forEach((o) => o.removeFromParent());
    g.visible = true;
    return g;
  };
  const blockGhost = (it, tone) => {
    const h = it.h ?? 0.8, g = new T.Group();
    const m = new T.Mesh(mine(new T.BoxGeometry(it.sx, h, it.sz)), ghostMat[tone]); m.position.y = h / 2; g.add(m);
    return g;
  };
  const clearSlot = (name) => {
    const s = slots[name];
    if (!s) return;
    forget(s.group); s.group.removeFromParent();
    for (const f of s.frames) { forget(f); f.removeFromParent(); }
    delete slots[name];
  };
  /** Draw ghosts for poses [{key, x, z, turn, item?}] in one tone; the first pose also gets a floor frame unless `framed` is false. */
  const showGhost = (name, poses, tone, framed = true) => {
    if (!poses?.length) { clearSlot(name); return; }
    const sig = poses.map((p) => p.key).join(',');
    let s = slots[name];
    if (!s || s.sig !== sig) {
      clearSlot(name);
      const group = new T.Group();
      const look = framed ? tone : `${tone}-faint`;   // pieces that only follow are drawn fainter
      const parts = poses.map((p) => { const pivot = pivotOf(p.key); const g = pivot ? ghostOf(pivot, look) : blockGhost(p.item ?? items()[p.key] ?? { sx: 0.5, sz: 0.5 }, look); group.add(g); return g; });
      ghostRoot.add(group);
      s = slots[name] = { sig, group, parts, frames: [], tone };
    }
    if (s.tone !== tone) {
      s.group.traverse((o) => { if (o.isMesh) o.material = ghostMat[framed ? tone : `${tone}-faint`]; });
      s.tone = tone;
    }
    poses.forEach((p, i) => { s.parts[i].position.set(p.x, 0, p.z); s.parts[i].rotation.y = p.turn ?? 0; });
    for (const f of s.frames) { forget(f); f.removeFromParent(); }
    const lead = poses[0], it = lead.item ?? items()[lead.key];
    if (it && framed) {
      const odd = (quarter(lead.turn ?? 0) - quarter(it.turn ?? 0) + 4) % 2 === 1;
      const frame = new T.Mesh(mine(frameGeometry(odd ? it.sz : it.sx, odd ? it.sx : it.sz, 0.03, 0.03)), toneMat[tone]);
      frame.position.set(lead.x, 0.01, lead.z); frame.renderOrder = 6;
      markRoot.add(frame);
      s.frames = [frame];
    }
  };
  const flash = (cmd, result) => {
    const poses = ghostPoses(cmd, items(), result?.clamped, geo().room);
    if (!poses || cmd.op === 'remove') return;
    showGhost('flash', poses, 'blocked');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { clearSlot('flash'); scheduler.request(); }, 800);
    scheduler.request();
  };

  /* ----- commands ----- */
  const send = (cmd) => {
    const result = check(cmd, cmd.op === 'moveGroup' ? validateGroup : validate);
    if (!result.ok) { tell(onReject, cmd, result); flash(cmd, result); return result; }
    const final = cmd.op === 'move' && result.clamped ? { ...cmd, x: cm(result.clamped.x), z: cm(result.clamped.z) } : cmd;
    tell(onCommand, final, result);
    return result;
  };
  const forward = () => {
    const f = new T.Vector3().subVectors(controls.target, camera.position).setY(0);
    if (f.lengthSq() < 1e-6) f.set(0, 0, -1);
    f.normalize();
    return { x: f.x, z: f.z };
  };
  const rotateSelected = () => {
    const it = selected && items()[selected];
    if (it) return send({ op: 'rotate', target: selected, ry: nextTurn(it.turn) });
  };

  /* ----- drag on the floor ----- */
  const beginDrag = (event, k, point) => {
    const it = items()[k];
    const y = T.MathUtils.clamp(point?.y ?? 0.4, 0, 1.2);
    const p = point ?? floorAt(event, y) ?? new T.Vector3(it.x, y, it.z);
    const group = together.size >= 2 && together.has(k) ? [...together] : null;
    drag = { group, key: k, pointerId: event.pointerId, x0: event.clientX, y0: event.clientY, active: false, y, offset: { x: p.x - it.x, z: p.z - it.z }, want: null, queued: false,
      preview: dragValidate?.() ?? null };   // caching validator for this drag's previews; the drop re-validates in full
    try { canvas.setPointerCapture(event.pointerId); } catch { /* already captured by the view controls */ }
  };
  const evaluate = (d, fresh = false) => {
    const it = items()[d.key];
    if (!it || !d.want) return null;
    if (d.group) {   // the whole group by the lead piece's shift, to the centimetre; no sliding along walls
      const at = { x: cm(d.want.x), z: cm(d.want.z) };
      const cmd = { op: 'moveGroup', targets: d.group, dx: at.x - it.x, dz: at.z - it.z };
      return { cmd, result: check(cmd, validateGroup), at };
    }
    const at = ctx.shape?.() ? snapToShape(d.want, it, ctx.shape()) : snapToWalls(d.want, it, geo().room);
    const cmd = { op: 'move', target: d.key, x: at.x, z: at.z };
    return { cmd, result: check(cmd, fresh ? validate : d.preview ?? validate), at };
  };
  const paintDrag = () => {
    drag.queued = false;
    if (!drag?.active) return;
    const e = evaluate(drag);
    if (!e) return;
    showGhost('drag', ghostPoses(e.cmd, items(), e.result.clamped ?? e.at, geo().room), e.result.ok ? 'ok' : 'blocked');
    if (drag.group) showReason(e.result.ok ? '' : e.result.reason);
    scheduler.request();
  };
  const moveDrag = (event) => {
    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < (event.pointerType === 'mouse' ? 4 : 6)) return;
      drag.active = true;
      controls.enabled = false;            // the view holds still while a piece is carried
      scheduler.start();                   // cheap frames while dragging
      canvas.style.cursor = 'grabbing';
    }
    drag.last = { x: event.clientX, y: event.clientY };
    const p = floorAt(event, drag.y);
    if (!p) return;
    drag.want = { x: p.x - drag.offset.x, z: p.z - drag.offset.z };
    if (!drag.queued) { drag.queued = true; const d = drag; requestAnimationFrame(() => { if (drag === d) paintDrag(); }); }
  };
  const endDrag = (commit) => {
    const d = drag;
    drag = null;
    controls.enabled = true;
    canvas.style.cursor = '';
    try { canvas.releasePointerCapture(d.pointerId); } catch { /* released already */ }
    clearSlot('drag');
    if (d.group) showReason('');
    if (d.active) {
      scheduler.end();
      const e = commit && evaluate(d, true);   // the drop always runs the full validation, never the preview cache
      const it = items()[d.key];
      if (e && it && Math.hypot(e.at.x - it.x, e.at.z - it.z) >= 0.005) send(e.cmd);
    }
    scheduler.request();
  };

  /* ----- rotation ring: drag to turn, 15° steps, Shift for any angle; the angle shows next to the pointer ----- */
  let rot = null;
  const showLabel = (text, event) => {
    if (!ctx.container) return;
    const box = ctx.container.getBoundingClientRect();
    label.textContent = text;
    label.style.left = `${event.clientX - box.left}px`; label.style.top = `${event.clientY - box.top}px`;
    label.style.display = 'block';
  };
  const hideLabel = () => { label.style.display = 'none'; };
  // why a group cannot go there, next to the pointer while it is dragged
  const showReason = (text) => {
    if (!text) { hideLabel(); return; }
    if (!ctx.container || !drag) return;
    const box = ctx.container.getBoundingClientRect();
    label.textContent = text;
    label.style.left = `${drag.last?.x - box.left}px`; label.style.top = `${drag.last?.y - box.top}px`;
    label.style.display = 'block';
  };
  const angleAt = (event, c) => { const p = floorAt(event, 0.012); return p ? Math.atan2(-(p.z - c.z), p.x - c.x) : null; };
  const beginRing = (event) => {
    const it = items()[selected];
    const a0 = it && angleAt(event, it);
    if (a0 === null || a0 === undefined) return;
    rot = { key: selected, pointerId: event.pointerId, base: normAngle(it.turn ?? 0), a0, ry: normAngle(it.turn ?? 0), queued: false };
    try { canvas.setPointerCapture(event.pointerId); } catch { /* captured */ }
    controls.enabled = false;
    scheduler.start();
    canvas.style.cursor = 'grabbing';
    showLabel(`${degrees(rot.ry)}°`, event);
  };
  const paintRing = () => {
    const cmd = { op: 'rotate', target: rot.key, ry: rot.ry };
    const result = check(cmd);
    showGhost('drag', ghostPoses(cmd, items(), null, geo().room), result.ok ? 'ok' : 'blocked');
    scheduler.request();
  };
  const moveRing = (event) => {
    const it = items()[rot.key], a = it && angleAt(event, it);
    if (a === null || a === undefined) return;
    rot.ry = snapAngle(rot.base + (a - rot.a0), event.shiftKey);
    showLabel(`${degrees(rot.ry)}°${event.shiftKey ? '' : ' · 15° 一格'}`, event);
    if (!rot.queued) { rot.queued = true; const r = rot; requestAnimationFrame(() => { r.queued = false; if (rot === r) paintRing(); }); }
  };
  const endRing = (commit) => {
    const r = rot;
    rot = null;
    hideLabel();
    controls.enabled = true;
    canvas.style.cursor = '';
    try { canvas.releasePointerCapture(r.pointerId); } catch { /* released */ }
    clearSlot('drag');
    scheduler.end();
    if (commit && !sameAngle(r.ry, r.base)) send({ op: 'rotate', target: r.key, ry: r.ry });
    scheduler.request();
  };

  /* ----- resize grips: drag an edge, the piece grows on both sides; live ghost and size label; one command on release ----- */
  const beginResize = (event, grip) => {
    const it = items()[selected];
    if (!it) return;
    const size = baseSize(it);
    sizing = { key: selected, pointerId: event.pointerId, ...grip, base: { w: size.bx, d: size.bz }, want: null, queued: false };
    try { canvas.setPointerCapture(event.pointerId); } catch { /* captured */ }
    controls.enabled = false;
    scheduler.start();
    showLabel(`${Math.round(size.bx * 100)} × ${Math.round(size.bz * 100)} 公分`, event);
  };
  const paintResize = () => {
    const z = sizing, it = items()[z.key];
    if (!it || !z.want) return;
    const cmd = { op: 'resize', target: z.key, w: z.want.w, d: z.want.d };
    const same = Math.abs(z.want.w - z.base.w) < 0.005 && Math.abs(z.want.d - z.base.d) < 0.005;
    const result = same ? { ok: true } : check(cmd);
    const ghost = { sx: z.want.w, sz: z.want.d, h: z.key === 'rug' ? 0.03 : it.h ?? 0.5 };
    showGhost('drag', [{ key: `resize:${z.want.w}x${z.want.d}`, x: it.x, z: it.z, turn: it.turn ?? 0, item: ghost }], result.ok ? 'ok' : 'blocked');
    scheduler.request();
  };
  const moveResize = (event) => {
    const z = sizing, it = items()[z.key], p = it && floorAt(event, 0.02);
    if (!p) return;
    const t = it.turn ?? 0, dx = p.x - it.x, dz = p.z - it.z;
    const local = z.axis === 'x' ? dx * Math.cos(t) - dz * Math.sin(t) : dx * Math.sin(t) + dz * Math.cos(t);
    z.want = resizeFromGrip(z.key, { bx: z.base.w, bz: z.base.d }, z.axis, local);
    if (!z.want) return;
    showLabel(`${Math.round(z.want.w * 100)} × ${Math.round(z.want.d * 100)} 公分${RESIZE[z.key]?.widths ? ' · 標準床寬' : ' · 10 公分一格'}`, event);
    if (!z.queued) { z.queued = true; requestAnimationFrame(() => { z.queued = false; if (sizing === z) paintResize(); }); }
  };
  const endResize = (commit) => {
    const z = sizing;
    sizing = null;
    hideLabel();
    controls.enabled = true;
    canvas.style.cursor = '';
    try { canvas.releasePointerCapture(z.pointerId); } catch { /* released */ }
    clearSlot('drag');
    scheduler.end();
    if (commit && z.want && (Math.abs(z.want.w - z.base.w) >= 0.005 || Math.abs(z.want.d - z.base.d) >= 0.005)) send({ op: 'resize', target: z.key, w: z.want.w, d: z.want.d });
    refreshSelection();
    scheduler.request();
  };

  /* ----- context menu: right-click, long-press then release, Shift+F10 / the menu key ----- */
  const openMenu = (target, at) => {
    if (!target || !pickable(target)) return;
    if (target !== selected) setSelected(target, true);
    tell(onContextMenu, target, { x: Math.round(at.x), y: Math.round(at.y) });
  };
  const onContext = (event) => {
    event.preventDefault();
    ctx.clearMaterialPreview?.();
    if (drag || rot || sizing) return;
    const hit = pick(event);
    if (hit?.menuTarget) openMenu(hit.menuTarget, { x: event.clientX, y: event.clientY });
  };

  /* ----- pointer: mouse picks and drags at once; touch taps or long-presses to pick, one finger drags a picked piece ----- */
  // A click on a wall or the floor selects it but does not take the gesture: dragging from there still turns the view.
  const cancelPress = () => { if (press?.timer) clearTimeout(press.timer); press = null; };
  const onDown = (event) => {
    if (!event.isPrimary) { if (drag) endDrag(false); if (rot) endRing(false); if (sizing) endResize(false); cancelPress(); return; }   // a second finger turns the view
    if (event.pointerType === 'mouse' && event.button !== 0) return;   // the right button opens the menu (contextmenu)
    canvas.focus({ preventScroll: true });
    ctx.clearMaterialPreview?.();      // a click outside an open menu never leaves its preview behind
    const hit = pick(event);
    if (hit?.pin) { stop(event); tell(onPinClick, hit.pin); return; }
    if (hit?.handle) { stop(event); rotateSelected(); return; }
    if (hit?.ring) { stop(event); beginRing(event); return; }
    if (hit?.grip) { stop(event); beginResize(event, hit.grip); return; }
    const touch = event.pointerType !== 'mouse';
    const owner = hit?.key && !isSurface(hit.key) ? ownerOf(hit.key, geo().layout) : null;
    if (owner && isPiece(owner) && pickable(owner)) {
      const shiftPick = event.shiftKey && !touch;
      if (together.size >= 2 && together.has(owner) && movable(owner) && !shiftPick) {   // carry the whole group; a tap in multi-select mode takes it out
        stop(event);
        beginDrag(event, owner, hit.point);
        if (multiMode && drag) drag.tapKey = owner;
        return;
      }
      if ((multiMode || shiftPick) && (movable(owner) || together.has(owner))) {   // build the group; not a drag
        stop(event);                          // a fixed fitting or a locked piece never joins: it is picked on its own below
        toggleTogether(owner);
        return;
      }
    }
    if (hit?.key && (!touch || hit.key === selected)) {
      stop(event);                          // the view controls never see this gesture
      if (hit.key !== selected) setSelected(hit.key, true);
      if (movable(hit.key)) beginDrag(event, hit.key, hit.point);
      if (touch) {                          // holding still on the picked piece opens its menu on release
        const d = drag;
        press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, target: hit.key, menuTarget: hit.menuTarget, held: false,
          timer: setTimeout(() => { if (press && (!d || !d.active)) { press.held = true; navigator.vibrate?.(12); } }, LONG_PRESS_MS) };
      }
      return;
    }
    press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, target: hit?.target ?? null, menuTarget: hit?.menuTarget ?? null, key: hit?.key ?? null, point: hit?.point ?? null, timer: null, held: false };
    if (hit && touch) {
      const from = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
      press.timer = setTimeout(() => {
        if (!press) return;
        press.held = true; press.timer = null;
        controls.enabled = false;            // stop the turn the controls began
        setSelected(press.target, true);
        navigator.vibrate?.(12);
        if (press.key && movable(press.key)) beginDrag(from, press.key, press.point);   // keep the finger moving to carry it
      }, LONG_PRESS_MS);
    }
  };
  const onMove = (event) => {
    if (rot && event.pointerId === rot.pointerId) { moveRing(event); return; }
    if (sizing && event.pointerId === sizing.pointerId) { moveResize(event); return; }
    if (drag && event.pointerId === drag.pointerId) {
      moveDrag(event);
      if (drag?.active && press?.pointerId === event.pointerId && press.timer) { clearTimeout(press.timer); press.timer = null; }
      return;
    }
    if (press && event.pointerId === press.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress();
    if (event.pointerType === 'mouse' && !event.buttons && !hoverQueued) {
      hoverQueued = true;
      requestAnimationFrame(() => {
        hoverQueued = false;
        if (disposed) return;
        const hit = pick(event);
        setHover(hit?.target ?? null);
        const pin = hit?.pin && pins.find((f) => f.id === hit.pin);
        canvas.title = pin ? pin.message ?? '' : '';
        canvas.style.cursor = hit?.pin || hit?.handle ? 'pointer' : hit?.grip ? 'ew-resize' : hit?.ring ? 'grab' : hit?.key && movable(hit.key) ? 'grab' : hit ? 'pointer' : '';
      });
    }
  };
  const onLeave = () => { if (!drag && !rot && !sizing) setHover(null); };
  const onUp = (event) => {
    if (rot && event.pointerId === rot.pointerId) { endRing(true); return; }
    if (sizing && event.pointerId === sizing.pointerId) { endResize(true); return; }
    if (drag && event.pointerId === drag.pointerId) {
      const carried = drag.active, held = press?.pointerId === event.pointerId && press.held, target = press?.menuTarget ?? drag.key;
      const tapped = !carried && drag.tapKey ? drag.tapKey : null;
      endDrag(true); cancelPress();
      if (tapped) { toggleTogether(tapped); return; }
      if (held && !carried) openMenu(target, { x: event.clientX, y: event.clientY });   // long-pressed, never moved: the menu
      return;
    }
    if (press && event.pointerId === press.pointerId) {
      const { held, target, menuTarget } = press;
      cancelPress();
      controls.enabled = true;
      if (!held) setSelected(target, true);                 // a tap picks what is under it, or lets go on empty space
      else openMenu(menuTarget ?? target, { x: event.clientX, y: event.clientY });
    }
  };
  const onCancel = (event) => { if (drag && event.pointerId === drag.pointerId) endDrag(false); if (rot && event.pointerId === rot.pointerId) endRing(false); if (sizing && event.pointerId === sizing.pointerId) endResize(false); cancelPress(); controls.enabled = true; };
  const onKey = (event) => {
    if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
      if (!selected) return;
      event.preventDefault();
      const at = ctx.locate(selected) ?? (() => { const r = canvas.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })();
      openMenu(selected, at);
      return;
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'Escape') {
      ctx.clearMaterialPreview?.();
      if (sizing) endResize(false); else if (rot) endRing(false); else if (drag) endDrag(false); else if (together.size) { setTogether([], true); setSelected(null, true); } else if (selected) setSelected(null, true); else return;
      event.preventDefault();
      return;
    }
    const it = isPiece(selected) && items()[selected];
    if (!it || drag || rot || sizing) return;
    const step = arrowStep(event.key, forward());
    let cmd;
    if (step) cmd = { op: 'move', target: selected, x: cm(it.x + step.x), z: cm(it.z + step.z) };
    else if (event.key === 'r' || event.key === 'R') cmd = { op: 'rotate', target: selected, ry: nextTurn(it.turn) };
    else if (event.key === 'Delete' || event.key === 'Backspace') cmd = { op: 'remove', target: selected };
    else return;
    event.preventDefault();
    send(cmd);
  };
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('contextmenu', onContext);
  canvas.addEventListener('keydown', onKey);

  /* ----- pins: findings of the budget / compliance / feng-shui checks, anchored in the room ----- */
  const PIN_COLOR = { 要處理: '#d2453b', 提醒: '#d4892b', 待補資料: '#7d8b74', 待覆核: '#5b7a8c' };
  const PIN_PX = 30;
  let pins = [], pinSprites = [];
  const pinTexture = (severity) => {
    const colour = PIN_COLOR[severity] ?? PIN_COLOR.提醒;
    if (pinTex[colour]) return pinTex[colour];
    const c = document.createElement('canvas'); c.width = 64; c.height = 80;
    const x = c.getContext('2d');
    x.fillStyle = colour; x.strokeStyle = PAPER; x.lineWidth = 5;
    x.beginPath(); x.arc(32, 28, 24, Math.PI * 0.85, Math.PI * 0.15); x.lineTo(32, 76); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = PAPER; x.font = '700 30px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(severity === '待補資料' || severity === '待覆核' ? '?' : '!', 32, 30);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return (pinTex[colour] = t);
  };
  /** Where a finding's pin stands: its own `pin` {x, y?, z}, else above its piece, else on its surface, else mid-room. */
  const pinAt = (f) => {
    if (Number.isFinite(f.pin?.x) && Number.isFinite(f.pin?.z)) return new T.Vector3(f.pin.x, f.pin.y ?? 1.1, f.pin.z);
    const t = f.target && !isSurface(f.target) ? ownerOf(f.target, geo().layout) : f.target;
    if (t && isPiece(t) && pivotOf(t)?.visible) {
      const pivot = pivotOf(t), { box } = pieceBox(pivot), c = box.getCenter(new T.Vector3());
      return new T.Vector3(c.x, box.max.y + 0.12, c.z).applyMatrix4(pivot.matrixWorld);
    }
    if (t && isSurface(t)) {
      const box = new T.Box3();
      for (const m of surfaceMeshes(t)) { m.updateWorldMatrix(true, false); box.expandByObject(m); }
      if (!box.isEmpty()) { const c = box.getCenter(new T.Vector3()); return t === 'floor' ? c.setY(0.05) : c; }
    }
    return new T.Vector3(0, geo().room.h * 0.7, 0);
  };
  const placePins = () => {
    for (const sp of pinSprites) { sp.material.dispose(); sp.removeFromParent(); }
    pinSprites = pins.map((f) => {
      const sp = new T.Sprite(new T.SpriteMaterial({ map: pinTexture(f.severity), depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
      sp.center.set(0.5, 0); sp.position.copy(pinAt(f)); sp.renderOrder = 12; sp.userData.pinId = f.id;
      marks.add(sp);
      return sp;
    });
    scheduler.request();
  };

  /* ----- AI preview: proposed commands as see-through ghosts ----- */
  let previewCount = 0;
  const dropPreview = () => { for (const name of Object.keys(slots)) if (name.startsWith('preview:')) clearSlot(name); scheduler.request(); };
  const clearPreview = () => { lastPreview = null; dropPreview(); };
  const preview = (commands = [], next = null) => {
    dropPreview();
    lastPreview = { commands, next };
    const now = items(), virtual = { ...now };
    const shown = [], skipped = [];
    const draw = (poses, tone, framed = true) => { showGhost(`preview:${previewCount++}`, poses, tone, framed); };
    // With the geometry after the edits, every piece that changes is drawn exactly where roomLayout puts it.
    const after = next ? pieceItems(next) : null;
    const toneOf = {};
    for (const cmd of commands) {
      const result = check(cmd);
      const tone = !result.ok ? 'blocked' : cmd.op === 'remove' ? 'remove' : cmd.op === 'swap' || cmd.op === 'material' ? 'change' : 'ok';
      const target = cmd.target && ownerOf(cmd.target, geo().layout);
      if (target) toneOf[target] = tone;
      const entry = { cmd, ok: result.ok, reason: result.reason ?? '', warnings: result.warnings ?? [] };
      if (cmd.op === 'swap' || cmd.op === 'material') {
        const it = target && virtual[target];
        if (it) { draw([{ key: target, x: it.x, z: it.z, turn: it.turn ?? 0, item: it }], tone); shown.push(entry); } else skipped.push(entry);
        continue;
      }
      if (after && result.ok) { shown.push(entry); continue; }        // drawn from `next` below
      let poses = null;
      if (cmd.op === 'add' && Number.isFinite(cmd.x) && Number.isFinite(cmd.z) && ADDABLE[cmd.item]) {
        const a = ADDABLE[cmd.item];
        const it = { x: cmd.x, z: cmd.z, sx: a.size[0], sz: a.size[1], h: a.h, turn: 0 };
        poses = [{ key: `preview-add:${shown.length}`, ...it, item: it }];
      } else if (cmd.op === 'restore' && pivotOf(cmd.target) && !now[cmd.target]) {
        const it = ctx.builtItems()[cmd.target];
        poses = it && [{ key: cmd.target, x: it.x, z: it.z, turn: it.turn ?? 0 }];
      } else poses = ghostPoses({ ...cmd, target }, virtual, result.clamped, geo().room);
      if (!poses) { skipped.push(entry); continue; }
      draw(poses, tone);
      if (result.ok) for (const p of poses) if (virtual[p.key]) virtual[p.key] = { ...virtual[p.key], x: p.x, z: p.z, turn: p.turn };
      shown.push(entry);
    }
    if (after) {
      const toneFor = (k) => toneOf[k] ?? toneOf[ownerOf(k, next.layout)] ?? toneOf[Object.keys(COMPANIONS).find((o) => COMPANIONS[o].includes(k))] ?? 'ok';
      for (const [k, it] of Object.entries(after)) {
        if (it.hanging || it.wall) continue;
        const was = now[k];
        if (was && samePose(was, it) && shapeOf(was) === shapeOf(it)) continue;
        // pieces that only follow (bedside tables, rug, chairs) get a ghost but no frame, so the proposal stays readable
        draw([{ key: pivotOf(k) && (!was || shapeOf(was) === shapeOf(it)) ? k : `preview-new:${k}`, x: it.x, z: it.z, turn: it.turn ?? 0, item: it }], toneFor(k), !was || k in toneOf);
      }
      for (const [k, it] of Object.entries(now)) if (!after[k] && !it.hanging && !it.wall) draw([{ key: k, x: it.x, z: it.z, turn: it.turn ?? 0 }], 'remove');
    }
    scheduler.request();
    return { shown, skipped };
  };

  return {
    select(k) { setSelected(k, false); return selected; },
    /** AD-099: the pieces picked to move together (two or more), the page's multi-select mode and a way to end it. */
    group: () => [...together],
    setGroup(keys) { setTogether(keys ?? []); },
    setMulti(on) { multiMode = Boolean(on); if (!multiMode) { setTogether([]); } },
    openMenu,
    selected: () => selected,
    hovered: () => hovered,
    preview,
    clearPreview,
    rotateSelected,
    /** Resize grips shown on the selected piece (0 on phones and for pieces that cannot be resized). */
    grips: () => grips.length,
    /** World position of resize grip `i` (for tests and screen hints), or null. */
    gripPoint(i = 0) { const g = grips[i]; if (!g) return null; const v = g.hit.getWorldPosition(new T.Vector3()); return { x: v.x, y: v.y, z: v.z, axis: g.axis, sign: g.sign }; },
    /** Findings with a pin (budget, compliance, feng shui): [{id, severity, target?, pin?:{x,y?,z}, message?}]. */
    setPins(findings = []) { pins = findings.filter((f) => f && f.id != null); placePins(); },
    pins: () => pinSprites.length,
    /** The scene was rebuilt (new pivots): drop anything that points at the old ones. */
    rebuilt() {
      if (drag) endDrag(false);
      if (rot) endRing(false);
      if (sizing) endResize(false);
      for (const name of Object.keys(slots)) clearSlot(name);
      for (const e of edgeCache.values()) e.dispose();
      edgeCache.clear();
      if (hoverMarks) { forget(hoverMarks); hoverMarks.removeFromParent(); hoverMarks = null; }
      hovered = null;
      if (!selected && wanted && pickable(wanted)) selected = wanted;
      refreshSelection();
      placePins();
      if (lastPreview) preview(lastPreview.commands, lastPreview.next);
    },
    /** Pieces moved or were taken out: follow them. */
    moved() {
      if (drag && !pickable(drag.key)) endDrag(false);
      if (drag) drag.preview = dragValidate?.() ?? null;   // the layout changed under the drag: start a fresh cache
      if (rot && !pickable(rot.key)) endRing(false);
      const before = selected;
      refreshSelection();
      if (pins.length) placePins();
      if (before && !selected) tell(onSelect, null);
    },
    /** Pieces currently drawn as ghosts (drag, refusal flash and AI preview together). */
    ghosts: () => ghostRoot.children.reduce((n, g) => n + g.children.length, 0),
    /** Draw the ghosts and marks over the finished frame. */
    draw() {
      const hasGhosts = ghostRoot.children.length > 0, hasMarks = markRoot.children.length > 0 || handle.visible || pinSprites.length > 0;
      if (!hasGhosts && !hasMarks) return;
      // buttons and pins keep a fixed size on screen
      const px = 2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / ((canvas.clientHeight || 1) * camera.zoom);
      if (handle.visible) handle.scale.set(px * HANDLE_PX, px * HANDLE_PX, 1);
      for (const sp of pinSprites) sp.scale.set(px * PIN_PX * 0.8, px * PIN_PX, 1);
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.clearDepth();
      if (hasGhosts) {
        ghosts.overrideMaterial = depthOnly;   // nearest surface only, so a see-through sofa does not show its insides
        renderer.render(ghosts, camera);
        ghosts.overrideMaterial = null;
        renderer.render(ghosts, camera);
      }
      if (hasMarks) renderer.render(marks, camera);
      renderer.autoClear = true;
    },
    dispose() {
      disposed = true;
      clearTimeout(flashTimer); cancelPress();
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('contextmenu', onContext);
      canvas.removeEventListener('keydown', onKey);
      for (const name of Object.keys(slots)) clearSlot(name);
      clearSelectionMarks();
      if (hoverMarks) forget(hoverMarks);
      pins = []; placePins();
      owned.forEach((g) => g.dispose()); owned.clear();
      for (const e of edgeCache.values()) e.dispose();
      edgeCache.clear();
      label.remove();
      [depthOnly, inkMat, paperMat, edgeMat, accentLine, hoverLine, hoverMat, ringHitMat, handle.material, ...Object.values(ghostMat), ...Object.values(toneMat)].forEach((m) => m.dispose());
      Object.values(pinTex).forEach((t) => t.dispose());
      handleMap.dispose();
    },
  };
}
// Camera set-ups for the default room; scaled with the room so a bigger room still fits the frame.
const TARGET = [-0.35, 0.85, -0.2];
export const VIEWS = { A: [5.9, 3.6, 6.2], B: [1.2, 2.2, 8.2], C: [7.8, 4.8, 2.4] };

let hdri = null; // decoded once, reused by every mount
const loadHDRI = () => (hdri ??= new EXRLoader().loadAsync(new URL('../assets/env/apartment.exr', import.meta.url).href)
  .then((t) => { t.mapping = T.EquirectangularReflectionMapping; return t; }));

/**
 * Mount an interactive room into `container`.
 * @param {HTMLElement} container
 * @param {object} look one entry of STYLES (possibly edited)
 * @param {'A'|'B'|'C'} view
 * @param {{w:number, d:number, h:number}} size room size in metres
 * @param {object|null} experience focus-view options: {mode:'orbit'|'walk'|'pano', time, lightsOn, onPose, onExit}. 'pano' is
 *   walk without moving: the camera stands at the room's centre, turns freely and zooms by field of view; Esc calls onExit. In orbit mode the
 *   furniture can be edited with {editable:true, onCommand(cmd, result), validate(cmd) → {ok, reason, warnings, clamped?},
 *   dragValidate?() → (cmd) → verdict (a caching validator made at drag start and used only for drag previews; the
 *   drop still goes through validate), onSelect?(key|null), onReject?(cmd, result)}. The view never changes the room itself: it sends EditCommands and
 *   waits for setLayout(geometry) with the result.
 * @returns {{setView:(v:'A'|'B'|'C')=>void, update:(look:object, size:object)=>void, dispose:()=>void, stats:()=>object}}
 *   update 換一個設計或尺寸：同一個 canvas、同一個 renderer，只重建場景並把鏡頭移到新的大小（舞台全程不重掛）
 *   setLayout(geometry) roomLayout(...) after an edit: moved, turned, taken out or put back pieces are updated in place;
 *   only a new piece, a new size or a different room shell rebuilds the scene (assets are cached, nothing reloads)
 *   select(key) / selected() / preview(commands, nextGeometry?) / clearPreview() / locate(key): see createEditor
 */
/** Start downloading a look's furniture and materials ahead of time (cached for the session). */
export const preload = (look) => { loadAssets(look).catch(() => {}); loadHDRI().catch(() => {}); };

const DEFAULT_ZOOM_INDEX = 1;
/** The least sky light where software WebGL has no HDRI environment: an evening or night room keeps a lit look. */
const SOFTWARE_SKY = 0.63;
const DAYLIGHT = {
  morning: {color:'#ffe1b2', sun:2.6, sky:0.55, env:0.48, x:-0.4, y:0.75},
  noon: {color:'#fff0d6', sun:3.2, sky:0.65, env:0.55, x:0.3, y:1.2},
  evening: {color:'#ffab6c', sun:1.8, sky:0.45, env:0.36, x:1.5, y:0.55},
  night: {color:'#9eb8ee', sun:0.13, sky:0.24, env:0.13, x:0.55, y:0.9},
};

/** The flat-colour stand-in shown while the real assets load (exported for tests). */
export function basicRoom(look, size) {
  const scene = new T.Scene();
  const sun = new T.DirectionalLight('#fff2df',2.2);
  scene.add(sun, new T.HemisphereLight('#ffffff','#d3c8b2',1.6));
  sun.position.set(2,5,-4);
  const {w,d,h} = size;
  const {window,cabinet,layout} = roomLayout(size);
  const pieces = [];
  const box = (sx,sy,sz,x,y,z,color) => {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    const piece = new T.Mesh(new T.BoxGeometry(sx,sy,sz),new T.MeshStandardMaterial({color}));
    piece.position.set(x,y,z);
    scene.add(piece);
    pieces.push(piece);
  };
  const furniture = () => {
    if (!layout.noCabinet) box(cabinet.x1-cabinet.x0,2,cabinet.depth,(cabinet.x0+cabinet.x1)/2,1,-d/2+cabinet.depth/2,look.cabinet);
    for (const [item,height,color] of [[layout.sofa,.79,look.sofa],[layout.chair,.74,look.chairFabric],
      [layout.table,.36,look.woodAccent],[layout.sideboard,.65,look.cabinet],
      ...(layout.fixtures ?? []).map(piece => [piece,.76,look.woodAccent])]) {
      if (item) box(item.sx,height,item.sz,item.x,height/2,item.z,color);
    }
  };
  const dispose = () => { for (const piece of pieces) {piece.geometry.dispose();piece.material.dispose();} };
  if (usesShape(size)) {
    // a HomeModel room: the same polygon floor, holed walls and columns as the full scene, in flat colours
    const fs = frameShape(size.shape, shapeRoomId(size));
    const mesh = (geo, color, parent = scene) => { const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color })); parent.add(m); pieces.push(m); return m; };
    mesh(slabGeometry(fs.polygon, { y: 0, depth: 0.1 }), look.floor);
    const ext = cornerExtensions(fs.walls), walls = [];
    for (const wl of fs.walls) {
      const g = new T.Group(); g.position.set(wl.a[0], 0, wl.a[1]); g.rotation.y = Math.atan2(-wl.uz, wl.ux);
      const geo = wallGeometry(wl, fs.openings.filter((o) => o.wall === wl.id), wl.height ?? h, ext.get(wl.id));
      geo.clearGroups();
      mesh(geo, look.wall, g); scene.add(g);
      walls.push({ id: wl.id, group: g, inward: wl.inward, outward: [-wl.inward[0], -wl.inward[1]] });
    }
    for (const c of fs.columns) mesh(new T.ExtrudeGeometry(new T.Shape(c.polygon.map(([x, z]) => new T.Vector2(x, -z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), look.wall);
    furniture();
    const b = fs.bounds; sun.position.set((b.x0 + b.x1) / 2 + 2, 5, b.z0 - 4);
    return { scene, sun, shell: { walls }, shape: fs, dispose };
  }
  box(w,.1,d,0,-.05,0,look.floor);
  box(.1,h,d,-w/2,h/2,0,look.wall);
  const back = (left,right,height,y) => box(right-left,height,.1,(left+right)/2,y,-d/2,look.wall);
  if (window.none) back(-w/2,w/2,h,h/2);
  else {
    back(-w/2,window.x0,h,h/2);
    back(window.x1,w/2,h,h/2);
    back(window.x0,window.x1,window.y0,window.y0/2);
    back(window.x0,window.x1,h-window.y1,(h+window.y1)/2);
  }
  furniture();
  return {scene,sun,dispose};
}

export function mountRoom3D(container, look, view = 'A', size = DEFAULT_ROOM, onContextLost, initialZoomIndex = DEFAULT_ZOOM_INDEX, experience = null) {
  const reference = Boolean(size.reference);
  // 360° 環景 is the first-person view standing still: same closed room, lights and finishes, no moving.
  const pano = experience?.mode === 'pano';
  const walking = experience?.mode === 'walk' || pano;
  const fullViewport = experience?.fullViewport === true;
  const editable = Boolean(experience?.editable) && !walking;
  let geometryNow = { ...roomLayout(size), ...(size.shape ? { shape: size.shape } : {}) };   // what the scene shows; setLayout replaces it
  let builtItems = {};                  // key → item for every pivot in the scene (hidden:true when taken out)
  let rebuilds = 0, layoutUpdates = 0;
  let lightTime = experience?.time ?? 'noon';
  let lightsOn = experience?.lightsOn ?? false;
  const scaleOf = (sz) => { const e = shapeExtent(sz) ?? sz; return Math.max(e.w / DEFAULT_ROOM.w, e.d / DEFAULT_ROOM.d, sz.h / DEFAULT_ROOM.h, 0.7); };
  // a shaped room is framed around its whole shell; legacy rooms are centred on the frame as before
  const centreOf = (sz) => { const e = shapeExtent(sz); return e ? new T.Vector3(e.cx, 0, e.cz) : new T.Vector3(); };
  let f = scaleOf(size), gen = 0;
  const viewPos = (v) => new T.Vector3(...VIEWS[v]).multiplyScalar(f * (experience ? 1.1 : 1)).add(centreOf(size));
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  // Software WebGL (SwiftShader, llvmpipe) is detected for every view, so it skips shadows and scans everywhere and the
  // page can leave out what needs a GPU (the 360° button).
  const adapter = gl.getExtension('WEBGL_debug_renderer_info');
  const software = adapter && /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL));
  renderer.setClearColor(0x000000, 0);   // 背景透明：舞台的底色直接透出來，不被色調處理洗灰
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // static scene: render the shadow map once
  // phones and low-core machines get a lighter settled frame so it never stutters
  const lite = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) <= 4;
  const dpr = (moving) => Math.min(window.devicePixelRatio || 1, software ? 0.8 : moving ? 1 : reference ? 1.25 : lite ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr(false));
  container.prepend(renderer.domElement);

  // the room appears as soon as its furniture models and materials are in (cached after the first time)
  let room = null, env = null, ready = false, fastDrag = null;
  const stage = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, pano ? 0.05 : 0.1, 60 * f);
  // 環景 zooms by its horizontal field of view: 90° wide, down to 40°. A tall screen starts narrower, at the width a
  // 100° vertical view shows, so every step of the zoom changes the picture.
  const PANO_WIDEST = 90, PANO_NARROWEST = 40;
  let panoWidth = PANO_WIDEST, panoWidest = PANO_WIDEST;
  const zoomSteps = [0.8, 1, 1.25, 1.5];
  let zoomIndex = T.MathUtils.clamp(initialZoomIndex, 0, zoomSteps.length - 1);
  camera.zoom = walking ? 1 : zoomSteps[zoomIndex];
  camera.updateProjectionMatrix();
  camera.position.copy(viewPos(view));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...TARGET).multiplyScalar(f).add(centreOf(size));
  Object.assign(controls, { enableDamping: false, enablePan: false, enableZoom: false, rotateSpeed: 0.6,
    minAzimuthAngle: 0.06, maxAzimuthAngle: 1.42, minPolarAngle: 0.8, maxPolarAngle: 1.45 });
  controls.update();
  controls.enabled = !walking;
  if (editable) {
    controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_ROTATE };
    const pointers = new Map();
    let pinching = false, pinchDistance = 0;
    const distance = () => {
      const [a,b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x-b.x, a.y-b.y) : 0;
    };
    renderer.domElement.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch') return;
      pointers.set(event.pointerId, {x:event.clientX,y:event.clientY});
      if (pointers.size === 2) {
        pinching = true; pinchDistance = distance(); controls.enabled = false;
        event.preventDefault(); event.stopImmediatePropagation();
      } else if (pinching) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    renderer.domElement.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, {x:event.clientX,y:event.clientY});
      if (pinching && pointers.size >= 2) {
        const next = distance();
        if (pinchDistance > 0 && Math.abs(next / pinchDistance - 1) > 0.12) {
          setZoomIndex(zoomIndex + (next > pinchDistance ? 1 : -1));
          pinchDistance = next;
        }
        event.preventDefault(); event.stopImmediatePropagation();
      }
    }, true);
    const endPinch = event => {
      pointers.delete(event.pointerId);
      if (pointers.size === 0) { pinching = false; pinchDistance = 0; controls.enabled = !walking; }
      else if (pinching) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    renderer.domElement.addEventListener('pointerup', endPinch, true);
    renderer.domElement.addEventListener('pointercancel', endPinch, true);
  }
  renderer.domElement.tabIndex = experience ? 0 : -1;
  renderer.domElement.setAttribute('aria-label', pano ? '360° 環景：拖曳環視，方向鍵轉向，+ 和 − 縮放，Esc 回 3D'
    : walking ? '第一人稱空間，使用 WASD 移動'
    : editable ? '3D 空間：點選家具後可拖曳，方向鍵移動 5 公分，R 旋轉 90 度，Delete 拿掉，Esc 取消選取' : '3D 空間');
  const forward = new T.Vector3();
  const right = new T.Vector3();
  let yaw = 0, pitch = -0.1;
  let panoAim = null;   // 環景's main piece and the direction to it from where it opens (for the tests)
  const orient = () => {
    forward.set(Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(-forward.z, 0, forward.x);
    camera.lookAt(camera.position.clone().addScaledVector(forward, Math.cos(pitch)).add(new T.Vector3(0, Math.sin(pitch), 0)));
    experience?.onPose?.(camera.position.x, camera.position.z, T.MathUtils.radToDeg(yaw), {yaw, pitch, width:panoWidth, widest:panoWidest, aim:panoAim});
  };
  const geometry = walking ? roomLayout(size) : null;
  const footprints = geometry && fullViewport ? Object.values(pieceItems(geometry))
    .filter(piece => !piece.hidden && !piece.hanging && !piece.wall && piece.key !== 'rug') : geometry ? [
    geometry.layout.sofa, geometry.layout.table, geometry.layout.chair, geometry.layout.bed, geometry.layout.sideboard,
    geometry.layout.nightA, geometry.layout.nightB,
    ...(geometry.layout.fixtures ?? []).filter(piece => piece.t !== 'upper'),
  ].filter(Boolean) : [];
  if (geometry && !geometry.layout.noCabinet) footprints.push({
      x:(geometry.cabinet.x0 + geometry.cabinet.x1) / 2, z:-size.d / 2 + geometry.cabinet.depth / 2,
      sx:geometry.cabinet.x1 - geometry.cabinet.x0, sz:geometry.cabinet.depth,
  });
  const walkShape = walking && usesShape(size) ? frameShape(size.shape, shapeRoomId(size)) : null;
  const clearOfShell = (x, z) => pointIn([x, z], walkShape.polygon)
    && walkShape.walls.every((w) => { const t = Math.max(0, Math.min(w.len, (x - w.a[0]) * w.ux + (z - w.a[1]) * w.uz)); return Math.hypot(x - (w.a[0] + w.ux * t), z - (w.a[1] + w.uz * t)) > w.thickness / 2 + 0.18; })
    && walkShape.columns.every((c) => !pointIn([x, z], c.polygon));
  const clear = (x, z) => (walkShape ? clearOfShell(x, z) : Math.abs(x) <= size.w / 2 - 0.18 && Math.abs(z) <= size.d / 2 - 0.18)
    && !footprints.some(piece => Math.abs(x - piece.x) < piece.sx / 2 + 0.08 && Math.abs(z - piece.z) < piece.sz / 2 + 0.08);
  // 環景's curtains hang along each window about 0.2 m into the room; they count as furniture for where it stands and
  // as a wall for where it looks. Legacy rooms have their one window on the back wall.
  const curtains = !pano || geometry.layout.noCurtain ? [] : walkShape
    ? walkShape.openings.filter(op => op.kind === 'window').map(op => {
      const w = walkShape.walls.find(wall => wall.id === op.wall);
      return w && {w, from:op.offset - op.width / 2 - 0.3, to:op.offset + op.width / 2 + 0.3, depth:w.thickness / 2 + 0.22};
    }).filter(Boolean)
    : geometry.window.none || geometry.window.passage ? [] : [{from:geometry.window.x0 - 0.3, to:geometry.window.x1 + 0.3, depth:0.22}];
  const inCurtain = (x, z, margin) => curtains.some(c => {
    const along = c.w ? (x - c.w.a[0]) * c.w.ux + (z - c.w.a[1]) * c.w.uz : x;
    const into = c.w ? (x - c.w.a[0]) * c.w.inward[0] + (z - c.w.a[1]) * c.w.inward[1] : z + size.d / 2;
    return along > c.from - margin && along < c.to + margin && into < c.depth + margin;
  });
  // It stands clear of the walls, furniture, curtains and everything that hangs (the pendant, wall cabinets) by 0.45 m,
  // so turning never brings anything up to the lens (a small room tries 0.35, 0.25 and 0.1 m before giving up). A pendant
  // can hang below the eye (工業's cage lamp ends at 1.45 m), so it is never stood in. Of those spots it takes the one
  // farthest in front of the main piece (its back is the side nearest a wall) and not far off its axis, the way a room
  // is photographed, preferring spots whose view of it reaches 1.2 m; without a main piece, the one nearest the centre.
  const awayFromWalls = (x, z, margin) => walkShape
    ? pointIn([x, z], walkShape.polygon) && walkShape.columns.every(c => !pointIn([x, z], c.polygon))
      && walkShape.walls.every(w => { const t = Math.max(0, Math.min(w.len, (x - w.a[0]) * w.ux + (z - w.a[1]) * w.uz)); return Math.hypot(x - (w.a[0] + w.ux * t), z - (w.a[1] + w.uz * t)) > w.thickness / 2 + margin; })
    : Math.abs(x) <= size.w / 2 - margin && Math.abs(z) <= size.d / 2 - margin;
  const hanging = pano ? Object.values(pieceItems(geometry)).filter(piece => piece.hanging && !piece.hidden) : [];
  const panoBlocks = [...footprints, ...hanging];
  const panoClear = (x, z, margin) => awayFromWalls(x, z, margin)
    && !panoBlocks.some(piece => Math.abs(x - piece.x) < piece.sx / 2 + margin && Math.abs(z - piece.z) < piece.sz / 2 + margin)
    && !inCurtain(x, z, margin);
  // The room's main piece: the bed, else the sofa, else what the room is for (a kitchen's counter or island, a
  // bathroom's vanity, a study's desk).
  const fixtureOf = (...kinds) => (geometry?.layout.fixtures ?? []).find(piece => piece && !piece.hidden && kinds.includes(piece.t));
  const panoHero = () => {
    const {bed, sofa} = geometry.layout;
    if (bed && !bed.hidden) return {piece:bed, kind:'bed'};
    if (sofa && !sofa.hidden) return {piece:sofa, kind:'sofa'};
    const piece = fixtureOf('counter', 'island') ?? fixtureOf('vanity') ?? fixtureOf('desk');
    return piece ? {piece, kind:piece.t} : null;
  };
  const panoSpot = () => {
    const centre = centreOf(size), reach = Math.max(shapeExtent(size)?.w ?? size.w, shapeExtent(size)?.d ?? size.d) / 2;
    const hero = panoHero()?.piece;
    let facing = null;
    if (hero) {
      let gap = Infinity;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const half = dx ? hero.sx / 2 : hero.sz / 2;
        let behind = 0;
        while (behind < 3 && awayFromWalls(hero.x - dx * (half + behind + 0.02), hero.z - dz * (half + behind + 0.02), 0)) behind += 0.05;
        if (behind < gap) { gap = behind; facing = [dx, dz]; }
      }
    }
    for (const margin of [0.45, 0.35, 0.25, 0.1]) {
      let best = null, bestScore = -Infinity;
      for (let r = 0; r <= reach; r += 0.1) {
        const turns = Math.max(1, Math.round(2 * Math.PI * r / 0.1));
        for (let i = 0; i < turns; i++) {
          const x = centre.x + r * Math.cos(i / turns * 2 * Math.PI), z = centre.z + r * Math.sin(i / turns * 2 * Math.PI);
          if (!panoClear(x, z, margin)) continue;
          const ahead = facing ? (x - hero.x) * facing[0] + (z - hero.z) * facing[1] : 0;
          const aside = facing ? Math.abs((z - hero.z) * facing[0] - (x - hero.x) * facing[1]) : 0;
          let score = facing ? ahead - 0.3 * aside - 0.05 * r : -r;
          if (facing && score + 100 > bestScore + 1e-6 && sightAlong(x, z, Math.atan2(hero.x - x, z - hero.z)) >= 1.2) score += 100;
          if (score > bestScore + 1e-6) { best = [x, z]; bestScore = score; }
        }
      }
      if (best) return best;
    }
    return null;
  };
  // What the eye (1.6 m) cannot see past: the walls, the curtains, the tall pieces (cabinets, wardrobes, a fridge, a
  // shower's glass) and what hangs (wall cabinets, the pendant). A bed, a sofa, a counter or a table sits below it.
  const TALL = new Set(['cabinet', 'fridge', 'storageWall', 'shower']);
  const tall = !geometry ? [] : [
    ...(geometry.layout.noCabinet ? [] : [{x:(geometry.cabinet.x0 + geometry.cabinet.x1) / 2, z:-size.d / 2 + geometry.cabinet.depth / 2,
      sx:geometry.cabinet.x1 - geometry.cabinet.x0, sz:geometry.cabinet.depth}]),
    ...(geometry.layout.fixtures ?? []).filter(piece => piece && !piece.hidden && TALL.has(piece.t)),
    ...hanging,
  ];
  const sightClear = (x, z) => (walkShape ? pointIn([x, z], walkShape.polygon) && walkShape.columns.every(c => !pointIn([x, z], c.polygon))
      : Math.abs(x) <= size.w / 2 - 0.05 && Math.abs(z) <= size.d / 2 - 0.05)
    && !inCurtain(x, z, 0) && !tall.some(piece => Math.abs(x - piece.x) < piece.sx / 2 && Math.abs(z - piece.z) < piece.sz / 2);
  const sightAlong = (x, z, angle) => {
    const dx = Math.sin(angle), dz = -Math.cos(angle);
    let free = 0;
    while (free < 20 && sightClear(x + dx * (free + 0.05), z + dz * (free + 0.05))) free += 0.05;
    return free;
  };
  // It opens on the room's main piece when the view past it reaches 1.2 m, else turned up to 20° off it to where it
  // does (the piece stays in the picture); otherwise along the longest free line of sight, leaning towards the room's
  // centre when two are close.
  const panoYaw = (x, z) => {
    const hero = panoHero();
    if (hero) {
      const aim = Math.atan2(hero.piece.x - x, z - hero.piece.z);
      panoAim = {kind:hero.kind, yaw:aim};
      for (let off = 0; off <= 0.35; off += 0.05) for (const side of off ? [1, -1] : [1]) {
        if (sightAlong(x, z, aim + side * off) >= 1.2) return aim + side * off;
      }
    }
    const centre = centreOf(size), toCentre = Math.atan2(centre.x - x, z - centre.z);
    let best = 0, bestScore = -Infinity;
    for (let i = 0; i < 64; i++) {
      const angle = i / 64 * 2 * Math.PI;
      const score = sightAlong(x, z, angle) + (Math.hypot(centre.x - x, centre.z - z) > 0.2 ? 0.3 * Math.cos(angle - toCentre) : 0);
      if (score > bestScore) { bestScore = score; best = angle; }
    }
    return best;
  };
  if (walking) {
    const {start:entryStart, end:entryEnd} = roomEntry(size.d, size.openKitchen);
    const depths = [0.43, 0.35, 0.22, 0.08, -0.08, -0.22, -0.35, -0.43];
    const widths = [0.4, 0.32, 0.18, 0, -0.18, -0.36, -0.43];
    const windowCenter = (geometry.window.x0 + geometry.window.x1) / 2;
    const targetX = geometry.layout.sofa ? windowCenter * 0.27 - size.w * 0.17 : windowCenter * 0.65;
    const targetZ = -size.d * 0.43;
    const candidates = [[size.w / 2 - Math.min(0.72, size.w * 0.18), (entryStart + entryEnd) / 2],
      ...(fullViewport ? [0.42, -0.42].flatMap(z => [0.42, -0.42].map(x => [x * size.w, z * size.d])) : []),
      ...depths.flatMap(z => widths.map(x => [x * size.w, z * size.d]))];
    let start, bestClearance = -1;
    for (const [x, z] of candidates) {
      if (!clear(x, z)) continue;
      const distance = Math.hypot(targetX - x, targetZ - z);
      let clearance = 0;
      // Check the path immediately ahead of the lens before preferring the entry.
      for (let i = 1; i <= 30; i++) {
        const ahead = i * 0.05;
        if (ahead >= distance || !clear(x + (targetX - x) * ahead / distance, z + (targetZ - z) * ahead / distance)) break;
        clearance = ahead;
      }
      if (clearance > bestClearance) {
        start = [x, z];
        bestClearance = clearance;
      }
      if (clearance >= 1.5) break;
    }
    start ??= [0, 0];
    if (pano) start = panoSpot() ?? start;
    const eye = Math.min(1.6, size.h - 0.35);
    yaw = pano ? panoYaw(start[0], start[1]) : Math.atan2(targetX - start[0], start[1] - targetZ);
    pitch = pano ? -0.08 : Math.atan2(0.88 - eye, Math.max(1, Math.hypot(targetX - start[0], targetZ - start[1])));
    camera.position.set(start[0], eye, start[1]);
    orient();
  }

  // Run the cutaway directly so switching rooms stays responsive, even in software WebGL.
  let composer, renderPass, ao;
  if (!reference) {
    composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: lite ? 2 : 4 }));
    renderPass = new RenderPass(stage, camera);
    composer.addPass(renderPass);
    ao = new GTAOPass(stage, camera, 1, 1);
    ao.blendIntensity = 0.9;
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: lite ? 8 : 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: lite ? 8 : 16 });
    composer.addPass(ao);
    composer.addPass(new OutputPass());
  }

  let frames = 0, disposed = false, tween = null, moving = false;
  const roomCorner = new T.Vector3();
  const ORBIT_PORTRAIT_WIDTH = 0.94;   // share of the width the room's outer corners (18 cm margin included) span
  const ORBIT_PORTRAIT_BAND = 0.5;     // share of the half-height: clear of the top controls and the bottom bars
  // A frame the page keeps clear of controls (CSS --orbit-frame: clear, the phone room view): the room fills it,
  // upright or on its side, limited by whichever side runs out first, never cut.
  const ORBIT_CLEAR_WIDTH = 0.96;
  const ORBIT_CLEAR_BAND = 0.98;      // under 1, so the corners of a tall room (3.6 m and up) stay inside the frame
  let clearFrame = false;
  const fitOrbit = () => {
    if (experience?.mode !== 'orbit') {
      if (camera.filmOffset) { camera.filmOffset = 0; camera.updateProjectionMatrix(); }
      return;
    }
    let fit = 1, offset = 0;
    if (camera.aspect < 1 || clearFrame) {
      // Portrait screens: the room (its outer corners) spans about 90% of the width, centred, and stays in the band
      // between the controls at the top and the bottom. 100% zoom is this framing; the pivot does not move.
      camera.updateMatrixWorld();
      const vertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      const ext = shapeExtent(size) ?? { w: size.w, d: size.d, cx: 0, cz: 0 };
      const halfWidth = ext.w / 2 + 0.18;
      const halfDepth = ext.d / 2 + 0.18;
      let left = Infinity, right = -Infinity, tall = 0;
      for (const x of [ext.cx - halfWidth, ext.cx + halfWidth]) {
        for (const y of [-0.18, size.h + 0.18]) {
          for (const z of [ext.cz - halfDepth, ext.cz + halfDepth]) {
            roomCorner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
            const depth = -roomCorner.z * vertical;
            const across = roomCorner.x / (depth * camera.aspect);   // screen position at zoom 1, -1…1
            left = Math.min(left, across);
            right = Math.max(right, across);
            tall = Math.max(tall, Math.abs(roomCorner.y / depth));
          }
        }
      }
      fit = clearFrame ? Math.min(2 * ORBIT_CLEAR_WIDTH / (right - left), ORBIT_CLEAR_BAND / tall)
        : Math.min(2 * ORBIT_PORTRAIT_WIDTH / (right - left), ORBIT_PORTRAIT_BAND / tall);
      // Film offset moves the picture sideways without moving the camera (three.js: in film-gauge units).
      offset = (left + right) / 2 * camera.getFilmWidth() * camera.aspect * vertical;
    }
    const zoom = fit * zoomSteps[zoomIndex];
    if (camera.zoom !== zoom || camera.filmOffset !== offset) {
      camera.zoom = zoom;
      camera.filmOffset = offset;
      camera.updateProjectionMatrix();
    }
  };
  let afterRoomFrame;
  let editor = null;
  renderer.info.autoReset = false;   // the edit overlay adds render calls; count the whole frame
  const scheduler = createRenderScheduler({
    draw: () => {
      if (disposed || gl.isContextLost()) return;
      fitOrbit();
      if (room?.shell && !walking) cutAway(room.shell.walls, camera, controls.target);
      room?.cutaway?.(camera.position);
      renderer.info.reset();
      if (moving || !room || !composer) renderer.render(room?.scene ?? stage, camera); else composer.render();
      editor?.draw();
      frames += 1;
      const onFrame = afterRoomFrame;
      afterRoomFrame = undefined;
      onFrame?.();
    },
    onInteraction: (m) => { moving = m; renderer.setPixelRatio(dpr(m)); if (!m) composer?.setPixelRatio(dpr(false)); },
  });
  controls.addEventListener('start', () => { tween = null; scheduler.start(); });
  controls.addEventListener('change', scheduler.request);
  controls.addEventListener('end', scheduler.end);

  const paintLight = () => {
    if (!room || !experience) return;
    const preset = DAYLIGHT[lightTime];
    const sun = room.sun;
    sun.color.set(preset.color);
    sun.intensity = size.windowType === '無窗' ? 0 : preset.sun;
    const scale = 1 + Math.max(size.w, size.d) / 8;
    sun.position.set(sun.target.position.x + preset.x * 4 * scale, preset.y * 4 * scale, sun.target.position.z - 8 * scale);
    room.scene.environmentIntensity = preset.env;
    if (room.windowGlow) {
      room.windowGlow.color.set(lightTime === 'night' ? '#302a25' : preset.color).lerp(new T.Color('#fff'), lightTime === 'night' ? 0 : 0.80);
      room.windowGlow.emissive.copy(room.windowGlow.color);
      const nightMap = lightTime === 'night' ? room.windowNight : null;
      if (room.windowGlow.emissiveMap !== nightMap) {
        room.windowGlow.emissiveMap = nightMap;
        room.windowGlow.needsUpdate = true;
      }
      if (nightMap) room.windowGlow.emissive.set('#ffffff');
      room.windowGlow.emissiveIntensity = lightTime === 'night' ? 0.72 : lightTime === 'evening' ? 0.64 : 0.98;
    }
    if (room.windowBloom) room.windowBloom.material.opacity = {morning:0.34, noon:0.42, evening:0.19, night:0}[lightTime];
    room.scene.traverse((object) => {   // lamps hang inside their furniture's group
      // Software WebGL loads no HDRI, so the environment's share of the light is missing: a floor on the sky light makes
      // it up, or a night room drew near black on a machine without a GPU (91–94% dark pixels in CI, against a lit room).
      // Day already has that much sky light, so it looks as before.
      if (object.isHemisphereLight) object.intensity = software ? Math.max(preset.sky, SOFTWARE_SKY) : preset.sky;
      if (object.isPointLight) {
        object.userData.installedIntensity ??= object.intensity;
        object.intensity = lightsOn ? object.userData.installedIntensity * 3 : 0;
      }
    });
    renderer.shadowMap.needsUpdate = true;
    scheduler.request();
  };

  // The vertical field of view that shows `panoWidth` across, kept under 100° so a tall phone does not bend the room.
  function panoFov() {
    const atStart = panoWidth >= panoWidest - 0.01;
    panoWidest = Math.max(PANO_NARROWEST, Math.min(PANO_WIDEST, T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(50)) * camera.aspect))));
    panoWidth = atStart ? panoWidest : Math.min(panoWidth, panoWidest);
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(panoWidth / 2)) / camera.aspect));
    camera.updateProjectionMatrix();
    experience?.onPose?.(camera.position.x, camera.position.z, T.MathUtils.radToDeg(yaw), {yaw, pitch, width:panoWidth, widest:panoWidest, aim:panoAim});
  }
  function panoZoom(scale) {
    const next = T.MathUtils.clamp(panoWidth * scale, PANO_NARROWEST, panoWidest);
    if (Math.abs(next - panoWidth) < 0.01) return;
    panoWidth = next;
    panoFov();
    scheduler.request();
  }
  const moveToward = (x, z) => {
    const dx = x - camera.position.x;
    const dz = z - camera.position.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let n = 0; n < steps; n++) {
      const nextX = camera.position.x + dx / steps;
      const nextZ = camera.position.z + dz / steps;
      if (!clear(nextX, nextZ)) break;
      camera.position.x = nextX;
      camera.position.z = nextZ;
    }
    orient();
    scheduler.request();
  };
  const walk = (direction) => {
    if (!walking || pano) return;
    const vector = {forward, back:forward.clone().negate(), left:right.clone().negate(), right}[direction];
    if (vector) moveToward(camera.position.x + vector.x * 0.28, camera.position.z + vector.z * 0.28);
  };
  const canvas = renderer.domElement;
  if (walking) {
    let pointer;
    canvas.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(event.pointerId);
      pointer = {x:event.clientX, y:event.clientY, moved:false};
    });
    canvas.addEventListener('pointermove', event => {
      if (!pointer || !event.isPrimary) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.moved && Math.hypot(dx, dy) < 4) return;
      pointer = {x:event.clientX, y:event.clientY, moved:true};
      // Drag a scene, not a camera: in 環景 the room follows the finger, and a narrower view turns slower.
      const speed = pano ? 0.006 * panoWidth / panoWidest : 0.006;
      yaw += dx * (pano ? -speed : speed);
      pitch = T.MathUtils.clamp(pitch + dy * speed, pano ? -1.2 : -1.35, pano ? 1.2 : 1.35);
      orient();
      scheduler.request();
    });
    canvas.addEventListener('pointerup', event => {
      if (!event.isPrimary) return;
      if (pointer && !pointer.moved && !pano) {
        const rect = canvas.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
        const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
        if (hit && clear(hit.x, hit.z)) moveToward(hit.x, hit.z);
      }
      pointer = undefined;
    });
    canvas.addEventListener('pointercancel', () => { pointer = undefined; });
    if (pano) {
      // Pinch and wheel zoom the field of view.
      const touches = new Map();
      let spread = 0;
      const between = () => { const [a, b] = [...touches.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
      canvas.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch') return;
        touches.set(event.pointerId, {x:event.clientX, y:event.clientY});
        if (touches.size === 2) { spread = between(); pointer = undefined; }
      }, true);
      canvas.addEventListener('pointermove', event => {
        if (!touches.has(event.pointerId)) return;
        touches.set(event.pointerId, {x:event.clientX, y:event.clientY});
        if (touches.size < 2) return;
        const next = between();
        if (spread > 0 && next > 0) panoZoom(spread / next);
        spread = next;
        event.stopImmediatePropagation();
      }, true);
      const lift = event => { touches.delete(event.pointerId); if (touches.size < 2) spread = 0; };
      canvas.addEventListener('pointerup', lift, true);
      canvas.addEventListener('pointercancel', lift, true);
      canvas.addEventListener('wheel', event => { event.preventDefault(); panoZoom(Math.exp(event.deltaY * 0.0015)); }, {passive:false});
    }
    canvas.addEventListener('keydown', event => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (pano) {
        const turn = {ArrowLeft:[-0.15, 0], ArrowRight:[0.15, 0], ArrowUp:[0, 0.1], ArrowDown:[0, -0.1]}[event.key];
        const zoom = {'+':0.85, '=':0.85, '-':1 / 0.85, '_':1 / 0.85}[event.key];
        if (turn) { yaw += turn[0]; pitch = T.MathUtils.clamp(pitch + turn[1], -1.2, 1.2); orient(); scheduler.request(); }
        else if (zoom) panoZoom(zoom);
        else if (event.key === 'Escape') experience?.onExit?.();
        else return;
        event.preventDefault();
        return;
      }
      const direction = {w:'forward', s:'back', a:'left', d:'right', ArrowUp:'forward', ArrowDown:'back', ArrowLeft:'left', ArrowRight:'right'}[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (direction) {
        event.preventDefault();
        walk(direction);
      }
    });
  }

  // First frame right away with the hand-built room; swap in the scanned furniture when it has arrived
  // (usually already cached, because the swipe screen preloads it).
  // Finishes (walls, floor, ceiling, cabinet, a piece's fabric) change without rebuilding the room; the furniture
  // library's scanned models load on demand and replace their stand-in block when they arrive.
  const painter = createPainter({ textures: experience?.textureBase, request: () => scheduler.request() });
  if (experience?.materials) painter.set(null, experience.materials);
  let library = null, minimap = null;
  const libraryModels = () => (library ??= createModelLibrary({ models: experience?.libraryModels, base: experience?.libraryBase }));
  const coverModels = new Set();
  const hydrate = () => {
    const r = room;
    for (const it of Object.values(builtItems)) {
      const pivot = r?.pieces?.get(it.key);
      if (!it.model || !pivot || pivot.userData.libraryModel === it.model || !libraryModels().has(it.model)) continue;
      const loading = libraryModels().instance(it.model).then((copy) => {
        if (disposed || room !== r || pivot.userData.libraryModel === it.model) return;
        for (const child of [...pivot.children]) {
          if (child.isLight) continue;
          child.traverse((o) => {
            if (o.isMesh && !o.userData.shared) { o.geometry.dispose(); [o.material].flat().forEach((m) => m.dispose()); }
            if (o.isSprite) o.material.dispose();
          });
          child.removeFromParent();
        }
        if (it.tint) for (const m of copy.userData.tint) m.color.set(it.tint);   // the colour picked in the library
        pivot.add(copy);
        pivot.userData.libraryModel = it.model;
        painter.set(room, painter.applied());
        renderer.shadowMap.needsUpdate = true;
        editor?.moved();
        scheduler.request();
      }).catch(() => { /* offline: the stand-in block stays */ });
      coverModels.add(loading);
      loading.then(() => { if (coverModels.delete(loading)) queueCover(); });
    }
  };
  const minimapCamera = () => ({ x: camera.position.x, z: camera.position.z, tx: controls.target.x, tz: controls.target.z });
  const syncMinimap = () => minimap?.update({ geometry: geometryNow, shape: room?.shape ?? null, camera: minimapCamera(), selected: editor?.selected() ?? null });
  let onCover, coverTimer;
  let coverReady = false;
  const stillReady = () => coverReady && !disposed && !coverModels.size && !gl.isContextLost() && !moving;
  const captureStill = angle => {
    if (!stillReady()) return null;
    const shot = camera.clone();
    shot.aspect = COVER_ASPECT;
    if (Object.hasOwn(VIEWS, angle)) {
      shot.position.copy(viewPos(angle));
      shot.lookAt(controls.target);
    }
    shot.updateProjectionMatrix();
    if (room.shell) cutAway(room.shell.walls, shot, controls.target);
    room.cutaway?.(shot.position);
    try { return renderSceneImage(renderer, room.scene, shot, 1536, 1024, 2); }
    finally {
      if (room.shell) cutAway(room.shell.walls, camera, controls.target);
      room.cutaway?.(camera.position);
    }
  };
  const queueCover = () => {
    if (!onCover || !coverReady || coverModels.size) return;
    clearTimeout(coverTimer);
    const write = onCover;
    onCover = undefined;
    coverTimer = scheduleSceneCover(container, () => {
      if (disposed || gl.isContextLost()) return null;
      if (moving || coverModels.size) { onCover = write; queueCover(); return null; }
      const {w, d, cx, cz} = shapeExtent(size) ?? {...size, cx:0, cz:0};
      const bounds = new T.Box3(new T.Vector3(cx-w/2, 0, cz-d/2), new T.Vector3(cx+w/2, size.h, cz+d/2));
      const coverCamera = new T.OrthographicCamera();
      const center = fitHomeOverview(coverCamera, bounds, COVER_ASPECT, new T.Vector3(1, 1, 1.25));
      if (room.shell) cutAway(room.shell.walls, coverCamera, center);
      room.cutaway?.(coverCamera.position);
      try { return renderSceneCover(renderer, room.scene, coverCamera); }
      finally {
        if (room.shell) cutAway(room.shell.walls, camera, controls.target);
        room.cutaway?.(camera.position);
      }
    }, image => { if (!disposed) write(image); });
  };
  let shownAssets = null;
  const show = (assets, final = true, basic = false) => {
    if (disposed) return;
    room?.dispose();
    coverModels.clear();
    shownAssets = assets;
    room = basic ? basicRoom(look,size) : buildScene(look, { assets, size, geometry: geometryNow, closed:walking, softDaylight:fullViewport || walking || (experience && look.name === '靜謐橡木' && size.space === '客廳'),
      quietOak:Boolean(experience && look.name === '靜謐橡木' && !look.paletteVersion && size.space === '客廳'), windowBloom:fullViewport });
    builtItems = pieceItems(geometryNow);
    for (const it of Object.values(builtItems)) if (it.hidden) { const p = room.pieces?.get(it.key); if (p) p.visible = false; }
    rebuilds += 1;
    editor?.rebuilt();
    if (room.pieces) { painter.rebuilt(room); hydrate(); }
    syncMinimap();
    if (lite || reference) room.sun.shadow.mapSize.set(1024, 1024);
    room.scene.environmentIntensity = 0.55;
    room.scene.environment = env;
    if (composer) {
      renderPass.scene = room.scene;
      ao.scene = room.scene;
    }
    renderer.shadowMap.needsUpdate = true;
    paintLight();
    if (final) { ready = true; container.dataset.ready = 'true'; }
    if (final && !basic) { coverReady = true; queueCover(); }
    scheduler.request();
  };
  // Only pay for the stand-in when the real assets are not already cached.
  const standIn = reference || size.roomRef ? undefined : setTimeout(() => { if (!room) show(null, false); }, 120);
  const load = () => {
    const mine = ++gen;
    // Software WebGL draws the furniture models with painted finishes (no scans); reference stills skip the models too.
    const base = software && reference ? Promise.resolve(null)
      : loadAssets(software ? {...look, floorTex:null, wallTex:null, sofaTex:null, bedTex:null, cabinetTex:null, woodTex:null} : look).catch(() => null);
    Promise.all([base, loadCatalogModels(size.curatedItems ?? size.edits?.curatedItems), size.roomRef ? loadRoomShell(size.roomRef) : Promise.resolve(null)]).then(([assets, products, roomShell]) => {
      clearTimeout(standIn);
      if (disposed || mine !== gen) return;
      show({mean:assets?.mean ?? {}, tex:assets?.tex ?? {}, models:{...assets?.models, ...products}, roomShell}, true);
    }).catch(() => {
      clearTimeout(standIn);
      if (disposed || mine !== gen) return;
      if (size.roomRef) { onContextLost?.(); return; }
      show(null);
    }); // offline or blocked: the hand-built room
  };
  const showBasicFirst = onFrame => {
    const generation = ++gen;
    afterRoomFrame = onFrame;
    show(null,true,true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!disposed && gen === generation) load();
    }));
  };
  if (experience?.quickStart && !walking && !size.roomRef) showBasicFirst();
  else load();
  if (!software) loadHDRI().then((t) => {
    if (disposed || gl.isContextLost()) return;
    const pmrem = new T.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(t).texture;
    pmrem.dispose();
    if (room) { room.scene.environment = env; scheduler.request(); }
  }).catch(() => {});

  // Sized in the next frame, and only when the size really changed: WebKit can report a passing size while the page
  // turns, and resizing the canvas inside the observer then raised "ResizeObserver loop completed…".
  let sized = '', resizeFrame = 0;
  const resize = new ResizeObserver(() => { if (!resizeFrame) resizeFrame = requestAnimationFrame(applySize); });
  function applySize() {
    resizeFrame = 0;
    if (disposed) return;
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    const clear = fullViewport && getComputedStyle(container).getPropertyValue('--orbit-frame').trim() === 'clear';
    if (w + 'x' + h + clear === sized) return;
    sized = w + 'x' + h + clear;
    clearFrame = clear;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    // keep the whole room in frame on tall, narrow screens
    camera.fov = Math.min(62, (2 * Math.atan(Math.tan(T.MathUtils.degToRad(16)) * Math.max(1, 1.3 / camera.aspect)) * 180) / Math.PI);
    if (pano) panoFov();
    else if (walking) {
      const verticalForWideView = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(35)) / camera.aspect));
      camera.fov = Math.max(54, verticalForWideView);
      if (fullViewport && camera.fov > 85) {
        // Independent fields of view keep the room visible on portrait screens.
        camera.fov = 85;
        camera.aspect = Math.tan(T.MathUtils.degToRad(35)) / Math.tan(T.MathUtils.degToRad(42.5));
      }
    }
    camera.updateProjectionMatrix();
    scheduler.request();
  }
  applySize();   // sized at once on mount, as before; later changes come through the observer
  resize.observe(container);
  renderer.shadowMap.needsUpdate = true;
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (!disposed) onContextLost?.();
  });

  if (editable) {
    editor = createEditor({ canvas, camera, controls, scheduler, renderer, options: experience, container, locate: (t) => locateOnScreen(t),
      clearMaterialPreview: () => { if (Object.keys(painter.previewing()).length) painter.clearPreview(room); },
      shape: () => room?.shape ?? null,
      room: () => room, geometry: () => geometryNow, builtItems: () => builtItems,
      items: () => Object.fromEntries(Object.entries(builtItems).filter(([, it]) => !it.hidden)) });   // taken out or hidden
  }
  /** Bring the scene to `next` (a roomLayout result, or a roomLayout argument) without rebuilding when it can. */
  const setLayout = (next) => {
    if (disposed || !next) return { rebuilt: false };
    const incoming = next.shape;
    if (!next.layout) next = roomLayout(next);
    if (incoming !== undefined) {
      if (JSON.stringify(incoming ?? null) !== JSON.stringify(size.shape ?? null)) size = { ...size, shape: incoming };
      next = { ...next, shape: incoming };
    } else if (size.shape) next = { ...next, shape: size.shape };
    const was = geometryNow;
    geometryNow = next;
    layoutUpdates += 1;
    if (!room?.pieces) return { rebuilt: false };  // the first build (or the real room after #44's quick-start stand-in) will use it
    const change = diffPieces(was, builtItems, next);
    if (change.rebuild) {
      const catalogItems = ['sofa','table','chair'].map(key => next.layout?.[key]).filter(item => item?.curated);
      loadCatalogModels(catalogItems).then(products => {
        if (disposed) return;
        shownAssets = {...shownAssets, models:{...shownAssets?.models, ...products}};
        show(shownAssets, ready);
      }).catch(() => { if (!disposed) show(shownAssets, ready); });
      return { rebuilt: true };
    }
    const after = pieceItems(next);
    for (const key of [...change.moved, ...change.shown]) {
      const pivot = room.pieces.get(key), it = after[key];
      pivot.position.set(it.x, 0, it.z);
      pivot.rotation.y = it.turn ?? 0;
      pivot.visible = true;
      builtItems[key] = it;
    }
    for (const key of change.hidden) {
      room.pieces.get(key).visible = false;
      builtItems[key] = { ...builtItems[key], hidden: true };
    }
    // flags that change nothing on screen by themselves (locked) still change what the pointer may do
    let flags = false;
    for (const [key, it] of Object.entries(after)) {
      const was = builtItems[key];
      if (!was || was.hidden || Boolean(was.locked) === Boolean(it.locked)) continue;
      builtItems[key] = { ...was, locked: it.locked };
      flags = true;
    }
    if (change.moved.length || change.shown.length || change.hidden.length) {
      renderer.shadowMap.needsUpdate = true;
      editor?.moved();
      syncMinimap();
      scheduler.request();
    } else if (flags) { editor?.moved(); scheduler.request(); }
    return { rebuilt: false, ...change };
  };

/** Where a piece (its bounding-box centre) or a room point {x, y?, z} is on screen, in client pixels; for tests and HUD anchors. */
function locateOnScreen(target) {
    let p;
    if (typeof target === 'string') {
      const pivot = room?.pieces?.get(target);
      if (!pivot?.visible) return null;
      const box = new T.Box3();
      pivot.updateWorldMatrix(true, true);
      pivot.traverse((o) => { if (o.isMesh) box.expandByObject(o); });
      p = box.getCenter(new T.Vector3());
    } else if (target) p = new T.Vector3(target.x, target.y ?? 0, target.z);
    else return null;
    p.project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
  }
  let current = view;
  const flyTo = (to, ms) => {
      const from = camera.position.clone(), t0 = performance.now();
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const mine = tween = {};
      scheduler.start();
      const step = (now) => {
        if (disposed || tween !== mine) return;
        const t = reduced ? 1 : Math.min(1, (now - t0) / ms), q = t * t * (3 - 2 * t);
        camera.position.lerpVectors(from, to, q);
        controls.update();
        scheduler.request();
        if (t < 1) requestAnimationFrame(step); else scheduler.end();
      };
      requestAnimationFrame(step);
  };
  function setZoomIndex(index) {
    zoomIndex = T.MathUtils.clamp(index, 0, zoomSteps.length - 1);
    camera.zoom = zoomSteps[zoomIndex];
    camera.updateProjectionMatrix();
    scheduler.request();
    experience?.onZoom?.({index:zoomIndex, factor:zoomSteps[zoomIndex], atMin:zoomIndex === 0, atMax:zoomIndex === zoomSteps.length - 1});
  }
  function pointerRay(clientX, clientY) {
    const {left, top, width, height} = renderer.domElement.getBoundingClientRect();
    if (!width || !height) return null;
    camera.updateMatrixWorld();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2 * (clientX-left) / width - 1, 1 - 2 * (clientY-top) / height), camera);
    return ray;
  }
  function furnitureHit(x, y) {
    if (!ready || !room?.furnitureParts?.size) return null;
    const ray = pointerRay(x, y); if (!ray) return null;
    room.scene.updateMatrixWorld(true);
    for (const hit of ray.intersectObjects(room.scene.children, true)) {
      if (!hit.object.isMesh) continue;
      let root = hit.object, visible = root.visible;
      while (root.parent && root.parent !== room.scene) { root = root.parent; visible &&= root.visible; }
      if (visible && room.furnitureParts.has(root)) return {key:room.furnitureParts.get(root), point:hit.point};
    }
    return null;
  }
  function cancelFastDrag(keep = false) {
    if (!fastDrag) return;
    if (!keep) for (const {part, origin} of fastDrag.nodes) part.position.copy(origin);
    fastDrag = null; controls.enabled = !walking; renderer.shadowMap.needsUpdate = true; scheduler.end(); scheduler.request();
  }
  const api = {
    requestCover(save) { onCover = save; queueCover(); },
    stillReady,
    captureStill,
    walk,
    steer(side, front, distance) {
      if (!walking || pano || Math.hypot(side, front) < 0.12 || distance <= 0) return;
      moveToward(camera.position.x + (right.x * side + forward.x * front) * distance,
        camera.position.z + (right.z * side + forward.z * front) * distance);
    },
    setLighting(time, on) { lightTime = time; lightsOn = on; paintLight(); },
    /** 環景's direction and field of view (also for the tests). */
    pose: () => ({yaw, pitch, width:panoWidth, x:camera.position.x, z:camera.position.z}),
    /** Where the camera is against the room's box: 環繞 always starts outside its walls and above its ceiling (tests). */
    cameraPlace() {
      const e = shapeExtent(size) ?? { w: size.w, d: size.d, cx: 0, cz: 0 }, p = camera.position;
      return { outside: Math.abs(p.x - e.cx) > e.w / 2 || Math.abs(p.z - e.cz) > e.d / 2, above: p.y > size.h };
    },
    /** How far the view's centre reaches before it meets anything drawn (metres): the tests check 環景 opens into the room. */
    centreDistance() {
      if (!room) return null;
      const ray = new T.Raycaster();
      // The room is built after the last frame; bring every piece to where it is drawn before casting.
      room.scene.updateMatrixWorld(true); camera.updateMatrixWorld();
      ray.setFromCamera(new T.Vector2(0, 0), camera);
      const hit = ray.intersectObject(room.scene, true).find(h => { if (!h.object.isMesh) return false; for (let o = h.object; o; o = o.parent) if (!o.visible) return false; return true; });
      return hit ? hit.distance : null;
    },
    software: Boolean(software),
    zoomBy(delta) {
      if (pano) {
        if (delta) panoZoom(delta > 0 ? 0.8 : 1.25);
        return { index: 0, factor: panoWidest / panoWidth, atMin: panoWidth >= panoWidest - 0.01, atMax: panoWidth <= PANO_NARROWEST + 0.01 };
      }
      if (delta) setZoomIndex(zoomIndex + delta);
      return { index: zoomIndex, factor: zoomSteps[zoomIndex], atMin: zoomIndex === 0, atMax: zoomIndex === zoomSteps.length - 1 };
    },
    resetZoom() { setZoomIndex(DEFAULT_ZOOM_INDEX); },
    pickFurniture(x, y) { return furnitureHit(x, y)?.key ?? null; },
    beginDrag(x, y) {
      if (walking || editable || fastDrag) return null;
      const hit = furnitureHit(x, y), object = movableObjects(roomLayout(size).layout).get(hit?.key);
      if (!object) return null;
      const nodes = [...room.furnitureParts].filter(([, key]) => key === hit.key).map(([part]) => ({part, origin:part.position.clone()}));
      fastDrag = {hit, nodes, item:object.item, plane:new T.Plane(new T.Vector3(0,1,0), -hit.point.y)};
      controls.enabled = false; tween = null; scheduler.start(); return hit.key;
    },
    previewDrag(x, y) {
      if (!fastDrag) return null;
      const point = pointerRay(x,y)?.ray.intersectPlane(fastDrag.plane,new T.Vector3());
      if (!point) return null;
      const dx = point.x-fastDrag.hit.point.x, dz = point.z-fastDrag.hit.point.z;
      if (Math.abs(dx)>100 || Math.abs(dz)>100) return null;
      for (const {part,origin} of fastDrag.nodes) part.position.set(origin.x+dx,origin.y,origin.z+dz);
      renderer.shadowMap.needsUpdate = true; scheduler.request(); return {x:fastDrag.item.x+dx,z:fastDrag.item.z+dz};
    },
    finishDrag:cancelFastDrag,
    setView(v) { current = v; flyTo(viewPos(v), 520); },
    update(nextLook, nextSize, onFrame) {
      cancelFastDrag();
      afterRoomFrame = undefined;
      const resized = nextSize.w !== size.w || nextSize.d !== size.d || nextSize.h !== size.h || JSON.stringify(shapeExtent(nextSize)) !== JSON.stringify(shapeExtent(size));
      look = nextLook; size = nextSize;
      geometryNow = { ...roomLayout(size), ...(size.shape ? { shape: size.shape } : {}) };
      if (resized) {                      // 房間變大變小：鏡頭跟著拉遠或拉近，讓整個房間留在畫面裡
        f = scaleOf(size);
        camera.far = 60 * f; camera.updateProjectionMatrix();
        controls.target.set(...TARGET).multiplyScalar(f).add(centreOf(size));
        flyTo(viewPos(current), 600);
      }
      if (onFrame && !walking && !size.roomRef) showBasicFirst(onFrame);
      else load();
    },
    setLayout,
    select: (key) => editor?.select(key) ?? null,
    group: () => editor?.group() ?? [],
    setGroup: (keys) => editor?.setGroup(keys),
    setMulti: (on) => editor?.setMulti(on),
    selected: () => editor?.selected() ?? null,
    preview: (commands, next) => editor?.preview(commands, next) ?? { shown: [], skipped: commands ?? [] },
    locate: (target) => locateOnScreen(target),
    /** Read-only: the floor outline of a piece's meshes as they stand in the scene, in metres (null when not shown). */
    bounds(key) {
      const pivot = room?.pieces?.get(key);
      if (!pivot?.visible) return null;
      const box = new T.Box3();
      pivot.updateWorldMatrix(true, true);
      pivot.traverse((o) => { if (o.isMesh) box.expandByObject(o); });
      return box.isEmpty() ? null : { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, height: box.max.y };
    },
    /** Where resize grip `i` of the selected piece is on screen ({x, y, axis, sign}), or null when there is none. */
    locateGrip(i = 0) { const g = editor?.gripPoint(i); const at = g && locateOnScreen(g); return at ? { ...at, axis: g.axis, sign: g.sign } : null; },
    /** The room spot on the floor under a screen point (client pixels): {x, z}, or null outside the room. For drops from the page. */
    floorAt(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2((clientX - r.left) / r.width * 2 - 1, 1 - (clientY - r.top) / r.height * 2), camera);
      const p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
      if (!p || (room?.shape ? !pointIn([p.x, p.z], room.shape.polygon) : Math.abs(p.x) > size.w / 2 || Math.abs(p.z) > size.d / 2)) return null;
      return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 };
    },
    previewMaterial(target, spec) { painter.preview(room, target && spec ? { [target]: spec } : {}); },
    /** A whole look at once: {target: spec} for walls, floor, ceiling, cabinet and pieces (a style card under the pointer). */
    previewLook(map) { painter.preview(room, map); },
    /** clearPreview() ends both the AI ghosts and a material preview; 'ai' or 'material' ends only one of them. */
    clearPreview(kind) { if (kind !== 'material') editor?.clearPreview(); if (kind !== 'ai') painter.clearPreview(room); },
    /** The finishes the room keeps: {target: spec}; targets left out go back to how the look builds them. */
    setMaterials(map) { painter.set(room, map); },
    setPins(findings) { editor?.setPins(findings); },
    /** Select a piece or surface and open its menu at client point `at` (e.g. from the room list); fires onContextMenu. */
    openMenu(target, at) { editor?.openMenu(target, at ?? locateOnScreen(target) ?? { x: 0, y: 0 }); },
    /** Draw the room's plan into `canvas` (the page places it); a tap looks at that spot, or calls onPick({x, z}). */
    attachMinimap(canvasEl, { onPick } = {}) {
      minimap?.dispose();
      // a tap next to a wall opens that wall's menu (wall:south is cut away in 3D); elsewhere the view swings over
      minimap = createMinimap(canvasEl, { onPick: onPick ?? ((at) => (at.wall ? api.openMenu(at.wall, { x: at.clientX, y: at.clientY }) : api.lookAt(at.x, at.z))) });
      syncMinimap();
      return minimap;
    },
    /** Swing the view towards a spot of the room (keeps the camera's direction and distance). */
    lookAt(x, z) {
      if (walking) return;
      const spot = new T.Vector3(T.MathUtils.clamp(x, -size.w / 2, size.w / 2), controls.target.y, T.MathUtils.clamp(z, -size.d / 2, size.d / 2));
      const goal = new T.Vector3(...TARGET).multiplyScalar(f).lerp(spot, 0.6);   // keep most of the room in view
      const from = controls.target.clone(), offset = camera.position.clone().sub(from), t0 = performance.now();
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const mine = tween = {};
      scheduler.start();
      const step = (now) => {
        if (disposed || tween !== mine) return;
        const t = reduced ? 1 : Math.min(1, (now - t0) / 450), q = t * t * (3 - 2 * t);
        controls.target.lerpVectors(from, goal, q);
        camera.position.copy(controls.target).add(offset);
        controls.update();
        scheduler.request();
        if (t < 1) requestAnimationFrame(step); else scheduler.end();
      };
      requestAnimationFrame(step);
    },
    stats: () => ({ ready, size, frames, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio(),
      rebuilds, layoutUpdates, pieces: room?.pieces?.size ?? 0, selected: editor?.selected() ?? null, ghosts: editor?.ghosts() ?? 0, grips: editor?.grips() ?? 0,
      hovered: editor?.hovered() ?? null, pins: editor?.pins() ?? 0, previewMaterials: painter.held().previewMaterials,
      libraryModels: library?.loaded().length ?? 0,
      // GPU resources alive right now: should stay flat across repeated edits
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0 }),
    dispose() {
      if (disposed) return;
      cancelFastDrag();
      disposed = true; clearTimeout(standIn); clearTimeout(coverTimer); coverModels.clear();
      editor?.dispose(); painter.dispose(); library?.dispose(); minimap?.dispose();
      scheduler.cancel(); resize.disconnect(); cancelAnimationFrame(resizeFrame); controls.dispose(); room?.dispose();
      env?.dispose();
      composer?.dispose(); ao?.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
  return api;
}
