// Measure every 3D asset the catalogue uses, normalised as the live view shows it (AD-063).
//   node scripts/measure-assets.mjs             write catalog/measured-assets.json (whole millimetres)
//   node scripts/measure-assets.mjs --check     exit 1 when the committed file differs from a fresh measurement
//   node scripts/measure-assets.mjs --report    also print what needs a person: the CC0 index cross-check
// Assets: the editor library (catalog MODELS: 64 GLBs + 2 procedural sofas) and the 24 trial products (render-assets).
// Until the catalogue's write API exists (B2), catalog/measured-assets.json is what AD-062's import reads; afterwards
// the asset manager sends the same records through the API.
import '../prototype/fast-route/test/three-env.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { isMain } from './lib/is-main.mjs';

const root = new URL('../', import.meta.url);
const at = (p) => new URL(p, root);
const { normalisedSize, objectSize, glbJson, toleranceProblems } = await import('../prototype/fast-route/lib/asset-measure.js');
const { mToMm } = await import('../prototype/fast-route/lib/units.js');
const { loadCatalog } = await import('../prototype/fast-route/test/catalog-env.mjs');
const THREE = await import('three');
const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');

const STUDIO = 'docs/proposal/product-design/prototype/';
const OUT = 'catalog/measured-assets.json';

