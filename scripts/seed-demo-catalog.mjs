import { existsSync, linkSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDemoCatalog } from '../catalog/demo-catalog.mjs';

const catalog = fileURLToPath(new URL('../catalog/', import.meta.url));
const path = join(catalog, 'asset-catalog.sqlite');
if (!existsSync(path)) {
  const temporary = mkdtempSync(join(catalog, '.demo-'));
  const output = join(temporary, 'catalog.sqlite');
  try {
    createDemoCatalog(output);
    try {
      linkSync(output, path);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
