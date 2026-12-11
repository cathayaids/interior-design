// #228: B0 (the quick flow's homepage) paints from CSS in the page itself, so it does not wait for all of oak.css.
// Copies every part of oak.css between "entry-css: start" and "entry-css: end" into dist/index.html, in place of
// <style data-entry-css></style>. The same rules stay in oak.css, so nothing moves when it arrives.
// Usage: node scripts/inline-entry-css.mjs [dist/index.html] [prototype/wireframe/oak.css]
import {readFileSync, writeFileSync} from 'node:fs';

const [page = 'dist/index.html', sheet = 'prototype/wireframe/oak.css'] = process.argv.slice(2);
const rules = readFileSync(sheet, 'utf8');
const parts = [...rules.matchAll(/\/\* entry-css: start\b[^*]*\*\/\n([\s\S]*?)\/\* entry-css: end \*\//g)]
  .map(match => match[1].trim());
if (!parts.length) throw new Error(`inline-entry-css: no entry-css part in ${sheet}`);
const count = word => rules.split(`/* entry-css: ${word}`).length - 1;
if (count('start') !== parts.length || count('end') !== parts.length) throw new Error(`inline-entry-css: every "entry-css: start" in ${sheet} needs its own "entry-css: end"`);
// Comments are dropped and each line break becomes one space; the rules are kept as written.
const css = parts.join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, ' ');
const html = readFileSync(page, 'utf8');
const slot = '<style data-entry-css></style>';
if (html.split(slot).length !== 2) throw new Error(`inline-entry-css: ${page} needs exactly one ${slot}`);
writeFileSync(page, html.replace(slot, () => `<style data-entry-css>${css}</style>`));
console.log(`inline-entry-css: ${css.length} bytes into ${page}`);
