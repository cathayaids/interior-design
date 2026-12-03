import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { captureModelView } from '../lib/model-view-capture.js';

const sample = await readFile(new URL('./fixtures/plan/house-a.png',import.meta.url));
const image = new Blob([sample],{type:'image/png'});
const scope = {projectId:'home-a',projectGeneration:'first-generation',roomId:'living',roomName:'客廳',modelVersion:4};
const frame = {width:sample.readUInt32BE(16),height:sample.readUInt32BE(20),capturedAt:'2026-01-01T00:00:00.000Z',
  lightTime:'night',lightsOn:true,mode:'orbit',camera:{world:Array(16).fill(0),projection:Array(16).fill(0)}};

test('multipart carries the frozen model version, generation and room even if encoding finishes after a switch',async()=>{
  let finish;
  const png=new Promise(resolve=>{finish=resolve;});
  const active={...scope};
  const pending=captureModelView(active,{captureFrame:()=>({...frame,image:png,inputs:'synthetic model inputs'})});
  Object.assign(active,{projectId:'home-b',projectGeneration:'later-generation',roomId:'study',modelVersion:5});
  finish(image);
  const {material,manifest}=await pending;
  const received=await new Request('http://localhost/mock',{method:'POST',body:material}).formData();
  assert.deepEqual([...received.keys()],['frame','manifest']);
  assert.deepEqual(JSON.parse(await received.get('manifest').text()),manifest);
  for (const [key,value] of Object.entries(scope)) assert.equal(manifest[key],value);
  assert.deepEqual(manifest.camera,frame.camera);
  assert.equal(manifest.lightTime,'night');
  assert.equal(received.get('frame').name,manifest.image.file);
  assert.equal(received.get('frame').name,manifest.captureId+'.png');
  assert.equal(received.get('manifest').name,manifest.captureId+'.json');
  assert.deepEqual(Buffer.from(await received.get('frame').arrayBuffer()),sample);
  assert.equal(manifest.image.sha256,createHash('sha256').update(sample).digest('hex'));
  assert.equal(manifest.modelInputSha256,createHash('sha256').update('synthetic model inputs').digest('hex'));
  assert.equal('inputs' in manifest,false);
});

test('missing project generation, room ID or model version stops capture before touching the renderer',async()=>{
  let draws=0;
  for (const override of [{projectId:''},{projectGeneration:null},{roomId:''},{modelVersion:0},{modelVersion:NaN}]) {
    await assert.rejects(captureModelView({...scope,...override},{captureFrame(){draws++;}}),/missing-model-scope/);
  }
  assert.equal(draws,0);
});

test('unavailable WebGL or unsuccessful PNG encoding returns no capture material',async()=>{
  await assert.rejects(captureModelView(scope,{captureFrame(){throw Error('frame-unavailable');}}),/frame-unavailable/);
  await assert.rejects(captureModelView(scope,{captureFrame:()=>({...frame,image:Promise.reject(Error('empty-frame'))})}),/empty-frame/);
});
