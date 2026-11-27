import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { seedQuoteDb } from './quote-pilot.mjs';

export function createDemoCatalog(path) {
  const assets = JSON.parse(readFileSync(new URL('mock-wall-assets.json', import.meta.url), 'utf8'));
  seedQuoteDb(path);
  const db = new DatabaseSync(path);
  try {
    db.exec(readFileSync(new URL('style-sets.sql', import.meta.url), 'utf8'));
    db.exec(`
      BEGIN;
      CREATE TABLE public_asset (
        id TEXT PRIMARY KEY, name TEXT, category TEXT, source_url TEXT, preview_url TEXT,
        file_index_url TEXT, license TEXT, version_ref TEXT, repeat_x_mm REAL,
        repeat_y_mm REAL, kind TEXT, review_state TEXT
      ) STRICT;
      CREATE TABLE public_asset_tag (
        asset_id TEXT REFERENCES public_asset(id), tag TEXT, PRIMARY KEY (asset_id, tag)
      ) STRICT;
      CREATE TABLE public_asset_surface (
        asset_id TEXT REFERENCES public_asset(id), surface TEXT, PRIMARY KEY (asset_id, surface)
      ) STRICT;
    `);
    const assetRow = db.prepare("INSERT INTO public_asset VALUES (?,?,?,?,?,?,?,?,?,?,'material','source_indexed')");
    const tagRow = db.prepare('INSERT INTO public_asset_tag VALUES (?,?)');
    const surfaceRow = db.prepare("INSERT INTO public_asset_surface VALUES (?,'wall')");
    for (const asset of assets) {
      assetRow.run(asset.id, asset.name, asset.category, asset.source_url, asset.preview_url,
        asset.file_index_url, asset.license, asset.version_ref, asset.repeat_x_mm, asset.repeat_y_mm);
      surfaceRow.run(asset.id);
      for (const tag of asset.tags) tagRow.run(asset.id, tag);
    }
    db.exec('COMMIT');
  } finally {
    db.close();
  }
}
