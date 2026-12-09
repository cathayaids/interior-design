// The wireframe's styles stay on the A3 visual spec (定稿方向：靜謐橡木): seven colours, radii 24/16/12, weights 600/400.
// A failure lists file:line and the value; `node scripts/apply-visual-spec.mjs` rewrites them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applySpec, applySpecToScript, isOverlayRule, offSpec, offSpecInScript, onPalette, PALETTE, wireframeScripts } from '../../../scripts/apply-visual-spec.mjs';

const read = name => readFileSync(new URL('../../wireframe/' + name, import.meta.url), 'utf8');

test('oak.css uses only the seven colours, three radii and two weights', () => {
  assert.deepEqual(offSpec(read('oak.css'), 'oak.css'), []);
});

test('inline styles in oak.js are on the spec too', () => {
  assert.deepEqual(offSpecInScript(read('oak.js'), 'oak.js'), []);
  // AD-113: and in the modules split out of it.
  const scripts = wireframeScripts();
  assert.ok(scripts.includes('ui/dom.js') && scripts.includes('ui/icons.js'), scripts.join());
  for (const name of scripts) assert.deepEqual(offSpecInScript(read(name), name), [], name);
});

test('the seven colours are the ones named in the spec', () => {
  assert.deepEqual(PALETTE, {ink:'#1F1D1A', oak:'#C9A77C', brick:'#A8482F', moss:'#6F7F68', linen:'#EEEAE3', paper:'#F6F4EF', card:'#FFFFFF'});
});

test('off-spec values are caught, and the rewrite puts them on the spec', () => {
  const sample = '.a{color:#77726a;background:#d4cbc0;border:1px solid rgba(0,0,0,.2);border-radius:14px 22px 6px 2px;font-weight:700}';
  assert.equal(offSpec(sample, 'sample').length, 8);
  const fixed = applySpec(sample);
  assert.equal(fixed, '.a{color:rgba(31,29,26,.62);background:rgba(31,29,26,.14);border:1px solid rgba(31,29,26,.2);border-radius:16px 24px 12px 0;font-weight:600}');
  assert.deepEqual(offSpec(fixed, 'sample'), []);
  assert.equal(applySpec(fixed), fixed, 'running it again changes nothing');
});

test('colours go to the nearest meaning, not just the nearest shade', () => {
  assert.deepEqual(onPalette([255, 255, 255]), ['card', 1]);
  assert.deepEqual(onPalette([179, 64, 46]), ['brick', 1]);
  assert.deepEqual(onPalette([63, 138, 90]), ['moss', 1]);
  assert.deepEqual(onPalette([29, 79, 145]), ['ink', 1]);
  assert.deepEqual(onPalette([214, 209, 200], 'text'), ['card', 0.8], 'light text stays light');
  assert.deepEqual(onPalette([214, 209, 200], 'fill'), ['ink', 0.14]);
});

test('3D overlays under .focused-result keep the G2 capsule radius and its black shadow', () => {
  const overlay = '.focused-result .focus-capsule{height:52px;border-radius:26px;background:rgba(255,255,255,.92);box-shadow:0 6px 24px rgba(0,0,0,.14);font-weight:700}';
  assert.deepEqual(offSpec(overlay, 'sample'), ['sample:1+0 weight 700']);
  // The rewrite leaves the shadow alone: G2 asks for black, which is not one of the seven colours.
  assert.equal(applySpec(overlay), '.focused-result .focus-capsule{height:52px;border-radius:26px;background:rgba(255,255,255,.92);box-shadow:0 6px 24px rgba(0,0,0,.14);font-weight:600}');
  assert.equal(applySpec(applySpec(overlay)), applySpec(overlay), 'running it again changes nothing');
  // The shadow the overlays share as a custom property is kept the same way.
  const shared = '.focused-result{--scene-shadow:0 6px 24px rgba(0,0,0,.14);--scene-glass:#ffffffeb}';
  assert.equal(applySpec(shared), '.focused-result{--scene-shadow:0 6px 24px rgba(0,0,0,.14);--scene-glass:rgba(255,255,255,.92)}');
  assert.deepEqual(offSpec(applySpec(shared), 'sample'), []);
  // Everything else in the overlay is still on the seven colours, and a shadow may only be black or one of them.
  assert.deepEqual(offSpec('.focused-result .focus-capsule{color:rgba(0,0,0,.6);box-shadow:0 6px 24px rgba(10,20,30,.14)}', 'sample'),
    ['sample:1+0 colour rgba(0,0,0)', 'sample:1+0 colour rgba(10,20,30)']);
  assert.deepEqual(offSpec('.card{border-radius:26px;box-shadow:0 6px 24px rgba(0,0,0,.14)}', 'sample').length, 2);
});

