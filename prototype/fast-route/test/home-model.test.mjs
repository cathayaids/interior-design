// AD-018 M0: HomeModel v1 (lib/home-model.js) — old projects unchanged, the three sample homes, the checks H1–H8,
// and agreement with the 3D view's stand-in (home-size.mjs) until 3D switches to roomGeometry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkHome, roomGeometry, homeFromLegacy, surfaceKeys, inscribedRect, pointInPolygon, signedArea, fitToShape, shapePieces, usableHomePlan, SCHEMA } from '../lib/home-model.js';
import { roomLayout, toFrame, fromFrame, ryToFrame, ryFromFrame } from '../lib/layout.js';
import { fixture } from './home-fixtures.mjs';
import { shapeSize } from './home-size.mjs';

const codes = (list) => list.map((x) => x.code).sort();

/* ---------- old rectangle projects (import-design.md §4): the golden test ---------- */

const LEGACY = [
  { id: 'a', space: '客廳', w: 4.2, d: 5.1, h: 2.8 },
  { id: 'b', space: '客廳', w: 3.6, d: 4.4, h: 2.7, windowType: '落地窗' },
  { id: 'c', space: '臥室', w: 3.2, d: 3.6, h: 2.8, windowType: '半窗' },
  { id: 'd', space: '書房', w: 2.6, d: 3.0, h: 2.6, windowType: '無窗' },
  { id: 'e', space: '餐廳', w: 3.4, d: 3.2, h: 2.8, windowType: '開放通道' },
  { id: 'f', space: '廚房', w: 2.4, d: 3.0, h: 2.8, openKitchen: true },
  { id: 'g', space: '衛浴', w: 1.8, d: 2.2, h: 2.4 },
];

test('舊專案：roomGeometry(homeFromLegacy) 原樣交回舊參數，roomLayout 結果逐項相同', () => {
  const home = homeFromLegacy(LEGACY);
  for (const s of LEGACY) {
    const g = roomGeometry(home, s.id);
    assert.deepEqual({ w: g.w, d: g.d, h: g.h, space: g.space, windowType: g.windowType, openKitchen: g.openKitchen },
      { w: s.w, d: s.d, h: s.h, space: s.space, windowType: s.windowType, openKitchen: Boolean(s.openKitchen) }, s.id);
    assert.equal(g.shape.legacy, true);
    assert.ok(pointInPolygon(g.shape.frame.origin, g.shape.polygon), s.id + ' frame lies inside its own room');
    const inputs = { w: s.w, d: s.d, h: s.h, space: s.space, windowType: s.windowType, openKitchen: Boolean(s.openKitchen) };
    assert.deepEqual(roomLayout({ ...inputs, ...g, shape: undefined }), roomLayout(inputs), `${s.id} layout`);
  }
});

test('舊專案：轉出的 HomeModel 通過 checkHome，只有大門以外的提示；一間時沒有 layout-unknown', () => {
  const home = homeFromLegacy(LEGACY);
  assert.equal(home.schema, SCHEMA);
  assert.equal(home.status, 'confirmed');
  const { errors, warnings } = checkHome(home);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.deepEqual(home.warnings.map((w) => w.code), ['layout-unknown']);
  assert.deepEqual(homeFromLegacy([LEGACY[0]]).warnings, []);
});

test('手填尺寸概覽分列顯示，尺寸與門窗仍和分房原圖相同', () => {
  const home = homeFromLegacy(LEGACY, { columns:3 });
  assert.deepEqual(home.rooms.map(room => room.polygon[0][1]), [0, 0, 0, 6.1, 6.1, 6.1, 10.3]);
  assert.deepEqual(checkHome(home).errors, []);
  for (const input of LEGACY) {
    const room = roomGeometry(home, input.id);
    assert.deepEqual([room.w,room.d,room.h], [input.w,input.d,input.h]);
    assert.equal(room.windowType, input.windowType);
  }
});

