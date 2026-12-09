import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { accessKeys, hasAccess } from '../../server/api-access.js';

// Deliberately public dummy credentials for tests, never deployment secrets.
const alice = 'test-alice-'.padEnd(43,'a'), bob = 'test-bob-'.padEnd(43,'b');
const digest = k => createHash('sha256').update(k).digest('hex');
const keys = JSON.stringify({alice:digest(alice),bob:digest(bob)});
const origin = 'https://preview.example.test';

async function start(extra = {}, script = 'scripts/start-server.mjs', cwd = process.cwd()) {
  const dir = await mkdtemp(join(tmpdir(),'api-access-'));
  const child = spawn(process.execPath,[resolve(script)],{cwd,env:{PATH:process.env.PATH,PORT:'0',HOST:'127.0.0.1',
    CATALOG_DB_PATH:resolve('catalog/test-catalog.sqlite'),QUOTA_DB_PATH:join(dir,'quota.sqlite'),EDIT_AI_LOG_DIR:join(dir,'logs'),
    API_ACCESS_KEYS:keys,ALLOWED_ORIGINS:origin,...extra},stdio:['ignore','pipe','pipe']});
  const closed = once(child,'close');
  let output=''; child.stderr.on('data',b=>{output+=b;});
  const base = await new Promise((ok,fail)=>{
    const timeout=setTimeout(()=>{child.kill('SIGKILL');fail(new Error('server timeout'));},10000);
    child.stdout.on('data',b=>{output+=b;const m=output.match(/(?:production|dev) server (http:\/\/127\.0\.0\.1:\d+)/);if(m){clearTimeout(timeout);ok(m[1]);}});
    child.once('close',()=>{clearTimeout(timeout);fail(new Error(output));});
  }).catch(async error=>{await closed;await rm(dir,{recursive:true,force:true});throw error;});
  return {base, output:()=>output, stop:async()=>{child.kill('SIGTERM');await closed;await rm(dir,{recursive:true,force:true});}};
}
const auth = key => ({authorization:'Bearer '+key});

async function publicPaths() {
  const paths=(await readdir('api')).filter(f=>f.endsWith('.js')).map(f=>'/api/'+f.slice(0,-3));
  for(const r of JSON.parse(await readFile('vercel.json')).rewrites) if(r.source.startsWith('/api/')) paths.push(r.source);
  return [...new Set(paths)];
}

test('hash-only settings are strict and cannot echo a malformed value into startup logs',async()=>{
  assert.equal(accessKeys(undefined),null);
  for(const value of ['', '{}','[]','null', JSON.stringify({alice}), JSON.stringify({alice:digest(alice),bob:digest(alice)}), '{"alice":"sensitive-input']) assert.throws(()=>accessKeys(value), /API_ACCESS_KEYS must be/);
  assert.equal(hasAccess({headers:auth(alice)},accessKeys(keys)),true);
  assert.equal(hasAccess({headers:auth(bob)},accessKeys(keys)),true);
  assert.equal(hasAccess({headers:auth('wrong'.padEnd(43,'x'))},accessKeys(keys)),false);
  await assert.rejects(start({API_ACCESS_KEYS:'{"alice":"sensitive-input'}),error=>{
    assert.match(error.message,/API_ACCESS_KEYS must be/);assert.doesNotMatch(error.message,/sensitive-input/);return true;
  });
});

test('every API, alias, trailing slash and nonexistent route rejects missing/wrong keys identically before reading bodies',async()=>{
  const app=await start();
  try {
    let expected;
    for(const path of [...await publicPaths(),'/api/unknown','/api','/api/catalog/', '/api%2fcatalog','//api/catalog','/api/%E0%A4%A']) {
      for(const method of ['GET','POST','OPTIONS']) {
        for(const authorization of [undefined,'Bearer wrong', 'Bearer '+ 'wrong'.padEnd(43,'z')]) {
          const r=await fetch(app.base+path,{method,headers:{...(authorization?{authorization}:{}),origin},...(method==='POST'?{body:'not JSON'}:{})});
          assert.equal(r.status,401,method+' '+path);
          assert.equal(r.headers.get('www-authenticate'),'Bearer');
          assert.equal(r.headers.get('access-control-allow-origin'),origin);
          assert.equal(r.headers.get('cache-control'),'private, no-store');
          const body=await r.text();expected??=body;assert.equal(body,expected);
        }
      }
    }
    assert.equal((await fetch(app.base+'/health')).status,200);
    assert.doesNotMatch(app.output(),new RegExp(alice+'|'+bob));
  } finally { await app.stop(); }
});

