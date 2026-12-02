// AD-065: the system pieces' width, depth and height as the product draws them, and the catalogue tolerance check
// against the drawing (known differences are listed with their card; the tolerance is never widened).
import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { measurePieces, WALL, TURNED, KNOWN_EXCEPTIONS, NO_FRONT } = await import('../../../scripts/measure-pieces.mjs');
const { FRONT_PLUS_X } = await import('../lib/catalog-frame.js');
const { sceneSpec } = await import('../lib/scene.js');
const { ROOM, roomLayout } = await import('../lib/layout.js');
const { STYLES } = await import('../lib/taste.js');
const { toleranceProblems } = await import('../lib/asset-measure.js');

const data = measurePieces();
const PIECES = ['chair', 'table', 'sideboard', 'lamp', 'sidetable', 'plant', 'nightA', 'nightB', 'fridge', 'toilet', 'dchair', 'pendant', 'bed', 'vanity'];

test('14 項系統家具（床、洗手台每一款）都有整數毫米的寬、深、高，並標明來源', () => {
  assert.deepEqual(data.pieces.map((p) => p.key).sort(), [...PIECES].sort());
  for (const p of data.pieces) for (const v of p.variants) {
    for (const k of ['w_mm', 'd_mm', 'h_mm']) assert.ok(Number.isSafeInteger(v[k]) && v[k] > 0, `${p.id} ${v.name} ${k}`);
    assert.match(v.source, /^(program|model:)/, p.id);
  }
  // one height convention for every piece (AD-070): h is the piece itself, top = underside + h
  for (const p of data.pieces) for (const v of p.variants) if (v.source === 'program') assert.equal(v.top_mm, v.mountedAt_mm + v.h_mm, `${p.id} ${v.name}`);
  const bed = data.pieces.find((p) => p.key === 'bed').variants;
  assert.deepEqual(bed.map((v) => [v.w_mm, v.d_mm, v.h_mm]), [[1500, 2000, 1020], [1050, 2000, 1020], [1800, 2000, 1020], [1500, 2000, 1020], [1900, 2000, 1020]]);
  const vanity = data.pieces.find((p) => p.key === 'vanity').variants;
  assert.deepEqual(vanity.map((v) => [v.w_mm, v.d_mm, v.h_mm, v.mountedAt_mm]), [[800, 520, 530, 300], [600, 520, 530, 300], [1000, 520, 530, 300]]);
  assert.equal(data.schema, 'measured-pieces/2');
});

test('PO 決定的 5 件照決定存：吊燈 432×432×951、盆栽 500×500×1304、邊几 450×450×468、立燈 440×440×1710、床用標準床寬', () => {
  const one = (k) => { const v = data.pieces.find((p) => p.key === k).variants[0]; return [v.w_mm, v.d_mm, v.h_mm]; };
  assert.deepEqual(one('pendant'), [432, 432, 951]);
  assert.deepEqual(one('plant'), [500, 500, 1304]);
  assert.deepEqual(one('sidetable'), [450, 450, 468]);
  assert.deepEqual(one('lamp'), [440, 440, 1710]);
  assert.deepEqual(data.pieces.find((p) => p.key === 'pendant').variants[0].perLook, { indus: { model: 'hanging_industrial_lamp', w_mm: 550, d_mm: 550, h_mm: 1355 } });
});

/** Every side over the tolerance, for every variant and every look that draws it differently. */
function problems(pieces) {
  const out = [];
  for (const p of pieces) for (const v of p.variants) {
    const looks = [[null, v.drawn ?? v], ...Object.entries(v.perLook ?? {})];
    for (const [look, d] of looks) {
      const found = toleranceProblems({ w: v.w_mm, d: v.d_mm, h: v.h_mm }, { w: d.w_mm, d: d.d_mm, h: d.h_mm }, WALL[p.key]);
      for (const f of found) if (!(TURNED.has(p.key) && f.side !== 'h')) out.push({ piece: p.key, idx: v.idx, look, side: f.side, diff: f.diff });
    }
  }
  return out;
}
const matches = (e, f) => e.piece === f.piece && e.side === f.side && e.diff === f.diff && (e.idx ?? f.idx) === f.idx && (e.look ?? null) === f.look;

test('CI 公差檢查：型錄尺寸和畫出來的差，超過公差的只能是已知例外（每項註明差多少和卡號）', () => {
  const found = problems(data.pieces);
  const unexpected = found.filter((f) => !KNOWN_EXCEPTIONS.some((e) => matches(e, f)));
  assert.deepEqual(unexpected, []);
  for (const e of KNOWN_EXCEPTIONS) assert.ok(e.card && e.why && Number.isSafeInteger(e.diff), JSON.stringify(e));
});

test('例外清單不能留過期的項目：卡做完、差距消失時，測試會要求把那一項拿掉', () => {
  const found = problems(data.pieces);
  const stale = KNOWN_EXCEPTIONS.filter((e) => !found.some((f) => matches(e, f)));
  assert.deepEqual(stale, []);
});

test('公差檢查會抓到新的差距：把冰箱的型錄寬度改錯 11 mm（靠牆）就失敗', () => {
  const broken = structuredClone(data.pieces);
  broken.find((p) => p.key === 'fridge').variants[0].w_mm += 11;
  const unexpected = problems(broken).filter((f) => !KNOWN_EXCEPTIONS.some((e) => matches(e, f)));
  assert.deepEqual(unexpected, [{ piece: 'fridge', idx: 0, look: null, side: 'w', diff: 11 }]);
});

