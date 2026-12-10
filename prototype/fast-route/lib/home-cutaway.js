// Dollhouse cutaway for the whole-home 3D (#184): the outer walls on the far side of the home stand at full height, the
// ones facing the camera stay cut low, and they swap smoothly as the user orbits. The walls and what hangs on them (prints,
// air conditioners, kitchen wall cabinets, lamp light on the wall) carry a per-vertex `cut` attribute; `createCutaway`
// moves those vertices on the CPU when the camera turns, so shadows, ambient occlusion and picking all see the same walls.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Full height of a back wall (metres): a real room height, a little under the ceiling so the room still reads open. */
export const TALL_HEIGHT = 2.6;
/** How far a wall may turn toward the camera before it starts to lower (dot of its outward normal with the view). */
const TURN_START = 0, TURN_END = -0.35;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * How tall a wall with outward normal [nx, nz] stands, 0 (cut low) … 1 (full height), for a camera looking from `view`
 * (target → camera, any length). A wall whose outside faces the camera hides the room behind it, so it lowers; a wall
 * whose outside faces away is a back wall and rises. No view: every wall is cut low.
 */
export function cutFactor(nx, nz, view) {
  if (!view) return 0;
  const length = Math.hypot(view.x, view.z);
  if (length < 1e-6) return 1;
  return 1 - smooth(TURN_START, TURN_END, -(nx * view.x + nz * view.z) / length);
}

/**
 * Tag a geometry for the cutaway. `depth` 0: a wall, whose part above `low` stretches up to `tall`. `depth` > 0: a piece
 * hung on the wall, `depth` metres into the room, that folds into the wall top when the wall is low.
 * Untagged parts (interior walls) stay put: pass tall 0.
 */
export function tagCut(geometry, nx, nz, tall, depth = 0) {
  const count = geometry.attributes.position.count, data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([nx, nz, tall, depth], i * 4);
  geometry.setAttribute('cut', new T.BufferAttribute(data, 4));
  return geometry;
}

/**
 * The registry of cut geometry. `add(mesh)` keeps a mesh's resting positions (built at full height); `setView(view)`
 * moves every tagged vertex for that camera and returns true when anything moved. `remove(mesh)` forgets one.
 */
export function createCutaway(low) {
  const entries = new Map();
  let view = null, factors = new Map();
  const place = entry => {
    const {mesh, base, cut} = entry, position = mesh.geometry.attributes.position, array = position.array;
    for (let i = 0; i < position.count; i++) {
      const tall = cut[i * 4 + 2];
      if (!tall) continue;
      const nx = cut[i * 4], nz = cut[i * 4 + 1], depth = cut[i * 4 + 3];
      const key = nx.toFixed(4) + ',' + nz.toFixed(4);
      let f = factors.get(key);
      if (f === undefined) factors.set(key, f = cutFactor(nx, nz, view));
      const y = base[i * 3 + 1];
      if (depth > 0) {
        // a hung piece: fold up toward the wall top and back into the wall as the wall lowers
        array[i * 3] = base[i * 3] + nx * (1 - f) * depth;
        array[i * 3 + 1] = y <= low ? y : low + (y - low) * f;
        array[i * 3 + 2] = base[i * 3 + 2] + nz * (1 - f) * depth;
      } else {
        const top = low + (tall - low) * f;
        array[i * 3 + 1] = y <= low ? y : y >= tall ? y - tall + top : low + (y - low) * (top - low) / (tall - low);
      }
    }
    position.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
    // a hung piece folded flat into the wall top draws nothing; skip it
    if (entry.hung) mesh.visible = entry.shown && [...entry.normals].some(key => (factors.get(key) ?? 0) > 0.02);
  };
  return {
    add(mesh, {hung = false} = {}) {
      const cut = mesh.geometry.attributes.cut?.array;
      if (!cut || entries.has(mesh)) return;
      let any = false;
      const normals = new Set();
      for (let i = 2; i < cut.length; i += 4) if (cut[i]) { any = true; normals.add(cut[i - 2].toFixed(4) + ',' + cut[i - 1].toFixed(4)); }
      if (!any) return;
      const entry = {mesh, base: Float32Array.from(mesh.geometry.attributes.position.array), cut, hung, normals, shown: mesh.visible};
      entries.set(mesh, entry);
      place(entry);
    },
    remove(mesh) { entries.delete(mesh); },
    setView(next) {
      const before = factors;
      view = next ? next.clone() : null;
      factors = new Map();
      for (const key of new Set([...entries.values()].flatMap(entry => [...entry.normals]))) {
        const [nx, nz] = key.split(',').map(Number);
        factors.set(key, cutFactor(nx, nz, view));
      }
      let moved = false;
      for (const [key, f] of factors) if (Math.abs((before.get(key) ?? -1) - f) > 1e-4) { moved = true; break; }
      if (!moved) return false;
      for (const entry of entries.values()) place(entry);
      return true;
    },
    /** 0 … 1 for a wall normal under the current view (for tests and night washes). */
    factor: (nx, nz) => cutFactor(nx, nz, view),
    get size() { return entries.size; },
  };
}

