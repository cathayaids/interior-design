// The room shell of a HomeModel room for the live view and the stills: walls with real door and window holes, the
// floor and ceiling of the room polygon, columns, skirting, and a frame / leaf / sill for every opening.
// Everything is built in the room's frame coordinates (import-design.md §5.2a), where the furniture already lives,
// so the editor's picking, dragging and commands do not change. Surface keys follow §5.2a:
//   wall:<id>, wall:<id>:left|right, floor:<roomId>, ceiling:<roomId>, column:<id>, plus the direction groups
//   wall:north|west|east|south on the room side of each wall, and the legacy 'floor' / 'ceiling'.
import * as T from 'three';

/* ---------- frame (same definition as layout.js toFrame / fromFrame; replaced by those imports once they land) ---------- */
export function toFrame([x, z], { origin = [0, 0], rotation = 0, mirror = false } = {}) {
  const dx = x - origin[0], dz = z - origin[1], c = Math.cos(-rotation), s = Math.sin(-rotation);
  const fx = dx * c + dz * s, fz = -dx * s + dz * c;
  return [mirror ? -fx : fx, fz];
}
export function fromFrame([x, z], { origin = [0, 0], rotation = 0, mirror = false } = {}) {
  const fx = mirror ? -x : x, c = Math.cos(rotation), s = Math.sin(rotation);
  return [fx * c + z * s + origin[0], -fx * s + z * c + origin[1]];
}
const signedArea = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; a += x0 * z1 - x1 * z0; } return a / 2; };
const positive = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p);

