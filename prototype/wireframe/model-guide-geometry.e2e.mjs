// A calibrated WebGL scene checks the distance and edge at known pixels, plus restoration and failure.
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { chromium, webkit } from 'playwright';

const [base, engine = 'chromium'] = process.argv.slice(2);
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser = await ({chromium,webkit})[engine].launch();
try {
  const page = await browser.newPage();
  await page.route('**/*',route=>new URL(route.request().url()).origin === new URL(base).origin &&
    !route.request().url().includes('/api/') ? route.continue() : route.abort());
  await page.goto(base);
  const result = await page.evaluate(async ()=>{
    const T = await import('three');
    const {readGuidePixels,encodeGuides} = await import('/fast-route/lib/model-guide-pass.js');
    const renderer = new T.WebGLRenderer({alpha:true,antialias:false});
    const [width,height] = [192,128];
    renderer.setSize(width,height);
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(60,width/height,.1,10);
    camera.filmOffset=1;
    camera.updateProjectionMatrix();
    const rect = (w,h,z,material) => {
      const m = new T.Mesh(new T.PlaneGeometry(w,h),material);
      m.position.z=-z; scene.add(m); return m;
    };
    const solid = new T.MeshLambertMaterial({color:0xa76032});
    const back = rect(4,3,4,solid), front = rect(1,1,2,solid);
    const glass = rect(2,1.8,1.5,new T.MeshLambertMaterial({color:0x2299aa,transparent:true,opacity:.45}));
    const light = new T.DirectionalLight(0xffeedd,2);
    light.position.set(2,3,3); scene.add(light);
    scene.background = new T.Color(0x25394a);
    const gl = renderer.getContext();
    const drawRGB = () => {
      renderer.render(scene,camera);
      const pixels = new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels;
    };
    const sample = (x,y,z) => {
      const p = new T.Vector3(x,y,-z).project(camera);
      return [Math.floor((p.x+1)*width/2),Math.floor((1-p.y)*height/2)];
    };
    const rgba=drawRGB(), projection=camera.projectionMatrix.toArray(), world=camera.matrixWorld.toArray();
    const resources=()=>[renderer.info.memory.geometries,renderer.info.memory.textures,renderer.info.programs.length];
    const initial=resources();
    const read=()=>readGuidePixels(renderer,scene,camera,width,height);
    const start=performance.now(), first=read(), elapsed=performance.now()-start;
    const snapshot=()=>[renderer.getRenderTarget(),scene.background?.getHex(),light.intensity,renderer.shadowMap.autoUpdate,renderer.shadowMap.needsUpdate];
    const materialsRestored=front.material===solid && back.material===solid && glass.material.transparent;
    const repeated=read();
    const rgbAfter=drawRGB();
    const same=(a,b)=>a.length===b.length && a.every((x,i)=>x===b[i]);
    const restored=resources();
    const samples={front:sample(0,0,2), back:sample(1.6,0,4), upper:sample(0,.35,2), bg:[1,1]};
    // Move the rear geometry behind the occluder only. Its seam must remain invisible.
    const hidden=rect(.3,.3,3,solid);
    const withHidden=read();
    hidden.visible=false;
    glass.visible=false;
    const withoutGlass=read(), rgbNoGlass=drawRGB();
    glass.visible=true;
    // A cutout mask has one clear half, one opaque half.
    const tex = new T.DataTexture(Uint8Array.of(255,255,255,0,255,255,255,255),2,1);
    tex.needsUpdate=true;
    const cut=rect(.8,.6,1,new T.MeshBasicMaterial({map:tex,alphaTest:.5}));
    const cutout=read();
    const valueAt=(pixels,[x,y])=>{
      const i=((height-1-y)*width+x)*4;
      return pixels[i]*256+pixels[i+1];
    };
    const metric=q=>q?camera.far-(q-1)*(camera.far-camera.near)/65534:null;
    const cutoutMetres=[-.15,.15].map(x=>metric(valueAt(cutout,sample(x,0,1))));
    cut.visible=false;
    // Inject a failure after the target is bound. Verify cleanup before the next normal draw.
    const originalRead=renderer.readRenderTargetPixels;
    renderer.readRenderTargetPixels=()=>{throw Error('synthetic-read-failure');};
    let fault;
    try { read(); } catch(e) { fault=e.message; }
    renderer.readRenderTargetPixels=originalRead;
    const afterFault=drawRGB();
    const blobs=await encodeGuides(first.slice(),{width,height,near:camera.near,far:camera.far,projection});
    const encode=async blob=>Array.from(new Uint8Array(await blob.arrayBuffer()));
    gl.getExtension('WEBGL_lose_context').loseContext();
    let lost;
    try{read();}catch(e){lost=e.message;}
    renderer.dispose();tex.dispose();
    scene.traverse(o=>o.geometry?.dispose());
    for (const m of [solid,glass.material,cut.material]) m.dispose();
    return {width,height,samples,cutoutMetres,near:camera.near,far:camera.far,elapsed,initial,restored,
      materialsRestored,rendererState:snapshot(),repeated:same(first,repeated),hidden:same(first,withHidden),
      glassSkipped:same(first,withoutGlass),glassInRGB:!same(rgba,rgbNoGlass),rgbRestored:same(rgba,rgbAfter),
      faultRestored:same(rgba,afterFault),cameraRestored:same(projection,camera.projectionMatrix.elements) && same(world,camera.matrixWorld.elements),
      fault,lost,depth:await encode(blobs.depth),lines:await encode(blobs.lines)};
  });
  const {depth,lines,...record}=result;
  function rows(data) {
    const buf=Buffer.from(data), blocks=[];
    for(let i=8;i<buf.length;){const len=buf.readUInt32BE(i); if(buf.toString('ascii',i+4,i+8)==='IDAT')blocks.push(buf.subarray(i+8,i+8+len));i+=12+len;}
    return inflateSync(Buffer.concat(blocks));
  }
  const z=rows(depth), ink=rows(lines), {width,near,far,samples}=record;
  const codeAt=([x,y])=>z.readUInt16BE((1+2*width)*y+1+2*x);
  const zAt=p=>far-(codeAt(p)-1)*(far-near)/65534;
  const inkAt=([x,y])=>ink[(1+width)*y+1+x];
  const error=(far-near)/65534;
  assert.ok(Math.abs(zAt(samples.front)-2)<error && Math.abs(zAt(samples.back)-4)<error && Math.abs(zAt(samples.upper)-2)<error);
  assert.equal(codeAt(samples.bg),0);
  assert.ok(record.cutoutMetres.every((v,i)=>Math.abs(v-[2,1][i])<error));
  assert.equal(inkAt(samples.front),255,'no line through centre of occluding plane or its coplanar triangles');
  const centerY=samples.front[1], edgeXs=[];
  for(let x=1;x<width;x++) {
    const a=codeAt([x-1,centerY]), b=codeAt([x,centerY]);
    if (a!==b) {
      edgeXs.push(x);
      assert.equal(inkAt([a>b?x-1:x,centerY]),0,'ink at near side of depth/silhouette edge');
    }
  }
  assert.equal(edgeXs.length,4);
  for(const field of ['materialsRestored','repeated','hidden','glassSkipped','glassInRGB','rgbRestored','faultRestored','cameraRestored']) assert.equal(record[field],true,field);
  assert.deepEqual(record.initial,record.restored);
  assert.deepEqual(record.rendererState,[null,0x25394a,2,true,false]);
  assert.equal(record.fault,'synthetic-read-failure');assert.equal(record.lost,'guide-buffer-unavailable');
  console.log(JSON.stringify({engine,...record,metres:[zAt(samples.front),zAt(samples.back)],edgeXs},null,2));
} finally {await browser.close();}
