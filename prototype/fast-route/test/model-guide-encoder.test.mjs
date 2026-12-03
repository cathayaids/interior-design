import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { encodeGuideImages } from '../lib/model-guide-worker.js';

async function rows(blob) {
  const bytes=Buffer.from(await blob.arrayBuffer()), chunks=[];
  for(let i=8;i<bytes.length;){const n=bytes.readUInt32BE(i);if(bytes.toString('ascii',i+4,i+8)==='IDAT')chunks.push(bytes.subarray(i+8,i+8+n));i+=n+12;}
  return inflateSync(Buffer.concat(chunks));
}
const width=7,height=3,near=1,far=9;
const projection=Array(16).fill(0);
projection[0]=projection[5]=2;
const params={width,height,near,far,projection};
test('a 90-degree crease is drawn at identical depth, a flat surface has no triangle or colour seams', async()=>{
  const pixels=new Uint8Array(width*height*4);
  for(let i=0;i<pixels.length;i+=4) pixels.set([128,0,i/4%width<3?128:255,128],i);
  const {lines}=await encodeGuideImages({pixels,...params});
  const ink=await rows(lines);
  assert.deepEqual([...ink.slice(width+2,2*(width+1))],[255,255,0,0,255,255,255]);
});
test('a tilted continuous face has no interior ink and no-hit background rejects an empty capture',async()=>{
  const pixels=new Uint8Array(width*height*4);
  for(let x=0;x<width;x++) {
    const ray=(2*(x+.5)/width-1)/projection[0];
    const metres=3/(1-ray);
    const q=1+Math.round((far-metres)/(far-near)*65534);
    for(let y=0;y<height;y++) pixels.set([q>>8,q&255,191,128],4*(y*width+x));
  }
  const {lines}=await encodeGuideImages({pixels,...params});
  const ink=await rows(lines);
  assert.ok(ink.every((value,i)=>value===(i%(width+1)===0?0:255)));
  await assert.rejects(encodeGuideImages({pixels:new Uint8Array(pixels.length),...params}),/no-guide-geometry/);
});