test('valid keys read the catalogue and model, enforce origin allowlists and private caching even on 304',async()=>{
  const app=await start();
  try {
    const headers={...auth(alice),origin};
    const info=await fetch(app.base+'/api/catalog',{headers});assert.equal(info.status,200);assert.equal((await info.json()).revision,'r5');
    const response=await fetch(app.base+'/api/catalog-document',{headers});
    const doc=await response.json();assert.equal(doc.revision,'r5');
    assert.equal(response.headers.get('access-control-allow-origin'),origin);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    assert.match(response.headers.get('vary'),/Origin/);assert.match(response.headers.get('vary'),/Authorization/);
    const model=doc.assets.find(a=>a.kind==='model'&&a.file);
    assert.ok(model);
    const file=await fetch(app.base+model.file,{headers:auth(bob)});assert.equal(file.status,200);
    assert.equal(file.headers.get('access-control-allow-origin'),null);
    assert.equal(file.headers.get('cache-control'),'private, no-store');assert.ok((await file.arrayBuffer()).byteLength>0);
    const browserFile=await fetch(app.base+model.file,{headers});
    assert.equal(browserFile.status,200);assert.equal(browserFile.headers.get('access-control-allow-origin'),origin);await browserFile.arrayBuffer();
    const cached=await fetch(app.base+'/api/catalog-document',{headers:{...headers,'if-none-match':response.headers.get('etag')}});
    assert.equal(cached.status,304);assert.equal(cached.headers.get('access-control-allow-origin'),origin);
    assert.equal(cached.headers.get('cache-control'),'private, no-store');
    const denied=await fetch(app.base+'/api/catalog',{headers:{...auth(alice),origin:'https://unlisted.example.test'}});
    assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-origin'),null);
    const other=await fetch(app.base+'/api/ai-status',{headers});assert.equal(other.status,200);assert.equal(other.headers.get('access-control-allow-origin'),origin);
    assert.doesNotMatch(app.output(),new RegExp(alice+'|'+bob));
  } finally { await app.stop(); }
});

test('allowed Authorization CORS preflights need no key, but grant no access to actual requests',async()=>{
  const app=await start();
  try {
    for(const path of [...await publicPaths(),'/api/unknown']) {
      const r=await fetch(app.base+path,{method:'OPTIONS',headers:{origin,'access-control-request-method':'GET','access-control-request-headers':'Authorization, If-None-Match'}});
      assert.equal(r.status,204,path);assert.equal(await r.text(),'');
      assert.equal(r.headers.get('access-control-allow-origin'),origin);
      assert.match(r.headers.get('access-control-allow-headers'),/authorization/i);
      assert.equal((await fetch(app.base+path,{headers:{origin}})).status,401);
    }
    for(const headers of [
      {origin:'https://not-listed.test','access-control-request-method':'GET','access-control-request-headers':'Authorization'},
      {origin,'access-control-request-method':'CONNECT','access-control-request-headers':'Authorization'},
      {origin,'access-control-request-method':'POST','access-control-request-headers':'Authorization, X-Unknown'},
      {origin,'access-control-request-method':'GET','access-control-request-headers':'If-None-Match'},
    ]) assert.equal((await fetch(app.base+'/api/catalog',{method:'OPTIONS',headers})).status,403);
  } finally { await app.stop(); }
});

test('removing one hash and restarting revokes only that person',async()=>{
  const app=await start({API_ACCESS_KEYS:JSON.stringify({bob:digest(bob)})});
  try {
    assert.equal((await fetch(app.base+'/api/catalog',{headers:auth(alice)})).status,401);
    assert.equal((await fetch(app.base+'/api/catalog',{headers:auth(bob)})).status,200);
  } finally { await app.stop(); }
});

test('unset gate preserves public catalogue CORS/caching and dev entry never installs the gate',async()=>{
  const app=await start({API_ACCESS_KEYS:undefined});
  const dev=await start({},'scripts/dev-server.mjs');
  try {
    for(const server of [app,dev]) {
      const r=await fetch(server.base+'/api/catalog-document',{headers:{origin:'https://unlisted.example.test'}});
      assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),'*');assert.match(r.headers.get('cache-control'),/^public,/);
    }
  } finally { await app.stop();await dev.stop(); }
});

