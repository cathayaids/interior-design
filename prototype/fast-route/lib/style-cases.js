// These IDs are stored in drafts and sent to the design service. Keep the original six IDs intact.
export const STYLE_CASES = [
  {index:6, name:'日式木質', title:'午後木影', space:'客廳', tags:['侘寂','日式','木質'],
    photoPrompt:'matte greige mineral walls, smoked oak, muted beige linen, and restrained Japanese styling',
    image:'case-japanese-wood.webp', note:'米灰礦物牆、煙燻橡木、低彩亞麻'},
  {index:7, name:'北歐清新', title:'窗邊淺藍', space:'書房', tags:['北歐','清新','簡約'],
    photoPrompt:'soft white walls, pale ash wood, muted blue linen accents, and open Nordic styling',
    image:'case-nordic-fresh.webp', note:'柔白牆、白蠟木、霧藍布料'},
  {index:8, name:'日式跳色', title:'青橘唱片間', space:'客餐廳', tags:['日式','復古','跳色'],
    photoPrompt:'sage-teal walls, deep warm timber, rust-orange velvet, and low-profile Japanese vintage furnishings',
    image:'case-retro-color.webp', note:'灰青牆、深木地板、橘紅絨布'},
  {index:9, name:'現代黑白', title:'光影留白', space:'臥室', tags:['現代','簡約','黑白'],
    photoPrompt:'soft white walls, mineral-gray surfaces, clean black trim, and charcoal textiles in a monochrome palette',
    image:'case-modern-monochrome.webp', note:'礦灰地面、柔白牆、墨黑線條'},
  {index:10, name:'度假混搭', title:'海風長桌', space:'餐廳', tags:['度假','混搭','木質'],
    photoPrompt:'sand-colored tile, gray-green walls, woven rattan, warm wood, and natural linen in a tropical resort mix',
    image:'case-resort-mix.webp', note:'沙色地面、灰綠牆、藤木與亞麻'},
  {index:11, name:'沈穩輕奢', title:'暮光絨語', space:'臥室', tags:['沈穩','輕奢','現代'],
    photoPrompt:'warm taupe walls, dark walnut, dusty mauve velvet, and restrained brushed brass',
    image:'case-quiet-luxe.webp', note:'暖褐牆、胡桃木、灰紫絨布'},
];

export const styleCase = index => STYLE_CASES[index - STYLE_CASES[0].index];

// Category IDs are also stored in drafts. The six original cases above retain their IDs and gallery entries; the
// categories' wall photos are their own (12/07 風格要美), so a case keeps its picture in 原創案例.
const [japanese, nordic, retro, monochrome, resort, luxe] = STYLE_CASES;
// How each style looks in 3D comes from its palette (style-palettes.js), looked up by index.
const categories = [
  ['侘寂', 'wabi', '礦物牆、煙燻木、低彩亞麻', japanese.photoPrompt],
  ['北歐', 'nordic', '柔白牆、白蠟木、霧藍布料', nordic.photoPrompt],
  ['日式', 'japanese', '米白牆、淺木與低矮家具', 'warm whites, pale timber, and low Japanese furniture'],
  ['木質', 'oak', '暖白牆、金橡木與麻布', 'warm white walls, golden oak, and natural linen'],
  ['現代', 'modern', '中性灰、俐落輪廓與金屬', 'neutral gray, clean modern profiles, and restrained metal'],
  ['簡約', 'minimal', '霧灰、留白與簡潔線條', 'mist gray, quiet whites, and minimal furnishings'],
  ['工業', 'industrial', '清水模、黑鐵與皮革', 'exposed concrete, black steel, and aged leather'],
  ['復古', 'retro', '胡桃木牆板、芥末黃絨布、橄欖綠地毯', 'walnut-panelled walls, a mustard velvet sofa, burnt-orange armchairs, and an olive shag rug'],
  ['美式', 'american', '深藍牆、胡桃木與焦糖皮革', 'navy walls with white trim, dark walnut floors, cognac leather, and a red Persian rug'],
  ['輕奢', 'luxe', '暖褐、胡桃木與低調黃銅', luxe.photoPrompt],
  ['韓系', 'korean', '奶油白、淡木與圓弧家具', 'cream, blonde wood, and rounded Korean interiors'],
  ['黑白', 'mono', '柔白、礦灰與墨黑線條', monochrome.photoPrompt],
  ['度假', 'resort', '沙色地面、藤木、亞麻', resort.photoPrompt],
  ['歐式', 'european', '淡灰泥、人字木地板與古典線條', 'soft plaster, herringbone wood, and restrained European classical details'],
  ['沈穩', 'moody', '深木、霧灰與暖金屬', 'dark timber, muted taupe fabrics, and warm brushed metal'],
  ['波西米亞', 'boho', '陶土、藤編與層疊織物', 'terracotta, rattan, and layered natural textiles'],
  ['混搭', 'eclectic', '淺牆、暖木與灰綠布料', 'warm oak, pale walls, and mixed Nordic and Japanese fabrics'],
  ['清新', 'fresh', '透白、淺木與清淡綠色', 'airy warm white, pale oak, and fresh muted green'],
  ['粉色', 'pink', '暖粉牆、粉色磨石與莓紅絨布', 'plaster-pink walls, a pink terrazzo floor, and raspberry velvet upholstery'],
  ['跳色', 'colorpop', '鈷藍牆、磨石地、紅與綠絨布', 'a cobalt-blue wall, a sunflower-yellow arch, a terrazzo floor, and red and green velvet'],
  ['鄉村', 'country', '灰綠櫥櫃、石材地與自然木', 'sage-green shaker cabinets, a limestone floor, dark timber beams, and natural wood'],
];

// Each category shows one photo on the 挑風格 wall (imagery/styles/<photo>-600|1000.webp, sources in ASSETS.md).
export const STYLE_CATEGORIES = categories.map(([name,photo,note,photoPrompt], order) => ({
  index:12 + order, name, photo, image:'styles/' + photo + '-1000.webp', note, photoPrompt,
}));

// The order of the 挑風格 wall (display only; the numbers above never move). A phone's first screen mixes a dark and a
// colourful photo (工業, 跳色) in with the calm ones, so the wall does not open as six beige rooms (QA 52fbcdb).
const WALL_ORDER = ['侘寂', '北歐', '工業', '日式', '木質', '跳色', '現代', '簡約', '黑白', '復古', '美式', '輕奢', '韓系', '度假', '歐式',
  '沈穩', '波西米亞', '混搭', '清新', '粉色', '鄉村'];
export const STYLE_WALL = WALL_ORDER.map(name => STYLE_CATEGORIES.find(category => category.name === name));

export const STYLE_PRESETS = [...STYLE_CASES, ...STYLE_CATEGORIES];
export const stylePreset = index => STYLE_PRESETS[index - STYLE_PRESETS[0].index];
