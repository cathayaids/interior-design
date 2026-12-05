import { STYLES } from './taste.js';

// These IDs are stored in drafts and sent to the design service. Keep the original six IDs intact.
export const STYLE_CASES = [
  {index:6, name:'日式木質', title:'午後木影', space:'客廳', tags:['侘寂','日式','木質'],
    photoPrompt:'matte greige mineral walls, smoked oak, muted beige linen, and restrained Japanese styling',
    image:'case-japanese-wood.webp', note:'米灰礦物牆、煙燻橡木、低彩亞麻',
    look:{...STYLES.muji, wall:'#d8c9b2', floor:'#a98257', sofa:'#c9b79a', cabinet:'#a37b51', woodAccent:'#805a36',
      rug:'#e4d7c3', accent:'#79644b', chairFabric:'#a88d6a', cabinetTex:null, woodTex:null, sofaTex:null}},
  {index:7, name:'北歐清新', title:'窗邊淺藍', space:'書房', tags:['北歐','清新','簡約'],
    photoPrompt:'soft white walls, pale ash wood, muted blue linen accents, and open Nordic styling',
    image:'case-nordic-fresh.webp', note:'柔白牆、白蠟木、霧藍布料',
    look:{...STYLES.nordic, wall:'#f1f1e5', floor:'#ddcbb0', sofa:'#a4bdbc', cabinet:'#d9c19e', woodAccent:'#d0af86',
      rug:'#f1e5d1', accent:'#678c9a', chairFabric:'#94aebd', cabinetWood:true, cabinetTex:null, woodTex:null, sofaTex:null}},
  {index:8, name:'日式跳色', title:'青橘唱片間', space:'客餐廳', tags:['日式','復古','跳色'],
    photoPrompt:'sage-teal walls, deep warm timber, rust-orange velvet, and low-profile Japanese vintage furnishings',
    image:'case-retro-color.webp', note:'灰青牆、深木地板、橘紅絨布',
    look:{...STYLES.retro, wall:'#a6b9ad', floor:'#87543d', sofa:'#ba583d', cabinet:'#804c35', woodAccent:'#77462c',
      rug:'#ddad6e', accent:'#b34e3b', chairFabric:'#2f6e6e', cabinetTex:null, woodTex:null, sofaTex:null}},
  {index:9, name:'現代黑白', title:'光影留白', space:'臥室', tags:['現代','簡約','黑白'],
    photoPrompt:'soft white walls, mineral-gray surfaces, clean black trim, and charcoal textiles in a monochrome palette',
    image:'case-modern-monochrome.webp', note:'礦灰地面、柔白牆、墨黑線條',
    look:{...STYLES.dark, wall:'#e6e5df', floor:'#8c8e8d', sofa:'#dddcd6', cabinet:'#2e3032', woodAccent:'#353639',
      rug:'#b7b9b6', accent:'#373a3d', chairFabric:'#44464a', frame:'#292b2d', floorType:'concrete', cabinetTex:null, woodTex:null, sofaTex:null}},
  {index:10, name:'度假混搭', title:'海風長桌', space:'餐廳', tags:['度假','混搭','木質'],
    photoPrompt:'sand-colored tile, gray-green walls, woven rattan, warm wood, and natural linen in a tropical resort mix',
    image:'case-resort-mix.webp', note:'沙色地面、灰綠牆、藤木與亞麻',
    look:{...STYLES.warm, wall:'#c9d5bc', floor:'#c5a675', sofa:'#eee1bd', cabinet:'#aa8153', woodAccent:'#8d643c',
      rug:'#e4d4a3', accent:'#6d8b68', chairFabric:'#cb9c65', floorType:'tile', cabinetTex:null, woodTex:null, sofaTex:null}},
  {index:11, name:'沈穩輕奢', title:'暮光絨語', space:'臥室', tags:['沈穩','輕奢','現代'],
    photoPrompt:'warm taupe walls, dark walnut, dusty mauve velvet, and restrained brushed brass',
    image:'case-quiet-luxe.webp', note:'暖褐牆、胡桃木、灰紫絨布',
    look:{...STYLES.dark, wall:'#a08579', floor:'#785f4e', sofa:'#b9a6a8', cabinet:'#513b33', woodAccent:'#644739',
      rug:'#c0a38a', accent:'#795f68', chairFabric:'#896b76', metal:'#ad8760', fabric:'velvet', cabinetWood:true,
      cabinetTex:null, woodTex:null, sofaTex:null}},
];

export const styleCase = index => STYLE_CASES[index - STYLE_CASES[0].index];
