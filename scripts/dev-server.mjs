// Local development server: serves the built site (dist/) and the serverless functions in api/ on one origin,
// so the editor can reach /api/edit-room. Not used in production (Vercel serves both there).
//
//   sh scripts/build-site.sh
//   node --env-file=.env.local scripts/dev-server.mjs                       (variables in a KEY=VALUE file, see .env.example)
//   OPENROUTER_API_KEY="$(cat '<key file>')" EDIT_AI_LIVE=1 node scripts/dev-server.mjs   (a file that holds only the key)
//   EDIT_AI_LIVE=1 EDIT_AI_PROVIDER=ollama node scripts/dev-server.mjs      (local Ollama, free)
//   open http://127.0.0.1:5182/      (with a model set up, the editor uses it by default; ?ai=rules for the rules only)
//
// Each 「用說的改」 sentence is logged to EDIT_AI_LOG_DIR (default .data/ai-log, git-ignored): daily JSONL files with the
// sentence, its kind, outcome, reasons, latency and cost, deleted after 30 days. `node scripts/ai-log-report.mjs` sums it up.
//
// PORT (default 5182) and HOST (default 127.0.0.1) can be changed. Nothing paid is called unless you set a key yourself.
// The daily AI quota is counted in memory here (same limits as production); on Vercel it is the shared Redis counter.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dailyBucket, setQuotaBackend } from '../server/design-quota.js';
import { fileBackend, setAiLogBackend } from '../server/ai-log.js';

// Local daily quota: the same limits as the shared Redis counter (server/design-quota.js), kept in this process only
// (a restart starts at zero). Calendar-day counters (the AI edit one) are filed by Taiwan date like their Redis keys, so
// they reset at 00:00 Taiwan.
const used = new Map();
setQuotaBackend((key, limit, windowSeconds = 86400, options = {}) => {
  const k = `${dailyBucket(options) ?? Math.floor(Date.now() / 1000 / windowSeconds)}:${key}`;
  if ((used.get(k) ?? 0) >= limit) return 'limited';
  used.set(k, (used.get(k) ?? 0) + 1);
  return { state: 'allowed', used: used.get(k) };   // the count lets server/ai-alerts.js alert at 80 % locally too
});

const aiLogDir = resolve(process.env.EDIT_AI_LOG_DIR || '.data/ai-log');
setAiLogBackend(fileBackend(aiLogDir));

const root = resolve('dist');
const apiDir = resolve('api');
const port = Number(process.env.PORT) || 5182;
const host = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm' };

function sendVideo(req, res, body) {
  res.setHeader('Accept-Ranges', 'bytes');
  if (!req.headers.range) {
    res.setHeader('Content-Length', body.length);
    return res.end(body);
  }
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range) ?? [];
  const begin = first ? Number(first) : Math.max(0, body.length - Number(last));
  const end = first && last ? Math.min(Number(last), body.length - 1) : body.length - 1;
  if (begin > end || !(first || last)) {
    res.writeHead(416, {'Content-Range':`bytes */${body.length}`});
    return res.end();
  }
  res.writeHead(206, {
    'Content-Length': end - begin + 1,
    'Content-Range': `bytes ${begin}-${end}/${body.length}`,
  });
  return res.end(body.subarray(begin, end + 1));
}

async function api(req, res, name) {
  if (!/^[a-z0-9-]+$/.test(name)) { res.statusCode = 404; return res.end(); }
  let handler;
  try { handler = (await import(pathToFileURL(join(apiDir, `${name}.js`)).href)).default; }
  catch { res.statusCode = 404; return res.end(); }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  try { req.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined; }
  catch { res.statusCode = 400; return res.end('{"error":"failed"}'); }
  await handler(req, res);
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname.slice(5));
    let file = normalize(join(root, decodeURIComponent(url.pathname)));
    if (file !== root && !file.startsWith(root + sep)) { res.statusCode = 403; return res.end(); }
    if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    const suffix = extname(file).toLowerCase();
    const type = TYPES[suffix] ?? 'application/octet-stream';
    res.setHeader('content-type', type);
    if (type.startsWith('video/')) sendVideo(req, res, body);
    else res.end(body);
  } catch (error) {
    res.statusCode = error?.code === 'ENOENT' ? 404 : 500;
    res.end();
  }
}).listen(port, host, () => {
  // Never print a key: only whether one is set.
  const p = process.env.EDIT_AI_PROVIDER || 'openrouter';
  const keyed = (name) => (process.env[name] ? 'key set' : `no ${name}`);
  const provider = p === 'ollama' ? `ollama ${process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b'}${process.env.OLLAMA_FAST_MODEL ? ` (fast: ${process.env.OLLAMA_FAST_MODEL})` : ''}`
    : p === 'openrouter' ? `openrouter ${process.env.EDIT_AI_MODEL || 'openai/gpt-6.1-terra'} (${keyed('OPENROUTER_API_KEY')}, daily limit ${process.env.EDIT_AI_DAILY_LIMIT || 200}, local count)`
    : p === 'openai' ? `openai (${keyed('OPENAI_API_KEY')})` : p === 'anthropic' ? `anthropic (${keyed('ANTHROPIC_API_KEY')})` : `unknown provider ${p}`;
  const live = process.env.EDIT_AI_LIVE === '1';
  console.log(`dev server http://${host}:${port}/  AI: ${provider}, EDIT_AI_LIVE=${live ? 'on (editor default: rules first, then the model)' : 'off (editor: rules only)'}, log: ${aiLogDir}`);
});
