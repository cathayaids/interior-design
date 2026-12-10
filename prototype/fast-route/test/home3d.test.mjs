import './three-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const T = await import('three');
const { buildHomeOverview, fitHomeOverview, CUT_HEIGHT, strayPlants, isSoftwareRenderer } = await import('../lib/home3d.js');
const { roomGeometry } = await import('../lib/home-model.js');
const { STYLES } = await import('../lib/taste.js');
const { fitModel } = await import('../lib/model-library.js');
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
      const inside = Math.min(sill + opening.height / 2, (sill + CUT_HEIGHT) / 2);
      if (sill < CUT_HEIGHT) assert.equal(wallBlocksAt(group, opening.offset, inside), false, 'the cut stays open');
      assert.equal(wallBlocksAt(group, opening.offset, .27), opening.kind === 'window' && sill > .27, 'sill separates a window from a doorway');
      assert.equal(wallBlocksAt(group, opening.offset, CUT_HEIGHT + .05), false, 'walls are cut so the rooms stay visible');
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

test('牆用真實比例並剖在固定高度，剖面上緣有深色線', () => {
  const home = plan();
  const overview = buildHomeOverview(home);
  try {
    const wall = home.walls.find(item => !(home.openings ?? []).some(opening => opening.wall === item.id)) ?? home.walls[0];
    const group = overview.model.getObjectByName('wall:' + wall.id);
    const solid = group.children[0];
    solid.geometry.computeBoundingBox();
    assert.ok(Math.abs(solid.geometry.boundingBox.max.y - CUT_HEIGHT) < 1e-6, 'solid wall reaches the cut height, not a squashed one');
    assert.ok(group.getObjectByName('cap:' + wall.id), 'cut edge is drawn');
  } finally { overview.dispose(); }
});

test('一面共牆的兩側保留各自房間的材質', () => {
  const home = plan();
  const wall = home.walls.find(wall => wall.left && wall.right);
  const overview = buildHomeOverview(home, {lookForRoom: room => room.id === wall.left ? STYLES.warm : STYLES.indus});
  try {
    const group = overview.model.getObjectByName(`wall:${wall.id}`);
    const solid = group.children[0];
    const sideColor = z => {
      const origin = group.localToWorld(new T.Vector3(.06, .05, z));
      const direction = group.localToWorld(new T.Vector3(.06, .05, 0)).sub(origin).normalize();
      const hit = new T.Raycaster(origin, direction).intersectObject(solid, false)[0];
      return '#' + solid.material[hit.face.materialIndex].color.getHexString();
    };
    assert.equal(sideColor(-.25), STYLES.warm.wall);
    assert.equal(sideColor(.25), STYLES.indus.wall);
  } finally { overview.dispose(); }
});

test('分房載入素材保留場景、共牆、選房和鄰室家具', () => {
  const home = plan();
  const wall = home.walls.find(wall => wall.left && wall.right);
  const overview = buildHomeOverview(home, {
    selectedRoomId: wall.left,
    lookForRoom: room => room.id === wall.left ? STYLES.warm : STYLES.indus,
    sizeForRoom: room => roomGeometry(home, room.id),
  });
  const diff = new T.Texture();
  try {
    const floor = overview.model.getObjectByName(`floor:${wall.left}`);
    const rightFloor = overview.model.getObjectByName(`floor:${wall.right}`);
    const partition = overview.model.getObjectByName(`wall:${wall.id}`).children[0];
    const rightWallMaterial = partition.material[1];
    const otherFurniture = overview.model.getObjectByName(`furniture:${wall.right}`);
    overview.applyRoomAssets(wall.left, {models:{}, mean:{}, tex:{
      [STYLES.warm.floorTex]:{diff}, [STYLES.warm.wallTex]:{diff},
    }});
    assert.equal(overview.model.getObjectByName(`floor:${wall.left}`), floor);
    assert.equal(floor.material.map, diff);
    assert.notEqual(rightFloor.material.map, diff);
    assert.equal(overview.model.getObjectByName(`wall:${wall.id}`).children[0], partition);
    assert.equal(partition.material[0].map, diff);
    assert.equal(partition.material[1], rightWallMaterial);
    assert.ok(overview.model.getObjectByName(`selection:${wall.left}`).visible);
    assert.equal(overview.model.getObjectByName(`furniture:${wall.right}`), otherFurniture);
  } finally { overview.dispose(); diff.dispose(); }
});