test('舊專案：窗開在後牆、門開在右牆，位置和 roomLayout 一樣', () => {
  const s = LEGACY[0], home = homeFromLegacy([s]), g = roomLayout(s);
  const win = home.openings.find((o) => o.kind === 'window'), door = home.openings.find((o) => o.kind === 'door');
  assert.ok(Math.abs(win.width - (g.window.x1 - g.window.x0)) < 1e-3);
  assert.ok(Math.abs(win.sill - g.window.y0) < 1e-3);
  assert.equal(home.walls.find((w) => w.id === win.wall).a[1] < 0, true, 'window wall is the back (north) wall');
  assert.equal(door.door.main, true);
  const noWindow = homeFromLegacy([LEGACY[3]]);
  assert.equal(noWindow.openings.filter((o) => o.kind === 'window').length, 0);
});

/* ---------- the sample homes ---------- */

test('三個樣本：checkHome 0 個錯誤，提示和已知一致', () => {
  const lShape = checkHome(fixture('l-shape'));
  assert.deepEqual(lShape.errors, []);
  assert.deepEqual(codes(lShape.warnings), []);
  const fzk = checkHome(fixture('fzk-haus'));
  assert.deepEqual(fzk.errors, []);
  assert.deepEqual(codes(fzk.warnings), ['H6', 'H6', 'H6', 'H7']);
  const rp = checkHome(fixture('roomplan-living'));
  assert.deepEqual(rp.errors, []);
  assert.deepEqual(codes(rp.warnings), ['H7']);
});

test('三個樣本：每個房間都有對位框；窗朝後牆，對位框在房間裡', () => {
  for (const name of ['l-shape', 'fzk-haus', 'roomplan-living']) {
    const home = fixture(name);
    for (const room of home.rooms) {
      const g = roomGeometry(home, room.id);
      assert.ok(g.w > 0.5 && g.d > 0.5, `${name} ${room.id} frame size`);
      assert.equal(g.shape.legacy, false);
      const rect = inscribedRect(room.polygon);
      assert.ok(Math.abs(g.w * g.d - (rect.x1 - rect.x0) * (rect.z1 - rect.z0)) < 0.05, `${name} ${room.id} area`);
      assert.ok(g.w * g.d <= Math.abs(signedArea(room.polygon)) + 0.05, `${name} ${room.id} frame fits (sizes are rounded to cm)`);
    }
  }
  const living = roomGeometry(fixture('l-shape'), 'living');
  assert.deepEqual([living.w, living.d], [4, 5.5]);
});

test('對位框：toFrame／fromFrame、ryToFrame／ryFromFrame 互為反函數（含鏡射）', () => {
  for (const frame of [{ origin: [1, 2], rotation: 0, mirror: false }, { origin: [-3, 0.5], rotation: Math.PI / 2, mirror: true }, { origin: [0, 0], rotation: 3 * Math.PI / 2, mirror: false }]) {
    for (const p of [[0, 0], [2.5, -1.2], [-4, 3]]) {
      const back = fromFrame(toFrame(p, frame), frame);
      assert.ok(Math.hypot(back[0] - p[0], back[1] - p[1]) < 1e-9);
    }
    for (const ry of [0, 0.7, -2]) assert.ok(Math.abs(ryFromFrame(ryToFrame(ry, frame), frame) - ry) < 1e-9);
  }
});

test('對位框：帶小數的直角圖面保留原始長寬和對位中心', () => {
  const polygon = [[5.9571,2.5571],[8.5571,2.5571],[8.5571,4.5571],[5.9571,4.5571]];
  const {x0,x1,z0,z1} = inscribedRect(polygon);
  assert.deepEqual([x0,z0,x1,z1], [...polygon[0], ...polygon[2]]);
  const home = {rooms:[{id:'bath', name:'衛浴', type:'衛浴', polygon}], walls:[], openings:[]};
  const geometry = roomGeometry(home, 'bath');
  assert.deepEqual([geometry.w, geometry.d], [2.6, 2]);
  assert.ok(Math.hypot(geometry.shape.frame.origin[0] - 7.2571, geometry.shape.frame.origin[1] - 3.5571) < 1e-9);
});

