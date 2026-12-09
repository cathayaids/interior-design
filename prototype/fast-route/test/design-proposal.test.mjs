import test from 'node:test';
import assert from 'node:assert/strict';
import { designContext, designProposal, generatedRoomLook, proposedLook } from '../lib/design-proposal.js';
import { STYLE_LABELS } from '../lib/generative-design.js';
import { roomLayout } from '../lib/layout.js';
import { STYLE_CASES, STYLE_CATEGORIES } from '../lib/style-cases.js';
import { STYLE_PHOTOS } from '../lib/style-photos.js';
import { paletteFor } from '../lib/style-palettes.js';
import { existsSync } from 'node:fs';

test('proposal validates choices and keeps manually selected furniture', () => {
  const choice = designProposal({palette:'warm',floor:'oak',desk:'window'});
  assert.deepEqual(choice, {palette:'warm',floor:'oak',desk:'window'});
  assert.equal(designProposal({...choice,desk:'javascript'}), null);
  const base = {sofa:'#abcabc',chairFabric:'#cccaaa'};
  const look = proposedLook(base, choice);
  assert.equal(look.sofa, base.sofa);
  assert.equal(look.chairFabric, base.chairFabric);
  assert.notEqual(look.wall, undefined);
  assert.deepEqual(designContext({idea:' 暖色 ',w:5.6,d:4.7,h:2.8,window:'半窗',hasSofa:true,privatePhoto:'unused'}),
    {idea:'暖色',w:5.6,d:4.7,h:2.8,window:'半窗',hasSofa:true});
});

test('main and second styles: the main one gives the surfaces, the second the fabrics, nothing is averaged', () => {
  const warm = {index:3,weight:50}, retro = {index:2,weight:50};
  const base = {name:'基準', rug:'#b5653a', accent:'#8f4c2a'};
  const main = generatedRoomLook(base, {}, [warm]);
  const second = generatedRoomLook(base, {}, [retro]);
  const mixed = generatedRoomLook(base, {}, [warm,retro]);
  for (const key of ['wall','wallTex','floor','floorTex','cabinet','cabinetTex','woodAccent','woodTex','chairModel']) assert.equal(mixed[key], main[key], key);
  for (const key of ['sofa','sofaTex','fabric','bed','bedTex','chairFabric','rug','accent','pillow']) assert.equal(mixed[key], second[key], key);
  assert.equal(generatedRoomLook(base, {}, [retro,warm]).floorTex, second.floorTex, 'the first of equal weights leads');
  assert.equal(generatedRoomLook(base, {}, [{index:3,weight:30},{index:2,weight:70}]).floor, second.floor, 'the heavier leads');
  // A proposal from the design service does not repaint a picked style, and the base look's colours never show.
  assert.deepEqual(generatedRoomLook(base, {floor:'tile',palette:'sage'}, [warm,retro]), mixed);
  assert.notEqual(main.rug, base.rug);
  assert.notEqual(main.accent, base.accent);
});

test('onboarding categories keep existing style IDs and apply 21 distinct room finishes', () => {
  const base = {name:'原始配置'};
  const colors = new Set();
  for (const category of STYLE_CATEGORIES) {
    const look = generatedRoomLook(base, {}, [{index:category.index, weight:100}]);
    assert.equal(STYLE_LABELS[category.index], category.name);
    assert.equal(look.name, category.name);
    assert.equal(paletteFor(category.index).label, category.name, 'index ' + category.index + ' is its own palette');
    colors.add([look.wall, look.floor, look.sofa].join(','));
  }
  assert.equal(colors.size, 21);
  for (const original of STYLE_CASES) assert.equal(STYLE_LABELS[original.index], original.name);
});

