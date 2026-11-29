import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingSet, roomDims, downlights, wireframeDrawingSet } from '../lib/drawings.js';
import { roomSize } from '../lib/layout.js';
import { designEstimate } from '../lib/estimate.js';
import { STYLES } from '../lib/taste.js';

const cond = { space: '客廳', ping: '8', age: '中古屋' };
const set = (look = STYLES.warm, c = cond) => drawingSet(c, look, designEstimate(c, look), '2026-11-12');

test('six sheets, each a labelled SVG with a title block', () => {
  const sheets = set();
  assert.deepEqual(sheets.map((s) => s.no), ['A-01', 'E-01', 'E-02', 'A-02', 'A-03', 'Q-01']);
  for (const s of sheets) {
    assert.match(s.svg, /^<svg[^>]+viewBox="0 0 840 594"/);
    assert.ok(s.svg.includes(s.title) && s.svg.includes('圖號 ' + s.no));
    assert.ok(s.svg.includes('AI 初稿・需現場丈量，經專業團隊確認後才是可施工的圖'), 'every sheet says it is an AI first draft until measured and confirmed');
    assert.ok(!/NaN|undefined/.test(s.svg), s.no);
    assert.match(s.file, /^[A-Z]-\d\d-[a-z-]+\.svg$/, 'download name is plain ASCII');
  }
});

test('只有坪數時：尺寸依坪數換算，面積對得上', () => {
  const dm = roomDims(roomSize({}, 8));
  assert.ok(Math.abs((dm.w / 1000) * (dm.d / 1000) - 8 * 3.3058) < 0.3);
  assert.ok(roomDims(roomSize({}, 15)).w > dm.w);
  assert.ok(set()[0].svg.includes(String(dm.w)));
});

test('sheets follow the design and the estimate', () => {
  assert.ok(set(STYLES.indus)[4].svg.includes('礦物塗料地坪'));
  assert.ok(set(STYLES.warm)[4].svg.includes('超耐磨木地板'));
  const est = designEstimate(cond, STYLES.warm);
  assert.ok(set()[5].svg.includes(`${est.low} – ${est.high}`));
  assert.ok(set(STYLES.warm, { ...cond, space: '<b>' })[0].svg.includes('&lt;b&gt;'), 'text is escaped');
});

test('屋主給了實際長寬高：圖面跟著重新配置，不是同一張範本換數字', () => {
  const c = { ...cond, len: '6.2', wid: '4.3', height: '3' };
  const sheets = set(STYLES.warm, c), base = set();
  assert.ok(sheets[0].svg.includes('6200') && sheets[0].svg.includes('4300'));
  assert.ok(sheets[3].svg.includes('3000'));
  assert.notEqual(sheets[0].svg.replace(/\d+/g, ''), base[0].svg.replace(/\d+/g, ''), 'geometry differs, not only the numbers');
});

test('原型施工圖使用目前房間的實際尺寸和開口', () => {
  const room = {w:7.2, d:4.1, h:2.8, space:'客廳', windowType:'無窗'};
  const get = (type, arch = room) => wireframeDrawingSet(arch, STYLES.muji, '2026-11-23').find(sheet => sheet.no === type);
  const plan = get('A-01');
  assert.match(plan.svg, /空間尺寸 7200 × 4100 mm/);
  assert.doesNotMatch(plan.svg, /窗（示意）|窗下低櫃/);
  assert.match(get('E-01').svg, /無窗/);
  assert.doesNotMatch(get('E-01').svg, /既有鋁窗/);
  assert.doesNotMatch(get('M-03').svg, /窗簾盒/);
  assert.match(get('A-01', {...room, windowType:'半窗'}).svg, /窗（示意）/);
  for (const space of ['書房', '儲藏室', '自訂空間']) {
    const sheets = wireframeDrawingSet({...room, space, windowType:'半窗', deskByWindow:true}, STYLES.muji, '2026-11-23');
    assert.ok(sheets.every(sheet => !/undefined|淋浴間拉門/.test(sheet.svg)), space);
  }
});