test('和 3D 暫代版 home-size.mjs 一致：直角房間同一個方向時尺寸、牆段、開口都一樣', () => {
  const strip = (s) => ({ ...s, shape: { ...s.shape, columns: undefined } });
  for (const [name, id] of [['l-shape', 'living'], ['l-shape', 'bed']]) {
    const home = fixture(name);
    for (const frame of [{ rotation: 0, mirror: false }, { rotation: Math.PI / 2, mirror: true }]) {
      const mine = roomGeometry(home, id, { frame }), theirs = shapeSize(home, id, frame);
      assert.deepEqual([mine.w, mine.d, mine.h, mine.space], [theirs.w, theirs.d, theirs.h, theirs.space], `${name} ${id}`);
      const { windowType, openKitchen, ...rest } = strip(mine);
      assert.deepEqual(rest, strip(theirs), `${name} ${id} shape`);
    }
  }
});

test('斜牆房間（RoomPlan）：對位框用格點備案，比只看角點的暫代版大，而且仍在房間裡', () => {
  const home = fixture('roomplan-living'), id = home.rooms[0].id;
  const mine = roomGeometry(home, id, { frame: { rotation: 0, mirror: false } }), theirs = shapeSize(home, id);
  assert.ok(mine.w * mine.d >= theirs.w * theirs.d);
  assert.ok(mine.w * mine.d <= Math.abs(signedArea(home.rooms[0].polygon)));
  assert.deepEqual(mine.shape.walls.map((w) => w.id), theirs.shape.walls.map((w) => w.id));
  assert.deepEqual(mine.shape.openings.map((o) => o.id), theirs.shape.openings.map((o) => o.id));
});

test('surfaceKeys：保留四個方向群組，另外列出每段牆和房間那一側', () => {
  const g = roomGeometry(fixture('l-shape'), 'living');
  const keys = surfaceKeys(g.shape);
  for (const k of ['wall:north', 'wall:west', 'wall:east', 'wall:south', 'floor', 'ceiling', 'floor:living', 'ceiling:living']) assert.ok(keys.includes(k), k);
  assert.equal(new Set(keys).size, keys.length);
  for (const w of g.shape.walls) {
    assert.ok(keys.includes(`wall:${w.id}`));
    assert.ok(keys.includes(`wall:${w.id}:left`) || keys.includes(`wall:${w.id}:right`), w.id);
  }
});

/* ---------- H1–H8: one counter-example each ---------- */

/** A valid 4 × 3 m room with a main door and a window; tests break one thing at a time. */
function base() {
  return {
    schema: SCHEMA, units: 'm', north: null, storeys: [{ id: 's1', elevation: 0, height: 2.8 }],
    rooms: [{ id: 'r1', name: '客廳', type: '客廳', storey: 's1', polygon: [[0, 0], [4, 0], [4, 3], [0, 3]] }],
    walls: [
      { id: 'n', a: [0, -0.06], b: [4, -0.06], thickness: 0.12, height: 2.8, left: null, right: 'r1' },
      { id: 'e', a: [4.06, 0], b: [4.06, 3], thickness: 0.12, height: 2.8, left: null, right: 'r1' },
      { id: 's', a: [4, 3.06], b: [0, 3.06], thickness: 0.12, height: 2.8, left: null, right: 'r1' },
      { id: 'w', a: [-0.06, 3], b: [-0.06, 0], thickness: 0.12, height: 2.8, left: null, right: 'r1' },
    ],
    openings: [
      { id: 'win', kind: 'window', wall: 'n', offset: 2, width: 1.6, height: 1.4, sill: 0.9 },
      { id: 'door', kind: 'door', wall: 'e', offset: 2, width: 0.9, height: 2.1, sill: 0, door: { main: true } },
    ],
    columns: [], beams: [],
  };
}
const only = (home, code) => { const { errors, warnings } = checkHome(home); return [...errors, ...warnings].filter((x) => x.code === code); };

test('基準房間沒有任何錯誤或提示', () => {
  assert.deepEqual(checkHome(base()), { errors: [], warnings: [] });
});

