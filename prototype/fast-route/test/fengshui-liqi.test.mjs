import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { annualStars, eightMansions, flyingStars, houseMatchesLife, lifeGua, orientation, springYear } from '../lib/fengshui/liqi.js';
import { LICHUN, LICHUN_FIRST_YEAR } from '../lib/fengshui/lichun.js';

// 期望值抄自 voidforall/fengshui.skill（commit a177800）的 tests/golden。
const byDirection = list => Object.fromEntries(list.map(d => [d.direction, d.star]));
const stars = chart => Object.fromEntries(chart.palaces.map(p => [p.direction, [p.mountain, p.facing, p.base]]));

test('立春表和 lunar-javascript 一致到分鐘', () => {
  const { Lunar } = createRequire(import.meta.url)('lunar-javascript');
  assert.equal(LICHUN.length, 201);
  LICHUN.forEach((t, i) => {
    const s = Lunar.fromYmd(LICHUN_FIRST_YEAR + i, 1, 1).getJieQiTable()['立春'];
    const want = [s.getMonth(), s.getDay(), s.getHour(), s.getMinute()].map(n => String(n).padStart(2, '0')).join('');
    assert.equal(t, want, `year ${LICHUN_FIRST_YEAR + i}`);
  });
});

test('出生年以立春換年；立春當天沒填時間就標示不確定', () => {
  // 1990 年立春是 2 月 4 日 10:14（台灣時間）。
  assert.deepEqual(springYear({ date: '1990-01-30' }), { year: 1989, uncertain: false });
  assert.deepEqual(springYear({ date: '1990-02-05' }), { year: 1990, uncertain: false });
  assert.deepEqual(springYear({ date: '1990-02-04' }), { year: 1990, uncertain: true });
  assert.deepEqual(springYear({ date: '1990-02-04', time: '10:13' }), { year: 1989, uncertain: false });
  assert.deepEqual(springYear({ date: '1990-02-04', time: '10:14' }), { year: 1990, uncertain: false });
  assert.throws(() => springYear({ date: '1899-12-31' }), RangeError);
  assert.throws(() => springYear({ date: '1990/02/04' }), RangeError);
  assert.throws(() => springYear({ date: '1990-02-04', time: '10點' }), RangeError);
});

test('命卦：1988-05-01 男命是震卦東四命，八方同 voidforall', () => {
  const g = lifeGua({ date: '1988-05-01' }, 'male');
  assert.equal(g.year, 1988);
  assert.equal(g.number, 3);
  assert.equal(g.name, '震卦');
  assert.equal(g.group, '東四命');
  assert.deepEqual(byDirection(g.directions), {
    南: '生氣', 東南: '延年', 北: '天醫', 東: '伏位', 西南: '禍害', 東北: '六煞', 西北: '五鬼', 西: '絕命',
  });
  assert.equal(g.alternative, undefined);
});

test('命卦不跟套件用農曆新年換年', () => {
  // 套件直接傳日期會算成 1990 年、命卦 1；以立春換年是 1989 年、命卦 2。
  const g = lifeGua({ date: '1990-01-30' }, '男');
  assert.equal(g.year, 1989);
  assert.equal(g.number, 2);
});

test('生在立春當天又沒填時間，兩年命卦不同時附上另一個結果', () => {
  const g = lifeGua({ date: '1990-02-04' }, 'male');
  assert.equal(g.number, 1);
  assert.deepEqual([g.alternative.year, g.alternative.number], [1989, 2]);
  assert.equal(lifeGua({ date: '1990-02-04', time: '12:00' }, 'male').alternative, undefined);
  assert.throws(() => lifeGua({ date: '1990-02-04' }, 'x'), RangeError);
});

test('八宅：坐酉向卯是兌宅，坐乾向巽是乾宅', () => {
  const dui = eightMansions(90);
  assert.equal(dui.name, '兌宅');
  assert.equal(dui.group, '西四宅');
  assert.deepEqual([dui.orientation.sitting.name, dui.orientation.facing.name], ['酉', '卯']);
  assert.deepEqual(byDirection(dui.directions), {
    西北: '生氣', 東北: '延年', 西南: '天醫', 西: '伏位', 北: '禍害', 東南: '六煞', 南: '五鬼', 東: '絕命',
  });
  const qian = eightMansions(135);
  assert.equal(qian.name, '乾宅');
  assert.deepEqual(byDirection(qian.directions), {
    西: '生氣', 西南: '延年', 東北: '天醫', 西北: '伏位', 東南: '禍害', 北: '六煞', 東: '五鬼', 南: '絕命',
  });
  assert.equal(houseMatchesLife(dui, lifeGua({ date: '1988-05-01' }, 'male')), false);
  assert.equal(houseMatchesLife(qian, lifeGua({ date: '1990-01-30' }, 'male')), true);
});

