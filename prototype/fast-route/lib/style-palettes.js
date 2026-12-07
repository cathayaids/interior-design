// 12/07 風格要美: the one table the 3D's looks come from. Pure data and functions (no three.js), so oak.js, scene.js,
// home3d.js and the node tests all read the same thing.
//
// Each style's colours were picked from its wall photo (imagery/styles/<key>-1000.webp): the median colour of a box on
// the floor, a lit stretch of wall, the main wood, the sofa and so on, then lifted out of the photo's shading to the
// material's own colour, since the 3D lights the room again. (Sample boxes and the check sheets:
// Shared/projects/interior-design/2026-12-07-style-beauty/frontend/tools/palette-samples.json.)
//
// A style's surfaces are finishes: a Poly Haven CC0 scan (assets/tex/<source>) recoloured to the palette colour by
// scripts/build-finish-textures.mjs into assets/tex/<style>-<role>. The baked texture's average colour is the palette
// colour, so the 3D's tint (colour ÷ average) stays near 1 and never washes out. Five texture sets per style at most:
// floor, wall, wood (furniture and wooden cabinets), sofa fabric and bed/chair fabric. Rugs, cushions and painted
// cabinets are drawn in palette colours.

export const PALETTE_VERSION = 1;

// Furniture models and shapes, by family (the 3D's existing pieces; no colours here).
const MODELS = {
  oak:     {legs:'wood', tableType:'round-wood', pendant:'dome', chairModel:'modern_arm_chair_01', tableModel:'modern_coffee_table_01', pendantModel:'modern_ceiling_lamp_01'},
  nordic:  {legs:'wood', tableType:'oval-white', pendant:'globe', chairModel:'modern_arm_chair_01', tableModel:'coffee_table_round_01', tableScale:0.66, pendantModel:'modern_ceiling_lamp_01'},
  retro:   {legs:'wood', tableType:'round-wood', pendant:'cone', chairModel:'mid_century_lounge_chair', chairScale:0.9, tableModel:'modern_coffee_table_02', tableScale:0.7, pendantModel:'modern_ceiling_lamp_01', handles:true},
  modern:  {legs:'metal', tableType:'marble', pendant:'disc', chairModel:'mid_century_lounge_chair', chairScale:0.9, tableModel:'coffee_table_round_01', tableScale:0.66, pendantModel:'modern_ceiling_lamp_01', handles:true},
  low:     {legs:'block', tableType:'low-wood', pendant:'paper', chairModel:'modern_arm_chair_01', tableModel:'modern_coffee_table_01', pendantModel:'modern_ceiling_lamp_01'},
  steel:   {legs:'metal', tableType:'slab-steel', pendant:'cone', chairModel:'mid_century_lounge_chair', chairScale:0.9, tableModel:'industrial_coffee_table', tableScale:0.72, pendantModel:'hanging_industrial_lamp'},
};

// Scans a finish can be made from (all Poly Haven, CC0; see assets/CREDITS.md), with the kind of surface each is.
export const SOURCES = {
  oak_wood_planks:'wood', wood_floor:'wood', herringbone_parquet:'wood', plank_flooring_04:'wood',
  smooth_concrete_floor:'concrete', terrazzo_tiles:'tile',
  plastered_wall:'plaster', clay_plaster:'plaster', concrete_wall_008:'concrete',
  oak_veneer_01:'veneer', walnut_veneer:'veneer', ash_veneer:'veneer', black_oak_veneer:'veneer',
  rough_linen:'fabric', poly_wool_herringbone:'fabric', velour_velvet:'velvet', brown_leather:'leather',
};

/*
 * One style. Surfaces are [source scan, colour]. `cabinet` is a colour when the cabinets are painted, else they share
 * the wood finish. `sofa` is the living room's upholstery; `bed` dresses beds, armchairs and dining seats.
 * `pillows` are the two cushion and throw colours; `rug`, `metal`, `ceramic`, `frame` (window and picture frames) are
 * colours. `models` names the furniture family.
 */
const style = (key, label, models, s) => ({key, label, photo:key, models:MODELS[models], ...s});