test('H1 多邊形：交叉、順序反、太小、邊太短都是錯誤', () => {
  const cases = {
    cross: [[0, 0], [4, 3], [4, 0], [0, 3]],
    reversed: [[0, 0], [0, 3], [4, 3], [4, 0]],
    tiny: [[0, 0], [0.9, 0], [0.9, 0.9], [0, 0.9]],
    shortEdge: [[0, 0], [4, 0], [4, 3], [0.1, 3], [0, 3]],
    twoCorners: [[0, 0], [4, 0]],
  };
  for (const [name, polygon] of Object.entries(cases)) {
    const h = base(); h.rooms[0].polygon = polygon;
    assert.ok(checkHome(h).errors.some((e) => e.code === 'H1'), name);
  }
});

test('H2 同一層的房間重疊是錯誤；不同樓層上下重疊可以', () => {
  const h = base();
  h.rooms.push({ id: 'r2', name: '書房', type: '書房', storey: 's1', polygon: [[2, 1], [6, 1], [6, 4], [2, 4]] });
  assert.equal(checkHome(h).errors.filter((e) => e.code === 'H2').length, 1);
  h.storeys.push({ id: 's2', elevation: 3, height: 2.8 }); h.rooms[1].storey = 's2';
  assert.equal(checkHome(h).errors.filter((e) => e.code === 'H2').length, 0);
});

test('H3 開口：牆不存在、超出牆、比牆高都是錯誤', () => {
  for (const change of [(o) => { o.wall = 'nope'; }, (o) => { o.offset = 3.5; }, (o) => { o.sill = 2; }]) {
    const h = base(); change(h.openings[0]);
    assert.equal(checkHome(h).errors.filter((e) => e.code === 'H3').length, 1);
  }
});

test('H4 同一面牆上的開口重疊是錯誤', () => {
  const h = base();
  h.openings.push({ id: 'win2', kind: 'window', wall: 'n', offset: 2.8, width: 1, height: 1.2, sill: 0.9 });
  assert.equal(checkHome(h).errors.filter((e) => e.code === 'H4').length, 1);
});

test('匯入圖面沿用 H4：不同牆同位置和同牆相接可用，門洞重疊不可用', () => {
  const home = {...base(), source:{kind:'plan'}, scale:{method:'dimension'}, warnings:[]};
  home.rooms.push({id:'r2', name:'書房', type:'書房', storey:'s1', polygon:[[5, 0], [8, 0], [8, 3], [5, 3]]});
  const door = home.openings.find(opening => opening.id === 'door');
  home.openings.unshift(
    {...door, id:'distinct-wall', wall:'s'},
    {id:'touching-window', kind:'window', wall:'n', offset:3.2, width:0.8, height:1.4, sill:0.9},
  );
  assert.equal(usableHomePlan(home), true);
  assert.deepEqual(only(home, 'H4'), []);

  home.openings.unshift({...door, id:'duplicate-door'});
  assert.equal(only(home, 'H4').length, 1);
  assert.equal(usableHomePlan(home), false);

  const window = home.openings.find(opening => opening.id === 'win');
  home.openings = [
    {...window, id:'late', offset:2.7, width:0.1},
    window,
    {...window, id:'early', offset:2.1, width:0.1},
  ];
  assert.deepEqual(only(home, 'H4').map(error => error.target), ['win,early', 'win,late']);
  assert.equal(usableHomePlan(home), false);
});

test('H5 尺寸不合理只是提示：房間太大、衛浴太大、天花太低、牆太厚、門太寬', () => {
  const big = base(); big.rooms[0].polygon = [[0, 0], [21, 0], [21, 3], [0, 3]];
  const bath = base(); bath.rooms[0].type = '衛浴'; bath.rooms[0].polygon = [[0, 0], [4.5, 0], [4.5, 3], [0, 3]];
  const low = base(); low.rooms[0].ceiling = 1.8;
  const thick = base(); thick.walls[0].thickness = 0.7;
  const wide = base(); wide.openings[1].width = 2.5; wide.openings[1].offset = 1.5;
  for (const [name, h] of Object.entries({ big, bath, low, thick, wide })) {
    assert.equal(only(h, 'H5').length, 1, name);
    assert.equal(checkHome(h).errors.length, 0, `${name} is not an error`);
  }
});

