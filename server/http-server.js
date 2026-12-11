// Shared Node HTTP adapter; api/*.js remain standalone Vercel handlers.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export function createAppServer({ root = resolve('dist'), apiDir = resolve('api'), health = null,
  prepareRequest = null, apiAccess = null, maxBodyBytes = Infinity } = {}) {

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
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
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
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > maxBodyBytes) { res.statusCode = 413; return res.end('{"error":"too_large"}'); }
      chunks.push(chunk);
    }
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

  return createServer(async (req, res) => {
    try {
      const url = requestUrl(req.url ?? '');
      let path = null;
      try { path = url && decodeURIComponent(url.pathname); } catch { /* malformed %-escape */ }
      const apiPath = (path ?? url?.pathname ?? '').replace(/^\/+/, '/');
      if (apiAccess && (apiPath === '/api' || apiPath.startsWith('/api/')) && apiAccess(req, res, apiPath)) return;
      if (path === null) { res.statusCode = 400; return res.end(); }
      if (health && path === '/health') return health(req, res);
      if (prepareRequest) prepareRequest(req);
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

}
