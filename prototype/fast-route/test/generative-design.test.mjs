import assert from 'node:assert/strict';
import test from 'node:test';
import { generatedDesign, generativeInput, readGenerativeBrief, suggestedLinks } from '../lib/generative-design.js';
import { compileGenerativeHome } from '../lib/generative-home.js';
import { checkHome, roomGeometry, usableHomePlan } from '../lib/home-model.js';
import { generatedRoomLook } from '../lib/design-proposal.js';
import { roomLayout } from '../lib/layout.js';
import { planResponseFromAnalysis } from '../lib/plan.js';
import { houseAAnalysis } from './fixtures/plan/house-a.mjs';

const room = (id, kind, fields = {}) => ({id,kind,name:kind,...fields});
const makeBrief = (rooms, fields = {}) => ({
  scope:rooms.length > 1 ? 'home' : 'room', summary:'核對這次會使用的房間。',rooms,needs:[],questions:[],requiredDoors:[], ...fields,
});
const compile = (proposal, input) => generatedDesign(proposal,input,compileGenerativeHome);

test('interpretation keeps unknown measurements unknown and reports unsupported input', () => {
  const study = room('study','書房',{w:null,d:3.4,h:null});
  const brief = makeBrief([study], {allowCorridor:false});
  assert.deepEqual(readGenerativeBrief(brief).rooms[0], room('study','書房',{d:3.4}));
  assert.equal(readGenerativeBrief(brief).allowCorridor,false);
  assert.equal(readGenerativeBrief({...brief,scope:'home'}),null);
  assert.equal(readGenerativeBrief(makeBrief([study,study])),null);
  assert.deepEqual(generativeInput({step:'understand',idea:' 三房兩廳 '}),{step:'understand',idea:'三房兩廳'});
  assert.deepEqual(readGenerativeBrief(makeBrief([room('study','書房',{w:3.1,d:3.8})]),
    '書房長3.8公尺、寬3.1公尺').rooms[0],room('study','書房',{w:3.8,d:3.1}));
});

test('styles, lifestyle conditions and approved direct connections are carried to one generated plan', () => {
  const rooms = [room('living','客廳'),room('kitchen','廚房'),room('study','書房',{w:3.7,d:3,h:2.8})];
  const requiredDoors = [{from:'living',to:'kitchen',kind:'opening'}];
  const input = generativeInput({step:'generate',idea:'要在家工作，也想要兩人料理的中島',brief:makeBrief(rooms),
    styles:[{index:0,weight:70},{index:2,weight:30}],
    conditions:{rooms,requiredDoors,areaPing:13,household:'2 人',preferences:['開放式廚房'],allowCorridor:false}});
  assert.deepEqual(input.styles,[{index:0,weight:.7},{index:2,weight:.3}]);
  assert.deepEqual(input.requiredDoors,requiredDoors);
  assert.deepEqual(input.preferences,['開放式廚房']);
  assert.equal(input.household,'2 人');
  assert.equal(input.allowCorridor,false);
  const proposal = {
    rooms:rooms.map((r,i) => ({x:[0,4,0][i],z:[0,0,4][i],w:4,d:4,h:2.8,...r})),
    doors:[...requiredDoors,{from:'study',to:'living',kind:'door'}],
    finishes:[{id:'kitchen',palette:'style',floor:'tile',desk:'none',kitchenIsland:true}],
  };
  const checked = compile(proposal,input);
  assert.equal(checked.ok,true,checked.message);
  assert.equal(checked.rooms[1].finishes.kitchenIsland,true);
  assert.equal(checked.rooms[2].w,3.7);
  assert.deepEqual(checkHome(checked.homeModel).errors,[]);
  assert.equal(compile(proposal,{...input,areaPing:42}).code,'area');
  assert.equal(compile({...proposal,doors:proposal.doors.slice(1)},input).code,'adjacency');
});

test('a confirmed bedroom use survives request validation on the same room id', () => {
  const rooms = [room('main','臥室'), room('second','臥室')];
  for (const use of ['小孩房', '客房', '書房']) {
    const input = generativeInput({step:'generate', brief:makeBrief(rooms), styleIndex:0,
      conditions:{rooms:[rooms[0], {...rooms[1], use}]}});
    assert.equal(input.rooms[1].id, 'second');
    assert.equal(input.rooms[1].use, use);
    assert.equal(input.rooms[0].use, undefined);
  }
});

test('a single confirmed compact bathroom keeps the observed window and finishes in the model', () => {
  const bath = room('bath','衛浴',{w:1.8,d:2.5,window:'半窗',materials:{floor:'灰色磁磚'}});
  const input = generativeInput({step:'generate',brief:makeBrief([bath]),styleIndex:1,conditions:{rooms:[bath]}});
  const proposal = {
    rooms:[{...bath,x:0,z:0,h:2.8}],doors:[],
    finishes:[{id:'bath',palette:'light',floor:'oak',desk:'none',kitchenIsland:false}],
  };
  const checked = compile(proposal,input);
  assert.equal(checked.ok,true,checked.message);
  assert.ok(usableHomePlan(checked.homeModel));
  assert.equal(checked.homeModel.openings[0].sill,.95);
  assert.equal(checked.homeModel.openings[0].confidence,'estimated');
  assert.equal(checked.rooms[0].w,1.8);
  assert.equal(checked.rooms[0].finishes.floor,'style');
  const geometry = roomGeometry(checked.homeModel,'bath');
  assert.equal(geometry.windowType,'半窗');
  assert.ok(roomLayout(geometry).layout.fixtures.some(piece => piece.t === 'vanity'));
  const undecided = room('bath','衛浴');
  const unmeasured = compile(proposal,generativeInput({step:'generate',brief:makeBrief([undecided]),styleIndex:1}));
  assert.equal(unmeasured.rooms[0].window,'');
  assert.deepEqual(unmeasured.homeModel.openings,[]);
});

