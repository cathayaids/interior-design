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
import { buildScene, loadAssets, pieceItems } from './scene.js';
import { pieceInfo, piecesFor, ADDABLE } from './furniture-catalog.js';

import { roomEntry, roomLayout, quarter, turnAbout, ROOM as DEFAULT_ROOM } from './layout.js';

/* ---------------- editing in 3D: pure helpers (exported for tests) ---------------- */
const QUARTER = Math.PI / 2;
const cm = (v) => Math.round(v * 100) / 100;
/** Arrow keys move the selected piece this far (metres). */
export const STEP = 0.05;
/** A dragged piece is pulled flat against a wall once its edge comes this close (metres). */
export const WALL_SNAP = 0.12;
// Pieces that only move with another one: picking them picks their owner (see roomLayout companions).
const OWNER = { nightA: 'bed', nightB: 'bed' };
const COMPANIONS = { sofa: ['lamp', 'sidetable'], bed: ['nightA', 'nightB'] };

/** The piece a pick or a command acts on: bedside tables belong to the bed, dining / desk chairs to their table. */
export function ownerOf(key, layout) {
  if (OWNER[key]) return OWNER[key];
  if (key?.startsWith('dchair:') && layout?.anchor?.key) return layout.anchor.key;
  return key;
}
/** Keys that move and turn together with `key`, among `keys`. */
export function companionsOf(key, keys) {
  const list = COMPANIONS[key] ?? (key === 'dtable' || key === 'desk' ? keys.filter((k) => k.startsWith('dchair:')) : []);
  return list.filter((k) => keys.includes(k));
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
/** Absolute angle after one more quarter turn, in [0, 2π). */
export const nextTurn = (turn = 0) => quarter(turn + QUARTER) * QUARTER;

/**
 * Where `cmd` would put a piece and its companions: [{key, x, z, turn}]. `at` overrides a move's target
 * (the validator's clamped spot); `room` ({w, d}) slides a turned group back inside the walls as roomLayout does.
 * Null for commands that do not place an existing piece.
 */
export function ghostPoses(cmd, items, at = null, room = null) {
  const main = items[cmd?.target];
  if (!main) return null;
  const keys = [cmd.target, ...(cmd.op === 'remove' ? [] : companionsOf(cmd.target, Object.keys(items)))];
  if (cmd.op === 'move') {
    const dx = (at?.x ?? cmd.x) - main.x, dz = (at?.z ?? cmd.z) - main.z;
    return keys.map((k) => ({ key: k, x: items[k].x + dx, z: items[k].z + dz, turn: items[k].turn ?? 0 }));
  }
  if (cmd.op === 'rotate') {
    const q = quarter(cmd.ry - (main.turn ?? 0));
    const poses = keys.map((k) => { const p = turnAbout(items[k], main, q); return { key: k, x: p.x, z: p.z, sx: p.sx, sz: p.sz, turn: (items[k].turn ?? 0) + q * QUARTER }; });
    if (!room) return poses;
    // like roomLayout: a turned group that would stick through a wall slides back in
    const span = (a, s) => [Math.min(...poses.map((p) => p[a] - p[s] / 2)), Math.max(...poses.map((p) => p[a] + p[s] / 2))];
    const push = ([lo, hi], half) => (lo < -half ? -half - lo : hi > half ? half - hi : 0);
    const dx = push(span('x', 'sx'), room.w / 2), dz = push(span('z', 'sz'), room.d / 2);
    return poses.map((p) => ({ key: p.key, x: p.x + dx, z: p.z + dz, turn: p.turn }));
  }
  if (cmd.op === 'remove' || cmd.op === 'restore') return keys.map((k) => ({ key: k, x: items[k].x, z: items[k].z, turn: items[k].turn ?? 0 }));
  return null;
}

// What has to be rebuilt rather than moved: the shell, and each piece's base size / kind.
const shellOf = (g) => JSON.stringify([g.room, g.window, g.cabinet, g.space ?? null, Boolean(g.layout.noCabinet), Boolean(g.layout.noCurtain)]);
const shapeOf = (it) => {
  const odd = quarter(it.turn) % 2 === 1;
  return [odd ? it.sz : it.sx, odd ? it.sx : it.sz, it.h, it.t, it.label, it.ry, it.own]
    .map((v) => (typeof v === 'number' ? Math.round(v * 1000) : v ?? '')).join('|');
};
const samePose = (a, b) => Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.z - b.z) < 1e-4 && quarter(a.turn) === quarter(b.turn);

