import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { buildHomeOverview, fitHomeOverview } = await import('../lib/home3d.js');
const { planResponseFromAnalysis } = await import('../lib/plan.js');
const { usableHomePlan } = await import('../lib/home-model.js');
const { houseAAnalysis } = await import('./fixtures/plan/house-a.mjs');

const plan = () => {
  const {homeModel} = planResponseFromAnalysis(houseAAnalysis);
  assert.ok(usableHomePlan(homeModel));
  return homeModel;
};

function wallBlocksAt(wallGroup, offset, y) {
  const origin = wallGroup.localToWorld(new T.Vector3(offset, y, -2));
  const across = wallGroup.localToWorld(new T.Vector3(offset, y, 2)).sub(origin).normalize();
  return new T.Raycaster(origin, across).intersectObject(wallGroup.children[0], false).length > 0;
}

test('整戶保留每個房間和共牆與真實門窗，洞口不會被牆面填回', () => {
  const home = plan();
  const overview = buildHomeOverview(home);
  try {
    assert.ok(home.walls.some(wall => wall.left && wall.right), 'fixture contains shared partitions');
    assert.deepEqual(overview.model.children.filter(item => item.name.startsWith('wall:')).map(item => item.name),
      home.walls.map(wall => 'wall:' + wall.id));
    assert.deepEqual(overview.model.children.filter(item => item.name.startsWith('floor:')).map(item => item.name),
      home.rooms.map(room => 'floor:' + room.id));
    for (const opening of home.openings) {
      const group = overview.model.getObjectByName('wall:' + opening.wall);
      const insert = group.getObjectByName('opening:' + opening.id);
      const sill = opening.sill ?? 0;
      assert.ok(insert, opening.id);
      assert.equal(insert.position.x, opening.offset);
      assert.ok(Math.abs(insert.geometry.parameters.width - opening.width) < 1e-8);
      assert.equal(wallBlocksAt(group, opening.offset, (sill + opening.height / 2) * .42), false);
      assert.equal(wallBlocksAt(group, opening.offset, 2.79 * .42), true, 'wall above the cut remains visible');
      assert.equal(wallBlocksAt(group, opening.offset, .27), opening.kind === 'window', 'sill separates a window from a doorway');
    }
  } finally { overview.dispose(); }
});

test('沒有隔間時沿用凹形地坪，點選依真實房間形狀並略過走道與未開放的房間', () => {
  const home = plan();
  const [x,z] = home.rooms[0].polygon[0];
  home.rooms[0].polygon = [[x,z],[x+4,z],[x+4,z+1],[x+1,z+1],[x+1,z+3],[x,z+3]];
  home.walls = [];
  home.openings = [];
  const overview = buildHomeOverview(home, {selectedRoomId:home.rooms[0].id, selectableRoomIds:[home.rooms[0].id]});
  try {
    const camera = new T.OrthographicCamera();
    fitHomeOverview(camera, overview.bounds, .7, new T.Vector3(0, 1, .001));
    const pick = (px, pz) => overview.roomAt(camera, new T.Vector3(px, 0, pz).project(camera));
    assert.equal(pick(x+.5,z+2), home.rooms[0].id);
    assert.equal(pick(x+2,z+2), null, 'open concave corner cannot be picked');
    assert.equal(pick(x+5,z+2), null, 'unlisted room cannot be picked');
    assert.equal(pick(x+2,z+3.5), null, 'circulation is visible and not a room choice');
    const outline = overview.model.getObjectByName('selection:' + home.rooms[0].id);
    assert.equal(outline.visible, true);
    overview.setSelectedRoom(home.rooms[1].id);
    assert.equal(outline.visible, false);
    assert.equal(overview.model.children.some(item => item.name.startsWith('wall:')), false);
  } finally { overview.dispose(); }
});

test('窄螢幕與寬螢幕都置中容納偏離原點的整戶模型', () => {
  const overview = buildHomeOverview(plan());
  try {
    const bounds = overview.bounds.clone().translate(new T.Vector3(650, 0, -23));
    const camera = new T.OrthographicCamera();
    for (const aspect of [0.45, 0.8, 1, 2.4]) {
      const center = fitHomeOverview(camera, bounds, aspect).project(camera);
      assert.ok(Math.abs(center.x) < 1e-8 && Math.abs(center.y) < 1e-8);
      for (const x of [bounds.min.x,bounds.max.x]) for (const z of [bounds.min.z,bounds.max.z]) {
        for (const y of [bounds.min.y,bounds.max.y]) {
          const p = new T.Vector3(x,y,z).project(camera);
          assert.ok(Math.abs(p.x) < .86 && Math.abs(p.y) < .86, aspect + ' keeps every corner in view');
        }
      }
    }
  } finally { overview.dispose(); }
});

test('共用材質與幾何在卸載時只釋放一次', () => {
  const overview = buildHomeOverview(plan());
  const geometry = new Set(), materials = new Set();
  overview.model.traverse(part => {
    if (part.geometry) geometry.add(part.geometry);
    if (part.material) materials.add(part.material);
  });
  const disposed = [];
  for (const resource of [...geometry,...materials]) resource.addEventListener('dispose', () => disposed.push(resource));
  overview.dispose();
  overview.dispose();
  assert.equal(disposed.length, geometry.size + materials.size);
  assert.equal(new Set(disposed).size, disposed.length);
  assert.equal(overview.model.children.length, 0);
});