test('the latest correction can remove furniture without removing it in a different room', () => {
  const rooms = [room('living','客廳'),room('study','書房'),room('kids','臥室',{name:'小孩房'})];
  const proposal = {
    rooms:rooms.map((space,index) => ({...space,x:index*4,z:0,w:4,d:4,h:2.8})),
    doors:[{from:'living',to:'study',kind:'door'},{from:'study',to:'kids',kind:'door'}],
    finishes:[{id:'living',storageWall:true},{id:'study',storageWall:true},{id:'kids',bunkBed:true}]
      .map(finish => ({palette:'style',floor:'style',desk:'none',...finish})),
  };
  const resultFor = (idea, preferences = []) => {
    const input = generativeInput({step:'generate',idea,brief:makeBrief(rooms),styleIndex:0,conditions:{rooms,preferences}});
    const result = compile(proposal,input);
    assert.ok(result.ok,result.message);
    return result.rooms.map(({finishes}) => [finishes.storageWall,finishes.bunkBed]);
  };
  assert.deepEqual(resultFor('不要上下舖、客廳不要收納牆'), [[false,false],[true,false],[false,false]]);
  assert.deepEqual(resultFor('小孩房要上下舖，客廳多做收納', ['小孩房的上下舖先不要', '拿掉客廳收納牆']),
    [[false,false],[true,false],[false,false]]);
  assert.deepEqual(resultFor('不要上下舖', ['還是放上下鋪']), [[true,false],[true,false],[false,true]]);
  assert.deepEqual(resultFor('小孩房不要那種需要爬梯子的上下舖，書房不需要一整面頂天立地的收納牆'),
    [[true,false],[false,false],[false,false]]);
  assert.deepEqual(resultFor('小孩房不要佔地太大的雙人床而是要上下舖'), [[true,false],[true,false],[false,true]]);
});

test('a measured plan stays intact with only a subset receiving finishes', () => {
  const homeModel = planResponseFromAnalysis(houseAAnalysis).homeModel;
  const picked = homeModel.rooms.find(r => r.type === '客廳');
  const living = room(picked.id,picked.type,{window:'無窗'});
  const input = generativeInput({
    step:'generate',brief:makeBrief([living]),styleIndex:0,conditions:{rooms:[living],homeModel},
  });
  const checked = compile({rooms:[],doors:[],finishes:[]},input);
  assert.ok(checked.ok);
  assert.deepEqual(checked.homeModel,homeModel);
  assert.equal(checked.rooms[0].window,roomGeometry(homeModel,picked.id).windowType || '');
  assert.equal(checked.rooms.length,1);
});

test('mix ratios change real materials; a proposed tile is not recorded as existing', () => {
  const first = generatedRoomLook({},null,[{index:1,weight:70},{index:2,weight:30}]);
  const second = generatedRoomLook({},null,[{index:1,weight:30},{index:2,weight:70}]);
  assert.notEqual(first.wall,second.wall);
  assert.notEqual(first.sofa,second.sofa);
  assert.equal(first.wallTex,'minimal-wall','the main style keeps its textures');
  assert.equal(second.sofaTex,'minimal-sofa','the second style brings its fabric');
  const tile = generatedRoomLook(first,{floor:'tile'});
  assert.equal(tile.floorType,'tile');
  assert.equal(tile.existingFloor,undefined);
  assert.equal(generativeInput({step:'generate',styleIndex:0,styles:[{index:1,weight:-70}]}),null);
});

test('bad optional finish labels do not discard the layout, and normalized doors keep confirmed links', () => {
  const rooms = [room('living','客廳',{x:0,z:0,w:4,d:4,h:2.8}),room('kitchen','廚房',{x:4,z:0,w:3,d:4,h:2.8})];
  const requiredDoors = [{from:'living',to:'kitchen',kind:'opening'}];
  const input = generativeInput({step:'generate',brief:makeBrief(rooms,{requiredDoors}),styleIndex:0});
  const proposal = {
    rooms,
    doors:[{from:'kitchen',to:'living',kind:'door'},{from:'living',to:'does-not-exist',kind:'door'}],
    finishes:[{id:'does-not-exist',palette:'light',floor:'oak',desk:'none'}],
  };
  const cleaned = suggestedLinks(proposal,input);
  assert.deepEqual(cleaned.doors,requiredDoors);
  const design = compile(cleaned,input);
  assert.ok(design.ok);
  assert.equal(design.rooms[0].finishes.palette,'style');
});