/**
 * How to get from the built scene to `next` (both roomLayout results). `built` maps key → item for every pivot in
 * the scene, with `hidden:true` for pieces that are currently taken out. Moves, turns, removals and restores of
 * built pieces are transform / visibility changes; a new piece, a new size or a different shell needs a rebuild.
 * @returns {{rebuild:boolean, moved:string[], hidden:string[], shown:string[]}}
 */
export function diffPieces(builtGeometry, built, next) {
  const out = { rebuild: false, moved: [], hidden: [], shown: [] };
  if (shellOf(builtGeometry) !== shellOf(next)) return { ...out, rebuild: true };
  const after = pieceItems(next);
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
  const { onCommand, validate, onSelect, onReject } = ctx.options;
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
  const owned = new Set();   // geometries this layer made (ghost clones share the room's geometry and are not listed)
  const mine = (g) => { owned.add(g); return g; };
  const forget = (root) => root.traverse((o) => { if (o.geometry && owned.delete(o.geometry)) o.geometry.dispose(); });

  let selected = null, selection = null, drag = null, press = null, hoverQueued = false, flashTimer = null;
  // what the page asked for last: re-applied when the scene is (re)built, so a call made before the room is ready is not lost
  let wanted = null, lastPreview = null;
  const slots = {};          // 'drag' | 'flash' | 'preview:<n>' → {keys, group, tone}
  const ray = new T.Raycaster(), ndc = new T.Vector2();

  const room = () => ctx.room();
  const geo = () => ctx.geometry();
  const items = () => ctx.items();
  const pivotOf = (k) => room()?.pieces?.get(k);
  const pickable = (k) => { const it = items()[k], p = pivotOf(k); return Boolean(it && p?.visible && !it.hanging && !it.wall); };
  const infoOf = (k) => piecesFor(geo().space ?? '客廳')[String(k).split(':')[0]] ?? pieceInfo(k);
  const movable = (k) => { const i = infoOf(k); return Boolean(i?.movable && !i.fixed); };
  const check = (cmd) => {
    if (!validate) return { ok: true, reason: '', warnings: [] };
    try { return validate(cmd) ?? { ok: false, reason: '', warnings: [] }; } catch (error) { return { ok: false, reason: String(error?.message ?? error), warnings: [] }; }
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
  const pick = (event) => {
    aim(event);
    if (handle.visible && ray.intersectObject(handle, false).length) return { handle: true };
    const scene = room()?.scene;
    const list = [...(room()?.pieces?.values() ?? [])].filter((p) => pickable(p.userData.key));
    const hit = ray.intersectObjects(list, true).find((h) => h.object.isMesh);
    if (!hit) return null;
    let o = hit.object;
    while (o.parent && o.parent !== scene) o = o.parent;
    return { key: ownerOf(o.userData.key, geo().layout), point: hit.point };
  };
  const floorAt = (event, y) => { aim(event); return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), new T.Vector3()); };

  /* ----- marks: selection frame, box and rotate handle ----- */
  const clearSelectionMarks = () => { if (selection) { forget(selection); selection.removeFromParent(); selection = null; } handle.visible = false; };
  const refreshSelection = () => {
    clearSelectionMarks();
    if (selected && !pickable(selected)) selected = null;
    if (!selected) return;
    const it = items()[selected], pivot = pivotOf(selected);
    const group = new T.Group();
    const under = new T.Mesh(mine(frameGeometry(it.sx, it.sz, 0.05, 0.05)), inkMat);
    const over = new T.Mesh(mine(frameGeometry(it.sx, it.sz, 0.026, 0.038)), paperMat);
    for (const m of [under, over]) { m.position.set(it.x, 0.008, it.z); m.renderOrder = 5; group.add(m); }
    over.renderOrder = 6;
    const box = new T.Box3(), top = new T.Box3();
    pivot.updateWorldMatrix(true, true);   // a fresh or just-moved pivot has not been drawn yet
    pivot.traverse((o) => { if (o.isMesh) box.expandByObject(o); if (o.isSprite) top.expandByObject(o); });
    if (!box.isEmpty()) {
      const size = box.getSize(new T.Vector3()), centre = box.getCenter(new T.Vector3());
      const edges = new T.LineSegments(mine(new T.EdgesGeometry(new T.BoxGeometry(size.x + 0.02, size.y + 0.02, size.z + 0.02))), edgeMat);
      edges.position.copy(centre); edges.renderOrder = 4; group.add(edges);
      // the rotate button floats above the piece, and above its tag when it has one
      if (movable(selected)) { handle.position.set(centre.x, Math.max(box.max.y + 0.3, top.isEmpty() ? 0 : top.max.y + 0.22), centre.z); handle.visible = true; }
    }
    markRoot.add(group);
    selection = group;
  };
  const setSelected = (k, user = false) => {
    k = k ? ownerOf(k, geo().layout) : null;
    wanted = k;
    if (k && !pickable(k)) k = null;
    if (k === selected) return;
    selected = k;
    refreshSelection();
    scheduler.request();
    if (user) tell(onSelect, k);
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
    const result = check(cmd);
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
    drag = { key: k, pointerId: event.pointerId, x0: event.clientX, y0: event.clientY, active: false, y, offset: { x: p.x - it.x, z: p.z - it.z }, want: null, queued: false };
    try { canvas.setPointerCapture(event.pointerId); } catch { /* already captured by the view controls */ }
  };
  const evaluate = (d) => {
    const it = items()[d.key];
    if (!it || !d.want) return null;
    const at = snapToWalls(d.want, it, geo().room);
    const cmd = { op: 'move', target: d.key, x: at.x, z: at.z };
    return { cmd, result: check(cmd), at };
  };
  const paintDrag = () => {
    drag.queued = false;
    if (!drag?.active) return;
    const e = evaluate(drag);
    if (!e) return;
    showGhost('drag', ghostPoses(e.cmd, items(), e.result.clamped ?? e.at, geo().room), e.result.ok ? 'ok' : 'blocked');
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
    if (d.active) {
      scheduler.end();
      const e = commit && evaluate(d);
      const it = items()[d.key];
      if (e && it && Math.hypot(e.at.x - it.x, e.at.z - it.z) >= 0.005) send(e.cmd);
    }
    scheduler.request();
  };

  /* ----- pointer: mouse picks and drags at once; touch taps or long-presses to pick, one finger drags a picked piece ----- */
  const cancelPress = () => { if (press?.timer) clearTimeout(press.timer); press = null; };
  const onDown = (event) => {
    if (!event.isPrimary) { if (drag) endDrag(false); cancelPress(); return; }   // a second finger turns the view
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    const hit = pick(event);
    if (hit?.handle) { stop(event); rotateSelected(); return; }
    const touch = event.pointerType !== 'mouse';
    if (hit && (!touch || hit.key === selected)) {
      stop(event);                          // the view controls never see this gesture
      if (hit.key !== selected) setSelected(hit.key, true);
      if (movable(hit.key)) beginDrag(event, hit.key, hit.point);
      return;
    }
    press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, key: hit?.key ?? null, point: hit?.point ?? null, timer: null, held: false };
    if (hit && touch) {
      const from = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
      press.timer = setTimeout(() => {
        if (!press) return;
        press.held = true; press.timer = null;
        controls.enabled = false;            // stop the turn the controls began
        setSelected(press.key, true);
        navigator.vibrate?.(12);
        if (movable(press.key)) beginDrag(from, press.key, press.point);
      }, LONG_PRESS_MS);
    }
  };
  const onMove = (event) => {
    if (drag && event.pointerId === drag.pointerId) { moveDrag(event); return; }
    if (press && event.pointerId === press.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress();
    if (event.pointerType === 'mouse' && !event.buttons && !hoverQueued) {
      hoverQueued = true;
      requestAnimationFrame(() => {
        hoverQueued = false;
        const hit = pick(event);
        canvas.style.cursor = hit?.handle ? 'pointer' : hit && movable(hit.key) ? 'grab' : hit ? 'pointer' : '';
      });
    }
  };
  const onUp = (event) => {
    if (drag && event.pointerId === drag.pointerId) { endDrag(true); cancelPress(); return; }
    if (press && event.pointerId === press.pointerId) {
      const tap = !press.held;
      const k = press.key;
      cancelPress();
      controls.enabled = true;
      if (tap) setSelected(k, true);       // tap on a piece picks it, tap on the floor lets go
    }
  };
  const onCancel = (event) => { if (drag && event.pointerId === drag.pointerId) endDrag(false); cancelPress(); controls.enabled = true; };
  const onKey = (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'Escape') {
      if (drag) endDrag(false); else if (selected) setSelected(null, true); else return;
      event.preventDefault();
      return;
    }
    const it = selected && items()[selected];
    if (!it || drag) return;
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
  canvas.addEventListener('keydown', onKey);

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
    selected: () => selected,
    preview,
    clearPreview,
    rotateSelected,
    /** The scene was rebuilt (new pivots): drop anything that points at the old ones. */
    rebuilt() {
      if (drag) endDrag(false);
      for (const name of Object.keys(slots)) clearSlot(name);
      if (!selected && wanted && pickable(wanted)) selected = wanted;
      refreshSelection();
      if (lastPreview) preview(lastPreview.commands, lastPreview.next);
    },
    /** Pieces moved or were taken out: follow them. */
    moved() {
      if (drag && !pickable(drag.key)) endDrag(false);
      const before = selected;
      refreshSelection();
      if (before && !selected) tell(onSelect, null);
    },
    /** Pieces currently drawn as ghosts (drag, refusal flash and AI preview together). */
    ghosts: () => ghostRoot.children.reduce((n, g) => n + g.children.length, 0),
    /** Draw the ghosts and marks over the finished frame. */
    draw() {
      const hasGhosts = ghostRoot.children.length > 0, hasMarks = markRoot.children.length > 0 || handle.visible;
      if (!hasGhosts && !hasMarks) return;
      if (handle.visible) {
        const s = 2 * HANDLE_PX * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / ((canvas.clientHeight || 1) * camera.zoom);
        handle.scale.set(s, s, 1);
      }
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
      clearTimeout(flashTimer); cancelPress();
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('keydown', onKey);
      for (const name of Object.keys(slots)) clearSlot(name);
      clearSelectionMarks();
      owned.forEach((g) => g.dispose()); owned.clear();
      [depthOnly, inkMat, paperMat, edgeMat, handle.material, ...Object.values(ghostMat), ...Object.values(toneMat)].forEach((m) => m.dispose());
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
 * @param {object|null} experience focus-view options: {mode:'orbit'|'walk', time, lightsOn, onPose}. In orbit mode the
 *   furniture can be edited with {editable:true, onCommand(cmd, result), validate(cmd) → {ok, reason, warnings, clamped?},
 *   onSelect?(key|null), onReject?(cmd, result)}. The view never changes the room itself: it sends EditCommands and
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
const DAYLIGHT = {
  morning: {color:'#ffe1b2', sun:2.6, sky:0.55, env:0.48, x:-0.4, y:0.75},
  noon: {color:'#fff0d6', sun:3.2, sky:0.65, env:0.55, x:0.3, y:1.2},
  evening: {color:'#ffab6c', sun:1.8, sky:0.45, env:0.36, x:1.5, y:0.55},
  night: {color:'#9eb8ee', sun:0.13, sky:0.24, env:0.13, x:0.55, y:0.9},
};

function basicRoom(look, size) {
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
  if (!layout.noCabinet) box(cabinet.x1-cabinet.x0,2,cabinet.depth,(cabinet.x0+cabinet.x1)/2,1,-d/2+cabinet.depth/2,look.cabinet);
  for (const [item,height,color] of [[layout.sofa,.79,look.sofa],[layout.chair,.74,look.chairFabric],
    [layout.table,.36,look.woodAccent],[layout.sideboard,.65,look.cabinet],
    ...(layout.fixtures ?? []).map(piece => [piece,.76,look.woodAccent])]) {
    if (item) box(item.sx,height,item.sz,item.x,height/2,item.z,color);
  }
  return {scene,sun,dispose() { for (const piece of pieces) {piece.geometry.dispose();piece.material.dispose();} }};
}

export function mountRoom3D(container, look, view = 'A', size = DEFAULT_ROOM, onContextLost, initialZoomIndex = DEFAULT_ZOOM_INDEX, experience = null) {
  const reference = Boolean(size.reference);
  const walking = experience?.mode === 'walk';
  const editable = Boolean(experience?.editable) && !walking;
  let geometryNow = roomLayout(size);   // what the scene shows; setLayout replaces it
  let builtItems = {};                  // key → item for every pivot in the scene (hidden:true when taken out)
  let rebuilds = 0, layoutUpdates = 0;
  let lightTime = experience?.time ?? 'noon';
  let lightsOn = experience?.lightsOn ?? false;
  const scaleOf = (sz) => Math.max(sz.w / DEFAULT_ROOM.w, sz.d / DEFAULT_ROOM.d, sz.h / DEFAULT_ROOM.h, 0.7);
  let f = scaleOf(size), gen = 0;
  const viewPos = (v) => new T.Vector3(...VIEWS[v]).multiplyScalar(f * (experience ? 1.1 : 1));
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  const adapter = reference && gl.getExtension('WEBGL_debug_renderer_info');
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
  let room = null, env = null, ready = false;
  const stage = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, 0.1, 60 * f);
  const zoomSteps = [0.8, 1, 1.25, 1.5];
  let zoomIndex = T.MathUtils.clamp(initialZoomIndex, 0, zoomSteps.length - 1);
  camera.zoom = walking ? 1 : zoomSteps[zoomIndex];
  camera.updateProjectionMatrix();
  camera.position.copy(viewPos(view));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...TARGET).multiplyScalar(f);
  Object.assign(controls, { enableDamping: false, enablePan: false, enableZoom: false, rotateSpeed: 0.6,
    minAzimuthAngle: 0.06, maxAzimuthAngle: 1.42, minPolarAngle: 0.8, maxPolarAngle: 1.45 });
  controls.update();
  controls.enabled = !walking;
  if (editable) controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_ROTATE };   // two fingers turn the view; zoom stays off
  renderer.domElement.tabIndex = experience ? 0 : -1;
  renderer.domElement.setAttribute('aria-label', walking ? '第一人稱空間，使用 WASD 移動'
    : editable ? '3D 空間：點選家具後可拖曳，方向鍵移動 5 公分，R 旋轉 90 度，Delete 拿掉，Esc 取消選取' : '3D 空間');
  const forward = new T.Vector3();
  const right = new T.Vector3();
  let yaw = 0, pitch = -0.1;
  const orient = () => {
    forward.set(Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(-forward.z, 0, forward.x);
    camera.lookAt(camera.position.clone().addScaledVector(forward, Math.cos(pitch)).add(new T.Vector3(0, Math.sin(pitch), 0)));
    experience?.onPose?.(camera.position.x, camera.position.z, T.MathUtils.radToDeg(yaw));
  };
  const geometry = walking ? roomLayout(size) : null;
  const footprints = geometry ? [
    geometry.layout.sofa, geometry.layout.table, geometry.layout.chair, geometry.layout.bed, geometry.layout.sideboard,
    geometry.layout.nightA, geometry.layout.nightB,
    ...(geometry.layout.fixtures ?? []).filter(piece => piece.t !== 'upper'),
    ...(!geometry.layout.noCabinet ? [{
      x:(geometry.cabinet.x0 + geometry.cabinet.x1) / 2, z:-size.d / 2 + geometry.cabinet.depth / 2,
      sx:geometry.cabinet.x1 - geometry.cabinet.x0, sz:geometry.cabinet.depth,
    }] : []),
  ].filter(Boolean) : [];
  const clear = (x, z) => Math.abs(x) <= size.w / 2 - 0.18 && Math.abs(z) <= size.d / 2 - 0.18
    && !footprints.some(piece => Math.abs(x - piece.x) < piece.sx / 2 + 0.08 && Math.abs(z - piece.z) < piece.sz / 2 + 0.08);
  if (walking) {
    const {start:entryStart, end:entryEnd} = roomEntry(size.d, size.openKitchen);
    const depths = [0.43, 0.35, 0.22, 0.08, -0.08, -0.22, -0.35, -0.43];
    const widths = [0.4, 0.32, 0.18, 0, -0.18, -0.36, -0.43];
    const windowCenter = (geometry.window.x0 + geometry.window.x1) / 2;
    const targetX = geometry.layout.sofa ? windowCenter * 0.27 - size.w * 0.17 : windowCenter * 0.65;
    const targetZ = -size.d * 0.43;
    const candidates = [[size.w / 2 - Math.min(0.72, size.w * 0.18), (entryStart + entryEnd) / 2],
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
    const eye = Math.min(1.6, size.h - 0.35);
    yaw = Math.atan2(targetX - start[0], start[1] - targetZ);
    pitch = Math.atan2(0.88 - eye, Math.max(1, Math.hypot(targetX - start[0], targetZ - start[1])));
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
  const fitOrbit = () => {
    if (experience?.mode !== 'orbit') return;
    let fit = 1;
    if (camera.aspect < 1) {
      camera.updateMatrixWorld();
      const vertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      const halfWidth = size.w / 2 + 0.18;
      const halfDepth = size.d / 2 + 0.18;
      for (const x of [-halfWidth, halfWidth]) {
        for (const y of [-0.18, size.h + 0.18]) {
          for (const z of [-halfDepth, halfDepth]) {
            roomCorner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
            const halfHeight = -roomCorner.z * vertical;
            const extent = Math.max(Math.abs(roomCorner.x) / camera.aspect, Math.abs(roomCorner.y));
            fit = Math.min(fit, 0.90 * halfHeight / extent);
          }
        }
      }
    }
    const zoom = fit * zoomSteps[zoomIndex];
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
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
    room.scene.traverse((object) => {   // lamps hang inside their furniture's group
      if (object.isHemisphereLight) object.intensity = preset.sky;
      if (object.isPointLight) {
        object.userData.installedIntensity ??= object.intensity;
        object.intensity = lightsOn ? object.userData.installedIntensity * 3 : 0;
      }
    });
    renderer.shadowMap.needsUpdate = true;
    scheduler.request();
  };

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
    if (!walking) return;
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
      yaw += dx * 0.006;
      pitch = T.MathUtils.clamp(pitch + dy * 0.006, -1.35, 1.35);
      orient();
      scheduler.request();
    });
    canvas.addEventListener('pointerup', event => {
      if (!event.isPrimary) return;
      if (pointer && !pointer.moved) {
        const rect = canvas.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
        const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
        if (hit && clear(hit.x, hit.z)) moveToward(hit.x, hit.z);
      }
      pointer = undefined;
    });
    canvas.addEventListener('pointercancel', () => { pointer = undefined; });
    canvas.addEventListener('keydown', event => {
      const direction = {w:'forward', s:'back', a:'left', d:'right', ArrowUp:'forward', ArrowDown:'back', ArrowLeft:'left', ArrowRight:'right'}[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (direction && !event.altKey && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        walk(direction);
      }
    });
  }

  // First frame right away with the hand-built room; swap in the scanned furniture when it has arrived
  // (usually already cached, because the swipe screen preloads it).
  let shownAssets = null;
  const show = (assets, final = true, basic = false) => {
    if (disposed) return;
    room?.dispose();
    shownAssets = assets;
    room = basic ? basicRoom(look,size) : buildScene(look, { assets, size, geometry: geometryNow, closed:walking, softDaylight:walking || (experience && look.name === '靜謐橡木' && size.space === '客廳'),
      quietOak:Boolean(experience && look.name === '靜謐橡木' && size.space === '客廳') });
    builtItems = pieceItems(geometryNow);
    rebuilds += 1;
    editor?.rebuilt();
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
    scheduler.request();
  };
  // Only pay for the stand-in when the real assets are not already cached.
  const standIn = reference ? undefined : setTimeout(() => { if (!room) show(null, false); }, 120);
  const load = () => {
    const mine = ++gen;
    if (software) {
      show(null);
      return;
    }
    loadAssets(look).then((a) => { clearTimeout(standIn); if (!disposed && mine === gen) show(a); },
      () => { clearTimeout(standIn); if (disposed || mine !== gen) return; show(null, false); ready = true; container.dataset.ready = 'true'; }); // offline or blocked: the hand-built room
  };
  const showBasicFirst = onFrame => {
    const generation = ++gen;
    afterRoomFrame = onFrame;
    show(null,true,true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!disposed && gen === generation) load();
    }));
  };
  if (experience?.quickStart && !walking) showBasicFirst();
  else load();
  if (!software) loadHDRI().then((t) => {
    if (disposed || gl.isContextLost()) return;
    const pmrem = new T.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(t).texture;
    pmrem.dispose();
    if (room) { room.scene.environment = env; scheduler.request(); }
  }).catch(() => {});

  const resize = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    // keep the whole room in frame on tall, narrow screens
    camera.fov = Math.min(62, (2 * Math.atan(Math.tan(T.MathUtils.degToRad(16)) * Math.max(1, 1.3 / camera.aspect)) * 180) / Math.PI);
    if (walking) {
      const verticalForWideView = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(35)) / camera.aspect));
      camera.fov = Math.max(54, verticalForWideView);
    }
    camera.updateProjectionMatrix();
    scheduler.request();
  });
  resize.observe(container);
  renderer.shadowMap.needsUpdate = true;
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (!disposed) onContextLost?.();
  });

  if (editable) {
    editor = createEditor({ canvas, camera, controls, scheduler, renderer, options: experience,
      room: () => room, geometry: () => geometryNow, builtItems: () => builtItems,
      items: () => Object.fromEntries(Object.entries(builtItems).filter(([, it]) => !it.hidden)) });
  }
  /** Bring the scene to `next` (a roomLayout result, or a roomLayout argument) without rebuilding when it can. */
  const setLayout = (next) => {
    if (disposed || !next) return { rebuilt: false };
    if (!next.layout) next = roomLayout(next);
    const was = geometryNow;
    geometryNow = next;
    layoutUpdates += 1;
    if (!room?.pieces) return { rebuilt: false };  // the first build (or the real room after #44's quick-start stand-in) will use it
    const change = diffPieces(was, builtItems, next);
    if (change.rebuild) { show(shownAssets, ready); return { rebuilt: true }; }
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
    if (change.moved.length || change.shown.length || change.hidden.length) {
      renderer.shadowMap.needsUpdate = true;
      editor?.moved();
      scheduler.request();
    }
    return { rebuilt: false, ...change };
  };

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
  }
  return {
    walk,
    steer(side, front, distance) {
      if (!walking || Math.hypot(side, front) < 0.12 || distance <= 0) return;
      moveToward(camera.position.x + (right.x * side + forward.x * front) * distance,
        camera.position.z + (right.z * side + forward.z * front) * distance);
    },
    setLighting(time, on) { lightTime = time; lightsOn = on; paintLight(); },
    zoomBy(delta) {
      if (delta) setZoomIndex(zoomIndex + delta);
      return { index: zoomIndex, factor: zoomSteps[zoomIndex], atMin: zoomIndex === 0, atMax: zoomIndex === zoomSteps.length - 1 };
    },
    resetZoom() { setZoomIndex(DEFAULT_ZOOM_INDEX); },
    setView(v) { current = v; flyTo(viewPos(v), 520); },
    update(nextLook, nextSize, onFrame) {
      afterRoomFrame = undefined;
      const resized = nextSize.w !== size.w || nextSize.d !== size.d || nextSize.h !== size.h;
      look = nextLook; size = nextSize;
      geometryNow = roomLayout(size);
      if (resized) {                      // 房間變大變小：鏡頭跟著拉遠或拉近，讓整個房間留在畫面裡
        f = scaleOf(size);
        camera.far = 60 * f; camera.updateProjectionMatrix();
        controls.target.set(...TARGET).multiplyScalar(f);
        flyTo(viewPos(current), 600);
      }
      if (onFrame && !walking) showBasicFirst(onFrame);
      else load();
    },
    setLayout,
    select: (key) => editor?.select(key) ?? null,
    selected: () => editor?.selected() ?? null,
    preview: (commands, next) => editor?.preview(commands, next) ?? { shown: [], skipped: commands ?? [] },
    clearPreview: () => editor?.clearPreview(),
    /** Where a piece (its bounding-box centre) or a room point {x, y?, z} is on screen, in client pixels; for tests and HUD anchors. */
    locate(target) {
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
    },
    stats: () => ({ ready, size, frames, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio(),
      rebuilds, layoutUpdates, pieces: room?.pieces?.size ?? 0, selected: editor?.selected() ?? null, ghosts: editor?.ghosts() ?? 0,
      // GPU resources alive right now: should stay flat across repeated edits
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0 }),
    dispose() {
      if (disposed) return;
      disposed = true; clearTimeout(standIn);
      editor?.dispose();
      scheduler.cancel(); resize.disconnect(); controls.dispose(); room?.dispose();
      env?.dispose();
      composer?.dispose(); ao?.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
