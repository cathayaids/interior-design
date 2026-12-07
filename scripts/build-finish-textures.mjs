#!/usr/bin/env node
// Bake every finish of prototype/fast-route/lib/style-palettes.js into prototype/fast-route/assets/tex/<style>-<role>/:
// the source scan's grain and weave (its brightness relative to its own average) carried by the palette colour, so
// the texture's average colour is the palette colour and the 3D's tint stays near 1. Normal and roughness maps are
// not copied per finish: the 3D reads them from the source scan's folder (tex/<source>/), which this writes, resized,
// for a scan that lives only in the product-design prototype. Updates tex/manifest.json with each texture's average colour.
//   node scripts/build-finish-textures.mjs            bake the finishes that are missing or whose colour changed
//   node scripts/build-finish-textures.mjs --all      bake all of them again
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FINISHES } from '../prototype/fast-route/lib/style-palettes.js';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const root = fileURLToPath(new URL('..', import.meta.url));
const tex = join(root, 'prototype/fast-route/assets/tex');
// Scans already in the 3D's library, then the ones from the product-design prototype (also Poly Haven CC0).
const sourceDirs = [tex, join(root, 'docs/proposal/product-design/prototype/textures')];
const findMap = (source, map) => {
  for (const dir of sourceDirs) for (const ext of ['jpg', 'webp', 'png']) {
    const path = join(dir, source, `${map}.${ext}`);
    if (existsSync(path)) return path;
  }
  return null;
};

const toLinear = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = v => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
// How much of the scan's light and dark the finish keeps: grain stays strong on wood, softer on painted plaster.
const CONTRAST = {wood:1, veneer:1, tile:0.9, concrete:0.8, plaster:0.6, fabric:0.85, velvet:0.7, leather:0.9};

const manifestPath = join(tex, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const stampPath = join(tex, 'finishes.json');
const stamps = existsSync(stampPath) ? JSON.parse(readFileSync(stampPath, 'utf8')) : {};
const all = process.argv.includes('--all');
let baked = 0;

for (const [name, finish] of Object.entries(FINISHES)) {
  const stamp = `${finish.source}|${finish.color}`;
  const out = join(tex, name);
  if (!all && stamps[name] === stamp && existsSync(join(out, 'diff.jpg'))) continue;
  const diff = findMap(finish.source, 'diff');
  if (!diff) throw new Error(`${name}: no scan ${finish.source}`);
  mkdirSync(out, {recursive:true});
  const size = finish.kind === 'wood' || finish.kind === 'tile' || finish.kind === 'concrete' ? 1024 : 512;
  const {data, info} = await sharp(diff).resize(size, size, {fit:'cover'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const lum = new Float32Array(info.width * info.height);
  let mean = 0;
  for (let i = 0, p = 0; p < lum.length; p++, i += 3) {
    lum[p] = 0.2126 * toLinear(data[i]) + 0.7152 * toLinear(data[i + 1]) + 0.0722 * toLinear(data[i + 2]);
    mean += lum[p];
  }
  mean /= lum.length;
  const want = rgbOf(finish.color).map(toLinear), k = CONTRAST[finish.kind] ?? 1;
  const pixels = Buffer.alloc(lum.length * 3);
  const sum = [0, 0, 0];
  for (let p = 0; p < lum.length; p++) {
    const detail = Math.min(2.2, Math.max(0.25, (lum[p] / mean) ** k));
    for (let c = 0; c < 3; c++) { const v = toSrgb(want[c] * detail); pixels[p * 3 + c] = v; sum[c] += v; }
  }
  await sharp(pixels, {raw:{width:info.width, height:info.height, channels:3}}).jpeg({quality:80, mozjpeg:true}).toFile(join(out, 'diff.jpg'));
  for (const map of ['nor', 'rough']) {
    const shared = join(tex, finish.source, `${map}.jpg`), path = findMap(finish.source, map);
    // A scan already in tex/ is the shared map itself; the others are written once (again with --all).
    if (!path || path === shared || (existsSync(shared) && !all)) continue;
    mkdirSync(join(tex, finish.source), {recursive:true});
    await sharp(path).resize(512, 512, {fit:'cover'}).removeAlpha().jpeg({quality:map === 'nor' ? 82 : 70, mozjpeg:true}).toFile(shared);
  }
  manifest[name] = hex(sum.map(v => v / lum.length));
  stamps[name] = stamp;
  baked++;
}

writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
writeFileSync(stampPath, JSON.stringify(stamps, null, 1) + '\n');
console.log(`baked ${baked} of ${Object.keys(FINISHES).length} finishes`);
