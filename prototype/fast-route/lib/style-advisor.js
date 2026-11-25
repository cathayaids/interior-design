// Style suggestions for the editor's 「風格」 tab: recommended looks, tuning sliders, per-item alternatives,
// clash warnings and preference learning. Pure functions over the style-studio catalogue and its preference model
// (reco.js, window.HB_RECO). Every suggestion is an EditCommand list, so it previews and applies like any other edit.

import { effectiveMaterials, material, styleDefaults, STYLE_PARTS, WALL_SIDES } from './style-library.js';

const PART_TARGET = { floor: 'floor', wall: 'wall:north', sofa: 'sofa', rug: 'rug', curtain: 'curtain', lamp: 'lamp' };
const listItem = (cat, id) => {
  if (!id || id.startsWith('color/')) return null;
  const [list, name] = id.split('/');
  return cat[STYLE_PARTS[list]]?.find((o) => o.n === name) ?? null;
};

/** The catalogue items now in the room (one per part, plus the style's dressing pieces), for tag profiles. */
export function roomItems(cat, edits, styleName) {
  const m = effectiveMaterials(cat, { ...edits, style: edits?.style ?? (styleName ? { name: styleName } : null) });
  const parts = Object.entries(PART_TARGET).map(([, t]) => listItem(cat, m[t])).filter(Boolean);
  const style = cat.STYLES[edits?.style?.name ?? styleName];
  const furn = Object.values(style?.furn ?? {}).filter((k) => k && cat.FURN[k]).map((k) => cat.FURN[k]);
  return [...parts, ...furn];
}

/** How well the room's parts fit its style, 0–100: the share of parts whose option lists the style. */
export function styleFit(cat, edits, styleName) {
  const name = edits?.style?.name ?? styleName;
  const m = effectiveMaterials(cat, { ...edits, style: { name, ...(edits?.style?.look ? { look: edits.style.look } : {}) } });
  const parts = Object.values(PART_TARGET).map((t) => listItem(cat, m[t])).filter(Boolean);
  const walls = WALL_SIDES.map((s) => listItem(cat, m[`wall:${s}`])).filter(Boolean);
  const all = [...parts, ...walls];
  return all.length ? Math.round(100 * all.filter((o) => o.s.includes(name)).length / all.length) : 0;
}

/**
 * How well the room matches what the homeowner liked, 0–100, from the reco.js preference model. null while there is
 * nothing learned yet (the page then asks for a few more likes instead of showing a number).
 */
export function preferenceFit(cat, reco, prefs, edits, styleName) {
  if (!(prefs?.n > 0) || !Array.isArray(prefs.mu)) return null;
  const items = roomItems(cat, edits, styleName);
  if (!items.length) return null;
  const score = items.reduce((a, it) => a + reco.meanOf(prefs, it), 0) / items.length;
  return Math.round(100 / (1 + Math.exp(-2 * score)));
}

/** Pairs from the catalogue's CLASH list that are both in the room (a warning, never a block). */
export function clashes(cat, edits, styleName) {
  const m = effectiveMaterials(cat, { ...edits, style: edits?.style ?? (styleName ? { name: styleName } : null) });
  const name = (part) => listItem(cat, m[PART_TARGET[part]])?.n;
  const wallNames = WALL_SIDES.map((s) => listItem(cat, m[`wall:${s}`])?.n);
  const has = (part, n) => (part === 'wall' ? wallNames.includes(n) : name(part) === n);
  return cat.CLASH.filter(([ka, na, kb, nb]) => has(ka, na) && has(kb, nb))
    .map(([ka, na, kb, nb]) => ({ parts: [ka, kb], message: `「${na}」${cat.PART[ka].n}配「${nb}」${cat.PART[kb].n}容易互相搶眼（風格庫標記的衝突搭配），要保留也可以。` }));
}

const tagScore = (reco, prefs, items) => (items.length ? items.reduce((a, it) => a + reco.meanOf(prefs, it), 0) / items.length : 0);
const lookItemsOf = (cat, lk) => cat.lookItems(lk);
const commandsForLook = (lk) => [{ op: 'style', style: lk.style, look: lk.name, mode: 'untouched' }];

/**
 * 3–5 looks for this room: by the learned preference (tags the homeowner liked), and close to the current style
 * while preferences are still uncertain. Each has a fit percentage, a one-line reason and the commands to apply it.
 */
export function recommendLooks(cat, reco, prefs, edits, styleName, n = 4) {
  const current = roomItems(cat, edits, styleName);
  const currentTags = new Set(current.flatMap((it) => it.tags));
  const learned = prefs?.n > 0;
  const scored = cat.LOOKS.map((lk) => {
    const items = lookItemsOf(cat, lk);
    const tags = items.flatMap((it) => it.tags);
    const overlap = tags.filter((t) => currentTags.has(t)).length / Math.max(1, tags.length);
    const pref = learned ? tagScore(reco, prefs, items) : 0;
    const score = pref * 1.5 + overlap + (lk.style === (edits?.style?.name ?? styleName) ? 0.15 : 0);
    return { lk, items, score, overlap, pref };
  }).sort((a, b) => b.score - a.score);
  const picked = [];
  for (const s of scored) {   // at most two looks per style, so the cards differ
    if (picked.filter((p) => p.lk.style === s.lk.style).length >= 2) continue;
    if (s.lk.style === edits?.style?.name && s.lk.name === edits?.style?.look) continue;
    picked.push(s);
    if (picked.length >= n) break;
  }
  const top = picked[0]?.score ?? 1, low = picked.at(-1)?.score ?? 0;
  return picked.map(({ lk, items, overlap }) => {
    const liked = learned ? [...new Set(items.flatMap((it) => it.tags))].map((t) => [t, reco.weight(prefs, t).mu]).filter(([, mu]) => mu > 0.05).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => t) : [];
    const why = liked.length ? `你偏好「${liked.join('」「')}」` : overlap > 0.5 ? `和目前的「${edits?.style?.name ?? styleName}」相近` : `換個方向：${cat.STYLES[lk.style].note?.split('，')[0] ?? lk.style}`;
    const fit = learned ? Math.round(100 / (1 + Math.exp(-2 * picked.find((p) => p.lk === lk).pref))) : null;
    return { id: `${lk.style}·${lk.name}`, style: lk.style, look: lk.name, fit, why, items: items.map((it) => it.n),
      colors: ['floor', 'wall', 'sofa', 'rug'].map((p) => cat[STYLE_PARTS[p]][lk[p]].c), commands: commandsForLook(lk) };
  });
}

