#!/usr/bin/env node
// Bring the wireframe's styles onto the A3 visual spec (定稿方向：靜謐橡木):
//   colours   only the seven named values, at any opacity
//   radii     24 / 16 / 12 (0 stays 0)
//   weights   600 for emphasis and headings, 400 for body text
// The rewrite is mechanical and idempotent, so a branch that was cut before the spec landed can run it on its own
// copy of the files and then merge without hand-resolving every colour.
//   node scripts/apply-visual-spec.mjs            rewrite prototype/wireframe/oak.css and the inline styles in oak.js and its modules
//   node scripts/apply-visual-spec.mjs --check    exit 1 and list what is off-spec, change nothing
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PALETTE = {ink:'#1F1D1A', oak:'#C9A77C', brick:'#A8482F', moss:'#6F7F68', linen:'#EEEAE3', paper:'#F6F4EF', card:'#FFFFFF'};
// Brand colours allowed only as these exact hex values (Owner 12/08, see SPEC.md). Not part of the palette: nothing is mapped to them.
export const BRAND = {team:'#3F5A6B', line:'#06C755'};
const isBrand = hex => Object.values(BRAND).includes(hex.toUpperCase());
export const RADII = [12, 16, 24];
export const WEIGHTS = [400, 600];

const triple = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
const TRIPLES = Object.fromEntries(Object.entries(PALETTE).map(([name, hex]) => [name, triple(hex)]));
const round2 = value => Math.round(value * 100) / 100;

function hsl([r, g, b]) {
  const [x, y, z] = [r / 255, g / 255, b / 255], max = Math.max(x, y, z), min = Math.min(x, y, z), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === x ? (y - z) / d + (y < z ? 6 : 0) : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, s, l];
}

/** The palette colour and opacity that stands in for an arbitrary colour. `role` is 'text' for a colour property. */
export function onPalette(rgb, role = 'fill') {
  const exact = Object.entries(TRIPLES).find(([, value]) => value.every((part, at) => part === rgb[at]));
  if (exact) return [exact[0], 1];
  const [h, s, l] = hsl(rgb);
  const warm = h >= 15 && h <= 65;
  const neutral = s < 0.12 || (warm && (s < 0.33 || l >= 0.9));
  if (!neutral) {
    if (h >= 70 && h < 170) return l >= 0.8 ? ['moss', role === 'text' ? 1 : 0.18] : ['moss', 1];
    if (h >= 170 && h < 300) return l >= 0.8 ? ['linen', 1] : ['ink', 1];
    if (warm) return l >= 0.7 ? ['oak', 0.4] : l >= 0.3 ? ['oak', 1] : ['ink', 1];
    return l >= 0.7 ? ['brick', 0.35] : ['brick', 1];
  }
  if (l >= 0.985) return ['card', 1];
  if (l >= 0.935) return ['paper', 1];
  if (l >= 0.86) return ['linen', 1];
  if (l >= 0.74) return role === 'text' ? ['card', 0.8] : ['ink', 0.14];
  if (l >= 0.5) return ['ink', 0.4];
  if (l >= 0.3) return ['ink', 0.62];
  if (l >= 0.17) return ['ink', role === 'text' ? 0.8 : 0.86];
  return ['ink', 1];
}

function paint(rgb, alpha, role) {
  const [name, tint] = onPalette(rgb, role), opacity = round2(alpha * tint);
  return opacity >= 1 ? PALETTE[name] : `rgba(${TRIPLES[name].join(',')},${String(opacity).replace(/^0\./, '.')})`;
}