/** The room a shape is about: shape.roomId, size.roomId, or the room most of its walls bound. */
export function shapeRoomId(size) {
  const sh = size.shape;
  if (sh.roomId ?? size.roomId) return sh.roomId ?? size.roomId;
  const count = new Map();
  for (const w of sh.walls) for (const r of [w.left, w.right]) if (r) count.set(r, (count.get(r) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** For the camera: the frame-space box the whole room shell occupies ({w, d, h} and its centre), or null for legacy rooms. */
export function shapeExtent(size) {
  if (!usesShape(size)) return null;
  const b = frameShape(size.shape, shapeRoomId(size)).bounds;
  return { w: b.x1 - b.x0, d: b.z1 - b.z0, h: size.h, cx: (b.x0 + b.x1) / 2, cz: (b.z0 + b.z1) / 2, bounds: b };
}

/**
 * Drag target for a piece in a shaped room: stay inside the room's box, and pull flat against a wall when a footprint
 * edge comes within `snap` of an axis-aligned polygon edge it overlaps (the frame's rectangle edges are not always walls).
 */
export function snapToShape({ x, z }, { sx, sz }, fs, snap = 0.12) {
  const b = fs.bounds, cm = (v) => Math.round(v * 100) / 100;
  let px = Math.min(b.x1 - sx / 2, Math.max(b.x0 + sx / 2, x)), pz = Math.min(b.z1 - sz / 2, Math.max(b.z0 + sz / 2, z));
  let bestX = null, bestZ = null;
  const p = fs.polygon;
  for (let i = 0; i < p.length; i++) {
    const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length];
    if (Math.abs(ax - bx) < 1e-6) {   // a wall running along z at x = ax
      const lo = Math.min(az, bz), hi = Math.max(az, bz);
      if (pz + sz / 2 <= lo || pz - sz / 2 >= hi) continue;
      for (const edge of [px - sx / 2, px + sx / 2]) { const d = ax - edge; if (Math.abs(d) < snap && (!bestX || Math.abs(d) < Math.abs(bestX))) bestX = d; }
    } else if (Math.abs(az - bz) < 1e-6) {
      const lo = Math.min(ax, bx), hi = Math.max(ax, bx);
      if (px + sx / 2 <= lo || px - sx / 2 >= hi) continue;
      for (const edge of [pz - sz / 2, pz + sz / 2]) { const d = az - edge; if (Math.abs(d) < snap && (!bestZ || Math.abs(d) < Math.abs(bestZ))) bestZ = d; }
    }
  }
  return { x: bestX !== null ? px + bestX : cm(px), z: bestZ !== null ? pz + bestZ : cm(pz) };
}

/** Does a shape mean "draw it the new way"? No shape, or shape.legacy, keeps the rectangle path exactly. */
export const usesShape = (size) => Boolean(size?.shape && !size.shape.legacy && size.shape.polygon?.length >= 3);

/**
 * The shape in frame coordinates: polygon (signed area > 0), walls with a/b, the side the room is on, the inward
 * normal and its direction group, openings, columns, and the bounds. `roomId` is the room being shown.
 */
export function frameShape(shape, roomId) {
  const frame = shape.frame ?? {};
  const f = (p) => toFrame(p, frame);
  const polygon = positive(shape.polygon.map(f));
  const walls = shape.walls.map((w) => {
    const a = f(w.a), b = f(w.b), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    // v1 'left' looks from a to b in global coordinates; a mirrored frame swaps the sides
    const globalSide = w.left === roomId ? 'left' : w.right === roomId ? 'right' : null;
    const frameSide = globalSide && frame.mirror ? (globalSide === 'left' ? 'right' : 'left') : globalSide;
    // in the frame (x right, z forward / down the plan): left of a→b is (uz, -ux), right is (-uz, ux)
    let inward = frameSide === 'left' ? [uz, -ux] : frameSide === 'right' ? [-uz, ux] : null;
    if (!inward) {   // not tagged: the side whose probe point lies inside the room
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = w.thickness / 2 + 0.1;
      inward = pointIn([m[0] + uz * d, m[1] - ux * d], polygon) ? [uz, -ux] : [-uz, ux];
    }
    const group = Math.abs(inward[1]) >= Math.abs(inward[0]) ? (inward[1] > 0 ? 'north' : 'south') : (inward[0] > 0 ? 'west' : 'east');
    return { ...w, a, b, len, ux, uz, inward, roomSide: globalSide, group };
  });
  const openings = (shape.openings ?? []).filter((o) => walls.some((w) => w.id === o.wall));
  const columns = (shape.columns ?? []).map((c) => ({ ...c, polygon: positive(c.polygon.map(f)) }));
  const xs = polygon.map((p) => p[0]), zs = polygon.map((p) => p[1]);
  for (const w of walls) for (const p of [w.a, w.b]) { xs.push(p[0]); zs.push(p[1]); }
  const bounds = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  return { roomId, polygon, walls, openings, columns, bounds, frame };
}
export function pointIn([x, z], poly) {
  let s = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; }
  return s;
}

/** Hole rectangles on a wall (wall-local u from a, v from the floor), clipped and merged. */
export function holesFor(openings, len, height) {
  const rects = openings
    .map((o) => ({ u0: Math.max(0.02, o.offset - o.width / 2), u1: Math.min(len - 0.02, o.offset + o.width / 2), v0: Math.max(0, o.sill ?? 0), v1: Math.min(height - 0.02, (o.sill ?? 0) + o.height) }))
    .filter((r) => r.u1 - r.u0 > 0.05 && r.v1 - r.v0 > 0.05).sort((p, q) => p.u0 - q.u0);
  const out = [];
  for (const r of rects) {
    const last = out.at(-1);
    if (last && r.u0 < last.u1 && r.v0 < last.v1 && r.v1 > last.v0) Object.assign(last, { u1: Math.max(last.u1, r.u1), v0: Math.min(last.v0, r.v0), v1: Math.max(last.v1, r.v1) });
    else out.push({ ...r });
  }
  return out;
}

/** How far each wall end reaches to close the corner with the walls meeting it there (half their thickness). */
export function cornerExtensions(walls, eps = 0.02) {
  const key = ([x, z]) => `${Math.round(x / eps)}:${Math.round(z / eps)}`, at = new Map();
  for (const w of walls) for (const end of ['a', 'b']) { const k = key(w[end]); if (!at.has(k)) at.set(k, []); at.get(k).push(w); }
  return new Map(walls.map((w) => [w.id, ['a', 'b'].map((end) => {
    const others = at.get(key(w[end])).filter((o) => o !== w);
    return others.length ? Math.max(...others.map((o) => o.thickness / 2)) : 0;
  })]));
}

/**
 * A wall solid with holes, its triangles regrouped into three material groups: 0 = the face on the wall's left
 * (looking a→b in the frame), 1 = the right face, 2 = edges and reveals. Wall-local frame: x along a→b, y up,
 * z across (thickness); rotation.y = atan2(-uz, ux) maps local +x onto a→b and local +z onto the frame's right side.
 */
export function wallGeometry(w, openings, height, extend = [0, 0], tile = 1.6) {
  const s = new T.Shape(), u0 = -extend[0], u1 = w.len + extend[1];
  s.moveTo(u0, 0); s.lineTo(u1, 0); s.lineTo(u1, height); s.lineTo(u0, height); s.closePath();
  for (const hole of holesFor(openings, w.len, height)) {
    const p = new T.Path(), v0 = Math.max(hole.v0, 0.001);   // a door hole touching the outline must stay a hole
    p.moveTo(hole.u0, v0); p.lineTo(hole.u0, hole.v1); p.lineTo(hole.u1, hole.v1); p.lineTo(hole.u1, v0); p.closePath();
    s.holes.push(p);
  }
  const g = new T.ExtrudeGeometry(s, { depth: w.thickness, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -w.thickness / 2);
  return regroup(g.index ? g.toNonIndexed() : g, tile);
}
/** Reorder a non-indexed geometry's triangles into [-z faces (left), +z faces (right), the rest], UVs in metres / tile. */
function regroup(g, tile) {
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count / 3;
  const buckets = [[], [], []];
  for (let t = 0; t < n; t++) {
    const nz = (nor.getZ(t * 3) + nor.getZ(t * 3 + 1) + nor.getZ(t * 3 + 2)) / 3;
    buckets[nz < -0.9 ? 0 : nz > 0.9 ? 1 : 2].push(t);
  }
  const order = buckets.flat(), out = new T.BufferGeometry();
  const P = new Float32Array(n * 9), N = new Float32Array(n * 9), U = new Float32Array(n * 6);
  order.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const src = t * 3 + k, dst = i * 3 + k;
      const x = pos.getX(src), y = pos.getY(src), z = pos.getZ(src);
      P.set([x, y, z], dst * 3); N.set([nor.getX(src), nor.getY(src), nor.getZ(src)], dst * 3);
      // world-scale UVs: faces use (u, v), edges use whichever pair spans the face
      const nx = Math.abs(nor.getX(src)), ny = Math.abs(nor.getY(src));
      U.set(nx > 0.5 ? [z / tile, y / tile] : ny > 0.5 ? [x / tile, z / tile] : [x / tile, y / tile], dst * 2);
    }
  });
  out.setAttribute('position', new T.BufferAttribute(P, 3));
  out.setAttribute('normal', new T.BufferAttribute(N, 3));
  out.setAttribute('uv', new T.BufferAttribute(U, 2));
  let start = 0;
  buckets.forEach((b, i) => { if (b.length) out.addGroup(start * 3, b.length * 3, i); start += b.length; });
  g.dispose();
  return out;
}

