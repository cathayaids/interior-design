// Run catalog:generate for the intended catalogue first. The output is a reviewable pair
// in a fresh staging directory; a failed bake never changes either published file.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const port = await new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  if (process.env.CATALOG_ASSET_ORIGIN) {
    const origin = new URL(process.env.CATALOG_ASSET_ORIGIN).origin;
    await page.route('**/api/catalog-asset*', route => {
      const url = new URL(route.request().url());
      return route.continue({ url: origin + url.pathname + url.search });
    });
  }
  page.on('pageerror', e => console.error('page:', e.message));
  await page.goto(`http://127.0.0.1:${port}/prototype/fast-route/tools/bake-library.html`);
  await page.waitForFunction(() => window.ready);
  const { image, failed, ...atlas } = await page.evaluate(() => window.bake());
  if (failed.length || !Object.keys(atlas.items).length) throw new Error('Incomplete bake: ' + JSON.stringify(failed));
  if (!image.startsWith('data:image/webp;base64,')) throw new Error('Browser did not encode the atlas as WebP');
  const bytes = Buffer.from(image.split(',')[1], 'base64');
  const atlasSha256 = createHash('sha256').update(bytes).digest('hex');
  const ops = [{ op: 'update', table: 'catalog_setting', key: { key: 'libraryAtlas' },
    values: { value_json: { ...atlas, atlasSha256 } } }];
  const out = await mkdtemp(join(tmpdir(), 'library-bake-'));
  await writeFile(join(out, atlas.atlas), bytes);
  await writeFile(join(out, 'changeset.json'), JSON.stringify(ops, null, 2) + '\n');
  console.log(`Baked ${Object.keys(atlas.items).length} models. Submit the WebP and changeset.json together from ${out}`);
} finally {
  try { await browser?.close(); } finally { server.kill(); }
}
