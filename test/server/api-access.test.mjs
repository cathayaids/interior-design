import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { resetTestDatabase } from '../../scripts/db-test-reset.mjs';
import { accessKeys, createApiAccess, expiryInstant, hasAccess, keySummary } from '../../server/api-access.js';
import { addDays, taiwanDate } from '../../scripts/access-keys.mjs';
import { latestExpiry } from '../../server/api-access.js';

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
  const expired='test-expired-'.padEnd(43,'e');
  const app=await start({DATABASE_URL:url,PROJECT_STORAGE_ENABLED:'1',CATALOG_ADMIN_KEYS:JSON.stringify({admin:digest(admin)}),
    API_ACCESS_KEYS:JSON.stringify({alice:digest(alice),bob:digest(bob),expired:{hash:digest(expired),expires:'2020-01-01'}})});
  try {
    const headers={...auth(alice),origin,'content-type':'application/json'};
    const created=await fetch(app.base+'/api/projects',{method:'POST',headers,body:JSON.stringify({ownerKey:owner,name:'Gate test',rooms:[{key:'living',space:'客廳',geometry:{w:5,d:4,h:2.8},state:{v:1}}]})});
    assert.equal(created.status,201,await created.clone().text());
    const id=(await created.json()).project.id;
    for(const gate of [alice,bob,expired]) {
      const reused=await fetch(app.base+'/api/projects',{method:'POST',headers,body:JSON.stringify({ownerKey:gate,name:'Rejected reuse',rooms:[{key:'living',space:'客廳',geometry:{w:5,d:4,h:2.8},state:{v:1}}]})});
      assert.equal(reused.status,401,'gate key cannot become owner at project creation');
    }
    const path='/api/projects?id='+id;
    assert.equal((await fetch(app.base+path,{headers})).status,401,'access alone is not ownership');
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':owner}})).status,200);
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':wrong}})).status,404,'wrong owner retains original not-found policy');
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':alice}})).status,401,'access key never doubles as owner');
    assert.equal((await fetch(app.base+path,{headers:{...headers,'x-project-owner-key':expired}})).status,401,'nor does an expired one (AD-123)');
    const adminCall=inner=>fetch(app.base+'/api/catalog-admin',{method:'POST',headers:{...headers,...(inner?{'x-catalog-admin-key':inner}:{})},body:JSON.stringify({action:'list'})});
    assert.equal((await adminCall(admin)).status,200);
    assert.equal((await adminCall(wrong)).status,401);
    assert.equal((await adminCall()).status,401);
    assert.equal((await adminCall(bob)).status,401,'another gate key is not an admin key');
    assert.doesNotMatch(app.output(),new RegExp(alice+'|'+bob+'|'+owner+'|'+admin));
  } finally { await app.stop(); }
});

// AD-123: expiry dates on gate keys.
const carol = 'test-carol-'.padEnd(43,'c');
const today = taiwanDate();
const dated = (key, expires) => ({hash:digest(key),expires});

test('AD-123 settings accept dated and legacy entries, and refuse bad dates without echoing them',()=>{
  const parsed=accessKeys(JSON.stringify({alice:dated(alice,'2027-03-11'),bob:digest(bob)}));
  assert.deepEqual(parsed.map(({name,expires})=>({name,expires})),[{name:'alice',expires:'2027-03-11'},{name:'bob',expires:null}]);
  assert.equal(parsed[0].notAfter,Date.parse('2027-03-12T00:00:00+08:00'),'the last valid day ends at midnight Taiwan time');
  assert.equal(parsed[1].notAfter,null);
  for(const entry of [
    {hash:digest(alice)}, {expires:'2027-03-11'}, {hash:digest(alice),expires:'2027-02-30'}, {hash:digest(alice),expires:'2027-13-01'},
    {hash:digest(alice),expires:'2027-3-11'}, {hash:digest(alice),expires:'11/03/2027'}, {hash:digest(alice),expires:'2027-03-11T00:00:00Z'},
    {hash:digest(alice),expires:20270311}, {hash:digest(alice),expires:null}, {hash:digest(alice),expires:'1999-12-31'},
    {hash:'sensitive-hash',expires:'2027-03-11'}, {hash:digest(alice),expires:'2027-03-11',note:'x'}, [digest(alice)], null,
  ]) assert.throws(()=>accessKeys(JSON.stringify({alice:entry})),error=>/API_ACCESS_KEYS must be/.test(error.message)&&!/sensitive|2027|1999/.test(error.message),JSON.stringify(entry));
  assert.throws(()=>accessKeys(JSON.stringify({alice:dated(alice,'2027-03-11'),bob:digest(alice)})),/API_ACCESS_KEYS must be/,'one hash, two people');
  assert.ok(Number.isNaN(expiryInstant('2026-02-29')));assert.equal(expiryInstant('2028-02-29'),Date.parse('2028-03-01T00:00:00+08:00'));
});

