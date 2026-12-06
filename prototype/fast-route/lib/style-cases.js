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

// Category IDs are also stored in drafts. The six original cases above retain their IDs and gallery entries.
const [japanese, nordic, retro, monochrome, resort, luxe] = STYLE_CASES;
const studioImage = number => '../style-studio/key-visuals/app/style-' + number + '.jpg';
const categories = [
  ['侘寂', japanese.image, japanese.look, '礦物牆、煙燻木、低彩亞麻', japanese.photoPrompt],
  ['北歐', nordic.image, nordic.look, '柔白牆、白蠟木、霧藍布料', nordic.photoPrompt],
  ['日式', studioImage(0), STYLES.muji, '米白牆、淺木與低矮家具', 'warm whites, pale timber, and low Japanese furniture'],
  ['木質', 'hq-dining.jpg', {...STYLES.warm, wall:'#f3e8d9', sofa:'#bfad93'}, '暖白牆、金橡木與麻布', 'warm white walls, golden oak, and natural linen'],
  ['現代', studioImage(4), {...STYLES.dark, wall:'#efede7', floor:'#a09b90', sofa:'#686d71', floorType:'concrete'}, '中性灰、俐落輪廓與金屬', 'neutral gray, clean modern profiles, and restrained metal'],
  ['簡約', 'hq-living-fog.jpg', {...STYLES.nordic, wall:'#efeee9', floor:'#cbc9c0', sofa:'#a0a4a4', accent:'#919693'}, '霧灰、留白與簡潔線條', 'mist gray, quiet whites, and minimal furnishings'],
  ['工業', studioImage(3), STYLES.indus, '清水模、黑鐵與皮革', 'exposed concrete, black steel, and aged leather'],
  ['復古', retro.image, retro.look, '深木地板、灰青與橘紅絨布', retro.photoPrompt],
  ['美式', studioImage(14), {...STYLES.retro, wall:'#e0d6c4', floor:'#78543b', sofa:'#9e7252', accent:'#5d7468', fabric:'leather'}, '胡桃木、皮革與暖中性色', 'walnut, cognac leather, and warm American classic detailing'],
  ['輕奢', luxe.image, luxe.look, '暖褐、胡桃木與低調黃銅', luxe.photoPrompt],
  ['韓系', studioImage(7), {...STYLES.muji, wall:'#f6ebdd', floor:'#dec5a8', sofa:'#e6d3bd', rug:'#efe0cb', accent:'#b39c86'}, '奶油白、淡木與圓弧家具', 'cream, blonde wood, and rounded Korean interiors'],
  ['黑白', monochrome.image, monochrome.look, '柔白、礦灰與墨黑線條', monochrome.photoPrompt],
  ['度假', resort.image, resort.look, '沙色地面、藤木、亞麻', resort.photoPrompt],
  ['歐式', studioImage(5), {...STYLES.dark, wall:'#e8e0d1', floor:'#987356', sofa:'#c7bbac', accent:'#9a8469', floorType:'wood'}, '淡灰泥、人字木地板與古典線條', 'soft plaster, herringbone wood, and restrained European classical details'],
  ['沈穩', studioImage(13), {...STYLES.dark, wall:'#726960', floor:'#67584d', sofa:'#81766c', accent:'#a78a69'}, '深木、霧灰與暖金屬', 'dark timber, muted taupe fabrics, and warm brushed metal'],
  ['波西米亞', studioImage(11), {...STYLES.warm, wall:'#e6d1b7', floor:'#b69069', sofa:'#c58962', rug:'#ba754d', accent:'#71816a'}, '陶土、藤編與層疊織物', 'terracotta, rattan, and layered natural textiles'],
  ['混搭', studioImage(16), {...STYLES.nordic, wall:'#e7dccc', floor:'#a88763', sofa:'#89a198', accent:'#a0785b'}, '淺牆、暖木與灰綠布料', 'warm oak, pale walls, and mixed Nordic and Japanese fabrics'],
  ['清新', studioImage(1), {...STYLES.nordic, wall:'#eff5ed', floor:'#e2d2b1', sofa:'#a8c2b8', accent:'#729887'}, '透白、淺木與清淡綠色', 'airy warm white, pale oak, and fresh muted green'],
  ['粉色', null, {...STYLES.muji, wall:'#f3e2df', floor:'#d6bca1', sofa:'#c7989b', chairFabric:'#d9b9b0', accent:'#ad7480'}, '暖粉、淡木與灰粉布料', 'soft plaster pink, pale wood, and dusty rose upholstery'],
  ['跳色', studioImage(18), {...STYLES.retro, wall:'#e9dbca', floor:'#9e7956', sofa:'#9f5546', rug:'#dbb360', accent:'#2e6f71'}, '暖木底色、磚紅與青藍點綴', 'warm timber, brick red, and blue-green accents'],
  ['鄉村', studioImage(19), {...STYLES.warm, wall:'#f1ebdf', floor:'#b6966e', sofa:'#c5bda6', accent:'#74876b'}, '暖白、自然木紋與亞麻', 'matte white, natural wood grain, and soft farmhouse linen'],
];

export const STYLE_CATEGORIES = categories.map(([name,image,look,note,photoPrompt], order) => ({
  index:12 + order, name, image, look, note, photoPrompt,
}));

export const STYLE_PRESETS = [...STYLE_CASES, ...STYLE_CATEGORIES];
export const stylePreset = index => STYLE_PRESETS[index - STYLE_PRESETS[0].index];
