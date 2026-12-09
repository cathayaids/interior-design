import './three-env.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const {Group, Texture, TextureLoader} = await import('three');
const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
const {loadAssets, loadCatalogModels, loadHomeAssets} = await import('../lib/scene.js');

test('room view retries failed overview assets and shares successful assets with other callers', async t => {
  const model = 'modern_arm_chair_01';
  const catalog = 'mock-chair-01';
  const floor = 'oak_wood_planks';
  const look = {chairModel:model, floorTex:floor};
  const attempts = new Map();
  const count = key => {
    const attempt = (attempts.get(key) ?? 0) + 1;
    attempts.set(key, attempt);
    return attempt;
  };

  t.mock.method(globalThis, 'fetch', async () => count('manifest') === 1
    ? Response.json({error:'unavailable'}, {status:503})
    : Response.json({[floor]:'#e0ceaa'}));
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async url => {
    const name = url.split('/').at(-1).replace(/\.glb$/, '');
    if (count(name) === 1 && (name === model || name === catalog)) throw new Error('model temporarily unavailable');
    return {scene:Object.assign(new Group(), {name})};
  });
  t.mock.method(TextureLoader.prototype, 'loadAsync', async url => {
    const map = url.split('/').at(-1);
    if (count(map) === 1 && map === 'diff.jpg') throw new Error('map temporarily unavailable');
    return new Texture();
  });

  const library = {load:() => assert.fail('this room uses no library model')};
  const overview = await loadHomeAssets([look], [], [], library, () => true);
  assert.deepEqual(overview.mean, {});
  assert.equal(overview.models[model], undefined);
  assert.equal(overview.tex[floor], undefined);
  assert.deepEqual(await loadCatalogModels([{productId:catalog}]), {[catalog]:null});

  const [room, secondRoom, catalogModels] = await Promise.all([
    loadAssets(look),
    loadAssets(look),
    loadCatalogModels([{productId:catalog}]),
  ]);
  assert.equal(room.mean[floor], '#e0ceaa');
  assert.equal(room.models[model].name, model);
  assert.equal(room.models[model], secondRoom.models[model]);
  // AD-074: a trial product loads fitted to its record, apart from the room's own models.
  assert.equal(catalogModels[catalog].userData.id, catalog);
  assert.ok(room.tex[floor].diff instanceof Texture);
  assert.equal(room.tex[floor], secondRoom.tex[floor]);
  assert.deepEqual(await loadAssets(look), secondRoom);
  for (const key of ['manifest', model, catalog, 'diff.jpg']) assert.equal(attempts.get(key), 2, key);
  for (const key of ['nor.jpg', 'rough.jpg', 'modern_wooden_cabinet']) assert.equal(attempts.get(key), 1, key);
});
