import { LIMITS } from './layout.js';
import { STYLES } from './taste.js';
import { STYLE_LABELS, normalizeDesignStyles } from './generative-design.js';
import { STYLE_PRESETS, stylePreset } from './style-cases.js';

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
  ...STYLE_PRESETS.map(({look}) => ({...look,
    floorTex:null, wallTex:null, proposalFloor:true, proposalWall:true,
  })),
];

/** The four finishes a look is made of, in the colours its rooms are drawn with (#119: the swatches on B2／B3). */
export function styleSwatches(index) {
  const look = generatedLooks[index];
  if (!look) return [];
  return [['地板', look.floor], ['牆面', look.wall], ['布料', look.sofa], ['木作', look.cabinetWood ? look.cabinet : look.woodAccent]]
    .map(([label, color]) => ({label, color}));
}

/** Match the six available looks to the reviewed brief. All are still offered and can be combined. */
export function recommendGenerativeStyles({idea = '', household = '', secondRoom = '', preferences = [], needs = []} = {}) {
  const text = [idea,household,secondRoom,...preferences,...needs].join(' ');
  const has = pattern => Number(pattern.test(text));
  const scores = [
    3 + 4 * has(/靜謐|淺木|米白|安靜/),
    2 + 5 * has(/霧灰|極簡|灰白|俐落/) + 2 * has(/辦公|在家工作/),
    1 + 6 * has(/墨綠|深綠|復古|絨布/),
    2 + 6 * has(/暖|有長輩|\d\s*小|小孩|大餐桌/),
    1 + 6 * has(/無印|日式|原木|留白/),
    2 + 5 * has(/書房|收納|工作|書櫃|書牆/),
  ];
  return scores.map((score,index) => ({index,score})).sort((a,b) => b.score - a.score).map(({index}) => index);
}

export function generatedRoomLook(base, finishes, selectedStyles, {leadSurfaces = false} = {}) {
  const styles = normalizeDesignStyles(selectedStyles);
  const look = {...base};
  if (styles) {
    const lead = generatedLooks[styles[0].index];
    Object.assign(look, lead, {name:STYLE_LABELS[styles[0].index]});
    if (styles.length > 1) {
      const accents = ['sofa','rug','accent','chairFabric'];
      const colors = leadSurfaces ? accents : ['wall','floor','cabinet','woodAccent',...accents];
      for (const key of colors) {
        const values = styles.map(({index,weight}) => ({color:generatedLooks[index][key] ?? lead[key],weight}));
        if (!values.every(({color}) => /^#[0-9a-f]{6}$/i.test(color))) continue;
        const parts = [1,3,5].map(offset => Math.round(values.reduce((value, {color,weight}) =>
          value + parseInt(color.slice(offset,offset + 2),16) * weight, 0)).toString(16).padStart(2,'0'));
        look[key] = '#' + parts.join('');
      }
      if (leadSurfaces) {
        // Keep the main style's finishes. Use the second style's fabric and chair with the blended accents.
        const {sofaTex, fabric, chairModel, chairScale} = generatedLooks[styles[1].index];
        Object.assign(look, {sofaTex,fabric,chairModel,chairScale});
      } else {
        // Older weighted styles use blended procedural materials.
        Object.assign(look,{floorTex:null,wallTex:null,cabinetTex:null,woodTex:null,sofaTex:null,proposalFloor:true,proposalWall:true});
      }
    }
  }
  // Case finishes are the explicit style choice. Generated furniture placement still uses its own room data.
  if (styles && stylePreset(styles[0].index)) return look;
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
