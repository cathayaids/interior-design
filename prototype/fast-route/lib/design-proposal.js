import { LIMITS } from './layout.js';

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

export function proposalLabels(proposal, deskFits) {
  return [
    palettes[proposal.palette]?.label,
    floors[proposal.floor]?.label,
    proposal.desk === 'none' ? '' : deskFits ? (proposal.desk === 'window' ? '窗邊書桌' : '側牆書桌') : '書桌位置與現有配置衝突，先略過',
  ].filter(Boolean);
}