test('H6 沒有門或通道的房間要提示', () => {
  const h = base(); h.openings.pop();
  assert.deepEqual(only(h, 'H6').map((x) => x.target), ['r1']);
});

test('H7 沒標大門要提示', () => {
  const h = base(); h.openings[1].door = { main: false };
  assert.equal(only(h, 'H7').length, 1);
});

test('H8 不在任何房間裡的柱子要提示；在房間裡的不提示', () => {
  const h = base();
  h.columns.push({ id: 'c1', polygon: [[1, 1], [1.4, 1], [1.4, 1.4], [1, 1.4]] }, { id: 'c2', polygon: [[8, 8], [8.4, 8], [8.4, 8.4], [8, 8.4]] });
  assert.deepEqual(only(h, 'H8').map((x) => x.target), ['c2']);
});

test('不是 homemodel/1 格式是錯誤', () => {
  const h = base(); h.schema = 'homemodel/2';
  assert.ok(checkHome(h).errors.some((e) => e.code === 'schema'));
});

test('roomGeometry：不存在的房間丟出錯誤', () => {
  assert.throws(() => roomGeometry(base(), 'nope'), /no room nope/);
});

/* ---------- M1: fitToShape ---------- */

const SPACE_LIST = ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房'];
const fit = (g) => fitToShape(g, roomLayout(g));

test('fitToShape：舊專案一律不檢查（走舊路徑）', () => {
  const home = homeFromLegacy(LEGACY);
  for (const s of LEGACY) assert.deepEqual(fit(roomGeometry(home, s.id)), [], s.id);
});

test('fitToShape：門在右、窗在後的一般長方形房間走新路徑也沒有放不下', () => {
  for (const space of SPACE_LIST) for (const [w, d] of [[4, 5], [3.2, 3.6]]) {
    const home = homeFromLegacy([{ id: 'a', space, w, d, h: 2.8 }]);
    delete home.rooms[0].legacy;
    const g = roomGeometry(home, 'a');
    assert.deepEqual([g.w, g.d], [w, d]);
    assert.deepEqual(fit(g), [], `${space} ${w}×${d}`);
  }
});

test('fitToShape：FZK 客廳（左側、後牆左段沒有牆）用截圖時的方向，高櫃和掛畫列為放不下（no-wall）', () => {
  const g = roomGeometry(fixture('fzk-haus'), 'ifc:33774', { space: '客廳', frame: { rotation: 0, mirror: false } });
  const out = fit(g);
  assert.deepEqual(out.filter((x) => x.reason === 'no-wall').map((x) => x.key).sort(), ['art', 'cabinet']);
});

/** The back edges (on the frame boundary) of a frame piece, in global coordinates. */
function backEdges(g, result, p) {
  const { w, d } = result.room, odd = Math.abs(Math.round(p.turn / (Math.PI / 2))) % 2 === 1, bx = (odd ? p.sz : p.sx) / 2, bz = (odd ? p.sx : p.sz) / 2;
  const c = [[p.x - bx, p.z - bz], [p.x + bx, p.z - bz], [p.x + bx, p.z + bz], [p.x - bx, p.z + bz]];
  return c.map((a, i) => [a, c[(i + 1) % 4]])
    .filter(([a, b]) => [[0, -w / 2], [0, w / 2], [1, -d / 2], [1, d / 2]].some(([k, v]) => Math.abs(a[k] - v) < 0.08 && Math.abs(b[k] - v) < 0.08))
    .map(([a, b]) => [fromFrame(a, g.shape.frame), fromFrame(b, g.shape.frame)]);
}
/** Independent of fitToShape: is every point of a global segment within a wall of the home (raw walls, any storey)? */
function alongRawWall(home, [a, b]) {
  const pts = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  return pts.every((p) => home.walls.some((w) => {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uz = (w.b[1] - w.a[1]) / L;
    const t = (p[0] - w.a[0]) * ux + (p[1] - w.a[1]) * uz, n = Math.abs((p[0] - w.a[0]) * -uz + (p[1] - w.a[1]) * ux);
    return t >= -0.02 && t <= L + 0.02 && n <= w.thickness / 2 + 0.12;
  }));
}