test('整戶反映已套用的房間地板與家具材質，其他房間仍用自己的材質', () => {
  const home = plan();
  const room = home.rooms.find(room => room.type === '客廳');
  assert.ok(room, 'fixture has a living room');
  const paint = '#2942e7';
  const overview = buildHomeOverview(home, {
    sizeForRoom: room => roomGeometry(home, room.id),
    materialsForRoom: item => item.id === room.id ? {floor: paint, chair: paint} : {},
  });
  try {
    const floor = id => overview.model.getObjectByName(`floor:${id}`).material.color.getHexString();
    assert.equal('#' + floor(room.id), paint);
    assert.notEqual('#' + floor(home.rooms.find(item => item.id !== room.id).id), paint);
    const chair = overview.model.getObjectByName(`furniture:${room.id}`).getObjectByName('chair');
    const colors = new Set();
    chair.traverse(part => { if (part.isMesh) colors.add('#' + part.material.color.getHexString()); });
    assert.ok(colors.has(paint));
    assert.ok(colors.size > 1, 'the upholstery edit keeps the other chair materials');
  } finally { overview.dispose(); }
});

test('整戶的新增家具沿用素材庫模型與選色，卸載後模板仍可用', () => {
  const home = plan();
  const room = home.rooms.find(room => room.type === '客廳');
  const source = new T.Mesh(new T.BoxGeometry(.18, .28, .18), new T.MeshStandardMaterial());
  source.material.name = 'fabric';
  const template = fitModel('extra', source, {tint:'fabric'});
  const size = roomGeometry(home, room.id);
  const piece = {id:'one', model:'extra', sx:.18, sz:.18, h:.28, x:0, z:0, tint:'#123abc'};
  const overview = buildHomeOverview(home, {
    sizeForRoom: item => item.id === room.id ? {...size, edits:{added:[piece]}} : null,
    assetsForRoom: () => ({mean:{},models:{},tex:{},library:{extra:template}}),
  });
  let disposed = 0;
  source.geometry.addEventListener('dispose', () => disposed++);
  try {
    const added = overview.model.getObjectByName('added:one');
    const mesh = added.getObjectByName('library:extra').children[0];
    assert.equal(mesh.geometry, source.geometry);
    assert.notEqual(mesh.material, source.material);
    assert.equal(mesh.material.color.getHexString(), '123abc');
  } finally { overview.dispose(); }
  assert.equal(disposed, 0, 'the library owns the shared geometry');
  source.geometry.dispose();
  source.material.dispose();
});

test('每個房間依自己的風格擺入單房 3D 的家具，位置落在該房間內', () => {
  const home = plan();
  const rooms = home.rooms.filter(room => room.type !== '走道');
  const looks = [STYLES.warm, STYLES.indus, STYLES.nordic];
  const lookOf = new Map(rooms.map((room, i) => [room.id, looks[i % looks.length]]));
  const overview = buildHomeOverview(home, {lookForRoom: room => lookOf.get(room.id) ?? STYLES.muji,
    sizeForRoom: room => roomGeometry(home, room.id)});
  try {
    let furnishedRooms = 0;
    for (const room of rooms) {
      const group = overview.model.getObjectByName('furniture:' + room.id);
      if (!group || !group.children.length) continue;
      furnishedRooms++;
      const xs = room.polygon.map(([x]) => x), zs = room.polygon.map(([, z]) => z);
      for (const pivot of group.children) {
        const at = pivot.getWorldPosition(new T.Vector3());
        assert.ok(at.x > Math.min(...xs) - .05 && at.x < Math.max(...xs) + .05 && at.z > Math.min(...zs) - .05 && at.z < Math.max(...zs) + .05,
          room.id + ' ' + pivot.name + ' sits inside its room');
      }
      let meshes = 0;
      group.traverse(part => { if (part.isMesh) meshes++; });
      assert.ok(meshes > group.children.length, room.id + ' pieces are built furniture, not one block each');
    }
    assert.ok(furnishedRooms >= 2, 'several rooms are furnished');
    const camera = new T.OrthographicCamera();
    fitHomeOverview(camera, overview.bounds, 1, new T.Vector3(0, 1, .001));
    const room = rooms.find(item => overview.model.getObjectByName('furniture:' + item.id)?.children.length);
    const pivot = overview.model.getObjectByName('furniture:' + room.id).children[0];
    const at = pivot.getWorldPosition(new T.Vector3()).setY(.3).project(camera);
    assert.equal(overview.roomAt(camera, new T.Vector2(at.x, at.y)), room.id, 'tapping furniture picks its room');
  } finally { overview.dispose(); }
});