const pointInPolygon = (x, z, polygon) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

/**
 * An outer wall's outward normal [nx, nz], or null for a partition (a room on both sides) or a wall with no room.
 * Local -Z of a wall group faces its left room, so the side without a room is outside.
 */
export function outwardNormal(wall, roomsById) {
  if (wall.left && wall.right) return null;
  const room = roomsById.get(wall.left ?? wall.right);
  if (!room) return null;
  const dx = wall.b[0] - wall.a[0], dz = wall.b[1] - wall.a[1], length = Math.hypot(dx, dz);
  if (length < 1e-6) return null;
  let n = [dz / length, -dx / length];          // toward the left side
  if (wall.left) n = [-n[0], -n[1]];
  // check against the room's own shape: the outside must not be inside the room
  const mid = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2], probe = (wall.thickness ?? 0.12) / 2 + 0.15;
  if (room.polygon && pointInPolygon(mid[0] + n[0] * probe, mid[1] + n[1] * probe, room.polygon)) n = [-n[0], -n[1]];
  return n;
}

// ---- What hangs on a full-height wall ----------------------------------------------------------------------------

/** AESTHETIC-BAR palette for the prints: a warm ground with one or two muted shapes, no photos. */
const PRINTS = [
  {ground:'#ece2d0', sun:'#c0714f', hill:'#8f9b80', frame:'#8a6a4a'},
  {ground:'#e8e3d8', sun:'#d4a45c', hill:'#7f909e', frame:'#2f2a25'},
  {ground:'#efe6d6', sun:'#b9704f', hill:'#c9a59b', frame:'#b48f68'},
  {ground:'#e4e0d6', sun:'#8f9b80', hill:'#c8955a', frame:'#8a6a4a'},
];
const AC_BODY = '#f2f0eb', AC_SLOT = '#bdb7ae';

/** A wall's inner face as a frame: origin at its start, `u` along it, `n` outward; `at(s, y, depth)` is a world point. */
function faceFrame(wall) {
  const {a, u, n, thickness} = wall, half = thickness / 2;
  return {
    at: (s, y, depth) => new T.Vector3(a[0] + u[0] * s - n[0] * (half + depth), y, a[1] + u[1] * s - n[1] * (half + depth)),
    // local x along the wall, y up, z into the room
    basis(s, y) {
      const origin = this.at(s, y, 0), x = new T.Vector3(u[0], 0, u[1]), z = new T.Vector3(-n[0], 0, -n[1]);
      const m = new T.Matrix4().makeBasis(x, new T.Vector3(0, 1, 0), z);
      if (m.determinant() < 0) m.makeBasis(x.negate(), new T.Vector3(0, 1, 0), z);
      return m.setPosition(origin);
    },
  };
}

/** Box in the wall's local frame (x along, y up, z into the room), vertex-coloured. */
function part(geometry, colour, x, y, z) {
  geometry.translate(x, y, z);
  const c = new T.Color(colour), count = geometry.attributes.position.count, data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute('color', new T.BufferAttribute(data, 3));
  if (!geometry.index) geometry.setIndex([...Array(count).keys()]);
  return geometry;
}

