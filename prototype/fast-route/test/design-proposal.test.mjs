import test from 'node:test';
import assert from 'node:assert/strict';
import { designContext, designProposal, generatedRoomLook, proposedLook } from '../lib/design-proposal.js';
import { STYLE_LABELS } from '../lib/generative-design.js';
import { roomLayout } from '../lib/layout.js';
import { STYLE_CASES, STYLE_CATEGORIES } from '../lib/style-cases.js';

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

test('main and second styles keep main finishes and bring the second style into furniture', () => {
  const options = {leadSurfaces:true};
  const warm = {index:3,weight:50}, retro = {index:2,weight:50};
  const base = {name:'基準'};
  const main = generatedRoomLook(base, {}, [warm], options);
  const second = generatedRoomLook(base, {}, [retro], options);
  const mixed = generatedRoomLook(base, {}, [warm,retro], options);
  for (const key of ['wall','wallTex','floor','floorTex','cabinet','cabinetTex']) assert.equal(mixed[key], main[key], key);
  for (const key of ['sofaTex','fabric','chairModel','chairScale']) assert.equal(mixed[key], second[key], key);
  assert.notEqual(mixed.rug, main.rug);
  assert.notEqual(mixed.accent, main.accent);
  assert.equal(generatedRoomLook(base, {}, [retro,warm], options).floorTex, second.floorTex);
  const explicit = generatedRoomLook(base, {floor:'tile',palette:'sage'}, [warm,retro], options);
  assert.equal(explicit.floorType, 'tile');
  assert.equal(explicit.floorTex, null);
  assert.equal(explicit.wall, '#c2ccbc');

  const legacy = generatedRoomLook(base, {}, [warm,retro]);
  assert.notEqual(legacy.floor, main.floor);
  assert.equal(legacy.floorTex, null);
  assert.equal(legacy.sofaTex, null);
  assert.equal(legacy.chairModel, main.chairModel);
});

test('onboarding categories keep existing style IDs and apply 21 distinct room finishes', () => {
  const base = {name:'原始配置'};
  const colors = new Set();
  for (const category of STYLE_CATEGORIES) {
    const look = generatedRoomLook(base, {}, [{index:category.index, weight:100}], {leadSurfaces:true});
    assert.equal(STYLE_LABELS[category.index], category.name);
    assert.equal(look.name, category.name);
    assert.deepEqual([look.wall, look.floor, look.sofa], [category.look.wall, category.look.floor, category.look.sofa]);
    colors.add([look.wall, look.floor, look.sofa].join(','));
  }
  assert.equal(colors.size, 21);
  for (const original of STYLE_CASES) {
    assert.equal(STYLE_LABELS[original.index], original.name);
    assert.ok(STYLE_CATEGORIES.some(category => category.image === original.image));
  }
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
