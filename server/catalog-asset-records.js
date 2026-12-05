// Static render data for the editor and the standalone style studio. Paths to packaged GLBs
// are usable only for the exact bytes the catalogue references. Other revisions use the API.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { modelUrl } from './catalog-document.js';
import { mmToM } from '../prototype/fast-route/lib/units.js';

const measured = JSON.parse(readFileSync(new URL('../catalog/measured-assets.json', import.meta.url))).assets;
const packaged = new Map(measured.map(a => [a.id, a]));

export function renderAssetRecords(db, atlas) {
  const models = {}, trials = {}, assets = new Map();
  for (const a of db.prepare("SELECT * FROM asset WHERE kind IN ('model','procedural') ORDER BY id").all()) {
    const local = packaged.get(a.id);
    const baked = atlas.items[a.id.slice('asset:'.length)];
    let file = null;
    if (a.kind === 'procedural') file = a.source_id;
    else if (local?.sha256 && local.sha256 === a.file_sha256) file = basename(local.file);
    if (!file && !a.file) continue;
    const fit = JSON.parse(a.fit_json) ?? {};
    const record = {
      file: file ?? a.file,
      ...(!file && { url: modelUrl(a.file) }),
      ...JSON.parse(a.transform_json),
      ...(fit.maxW_mm != null && { maxW: mmToM(fit.maxW_mm) }),
      ...(fit.maxH_mm != null && { maxH: mmToM(fit.maxH_mm) }),
      ...(a.tint_json && { tint: JSON.parse(a.tint_json) }),
      ...(a.place_on && { at: a.place_on }),
      ...(baked && { slot: baked.slot }),
      ...(baked?.name && { name: baked.name }),
    };
    assets.set(a.id, record);
    if (baked || file?.startsWith('proc:')) models[a.id.slice('asset:'.length)] = record;
  }
  // A product (placed by productId, e.g. the trial products) is a furniture item that has an offer. Any other item
  // added through a change set is neither a product nor a library model until it is given one of those.
  const items = db.prepare(`SELECT id, kind, asset_id, json_extract(data_json, '$.slot') AS slot,
      EXISTS (SELECT 1 FROM offer WHERE offer.item_id = item.id) AS offered
    FROM item WHERE kind IN ('furniture','part-model') AND asset_id IS NOT NULL ORDER BY id`).all();
  for (const { id, kind, asset_id, slot, offered } of items) {
    const record = assets.get(asset_id);
    if (!record) continue;
    if (id.startsWith('lib:')) models[id.slice(4)] = slot ? { ...record, slot } : record;
    else if (kind === 'part-model') models[asset_id.slice('asset:'.length)] = record;
    else if (offered) trials[id] = record;
  }
  for (const key of Object.keys(atlas.items)) {
    if (!models[key]) throw new Error(`libraryAtlas item ${key} has no model asset`);
  }
  return { models, trials, atlas };
}

export const assetModule = records => Object.entries(records)
  .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};\n`).join('');