/** Floor / ceiling slab of the polygon: top at y (floor) or bottom at y (ceiling), UVs in metres / tile. */
export function slabGeometry(polygon, { y = 0, depth = 0.1, up = true, tile = 1.2 } = {}) {
  const s = new T.Shape(polygon.map(([x, z]) => new T.Vector2(x, -z)));
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);                       // shape's +y (= -z in plan) lies on the floor, extrusion goes up
  g.translate(0, up ? y - depth : y, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  return g;
}

/**
 * Build the shell into `parent`.
 * @param {ReturnType<typeof frameShape>} fs
 * @param {{h:number, closed:boolean, mats:{wall:(side:string)=>T.Material, floor:T.Material, ceiling:T.Material, skirt:T.Material,
 *   frame:T.Material, sill:T.Material, glass:T.Material|null, view:T.Material|null, door:T.Material, column:()=>T.Material}, floorTile?:number}} o
 * @returns {{walls:{id:string, group:T.Group, outward:[number,number], inward:[number,number]}[], surfaces:T.Mesh[], mainWindow:object|null}}
 */
export function buildShell(parent, fs, o) {
  const { h, closed, mats } = o;
  const ext = cornerExtensions(fs.walls);
  const surfaces = [], walls = [];
  const byWall = new Map(); for (const op of fs.openings) { if (!byWall.has(op.wall)) byWall.set(op.wall, []); byWall.get(op.wall).push(op); }
  const tagMesh = (m, surface, aliases = []) => { m.userData.surface = surface; if (aliases.length) m.userData.aliases = aliases; surfaces.push(m); return m; };

  /* floor and ceiling */
  const floor = new T.Mesh(slabGeometry(fs.polygon, { y: 0, depth: 0.1, tile: o.floorTile ?? 1.2 }), mats.floor);
  floor.receiveShadow = true;
  parent.add(tagMesh(floor, `floor:${fs.roomId}`, ['floor']));
  if (closed) {
    const ceil = new T.Mesh(slabGeometry(fs.polygon, { y: h, depth: 0.1, up: false }), mats.ceiling);
    ceil.castShadow = true;
    parent.add(tagMesh(ceil, `ceiling:${fs.roomId}`, ['ceiling']));
  }

  /* walls: one group each (wall, its ceiling lip, skirting, openings) so the cut-away hides them together */
  for (const w of fs.walls) {
    const height = w.height ?? h, ops = byWall.get(w.id) ?? [];
    const g = new T.Group(); g.name = `wall:${w.id}`;
    const angle = Math.atan2(-w.uz, w.ux);
    g.position.set(w.a[0], 0, w.a[1]); g.rotation.y = angle;
    // material slots: [left face, right face, edges]; the room's face also answers to its direction group
    const sideKey = (side) => `wall:${w.id}:${frameToGlobalSide(side, fs.frame)}`;
    const roomFace = w.inward[0] * w.uz - w.inward[1] * w.ux > 0 ? 'left' : 'right';   // (uz,-ux)·inward > 0 → left
    const faceMats = [mats.wall('left'), mats.wall('right'), mats.wall('edge')];
    const mesh = new T.Mesh(wallGeometry(w, ops, height, ext.get(w.id)), faceMats);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.faceSurfaces = [sideKey('left'), sideKey('right'), null];
    mesh.userData.faceAliases = [roomFace === 'left' ? [`wall:${w.group}`, `wall:${w.id}`] : [`wall:${w.id}`],
      roomFace === 'right' ? [`wall:${w.group}`, `wall:${w.id}`] : [`wall:${w.id}`], [`wall:${w.id}`]];
    mesh.userData.roomFace = roomFace === 'left' ? 0 : 1;
    g.add(tagMesh(mesh, sideKey(roomFace)));
    const inSign = roomFace === 'left' ? -1 : 1;   // local z of the room side
    // skirting along the room face, broken at doors
    const doors = holesFor(ops.filter((op) => (op.sill ?? 0) < 0.05), w.len, height);
    let u = 0;
    for (const d of [...doors, { u0: w.len, u1: w.len }]) {
      if (d.u0 - u > 0.05) { const sk = new T.Mesh(new T.BoxGeometry(d.u0 - u, 0.08, 0.015), mats.skirt); sk.position.set((u + d.u0) / 2, 0.04, inSign * (w.thickness / 2 + 0.0075)); g.add(sk); }
      u = Math.max(u, d.u1);
    }
    // the cut ceiling: a lip on the room side at the top, what you point at to change the ceiling in the orbit view
    if (!closed) {
      const lip = new T.Mesh(new T.BoxGeometry(w.len + ext.get(w.id)[0] + ext.get(w.id)[1], 0.06, 0.3), mats.ceiling);
      lip.position.set((w.len + ext.get(w.id)[1] - ext.get(w.id)[0]) / 2, height + 0.03, inSign * (w.thickness / 2 + 0.15 - 0.06));
      g.add(tagMesh(lip, `ceiling:${fs.roomId}`, ['ceiling']));
    }
    for (const op of ops) openingDetail(g, op, w, height, inSign, mats, closed, fs.frame);
    parent.add(g);
    walls.push({ id: w.id, group: g, inward: w.inward, outward: [-w.inward[0], -w.inward[1]], dirGroup: w.group, len: w.len });
  }

  /* columns */
  for (const c of fs.columns) {
    const s = new T.Shape(c.polygon.map(([x, z]) => new T.Vector2(x, -z)));
    const geo = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2);
    const m = new T.Mesh(geo, mats.column());
    m.castShadow = m.receiveShadow = true;
    parent.add(tagMesh(m, `column:${c.id}`));
  }

  /* the main window: widest one, preferring the back (north) wall — the sun, the curtains and the view aim at it */
  const windows = fs.openings.filter((op) => op.kind === 'window').map((op) => ({ op, w: fs.walls.find((w) => w.id === op.wall) }));
  windows.sort((p, q) => (q.w.group === 'north') - (p.w.group === 'north') || q.op.width - p.op.width);
  const main = windows[0] ? placeOnWall(windows[0].w, windows[0].op) : null;
  return { walls, surfaces, mainWindow: main };
}
const frameToGlobalSide = (side, frame) => (frame?.mirror ? (side === 'left' ? 'right' : 'left') : side);

