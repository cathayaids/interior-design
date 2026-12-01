import { LIMITS } from './layout.js';
import { STYLES } from './taste.js';
import { STYLE_LABELS, normalizeDesignStyles } from './generative-design.js';

const palettes = {
  warm:{label:'暖米色',color:'#eee0cd'},
  light:{label:'柔白色',color:'#f4f1ea'},
  sage:{label:'灰綠色',color:'#c2ccbc'},
};
const floors = {
  oak:{label:'淺橡木',color:'#d9c6a4',texture:'oak_wood_planks'},
  walnut:{label:'深木色',color:'#8c694b',texture:'laminate_floor_02'},
};
const choices = {palette:['keep',...Object.keys(palettes)],floor:['keep',...Object.keys(floors)],desk:['none','window','side']};
export const DESIGN_SCHEMA = {
  type:'object', additionalProperties:false, required:Object.keys(choices),
  properties:Object.fromEntries(Object.entries(choices).map(([key, values]) => [key,{type:'string',enum:values}])),
};

export function designContext(input) {
  const idea = typeof input?.idea === 'string' ? input.idea.trim() : '';
  if (!idea || idea.length > 800 || typeof input.hasSofa !== 'boolean'
      || !['','落地窗','半窗','無窗','開放通道'].includes(input.window)) return null;
  const {w,d,h,window,hasSofa} = input;
  if (!Object.entries({w,d,h}).every(([key,value]) =>
    Number.isFinite(value) && value >= LIMITS[key][0] && value <= LIMITS[key][1])) return null;
  return {idea,w,d,h,window,hasSofa};
}

export function designProposal(input) {
  if (!input || !Object.entries(choices).every(([key,values]) => values.includes(input[key]))) return null;
  const {palette,floor,desk} = input;
  return {palette,floor,desk};
}

export function proposedLook(base, proposal) {
  const palette = palettes[proposal?.palette];
  const floor = floors[proposal?.floor];
  return {...base,
    ...(palette ? {wall:palette.color,wallTex:'plastered_wall',proposalWall:true} : {}),
    ...(floor ? {floor:floor.color,floorTex:floor.texture,floorType:'wood',proposalFloor:true} : {}),
  };
}

const generatedLooks = [
  {...STYLES.muji, chairFabric:'#a64c42'},
  {...STYLES.nordic, sofa:'#919da4', chairFabric:'#a64c42'},
  {...STYLES.retro, sofa:'#d5c7af', chairFabric:'#515936'},
  STYLES.warm,
  STYLES.muji,
  {...STYLES.nordic, cabinet:'#c5a77e', cabinetWood:true},
];

export function generatedRoomLook(base, finishes, selectedStyles) {
  const styles = normalizeDesignStyles(selectedStyles);
  const look = {...base};
  if (styles) {
    const lead = generatedLooks[styles[0].index];
    const colors = ['wall','floor','cabinet','woodAccent','sofa','rug','accent','chairFabric'];
    Object.assign(look, lead, {name:STYLE_LABELS[styles[0].index]});
    if (styles.length > 1) {
      for (const key of colors) {
        const values = styles.map(({index,weight}) => ({color:generatedLooks[index][key] ?? lead[key],weight}));
        if (!values.every(({color}) => /^#[0-9a-f]{6}$/i.test(color))) continue;
        const parts = [1,3,5].map(offset => Math.round(values.reduce((value, {color,weight}) =>
          value + parseInt(color.slice(offset,offset + 2),16) * weight, 0)).toString(16).padStart(2,'0'));
        look[key] = '#' + parts.join('');
      }
      // Use the blended colours in the procedural materials, which retain wood grain and fabric texture.
      Object.assign(look,{floorTex:null,wallTex:null,cabinetTex:null,woodTex:null,sofaTex:null,proposalFloor:true,proposalWall:true});
    }
  }
  const proposed = proposedLook(look, finishes);
  if (finishes?.floor === 'tile') return {...proposed,floor:'#c6beb1',floorType:'tile',floorTex:null,proposalFloor:true};
  if (finishes?.floor === 'carpet') return {...proposed,floor:'#817e7a',floorType:'carpet',floorTex:null,proposalFloor:true};
  return proposed;
}

export function proposalLabels(proposal, deskFits) {
  return [
    palettes[proposal.palette]?.label,
    floors[proposal.floor]?.label,
    proposal.desk === 'none' ? '' : deskFits ? (proposal.desk === 'window' ? '窗邊書桌' : '側牆書桌') : '書桌位置與現有配置衝突，先略過',
  ].filter(Boolean);
}
