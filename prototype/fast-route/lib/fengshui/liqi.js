// 理氣：八宅與玄空飛星的計算。只回傳計算結果和台灣繁體名稱，不寫吉凶解讀，
// 也不決定免費或付費要顯示什麼（交給權益層）。
//
// 計算來自 @nhatnguyet/fengshui（vendor/fengshui.js，已對照 voidforall/fengshui.skill
// 驗證）。頁面只呼叫這支檔案，不直接呼叫套件。和套件不同的地方：
// - 命卦的出生年一律以立春為界（套件傳日期時以越南時間的農曆新年換年）。
// - 不算替卦。兼向、空亡時另外標示，請屋主複測或由覆核的人判斷。
import { annualStars as packageAnnualStars, flyingStarChart, houseGua,
  lifeGua as packageLifeGua, mountainAt, mountains24, periodOf } from '../../vendor/fengshui.js';
import { LICHUN, LICHUN_FIRST_YEAR } from './lichun.js';

export const DIRECTION_NAMES = {
  north: '北', northeast: '東北', east: '東', southeast: '東南',
  south: '南', southwest: '西南', west: '西', northwest: '西北', center: '中',
};
export const TRIGRAM_NAMES = { qian: '乾', dui: '兌', li: '離', zhen: '震', xun: '巽', kan: '坎', gen: '艮', kun: '坤' };
const EIGHT_STARS = {
  'sheng-qi': '生氣', 'tian-yi': '天醫', 'yan-nian': '延年', 'fu-wei': '伏位',
  'huo-hai': '禍害', 'liu-sha': '六煞', 'wu-gui': '五鬼', 'jue-ming': '絕命',
};
export const NINE_STAR_NAMES = ['', '一白', '二黑', '三碧', '四綠', '五黃', '六白', '七赤', '八白', '九紫'];
const PATTERNS = {
  'prosperous-sitting-facing': '旺山旺向', reversed: '上山下水',
  'double-facing': '雙星到向', 'double-sitting': '雙星到坐',
};
const QI_NAMES = { prosperous: '旺', growing: '生', retreating: '退', killing: '煞', dead: '死' };
const GROUPS = { east: '東四', west: '西四' };

// 偏離山的中線超過 3° 算兼向，6° 以上接近兩山交界（空亡）。界線同 voidforall 的
// jian_warnings；各派度數不一，所以只標示、不改盤。
export const JIAN_DEGREES = 3;
export const KONGWANG_DEGREES = 6;

const MOUNTAINS = mountains24();

function mountain(m) {
  return { name: m.han, direction: DIRECTION_NAMES[m.direction], trigram: TRIGRAM_NAMES[m.trigram], from: m.from, to: m.to, center: m.center };
}

function normalise(deg) {
  if (!Number.isFinite(deg)) throw new RangeError('朝向要是度數');
  return ((deg % 360) + 360) % 360;
}

/**
 * 大門（或房子）朝向的度數 → 向山、坐山，以及是否兼向、空亡。
 * offset 是偏離向山中線的度數，順時針為正。
 */
export function orientation(facingDegrees) {
  const facing = normalise(facingDegrees);
  const m = mountainAt(facing);
  const offset = ((facing - m.center + 540) % 360) - 180;
  const sitting = mountainAt(facing + 180);
  const warnings = [];
  const size = Math.abs(offset);
  if (size >= KONGWANG_DEGREES) {
    const neighbour = MOUNTAINS[(m.index - 1 + (offset > 0 ? 1 : 23)) % 24];
    const kind = neighbour.trigram === m.trigram ? '小空亡' : '大空亡';
    warnings.push({ code: 'kongwang', kind, text: `朝向接近${m.han}、${neighbour.han}兩山的交界（${kind}），向首不清，建議複測朝向。` });
  }
  if (size > JIAN_DEGREES) {
    warnings.push({ code: 'jianxiang', text: `偏離${m.han}山中線 ${size.toFixed(1)}°，屬兼向。許多玄空派別改用替卦，各派界線不一，結果待覆核。` });
  }
  return { degrees: facing, facing: mountain(m), sitting: mountain(sitting), offset, warnings };
}

function directions(list) {
  return list.map(d => ({
    direction: DIRECTION_NAMES[d.direction], star: EIGHT_STARS[d.star], good: d.favorable, from: d.from, to: d.to,
  }));
}

/** 八宅：依坐山定宅卦，列出八方的遊年。 */
export function eightMansions(facingDegrees) {
  const o = orientation(facingDegrees);
  const h = houseGua({ facing: o.degrees });
  return {
    orientation: o,
    number: h.number,
    name: TRIGRAM_NAMES[h.trigram.id] + '宅',
    group: GROUPS[h.group] + '宅',
    directions: directions(h.directions),
  };
}