/** Slider positions → tag weights. warmth −1 cool … +1 warm; depth −1 light … +1 dark; era / shape are choices. */
const sliderWeights = ({ warmth = 0, depth = 0, era = null, shape = null } = {}) => ({
  暖調: warmth, 冷調: -warmth, 淺色: -depth, 深色: depth,
  ...(era === 'modern' ? { 現代: 1, 工業: 0.5 } : era === 'retro' ? { 復古: 1, 古典: 0.7 } : era === 'nature' ? { 自然: 1 } : {}),
  ...(shape === 'curve' ? { 圓弧: 1 } : shape === 'straight' ? { 直線: 1 } : {}),
});

/**
 * Tune the whole room: for each part, the closest catalogue option to the sliders, preferring options that fit the
 * style and skipping CLASH pairs. Parts the homeowner picked by hand stay unless `all`. Returns commands to preview.
 */
export function tune(cat, edits, styleName, sliders, { all = false } = {}) {
  const w = sliderWeights(sliders);
  const style = edits?.style?.name ?? styleName;
  const now = effectiveMaterials(cat, { ...edits, style: edits?.style ?? { name: style } });
  const own = edits?.materials ?? {};
  const chosen = {};
  const out = [];
  for (const [part, target] of Object.entries(PART_TARGET)) {
    const handPicked = part === 'wall' ? WALL_SIDES.some((s) => own[`wall:${s}`]) || own.wall : own[target];
    if (handPicked && !all) continue;
    const list = cat[STYLE_PARTS[part]];
    const score = (o) => o.tags.reduce((a, t) => a + (w[t] ?? 0), 0) + (o.s.includes(style) ? 0.6 : 0);
    const ranked = [...list].sort((a, b) => score(b) - score(a));
    const pick = ranked.find((o) => !cat.CLASH.some(([ka, na, kb, nb]) => (ka === part && na === o.n && chosen[kb] === nb) || (kb === part && nb === o.n && chosen[ka] === na)));
    chosen[part] = pick.n;
    const id = `${part}/${pick.n}`;
    if (now[target] !== id) out.push({ op: 'material', target: part === 'wall' ? 'wall:all' : target, material: id });
  }
  return out;
}

/** 2–3 alternatives for one target that fit the current style, nearest price tier first. */
export function alternatives(cat, edits, styleName, target, n = 3) {
  const style = edits?.style?.name ?? styleName;
  const now = effectiveMaterials(cat, { ...edits, style: edits?.style ?? { name: style } })[target];
  const part = target.startsWith('wall') ? 'wall' : target;
  const list = cat[STYLE_PARTS[part]];
  if (!list) return [];
  const cur = listItem(cat, now);
  return list.filter((o) => o.s.includes(style) && `${part}/${o.n}` !== now)
    .map((o) => ({ o, d: Math.abs((o.p ?? 2) - (cur?.p ?? 2)) - (cur ? o.tags.filter((t) => cur.tags.includes(t)).length * 0.1 : 0) }))
    .sort((a, b) => a.d - b.d).slice(0, n)
    .map(({ o }) => ({ id: `${part}/${o.n}`, name: o.n, color: o.c, tier: o.p, command: { op: 'material', target, material: `${part}/${o.n}` } }));
}

/** Preference learning: 「喜歡」 / 「不要這個」 on a look, and every manual material change as a weaker signal. */
export function learn(reco, prefs, items, liked, weight = 1) {
  const P = prefs && Array.isArray(prefs.mu) && prefs.mu.length === reco.TAGS.length ? { mu: [...prefs.mu], v: [...prefs.v], n: prefs.n } : reco.fresh();
  reco.single(P, items.filter(Boolean), liked ? 1 : 0, weight);
  return P;
}
/** The preference signal of one manual material command (the chosen option counts as a mild like). */
export function learnFromCommand(cat, reco, prefs, cmd) {
  const item = cmd.op === 'material' ? listItem(cat, cmd.material) : null;
  return item ? learn(reco, prefs, [item], true, 0.4) : prefs;
}
/** Which preference groups the model is least sure about (for a gentle question in the panel). */
export const uncertainGroups = (reco, prefs) => (prefs?.mu ? reco.groupUncertainty(prefs).slice(0, 2).map((g) => g.g) : []);

/** Map the wireframe's three starter looks to catalogue styles, so every project has a style to start from. */
export const STARTER_STYLES = ['無印日式', '日光北歐', '日式北歐'];
export { styleDefaults, material };