test('AD-123 an expired key is refused from midnight Taiwan time, exactly like a wrong key, and still never becomes an inner credential',()=>{
  const keys=accessKeys(JSON.stringify({alice:dated(alice,'2027-03-11'),bob:digest(bob)}));
  const end=Date.parse('2027-03-12T00:00:00+08:00');
  assert.equal(hasAccess({headers:auth(alice)},keys,end-1),true,'23:59:59.999 on the last day');
  assert.equal(hasAccess({headers:auth(alice)},keys,end),false,'00:00 the next day');
  assert.equal(hasAccess({headers:auth(bob)},keys,end+3650*86400000),true,'legacy entries never expire');
  assert.equal(hasAccess({headers:auth(alice)},keys,end+86400000,{ignoreExpiry:true}),true,'ignoreExpiry still recognises an expired key');
  assert.throws(()=>accessKeys(JSON.stringify({['__proto__']:digest(alice)})),/API_ACCESS_KEYS must be/);
  assert.throws(()=>accessKeys('{"__proto__":{"hash":"'+digest(alice)+'","expires":"2027-03-11"}}'),/API_ACCESS_KEYS must be/);
  assert.deepEqual(keySummary(keys,end),{total:2,noExpiry:1,tooFar:0,expired:1,expiringSoon:0});
  assert.deepEqual(keySummary(keys,end-86400000),{total:2,noExpiry:1,tooFar:0,expired:0,expiringSoon:1});
  const bodies=[];
  let clock=end-1;
  const gate=createApiAccess({keys:JSON.stringify({alice:dated(alice,'2027-03-11'),bob:digest(bob)}),origins:[],now:()=>clock,warn:()=>{}});
  const call=(headers,path='/api/catalog')=>{
    const res={headers:{},setHeader(n,v){this.headers[n.toLowerCase()]=v;return this;},removeHeader(n){delete this.headers[n.toLowerCase()];},end(b){this.body=b;}};
    const req={method:'GET',headers:{...headers}};
    const done=gate(req,res,path);
    return {done,res,req};
  };
  assert.equal(call(auth(alice)).done,false,'valid before midnight');
  clock=end;
  for(const headers of [auth(alice),auth('wrong'.padEnd(43,'x')),{}]){const {done,res}=call(headers);assert.equal(done,true);assert.equal(res.statusCode,401);bodies.push(res.body+res.headers['www-authenticate']);}
  assert.equal(new Set(bodies).size,1,'expired, wrong and missing keys get the same answer');
  const reused=call({...auth(bob),'x-project-owner-key':alice},'/api/projects');
  assert.equal(reused.done,true);assert.equal(reused.res.statusCode,401,'an expired gate key is still refused as a project owner key');
  assert.equal(call({...auth(bob)},'/api/catalog').done,false,'other people are not affected');
});

