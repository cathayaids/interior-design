// #178: every plan drawing names the app's CJK sans faces itself. Shown as an <img> it gets no page fonts, and a font
// list that ends in a bare `sans-serif` (or names no face) can still fall back to a serif CJK face.
import './three-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingSet, roomReferencePlan, roomReferenceSection } from '../lib/drawings.js';
import { designEstimate } from '../lib/estimate.js';
import { STYLES } from '../lib/taste.js';
import { wholeHomePlan } from '../lib/home-plan-svg.js';
import { wholeHomeFromBrief } from '../lib/whole-home-brief.js';
import { conceptPlanSvg } from '../lib/concept-plan.js';
import { planSvg, SAMPLE_PLAN_ANALYSIS } from '../lib/quick-plan.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { LAYOUTS, layoutSvg } from '../lib/entry-presets.js';

/** Each font list the drawing sets: font-family attributes and declarations, and the family part of `font:`. */
const fontLists = svg => [
  ...[...svg.matchAll(/font-family(?:="([^"]*)"|:([^;}"]*))/g)].map(match => match[1] ?? match[2]),
  ...[...svg.matchAll(/[{;\s]font:([^;}"]*)/g)].map(match => match[1].replace(/^[^,']*?\d+px(?:\/[\d.]+)?\s+/, '')),
];

const cond = {space:'客廳', ping:'8', age:'中古屋'};
const spaces = [{id:'r1', name:'客廳', kind:'客廳', defaults:[5, 4]}, {id:'r2', name:'主臥', kind:'臥室', defaults:[4, 3.5]}];
const drawings = {
  '施工圖': drawingSet(cond, STYLES.warm, designEstimate(cond, STYLES.warm), '2026-12-10')[0].svg,
  '房間平面': roomReferencePlan({w:3, d:2.2, h:2.8}, STYLES.warm, false, true),
  '房間剖面': roomReferenceSection({w:3, d:2.2, h:2.8}),
  '整層平面': wholeHomePlan(wholeHomeFromBrief(spaces, '我想設計整戶，客廳和主臥'), 'r1'),
  '我聽懂的': conceptPlanSvg([{name:'主臥'}, {name:'客廳'}, {name:'廚房'}, {name:'衛浴'}]),
  '讀到的平面': planSvg(planResponseFromAnalysis(SAMPLE_PLAN_ANALYSIS).homeModel),
  '格局範例': layoutSvg(LAYOUTS[0], {labels:true}),
};

for (const [name, svg] of Object.entries(drawings)) {
  test(`${name}: every font it sets is the sans stack with the CJK faces named`, () => {
    const lists = fontLists(svg);
    assert.ok(lists.length, 'it sets a font');
    for (const list of lists) {
      assert.match(list, /PingFang TC/, list);
      assert.match(list, /Noto Sans TC/, list);
      assert.match(list.trim(), /,\s*sans-serif$/, 'ends in sans-serif: ' + list);
      assert.doesNotMatch(list.replace(/sans-serif/g, ''), /serif|Ming|Song|明體|宋/i, list);
    }
  });
}
