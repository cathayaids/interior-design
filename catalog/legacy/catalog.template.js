/* Shared catalogue for the prototype and the key-visual studio: element schema, options, 3D models and style presets.
 * Loaded as a classic script before prototype.js and room3d.js; exposes window.HB_CATALOG.
 * GENERATED from the furniture catalogue (SQLite) by `npm run catalog:generate` (AD-073); do not edit: change the
 * catalogue through a change set. Template: catalog/legacy/catalog.template.js. Replaced by GET /api/catalog-document (AD-075). */
(() => {
'use strict';
/*@catalog-data@*/
const PART = Object.fromEntries(PARTS.map(p => [p.k, p]));
// Every item has exactly one tag from each group; every style's own pieces fit that style.
const ALL_ITEMS = [...PARTS.flatMap(p => p.list), ...Object.values(FURN)];
for (const it of ALL_ITEMS) for (const [g, vocab] of Object.entries(TAG_GROUPS)) console.assert(it.tags.filter(t => vocab.includes(t)).length === 1, `${it.n}: needs one ${g} tag`);
for (const it of ALL_ITEMS) console.assert(it.tags.length === 6, `${it.n}: unknown tag in ${it.tags}`);
for (const [n, st] of Object.entries(STYLES)) for (const [slot, m] of Object.entries(st.furn || {})) if (m) console.assert(FURN[m] && FURN[m].slot === slot && FURN[m].s.includes(n), `${n}: ${slot} ${m} not tagged as fitting`);

LOOKS.forEach(lk => { const f = LOOK_FURN[`${lk.style}·${lk.name}`]; if (f) lk.furn = f; });
// Every look must be fully compatible with its style and free of known clashes.
for (const [key, f] of Object.entries(LOOK_FURN)) { console.assert(LOOKS.some(lk => `${lk.style}·${lk.name}` === key), `LOOK_FURN ${key}: no such look`); for (const [slot, k] of Object.entries(f)) console.assert(k === null || (FURN[k] && FURN[k].slot === slot && FURN[k].s.includes(key.split('·')[0])), `LOOK_FURN ${key}: ${slot} ${k} does not fit`); }
for (const lk of LOOKS) for (const p of PARTS) console.assert(p.list[lk[p.k]] && p.list[lk[p.k]].s.includes(lk.style), `look ${lk.style}·${lk.name}: ${p.k} incompatible`);
for (const lk of LOOKS) for (const [ka, na, kb, nb] of CLASH) console.assert(!(PART[ka].list[lk[ka]].n === na && PART[kb].list[lk[kb]].n === nb), `look ${lk.style}·${lk.name}: clash ${na}+${nb}`);
// Taste vector [warmth, ornament, brightness] of a design: half the style's own, half its parts' colours and tiers.
function designX(d) {
  const xs = PARTS.map(p => { const o = PART[p.k].list[d[p.k]], h = o.c.replace('#', ''), [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), lum = (.3 * r + .59 * g + .11 * b) / 255;
    return [Math.max(-1, Math.min(1, (r - b) / 90)), (o.p - 2) * .6, Math.max(-1, Math.min(1, (lum - .6) * 3))]; });
  return STYLES[d.style].x.map((s, i) => .5 * s + .5 * xs.reduce((a, x) => a + x[i], 0) / xs.length);
}
// Looks are photographed from one of three angles (look i uses LOOK_CAMS[i % 3]): wide, door side, and straight on
// from the front of the room (the old third angle sat at the coffee table and cropped the sofa behind its props).
const LOOK_CAMS = [{ pos: [1.95, 1.45, 1.6], look: [-0.75, 0.7, -1.2], fov: 58 }, { pos: [1.9, 1.35, 1.85], look: [-1.3, .7, -1.3], fov: 56 }, { pos: [-0.2, 1.55, 1.95], look: [-0.45, 0.6, -1.6], fov: 60 }];
// A look's vector also carries the light it is shown in.
const LOOK_LIGHT = { day: .25, golden: 0, dusk: -.3 };
const lookX = lk => { const x = designX(lk); x[2] = Math.max(-1, Math.min(1, x[2] + LOOK_LIGHT[lk.light])); return x; };
// Two more taste axes the literature treats as distinct from colour and ornament, read off the tag database:
// curvature (Bar & Neta 2006; Vartanian et al. 2013: people tend to prefer curved forms) and naturalness
// (Kaplan & Kaplan 1989; biophilic design: wood, plants, woven and clay against iron, concrete and glass).
// Both are shares of a room's pieces, scaled so the curated looks span about −1…1.
const AX_CURVE = { 圓弧: 1, 直線: -1 };
const AX_NATURE = { 木: 1, 植物: 1, 編織: 1, 陶瓷: 1, 自然: 1, 黑鐵: -1, 水泥: -1, 玻璃: -1, 工業: -1 };
const axesRaw = items => { const n = Math.max(1, items.length), s = m => items.reduce((a, it) => a + it.tags.reduce((b, t) => b + (m[t] || 0), 0), 0) / n; return [s(AX_CURVE), s(AX_NATURE)]; };
const lookItems = lk => { const f = { ...(STYLES[lk.style].furn || {}), ...(lk.furn || {}) }; return [...PARTS.map(p => p.list[lk[p.k]]), ...Object.values(f).filter(k => k && FURN[k]).map(k => FURN[k])]; };
const AX_SCALE = (() => { const r = LOOKS.map(lk => axesRaw(lookItems(lk))); return [0, 1].map(j => 1 / Math.max(1e-6, ...r.map(x => Math.abs(x[j])))); })();
const axesOf = items => axesRaw(items).map((v, j) => Math.max(-1, Math.min(1, v * AX_SCALE[j])));
// Every style's default room must use options that list the style as compatible.
for (const [name, st] of Object.entries(STYLES)) for (const p of PARTS) console.assert(p.list[st[p.k]].s.includes(name), `${name}: default ${p.k} not compatible`);
window.HB_CATALOG = { JP, NO, RE, IN, MO, FR, LX, KR, MC, WB, TW, BO, MD, HT, AM, NC, JD, BL, AD, FH, LOOKS, LOOK_CAMS, TAG_GROUPS, FURN, SLOT_N, designX, lookX, axesOf, lookItems, AX_CURVE, AX_NATURE, FLOORS, WALLS, SOFAS, RUGS, CURTAINS, LAMPS, PARTS, PART, CLASH, COST, MODELS, STYLES };
})();