/** A framed print, centre at the local origin, its back on the wall. */
function printParts(w, h, look) {
  const d = 0.03, border = 0.032, mat = 0.06;
  const iw = w - 2 * (border + mat), ih = h - 2 * (border + mat);
  const parts = [
    part(new T.BoxGeometry(w, border, d), look.frame, 0, h / 2 - border / 2, d / 2),
    part(new T.BoxGeometry(w, border, d), look.frame, 0, -h / 2 + border / 2, d / 2),
    part(new T.BoxGeometry(border, h - 2 * border, d), look.frame, -w / 2 + border / 2, 0, d / 2),
    part(new T.BoxGeometry(border, h - 2 * border, d), look.frame, w / 2 - border / 2, 0, d / 2),
    part(new T.BoxGeometry(w - 2 * border, h - 2 * border, 0.012), '#f7f3ec', 0, 0, 0.006),
    part(new T.PlaneGeometry(iw, ih), look.ground, 0, 0, 0.0135),
    // a low hill across the bottom third and a sun above it, flat colour
    part(new T.PlaneGeometry(iw, ih * 0.34), look.hill, 0, -ih / 2 + ih * 0.17, 0.0142),
    part(new T.CircleGeometry(Math.min(iw, ih) * 0.2, 28), look.sun, iw * 0.16, ih * 0.1, 0.0148),
  ];
  return parts;
}

/** A split air conditioner: a soft white body with a slot along its lower front, back on the wall. */
function acParts() {
  const w = 0.84, h = 0.27, d = 0.2;
  return [
    part(new T.BoxGeometry(w, h, d), AC_BODY, 0, 0, d / 2),
    part(new T.BoxGeometry(w - 0.08, 0.025, 0.006), AC_SLOT, 0, -h / 2 + 0.05, d + 0.002),
    part(new T.BoxGeometry(0.03, 0.008, 0.004), '#9fd3a6', w / 2 - 0.08, h / 2 - 0.06, d + 0.002),
  ];
}

/** Free spans of a wall at heights [y0, y1]: the wall length minus every opening that reaches into that band. */
function freeSpans(wall, y0, y1, margin = 0.1) {
  const blocked = wall.cuts.filter(cut => cut.head > y0 && cut.sill < y1).map(cut => [cut.start - margin, cut.end + margin])
    .sort((p, q) => p[0] - q[0]);
  const spans = [];
  let cursor = 0.12;
  for (const [s, e] of blocked) { if (s > cursor) spans.push([cursor, s]); cursor = Math.max(cursor, e); }
  if (wall.length - 0.12 > cursor) spans.push([cursor, wall.length - 0.12]);
  return spans;
}
/** The spot nearest `want` where a piece `w` wide fits inside a free span, or null. */
function fitAlong(spans, w, want) {
  let best = null;
  for (const [s, e] of spans) {
    if (e - s < w) continue;
    const at = Math.min(e - w / 2, Math.max(s + w / 2, want));
    if (!best || Math.abs(at - want) < Math.abs(best - want)) best = at;
  }
  return best;
}

/** Where a piece's box sits against a wall's inner face: {s, gap} along the wall, or null when it is not against it. */
function against(wall, box, reach) {
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) corners.push([x, z]);
  const half = wall.thickness / 2;
  const inward = ([x, z]) => -((x - wall.a[0]) * wall.n[0] + (z - wall.a[1]) * wall.n[1]) - half;
  const along = ([x, z]) => (x - wall.a[0]) * wall.u[0] + (z - wall.a[1]) * wall.u[1];
  const gap = Math.min(...corners.map(inward)), ss = corners.map(along);
  const s0 = Math.max(0, Math.min(...ss)), s1 = Math.min(wall.length, Math.max(...ss));
  if (gap < -half - 0.05 || gap > reach || s1 - s0 < 0.2) return null;
  return {s: (s0 + s1) / 2, gap, span: [s0, s1]};
}

/**
 * One straight outer wall is often cut into pieces where another room's corner meets it (a plan's wall pieces). Join
 * the pieces that continue each other, so a print can hang centred over a bed that crosses the joint.
 */
export function joinWalls(walls) {
  const groups = [];
  for (const w of walls) {
    const group = groups.find(g => g.ref.n[0] * w.n[0] + g.ref.n[1] * w.n[1] > 0.999 && g.ref.tall === w.tall
      && Math.abs(g.ref.thickness - w.thickness) < 1e-3 && Math.abs((w.a[0] - g.ref.a[0]) * g.ref.n[0] + (w.a[1] - g.ref.a[1]) * g.ref.n[1]) < 0.02);
    if (group) group.list.push(w); else groups.push({ref: w, list: [w]});
  }
  const out = [];
  for (const {ref, list} of groups) {
    const u = ref.u;
    const spans = list.map(w => {
      const sa = (w.a[0] - ref.a[0]) * u[0] + (w.a[1] - ref.a[1]) * u[1], dir = Math.sign(w.u[0] * u[0] + w.u[1] * u[1]) || 1;
      const ends = [sa, sa + dir * w.length].sort((p, q) => p - q);
      const cuts = w.cuts.map(c => { const e = [sa + dir * c.start, sa + dir * c.end].sort((p, q) => p - q); return {...c, start: e[0], end: e[1]}; });
      return {from: ends[0], to: ends[1], cuts};
    }).sort((p, q) => p.from - q.from);
    let run = null;
    const flush = () => {
      if (!run) return;
      out.push({...ref, a: [ref.a[0] + u[0] * run.from, ref.a[1] + u[1] * run.from], length: run.to - run.from,
        cuts: run.cuts.map(c => ({...c, start: c.start - run.from, end: c.end - run.from}))});
    };
    for (const span of spans) {
      if (run && span.from <= run.to + 0.05) { run.to = Math.max(run.to, span.to); run.cuts.push(...span.cuts); }
      else { flush(); run = {from: span.from, to: span.to, cuts: [...span.cuts]}; }
    }
    flush();
  }
  return out;
}

