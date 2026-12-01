// The local API uses the same catalogue inputs as the editor.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

let catalog;
export function projectCatalog() {
  if (catalog) return catalog;
  const script = readFileSync(new URL('../docs/proposal/product-design/prototype/catalog.js', import.meta.url));
  const library = readFileSync(new URL('../prototype/fast-route/assets/library/library.json', import.meta.url));
  const window = {};
  runInNewContext(script.toString('utf8'), { window });
  catalog = {
    version: createHash('sha256').update(script).update(library).digest('hex').slice(0, 12),
    furnitureIds: new Set(Object.values(window.HB_CATALOG.FURN).map(({ k }) => `lib:${k}`)),
    styles: window.HB_CATALOG,                       // for setCatalog in the room-edit route
    measured: JSON.parse(library.toString('utf8')).items ?? {},
  };
  return catalog;
}