export const PALETTES = Object.fromEntries([
  style('wabi', '侘寂', 'low', {floor:['oak_wood_planks', '#b89a78'], wall:['clay_plaster', '#d6c8b4'], wood:['oak_veneer_01', '#5e4533'],
    sofa:['rough_linen', '#cbbca7'], bed:['rough_linen', '#dbcfbd'], fabric:'linen',
    rug:'#b49b7c', pillows:['#a89580', '#e2d8c8'], metal:'#4a4540', ceramic:'#b7aa98', frame:'#3f3a34'}),
  style('nordic', '北歐', 'nordic', {floor:['oak_wood_planks', '#d9c6a8'], wall:['plastered_wall', '#eeebe4'], wood:['ash_veneer', '#cfb48e'],
    cabinet:'#f1eee8', sofa:['rough_linen', '#9fb0b8'], bed:['rough_linen', '#ece6da'], fabric:'linen',
    rug:'#d8ccb8', pillows:['#8fa3ad', '#e9e2d4'], metal:'#2e2e2e', ceramic:'#f2eee6', frame:'#e9e5dd'}),
  style('japanese', '日式', 'low', {floor:['oak_wood_planks', '#d6bf9c'], wall:['plastered_wall', '#ece4d6'], wood:['ash_veneer', '#cdb08a'],
    sofa:['rough_linen', '#e4d9c7'], bed:['rough_linen', '#efe7da'], fabric:'linen',
    rug:'#d8c9a2', pillows:['#c9b08e', '#ddd1bb'], metal:'#3a3530', ceramic:'#d9cfc0', frame:'#cdb08a'}),
  style('oak', '木質', 'oak', {floor:['oak_wood_planks', '#c9a274'], wall:['plastered_wall', '#f1e8da'], wood:['oak_veneer_01', '#c09060'],
    sofa:['rough_linen', '#dccbac'], bed:['rough_linen', '#efe6d6'], fabric:'linen',
    rug:'#e3d6bf', pillows:['#c9a274', '#e8dcc6'], metal:'#3a3530', ceramic:'#e6dccb', frame:'#8a6a48'}),
  style('modern', '現代', 'modern', {floor:['smooth_concrete_floor', '#bdb6aa'], wall:['plastered_wall', '#ddd8cf'], wood:['oak_veneer_01', '#8a7a68'],
    cabinet:'#2f2f30', sofa:['poly_wool_herringbone', '#5e5a56'], bed:['rough_linen', '#dcd6cb'], fabric:'linen',
    rug:'#bcb2a2', pillows:['#a89c88', '#d9d0c0'], metal:'#1f1f1f', ceramic:'#d8cdb8', frame:'#232323'}),
  style('minimal', '簡約', 'nordic', {floor:['smooth_concrete_floor', '#c9c3b8'], wall:['plastered_wall', '#ebe8e2'], wood:['ash_veneer', '#c8b8a0'],
    cabinet:'#e9e6e0', sofa:['rough_linen', '#d2cdc3'], bed:['rough_linen', '#e6e1d8'], fabric:'linen',
    rug:'#d8d2c6', pillows:['#bdb5a7', '#ded8cc'], metal:'#8c8984', ceramic:'#d9d3c8', frame:'#e4e1db'}),
  style('industrial', '工業', 'steel', {floor:['wood_floor', '#4e3628'], wall:['concrete_wall_008', '#5e5249'], wood:['oak_veneer_01', '#7a5032'],
    cabinet:'#2a2826', sofa:['brown_leather', '#8a5a3a'], bed:['poly_wool_herringbone', '#6e675e'], fabric:'leather',
    rug:'#5a4a3c', pillows:['#6e675e', '#c9bba3'], metal:'#1c1b1a', ceramic:'#b8ab98', frame:'#1c1b1a', wallType:'concrete'}),
  style('retro', '復古', 'retro', {floor:['wood_floor', '#6b4430'], wall:['walnut_veneer', '#8a4a22'], wood:['walnut_veneer', '#8d4a22'],
    sofa:['velour_velvet', '#c08a2a'], bed:['velour_velvet', '#b8602e'], fabric:'velvet',
    rug:'#7a7430', pillows:['#b8602e', '#e3c58a'], metal:'#2b2621', ceramic:'#e7d6b4', frame:'#3a2a20'}),
  // The first 復古 (sage-teal wall, rust velvet): still the look of style numbers 2 (墨綠復古) and 8 (日式跳色), which
  // came before the 挑風格 wall; 19 (復古 on the wall) follows its round-2 photo above.
  style('retroteal', '復古', 'retro', {floor:['wood_floor', '#6b4430'], wall:['plastered_wall', '#93a99b'], wood:['walnut_veneer', '#7a4a30'],
    sofa:['velour_velvet', '#a5512f'], bed:['rough_linen', '#d6c6a4'], fabric:'velvet',
    rug:'#c9b38c', pillows:['#c99a3a', '#e3d3b5'], metal:'#2b2621', ceramic:'#e7d6b4', frame:'#3a2a20'}),
  style('american', '美式', 'retro', {floor:['wood_floor', '#5e3f2a'], wall:['plastered_wall', '#28344c'], wood:['walnut_veneer', '#6a4430'],
    sofa:['brown_leather', '#8a4a2a'], bed:['rough_linen', '#e8dfcf'], fabric:'leather',
    rug:'#7a2a22', pillows:['#7a2a26', '#e6dccb'], metal:'#b48a4e', ceramic:'#e6dccb', frame:'#ece6da'}),
  style('luxe', '輕奢', 'modern', {floor:['oak_wood_planks', '#a88c70'], wall:['plastered_wall', '#a99484'], wood:['walnut_veneer', '#5b4031'],
    sofa:['rough_linen', '#d6c9b8'], bed:['velour_velvet', '#8e6b6e'], fabric:'velvet',
    rug:'#c4b29c', pillows:['#8e6b6e', '#e6dccd'], metal:'#b08a5a', ceramic:'#e8e2d8', frame:'#4a3a30'}),
  style('korean', '韓系', 'low', {floor:['oak_wood_planks', '#d9c3a2'], wall:['plastered_wall', '#f1e8dc'], wood:['ash_veneer', '#d3b996'],
    cabinet:'#eee5d8', sofa:['rough_linen', '#ece4d6'], bed:['rough_linen', '#efe7da'], fabric:'linen',
    rug:'#ddd0bb', pillows:['#c9b598', '#e2d4be'], metal:'#b9a07a', ceramic:'#e9e1d4', frame:'#d3b996'}),
  style('mono', '黑白', 'modern', {floor:['smooth_concrete_floor', '#9c9890'], wall:['plastered_wall', '#ecebe7'], wood:['black_oak_veneer', '#2d2c2b'],
    sofa:['rough_linen', '#d8d6d1'], bed:['poly_wool_herringbone', '#4a4846'], fabric:'linen',
    rug:'#bdbab4', pillows:['#3f3e3c', '#e6e4df'], metal:'#1d1d1d', ceramic:'#e6e4df', frame:'#1d1d1d'}),
  style('resort', '度假', 'oak', {floor:['terrazzo_tiles', '#cdb795'], wall:['plastered_wall', '#c3cbb6'], wood:['oak_veneer_01', '#8f6a45'],
    sofa:['rough_linen', '#e6dcc4'], bed:['poly_wool_herringbone', '#b8925f'], fabric:'linen',
    rug:'#d8c8a6', pillows:['#8a9a78', '#e6dcc4'], metal:'#5a4a36', ceramic:'#e6dcc4', frame:'#8f6a45'}),
  style('european', '歐式', 'modern', {floor:['herringbone_parquet', '#9b7a58'], wall:['plastered_wall', '#ece4d6'], wood:['walnut_veneer', '#8c6c4c'],
    cabinet:'#e9e1d3', sofa:['rough_linen', '#e8e0d2'], bed:['rough_linen', '#ece5d8'], fabric:'linen',
    rug:'#d4c8b4', pillows:['#b9a48a', '#e2d8c8'], metal:'#b48a4e', ceramic:'#e8e2d8', frame:'#b48a4e'}),
  style('moody', '沈穩', 'modern', {floor:['wood_floor', '#4a3b30'], wall:['plastered_wall', '#6f6255'], wood:['walnut_veneer', '#3e2f25'],
    sofa:['rough_linen', '#8e8478'], bed:['poly_wool_herringbone', '#6e655b'], fabric:'linen',
    rug:'#6d6156', pillows:['#a08a6a', '#5e554c'], metal:'#8a6a45', ceramic:'#b9ab98', frame:'#2e2620'}),
  style('boho', '波西米亞', 'oak', {floor:['oak_wood_planks', '#a07a55'], wall:['plastered_wall', '#e2cfb6'], wood:['walnut_veneer', '#6b4a30'],
    sofa:['rough_linen', '#e3d6c2'], bed:['rough_linen', '#a4522f'], fabric:'linen',
    rug:'#9a4a32', pillows:['#b4603a', '#c9a46a'], metal:'#6a5236', ceramic:'#d9b48a', frame:'#6b4a30'}),
  style('eclectic', '混搭', 'nordic', {floor:['oak_wood_planks', '#a98763'], wall:['plastered_wall', '#e8dfd0'], wood:['oak_veneer_01', '#9a7148'],
    sofa:['rough_linen', '#8f9a86'], bed:['brown_leather', '#6b4530'], fabric:'linen',
    rug:'#cbbba0', pillows:['#d0c2a8', '#9a7148'], metal:'#3a3530', ceramic:'#d6c9b2', frame:'#6b4530'}),
  style('fresh', '清新', 'nordic', {floor:['oak_wood_planks', '#d4bf9c'], wall:['plastered_wall', '#f0eee6'], wood:['ash_veneer', '#d1b993'],
    cabinet:'#f0ede6', sofa:['rough_linen', '#a9b5a0'], bed:['rough_linen', '#ede8dc'], fabric:'linen',
    rug:'#ddd3c0', pillows:['#8fa58a', '#e8e2d4'], metal:'#b9a07a', ceramic:'#f0ede6', frame:'#e8e4da'}),
  style('pink', '粉色', 'low', {floor:['terrazzo_tiles', '#d8a698'], wall:['plastered_wall', '#e2ada0'], wood:['ash_veneer', '#c9ab88'],
    sofa:['velour_velvet', '#a83a4a'], bed:['rough_linen', '#ecd8d0'], fabric:'velvet',
    rug:'#e2c4b8', pillows:['#c46a62', '#f0d4ca'], metal:'#b48a4e', ceramic:'#e8c4ba', frame:'#4a3a36'}),
  style('colorpop', '跳色', 'retro', {floor:['terrazzo_tiles', '#d9cfc8'], wall:['plastered_wall', '#1f4fb0'], wood:['oak_veneer_01', '#b8875a'],
    sofa:['velour_velvet', '#c42a22'], bed:['velour_velvet', '#1f6a48'], fabric:'velvet',
    rug:'#e2b020', pillows:['#e8b81c', '#f0ebe4'], metal:'#1d1d1d', ceramic:'#e07a8a', frame:'#efe9e2'}),
  style('country', '鄉村', 'oak', {floor:['smooth_concrete_floor', '#8a877e'], wall:['plastered_wall', '#9da298'], wood:['oak_veneer_01', '#8a7058'],
    cabinet:'#76836f', sofa:['rough_linen', '#b9b4a6'], bed:['rough_linen', '#e4e0d6'], fabric:'linen',
    rug:'#a59c8a', pillows:['#8a3434', '#e4e0d6'], metal:'#2b2a28', ceramic:'#e8e4dc', frame:'#2f3436'}),
].map(item => [item.key, item]));