const roleOf = (text, at) => /(?:^|[;{\s"'`])color\s*:[^;{}]*$/.test(text.slice(Math.max(0, at - 80), at)) ? 'text' : 'fill';

const isBlack = rgb => rgb.every(part => part === 0);
/** `keepBlack`: leave pure black as written (the G2 overlay shadow). */
function colours(text, {keepBlack = false} = {}) {
  return text
    .replace(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g, (match, digits, at) => {
      const full = digits.length <= 4 ? [...digits].map(char => char + char).join('') : digits;
      const alpha = full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1;
      const rgb = triple('#' + full);
      if (isBrand(match)) return match;
      return keepBlack && isBlack(rgb) ? match : paint(rgb, alpha, roleOf(text, at));
    })
    .replace(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)/g, (match, r, g, b, a, at) => {
      const alpha = a === undefined ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
      const rgb = [r, g, b].map(Number);
      return keepBlack && isBlack(rgb) ? match : paint(rgb, alpha, roleOf(text, at));
    });
}

const radius = px => px <= 2 ? 0 : px <= 13 ? 12 : px <= 19 ? 16 : 24;
function radii(text) {
  return text.replace(/(border(?:-[a-z]+){0,2}-radius\s*:\s*)([^;}"'`]+)/g, (match, head, value) => {
    const parts = value.trim().split(/\s+(?![^(]*\))/).map(part => {
      if (part === '/' || part === '!important' || part === 'inherit') return part;
      if (/^0(?:px)?$/.test(part)) return '0';
      const px = /^([\d.]+)px$/.exec(part);
      if (px) { const next = radius(Number(px[1])); return next ? next + 'px' : '0'; }
      if (/^var\(--radius-(?:lg|md|sm)\)$/.test(part)) return part;
      if (/var\(--action-radius\)/.test(part)) return '16px';
      // Circles, pills and computed radii: 24px rounds anything up to 48px tall completely.
      return '24px';
    });
    return head + parts.join(' ');
  });
}

function weights(text) {
  return text.replace(/(font-weight\s*:\s*)(\d{3}|bold|normal)\b/g, (match, head, value) =>
    head + (value === 'bold' || Number(value) >= 550 ? '600' : '400'))
    .replace(/(\bfont\s*:\s*)(\d{3})(\s)/g, (match, head, value, tail) => head + (Number(value) >= 550 ? '600' : '400') + tail);
}

/** Declarations only (an inline style, or the body of one rule). */
export const applyDeclarations = (text, {keepRadii = false} = {}) => weights(keepRadii ? colours(text) : radii(colours(text)));

// The full-screen 3D overlays follow table G2 of the spec: capsules whose radius is half their height, with the
// shadow 0 6px 24px rgba(0,0,0,.14). That is the one exception, and the rewrite and the check share it:
//   - a rule is an overlay rule only when every selector of its list, in every branch of an :is() or :where(), can
//     only match an element inside .focused-result (or that element itself), so a rule that can also style an
//     ordinary page gets no exception;
//   - an overlay rule keeps its radii, and its shadows (box-shadow, or a custom property named …shadow) may be black.
// Everything else in an overlay rule is on the spec like any other rule.
const OVERLAY_CLASS = 'focused-result';
const RULE = /([^{}]*)\{([^{}]*)\}/g;
const SHADOW = /(?:box-shadow|--[\w-]*shadow)\s*:[^;]*/g;

/** `text` cut at the top-level characters `isCut` accepts: outside (), [] and quotes. Returns the pieces and the cuts between them. */
function cutTop(text, isCut) {
  const pieces = [''], cuts = [];
  let depth = 0, quote = '';
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    // A backslash escapes the next character, in a string and in a name alike (.a\,b is one class).
    if (char === '\\') { pieces[pieces.length - 1] += char + (text[++at] ?? ''); continue; }
    if (quote) { if (char === quote) quote = ''; }
    else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (depth === 0 && isCut(char)) {
      // A run of combinator characters is one cut.
      if (pieces.at(-1) === '' && cuts.length) cuts[cuts.length - 1] += char; else { cuts.push(char); pieces.push(''); }
      continue;
    }
    pieces[pieces.length - 1] += char;
  }
  return {pieces, cuts};
}
const listOf = text => cutTop(text, char => char === ',').pieces.map(part => part.trim()).filter(Boolean);

/** The class names in the plain part of a compound selector, read as CSS names: letters, digits, - and _, any
 *  character outside ASCII, and escaped characters. `.focused-result中文` and `.checkout\.focused-result` are each
 *  one class with another name. */
function classNames(plain) {
  const names = [];
  for (let at = 0; at < plain.length; at++) {
    if (plain[at] === '\\') { at++; continue; }
    if (plain[at] !== '.') continue;
    let name = '';
    for (at++; at < plain.length; at++) {
      if (plain[at] === '\\') { name += '\\' + (plain[++at] ?? ''); continue; }   // kept escaped: never equal to a plain name
      if (!/[\w-]|[^\x00-\x7F]/.test(plain[at])) break;
      name += plain[at];
    }
    names.push(name);
    at--;
  }
  return names;
}

/** One compound selector (no combinators): is its element certainly .focused-result, or certainly inside one? */
function compoundInOverlay(compound) {
  // Split off [attributes] and :functions(...); what is left are the plain class, id, tag and state parts.
  let plain = '';
  const functions = [];
  for (let at = 0; at < compound.length; at++) {
    const char = compound[at];
    if (char === '\\') { plain += char + (compound[++at] ?? ''); continue; }
    if (char !== '[' && char !== '(') { plain += char; continue; }
    let depth = 0, quote = '', end = at;
    for (; end < compound.length; end++) {
      const now = compound[end];
      if (quote) { if (now === '\\') end++; else if (now === quote) quote = ''; }
      else if (now === '"' || now === "'") quote = now;
      else if (now === '(' || now === '[') depth++;
      else if ((now === ')' || now === ']') && --depth === 0) break;
    }
    if (char === '(') {
      const name = /:([\w-]+)$/.exec(plain)?.[1] ?? '';
      plain = plain.replace(/:[\w-]+$/, '');
      functions.push([name.toLowerCase(), compound.slice(at + 1, end)]);
    }
    at = end;
  }
  if (classNames(plain).includes(OVERLAY_CLASS)) return true;
  // :is() and :where() match when any branch does, so every branch has to be inside. :not(), :has() and the rest say
  // nothing about where the element is.
  return functions.some(([name, inner]) => ['is', 'where', 'matches', '-webkit-any', '-moz-any'].includes(name)
    && listOf(inner).length > 0 && listOf(inner).every(selectorInOverlay));
}

/** One selector (no top-level commas): can it only match elements inside .focused-result, or that element itself? */
function selectorInOverlay(selector) {
  const {pieces, cuts} = cutTop(selector.trim(), char => /[\s>+~]/.test(char));
  // From the element the rule styles leftwards: a compound left of a space or > is an ancestor; left of + or ~ it is
  // only a sibling, and a sibling that is the overlay does not put its neighbour inside it.
  let ancestorOrSelf = true;
  for (let at = pieces.length - 1; at >= 0; at--) {
    if (ancestorOrSelf && pieces[at] && compoundInOverlay(pieces[at])) return true;
    if (at > 0) ancestorOrSelf = !/[+~]/.test(cuts[at - 1]);
  }
  return false;
}

/** True when every selector of a rule's selector list is a 3D overlay selector. */
export const isOverlayRule = selectors => {
  const list = listOf(selectors.replace(/\/\*[\s\S]*?\*\//g, ''));
  return list.length > 0 && list.every(selectorInOverlay);
};

/** Declarations of an overlay rule: radii stay, a black shadow stays black. */
const applyOverlay = body => {
  const shadows = [];
  const rest = body.replace(SHADOW, match => `\u0000${shadows.push(match) - 1}\u0000`);
  return weights(colours(rest)).replace(/\u0000(\d+)\u0000/g, (match, at) => colours(shadows[at], {keepBlack:true}));
};

/** A whole stylesheet, rule by rule. */
export const applySpec = text => text.replace(RULE, (match, selector, body) =>
  selector + '{' + (isOverlayRule(selector) ? applyOverlay(body) : applyDeclarations(body)) + '}');

/** Everything in a stylesheet that the spec does not allow, as readable findings. */
export function offSpec(text, name) {
  const found = [];
  for (const rule of text.matchAll(RULE)) {
    const line = text.slice(0, rule.index + rule[1].length).split('\n').length;
    const overlay = isOverlayRule(rule[1]);
    for (const finding of offSpecDeclarations(rule[2], name + ':' + line, {radii:!overlay, blackShadows:overlay})) found.push(finding);
  }
  return found;
}

/** The same check for declarations only. `name` already says where they are. `blackShadows`: black is allowed in a shadow. */
export function offSpecDeclarations(text, name, {radii:checkRadii = true, blackShadows = false} = {}) {
  const found = [];
  const line = at => text.slice(0, at).split('\n').length - 1;
  const shadows = blackShadows ? [...text.matchAll(SHADOW)].map(match => [match.index, match.index + match[0].length]) : [];
  const blackInShadow = (at, rgb) => isBlack(rgb) && shadows.some(([from, to]) => at >= from && at < to);
  const allowed = new Set([...Object.values(PALETTE), ...Object.values(BRAND)].map(value => value.toUpperCase()));
  for (const match of text.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g)) {
    const digits = match[1].length <= 4 ? [...match[1]].map(char => char + char).join('') : match[1];
    if (!allowed.has(match[0].toUpperCase()) && !blackInShadow(match.index, triple('#' + digits))) found.push(`${name}+${line(match.index)} colour ${match[0]}`);
  }
  const triples = new Set(Object.values(TRIPLES).map(value => value.join(',')));
  for (const match of text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)) {
    if (!triples.has(match.slice(1, 4).join(',')) && !blackInShadow(match.index, match.slice(1, 4).map(Number))) found.push(`${name}+${line(match.index)} colour ${match[0]})`);
  }
  for (const match of checkRadii ? text.matchAll(/border(?:-[a-z]+){0,2}-radius\s*:\s*([^;}"'`]+)/g) : []) {
    for (const part of match[1].trim().split(/\s+/)) {
      if (!['0', '/', '!important', 'inherit', ...RADII.map(value => value + 'px'), 'var(--radius-lg)', 'var(--radius-md)', 'var(--radius-sm)'].includes(part)) found.push(`${name}+${line(match.index)} radius ${part}`);
    }
  }
  for (const match of text.matchAll(/font-weight\s*:\s*(\d{3}|bold|normal)\b/g)) {
    if (!WEIGHTS.includes(Number(match[1]))) found.push(`${name}+${line(match.index)} weight ${match[1]}`);
  }
  return found;
}

// In oak.js only inline style strings are interface styling. Other colours there describe materials, looks and
// drawings (the things the product shows), which the spec leaves alone like photos and 3D.
const STYLE_STRING = /(style\s*:\s*)(['"`])((?:(?!\2)[^\\]|\\.)*)\2/g;
export const applySpecToScript = text => text.replace(STYLE_STRING, (match, head, quote, body) => head + quote + applyDeclarations(body) + quote);
export const offSpecInScript = (text, name) => [...text.matchAll(STYLE_STRING)].flatMap(match =>
  offSpecDeclarations(match[3], name + ':' + text.slice(0, match.index).split('\n').length));

/**
 * The wireframe page's own scripts, as paths relative to prototype/wireframe/: oak.js and the modules split out of it
 * (AD-113: ui/, app/). The e2e files and the room capture tool are not part of the page.
 */
export function wireframeScripts(root = new URL('../prototype/wireframe/', import.meta.url)) {
  const modules = ['ui', 'app'].flatMap(dir => {
    try { return readdirSync(new URL(dir + '/', root), {recursive:true}).filter(name => name.endsWith('.js')).map(name => dir + '/' + name); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  });
  return ['oak.js', ...modules.sort()];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../prototype/wireframe/', import.meta.url);
  const css = new URL('oak.css', root), scripts = wireframeScripts(root);
  if (process.argv.includes('--check')) {
    const found = [...offSpec(readFileSync(css, 'utf8'), 'oak.css'), ...scripts.flatMap(name => offSpecInScript(readFileSync(new URL(name, root), 'utf8'), name))];
    console.log(found.length ? found.join('\n') + `\n${found.length} off-spec values` : 'on spec');
    process.exit(found.length ? 1 : 0);
  }
  for (const [file, apply] of [[css, applySpec], ...scripts.map(name => [new URL(name, root), applySpecToScript])]) {
    const before = readFileSync(file, 'utf8'), after = apply(before);
    if (after !== before) writeFileSync(file, after);
    console.log(file.pathname.split('/wireframe/').pop(), after === before ? 'unchanged' : 'rewritten');
  }
}