test('the G2 exception needs every selector of a rule to be a 3D overlay', () => {
  // A rule that also styles an ordinary page gets no exception: its capsule radius and black shadow are off-spec there.
  const mixed = '.focused-result .focus-capsule,.card summary{border-radius:37px;box-shadow:0 6px 24px rgba(0,0,0,.14)}';
  assert.deepEqual(offSpec(mixed, 'sample'), ['sample:1+0 colour rgba(0,0,0)', 'sample:1+0 radius 37px']);
  assert.equal(applySpec(mixed), '.focused-result .focus-capsule,.card summary{border-radius:24px;box-shadow:0 6px 24px rgba(31,29,26,.14)}');
  // Commas inside :is() do not split the list.
  const grouped = '.focused-result :is(.focus-modes,.focus-time) button,:where(.focused-result) .focus-zoom{border-radius:999px}';
  assert.deepEqual(offSpec(grouped, 'sample'), []);
  assert.equal(applySpec(grouped), grouped);
  // Inside a media query the selector still decides.
  const phone = '@media(max-width:720px){.focused-result .focus-capsule{border-radius:22px}.card{border-radius:22px}}';
  assert.deepEqual(offSpec(phone, 'sample'), ['sample:1+0 radius 22px']);
});

test('a selector is a 3D overlay only when every branch of it is inside .focused-result', () => {
  const capsule = '{border-radius:37px;box-shadow:0 6px 24px rgba(0,0,0,.14)}';
  const refused = ['sample:1+0 colour rgba(0,0,0)', 'sample:1+0 radius 37px'];
  for (const selector of [
    ':is(.focused-result,.checkout) .button',            // one branch is an ordinary page
    ':where(.focused-result,.checkout) .button',
    ':is(:is(.focused-result,.checkout) .bar,.focused-result .bar) button',
    '.checkout :is(.focused-result,.card) .button',
    ':not(.focused-result) .button',                     // says where it is not
    'html:has(.focused-result) .button',                 // the overlay is below, not around
    '.focused-result ~ .checkout .button',               // beside the overlay
    '.focused-result + .button',
    '.checkout[data-is=".focused-result"] .button',      // only text in an attribute
    '.focused-results .button',                          // another class
    '.focused-result中文 .button',                        // another class: its name goes on in Chinese
    '.focused-result_x .button',
    '.focused-result\\:open .button',                     // another class: an escaped colon is part of the name
    '.checkout\\.focused-result .button',                 // one class named "checkout.focused-result"
    '.checkout\\,.focused-result\\  .button',             // escaped comma and space: still one odd class name
  ]) {
    assert.equal(isOverlayRule(selector), false, selector);
    assert.deepEqual(offSpec(selector + capsule, 'sample'), refused, selector);
    assert.equal(applySpec(selector + capsule), selector + '{border-radius:24px;box-shadow:0 6px 24px rgba(31,29,26,.14)}', selector);
  }
  for (const selector of [
    '.focused-result .focus-time',
    '.focused-result',
    '.focused-result>.focus-time',
    ':where(.focused-result) :is(.focus-modes,.focus-time,.focus-zoom)',
    ':is(.focused-result .focus-modes,.focused-result .focus-time) button',
    '.focused-result[data-view="walk"] :is(.focus-time,.focus-walk-plan)',
    '.focused-result:is([data-view="orbit"],[data-view="walk"]) .focus-time',
    '.focused-result:has([data-mode="walk"]) .focus-time',
    '#screen .focused-result[data-view="orbit"] .focus-header-action .button',
    '.focused-result .focus-time,.focused-result .focus-zoom',
    '.focused-result .focus-time + .focus-lamp',         // a sibling inside the overlay is still inside
    '.checkout\\.x.focused-result .button',               // an odd class and the overlay class on one element
    '.focused-result.中文 .button',
  ]) {
    assert.equal(isOverlayRule(selector), true, selector);
    assert.deepEqual(offSpec(selector + capsule, 'sample'), [], selector);
    assert.equal(applySpec(selector + capsule), selector + capsule, selector);
  }
});

test('only style strings in a script are rewritten', () => {
  const script = "const swatch = '#a64c42'; el('p', {style:'color:#77726a;font-weight:700'});";
  assert.equal(applySpecToScript(script), "const swatch = '#a64c42'; el('p', {style:'color:rgba(31,29,26,.62);font-weight:600'});");
});