// The style numbers stored in drafts (designStyles[].index) and sent to the design service → palette. Only add to
// this; never renumber or reuse a number. 0–5: the first generative looks; 6–11: the original cases; 12–32: the 挑風格
// categories in STYLE_CATEGORIES order.
export const PALETTE_OF_INDEX = Object.freeze({
  0:'oak', 1:'minimal', 2:'retroteal', 3:'oak', 4:'japanese', 5:'nordic',
  6:'wabi', 7:'nordic', 8:'retroteal', 9:'mono', 10:'resort', 11:'luxe',
  12:'wabi', 13:'nordic', 14:'japanese', 15:'oak', 16:'modern', 17:'minimal', 18:'industrial', 19:'retro', 20:'american',
  21:'luxe', 22:'korean', 23:'mono', 24:'resort', 25:'european', 26:'moody', 27:'boho', 28:'eclectic', 29:'fresh',
  30:'pink', 31:'colorpop', 32:'country',
});

export const paletteFor = index => PALETTES[PALETTE_OF_INDEX[index]] ?? null;

// Texture sets: <style>-<role> for every surface of every palette.
const ROLES = ['floor', 'wall', 'wood', 'sofa', 'bed'];
const ROUGHNESS = {wood:0.62, concrete:0.55, tile:0.4, plaster:0.95, veneer:0.6, fabric:0.95, velvet:0.85, leather:0.55};
export const FINISHES = Object.fromEntries(Object.values(PALETTES).flatMap(palette => ROLES.map(role => {
  const [source, color] = palette[role];
  return [`${palette.key}-${role}`, {source, color, kind:SOURCES[source], roughness:ROUGHNESS[SOURCES[source]]}];
})));
/** The roughness to use when a finish's roughness map is not loaded (phones). */
export const finishRoughness = name => FINISHES[name]?.roughness ?? null;

