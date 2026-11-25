// The pure part of the HomeModel test helpers (no file access), so a browser test page can use it too.
const inside = ([x, z], poly) => { let s = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; } return s; };

/** Largest axis-aligned rectangle inside `poly` whose sides lie on the polygon's x / z values (fine for rectilinear rooms). */
export function inscribedRect(poly) {
  const xs = [...new Set(poly.map((p) => p[0]))].sort((a, b) => a - b), zs = [...new Set(poly.map((p) => p[1]))].sort((a, b) => a - b);
  let best = null;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < zs.length; k++) for (let l = k + 1; l < zs.length; l++) {
    const [x0, x1, z0, z1] = [xs[i], xs[j], zs[k], zs[l]], area = (x1 - x0) * (z1 - z0);
    if (best && area <= best.area) continue;
    const e = 1e-3, probes = [];
    for (let t = 0; t <= 8; t++) { const u = x0 + e + (x1 - x0 - 2 * e) * t / 8, v = z0 + e + (z1 - z0 - 2 * e) * t / 8; probes.push([u, z0 + e], [u, z1 - e], [x0 + e, v], [x1 - e, v]); }
    if (probes.every((p) => inside(p, poly)) && !poly.some(([x, z]) => x > x0 + e && x < x1 - e && z > z0 + e && z < z1 - e)) best = { x0, x1, z0, z1, area };
  }
  return best;
}

/**
 * `size` for room `roomId` of `home`, as roomGeometry(home, roomId) will give it.
 * opts.rotation / opts.mirror override the frame (to test turned and mirrored rooms).
 */
export function shapeSize(home, roomId, { rotation = 0, mirror = false, space } = {}) {
  const room = home.rooms.find((r) => r.id === roomId);
  const rect = inscribedRect(room.polygon);
  const h = room.ceiling ?? home.storeys.find((s) => s.id === room.storey)?.height ?? 2.8;
  // like the pipeline (walls split at T junctions): every wall piece that runs along an edge of this room, clipped to it
  const walls = [], openings = [];
  const poly = room.polygon;
  for (const w of home.walls) {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uz = (w.b[1] - w.a[1]) / L;
    let k = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], el = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (el < 0.05 || Math.abs((q[0] - p[0]) / el * uz - (q[1] - p[1]) / el * ux) > 0.02) continue;      // not parallel
      const dist = Math.abs((p[0] - w.a[0]) * -uz + (p[1] - w.a[1]) * ux);
      if (dist > w.thickness / 2 + 0.08) continue;                                                       // not this wall's face
      const t0 = (p[0] - w.a[0]) * ux + (p[1] - w.a[1]) * uz, t1 = (q[0] - w.a[0]) * ux + (q[1] - w.a[1]) * uz;
      const lo = Math.max(0, Math.min(t0, t1) - w.thickness / 2), hi = Math.min(L, Math.max(t0, t1) + w.thickness / 2);
      if (hi - lo < 0.2) continue;
      const id = lo < 0.01 && hi > L - 0.01 ? w.id : `${w.id}#${k++}`;
      // the room is on the side of the wall where the polygon edge's inside lies
      const mid = [w.a[0] + ux * (lo + hi) / 2, w.a[1] + uz * (lo + hi) / 2], probe = (sx) => inside([mid[0] + sx * uz * (w.thickness / 2 + 0.1), mid[1] - sx * ux * (w.thickness / 2 + 0.1)], poly);
      const side = probe(1) ? 'left' : probe(-1) ? 'right' : null;
      walls.push({ ...w, id, a: [w.a[0] + ux * lo, w.a[1] + uz * lo], b: [w.a[0] + ux * hi, w.a[1] + uz * hi],
        left: side === 'left' ? roomId : w.left === roomId ? null : w.left, right: side === 'right' ? roomId : w.right === roomId ? null : w.right });
      for (const o of home.openings.filter((o) => o.wall === w.id && o.offset >= lo && o.offset <= hi)) openings.push({ ...o, wall: id, offset: o.offset - lo });
    }
  }
  const odd = Math.abs(Math.round(rotation / (Math.PI / 2))) % 2 === 1;
  const [rw, rd] = [rect.x1 - rect.x0, rect.z1 - rect.z0];
  return {
    w: Math.round((odd ? rd : rw) * 100) / 100, d: Math.round((odd ? rw : rd) * 100) / 100, h, space: space ?? room.type ?? '客廳',
    shape: {
      roomId, polygon: room.polygon, walls, openings,
      columns: (home.columns ?? []).filter((c) => c.polygon.some((p) => inside(p, room.polygon))),
      frame: { origin: [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2], rotation, mirror }, legacy: false,
    },
  };
}
