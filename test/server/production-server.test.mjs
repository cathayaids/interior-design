import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { sqliteQuota } from '../../server/sqlite-quota.js';

const repo = resolve('.');
async function start(script, cwd, extra = {}) {
  const child = spawn(process.execPath, [resolve(repo, script)], {
    cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', HOST: '127.0.0.1',
      CATALOG_DB_PATH: resolve('catalog/test-catalog.sqlite'), QUOTA_DB_PATH: join(cwd, 'quota.sqlite'), ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let output = '';
  child.stderr.on('data', b => { output += b; });
  const base = await new Promise((ok, fail) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); fail(new Error('Startup timeout: ' + output)); }, 10000);
    child.stdout.on('data', b => {
      output += b;
      const m = output.match(/(?:production|dev) server (http:\/\/127\.0\.0\.1:\d+)/);
      if (m) { clearTimeout(timer); ok(m[1]); }
    });
    child.once('close', () => { clearTimeout(timer); fail(new Error('Startup failed: ' + output)); });
  });
  return { child, closed, base, stop: async () => { child.kill('SIGTERM'); await closed; } };
}

// Every current public route, including aliases, is checked without paid providers or a shared database.
test('production and development preserve every API route and rewrite response', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'production-parity-'));
  const dev = await start('scripts/dev-server.mjs', repo, { EDIT_AI_LOG_DIR: join(dir, 'logs') });
  let prod;
  try {
    prod = await start('scripts/start-server.mjs', repo, { QUOTA_DB_PATH: join(dir, 'quota.sqlite') });
    const config = JSON.parse(await readFile('vercel.json', 'utf8'));
    const paths = new Set((await readdir('api')).filter(f => f.endsWith('.js')).map(f => '/api/' + f.slice(0, -3)));
    for (const r of config.rewrites.filter(r => r.source.startsWith('/api/'))) paths.add(r.source);
    for (const path of paths) {
      for (const method of ['GET', 'OPTIONS', 'POST', 'POST_JSON']) {
        const options = { method: method === 'POST_JSON' ? 'POST' : method, ...(['POST','POST_JSON'].includes(method) ? { body: method === 'POST' ? '{' : '{}', headers: { 'content-type': 'application/json' } } : {}) };
        const [a,b] = await Promise.all([fetch(dev.base+path, options), fetch(prod.base+path, options)]);
        assert.equal(b.status, a.status, `${method} ${path}`);
        assert.equal(await b.text(), await a.text(), `${method} ${path} body`);
        for (const header of ['content-type','allow','access-control-allow-methods']) assert.equal(b.headers.get(header), a.headers.get(header), `${path} ${header}`);
      }
    }
    for (const path of ['/api/catalog-document?resource=asset&x=1&x=2', '/api/room-history?projectId=a&projectId=b', '/api/missing']) {
      const [a,b] = await Promise.all([fetch(dev.base+path), fetch(prod.base+path)]);
      assert.equal(b.status,a.status,path); assert.equal(await b.text(),await a.text(),path);
    }
    assert.deepEqual(await (await fetch(prod.base+'/api/ai-status')).json(), { live: false, projects: false });
    assert.deepEqual(await (await fetch(prod.base+'/health')).json(), { ok: true });
  } finally { await dev.stop(); await prod?.stop(); await rm(dir,{recursive:true,force:true}); }
});

test('SQLite quotas survive reopen, expire, reset at Taipei midnight and fail closed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'durable-quota-'));
  let at = Date.parse('2026-12-04T15:59:59Z'), q;
  try {
    q = sqliteQuota(join(dir,'q.sqlite'),{now:()=>at});
    assert.deepEqual(q.reserve('hour',2,3600),{state:'allowed',used:1});
    q.close(); q = sqliteQuota(join(dir,'q.sqlite'),{now:()=>at});
    assert.deepEqual(q.reserve('hour',2,3600),{state:'allowed',used:2});
    assert.equal(q.reserve('hour',2,3600).state,'limited');
    assert.equal(q.reserve('day',1,86400,{calendarDay:true}).state,'allowed');
    assert.equal(q.reserve('day',1,86400,{calendarDay:true}).state,'limited');
    at += 1000;
    assert.equal(q.reserve('day',1,86400,{calendarDay:true}).state,'allowed');
    assert.equal(q.reserve('hour',2,3600).state,'limited');
    at += 3600000;
    assert.deepEqual(q.reserve('hour',2,3600),{state:'allowed',used:1});
    assert.equal(q.reserve('bad',0).state,'unavailable');
    q.close(); assert.equal(q.reserve('closed',1).state,'unavailable'); q = null;
  } finally { q?.close(); await rm(dir,{recursive:true,force:true}); }
});

