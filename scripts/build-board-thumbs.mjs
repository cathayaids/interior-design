#!/usr/bin/env node
// The 挑風格 wall's material boards (style-specs.js materialBoard): a 256 px copy of each style's finish textures, so a
// board tile (about 70–120 px on screen) does not load the 512 px texture the 3D room uses.
//   node scripts/build-board-thumbs.mjs
// Writes prototype/fast-route/assets/tex/<palette>-<role>/thumb.webp next to diff.jpg. Run again after
// scripts/build-finish-textures.mjs.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STYLE_CATEGORIES } from '../prototype/fast-route/lib/style-cases.js';
import { BOARD_ROLES } from '../prototype/fast-route/lib/style-specs.js';
import { paletteFor } from '../prototype/fast-route/lib/style-palettes.js';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const tex = fileURLToPath(new URL('../prototype/fast-route/assets/tex/', import.meta.url));
for (const {index} of STYLE_CATEGORIES) {
  const {key} = paletteFor(index);
  for (const role of BOARD_ROLES) {
    const dir = join(tex, `${key}-${role}`);
    await sharp(join(dir, 'diff.jpg')).resize({width:256}).webp({quality:72, effort:6}).toFile(join(dir, 'thumb.webp'));
  }
}
console.log('board thumbs:', STYLE_CATEGORIES.length * BOARD_ROLES.length);
