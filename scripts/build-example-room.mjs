import { Document, NodeIO } from '@gltf-transform/core';
import * as T from '../prototype/fast-route/vendor/three.module.min.js';

const floor = [[-2.5,-2],[0.9,-2],[0.9,-0.6],[2.5,-0.6],[2.5,2],[-2.5,2]];
const layout = {
  schemaVersion: 1, roomId: 'l-living', version: 1, units: 'm', label: 'L 形客廳・驗收範例',
  height: 2.8, floor,
  walls: floor.map((_, index) => ({ id: 'wall-' + index, thickness: 0.12,
    openings: index === 0 ? [{ id: 'window-1', kind: 'window', from: 0.50, to: 0.86, sill: 0.9, head: 2.35 }]
      : index === 3 ? [{ id: 'door-1', kind: 'door', from: 0.62, to: 0.965, sill: 0, head: 2.1 }] : [] })),
  obstacles: [
    { id:'column-a', kind:'column', polygon:[[-1.95,-1.65],[-1.5,-1.65],[-1.5,-1.25],[-1.95,-1.25]] },
    { id:'column-b', kind:'column', polygon:[[1.88,-0.42],[2.27,-0.42],[2.27,0.07],[1.88,0.07]] },
    { id:'swing-a', kind:'door-swing', openingId:'door-1', polygon:[
      [2.5,1.909], ...Array.from({length:13}, (_, i) => {
        const angle = i * Math.PI / 24;
        return [2.5 - 0.897 * Math.sin(angle), 1.909 - 0.897 * Math.cos(angle)];
      })] },
  ],
};

const doc = new Document();
const buffer = doc.createBuffer();
const root = doc.createNode(layout.roomId).setExtras({ roomLayout: layout });
doc.createScene('Room').addChild(root);
const material = (name, rgb) => doc.createMaterial(name).setBaseColorFactor([...rgb,1]).setRoughnessFactor(0.85);
const plaster = material('Plaster', [0.83,0.80,0.74]);
const oak = material('Oak', [0.48,0.30,0.15]);
const stone = material('Column', [0.55,0.54,0.52]);
const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
function mesh(id, geometry, finish) {
  const primitive = doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', geometry.attributes.position.array))
    .setAttribute('NORMAL', accessor('VEC3', geometry.attributes.normal.array))
    .setIndices(accessor('SCALAR', geometry.index?.array ?? Uint32Array.from(
      {length:geometry.attributes.position.count}, (_, i) => i))).setMaterial(finish);
  return doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(primitive));
}
function component(id) {
  const node = doc.createNode(id).setExtras({ componentId:id });
  root.addChild(node);
  return node;
}
const outline = new T.Shape(floor.map(([x,z]) => new T.Vector2(x, -z)));
const floorMesh = new T.ShapeGeometry(outline).rotateX(-Math.PI / 2);
component('floor').addChild(mesh('floor-mesh', floorMesh, oak));
for (const [i, wall] of layout.walls.entries()) {
  const [x,z] = floor[i], [endX,endZ] = floor[(i+1)%floor.length];
  const dx=endX-x, dz=endZ-z, length=Math.hypot(dx,dz);
  const node = component(wall.id);
  const tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0), -Math.atan2(dz,dx));
  const part = (start, end, low, high) => {
    if (end <= start || low >= high) return;
    const t = (start + end) / 2;
    node.addChild(mesh('wall-surface', new T.BoxGeometry(length*(end-start),high-low,wall.thickness), plaster)
      .setTranslation([x+dx*t+dz/length*wall.thickness/2,(low+high)/2,z+dz*t-dx/length*wall.thickness/2])
      .setRotation(tilt.toArray()));
  };
  let last = 0;
  for (const o of wall.openings) {
    part(last,o.from,0,layout.height);
    part(o.from,o.to,0,o.sill);
    part(o.from,o.to,o.head,layout.height);
    last = o.to;
  }
  part(last,1,0,layout.height);
}
for (const item of layout.obstacles.filter(o => o.kind==='column')) {
  const [[x,z],,[b,d]] = item.polygon;
  component(item.id).addChild(mesh('column-mesh', new T.BoxGeometry(b-x,layout.height,d-z), stone)
    .setTranslation([(x+b)/2,layout.height/2,(z+d)/2]));
}
await new NodeIO().write(process.argv[2] ?? '/tmp/l-living.glb',doc);