test('catalog/measured-pieces.json 是重跑量測的結果（畫法或型錄改了卻沒重跑，就失敗）', () => {
  const committed = readFileSync(new URL('../../../catalog/measured-pieces.json', import.meta.url), 'utf8');
  assert.equal(committed, JSON.stringify(data, null, 1) + '\n', 'run: node scripts/measure-pieces.mjs');
});

test('型錄座標（AD-069）：正面 +z、w＝正面寬；layout 裡朝 +x 的 8 件寬深對調、layoutTurnDeg 90，其餘 0', () => {
  for (const p of data.pieces) {
    assert.equal(p.layoutTurnDeg, FRONT_PLUS_X.includes(p.key) ? 90 : 0, p.id);
    assert.equal(p.front, NO_FRONT.has(p.key) ? 'none' : '+z', p.id);
  }
  const one = (k) => { const v = data.pieces.find((p) => p.key === k).variants[0]; return [v.w_mm, v.d_mm]; };
  assert.deepEqual(one('fridge'), [700, 720]);
  assert.deepEqual(one('toilet'), [400, 700]);
  assert.deepEqual(one('sideboard'), [1600, 400]);
});

test('畫面證明朝向：layout 裡朝 +x 的家具，背面的高處元件在 −x、把手在 +x；餐椅的椅背在 −z', () => {
  const centre = (list, i) => { const lo = Math.min(...list.map((m) => m.min[i])), hi = Math.max(...list.map((m) => m.max[i])); return (lo + hi) / 2; };
  const mid = (m, i) => (m.min[i] + m.max[i]) / 2;
  const vol = (m) => (m.max[0] - m.min[0]) * (m.max[1] - m.min[1]) * (m.max[2] - m.min[2]);
  const checked = [];
  for (const space of ['客廳', '臥室', '餐廳', '廚房', '衛浴', '書房']) {
    const size = { ...ROOM, space, reference: true }, layout = roomLayout(size).layout, spec = sceneSpec(size, STYLES.muji);
    const boxes = [...['sofa', 'bed'].filter((k) => layout[k]).map((k) => ({ key: k, piece: k, ry: 0 })),
      ...(layout.fixtures ?? []).map((f) => ({ key: f.t, piece: f.key ?? f.t, ry: f.ry ?? 0 }))];
    for (const b of boxes) {
      if (b.ry) continue;   // only pieces drawn in the layout's unturned frame
      const ms = spec.filter((m) => m.min && m.piece === b.piece);
      if (!ms.length) continue;
      const cx = centre(ms, 0), cz = centre(ms, 2);
      const tallest = ms.reduce((a, m) => (m.max[1] > a.max[1] ? m : a)), smallest = ms.reduce((a, m) => (vol(m) < vol(a) ? m : a));
      if (['bed', 'sofa', 'toilet', 'vanity', 'counter', 'desk'].includes(b.key)) { assert.ok(mid(tallest, 0) < cx - 50, `${space} ${b.piece}: back at −x`); checked.push(b.key); }
      if (['fridge', 'upper'].includes(b.key)) { assert.ok(mid(smallest, 0) > cx, `${space} ${b.piece}: handle at +x`); checked.push(b.key); }
      if (b.key === 'dchair') { assert.ok(mid(tallest, 2) < cz, `${space} ${b.piece}: backrest at −z`); checked.push(b.key); }
    }
  }
  for (const k of [...FRONT_PLUS_X, 'dchair']) assert.ok(checked.includes(k), `${k} was checked in some default room`);
});

test('依房間算尺寸的 7 件（AD-070）：都有整數毫米高度；吊櫃掛牆 1500–2200；沙發依風格列出；配件不算進高度', () => {
  const rs = Object.fromEntries(data.roomSized.map((p) => [p.key, p]));
  assert.deepEqual(Object.keys(rs).sort(), ['counter', 'desk', 'dtable', 'island', 'shower', 'sofa', 'upper']);
  for (const p of data.roomSized) {
    for (const k of ['h_mm', 'mountedAt_mm', 'top_mm']) assert.ok(Number.isSafeInteger(p[k]) && p[k] >= 0, `${p.id} ${k}`);
    assert.equal(p.top_mm, p.mountedAt_mm + p.h_mm, p.id);
    assert.equal(p.layoutTurnDeg, FRONT_PLUS_X.includes(p.key) ? 90 : 0, p.id);
  }
  assert.deepEqual([rs.upper.mountedAt_mm, rs.upper.h_mm, rs.upper.top_mm], [1500, 700, 2200]);
  assert.deepEqual([rs.counter.mountedAt_mm, rs.counter.top_mm], [0, 920]);        // worktop, not the faucet (1160)
  assert.ok(rs.counter.withAccessories_top_mm > rs.counter.top_mm);
  assert.deepEqual([rs.island.top_mm, rs.desk.top_mm, rs.dtable.top_mm, rs.shower.top_mm], [910, 760, 763, 1975]);
  assert.deepEqual([rs.sofa.h_mm, rs.sofa.perLook], [921, { muji: { h_mm: 851, mountedAt_mm: 0, top_mm: 851 } }]);
  // the wall cabinet hangs above the worktop, so the placement engine can check them against each other
  assert.ok(rs.upper.mountedAt_mm > rs.counter.top_mm);
});
