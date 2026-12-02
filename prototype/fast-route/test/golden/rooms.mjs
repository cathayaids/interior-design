// AD-085 (F-061-5): the golden test rooms. Six room kinds × three sizes (the small one does not fit every piece),
// plus edited rooms that carry every kind of v1 edit: moves, turns (also of a companion's main piece), removed
// pieces, variants, materials, a resized rug, own pieces, added pieces, a catalogue product (curatedItems), locks
// and hidden pieces. Every edit goes through validate() and apply() like the editor, so the rooms stay legal.
import { apply, emptyRoomState, findFreeSpot, normalizeRoomState, validate } from '../../lib/edit-commands.js';
import { roomLayout } from '../../lib/layout.js';

const H = 2.8;
export const SIZES = {
  客廳: { small: [3.0, 2.6], medium: [3.6, 3.2], large: [5.6, 4.7] },
  臥室: { small: [2.6, 2.8], medium: [3.4, 3.6], large: [4.2, 3.8] },
  餐廳: { small: [2.4, 2.4], medium: [3.4, 3.0], large: [4.5, 4.0] },
  廚房: { small: [2.0, 2.2], medium: [3.0, 3.0], large: [4.2, 3.6] },
  衛浴: { small: [1.5, 2.0], medium: [2.0, 2.4], large: [2.8, 3.0] },
  書房: { small: [2.2, 2.4], medium: [3.0, 3.2], large: [4.0, 3.6] },
};
const ID = { 客廳: 'living', 臥室: 'bedroom', 餐廳: 'dining', 廚房: 'kitchen', 衛浴: 'bath', 書房: 'study' };

const plain = (space, [w, d], extra = {}) => ({ w, d, h: H, space, ...extra, edits: emptyRoomState() });
const piece = (room, key) => roomLayout(room).layout[key];

/** Apply commands one by one; a refused command fails the fixture (it would no longer test what it says). */
function edited(room, commands) {
  let current = room;
  for (const make of commands) {
    const cmd = typeof make === 'function' ? make(current) : make;
    const verdict = validate(current, cmd);
    if (!verdict.ok) throw new Error(`golden room ${room.space}: ${JSON.stringify(cmd)} refused: ${verdict.reason ?? JSON.stringify(verdict)}`);
    current = { ...current, edits: apply(current.edits, cmd, current) };
  }
  return current;
}

const product = (slotId, at, { sx, sz }) => ({
  slotId, productId: `mock-${slotId}-03`, name: '黃金測試商品', variant: '合成', unitPriceTwd: 23800,
  dimensionsMm: { width: Math.round(sx * 1000), depth: Math.round(sz * 1000), height: 450 },
  placement: { x: at.x, z: at.z, sx, sz, height: 0.45, rotationDegrees: 0 },
});

/** { id: room } — ids are stable; the golden file is keyed by them. */
export function goldenRooms() {
  const rooms = {};
  for (const [space, sizes] of Object.entries(SIZES)) for (const [size, wd] of Object.entries(sizes)) rooms[`${ID[space]}-${size}`] = plain(space, wd);
  rooms['kitchen-open'] = plain('廚房', SIZES.廚房.medium, { openKitchen: true });

  const living = plain('客廳', SIZES.客廳.large);
  const table = piece(living, 'table');
  rooms['living-edited'] = edited({ ...living, edits: normalizeRoomState({ ...emptyRoomState(),
    curatedItems: [product('table', table, { sx: 0.6, sz: 0.6 })] }) }, [
    (r) => ({ op: 'move', target: 'sofa', x: piece(r, 'sofa').x + 0.12, z: piece(r, 'sofa').z }),
    { op: 'rotate', target: 'chair', ry: Math.PI / 2 },
    { op: 'remove', target: 'plant' },
    { op: 'resize', target: 'rug', w: 2.4, d: 3.0 },
    { op: 'add', item: 'bookshelf' },
    (r) => ({ op: 'own', w: 60, d: 40, h: 45, ...findFreeSpot(r, 0.6, 0.4) }),
    { op: 'lock', target: 'sofa' },
    { op: 'hide', target: 'lamp' },
  ]);

  const bedroom = plain('臥室', SIZES.臥室.large);
  rooms['bedroom-edited'] = edited(bedroom, [
    { op: 'swap', target: 'bed', variant: 1 },
    (r) => ({ op: 'move', target: 'bed', x: piece(r, 'bed').x + 0.15, z: piece(r, 'bed').z }),
    { op: 'rotate', target: 'bed', ry: Math.PI / 2 },
  ]);

  rooms['dining-edited'] = edited(plain('餐廳', SIZES.餐廳.large), [
    (r) => ({ op: 'move', target: 'dtable', x: piece(r, 'anchor').x + 0.1, z: piece(r, 'anchor').z }),
  ]);
  rooms['bath-edited'] = edited(plain('衛浴', SIZES.衛浴.large), [
    { op: 'swap', target: 'vanity', variant: 2 },
    { op: 'material', target: 'vanity', material: 'stone' },
  ]);
  rooms['kitchen-edited'] = edited(plain('廚房', SIZES.廚房.large), [
    { op: 'material', target: 'counter', material: 'veneer' },
  ]);
  rooms['study-edited'] = edited(plain('書房', SIZES.書房.large), [
    { op: 'add', item: 'bookshelf' },
  ]);
  return rooms;
}
