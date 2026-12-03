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
import { existsSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dailyBucket, setQuotaBackend } from '../server/design-quota.js';
import { fileBackend, setAiLogBackend } from '../server/ai-log.js';
import { assertCatalogConfig } from '../server/catalog-db.js';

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
assertCatalogConfig();   // AD-071: refuse to start on a wrong catalogue setting (e.g. 5181 pointed at prod/)
const apiDir = resolve('api');
// AD-073: the same /api rewrites as vercel.json (several public routes served by one function), so both serve the
// same paths. A trailing slash on an /api path is accepted, as on Vercel (trailingSlash: true).
const vercelJson = new URL('../vercel.json', import.meta.url);
const apiRewrites = (existsSync(vercelJson) ? JSON.parse(readFileSync(vercelJson, 'utf8')).rewrites ?? [] : []).filter((r) => r.source.startsWith('/api/'));
function rewriteApi(req, url) {
  const path = url.pathname.replace(/\/+$/, '');
  const rule = apiRewrites.find((r) => r.source.replace(/\/+$/, '') === path);
  if (!rule) return path.slice(5);
  const dest = new URL(rule.destination, url);
  // Keep every client parameter, repeated ones too (a route may reject a repeat), except ones the rewrite itself sets.
  const own = new Set(dest.searchParams.keys());
  for (const [k, v] of url.searchParams) if (!own.has(k)) dest.searchParams.append(k, v);
  req.url = `${dest.pathname}${dest.search}`;
  return dest.pathname.slice(5);
}
const port = process.env.PORT === '0' ? 0 : Number(process.env.PORT) || 5182;
const host = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

async function api(req, res, name) {
  if (!/^[a-z0-9-]+$/.test(name)) { res.statusCode = 404; return res.end(); }
  // Only a missing route file is a 404. A route that exists but fails to load (a broken import, a syntax error) is a
  // server fault: log it and answer 500, so it does not look like the route is not there.
  const file = join(apiDir, `${name}.js`);
  if (!(await stat(file).catch(() => null))?.isFile()) { res.statusCode = 404; return res.end(); }
  let route;
  try { route = await import(pathToFileURL(file).href); }
  catch (error) {
    console.error(`api/${name}.js failed to load:`, error);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    return res.end('{"error":{"code":"internal","message":"伺服器錯誤。"}}');
  }
  if (route.readsRequestBody) return await route.default(req, res);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  try { req.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined; }
  catch { res.statusCode = 400; return res.end('{"error":"failed"}'); }
  await route.default(req, res);
}

/**
 * The request path as a URL. A path is never read as a host: `new URL('//x', base)` would make "x" the host, and
 * `//` alone, or a missing or odd Host header, made it throw outside any handler and stopped the server (AD-079).
 * Returns null for a request target that is not a URL.
 */
function requestUrl(target) {
  try { return target.startsWith('/') ? new URL(`http://dev-server${target}`) : new URL(target); }
  catch { return null; }
}

const server = createServer(async (req, res) => {
  try {
    const url = requestUrl(req.url ?? '');
    let path = null;
    try { path = url && decodeURIComponent(url.pathname); } catch { /* malformed %-escape */ }
    if (path === null) { res.statusCode = 400; return res.end(); }
    if (url.pathname.startsWith('/api/')) return await api(req, res, rewriteApi(req, url));
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) { res.statusCode = 403; return res.end(); }
    if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.setHeader('content-type', TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream');
    res.end(body);
  } catch (error) {
    res.statusCode = error?.code === 'ENOENT' ? 404 : 500;
    res.end();
  }
});

server.listen(port, host, () => {
  // Never print a key: only whether one is set.
  const p = process.env.EDIT_AI_PROVIDER || 'openrouter';
  const keyed = (name) => (process.env[name] ? 'key set' : `no ${name}`);
  const provider = p === 'ollama' ? `ollama ${process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b'}${process.env.OLLAMA_FAST_MODEL ? ` (fast: ${process.env.OLLAMA_FAST_MODEL})` : ''}`
    : p === 'openrouter' ? `openrouter ${process.env.EDIT_AI_MODEL || 'openai/gpt-6.1-terra'} (${keyed('OPENROUTER_API_KEY')}, daily limit ${process.env.EDIT_AI_DAILY_LIMIT || 200}, local count)`
    : p === 'openai' ? `openai (${keyed('OPENAI_API_KEY')})` : p === 'anthropic' ? `anthropic (${keyed('ANTHROPIC_API_KEY')})` : `unknown provider ${p}`;
  const live = process.env.EDIT_AI_LIVE === '1';
  console.log(`dev server http://${host}:${server.address().port}/  AI: ${provider}, EDIT_AI_LIVE=${live ? 'on (editor default: rules first, then the model)' : 'off (editor: rules only)'}, log: ${aiLogDir}`);
});