const floorType = kind => kind === 'concrete' ? 'concrete' : kind === 'tile' ? 'tile' : 'wood';
const mixHex = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
  .toString(16).padStart(2, '0')).join('');

/**
 * The 3D look (the fields buildScene, furnishRoom and the painters read) for a style, and optionally a second style.
 * Two styles are not averaged: the first gives the floor, walls, wood and cabinets; the second the fabrics (sofa, bed,
 * armchair, rug, cushions). Every colour field is set here, so nothing of another look shows through.
 */
export function lookFromPalette(lead, second = null) {
  if (!lead) return null;
  const soft = second ?? lead, id = (palette, role) => `${palette.key}-${role}`;
  const painted = typeof lead.cabinet === 'string';
  return {
    name:lead.label, palette:lead.key, paletteVersion:PALETTE_VERSION,
    wall:lead.wall[1], wallTex:id(lead, 'wall'), wallType:lead.wallType ?? 'plaster', proposalWall:false,
    floor:lead.floor[1], floorTex:id(lead, 'floor'), floorType:floorType(SOURCES[lead.floor[0]]), proposalFloor:false,
    woodAccent:lead.wood[1], woodTex:id(lead, 'wood'),
    cabinet:painted ? lead.cabinet : lead.wood[1], cabinetWood:!painted, cabinetTex:painted ? null : id(lead, 'wood'),
    skirting:mixHex(lead.wall[1], '#000000', 0.08), sill:mixHex(lead.wall[1], '#ffffff', 0.3),
    frame:lead.frame, metal:lead.metal, ceramic:lead.ceramic, pot:lead.ceramic,
    win:'#dfe9ec',
    sofa:soft.sofa[1], sofaTex:id(soft, 'sofa'), fabric:soft.fabric,
    bed:soft.bed[1], bedTex:id(soft, 'bed'), chairFabric:soft.bed[1],
    rug:soft.rug, accent:soft.pillows[0], pillow:soft.pillows[1],
    // The furniture family's sizes, with defaults so a base style's own (a smaller table, handles) never stays on.
    chairScale:1, tableScale:1, handles:false, ...lead.models,
  };
}

/** The look for a style number, with an optional second style number (its fabrics). */
export const paletteLook = (index, secondIndex = null) =>
  lookFromPalette(paletteFor(index), secondIndex == null ? null : paletteFor(secondIndex));

/** Every colour a style number's look may use (for tests and the swatches). */
export function paletteColors(palette) {
  if (!palette) return [];
  return [palette.floor[1], palette.wall[1], palette.wood[1], palette.sofa[1], palette.bed[1],
    ...(typeof palette.cabinet === 'string' ? [palette.cabinet] : []), palette.rug, ...palette.pillows, palette.metal, palette.ceramic, palette.frame];
}