test('飛星：8 運子山午向，雙星到向', () => {
  const c = flyingStars(180, { date: '2018-09-01' });
  assert.equal(c.period, 8);
  assert.deepEqual(c.years, { from: 2004, to: 2023 });
  assert.equal(c.pattern, '雙星到向');
  assert.deepEqual([c.orientation.sitting.name, c.orientation.facing.name], ['子', '午']);
  assert.deepEqual(c.orientation.warnings, []);
  assert.deepEqual(stars(c), {
    東南: [3, 4, 7], 南: [8, 8, 3], 西南: [1, 6, 5],
    東: [2, 5, 6], 中: [4, 3, 8], 西: [6, 1, 1],
    東北: [7, 9, 2], 北: [9, 7, 4], 西北: [5, 2, 9],
  });
  assert.deepEqual(c.prosperousFacing, ['南']);
  assert.deepEqual(c.prosperousMountain, ['南']);
  assert.equal(c.replacementStars, false);
  assert.deepEqual(stars(flyingStars(180, { period: 8 })), stars(c));
});

test('飛星：9 運朝向 187°，雙星到坐，並標示空亡與兼向', () => {
  const c = flyingStars(187, { date: '2025-03-01' });
  assert.equal(c.period, 9);
  assert.equal(c.pattern, '雙星到坐');
  assert.deepEqual(stars(c), {
    東南: [6, 3, 8], 南: [1, 8, 4], 西南: [8, 1, 6],
    東: [7, 2, 7], 中: [5, 4, 9], 西: [3, 6, 2],
    東北: [2, 7, 3], 北: [9, 9, 5], 西北: [4, 5, 1],
  });
  assert.deepEqual(c.prosperousFacing, ['北']);
  assert.deepEqual(c.orientation.warnings.map(w => w.kind ?? w.code), ['小空亡', 'jianxiang']);
  // 入住在立春前算前一年：2024-02-03 是 8 運的最後一年。
  assert.equal(flyingStars(180, { date: '2024-02-03' }).period, 8);
  assert.equal(flyingStars(180, { date: '2024-02-05' }).period, 9);
  assert.throws(() => flyingStars(180, {}), RangeError);
});

test('朝向：3° 內不提示，超過 3° 兼向，6° 起空亡，跨卦是大空亡', () => {
  assert.deepEqual(orientation(183).warnings, []);
  assert.deepEqual(orientation(176).warnings.map(w => w.code), ['jianxiang']);
  assert.equal(orientation(176).offset, -4);
  const big = orientation(202);
  assert.equal(big.facing.name, '丁');
  assert.equal(big.warnings[0].kind, '大空亡');
  assert.match(big.warnings[0].text, /丁、未/);
  assert.equal(orientation(-90).facing.name, '酉');
  assert.equal(orientation(359).facing.name, '子');
  assert.throws(() => orientation(NaN), RangeError);
});

test('流年飛星：2026 年一白入中', () => {
  const a = annualStars(2026);
  assert.equal(a.centerName, '一白');
  assert.deepEqual(Object.fromEntries(a.palaces.map(p => [p.direction, p.star])), {
    北: 6, 西南: 7, 東: 8, 東南: 9, 中: 1, 西北: 2, 西: 3, 東北: 4, 南: 5,
  });
});

test('vendor/fengshui.js 是用目前安裝的套件版本產生的', async () => {
  const { readFile } = await import('node:fs/promises');
  const { version } = JSON.parse(await readFile(new URL('../../../node_modules/@nhatnguyet/fengshui/package.json', import.meta.url), 'utf8'));
  const head = (await readFile(new URL('../vendor/fengshui.js', import.meta.url), 'utf8')).split('\n', 1)[0];
  assert.match(head, new RegExp(`@nhatnguyet/fengshui ${version.replaceAll('.', '\\.')} `), '升級套件後請重跑 node scripts/vendor-fengshui.mjs');
});