/** Centre and directions of an opening in frame coordinates. */
export function placeOnWall(w, op) {
  const cx = w.a[0] + w.ux * op.offset, cz = w.a[1] + w.uz * op.offset;
  const roomFace = w.inward[0] * w.uz - w.inward[1] * w.ux > 0 ? 'left' : 'right';
  return { x: cx, z: cz, ux: w.ux, uz: w.uz, inward: w.inward, width: op.width, sill: op.sill ?? 0, head: (op.sill ?? 0) + op.height, wall: w.id, group: w.group,
    angle: Math.atan2(-w.uz, w.ux), thickness: w.thickness, offset: op.offset, roomFace };
}

/** Frame, glass, sill and the view outside for a window; casing and a leaf for a door; nothing for a plain opening. */
function openingDetail(g, op, w, height, inSign, mats, closed, frame) {
  const c = op.offset, sill = op.sill ?? 0, head = Math.min(height - 0.02, sill + op.height), width = op.width, t = w.thickness;
  const box = (sx, sy, sz, x, y, z, mat, cast = true) => { const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  if (op.kind === 'window') {
    const fw = 0.05, fz = -inSign * (t / 2 - 0.04);   // frame near the outer face, like the legacy window
    box(width, fw, 0.07, c, sill + fw / 2, fz, mats.frame); box(width, fw, 0.07, c, head - fw / 2, fz, mats.frame);
    for (const fx of [c - width / 2 + fw / 2, c, c + width / 2 - fw / 2]) box(fw, head - sill, 0.07, fx, (sill + head) / 2, fz, mats.frame);
    if (sill > 0) box(width + 0.08, 0.03, 0.2, c, sill - 0.015, inSign * (t / 2 - 0.02), mats.sill);
    if (mats.glass) { const gl = new T.Mesh(new T.PlaneGeometry(width, head - sill), mats.glass); gl.position.set(c, (sill + head) / 2, fz); g.add(gl); }
    if (mats.view && !closed) {
      const v = new T.Mesh(new T.PlaneGeometry(width, head - sill), mats.view);
      v.position.set(c, (sill + head) / 2, -inSign * (t / 2 + 0.1)); if (inSign < 0) v.rotation.y = Math.PI; g.add(v);
    }
  } else if (op.kind === 'door') {
    const cw = 0.05;   // casing on the room side
    const z = inSign * (t / 2 + 0.008);
    box(cw, head, 0.016, c - width / 2 - cw / 2, head / 2, z, mats.skirt, false); box(cw, head, 0.016, c + width / 2 + cw / 2, head / 2, z, mats.skirt, false);
    box(width + cw * 2, cw, 0.016, c, head + cw / 2, z, mats.skirt, false);
    const d = op.door ?? {};
    if (d.swing === 'sliding') { box(width, head - 0.01, 0.035, c + width * 0.45, head / 2, inSign * (t / 2 + 0.03), mats.door); return; }
    if (d.swing !== 'hinged') return;   // unknown: an open doorway, no leaf
    // the leaf stands ajar (65°) into the side it opens to, hinged at the a or b end
    const hingeU = d.hinge === 'b' ? c + width / 2 : c - width / 2;
    const side = d.side ? frameToGlobalSide(d.side, frame) : null;          // door.side is global; a mirrored frame swaps it
    const into = side === 'right' ? 1 : side === 'left' ? -1 : inSign;      // local z: +1 = the frame's right side of a→b
    const leaf = new T.Group(); leaf.position.set(hingeU, 0, 0);
    const m = new T.Mesh(new T.BoxGeometry(width - 0.02, head - 0.01, 0.035), mats.door); m.castShadow = true;
    m.position.set((d.hinge === 'b' ? -1 : 1) * (width - 0.02) / 2, (head - 0.01) / 2, 0); leaf.add(m);
    leaf.rotation.y = (d.hinge === 'b' ? 1 : -1) * into * (65 * Math.PI / 180);
    g.add(leaf);
  }
}

/**
 * The cut-away for the orbit view: hide a wall (with its lip, skirting and window parts) when its outside faces the
 * camera. One dot product per wall; call it when the camera moves. Returns the number of hidden walls.
 */
export function cutAway(walls, camera, target, { margin = 0.15 } = {}) {
  const vx = target.x - camera.position.x, vz = target.z - camera.position.z, l = Math.hypot(vx, vz) || 1;
  let hidden = 0;
  for (const w of walls) {
    const facing = (w.outward[0] * vx + w.outward[1] * vz) / l < -margin;
    w.group.visible = !facing;
    if (facing) hidden++;
  }
  return hidden;
}