test('SIGTERM drains an active response, closes the listener, and keeps quota across process restart', async () => {
  const dir = await mkdtemp(join(tmpdir(),'production-drain-'));
  let app;
  try {
    await mkdir(join(dir,'api'));
    await writeFile(join(dir,'api','slow.js'), `export default async (req,res) => { res.write('started'); await new Promise(r=>setTimeout(r,200)); res.end('done'); };`);
    await writeFile(join(dir,'api','quota.js'), `import {reserveAiRequest} from ${JSON.stringify(pathToFileURL(resolve('server/design-quota.js')).href)}; export default async(req,res)=>res.end(await reserveAiRequest('restart',1));`);
    app = await start('scripts/start-server.mjs',dir);
    assert.equal(await (await fetch(app.base+'/api/quota')).text(),'allowed');
    const slow = await fetch(app.base+'/api/slow');
    app.child.kill('SIGTERM');
    assert.equal(await slow.text(),'starteddone');
    assert.equal((await app.closed)[0],0);
    await assert.rejects(fetch(app.base+'/health'));
    app = await start('scripts/start-server.mjs',dir);
    assert.equal(await (await fetch(app.base+'/api/quota')).text(),'limited');
  } finally { if (app?.child.exitCode === null) await app.stop(); await rm(dir,{recursive:true,force:true}); }
});

test('production bounds legacy JSON bodies, normalizes client identity and reports configured projects', async () => {
  const dir = await mkdtemp(join(tmpdir(),'production-config-'));
  let app;
  try {
    await mkdir(join(dir,'api'));
    await writeFile(join(dir,'api','echo.js'), `export default(req,res)=>res.end(JSON.stringify({body:req.body,ip:req.headers['x-forwarded-for']}));`);
    app=await start('scripts/start-server.mjs',dir,{MAX_BODY_BYTES:'16'});
    assert.equal((await fetch(app.base+'/api/echo',{method:'POST',body:'x'.repeat(17)})).status,413);
    const echoed=await (await fetch(app.base+'/api/echo',{method:'POST',body:'{"a":1}',headers:{'x-forwarded-for':'spoof','fly-client-ip':'spoof'}})).json();
    assert.deepEqual(echoed,{body:{a:1},ip:'127.0.0.1'});
    await app.stop();
    const database={QUOTA_DB_PATH:join(dir,'quota.sqlite'),DATABASE_URL:'postgres://invalid@127.0.0.1:1/unused'};
    app=await start('scripts/start-server.mjs',repo,database);
    assert.equal((await (await fetch(app.base+'/api/ai-status')).json()).projects,false,'DATABASE_URL alone leaves project storage off');
    await app.stop();
    app=await start('scripts/start-server.mjs',repo,{...database,PROJECT_STORAGE_ENABLED:'1'});
    assert.equal((await (await fetch(app.base+'/api/ai-status')).json()).projects,true);
  } finally { if(app?.child.exitCode===null) await app.stop(); await rm(dir,{recursive:true,force:true}); }
});

test('shutdown deadline bounds a stalled request and exits with failure', async () => {
  const dir = await mkdtemp(join(tmpdir(),'production-deadline-'));
  let app;
  try {
    await mkdir(join(dir,'api'));
    await writeFile(join(dir,'api','stalled.js'), `export default(req,res)=>{res.write('started'); return new Promise(()=>{});};`);
    app=await start('scripts/start-server.mjs',dir,{SHUTDOWN_TIMEOUT_MS:'100'});
    const response=await fetch(app.base+'/api/stalled');
    const body=response.text().then(()=>false,()=>true);
    app.child.kill('SIGTERM');
    assert.equal(await body,true);
    assert.equal((await app.closed)[0],1);
  } finally { if(app?.child.exitCode===null) await app.stop(); await rm(dir,{recursive:true,force:true}); }
});

test('startup errors distinguish invalid configuration without logging secrets', async () => {
  const dir = await mkdtemp(join(tmpdir(),'production-invalid-'));
  try {
    const blocked = join(dir,'not-a-directory');
    await writeFile(blocked,'not a directory');
    const cases = [
      [{VERCEL:'1'}, /Unset VERCEL and VERCEL_ENV/],
      [{VERCEL_ENV:'preview'}, /Unset VERCEL and VERCEL_ENV/],
      [{PORT:'invalid'}, /Invalid PORT/],
      [{QUOTA_DB_PATH:resolve('catalog/test-catalog.sqlite')}, /Quota storage must not be the catalogue/],
      [{CATALOG_DB_PATH:''}, /CATALOG_DB_PATH is required/],
      [{CATALOG_DB_PATH:join(dir,'missing.sqlite')}, /CATALOG_DB_PATH does not exist/],
      [{QUOTA_DB_PATH:join(blocked,'quota.sqlite')}, /EEXIST|ENOTDIR/],
    ];
    for (const [env,reason] of cases) {
      await assert.rejects(start('scripts/start-server.mjs',dir,{...env,OPENAI_API_KEY:'test-secret-not-for-logging'}), error => {
        assert.match(error.message,/Server startup failed/);
        assert.match(error.message,reason);
        assert.doesNotMatch(error.message,/test-secret-not-for-logging/);
        return true;
      });
    }
  } finally { await rm(dir,{recursive:true,force:true}); }
});
