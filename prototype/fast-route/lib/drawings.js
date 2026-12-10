// 施工圖草稿：依這個家的實際尺寸（lib/layout.js 的 roomSize / roomLayout）產生的 SVG 圖紙。純函式、不碰 DOM。
// 圖面跟著尺寸重新配置（牆、窗、櫃、家具、燈位、插座），不是同一張範本換數字。
// 這是交給設計師與施工團隊覆核的草稿；每張圖上都標示「草稿・待專業覆核」。
import { halfExtents, isQuarter, movableRoomFurniture, roomEntry, roomLayout, roomSize, toFrame } from './layout.js';
import { planBounds, wallDiagram } from './home-plan-svg.js';
import { PLAN_FONT } from './plan-font.js';

const W = 840, H = 594;                     // sheet in px; printed on A3 landscape, 1 px = 0.5 mm
const SCALES = [20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 250, 300, 400, 500];
const PLAN = { x: 70, y: 84, w: 500, h: 370 };   // where the plan may sit on the sheet
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The room being drawn. drawingSet sets these before any sheet is built (building is synchronous).
let ROOM, WINDOW, CABINET, LAYOUT, S, N, OX, OZ, OPEN_KITCHEN, SHELL, RUG = true;
/** Pick the largest standard drawing scale (1 : N) at which the plan fits, and centre the plan. */
function useRoom(size) {
  ({ room: ROOM, window: WINDOW, cabinet: CABINET, layout: LAYOUT, shell: SHELL } = roomLayout(size));
  OPEN_KITCHEN = Boolean(size.openKitchen);
  N = SCALES.find((n) => (ROOM.w * 2000) / n <= PLAN.w && (ROOM.d * 2000) / n <= PLAN.h) ?? SCALES.at(-1);
  S = 2000 / N;                             // px per metre at 1 : N
  OX = PLAN.x + PLAN.w / 2; OZ = PLAN.y + PLAN.h / 2;
}
const px = (x) => +(OX + x * S).toFixed(1), pz = (z) => +(OZ + z * S).toFixed(1);

/** 圖面上標的尺寸（mm，取 10 的倍數）。 */
export function roomDims(size) {
  const mm = (m) => Math.round(m * 100) * 10;
  return { w: mm(size.w), d: mm(size.d), h: mm(size.h), mm };
}

const text = (x, y, s, o = '') => `<text x="${x}" y="${y}" ${o}>${esc(s)}</text>`;
function dimH(x0, x1, y, label) {
  return `<g class="dim"><path d="M${x0} ${y}H${x1}M${x0} ${y - 5}v10M${x1} ${y - 5}v10M${x0 - 3} ${y + 3}l6 -6M${x1 - 3} ${y + 3}l6 -6"/>${text((x0 + x1) / 2, y - 5, label, 'text-anchor="middle"')}</g>`;
}
function dimV(y0, y1, x, label) {
  return `<g class="dim"><path d="M${x} ${y0}V${y1}M${x - 5} ${y0}h10M${x - 5} ${y1}h10M${x - 3} ${y0 + 3}l6 -6M${x - 3} ${y1 + 3}l6 -6"/>${text(x - 6, (y0 + y1) / 2, label, `text-anchor="middle" transform="rotate(-90 ${x - 6} ${(y0 + y1) / 2})"`)}</g>`;
}
function sheet({ no, title, scale = `1 : ${N}`, project, date, label, demo }, body) {
  if (label) ({ no, title } = label);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}（草稿）">