test('換風格時地板與牆面跟著換，家具照新風格重建', () => {
  const home = plan();
  const room = home.rooms.find(item => item.type !== '走道');
  const read = look => {
    const overview = buildHomeOverview(home, {lookForRoom: () => look, sizeForRoom: item => roomGeometry(home, item.id)});
    try {
      const furniture = new Set();
      overview.model.getObjectByName('furniture:' + room.id)?.traverse(part => {
        if (part.isMesh && part.material?.color) furniture.add(part.material.color.getHexString());
      });
      const wall = home.walls.find(item => item.left === room.id || item.right === room.id);
      return {floor: overview.model.getObjectByName('floor:' + room.id).material.color.getHexString(),
        wall: overview.model.getObjectByName('wall:' + wall.id).children[0].material.color.getHexString(), furniture};
    } finally { overview.dispose(); }
  };
  const warm = read(STYLES.warm), indus = read(STYLES.indus);
  assert.notEqual(warm.floor, indus.floor);
  assert.notEqual(warm.wall, indus.wall);
  assert.ok(warm.furniture.size > 3 && indus.furniture.size > 3, 'both styles furnish the room with built pieces');
});

test('初始視角讓整戶長邊順著螢幕長邊', async () => {
  const { initialDirection } = await import('../lib/home3d.js');
  const long = new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(12, 1, 4));
  const across = (bounds, aspect) => {
    const camera = new T.OrthographicCamera();
    fitHomeOverview(camera, bounds, aspect, initialDirection(bounds, aspect));
    const a = new T.Vector3(0, 0, 2).project(camera), b = new T.Vector3(12, 0, 2).project(camera);
    return Math.abs(b.x - a.x) * aspect > Math.abs(b.y - a.y);
  };
  assert.equal(across(long, 1.6), true, 'wide screen: long side runs across');
  assert.equal(across(long, .46), false, 'portrait phone: long side runs up the screen');
});

test('整戶依房型鋪地板、有底座和每間的夜燈，陽台放植栽', async () => {
  const { floorKind, HOME_LIGHTS } = await import('../lib/home3d.js');
  assert.equal(floorKind({type: '衛浴'}), 'bath');
  assert.equal(floorKind({type: '廚房'}), 'kitchen');
  assert.equal(floorKind({type: '陽台'}), 'balcony');
  assert.equal(floorKind({type: '主臥'}), 'room');
  assert.deepEqual(Object.keys(HOME_LIGHTS), ['day', 'evening', 'night']);
  // Tile is only the default: a floor the owner picked in a bathroom is drawn as picked.
  assert.equal(floorKind({type: '衛浴', name: '浴室'}, {floorType: 'wood', floorPicked: true}), 'room', 'picked wood in 浴室 stays wood');
  assert.equal(floorKind({type: '衛浴', name: '浴室'}, {floorType: 'wood'}), 'bath', 'no pick: 浴室 gets tile');
  const home = plan();
  const balcony = home.rooms.find(room => room.type !== '走道');
  const withBalcony = {...home, rooms: home.rooms.map(room => room === balcony ? {...room, type: '陽台', name: '陽台'} : room)};
  const overview = buildHomeOverview(withBalcony);
  try {
    assert.ok(overview.model.getObjectByName('base'), 'the home stands on a slab');
    assert.equal(overview.model.children.filter(item => item.name.startsWith('plant:' + balcony.id)).length, 3);
    const lamps = overview.model.children.filter(item => item.isPointLight);
    assert.equal(lamps.length, withBalcony.rooms.filter(room => room.type !== '走道').length);
    assert.ok(lamps.every(lamp => !lamp.visible), 'by day the room lights are hidden, so the day shaders skip them');
    overview.setLamps(0);
    assert.ok(lamps.every(lamp => lamp.intensity === 0 && !lamp.visible), 'lamps are off by day');
    overview.setLamps(1);
    assert.ok(lamps.every(lamp => lamp.intensity > 0 && lamp.visible), 'lamps are on at night');
    overview.setLamps(0);
    assert.ok(lamps.every(lamp => !lamp.visible), 'and hidden again by day');
  } finally { overview.dispose(); }
});