test('自建案只列目前房型適用的配置、立面與水電圖', () => {
  const forRoom = space => wireframeDrawingSet({w:4, d:3, h:2.8, name:'我的' + space, space}, STYLES.muji, '2026-11-23');
  const common = ['A-01','A-02','A-03','E-01','M-01','M-03'];
  const living = forRoom('客廳');
  assert.deepEqual(living.map(sheet => sheet.type), [...Array(3).fill('平面'), ...Array(4).fill('立面'), ...Array(3).fill('水電')]);
  assert.match(living.find(sheet => sheet.no === 'E-04').svg, /電視出線口/);
  assert.match(living.find(sheet => sheet.no === 'M-02').svg, /未提供給排水點位/);
  assert.ok(living.every(sheet => !/主臥衣櫃|玄關櫃/.test(sheet.svg)));
  assert.deepEqual(forRoom('書房').map(sheet => sheet.no), common);
  assert.ok(forRoom('臥室').some(sheet => sheet.no === 'E-02'));
  assert.ok(forRoom('衛浴').some(sheet => sheet.no === 'M-02'));
});

test('圖面比例是業界標準比例，大房子自動換小比例；燈數跟著面積', () => {
  const scale = (c) => Number(set(STYLES.warm, c)[0].svg.match(/比例 1 : (\d+)/)[1]);
  const std = [20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 250, 300, 400, 500];
  const small = scale(cond), big = scale({ ...cond, len: '20', wid: '16.5' });
  assert.ok(std.includes(small) && std.includes(big) && big > small);
  assert.equal(downlights({ w: 5, d: 4.2 }).length, 4);
  assert.ok(downlights({ w: 20, d: 16.5 }).length > 30);
  for (const [x, z] of downlights({ w: 3, d: 2.4 })) assert.ok(Math.abs(x) < 1.5 && Math.abs(z) < 1.2);
});

test('從 2 公尺的小房間到百坪都畫得出來', () => {
  for (const c of [{ len: '2', wid: '2', height: '2.2' }, { len: '3', wid: '2.6' }, { len: '20', wid: '16.5', height: '3.6' }, { len: '60', wid: '60' }]) {
    for (const s of set(STYLES.indus, { ...cond, ...c })) assert.ok(!/NaN|undefined|null/.test(s.svg), `${s.no} at ${JSON.stringify(c)}`);
  }
});

test('圖例只列設計裡有的：沒有地毯就沒有地毯範圍，臥室沒有立燈', async () => {
  const { STYLES } = await import('../lib/taste.js');
  const { designEstimate } = await import('../lib/estimate.js');
  const set = (cond, look) => drawingSet(cond, look, designEstimate(cond, look), '2026-11-13');
  const living = { space: '客廳', len: '5.6', wid: '4.7', age: '新成屋' }, bed = { ...living, space: '臥室' };
  assert.ok(set(living, STYLES.warm)[0].svg.includes('地毯範圍') && set(living, STYLES.warm)[1].svg.includes('立燈'));
  assert.ok(!set(living, { ...STYLES.warm, rug: null })[0].svg.includes('地毯範圍'));
  assert.ok(!set(bed, STYLES.warm)[1].svg.includes('立燈'));
});

test('wireframe sheets speak plainly: a name on every sheet, no sheet number and no review jargon', () => {
  const sheets = wireframeDrawingSet({w:5.6, d:4.7, h:2.8, name:'客廳', space:'客廳'}, STYLES.muji, '2026-11-28');
  assert.ok(sheets.length >= 5);
  for (const sheet of sheets) {
    assert.ok(sheet.svg.includes(sheet.title), sheet.title);
    for (const word of ['圖號', sheet.no, '覆核', '定稿']) assert.equal(sheet.svg.includes(word), false, sheet.title + ' must not show ' + word);
  }
});
