// Bake the furniture library's thumbnails and sizes from the style studio's GLBs.
//   node prototype/fast-route/tools/bake-library.mjs        (from the repo root; needs playwright)
// Writes prototype/fast-route/assets/library/{library.json, library-thumbs.webp}. Re-run when catalog MODELS change.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = fileURLToPath(new URL('../assets/library/', import.meta.url));
const port = await new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 600));
  const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(`http://127.0.0.1:${port}/prototype/fast-route/tools/bake-library.html`);
  await page.waitForFunction(() => window.ready);
  const result = await page.evaluate(() => window.bake());
  await browser.close();
  await mkdir(out, { recursive: true });
  const { image, failed, ...data } = result;
  await writeFile(out + 'library-thumbs.webp', Buffer.from(image.split(',')[1], 'base64'));
  await writeFile(out + 'library.json', JSON.stringify(data, null, 1) + '\n');
  console.log(`baked ${Object.keys(data.items).length} models into ${data.cols}×${data.rows} cells of ${data.cell}px`);
  if (failed.length) { console.error('failed:', failed); process.exitCode = 1; }
} finally {
  server.kill();
}