test('AD-123 server: expired key 401 with the gate message, legacy and dated keys work, /health 200, warnings count only',async()=>{
  const setting=JSON.stringify({alice:dated(alice,addDays(today,-1)),bob:dated(bob,addDays(today,90)),carol:digest(carol)});
  const app=await start({API_ACCESS_KEYS:setting});
  try {
    const expired=await fetch(app.base+'/api/catalog',{headers:{...auth(alice),origin}});
    const wrong=await fetch(app.base+'/api/catalog',{headers:{...auth('wrong'.padEnd(43,'w')),origin}});
    assert.equal(expired.status,401);assert.equal(expired.headers.get('www-authenticate'),'Bearer');
    const body=await expired.text();
    assert.deepEqual(JSON.parse(body),{error:{code:'unauthorized',message:'API access is required.'}},'AD-107 re-prompts on exactly this body');
    assert.equal(body,await wrong.text(),'does not reveal expired versus wrong');
    assert.equal((await fetch(app.base+'/api/catalog',{headers:{...auth(bob),origin}})).status,200);
    assert.equal((await fetch(app.base+'/api/catalog',{headers:{...auth(carol),origin}})).status,200,'legacy entry still works');
    for(const [route,field] of [['projects','x-project-owner-key'],['catalog-admin','x-catalog-admin-key']]) {
      const reused=await fetch(app.base+'/api/'+route,{headers:{...auth(bob),origin,[field]:alice}});
      assert.equal(reused.status,401,route+': an expired gate key is not an inner credential');assert.equal(await reused.text(),body,'refused by the gate itself');
    }
    assert.equal((await fetch(app.base+'/health')).status,200);
    assert.match(app.output(),/1 of 3 key\(s\) have no expiry date/);
    assert.match(app.output(),/1 of 3 key\(s\) have expired/);
    for(const secret of [alice,bob,carol,digest(alice),digest(bob),digest(carol),'alice','carol']) assert.ok(!app.output().includes(secret),'log leaks '+secret.slice(0,8));
  } finally { await app.stop(); }
});

test('AD-123 server: a legacy-only setting starts with one warning; an unparseable date stops startup without echoing it',async()=>{
  const app=await start();
  try {
    assert.equal((await fetch(app.base+'/api/catalog',{headers:auth(alice)})).status,200);
    assert.match(app.output(),/2 of 2 key\(s\) have no expiry date/);
    assert.ok(!app.output().includes(digest(alice)));
  } finally { await app.stop(); }
  for(const bad of [JSON.stringify({alice:{hash:digest(alice),expires:'2027-02-30'}}),JSON.stringify({alice:{hash:digest(alice),expires:'next spring'}}),JSON.stringify({alice:{hash:digest(alice)}})]) {
    await assert.rejects(start({API_ACCESS_KEYS:bad}),error=>{
      assert.match(error.message,/Server startup failed: API_ACCESS_KEYS must be/);
      assert.doesNotMatch(error.message,/2027-02-30|next spring|production server http/);
      assert.ok(!error.message.includes(digest(alice)));return true;
    });
  }
});

test('AD-123 QA: a key more than 366 days ahead still works but is counted and logged like a key without expiry',async()=>{
  const now=Date.parse('2026-12-11T10:00:00+08:00');
  assert.equal(latestExpiry(now),'2027-12-12');
  const at=expires=>keySummary(accessKeys(JSON.stringify({alice:dated(alice,expires)})),now);
  assert.equal(at('2027-12-12').tooFar,0,'today + 366 is allowed');
  assert.equal(at('2027-12-13').tooFar,1,'today + 367 is too far');
  assert.deepEqual(at('9999-12-31'),{total:1,noExpiry:0,tooFar:1,expired:0,expiringSoon:0});
  assert.equal(hasAccess({headers:auth(alice)},accessKeys(JSON.stringify({alice:dated(alice,'9999-12-31')})),now),true,'it is not refused');
  const app=await start({API_ACCESS_KEYS:JSON.stringify({alice:dated(alice,'9999-12-31'),bob:dated(bob,addDays(today,90)),carol:digest(carol)})});
  try {
    assert.equal((await fetch(app.base+'/api/catalog',{headers:auth(alice)})).status,200,'the site keeps running');
    assert.match(app.output(),/1 of 3 key\(s\) expire more than 366 days from today/);
    assert.match(app.output(),/1 of 3 key\(s\) have no expiry date/);
    assert.ok(!app.output().includes('9999')&&!app.output().includes(digest(alice)),'counts only');
  } finally { await app.stop(); }
});
