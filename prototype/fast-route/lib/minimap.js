// Corner minimap for the live view: the room's plan (walls, window, door, furniture footprints), the selected piece and
// where the camera looks from. A tap inside the room asks the view to look at that spot; the page can add room tabs.
// Plain 2D canvas, redrawn only when something changed (no animation loop).
import { roomEntry } from './layout.js';
import { pieceItems } from './scene.js';

const INK = '#29251f', PAPER = '#fbf8f2', WOOD = '#e7dccb', LINE = '#8c7f6c', ACCENT = '#a2562d', GLASS = '#9cc0dc';

/**
 * Plan → pixel mapping that fits a w × d room (metres) into a width × height canvas with `pad` pixels around it.
 * x runs left→right, z back→front (the window wall is at the top).
 */
export function planFrame(room, width, height, pad = 10) {
  const scale = Math.min((width - pad * 2) / room.w, (height - pad * 2) / room.d);
  const ox = width / 2, oy = height / 2;
  return {
    scale,
    toPx: (x, z) => [ox + x * scale, oy + z * scale],
    toRoom: (px, py) => ({ x: (px - ox) / scale, z: (py - oy) / scale }),
    inside: (px, py) => Math.abs(px - ox) <= (room.w / 2) * scale && Math.abs(py - oy) <= (room.d / 2) * scale,
  };
}

/** The wall a tap lands on (within `band` pixels of its line), e.g. 'wall:south', or null. */
export function wallAt(frame, room, px, py, band = 9) {
  const [l, t] = frame.toPx(-room.w / 2, -room.d / 2), [r, b] = frame.toPx(room.w / 2, room.d / 2);
  const within = (v, lo, hi) => v >= lo - band && v <= hi + band;
  const hits = [
    ['wall:north', Math.abs(py - t), within(px, l, r)], ['wall:south', Math.abs(py - b), within(px, l, r)],
    ['wall:west', Math.abs(px - l), within(py, t, b)], ['wall:east', Math.abs(px - r), within(py, t, b)],
  ].filter(([, d, ok]) => ok && d <= band).sort((a, c) => a[1] - c[1]);
  return hits[0]?.[0] ?? null;
}

/** Corners of a footprint turned by `turn` (three.js rotation.y convention), in room metres. */
export function footprintCorners({ x, z, sx, sz, turn = 0 }) {
  // sx/sz are the footprint as it stands for quarter turns; draw the base rectangle turned by the remainder
  const q = Math.round(turn / (Math.PI / 2)), rest = turn - q * (Math.PI / 2);
  const c = Math.cos(rest), s = Math.sin(rest);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const dx = (a * sx) / 2, dz = (b * sz) / 2;
    return [x + dx * c + dz * s, z - dx * s + dz * c];
  });
}

/**
 * @param {HTMLCanvasElement} canvas sized by CSS; the drawing follows its client size and the device pixel ratio
 * @param {{onPick?:(spot:{x:number,z:number})=>void}} opts
 */
export function createMinimap(canvas, { onPick } = {}) {
  const ctx = canvas.getContext('2d');
  let state = null, frame = null, queued = false;
  canvas.setAttribute('role', 'img');
  const draw = () => {
    queued = false;
    if (!state) return;
    const ratio = globalThis.devicePixelRatio || 1;
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { geometry, camera, selected } = state;
    const room = geometry.room;
    frame = planFrame(room, w, h, 10);
    const [l, t] = frame.toPx(-room.w / 2, -room.d / 2), [r, b] = frame.toPx(room.w / 2, room.d / 2);
    ctx.fillStyle = PAPER; ctx.fillRect(l, t, r - l, b - t);
    // furniture
    for (const it of Object.values(pieceItems(geometry))) {
      if (it.hanging || it.wall) continue;
      const pts = footprintCorners(it).map(([x, z]) => frame.toPx(x, z));
      ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath();
      const on = it.key === selected;
      ctx.fillStyle = on ? ACCENT : it.key === 'rug' ? 'rgba(231,220,203,.55)' : WOOD; ctx.fill();
      ctx.lineWidth = on ? 1.5 : 1; ctx.strokeStyle = on ? ACCENT : LINE; ctx.stroke();
    }
    // walls, window (back wall), door (right wall)
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeRect(l, t, r - l, b - t);
    const win = geometry.window;
    if (win && !win.none) { const [a] = frame.toPx(win.x0, 0), [c] = frame.toPx(win.x1, 0); ctx.strokeStyle = GLASS; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(a, t); ctx.lineTo(c, t); ctx.stroke(); }
    const door = roomEntry(room.d, geometry.layout?.openKitchen);
    { const [, a] = frame.toPx(0, door.start), [, c] = frame.toPx(0, door.end); ctx.strokeStyle = PAPER; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(r, a); ctx.lineTo(r, c); ctx.stroke(); }
    // camera: a wedge from where it stands (pulled to the canvas edge) towards what it looks at
    if (camera) {
      const [tx, ty] = frame.toPx(camera.tx, camera.tz);
      let [cx, cy] = frame.toPx(camera.x, camera.z);
      const dx = cx - tx, dy = cy - ty, len = Math.hypot(dx, dy) || 1;
      const reach = Math.min(len, Math.hypot(w, h) / 2 - 8);
      cx = tx + (dx / len) * reach; cy = ty + (dy / len) * reach;
      cx = Math.min(w - 6, Math.max(6, cx)); cy = Math.min(h - 6, Math.max(6, cy));
      const a = Math.atan2(ty - cy, tx - cx), spread = 0.38, arm = 18;
      ctx.fillStyle = 'rgba(162,86,45,.22)'; ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - spread) * arm, cy + Math.sin(a - spread) * arm); ctx.lineTo(cx + Math.cos(a + spread) * arm, cy + Math.sin(a + spread) * arm); ctx.closePath(); ctx.fill();
      ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    }
  };
  const request = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const click = (event) => {
    if (!frame || !state) return;
    const rect = canvas.getBoundingClientRect(), px = event.clientX - rect.left, py = event.clientY - rect.top;
    const wall = wallAt(frame, state.geometry.room, px, py);
    if (!wall && !frame.inside(px, py)) return;
    onPick?.({ ...frame.toRoom(px, py), ...(wall ? { wall } : {}), clientX: event.clientX, clientY: event.clientY });
  };
  canvas.addEventListener('click', click);
  const resize = new ResizeObserver(request);
  resize.observe(canvas);
  return {
    /** geometry: roomLayout(...) result; camera: {x, z, tx, tz} (position and target on the floor); selected: key. */
    update(next) {
      state = { ...state, ...next };
      if (state.geometry) canvas.setAttribute('aria-label', `平面小地圖：${state.geometry.room.w} × ${state.geometry.room.d} 公尺，點一下從那裡看`);
      request();
    },
    frame: () => frame,
    dispose() { canvas.removeEventListener('click', click); resize.disconnect(); },
  };
}