function parseBirth({ date, time } = {}) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!d) throw new RangeError('出生日期格式是 YYYY-MM-DD');
  const t = time == null || time === '' ? null : /^(\d{2}):(\d{2})$/.exec(time);
  if (t === null && time) throw new RangeError('出生時間格式是 HH:MM');
  return { year: +d[1], monthDay: d[2] + d[3], hourMinute: t ? t[1] + t[2] : null };
}

/**
 * 以立春換年：立春（台灣時間）之前出生算前一年。
 * 生在立春當天又沒有時間時，uncertain 為 true，year 先算立春後的年份。
 */
export function springYear(birth) {
  const { year, monthDay, hourMinute } = parseBirth(birth);
  const lichun = LICHUN[year - LICHUN_FIRST_YEAR];
  if (!lichun) throw new RangeError(`只支援 ${LICHUN_FIRST_YEAR}–${LICHUN_FIRST_YEAR + LICHUN.length - 1} 年`);
  const springDay = lichun.slice(0, 4);
  if (monthDay !== springDay) return { year: monthDay < springDay ? year - 1 : year, uncertain: false };
  if (hourMinute === null) return { year, uncertain: true };
  return { year: hourMinute < lichun.slice(4) ? year - 1 : year, uncertain: false };
}

const GENDERS = { male: 'male', female: 'female', 男: 'male', 女: 'female' };

function gua(year, gender) {
  const g = packageLifeGua(year, gender);
  return { number: g.number, name: TRIGRAM_NAMES[g.trigram.id] + '卦', group: GROUPS[g.group] + '命', directions: directions(g.directions) };
}

/**
 * 命卦：出生日期（可加時間）與性別。生在立春當天又沒填時間、兩個年份的命卦不同時，
 * 附上 alternative，請畫面提示補出生時間。
 */
export function lifeGua(birth, gender) {
  const g = GENDERS[gender];
  if (!g) throw new RangeError('性別是 male 或 female');
  const { year, uncertain } = springYear(birth);
  const result = { year, ...gua(year, g) };
  if (uncertain) {
    const before = gua(year - 1, g);
    if (before.number !== result.number) result.alternative = { year: year - 1, ...before };
  }
  return result;
}

/** 宅卦與命卦是否同屬東四或西四。 */
export function houseMatchesLife(house, life) {
  return house.group.slice(0, 2) === life.group.slice(0, 2);
}

function periodInput(when = {}) {
  if (when.period != null) return { period: when.period };
  if (when.year != null) return { year: when.year };
  if (when.date != null) return { year: springYear({ date: when.date }).year };
  throw new RangeError('要有入住或大修年份、日期或元運');
}

/**
 * 玄空飛星盤（下卦）。when 是入住或大修完工的 { date } 或 { year }（以立春計年），
 * 或直接給 { period }。旺向宮、旺山宮是當令向星、山星飛到的宮位，
 * 之後拿來對照那個方位有沒有門或開闊處、實牆或高櫃。
 */
export function flyingStars(facingDegrees, when) {
  const o = orientation(facingDegrees);
  const c = flyingStarChart({ facing: o.degrees, ...periodInput(when) });
  // 元運的起訖年：給年份時用那一年，只給元運時取 1864–2043 這一輪。
  const p = periodOf(c.year ?? 1844 + 20 * c.period);
  const palaces = c.palaces.map(x => ({
    palace: x.palace,
    direction: DIRECTION_NAMES[x.direction],
    trigram: x.trigram && TRIGRAM_NAMES[x.trigram],
    base: x.base, mountain: x.mountain, facing: x.facing,
    qi: { base: QI_NAMES[x.qi.base], mountain: QI_NAMES[x.qi.mountain], facing: QI_NAMES[x.qi.facing] },
  }));
  const where = key => palaces.filter(x => x.palace !== 5 && x[key] === c.period).map(x => x.direction);
  return {
    orientation: o,
    period: c.period,
    periodName: `${c.period}運`,
    years: { from: p.from, to: p.to },
    pattern: c.pattern && PATTERNS[c.pattern],
    sittingPalace: c.sittingPalace,
    facingPalace: c.facingPalace,
    palaces,
    grid: c.grid,
    prosperousFacing: where('facing'),
    prosperousMountain: where('mountain'),
    replacementStars: false,
  };
}

/** 流年飛星（以立春計年）。 */
export function annualStars(year) {
  const a = packageAnnualStars(year);
  return {
    year, center: a.center, centerName: NINE_STAR_NAMES[a.center],
    palaces: a.palaces.map(x => ({ palace: x.palace, direction: DIRECTION_NAMES[x.direction], star: x.star, name: NINE_STAR_NAMES[x.star] })),
  };
}