test('every category has its own wall photo, sized before it loads', () => {
  const photos = new Set();
  for (const category of STYLE_CATEGORIES) {
    const photo = STYLE_PHOTOS[category.photo];
    assert.ok(photo, category.name + ' has a photo');
    assert.equal(category.image, 'styles/' + category.photo + '-1000.webp');
    assert.ok(photo.ratio >= 0.5 && photo.ratio <= 2, category.name + ' ratio');
    assert.match(photo.tone, /^#[0-9a-f]{6}$/);
    assert.match(photo.blur, /^data:image\/webp;base64,/);
    for (const size of [600, 1000]) assert.ok(existsSync(new URL(`../../wireframe/imagery/${'styles/' + category.photo}-${size}.webp`, import.meta.url)), category.name + ' ' + size);
    photos.add(category.photo);
  }
  assert.equal(photos.size, 21);
});

test('window desk keeps sofa placement and rejects missing windows and collisions', () => {
  const room = {w:5.6,d:4.7,h:2.8,space:'客廳',windowType:'半窗'};
  const proposed = roomLayout({...room,proposalDesk:'window'});
  const desk = proposed.layout.fixtures?.find(piece => piece.t === 'desk');
  assert.ok(desk);
  assert.ok(desk.x >= proposed.window.x0 && desk.x <= proposed.window.x1);
  assert.deepEqual(proposed.layout.sofa, roomLayout(room).layout.sofa);
  assert.equal(roomLayout({...room,windowType:'無窗',proposalDesk:'window'}).layout.fixtures?.length ?? 0, 0);
  assert.equal(roomLayout({...room,positions:{sofa:{x:desk.x,z:desk.z}},proposalDesk:'window'}).layout.fixtures?.length ?? 0, 0);
});

test('side desk keeps a clear approach to the rear passage', () => {
  const room = {w:2.4,d:2.9,h:2.8,space:'客廳',proposalDesk:'side'};
  assert.ok(roomLayout({...room,windowType:'無窗'}).layout.fixtures?.some(piece => piece.t === 'desk'));
  assert.equal(roomLayout({...room,windowType:'開放通道'}).layout.fixtures?.some(piece => piece.t === 'desk') ?? false, false);
});

test('proposal API checks the shared quota and fails closed before calling OpenAI', async t => {
  const {default:handler} = await import('../../../api/design-proposal.js');
  const names = ['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','OPENAI_API_KEY'];
  const previous = names.map(name => process.env[name]);
  t.after(() => names.forEach((name,index) => {
    if (previous[index] === undefined) delete process.env[name];
    else process.env[name] = previous[index];
  }));

  delete process.env[names[0]];
  process.env[names[1]] = 'synthetic-test-token';
  process.env[names[2]] = 'synthetic-openai-test-token';
  const calls = [];
  let redisResponse;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({url:String(url),body:typeof options.body === 'string' ? JSON.parse(options.body) : undefined});
    if (String(url) === 'https://quota.example/') return redisResponse;
    assert.equal(String(url),'https://api.openai.com/v1/responses');
    const output = JSON.stringify({palette:'warm',floor:'oak',desk:'window'});
    return Response.json({object:'response',status:'completed',output:[
      {type:'message',content:[{type:'output_text',text:output}]},
    ]});
  });
  const sendProposal = async () => {
    const req = {method:'POST',headers:{origin:'https://interior.example',host:'interior.example'},
      body:{idea:'暖色',w:5.6,d:4.7,h:2.8,window:'半窗',hasSofa:true}};
    const res = {setHeader() {}, end() {}};
    await handler(req,res);
    return res.statusCode;
  };
  assert.equal(await sendProposal(),503);
  assert.equal(calls.length,0);
  process.env[names[0]] = 'https://quota.example/';
  redisResponse = new Response('{"result":0}');
  assert.equal(await sendProposal(),429);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].body.slice(2),[1,'interior-design:ai-proposal:v1',200,86400]);
  redisResponse = new Response('service unavailable',{status:503});
  assert.equal(await sendProposal(),503);
  redisResponse = new Response('{"result":null}');
  assert.equal(await sendProposal(),503);
  assert.equal(calls.length,3);
  redisResponse = new Response('{"result":1}');
  const success = await sendProposal();
  assert.deepEqual(calls.slice(3).map(call => call.url), ['https://quota.example/','https://api.openai.com/v1/responses']);
  assert.equal(success,200);
});