test('L 形陽台的植栽只放在陽台地板上，不會落到外框的空角', () => {
  const home = plan();
  const room = home.rooms.find(item => item.type === '書房');
  const xs = room.polygon.map(([x]) => x), zs = room.polygon.map(([, z]) => z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  // cut away the half of the low-z side at the high-x end: the bounding box keeps a corner that is not balcony
  const [xm, zm] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const polygon = [[x0, z0], [xm, z0], [xm, zm], [x1, zm], [x1, z1], [x0, z1]];
  const inside = ([x, z]) => {
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  const balcony = {...home, rooms: home.rooms.map(item => item === room ? {...item, type: '陽台', name: '陽台', polygon} : item)};
  const overview = buildHomeOverview(balcony);
  try {
    const plants = overview.model.children.filter(item => item.name.startsWith('plant:' + room.id));
    assert.ok(plants.length >= 1 && plants.length < 3, 'the spot in the missing corner is left out');
    for (const plant of plants) assert.ok(inside([plant.position.x, plant.position.z]), plant.name + ' stands on the balcony floor');
  } finally { overview.dispose(); }
});

test('整戶裡的衣櫃、書櫃和淋浴隔屏不高過剖牆，淋浴頭不畫（影子不會落到屋外）', async () => {
  const { LAYOUTS, layoutAnalysis } = await import('../lib/entry-presets.js');
  const seen = new Set();
  // the sample layouts have bedrooms and baths; house A has the study that gets a bookshelf
  const homes = [['house A', plan()], ...['3房2廳', '套房'].map(name => {
    const layout = LAYOUTS.find(item => item.name === name);
    return [name, planResponseFromAnalysis(layoutAnalysis(layout.id, layout.pings.at(-1))).homeModel];
  })];
  for (const [name, home] of homes) {
    const overview = buildHomeOverview(home, {sizeForRoom: room => roomGeometry(home, room.id)});
    try {
      overview.model.traverse(pivot => {
        const type = pivot.parent?.name?.startsWith('furniture:') && (pivot.userData.item?.t ?? pivot.name);
        if (!['wardrobe', 'bookshelf', 'shower'].includes(type)) return;
        seen.add(type);
        const top = new T.Box3().setFromObject(pivot).max.y;
        assert.ok(top <= CUT_HEIGHT + 0.01, `${name} ${type} top ${top.toFixed(2)} m stays at the ${CUT_HEIGHT} m cut`);
      });
    } finally { overview.dispose(); }
  }
  assert.deepEqual([...seen].sort(), ['bookshelf', 'shower', 'wardrobe']);
});

test('選中的房間只鋪一層淡色地面，整片落在牆內，不會從門洞或床邊露出線條', () => {
  const home = plan();
  const room = home.rooms.find(item => item.type !== '走道');
  const overview = buildHomeOverview(home, {selectedRoomId:room.id});
  try {
    const selection = overview.model.getObjectByName('selection:' + room.id);
    const meshes = [];
    selection.traverse(part => { if (part.isMesh) meshes.push(part); });
    assert.equal(meshes.length, 1, 'one floor tint, no drawn ring');
    assert.ok(meshes[0].material.transparent && meshes[0].material.opacity < 0.5, 'a light tint, not a painted floor');
    const xs = room.polygon.map(([x]) => x), zs = room.polygon.map(([, z]) => z);
    const at = meshes[0].geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const p = selection.localToWorld(new T.Vector3().fromBufferAttribute(at, i));
      assert.ok(p.x > Math.min(...xs) + .05 && p.x < Math.max(...xs) - .05 && p.z > Math.min(...zs) + .05 && p.z < Math.max(...zs) - .05,
        'tint stays inside the walls');
      assert.ok(p.y < .05, 'tint lies on the floor');
    }
  } finally { overview.dispose(); }
});

test('植栽的範圍伸進牆裡就從整戶畫面拿掉，房內的植栽留著', () => {
  const room = {polygon:[[0, 0], [3, 0], [3, 3], [0, 3]]};
  const plant = (name, x, z) => {
    const pivot = new T.Group();
    pivot.name = name;
    pivot.position.set(x, 0, z);
    pivot.add(new T.Mesh(new T.BoxGeometry(.4, .8, .4)));
    return pivot;
  };
  const group = new T.Group();
  const inside = plant('plant:a', 1.5, 1.5), inWall = plant('plant:b', 1.5, 2.95), chair = plant('chair', 1.5, 2.95);
  group.add(inside, inWall, chair);
  assert.deepEqual(strayPlants(group, room), [inWall]);
});

test('a software WebGL renderer is told apart from a GPU, so it gets the light tier', () => {
  const gl = name => ({getExtension: () => (name == null ? null : {UNMASKED_RENDERER_WEBGL: 1}), getParameter: () => name});
  assert.equal(isSoftwareRenderer(gl('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')), true);
  assert.equal(isSoftwareRenderer(gl('llvmpipe (LLVM 15.0.7, 256 bits)')), true);
  assert.equal(isSoftwareRenderer(gl('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')), false);
  assert.equal(isSoftwareRenderer(gl(null)), false, 'no renderer name: assume a GPU');
});