test('gated credentials are separated by route, never reuse any gate key, and unset mode stays untouched',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'api-inner-credentials-'));
  const owner='test-owner-'.padEnd(43,'o'), admin='test-admin-'.padEnd(43,'a');
  let app;
  try {
    await mkdir(join(dir,'api'));
    for(const route of ['projects','room-edit','photo-render','catalog-admin','echo']) {
      const expected=route==='catalog-admin'?admin:owner;
      await writeFile(join(dir,'api',route+'.js'), `export default(req,res)=>{const valid=req.headers.authorization===${JSON.stringify('Bearer '+expected)};res.statusCode=valid?200:401;res.end(JSON.stringify({valid,forwardedOwner:!!req.headers['x-project-owner-key'],forwardedAdmin:!!req.headers['x-catalog-admin-key']}));}`);
    }
    app=await start({},'scripts/start-server.mjs',dir);
    for(const route of ['projects','room-edit','room-history','photo-render','catalog-admin']) {
      const field=route==='catalog-admin'?'x-catalog-admin-key':'x-project-owner-key';
      const credential=route==='catalog-admin'?admin:owner;
      const url=app.base+'/api/'+route;
      const good=await fetch(url,{headers:{...auth(alice),[field]:credential}});
      assert.equal(good.status,200,route);assert.deepEqual(await good.json(),{valid:true,forwardedOwner:false,forwardedAdmin:false});
      assert.equal((await fetch(url,{headers:auth(alice)})).status,401,route+' no inner');
      assert.equal((await fetch(url,{headers:{...auth(alice),[field]:'wrong-inner'}})).status,401,route+' wrong inner');
      assert.equal((await fetch(url,{headers:{...auth('wrong-gate'),[field]:credential}})).status,401,route+' wrong gate');
      for(const gate of [alice,bob]) assert.equal((await fetch(url,{headers:{...auth(alice),[field]:gate}})).status,401,route+' gate is not inner');
      const preflight=await fetch(url,{method:'OPTIONS',headers:{origin,'access-control-request-method':'POST','access-control-request-headers':'Authorization, '+field}});
      assert.equal(preflight.status,204);assert.match(preflight.headers.get('access-control-allow-headers'),new RegExp(field));
    }
    assert.equal((await fetch(app.base+'/api/echo',{headers:{...auth(alice),'x-project-owner-key':owner}})).status,401,'unrelated handler never receives any credential');
    await app.stop();app=null;
    app=await start({API_ACCESS_KEYS:undefined},'scripts/start-server.mjs',dir);
    assert.equal((await fetch(app.base+'/api/projects',{headers:auth(owner)})).status,200,'ungated original Bearer unchanged');
  } finally { await app?.stop();await rm(dir,{recursive:true,force:true}); }
});

test('real catalogue admin and project handlers preserve inner authentication and reject gate-key impersonation',async t=>{
  const owner='o'.repeat(43), wrong='w'.repeat(43), admin='test-admin-'.padEnd(43,'a');
  let url;
  try { url=await resetTestDatabase(); }
  catch(error) { if(error.code!=='ECONNREFUSED')throw error;t.skip('no local disposable PostgreSQL');return; }
  const app=await start({DATABASE_URL:url,PROJECT_STORAGE_ENABLED:'1',CATALOG_ADMIN_KEYS:JSON.stringify({admin:digest(admin)})});
  try {
    const headers={...auth(alice),origin,'content-type':'application/json'};
    const created=await fetch(app.base+'/api/projects',{method:'POST',headers,body:JSON.stringify({ownerKey:owner,name:'Gate test',rooms:[{key:'living',space:'客廳',geometry:{w:5,d:4,h:2.8},state:{v:1}}]})});
    assert.equal(created.status,201,await created.clone().text());
    const id=(await created.json()).project.id;
    for(const gate of [alice,bob]) {
      const reused=await fetch(app.base+'/api/projects',{method:'POST',headers,body:JSON.stringify({ownerKey:gate,name:'Rejected reuse',rooms:[{key:'living',space:'客廳',geometry:{w:5,d:4,h:2.8},state:{v:1}}]})});
      assert.equal(reused.status,401,'gate key cannot become owner at project creation');
    }
    const path='/api/projects?id='+id;
    assert.equal((await fetch(app.base+path,{headers})).status,401,'access alone is not ownership');
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':owner}})).status,200);
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':wrong}})).status,404,'wrong owner retains original not-found policy');
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':alice}})).status,401,'access key never doubles as owner');
    const adminCall=inner=>fetch(app.base+'/api/catalog-admin',{method:'POST',headers:{...headers,...(inner?{'x-catalog-admin-key':inner}:{})},body:JSON.stringify({action:'list'})});
    assert.equal((await adminCall(admin)).status,200);
    assert.equal((await adminCall(wrong)).status,401);
    assert.equal((await adminCall()).status,401);
    assert.equal((await adminCall(bob)).status,401,'another gate key is not an admin key');
    assert.doesNotMatch(app.output(),new RegExp(alice+'|'+bob+'|'+owner+'|'+admin));
  } finally { await app.stop(); }
});