test('fitToShape：三個樣本每間房、每種用途、8 種方向，沒被列為放不下的靠牆／掛牆家具，背面都在真牆上', () => {
  const WALL_BOUND = ['cabinet', 'art', 'upper', 'sideboard', 'counter', 'fridge', 'vanity', 'toilet', 'shower'];
  let checked = 0, flagged = 0;
  for (const name of ['l-shape', 'fzk-haus', 'roomplan-living']) {
    const home = fixture(name);
    for (const room of home.rooms) for (const space of SPACE_LIST) for (const mirror of [false, true]) for (const q of [0, 1, 2, 3]) {
      const g = roomGeometry(home, room.id, { space, frame: { rotation: q * Math.PI / 2, mirror } }), result = roomLayout(g);
      const unfit = new Map(fitToShape(g, result).map((x) => [x.key, x.reason]));
      for (const p of shapePieces(result).filter((x) => WALL_BOUND.includes(x.key.split(':')[0]))) {
        if (unfit.has(p.key)) { flagged++; continue; }
        checked++;
        assert.ok(backEdges(g, result, p).some((e) => alongRawWall(home, e)), `${name} ${room.id} ${space} q${q}${mirror ? 'm' : ''} ${p.key}`);
      }
    }
  }
  assert.ok(checked > 100 && flagged > 0, `checked ${checked}, flagged ${flagged}`);
});

test('fitToShape：柱子、門的開關範圍、窗前太高、房間外各有一例', () => {
  // a 2 × 2.4 m bedroom: the bed reaches into the door's swing
  const small = homeFromLegacy([{ id: 'a', space: '臥室', w: 2, d: 2.4, h: 2.8 }]); delete small.rooms[0].legacy;
  assert.ok(fit(roomGeometry(small, 'a')).some((x) => x.key === 'bed' && x.reason === 'door'));
  // a column where the plant stands
  const col = homeFromLegacy([{ id: 'a', space: '客廳', w: 4, d: 5, h: 2.8 }]); delete col.rooms[0].legacy;
  const gc = roomGeometry(col, 'a'), plant = roomLayout(gc).layout.plant, at = fromFrame([plant.x, plant.z], gc.shape.frame);
  col.columns.push({ id: 'c1', polygon: [[at[0] - 0.2, at[1] - 0.2], [at[0] + 0.2, at[1] - 0.2], [at[0] + 0.2, at[1] + 0.2], [at[0] - 0.2, at[1] + 0.2]] });
  assert.deepEqual(fit(roomGeometry(col, 'a')).filter((x) => x.reason === 'column').map((x) => x.key), ['plant']);
  // a low window behind the sofa (left wall)
  const win = homeFromLegacy([{ id: 'a', space: '客廳', w: 4, d: 5, h: 2.8 }]); delete win.rooms[0].legacy;
  const gw = roomGeometry(win, 'a'), sofa = roomLayout(gw).layout.sofa, west = win.walls[3];
  win.openings.push({ id: 'low', kind: 'window', wall: west.id, offset: 5 - (sofa.z + 2.5), width: 1.2, height: 1.2, sill: 0.3 });
  assert.ok(fit(roomGeometry(win, 'a')).some((x) => x.key === 'sofa' && x.reason === 'window'));
  // a piece outside the room
  const out = homeFromLegacy([{ id: 'a', space: '客廳', w: 4, d: 5, h: 2.8 }]); delete out.rooms[0].legacy;
  const go = roomGeometry(out, 'a'), result = roomLayout(go);
  result.layout.added = [{ key: 'added:x', x: 2.5, z: 0, sx: 0.5, sz: 0.5 }];
  assert.ok(fitToShape(go, result).some((x) => x.key === 'added:x' && x.reason === 'outside'));
});