const pieceBox = pivot => { pivot.updateWorldMatrix(true, true); return new T.Box3().setFromObject(pivot); };
const keyOf = pivot => pivot.userData.key ?? pivot.name ?? '';

/**
 * Everything one room hangs on its full-height walls, as world-space geometry tagged for the cutaway:
 * - `decor`: prints and air conditioners in one vertex-coloured mesh;
 * - `cabinets`: the kitchen's wall cabinets (the hidden `hung` pivots of its furniture) baked per material;
 * - `washes`: warm light on the wall behind each lamp, for the night presets.
 * `walls` are the room's full-height walls: {a, u, n, length, thickness, tall, cuts}.
 */
export function buildRoomDecor({room, walls, pieces, order = 0, decorMaterial, washMaterial, modelSpace}) {
  const out = {meshes: [], washes: null};
  if (!walls.length) return out;
  walls = joinWalls(walls);
  const pivots = pieces?.group.children ?? [];
  const parts = [];
  const hang = (wall, s, y, built) => {
    const m = faceFrame(wall).basis(s, y);
    for (const g of built) {
      g.applyMatrix4(m);
      // depth into the room per vertex, so a folding piece lands back in the wall face
      const p = g.attributes.position, data = new Float32Array(p.count * 4), half = wall.thickness / 2;
      for (let i = 0; i < p.count; i++) {
        const depth = Math.max(1e-4, -((p.getX(i) - wall.a[0]) * wall.n[0] + (p.getZ(i) - wall.a[1]) * wall.n[1]) - half);
        data.set([wall.n[0], wall.n[1], wall.tall, depth], i * 4);
      }
      g.setAttribute('cut', new T.BufferAttribute(data, 4));
      parts.push(g);
    }
  };
  const living = room.type === '客廳', bedroom = room.type === '臥室' || /臥/.test(room.name ?? '');
  let art = null;
  if (living || bedroom) {
    // a print over the bed or the sofa when one stands against a full-height wall, else on the longest one
    const anchor = pivots.find(p => keyOf(p) === (living ? 'sofa' : 'bed'));
    const box = anchor ? pieceBox(anchor) : null;
    const w = living ? 1.0 : 0.9, h = living ? 0.7 : 0.62, y = living ? 1.5 : 1.52;
    const options = [];
    if (box && !box.isEmpty()) for (const wall of walls) {
      const at = against(wall, box, 0.45);
      if (at) options.push({wall, want: at.s, score: at.gap});
    }
    for (const wall of [...walls].sort((p, q) => q.length - p.length)) options.push({wall, want: wall.length / 2, score: 9});
    for (const {wall, want} of options.sort((p, q) => p.score - q.score)) {
      if (wall.tall < y + h / 2 + 0.2) continue;
      const s = fitAlong(freeSpans(wall, y - h / 2, y + h / 2), w + 0.1, want);
      if (s === null) continue;
      hang(wall, s, y, printParts(w, h, PRINTS[order % PRINTS.length]));
      art = {wall, s, w};
      break;
    }
    // an air conditioner high on a full-height wall, near an end and clear of the print
    const acW = 0.84, acY = 2.22;
    for (const wall of [...walls].sort((p, q) => (q === art?.wall) - (p === art?.wall) || q.length - p.length)) {
      if (wall.tall < acY + 0.2) continue;
      const spans = freeSpans(wall, acY - 0.15, acY + 0.15).flatMap(([s, e]) => {
        if (art?.wall !== wall) return [[s, e]];
        const a0 = art.s - art.w / 2 - 0.15, a1 = art.s + art.w / 2 + 0.15;
        return [[s, Math.min(e, a0)], [Math.max(s, a1), e]].filter(([p, q]) => q > p);
      });
      const ends = [0.25 + acW / 2, wall.length - 0.25 - acW / 2];
      const s = ends.map(end => fitAlong(spans, acW + 0.1, end)).find(value => value !== null && value !== undefined);
      if (s === undefined || s === null) continue;
      hang(wall, s, acY, acParts());
      break;
    }
  }
  if (parts.length) {
    const geometry = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g), false);
    for (const g of parts) g.dispose();
    const mesh = new T.Mesh(geometry, decorMaterial);
    mesh.name = `decor:${room.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    out.meshes.push(mesh);
  }

  // the kitchen's wall cabinets: back on the full-height wall they hang against, else they stay out
  const toModel = new T.Matrix4().copy(modelSpace.matrixWorld).invert(), relative = new T.Matrix4();
  const buckets = new Map();
  for (const pivot of pivots.filter(p => p.userData.hung)) {
    const box = pieceBox(pivot);
    if (box.isEmpty()) continue;
    const wall = walls.map(w => ({w, at: against(w, box, 0.25)})).filter(x => x.at && x.w.tall >= box.max.y + 0.15)
      .sort((p, q) => p.at.gap - q.at.gap)[0]?.w;
    if (!wall) continue;
    pivot.traverse(mesh => {
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      relative.multiplyMatrices(toModel, mesh.matrixWorld);
      const g = new T.BufferGeometry(), src = mesh.geometry;
      g.setAttribute('position', src.attributes.position.clone());
      if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone());
      if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv.clone());
      if (src.index) g.setIndex(src.index.clone());
      g.applyMatrix4(relative);
      const p = g.attributes.position, data = new Float32Array(p.count * 4), half = wall.thickness / 2;
      for (let i = 0; i < p.count; i++) {
        const depth = Math.max(1e-4, -((p.getX(i) - wall.a[0]) * wall.n[0] + (p.getZ(i) - wall.a[1]) * wall.n[1]) - half);
        data.set([wall.n[0], wall.n[1], wall.tall, depth], i * 4);
      }
      g.setAttribute('cut', new T.BufferAttribute(data, 4));
      const key = mesh.material.uuid + '|' + Object.keys(g.attributes).sort().join(',') + (g.index ? 'i' : 'n');
      if (!buckets.has(key)) buckets.set(key, {material: mesh.material, cast: mesh.castShadow, list: []});
      buckets.get(key).list.push(g);
    });
  }
  for (const {material, cast, list} of buckets.values()) {
    const geometry = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!geometry) continue;
    const mesh = new T.Mesh(geometry, material);
    mesh.name = `cabinets:${room.id}`;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.userData.borrowed = true;   // the room's furniture build owns the material
    out.meshes.push(mesh);
  }

  // night: the light of each lamp near a full-height wall washes up that wall
  const washes = [];
  for (const pivot of pivots) {
    const key = keyOf(pivot);
    if (!/^(lamp|night)/.test(key)) continue;
    const box = pieceBox(pivot);
    if (box.isEmpty()) continue;
    for (const wall of walls) {
      const at = against(wall, box, 0.7);
      if (!at) continue;
      const tall = /^lamp/.test(key), w = tall ? 1.5 : 1.1, top = Math.min(wall.tall - 0.05, box.max.y + (tall ? 0.9 : 0.75));
      const bottom = Math.max(0.05, box.max.y - (tall ? 0.7 : 0.35)), h = top - bottom;
      if (h < 0.3) continue;
      const g = new T.PlaneGeometry(w, h);
      g.translate(0, 0, 0.006);
      const s = Math.min(wall.length - w / 2, Math.max(w / 2, at.s));
      g.applyMatrix4(faceFrame(wall).basis(s, bottom + h / 2));
      tagCut(g, wall.n[0], wall.n[1], wall.tall, 0.006);
      washes.push(g);
      break;
    }
  }
  if (washes.length) {
    const geometry = mergeGeometries(washes, false);
    for (const g of washes) g.dispose();
    const mesh = new T.Mesh(geometry, washMaterial);
    mesh.name = `washes:${room.id}`;
    mesh.raycast = () => {};
    mesh.renderOrder = 2;
    out.washes = mesh;
    out.meshes.push(mesh);
  }
  return out;
}