/** The style studio's procedural sofas (room3d.js procSofa), built from its own source so the shapes cannot drift. */
function procSofaBuilder() {
  const src = readFileSync(at(STUDIO + 'room3d.js'), 'utf8');
  const start = src.indexOf('function procSofa(kind) {'), end = src.indexOf('\n}\n', start);
  if (start < 0 || end < 0) throw new Error('room3d.js: procSofa not found');
  return new Function('THREE', 'RoundedBoxGeometry', `${src.slice(start, end + 2)}\nreturn procSofa;`)(THREE, RoundedBoxGeometry);
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const mmOrNull = (m) => (m == null ? null : mToMm(m));

export function measureAll() {
  const assets = [];
  const library = JSON.parse(readFileSync(at('prototype/fast-route/assets/library/library.json'), 'utf8')).items;
  const procSofa = procSofaBuilder();
  for (const [key, cfg] of Object.entries(loadCatalog().cat.MODELS).sort(([a], [b]) => a.localeCompare(b))) {
    const base = {
      id: `asset:${key}`, key, origin: 'library',
      transform: { rotY: cfg.rotY ?? 0, scale: cfg.scale ?? 1 },
      fit: { maxW_mm: mmOrNull(cfg.maxW), maxH_mm: mmOrNull(cfg.maxH) },
      tint: cfg.tint ?? null, placeOn: cfg.at ?? null, slot: cfg.slot ?? null,
    };
    const lib = library[key];
    const recorded = lib ? { w_mm: mToMm(lib.sx), d_mm: mToMm(lib.sz), h_mm: mToMm(lib.sy), from: 'library.json' } : null;
    if (cfg.file.startsWith('proc:')) {
      const { bboxMm } = objectSize(procSofa(cfg.file.slice(5)));
      assets.push({ ...base, kind: 'procedural', file: cfg.file, sha256: null, bytes: null, bbox: { w_mm: bboxMm.w, d_mm: bboxMm.d, h_mm: bboxMm.h }, bboxSource: 'measured-procedural', recorded });
      continue;
    }
    const path = STUDIO + 'models/' + cfg.file, bytes = readFileSync(at(path));
    const { bboxMm } = normalisedSize(glbJson(bytes), cfg);
    assets.push({ ...base, kind: 'model', file: path, sha256: sha256(bytes), bytes: bytes.length, bbox: { w_mm: bboxMm.w, d_mm: bboxMm.d, h_mm: bboxMm.h }, bboxSource: 'measured-normalised', recorded });
  }
  const products = JSON.parse(readFileSync(at('catalog/render-assets.json'), 'utf8')).furniture;
  for (const p of [...products].sort((a, b) => a.id.localeCompare(b.id))) {
    const path = 'prototype/fast-route/assets/' + p.model, bytes = readFileSync(at(path));
    const { bboxMm } = normalisedSize(glbJson(bytes), {});
    assets.push({ id: `asset:${p.id}`, key: p.id, origin: 'trial', kind: 'model', file: path, sha256: sha256(bytes), bytes: bytes.length,
      transform: { rotY: 0, scale: 1 }, fit: { maxW_mm: null, maxH_mm: null }, tint: null, placeOn: null, slot: p.category,
      bbox: { w_mm: bboxMm.w, d_mm: bboxMm.d, h_mm: bboxMm.h }, bboxSource: 'measured-normalised',
      recorded: { w_mm: p.width_mm, d_mm: p.depth_mm, h_mm: p.height_mm, from: 'render-assets.json' } });
  }
  return {
    schema: 'measured-assets/1', units: 'mm',
    convention: 'normalised model: metres in the scene, +y up, front facing +z, footprint centred on the origin, base at y = 0; bbox w along x, d along z, h along y',
    generatedBy: 'node scripts/measure-assets.mjs',
    assets,
  };
}

/** Recorded sizes (library.json, render-assets.json) against the measured bbox: the CI tolerance check on today's data. */
export function toleranceReport(data) {
  return data.assets.filter((a) => a.recorded).map((a) => ({ id: a.id, problems: toleranceProblems(
    { w: a.recorded.w_mm, d: a.recorded.d_mm, h: a.recorded.h_mm }, { w: a.bbox.w_mm, d: a.bbox.d_mm, h: a.bbox.h_mm }, 'require') }))
    .filter((r) => r.problems.length);
}

/** What needs a person: library assets with no recorded size, and the CC0 index against the files we actually have. */
async function report(data) {
  const lines = ['# AD-063 measurement report', ''];
  const unrecorded = data.assets.filter((a) => !a.recorded);
  lines.push(`Measured ${data.assets.length} assets (${data.assets.filter((a) => a.kind === 'procedural').length} procedural).`);
  if (unrecorded.length) lines.push(`No size recorded anywhere yet (bbox is the only size): ${unrecorded.map((a) => `${a.id} ${a.bbox.w_mm}×${a.bbox.d_mm}×${a.bbox.h_mm}`).join('; ')}`);
  const tol = toleranceReport(data);
  lines.push(tol.length ? `Tolerance problems: ${JSON.stringify(tol)}` : 'Tolerance (strict ±10 mm): every recorded size matches its bbox.');

  const snapshot = 'catalog/snapshots/asset-catalog-20261126.sqlite';
  if (!existsSync(at(snapshot))) return lines.join('\n');
  const credits = readFileSync(at(STUDIO + 'models/CREDITS.md'), 'utf8');
  const source = Object.fromEntries([...credits.matchAll(/^\| `([^`]+\.glb)` \| \[[^\]]*\]\(https:\/\/polyhaven\.com\/a\/([^)]+)\)/gm)].map((m) => [m[1], m[2]]));
  const { DatabaseSync } = await import('node:sqlite');   // only here: CI's Node may lack it
  const db = new DatabaseSync(at(snapshot).pathname, { readOnly: true });
  const row = db.prepare("SELECT bounds_x_mm x, bounds_y_mm y, bounds_z_mm z FROM public_asset WHERE source = 'polyhaven' AND lower(source_id) = lower(?)");
  lines.push('', '## CC0 index (bounds_*_mm) against the GLB we ship (raw, before rotY / scale)', '',
    'Index read as Blender axes: x = width, y = depth, z = height. "swap" = width and depth exchanged.', '',
    '| file | Poly Haven id | index x / y / z mm | ours w / d / h mm | verdict |', '|---|---|---|---|---|');
  const seen = new Set();
  for (const a of data.assets.filter((x) => x.kind === 'model' && x.origin === 'library')) {
    const file = a.file.split('/').pop(), id = source[file];
    if (!id || seen.has(file)) continue;
    seen.add(file);
    const r = row.get(id);
    const ours = normalisedSize(glbJson(readFileSync(at(a.file))), {}).raw, o = [ours.x, ours.z, ours.y].map((v) => Math.round(v * 1000));
    if (!r) { lines.push(`| ${file} | ${id} | not in index | ${o.join(' / ')} | — |`); continue; }
    const ix = [r.x, r.y, r.z].map(Math.round), near = (p, q) => Math.abs(p - q) <= Math.max(10, 0.02 * q);
    const verdict = near(o[0], ix[0]) && near(o[1], ix[1]) && near(o[2], ix[2]) ? 'match'
      : near(o[0], ix[1]) && near(o[1], ix[0]) && near(o[2], ix[2]) ? 'swap (width ↔ depth)'
      : near(o[2], ix[2]) ? 'height matches, footprint differs' : 'differs';
    lines.push(`| ${file} | ${id} | ${ix.join(' / ')} | ${o.join(' / ')} | ${verdict} |`);
  }
  const odd = db.prepare(`SELECT id, round(bounds_x_mm) x, round(bounds_y_mm) y, round(bounds_z_mm) z FROM public_asset
    WHERE kind = 'model' AND category LIKE 'Furniture%' AND (max(bounds_x_mm, bounds_y_mm) > 3000 OR bounds_z_mm > 2600) ORDER BY id`).all();
  lines.push('', '## Index sizes a person must check before use (furniture wider than 3 m or taller than 2.6 m)', '',
    ...odd.map((r) => `- ${r.id}: ${r.x} × ${r.y} × ${r.z} mm (x / y / z)`));
  db.close();
  return lines.join('\n');
}

if (isMain(import.meta.url)) {
  const data = measureAll(), text = JSON.stringify(data, null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const now = existsSync(at(OUT)) ? readFileSync(at(OUT), 'utf8') : '';
    if (now !== text) { console.error(`${OUT} is out of date: run node scripts/measure-assets.mjs`); process.exitCode = 1; }
    else console.log(`${OUT} is up to date (${data.assets.length} assets)`);
  } else {
    writeFileSync(at(OUT), text);
    console.log(`wrote ${OUT}: ${data.assets.length} assets`);
  }
  if (process.argv.includes('--report')) console.log('\n' + await report(data));
}