<style>.sh{font-family:${PLAN_FONT};fill:#1d1d1b;font-size:10px}.sh path,.sh rect,.sh circle,.sh ellipse,.sh line{fill:none;stroke:#1d1d1b;stroke-width:1}.sh .wall{fill:#1d1d1b;stroke:none}.sh .thin path,.sh .thin rect,.sh .thin circle,.sh .thin line,.sh .thin ellipse{stroke-width:.6}.sh .dash{stroke-dasharray:5 4}.sh .dim path{stroke-width:.6}.sh .dim text{font-size:9px}.sh .fill{fill:#1d1d1b}.sh .tb text{font-size:9px}.sh .big{font-size:15px;font-weight:700}.sh .hatch path{stroke-width:.35;stroke:#6b6b68}.sh .red path,.sh .red circle,.sh .red rect,.sh .red line{stroke:#b3261e}.sh .red text{fill:#b3261e}.sh .blue path,.sh .blue circle,.sh .blue rect{stroke:#1d4f91}.sh .blue text{fill:#1d4f91}</style>
<rect width="${W}" height="${H}" fill="#fdfdfb"/>
<g class="sh">
<rect x="14" y="14" width="${W - 28}" height="${H - 28}" style="stroke-width:1.6"/>
${body}
<g class="tb"><rect x="${W - 234}" y="${H - 104}" width="220" height="90" style="fill:#fdfdfb"/><path d="M${W - 234} ${H - 74}h220M${W - 234} ${H - 44}h220M${W - 124} ${H - 44}v30"/>
${text(W - 226, H - 85, title, 'class="big"')}
${text(W - 226, H - 55, '專案：' + (Array.from(project).length > 24 ? Array.from(project).slice(0, 23).join('') + '…' : project))}
${demo ? '' : text(W - 226, H - 25, '圖號 ' + no)}${text(W - 116, H - 31, '比例 ' + scale)}${text(W - 116, H - 19, '日期 ' + date)}</g>
${text(24, H - 22, demo ? '示意圖面・現場丈量後由設計師檢查' : 'AI 初稿・需現場丈量，經專業團隊確認後才是可施工的圖', 'style="font-size:9px;fill:#6b6b68"')}
</g></svg>`;
}

/* ---------- shared plan pieces ---------- */
function measuredRoomShell(shape) {
  const project = point => {
    const [x,z] = toFrame(point, shape.frame);
    return [px(x), pz(z)];
  };
  const points = polygon => polygon.map(point => project(point).join(',')).join(' ');
  const walls = shape.walls.map(wall => wallDiagram(wall, shape.openings, project, S));
  const columns = shape.columns.map(column => `<polygon fill="#b7ada0" points="${points(column.polygon)}"/>`);
  return `<g class="measured-room-shell" data-room-shell="${esc(shape.roomId)}"><polygon fill="#f4eee5" points="${points(shape.polygon)}"/>${columns.join('')}${walls.join('')}</g>`;
}

const measuredBounds = (shape, pad) => planBounds(shape.polygon.map(point => {
  const [x,z] = toFrame(point, shape.frame);
  return [px(x), pz(z)];
}), pad).join(' ');

/** `upright`, the opening labels' size when set: the door's label stands along its wall and the window's ends at the
 *  window, so the plan needs no wide right margin for them (a phone, where that margin would shrink the whole plan). */
function shell(openKitchen = OPEN_KITCHEN, photoWindow, upright = 0) {
  if (SHELL) {
    const points = polygon => polygon.map(([x,z]) => `${px(x)},${pz(z)}`).join(' ');
    const walls = SHELL.walls.map((wall,i) => {
      const [x,z] = SHELL.floor[i], [a,b] = SHELL.floor[(i+1)%SHELL.floor.length];
      const at = t => [px(x + (a-x)*t), pz(z + (b-z)*t)].join(' ');
      let previous = 0; const strokes = [];
      for (const o of [...wall.openings].sort((l,r) => l.from-r.from)) {
        strokes.push(`<path d="M${at(previous)}L${at(o.from)}"/>`);
        if (o.kind === 'window') strokes.push(`<path class="dash" d="M${at(o.from)}L${at(o.to)}"/>`);
        previous = o.to;
      }
      strokes.push(`<path d="M${at(previous)}L${at(1)}"/>`);
      return `<g data-wall="${esc(wall.id)}">${strokes.join('')}</g>`;
    }).join('');
    const blocks = SHELL.obstacles.map(item => `<polygon data-room-feature="${esc(item.id)}" class="${item.kind === 'door-swing' ? 'dash' : ''}" points="${points(item.polygon)}" style="stroke:#29251f;fill:${item.kind === 'column' ? '#b7ada0' : 'none'}"/>`).join('');
    return `<g data-room-shell="${esc(SHELL.roomId)}"><polygon points="${points(SHELL.floor)}" fill="#f4eee5"/>${walls}${blocks}</g>`;
  }
  const t = 0.12 * S, x0 = px(-ROOM.w / 2), x1 = px(ROOM.w / 2), z0 = pz(-ROOM.d / 2), z1 = pz(ROOM.d / 2);
  const wx0 = px(WINDOW.x0), wx1 = px(WINDOW.x1), door = 0.9 * S;
  const entry = roomEntry(ROOM.d, openKitchen);
  const openingTop = pz(entry.start), openingBottom = pz(entry.end);
  const windowLabel = WINDOW.passage ? '通道（示意）' : photoWindow || '窗（示意）';
  const topWall = WINDOW.none
    ? `<rect class="wall" x="${x0 - t}" y="${z0 - t}" width="${x1 - x0 + 2 * t}" height="${t}"/>`
    : `<rect class="wall" x="${x0 - t}" y="${z0 - t}" width="${wx0 - x0 + t}" height="${t}"/><rect class="wall" x="${wx1}" y="${z0 - t}" width="${x1 - wx1 + t}" height="${t}"/>`;
  const doorSwing = openKitchen ? '' :
    `<path d="M${x1} ${openingBottom}h${-door}" /><path class="dash" d="M${x1 - door} ${openingBottom}A${door} ${door} 0 0 1 ${x1} ${openingTop}"/>`;
  return `<g>
${topWall}
<rect class="wall" x="${x0 - t}" y="${z0}" width="${t}" height="${z1 - z0 + t}"/><rect class="wall" x="${x1}" y="${z0}" width="${t}" height="${openingTop - z0}"/>
<rect class="wall" x="${x1}" y="${openingBottom}" width="${t}" height="${z1 - openingBottom + t}"/><rect class="wall" x="${x0}" y="${z1}" width="${x1 - x0}" height="${t}"/>
<g class="thin">${WINDOW.passage || WINDOW.none ? '' : `<rect x="${wx0}" y="${z0 - t}" width="${wx1 - wx0}" height="${t}"/><path d="M${wx0} ${z0 - t / 2}H${wx1}M${(wx0 + wx1) / 2} ${z0 - t}v${t}"/>`}
${doorSwing}</g>
${upright
  ? text(x1 + t + 4 + upright / 2, (openingTop + openingBottom) / 2, openKitchen ? '開口（示意）' : '門（示意）', 'class="plan-opening-label" text-anchor="middle" style="font-size:9px;writing-mode:vertical-rl"')
  : text(x1 + t + 6, (openingTop + openingBottom) / 2, openKitchen ? '開口（示意）' : '門（示意）', 'class="plan-opening-label" style="font-size:9px"')}${WINDOW.none ? ''
  : text(upright ? wx1 : wx1 + 6, z0 - t - 4, windowLabel, `class="plan-opening-label"${upright ? ' text-anchor="end"' : ''} style="font-size:9px"`)}</g>`;
}
/** Where a drawn sofa's label goes: in the middle of one seat, clear of the backrest line and the seat cuts that cross
 *  its centre (a two-seat sofa is cut in half). A catalogue product is drawn whole, so its label stays in the middle. */
const sofaLabelAt = sofa => {
  if (!sofa || sofa.curated) return sofa;
  const seats = sofa.sz < 1.9 ? 2 : 3;
  return { x:sofa.x + 0.11, z:seats === 2 ? sofa.z - sofa.sz / 4 : sofa.z };
};
/** The same piece before its turn: `sx` is its own width, `sz` its own depth. */
const unturned = p => (p?.turn && Math.round(p.turn / (Math.PI / 2)) % 2 ? { ...p, sx:p.sz, sz:p.sx } : p);
/** True for a catalogue product standing at an angle that is not a quarter turn: sx/sz alone do not describe it. */
const freeTurn = p => Boolean(p?.curated && p.turn && !isQuarter(p.turn));
/** The SVG rotation that matches a `turn` (three.js rotation.y sense; the plan looks down, so it runs the other way). */
const svgTurn = p => -Math.round(p.turn * 180 / Math.PI * 100) / 100;
/** A piece as it stands on the floor: centre and the spans of its (possibly turned) outline along the room's axes. */
const standing = p => { const [hx, hz] = halfExtents(p); return { ...p, sx: hx * 2, sz: hz * 2 }; };
function furniture() {
  const r = (L, rx = 4) => `<rect x="${px(L.x - L.sx / 2)}" y="${pz(L.z - L.sz / 2)}" width="${(L.sx * S).toFixed(1)}" height="${(L.sz * S).toFixed(1)}" rx="${Math.min(rx, S / 12)}"/>`;
  // A catalogue product: a plain rectangle of its own width × depth about its centre, turned like its 3D model.
  const product = (p, rx) => `<g data-product="${p.productId ?? ''}"${freeTurn(p) ? ` transform="rotate(${svgTurn(p)} ${px(p.x)} ${pz(p.z)})"` : ''}>${r(freeTurn(p) ? unturned(p) : p, rx)}</g>`;
/** Owner's and editor-added pieces remain visible on the matching plan. */
function extras() {
  const box = p => `<rect x="${px(p.x - p.sx / 2)}" y="${pz(p.z - p.sz / 2)}" width="${(p.sx * S).toFixed(1)}" height="${(p.sz * S).toFixed(1)}" rx="2"/>`;
  const own = (LAYOUT.own ?? []).map(p => `<g class="own-piece">${box(p)}<path d="M${px(p.x - p.sx / 2)} ${pz(p.z - p.sz / 2)}L${px(p.x + p.sx / 2)} ${pz(p.z + p.sz / 2)}M${px(p.x + p.sx / 2)} ${pz(p.z - p.sz / 2)}L${px(p.x - p.sx / 2)} ${pz(p.z + p.sz / 2)}"/></g>`).join('');
  const added = (LAYOUT.added ?? []).map(p => p.t === 'lamp' || p.t === 'plant'
    ? `<circle cx="${px(p.x)}" cy="${pz(p.z)}" r="${(Math.min(p.sx, p.sz) / 2 * S).toFixed(1)}"/>` : box(p)).join('');
  return own + added;
}
  const { sofa, table, chair, rug, sideboard, lamp, sidetable, plant, bed, nightA, nightB } = LAYOUT;
  const cab = { x: (CABINET.x0 + CABINET.x1) / 2, z: -ROOM.d / 2 + CABINET.depth / 2, sx: CABINET.x1 - CABINET.x0, sz: CABINET.depth };
  const pr = 0.3 * S;
  const sofaSVG = () => {
    const seats = sofa.sz < 1.9 ? 2 : 3, seat = sofa.sz / seats, sx0 = px(sofa.x - sofa.sx / 2 + 0.22);
    const cuts = seats === 3 ? [sofa.z - seat / 2, sofa.z + seat / 2] : [sofa.z];
    return `${r(sofa, 8)}<path d="M${sx0} ${pz(sofa.z - sofa.sz / 2 + 0.17)}v${(sofa.sz - 0.34) * S}${cuts.map((z) => `M${sx0} ${pz(z)}h${(sofa.sx - 0.22) * S}`).join('')}"/>`;
  };
  // 床：床頭板、枕頭、被子反摺線
  const bedSVG = () => {
    if (bed.bunk) {
      const top = unturned(bed), head = top.x - top.sx / 2, front = top.z + top.sz / 2;
      const ladder = Array.from({length:4}, (_, i) => {
        const x = head + top.sx - 0.52 + i * 0.13;
        return `M${px(x)} ${pz(front - 0.12)}V${pz(front)}`;
      }).join('');
      const turn = bed.turn ? ` transform="rotate(${svgTurn(bed)} ${px(bed.x)} ${pz(bed.z)})"` : '';
      return `<g data-bed-layout="bunk"${turn}>${r(top,3)}
        ${r({x:top.x,z:top.z-0.045,sx:top.sx-0.14,sz:top.sz-0.20},3)}
        ${r({x:head+0.31,z:top.z-0.045,sx:0.34,sz:0.48},5)}
        <path d="M${px(head+0.58)} ${pz(front-0.125)}V${pz(front-top.sz+0.065)}${ladder}"/></g>`;
    }
    const bx = bed.x - bed.sx / 2, n = bed.sz >= 1.3 ? 2 : 1, pw = bed.sz / n - 0.16;
    const pillows = Array.from({ length: n }, (_, i) => r({ x: bx + 0.4, z: bed.z - bed.sz / 2 + (bed.sz / n) * (i + 0.5), sx: 0.4, sz: pw }, 5)).join('');
    return `${r(bed, 3)}${r({ x: bx + 0.04, z: bed.z, sx: 0.08, sz: bed.sz }, 0)}${pillows}<path d="M${px(bx + 0.78)} ${pz(bed.z - bed.sz / 2)}v${bed.sz * S}M${px(bx + 0.95)} ${pz(bed.z - bed.sz / 2)}v${bed.sz * S}"/>${[nightA, nightB].filter(Boolean).map((t) => r(t, 2)).join('')}`;
  };
  // 餐廳、書房、廚房、衛浴的家具與設備
  const FIX = { dtable: 6, dchair: 6, desk: 2, counter: 0, upper: 0, fridge: 2, vanity: 2, toilet: 10, shower: 0 };
  const fixSVG = (LAYOUT.fixtures ?? []).map((f) => (f.diningSeat ? `<g data-dining-seat="${esc(f.key)}">${r(f,6)}</g>`
    : f.t === 'petPerch' ? `<g data-fixture="petPerch">${r(f,5)}<circle cx="${px(f.x)}" cy="${pz(f.z)}" r="${0.17*S}"/></g>`
    : f.t === 'storageWall' ? `<g data-fixture="storageWall">${r(f,0)}<path d="M${px(f.x-f.sx/2)} ${pz(f.z)}H${px(f.x+f.sx/2)}"/></g>`
    : f.t === 'upper' ? `<g class="dash">${r(f, 0)}</g>`
    : r(f, FIX[f.t]) + (f.t === 'counter' ? `<circle cx="${px(f.x)}" cy="${pz(f.z - f.sz / 2 + 0.55)}" r="${0.18 * S}"/><rect x="${px(f.x - 0.22)}" y="${pz(f.z + f.sz / 2 - 0.8)}" width="${0.44 * S}" height="${0.5 * S}"/>`
      : f.t === 'vanity' ? `<circle cx="${px(f.x)}" cy="${pz(f.z)}" r="${0.17 * S}"/>` : f.t === 'shower' ? `<path d="M${px(f.x - f.sx / 2)} ${pz(f.z - f.sz / 2)}L${px(f.x + f.sx / 2)} ${pz(f.z + f.sz / 2)}"/>` : ''))).join('');
  return `<g class="thin">${RUG && rug ? `<g class="dash">${r(rug, 0)}</g>` : ''}${fixSVG}
${LAYOUT.noCabinet ? '' : `${r(cab, 0)}<path d="M${px(CABINET.x0)} ${pz(-ROOM.d / 2)}L${px(CABINET.x1)} ${pz(-ROOM.d / 2 + CABINET.depth)}M${px(CABINET.x0 + cab.sx / 3)} ${pz(-ROOM.d / 2)}v${CABINET.depth * S}M${px(CABINET.x0 + (cab.sx * 2) / 3)} ${pz(-ROOM.d / 2)}v${CABINET.depth * S}"/>
`}${sideboard ? r(sideboard, 1) : ''}${sofa?.curated ? product(sofa, 8) : sofa ? sofaSVG() : ''}${bed ? bedSVG() : ''}
${table?.curated ? product(table) : table ? `<ellipse cx="${px(table.x)}" cy="${pz(table.z)}" rx="${(table.sx / 2) * S}" ry="${(table.sz / 2) * S}"/>` : ''}
${chair?.curated ? product(chair, 8) : chair ? `<g transform="rotate(${-20 - (chair.turn ?? 0) * 180 / Math.PI} ${px(chair.x)} ${pz(chair.z)})">${r(unturned(chair), 8)}<path d="M${px(chair.x + unturned(chair).sx / 2 - 0.2)} ${pz(chair.z - unturned(chair).sz / 2 + 0.1)}v${(unturned(chair).sz - 0.2) * S}"/></g>` : ''}
${lamp ? `<circle cx="${px(lamp.x)}" cy="${pz(lamp.z)}" r="${0.2 * S}"/>` : ''}
${sidetable ? `<circle cx="${px(sidetable.x)}" cy="${pz(sidetable.z)}" r="${0.22 * S}"/>` : ''}
${plant ? `<circle cx="${px(plant.x)}" cy="${pz(plant.z)}" r="${pr}"/><path d="M${px(plant.x) - pr * 0.7} ${pz(plant.z) - pr * 0.7}l${pr * 1.4} ${pr * 1.4}M${px(plant.x) - pr * 0.7} ${pz(plant.z) + pr * 0.7}l${pr * 1.4} ${-pr * 1.4}"/>` : ''}${extras()}</g>`;
}
/** `side`: how far left of the room the depth's dimension line stands (the width's stays 34 above, over the window's
 *  label). */
const roomDimsSVG = (dm, side = 34) => dimH(px(-ROOM.w / 2), px(ROOM.w / 2), pz(-ROOM.d / 2) - 34, String(dm.w)) + dimV(pz(-ROOM.d / 2), pz(ROOM.d / 2), px(-ROOM.w / 2) - side, String(dm.d));
const legend = (rows, x = W - 234, y = 40) => `<g><rect x="${x}" y="${y}" width="220" height="${rows.length * 22 + 30}" style="fill:#fdfdfb"/>${text(x + 10, y + 18, '圖例', 'style="font-weight:700"')}${rows.map(([sym, label], i) => `<g transform="translate(${x + 22} ${y + 40 + i * 22})">${sym}</g>${text(x + 44, y + 44 + i * 22, label)}`).join('')}</g>`;

/**
 * Numbered review pins (e.g. feng shui findings) drawn over the plan, in metres.
 * @param {{x:number, z:number, n:number, ok:boolean, from?:{x:number,z:number}}[]} notes
 */
const reviewNotes = (notes, labelFloor = 0) => notes.map(({x, z, n, ok, from}) => {
  // A pin's number reads like the labels: it grows with the floor, and the circle with it.
  const size = Math.max(11, labelFloor), r = size * 10 / 11;
  const color = ok ? '#6f7f68' : '#a04937';
  const line = from ? `<path d="M${px(from.x)} ${pz(from.z)}L${px(x)} ${pz(z)}" style="stroke:${color};stroke-width:2;stroke-dasharray:6 4"/>` : '';
  return `<g class="review-note">${line}<circle cx="${px(x)}" cy="${pz(z)}" r="${r}" style="fill:${color};stroke:#fff;stroke-width:2"/>`
    + text(px(x), pz(z) + size * 4 / 11, String(n), `text-anchor="middle" style="fill:#fff;font-weight:700;font-size:${size}px"`) + '</g>';
}).join('');

/** Compact room plan for comparing placement with the matching 3D geometry. */
/** `labelFloor`: the smallest label size, in the drawing's units, so labels stay readable where the drawing is shown
 *  small (a phone): every label grows to at least that, and the margins grow so the outside labels still fit. */
export function roomReferencePlan(size, look, edit = false, labelFurniture = false, selectedOrNotes = null, reviewPins = [], labelFloor = 0) {
  // The editor passes a selected key in slot five; review pages pass numbered pins there.
  const selected = Array.isArray(selectedOrNotes) ? null : selectedOrNotes;
  const notes = Array.isArray(selectedOrNotes) ? selectedOrNotes : reviewPins;
  useRoom(size);
  RUG = Boolean(look.rug);
  const w = ROOM.w * S, d = ROOM.d * S;
  const shape = size.shape && !size.shape.legacy ? size.shape : null;
  const markers = edit ? movableRoomFurniture(LAYOUT).map(([key, label, piece]) => {
    // The frame of a product at a free angle is its own rectangle, turned; the group keeps a plain translate (drag
    // previews move it) and the label stays level.
    const frame = freeTurn(piece) ? unturned(piece) : piece;
    return `<g class="move-piece${key === selected ? ' selected' : ''}" data-piece="${key}" data-x="${piece.x}" data-z="${piece.z}"
      data-sx="${piece.sx}" data-sz="${piece.sz}" data-turn="${piece.turn ?? 0}" data-product="${piece.productId ?? ''}" tabindex="0" role="button" aria-label="移動${label}"
      aria-pressed="${key === selected}" transform="translate(${px(piece.x)} ${pz(piece.z)})">
      <rect width="${frame.sx * S}" height="${frame.sz * S}" x="${-frame.sx * S / 2}" y="${-frame.sz * S / 2}"${freeTurn(piece) ? ` transform="rotate(${svgTurn(piece)})"` : ''}/>
      <text y="4" text-anchor="middle">${label}</text></g>`;
  }).join('') : '';
  const anchorName = {desk:'書桌',dtable:'餐桌',vanity:'洗手台',counter:'流理台'}[LAYOUT.anchor?.t];
  const labels = !labelFurniture ? '' : [
    ['沙發', sofaLabelAt(LAYOUT.sofa)], ['茶几', LAYOUT.table], ['單椅', LAYOUT.chair], [LAYOUT.bed?.bunk ? '上下舖' : '床', LAYOUT.bed],
    ['收納櫃', LAYOUT.noCabinet ? null : {
      x:(CABINET.x0 + CABINET.x1) / 2, z:-ROOM.d / 2 + CABINET.depth / 2,
    }],
    [anchorName, anchorName ? LAYOUT.anchor : null],
    ['書桌', size.proposalDesk ? LAYOUT.fixtures?.find(item => item.t === 'desk') : null],
    ['寵物跳台', LAYOUT.fixtures?.find(item => item.t === 'petPerch')],
    ['高身收納櫃', LAYOUT.fixtures?.find(item => item.t === 'storageWall')],
  ].filter(([,item]) => item).map(([label,item]) =>
    text(px(item.x), pz(item.z) + 4, label, 'class="plan-furniture-label" text-anchor="middle"')).join('');
  // Labels: dimensions 12, furniture 10, door and window 9, each at least the floor. The margins hold the dimension
  // lines (left and top) and the door's label (right, up to six characters).
  const dimSize = Math.max(12, labelFloor), pieceSize = Math.max(10, labelFloor), openingSize = Math.max(9, labelFloor);
  // A phone (a label floor) stands the door's label along its wall, so the right margin is one character wide, and
  // draws the depth's dimension just off the wall: the walls then span most of a phone's width.
  const upright = labelFloor > 0, side = upright ? 0.12 * S + 6 : 34;
  const left = upright ? side + 8 + dimSize : Math.max(51, 39 + dimSize), top = Math.max(49, 37 + dimSize);
  const right = upright ? 0.12 * S + 6 + openingSize : Math.max(107, 0.12 * S + 10 + 6 * openingSize);
  const viewBox = shape ? measuredBounds(shape, 24 + Math.max(0, labelFloor - 12)) : [OX - w / 2 - left, OZ - d / 2 - top, w + left + right, d + top + 20].join(' ');
  const photoWindow = size.photoReference
    ? (size.windowType ? size.windowType + '（位置示意）' : '窗型待確認')
    : undefined;
  // #180 style B: light floor tint, white furniture and dark walls, so the plan reads on the paper stage.
  return `<svg class="room-reference-plan" xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" ${edit ? `data-scale="${S}"` : ''}>
    <style>
      .room-reference-plan text{fill:#29251f;font:${dimSize}px ${PLAN_FONT}}
      .room-reference-plan :is(path,rect,circle,ellipse,line):not(.measured-room-shell *){fill:none;stroke:#29251f;stroke-width:1.2}
      .room-reference-plan .wall{fill:#29251f;stroke:none}
      .room-reference-plan .thin :is(rect,ellipse){fill:#FFFFFF;stroke:rgba(31,29,26,.55)}
      .room-reference-plan rect.plan-floor{fill:#EFE8DD;stroke:none;pointer-events:none}
      .room-reference-plan :is(.dash,.dash rect){fill:none;stroke-dasharray:5 4}
      .room-reference-plan .move-piece rect{fill:#6f7f6833;stroke:#6f7f68}
      .room-reference-plan .move-piece.selected rect{stroke:#a04937;stroke-width:3}
      .room-reference-plan .move-piece text{fill:#33433a;paint-order:stroke;stroke:#f2e8d9;stroke-width:3;pointer-events:none}
      .room-reference-plan .move-piece:focus rect{stroke:#a04937;stroke-width:3}
      .room-reference-plan .plan-furniture-label{font-size:${pieceSize}px;font-weight:600;paint-order:stroke;stroke:#FFFFFF;stroke-width:${Math.min(pieceSize * 0.8, 6).toFixed(1)}px;stroke-linejoin:round}${openingSize > 9 ? `
      .room-reference-plan .plan-opening-label{font-size:${openingSize}px !important}` : ''}
    </style>
    ${shape || SHELL ? '' : `<rect class="plan-floor" x="${OX - w / 2}" y="${OZ - d / 2}" width="${w}" height="${d}"/>`}${shape ? measuredRoomShell(shape) : shell(OPEN_KITCHEN, photoWindow, upright && openingSize)}${furniture()}${shape ? '' : roomDimsSVG(labelFurniture ? {w:size.w + ' 公尺',d:size.d + ' 公尺'} : roomDims(size), side)}${labels}${markers}${reviewNotes(notes, labelFloor)}
  </svg>`;
}

/** Compact ceiling view with the viewer's position projected onto the same room geometry. */
export function roomNavigationPlan(size, look) {
  useRoom(size);
  RUG = Boolean(look.rug);
  const project = [OX, OZ, S];
  const shape = size.shape && !size.shape.legacy ? size.shape : null;
  const marker = `<g data-viewpoint><path d="M0 0L-46 -99H46Z" fill="#1f1d1a" opacity=".18"/><circle r="16" fill="#1f1d1a" stroke="#fff" stroke-width="6"/></g>`;
  const bounds = shape ? measuredBounds(shape, 12) : [px(-ROOM.w / 2) - 12, pz(-ROOM.d / 2) - 12, ROOM.w * S + 24, ROOM.d * S + 24].join(' ');
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds}" role="img" aria-label="第一人稱位置平面圖">
    <style>.wall{fill:#48443f}.thin>*{fill:#ded7cb;stroke:#9a9187;stroke-width:2}.thin path,.thin .dash{fill:none}text{display:none}</style>
    ${shape ? measuredRoomShell(shape) : shell()}${furniture()}${marker}
  </svg>`;
  return {markup, project};
}

/** Section through the window wall, using the same opening and heights as the 3D model. */
export function roomReferenceSection(size) {
  useRoom(size);
  const left = 54, top = 38, width = ROOM.w * S, height = ROOM.h * S;
  const floor = top + height;
  const x0 = left + (WINDOW.x0 + ROOM.w / 2) * S;
  const x1 = left + (WINDOW.x1 + ROOM.w / 2) * S;
  const head = floor - WINDOW.y1 * S;
  const sill = floor - WINDOW.y0 * S;
  const dims = roomDims(size);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width + 90} ${height + 86}">
    <style>
      text{font:12px ${PLAN_FONT};fill:#29251f}
      path,rect{fill:none;stroke:#29251f;stroke-width:1.2}
      .section-cut{fill:#29251f;stroke:none}
      .section-opening{fill:${WINDOW.passage ? '#fdfcf9' : '#eaf1f2'}}
    </style>
    <rect x="${left}" y="${top}" width="${width}" height="${height}" style="fill:#f2e8d9"/>
    ${WINDOW.none ? '' : `<rect class="section-opening" x="${x0}" y="${head}" width="${x1 - x0}" height="${sill - head}"/>
    ${WINDOW.passage ? '' : `<path d="M${(x0 + x1) / 2} ${head}V${sill}"/>`}
    ${text((x0 + x1) / 2, (head + sill) / 2 + 4, WINDOW.passage ? '通道' : '窗', 'text-anchor="middle"')}`}
    <rect class="section-cut" x="${left - 5}" y="${top - 5}" width="${width + 10}" height="5"/>
    <rect class="section-cut" x="${left - 5}" y="${floor}" width="${width + 10}" height="8"/>
    ${dimH(left, left + width, floor + 29, String(dims.w))}
    ${dimV(top, floor, left - 24, String(dims.h))}
  </svg>`;
}

/* ---------- sheets ---------- */
const SYM = {
  down: '<circle r="6"/><path d="M-6 0h12M0 -6v12"/>',
  pendant: '<circle r="9"/><circle r="4" class="fill"/>',
  strip: '<path class="dash" d="M-10 0h20" style="stroke-width:2"/>',
  floor: '<circle r="7"/><path d="M-5 -5l10 10M-5 5l10 -10"/>',
  sw: '<circle r="3.5" class="fill"/><path d="M0 0l9 -9M9 -9h5"/>',
  socket: '<circle r="6.5"/><path d="M-2.5 -3v6M2.5 -3v6"/>',
  socketD: '<circle r="6.5"/><path d="M-2.5 -3v6M2.5 -3v6M-9 9h18"/>',
  net: '<rect x="-6" y="-6" width="12" height="12"/><path d="M-6 6l12 -12"/>',
  tv: '<rect x="-6" y="-6" width="12" height="12"/><path d="M-3 -2h6M0 -2v5"/>',
};
const at = (x, z, sym, cls = '') => `<g class="${cls}" transform="translate(${px(x)} ${pz(z)})">${sym}</g>`;

const tagSym = (n) => `<circle r="7.5" style="fill:#fdfdfb"/><text text-anchor="middle" y="3.4" style="font-size:9.5px;font-weight:700">${n}</text>`;
const tag = (n, x, z) => `<g transform="translate(${px(x)} ${pz(z)})">${tagSym(n)}</g>`;
function planSheet(meta, dm, openKitchen = OPEN_KITCHEN) {
  const { sofa, table, chair, sideboard, bed, anchor } = LAYOUT, back = pz(-ROOM.d / 2), fx = LAYOUT.fixtures ?? [], k = meta.kind;
  const TALL = { 臥室: '衣櫃（高櫃）', 餐廳: '餐櫃（高櫃）', 書房: '書櫃（高櫃）' }, LOW = { 臥室: '窗下斗櫃', 餐廳: '窗下備餐櫃' };
  const MAIN = { dtable: '餐桌', desk: '書桌', counter: '流理台（水槽、爐具）', vanity: '洗手台浴櫃' }, OTHER = { fridge: '冰箱', toilet: '馬桶', shower: '淋浴間', upper: '吊櫃（虛線）', island: '中島（示意）', petPerch:'寵物跳台', storageWall:'高身收納櫃' };
  const seats = fx.filter(f => k === '餐廳' ? f.t === 'dchair' : f.diningSeat);
  const deskChair = fx.find(f => f.t === 'dchair' && !f.diningSeat);
  // 編號標在家具裡面，名稱放圖例：不會壓到旁邊的家具或尺寸線
  const named = [...(LAYOUT.noCabinet ? [] : [[TALL[k] ?? '收納高櫃', (CABINET.x0 + CABINET.x1) / 2, -ROOM.d / 2 + CABINET.depth / 2]]),
    ...(sideboard ? [[LOW[k] ?? '窗下低櫃', sideboard.x, sideboard.z]] : []),
    ...(bed ? [[bed.bunk ? '上下舖' : bed.sz >= 1.3 ? '雙人床 150×200' : '單人床 105×200', bed.x + 0.35, bed.z]] : sofa ? [[sofa.sz < 1.9 ? '雙人沙發' : '三人沙發', sofa.x + 0.12, sofa.z - sofa.sz / 2 + 0.3]] : anchor ? [[MAIN[anchor.t], anchor.x, anchor.z]] : []),
    ...(sofa && anchor?.t === 'dtable' ? [[MAIN.dtable, anchor.x, anchor.z]] : []),
    ...Object.keys(OTHER).filter((t) => fx.some((f) => f.t === t)).map((t) => { const f = fx.find((x) => x.t === t); return [OTHER[t], f.x, f.t === 'upper' ? f.z + f.sz / 2 - 0.2 : f.z]; }),
    ...(seats.length ? [[`餐椅 ×${seats.length}`, seats[0].x, seats[0].z]] : []),
    ...(deskChair && k !== '餐廳' ? [['工作椅', deskChair.x, deskChair.z]] : []),
    ...(table?.curated ? [['茶几', table.x, table.z]] : []),
    ...(chair ? [[k === '書房' ? '閱讀椅' : '單椅', chair.x, chair.z]] : []),
    ...(LAYOUT.own ?? []).map(p => [`屋主自備 ${Math.round(p.sx * 100)}×${Math.round(p.sz * 100)}（不計入報價）`, p.x, p.z]),
    ...(LAYOUT.added ?? []).map(p => [`${p.label ?? p.t}（加的・示意）`, p.x, p.z])];
  const tags = named.map(([label, x, z], i) => [String(i + 1), label, x, z]);
  const main = sofa ?? bed ?? anchor;
  // Dimension lines measure the sofa and the coffee table as they stand (a product may be at a free angle).
  const seat = sofa && standing(sofa), seatT = table && standing(table);
  return sheet({ ...meta, no: 'A-01', title: '平面配置圖' }, shell(openKitchen) + furniture() + roomDimsSVG(dm)
    + (meta.demo ? text(24, H - 42, '空間尺寸 ' + dm.w + ' × ' + dm.d + ' mm') : '')
    + (LAYOUT.noCabinet ? '' : dimH(px(CABINET.x0), px(CABINET.x1), back - 14, String(dm.mm(CABINET.x1 - CABINET.x0))))
    + (WINDOW.none ? '' : dimH(px(WINDOW.x0), px(WINDOW.x1), back - 14, String(dm.mm(WINDOW.x1 - WINDOW.x0))))
    + (seatT && seat && (!(seatT.curated || freeTurn(seat)) || seatT.x - seatT.sx / 2 >= seat.x + seat.sx / 2) ? dimH(px(seat.x + seat.sx / 2), px(seatT.x - seatT.sx / 2), pz(seat.z + seatT.sz / 2) + 14, String(dm.mm(seatT.x - seatT.sx / 2 - (seat.x + seat.sx / 2)))) : '')
    + (seat ? dimV(pz(seat.z - seat.sz / 2), pz(seat.z + seat.sz / 2), px(seat.x - seat.sx / 2) + 16, String(dm.mm(seat.sz)))
      : main ? dimV(pz(main.z - main.sz / 2), pz(main.z + main.sz / 2), px(main.x + main.sx / 2) + (bed ? -14 : 16), String(dm.mm(main.sz))) + (bed || main.sx >= 0.9 ? dimH(px(main.x - main.sx / 2), px(main.x + main.sx / 2), pz(main.z + main.sz / 2) + 16, String(dm.mm(main.sx))) : '') : '')
    + tags.map(([n, , x, z]) => tag(n, x, z)).join('')
    + legend([...(RUG ? [['<path class="dash" d="M-10 0h20"/>', '地毯範圍']] : []), ['<rect x="-8" y="-4" width="16" height="8"/>', '固定櫃體（木作／系統）'], ['<circle r="6"/>', '活動家具'],
      ...tags.map(([n, label]) => [tagSym(n), label]), ['<path d="M-10 0h20"/>',
        (openKitchen ? '開口' : '門') + (WINDOW.none ? '（無窗）' : WINDOW.passage ? '、通道' : '、窗') + '位置為示意，以現場為準']]));
}
/** 嵌燈依房間大小排成格點：約每 2.2 m 一盞，離牆半個間距。 */
export function downlights(room) {
  const cols = Math.max(2, Math.min(8, Math.round(room.w / 2.2))), rows = Math.max(1, Math.min(8, Math.round(room.d / 2.2)));
  const out = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) out.push([-room.w / 2 + (room.w * (i + 0.5)) / cols, -room.d / 2 + (room.d * (j + 0.5)) / rows]);
  return out;
}
function lightingSheet(meta, dm) {
  const downs = downlights(ROOM), R = ROOM.w / 2, F = ROOM.d / 2, swz = F - Math.min(1.2, ROOM.d * 0.3), bay = (CABINET.x1 - CABINET.x0) / 3;
  const rows = [...new Set(downs.map(([, z]) => z))];
  const circuits = rows.map((z) => `M${downs.filter((p) => p[1] === z).map(([x]) => `${px(x)} ${pz(z)}`).join('L')}L${px(R) - 8} ${pz(swz)}`).join('');
  return sheet({ ...meta, no: 'E-01', title: '天花板燈具配置圖' }, shell() + `<g style="opacity:.28">${furniture()}</g>` + roomDimsSVG(dm)
    + `<g class="red">${downs.map(([x, z]) => at(x, z, SYM.down)).join('')}${at(LAYOUT.pendant.x, LAYOUT.pendant.z, SYM.pendant)}${LAYOUT.lamp ? at(LAYOUT.lamp.x, LAYOUT.lamp.z, SYM.floor) : ''}
<path class="dash" style="stroke-width:2" d="M${px(CABINET.x0 + bay)} ${pz(-F + CABINET.depth - 0.04)}h${bay * S}"/>
<g class="thin"><path class="dash" d="${circuits}"/><path class="dash" d="M${px(LAYOUT.pendant.x)} ${pz(LAYOUT.pendant.z)}L${px(R) - 8} ${pz(swz - 0.15)}"/></g>
${at(R - 0.08, swz, SYM.sw)}${at(R - 0.08, swz - 0.15, SYM.sw)}
${text(px(R) - 44, pz(swz) + 16, 'S1 S2')}${downs.length <= 16 ? downs.map(([x, z], i) => text(px(x) + 9, pz(z) - 8, `L${i + 1}`)).join('') : ''}${text(px(LAYOUT.pendant.x) + 12, pz(LAYOUT.pendant.z) - 10, 'P1')}</g>`
    + `<g class="red">${text(px(-ROOM.w / 2) + 6, pz(F) - 22, `天花板重做：火警偵測器／住宅用火災警報器${meta.sprinkler === 'no' ? '' : '、撒水頭'}位置待現場標註，嵌燈與造型需避開`, 'style="font-size:9px"')}</g>`
    + text(px(-ROOM.w / 2) + 6, pz(F) - 8, `現況淨高 ${dm.h}；完成天花板 CH=${dm.h - 200}（預留 200 走燈具與管線）${WINDOW.none || WINDOW.passage ? '' : '，窗簾盒深 180'}`)
    + legend([[SYM.down, `嵌燈 Ø95　9W 3000K ×${downs.length}`], [SYM.pendant, '吊燈　E27 ×1'], [SYM.strip, '層板 LED 燈條 2700K'], ...(LAYOUT.lamp ? [[SYM.floor, '立燈（插座迴路）']] : []), [SYM.sw, '單切開關 H=1200']].map(([sym, l]) => [`<g class="red">${sym}</g>`, l])));
}
function powerSheet(meta, dm) {
  const b = -ROOM.d / 2 + 0.06, l = -ROOM.w / 2 + 0.08, r = ROOM.w / 2 - 0.08, bed = LAYOUT.bed, tv = Boolean(LAYOUT.sofa), sofa = LAYOUT.sofa ?? bed ?? LAYOUT.anchor ?? {z:0, sz:1}, wc = (WINDOW.x0 + WINDOW.x1) / 2, k = meta.kind;
  const sz0 = sofa.z - sofa.sz / 2 - 0.15, sz1 = sofa.z + sofa.sz / 2 + 0.15;       // 主要家具（沙發、床頭、書桌、流理台…）兩端各一組
  const H = { 臥室: 'H600 床頭', 書房: 'H900 桌面上', 廚房: 'H1100 檯面上', 衛浴: 'H1200 防水蓋板', 餐廳: 'H300' }[k] ?? 'H300';
  const NOTE = { 臥室: '床頭兩側：插座＋雙切開關（進門與床頭都能關燈）', 書房: '書桌：插座 ×2＋網路', 廚房: '檯面：家電插座 ×2；冰箱、爐具、抽油煙機各一專用迴路', 衛浴: '洗手台：防水插座＋漏電斷路器；暖風機專用迴路', 餐廳: '餐桌旁：地插或牆插（火鍋、電器）' }[k];
  const pts = [[l, sz0, SYM.socketD, H], [l, sz1, SYM.socketD, H],
    ...(LAYOUT.noCabinet ? [] : [[(CABINET.x0 + CABINET.x1) / 2, b + CABINET.depth, SYM.socket, 'H1000 櫃內']]), ...(k === '衛浴' ? [] : [[wc - 0.3, b + 0.42, SYM.socketD, 'H450'], [wc + 0.3, b + 0.42, SYM.net, 'H450']]),
    ...(tv ? [[r, sofa.z - 0.45, SYM.socketD, 'H300'], [r, sofa.z - 0.15, SYM.tv, 'H1100'], [r, sofa.z + 0.15, SYM.net, 'H1100'], [r, sofa.z + 0.45, SYM.socketD, 'H1100']]
      : k === '衛浴' ? [] : [[r, sofa.z - 0.15, SYM.socketD, 'H300'], [r, sofa.z + 0.15, SYM.net, 'H300']])];
  return sheet({ ...meta, no: 'E-02', title: '插座與弱電配置圖' }, shell() + `<g style="opacity:.28">${furniture()}</g>` + roomDimsSVG(dm)
    + `<g class="blue">${pts.map(([x, z, sym, t]) => at(x, z, sym) + text(px(x) + (x > r - 0.5 ? -46 : 10), pz(z) + 4, t, 'style="font-size:8px"')).join('')}
<path class="dash thin" style="stroke-width:.6" d="M${px(l)} ${pz(sz0)}V${pz(sz1)}${tv ? `M${px(r)} ${pz(sofa.z - 0.45)}V${pz(sofa.z + 0.45)}` : ''}"/></g>`
    + (tv ? text(px(r) - 96, pz(sofa.z - 0.45) - 12, '電視牆（預留管 2 吋）')
      : NOTE ? text(px(l) + 12, pz(sz0) - 10, NOTE, 'style="font-size:9px"') : '')
    + text(px(-ROOM.w / 2) + 6, pz(ROOM.d / 2) - 8, k === '衛浴' ? '專用迴路：暖風機 1、插座 1（漏電斷路器）' : k === '廚房' ? '專用迴路：冰箱、爐具、抽油煙機、檯面插座' : '專用迴路：冷氣 1、插座 2（2.0mm² ／ 20A）')
    + legend([[SYM.socket, '單聯插座 110V'], [SYM.socketD, '雙聯插座 110V（接地）'], [SYM.net, '網路出線口 CAT6'], ...(tv ? [[SYM.tv, '電視出線口']] : [])].map(([sym, lbl]) => [`<g class="blue">${sym}</g>`, lbl])));
}
function elevationSheet(meta, dm) {
  const EN = SCALES.find((n) => (ROOM.w * 2000) / n <= 640 && (ROOM.h * 2000) / n <= 300) ?? SCALES.at(-1), E = 2000 / EN;
  const ex = (x) => +(100 + (640 - ROOM.w * E) / 2 + (x + ROOM.w / 2) * E).toFixed(1), ey = (y) => +(110 + (ROOM.h - y) * E).toFixed(1);
  const cw = CABINET.x1 - CABINET.x0, bay = cw / 3, c0 = CABINET.x0, sb = LAYOUT.sideboard;
  const rect = (x0, y0, x1, y1, o = '') => `<rect x="${ex(x0)}" y="${ey(y1)}" width="${((x1 - x0) * E).toFixed(1)}" height="${((y1 - y0) * E).toFixed(1)}" ${o}/>`;
  const opening = WINDOW.none ? '' : rect(WINDOW.x0, WINDOW.y0, WINDOW.x1, WINDOW.y1)
    + (WINDOW.passage ? '' : `<path d="M${ex((WINDOW.x0 + WINDOW.x1) / 2)} ${ey(WINDOW.y0)}V${ey(WINDOW.y1)}"/>`);
  const openingDim = WINDOW.none ? '' : dimH(ex(WINDOW.x0), ex(WINDOW.x1), ey(ROOM.h) - 16, String(dm.mm(WINDOW.x1 - WINDOW.x0)));
  const openingNote = text(ex(WINDOW.x0) + 8, ey(WINDOW.y1) + 16,
    WINDOW.none ? '無窗' : WINDOW.passage ? '開放通道（示意）' : '既有鋁窗（不更動）');
  const ELEV = { 臥室: '衣櫃', 餐廳: '餐櫃', 書房: '書櫃', 廚房: '廚房', 衛浴: '衛浴' }[meta.kind] ?? '收納櫃';
  const frame = `<path style="stroke-width:1.8" d="M${ex(-ROOM.w / 2)} ${ey(0)}H${ex(ROOM.w / 2)}M${ex(-ROOM.w / 2)} ${ey(ROOM.h)}H${ex(ROOM.w / 2)}M${ex(-ROOM.w / 2)} ${ey(0)}V${ey(ROOM.h)}M${ex(ROOM.w / 2)} ${ey(0)}V${ey(ROOM.h)}"/>`;
  const fire = meta.sprinkler === 'no' ? '' : `<g class="red"><path class="dash" d="M${ex(-ROOM.w / 2)} ${ey(ROOM.h - 0.45)}H${ex(ROOM.w / 2)}"/>${text(ex(-ROOM.w / 2) + 8, ey(ROOM.h - 0.45) + 11, `撒水頭淨空：迴水板下方 450、水平 300 內不得有櫃體或天花造型（${meta.sprinkler === 'yes' ? '屋主回報有撒水頭，位置待現場標註' : '有無撒水頭待現場確認'}）`, 'style="font-size:8px"')}</g>`;
  if (LAYOUT.noCabinet) {
    const markers = {
      廚房: [['流理台檯面 H900（沿左牆，見平面圖）', 0.9], ['吊櫃底 H1500、頂 H2200', 1.5]],
      衛浴: [['洗手台檯面 H830（沿左牆，見平面圖）', 0.83], ['壁磚到頂；淋浴間拉門 H1950', 1.95]],
    }[meta.kind] ?? [];
    const side = markers.map(([label, height]) =>
      `<path class="dash" d="M${ex(-ROOM.w / 2)} ${ey(height)}h${0.7 * E}"/>`
      + text(ex(-ROOM.w / 2) + 8, ey(height) - 5, label, 'style="font-size:9px"')).join('');
    return sheet({ ...meta, no: 'A-02', title: markers.length ? `${ELEV}窗牆立面圖` : `${meta.kind}牆面立面圖`, scale: `1 : ${EN}` }, frame
      + `<g class="thin">${opening}${side}</g>`
      + openingDim + dimH(ex(-ROOM.w / 2), ex(ROOM.w / 2), ey(ROOM.h) - 40, String(dm.w)) + dimV(ey(ROOM.h), ey(0), ex(-ROOM.w / 2) - 30, String(dm.h))
      + fire + openingNote);
  }
  const hatch = []; for (let i = 0; i < Math.max(0, Math.floor((bay * E - 8) / 6)); i++) hatch.push(`M${ex(c0 + bay) + 4 + i * 6} ${ey(1.8) + 3}v${0.92 * E - 6}`);
  return sheet({ ...meta, no: 'A-02', title: `${ELEV}與窗牆立面圖`, scale: `1 : ${EN}` },
    `<path style="stroke-width:1.8" d="M${ex(-ROOM.w / 2)} ${ey(0)}H${ex(ROOM.w / 2)}M${ex(-ROOM.w / 2)} ${ey(ROOM.h)}H${ex(ROOM.w / 2)}M${ex(-ROOM.w / 2)} ${ey(0)}V${ey(ROOM.h)}M${ex(ROOM.w / 2)} ${ey(0)}V${ey(ROOM.h)}"/>
<g class="thin">${rect(c0, 0.08, c0 + bay, ROOM.h)}${rect(c0 + bay * 2, 0.08, CABINET.x1, ROOM.h)}${rect(c0 + bay, 0.08, c0 + bay * 2, 0.88)}${rect(c0 + bay, 1.8, c0 + bay * 2, ROOM.h)}${rect(c0, 0, CABINET.x1, 0.08)}
<path d="M${ex(c0 + bay)} ${ey(1.33)}h${bay * E}"/><g class="hatch"><path d="${hatch.join('')}"/></g>
<path class="dash" d="M${ex(c0)} ${ey(ROOM.h)}L${ex(c0 + bay)} ${ey(1.4)}L${ex(c0)} ${ey(0.08)}M${ex(CABINET.x1)} ${ey(ROOM.h)}L${ex(c0 + bay * 2)} ${ey(1.4)}L${ex(CABINET.x1)} ${ey(0.08)}"/>
${opening}${WINDOW.none || WINDOW.passage ? '' : `<path d="M${ex(WINDOW.x0)} ${ey(Math.min(2.05, WINDOW.y1 - 0.4))}H${ex(WINDOW.x1)}"/>`}
${sb ? `${rect(sb.x - sb.sx / 2, 0.11, sb.x + sb.sx / 2, 0.47)}<path d="M${ex(sb.x)} ${ey(0.11)}V${ey(0.47)}M${ex(sb.x - sb.sx / 4)} ${ey(0.11)}V${ey(0.47)}M${ex(sb.x + sb.sx / 4)} ${ey(0.11)}V${ey(0.47)}"/>` : ''}</g>`
    + dimH(ex(c0), ex(c0 + bay), ey(ROOM.h) - 16, String(dm.mm(bay))) + dimH(ex(c0 + bay), ex(c0 + bay * 2), ey(ROOM.h) - 16, String(dm.mm(bay))) + dimH(ex(c0 + bay * 2), ex(CABINET.x1), ey(ROOM.h) - 16, String(dm.mm(bay)))
    + openingDim + dimH(ex(-ROOM.w / 2), ex(ROOM.w / 2), ey(ROOM.h) - 40, String(dm.w))
    + dimV(ey(ROOM.h), ey(0), ex(-ROOM.w / 2) - 30, String(dm.h)) + dimV(ey(1.8), ey(0.88), ex(c0 + bay) - 8, '920') + dimV(ey(0.88), ey(0.08), ex(c0 + bay) - 8, '800')
    + text(ex(c0 + bay) + 6, ey(1.5), meta.bedroom ? '開放格（包包、摺衣）' : meta.kind === '書房' ? '開放書格' : '開放層格', 'style="font-size:9px"') + text(ex(c0 + bay) + 6, ey(1.86), 'LED 燈條', 'style="font-size:8px"')
    + text(ex(c0) + 6, ey(0.3), `門片：${meta.cabinet}`, 'style="font-size:9px"') + text(ex(c0) + 6, ey(0.02) + 12, '踢腳 H80 內縮 30')
    + (meta.sprinkler === 'no' ? '' : `<g class="red"><path class="dash" d="M${ex(-ROOM.w / 2)} ${ey(ROOM.h - 0.45)}H${ex(ROOM.w / 2)}"/>${text(ex(CABINET.x1) + 8, ey(ROOM.h - 0.45) + 11, `撒水頭淨空：迴水板下方 450、水平 300 內不得有櫃體或天花造型（${meta.sprinkler === 'yes' ? '屋主回報有撒水頭，位置待現場標註' : '有無撒水頭待現場確認'}）`, 'style="font-size:8px"')}${text(ex(c0) + 6, ey(ROOM.h - 0.45) + 11, '櫃頂進入淨空處需降低', 'style="font-size:8px"')}</g>`)
    + openingNote + (sb ? text(ex(sb.x - sb.sx / 2), ey(0.5) - 4, `${meta.bedroom ? '斗櫃' : '低櫃'} W${dm.mm(sb.sx)}×D400×H470`, 'style="font-size:9px"') : ''));
}
function floorSheet(meta, dm) {
  const x0 = px(-ROOM.w / 2), x1 = px(ROOM.w / 2), z0 = pz(-ROOM.d / 2), z1 = pz(ROOM.d / 2);
  const lines = [], pw = Math.max(0.2 * S, 4), pl = pw * 6;   // plank hatch, never finer than 4 px
  const existing = meta.existingFloor;
  if (meta.floorType === 'concrete' || meta.floorType === 'tile') {
    const seam = (meta.floorType === 'tile' ? .6 : 1.2) * S;
    for (let x = x0 + seam; x < x1; x += seam) lines.push(`M${x.toFixed(1)} ${z0}V${z1}`);
    for (let z = z0 + seam; z < z1; z += seam) lines.push(`M${x0} ${z.toFixed(1)}H${x1}`);
  } else if (meta.floorType !== 'carpet') {
    let row = 0;
    for (let z = z0 + pw; z < z1; z += pw, row++) { lines.push(`M${x0} ${z.toFixed(1)}H${x1}`); for (let x = x0 + ((row * 37) % 100) / 100 * pl; x < x1; x += pl) lines.push(`M${x.toFixed(1)} ${(z - pw).toFixed(1)}v${pw.toFixed(1)}`); }
  }
  const area = ((dm.w / 1000) * (dm.d / 1000)).toFixed(1);
  return sheet({ ...meta, no: 'A-03', title: '地坪材料計畫圖' }, `<g class="hatch"><path d="${lines.join('')}"/></g>` + shell() + roomDimsSVG(dm)
    + `<rect x="${px(0) - 95}" y="${pz(0) - 31}" width="190" height="62" style="fill:#fdfdfb"/>` + text(px(0) - 85, pz(0) - 11, `FL-01　${meta.floorName}`, 'style="font-weight:700"')
    + text(px(0) - 85, pz(0) + 5, `面積 ${area} m²（${meta.ping} 坪）` + (existing ? '' : '損耗 8%'))
    + text(px(0) - 85, pz(0) + 21, existing ? '既有地坪示意・實際規格待現場確認' : meta.floorType === 'concrete' ? '分割縫 1200×1200，收邊留 5mm' : '鋪設方向：平行長邊；起鋪點：' + (WINDOW.none || WINDOW.passage ? '待現場確認' : '窗側'))
    + (existing ? '' : `<path style="stroke-width:1.4" d="M${px(-ROOM.w / 4)} ${pz(ROOM.d / 2) - 22}h${Math.min(1.4, ROOM.w / 3) * S}m-9 -5l9 5l-9 5"/>`)
    + legend([['<path d="M-10 0h20M-10 5h20M-2 0v5"/>', meta.floorName], ['<path d="M-10 -4h20v8h-20z" class="fill"/>', '既有 RC 牆'], ['<path class="dash" d="M-10 0h20"/>', '門檻／收邊條']]));
}
function costSheet(meta, est) {
  const rows = est.items, x = 60, y = 96, cols = [0, 46, 170, 420, 520];
  const head = ['項次', '工項', '內容與規格', '複價（萬）', '備註'];
  return sheet({ ...meta, no: 'Q-01', title: '工程估價明細表', scale: '—' },
    text(x, 62, '工程估價明細表', 'class="big"') + text(x, 80, `${meta.project}・${est.ping} 坪・${meta.age}`)
    + `<g class="thin"><rect x="${x}" y="${y}" width="560" height="${(rows.length + 2) * 30}"/>${rows.map((_, i) => `<path d="M${x} ${y + (i + 1) * 30}h560"/>`).join('')}<path d="M${x} ${y + (rows.length + 1) * 30}h560" style="stroke-width:1.4"/>${cols.slice(1).map((c) => `<path d="M${x + c} ${y}v${(rows.length + 1) * 30}"/>`).join('')}</g>`
    + head.map((t, i) => text(x + cols[i] + 8, y + 19, t, 'style="font-weight:700"')).join('')
    + rows.map((r, i) => text(x + 8, y + 49 + i * 30, String(i + 1).padStart(2, '0')) + text(x + cols[1] + 8, y + 49 + i * 30, r.name) + text(x + cols[2] + 8, y + 49 + i * 30, r.basis, 'style="font-size:8.5px"') + text(x + cols[3] + 8, y + 49 + i * 30, `${r.low} – ${r.high}`) + text(x + cols[4] + 8, y + 49 + i * 30, i === 0 ? '含損耗' : '')).join('')
    + text(x + cols[2] + 8, y + 49 + rows.length * 30, '合計（未稅，不含設計監工費）', 'style="font-weight:700"') + text(x + cols[3] + 8, y + 49 + rows.length * 30, `${est.low} – ${est.high}`, 'style="font-weight:700"'));
}

// 下載檔名用英數，避免各系統對中文檔名的處理不一致
const FILE = { 'A-01': 'floor-plan', 'E-01': 'lighting', 'E-02': 'power', 'A-02': 'elevation', 'A-03': 'flooring', 'Q-01': 'estimate' };

/**
 * @param {{space:string, age:string}} cond
 * @param {object} look
 * @param {ReturnType<import('./estimate.js').designEstimate>} est
 * @param {string} date yyyy-mm-dd
 * @returns {{no:string, title:string, svg:string, file:string}[]} six sheets
 */
export function drawingSet(cond, look, est, date) {
  const size = roomSize(cond, est.ping);
  useRoom({ ...size, space: cond.space, curatedItems: cond.curatedItems, dragPositions: cond.dragPositions, roomRef: size.roomRef });
  RUG = Boolean(look.rug);
  const dm = roomDims(size);
  const meta = { kind: cond.space, bedroom: cond.space === '臥室', sprinkler: cond.sprinkler ?? '', project: `${cond.space}・${look.name}`, date, age: cond.age, ping: est.ping, floorType: look.floorType ?? 'wood',
    floorName: look.floorType === 'concrete' ? '礦物塗料地坪' : '超耐磨木地板', cabinet: look.cabinetWood ? '木皮板' : '烤漆板' };
  if (size.roomRef || SHELL) return [{ no: 'A-01', title: '格局配置圖', svg: planSheet(meta, dm), file: 'A-01-plan.svg' }];
  return [
    ['A-01', '平面配置圖', planSheet(meta, dm)],
    ['E-01', '天花板燈具配置圖', lightingSheet(meta, dm)],
    ['E-02', '插座與弱電配置圖', powerSheet(meta, dm)],
    ['A-02', `${{ 臥室: '衣櫃與', 餐廳: '餐櫃與', 書房: '書櫃與', 廚房: '廚房', 衛浴: '衛浴' }[cond.space] ?? '收納櫃與'}窗牆立面圖`, elevationSheet(meta, dm)],
    ['A-03', '地坪材料計畫圖', floorSheet(meta, dm)],
    ['Q-01', '工程估價明細表', costSheet(meta, est)],
  ].map(([no, title, svg]) => ({ no, title, svg, file: `${no}-${FILE[no]}.svg` }));
}

// Three additional orthographic views for a rectangular living room. The front
// wall spans x; the two side walls span z. The entrance and TV outlet use the
// same positions as the plan and power sheet.
function livingWallSheet(meta, wall) {
  const side = wall !== 'front';
  const span = side ? ROOM.d : ROOM.w;
  const scale = SCALES.find(n => span * 2000 / n <= 540 && ROOM.h * 2000 / n <= 290) ?? SCALES.at(-1);
  const unit = 2000 / scale;
  const x = offset => 365 + offset * unit;
  const dm = roomDims(ROOM);
  const floor = 410, top = floor - ROOM.h * unit;
  const left = x(-span / 2), right = x(span / 2);
  let body = `<rect x="${left}" y="${top}" width="${span * unit}" height="${ROOM.h * unit}"/>`
    + dimH(left, right, floor + 24, dm.mm(span))
    + dimV(top, floor, left - 20, dm.h);
  if (wall === 'right') {
    const door = roomEntry(ROOM.d, OPEN_KITCHEN);
    body += dimH(x(door.start), x(door.end), floor - 16, '入口寬 ' + dm.mm(door.end - door.start));
    if (LAYOUT.sofa) body += `<circle cx="${x(LAYOUT.sofa.z - 0.15)}" cy="${floor - 1.1 * unit}" r="4"/>`
      + text(x(LAYOUT.sofa.z - 0.15), floor - 1.1 * unit - 12, '電視出線口', 'text-anchor="middle"');
  }
  return sheet({...meta, scale:'1 : ' + scale}, body);
}

/** Numbered specimen sheets for the Wireframe project. The published fast route keeps its original series. */
export function wireframeDrawingSet(room, look, date) {
  useRoom(room);
  RUG = Boolean(look.rug);
  const dm = roomDims(room);
  const meta = { project: (room.name ?? room.space) + '・' + look.name, date, kind: room.space,
    bedroom: room.space === '臥室', ping: Math.round(room.w * room.d / 3.3058 * 10) / 10, floorType: look.floorType,
    existingFloor: look.existingFloor, floorName: look.existingFloor
      ? ({wood:'既有木地板', concrete:'既有水泥地坪', carpet:'既有地毯', tile:'既有磁磚'})[look.floorType] : '示意地板',
    cabinet: '示意櫃體', demo: true };
  if (room.shape && !room.shape.legacy) return shapedDrawingSet(room, meta);
  const outline = shell() + roomDimsSVG(dm);
  const elevation = (label, width, x) => {
    const floor = 425;
    return `<path d="M70 ${floor}H575"/><rect x="${x}" y="${floor - 190}" width="${width}" height="190"/>`
      + text(x + 12, floor - 164, label) + dimH(x, x + width, floor + 30, '示意尺寸');
  };
  const plumbing = outline + `<g class="blue"><path class="dash" d="M${px(-ROOM.w / 3)} ${pz(-ROOM.d / 4)}H${px(ROOM.w / 3)}V${pz(ROOM.d / 4)}"/>`
    + text(px(0), pz(0), '給排水路徑示意・待現場丈量') + '</g>';
  const elevationTitle = (WINDOW.none ? '牆面' : WINDOW.passage ? '通道' : '窗牆') + (LAYOUT.noCabinet ? '' : '與收納') + '立面圖';
  const living = room.name && room.space === '客廳' && !SHELL;
  const elevations = living ? [
    ['E-02', '左牆立面', 'left'],
    ['E-03', '前牆立面', 'front'],
    ['E-04', LAYOUT.sofa ? '客廳電視牆立面' : '入口牆立面', 'right'],
  ].map(([no, title, wall]) => ['立面', no, title, label => livingWallSheet(label, wall), '示意初稿・待覆核']) : [
    ['立面', 'E-02', '主臥衣櫃立面', label => sheet(label, elevation('衣櫃', 260, 120)), '示意初稿・待覆核'],
    ['立面', 'E-03', '玄關櫃立面', label => sheet(label, elevation('玄關收納', 180, 180)), '示意初稿・待覆核'],
    ['立面', 'E-04', '電視牆立面', label => sheet(label, elevation('電視牆', 330, 110)), '示意初稿・待覆核'],
  ];
  // A dry living room has no surveyed water points. Show the room without inventing a pipe route.
  const waterPlan = living ? outline + text(70, 495, '本案未提供給排水點位與管線，待現場丈量。') : plumbing;
  const specs = [
    ['平面', 'A-01', '平面配置圖', planSheet, '示意初稿・待覆核'],
    ['平面', 'A-02', '尺寸平面圖', label => sheet(label, outline), '示意初稿・待覆核'],
    ['平面', 'A-03', '地坪材料計畫圖', floorSheet, '示意初稿・待覆核'],
    ['立面', 'E-01', elevationTitle, elevationSheet, '示意初稿・待覆核'],
    ...elevations,
    ['水電', 'M-01', '插座與弱電配置圖', powerSheet, '待現場丈量'],
    ['水電', 'M-02', '給排水配置圖', label => sheet(label, waterPlan), '待現場丈量'],
    ['水電', 'M-03', '天花板燈具配置圖', lightingSheet, '待現場丈量'],
  ];
  const scoped = room.name && !living ? specs.filter(([, no]) =>
    no === 'E-02' ? room.space === '臥室' && !LAYOUT.noCabinet :
    no === 'E-03' || no === 'E-04' ? false :
    no === 'M-02' ? ['廚房','衛浴'].includes(room.space) : true) : specs;
  return scoped.map(([type, no, title, draw, status]) => ({
    type, no, title, status, svg: draw({ ...meta, no, title, label: {no, title} }, dm),
  }));
}

function shapedDrawingSet(room, meta) {
  const shape = room.shape;
  const [x,z,w,d] = planBounds(shape.polygon.map(point => toFrame(point, shape.frame)), 0);
  N = SCALES.find(n => (w * 2000) / n <= PLAN.w && (d * 2000) / n <= PLAN.h) ?? SCALES.at(-1);
  S = 2000 / N;
  OX = PLAN.x + PLAN.w / 2 - (x + w / 2) * S;
  OZ = PLAN.y + PLAN.h / 2 - (z + d / 2) * S;
  const outline = measuredRoomShell(shape);
  const mm = roomDims(room).mm;
  const dimensions = dimH(px(x),px(x + w),pz(z) - 18, '外框 ' + mm(w)) +
    dimV(pz(z),pz(z + d),px(x) - 18, '外框 ' + mm(d));
  const note = message => text(70, 485, message);
  const pending = '待現場丈量';
  const plans = [
    ['平面', 'A-01', '平面配置圖', outline + furniture(), '示意初稿・待覆核'],
    ['平面', 'A-02', '尺寸平面圖', outline + dimensions + note('牆厚、門窗高度以核對與現場丈量為準。'), '示意初稿・待覆核'],
    ['平面', 'A-03', '地坪材料計畫圖', outline + note(meta.floorName ?? '地坪材料待覆核'), '示意初稿・待覆核'],
    ['立面', 'E-01', '牆面立面待量位置', outline + note('以圖面牆段對照現場。補齊牆、門窗與窗台高度後可確認立面。'), pending],
    ['水電', 'M-01', '插座與弱電待量位置', outline + note('待現場標註插座、弱電及既有孔位。'), pending],
    ...(['廚房','衛浴'].includes(room.space) ? [
      ['水電', 'M-02', '給排水待量位置', outline + note('待現場標註給排水點及管線。'), pending],
    ] : []),
    ['水電', 'M-03', '天花板燈具待量位置', outline + note('待現場核對淨高、天花管線與燈具位置。'), pending],
  ];
  return plans.map(([type,no,title,body,status]) => ({
    type, no, title, status, svg:sheet({...meta,no,title}, body),
  }));
}
