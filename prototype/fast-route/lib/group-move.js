// AD-099: move several pieces by one shift, as one step.
// Checking each move on its own against the room as it is would call a piece that moves along with its neighbour a
// collision. So the whole group is written first, nearest-to-the-direction first, and every member is then checked
// where it ends up, in the finished room. Pure: nothing is written; the caller records `cmds` as one history step.
import { apply, editableItems, nameOf, validate } from './edit-commands.js';

const SAME = 1e-4;
const no = (reason) => ({ ok: false, reason });
const itemsOf = (room) => new Map(editableItems(room).filter((item) => item.piece).map((item) => [item.key, item]));

/**
 * @param {object} room   the room as validate sees it ({…geometry, space, edits})
 * @param {string[]} keys the pieces to move (two or more, drawing keys)
 * @param {number} dx metres, drawing x
 * @param {number} dz metres, drawing z
 * @returns {{ok:false, reason:string} | {ok:true, edits:object, cmds:object[], keys:string[]}}
 */
export function planGroupMove(room, keys, dx, dz) {
  const unique = [...new Set(keys)];
  if (unique.length < 2) return no('一起移動需要選兩件以上。');
  if (![dx, dz].every(Number.isFinite)) return no('移動需要位置。');
  const space = room.space ?? '客廳';
  const start = itemsOf(room);
  // Fixed fittings, locked and removed pieces never join; one of them anywhere in the group refuses the whole step.
  for (const key of unique) {
    const item = start.get(key);
    const label = nameOf(key, space);
    if (!item || item.removed) return no(`目前配置沒有${label}。`);
    if (item.fixed || !item.movable) return no(`${label}不能移動，不能一起移。`);
    const at = item.piece;
    const own = validate(room, { op: 'move', target: key, x: at.x, z: at.z });   // locked, fixed, not movable: the same words as one piece
    if (!own.ok) return no(own.reason);
  }
  const wanted = new Map(unique.map((key) => [key, { x: start.get(key).piece.x + dx, z: start.get(key).piece.z + dz }]));
  const ordered = [...unique].sort((a, b) => (wanted.get(b).x * dx + wanted.get(b).z * dz) - (wanted.get(a).x * dx + wanted.get(a).z * dz));
  let edits = room.edits;
  const cmds = [];
  for (const key of ordered) {
    const now = itemsOf({ ...room, edits }).get(key)?.piece;
    const to = wanted.get(key);
    if (!now) return no(`目前配置沒有${nameOf(key, space)}。`);
    if (Math.hypot(now.x - to.x, now.z - to.z) < SAME) continue;   // a bedside table that went along with its bed
    const cmd = { op: 'move', target: key, x: to.x, z: to.z };
    edits = apply(edits, cmd, { ...room, edits });
    cmds.push(cmd);
  }
  if (!cmds.length) return no('位置沒有變。');
  const finished = { ...room, edits };
  const end = itemsOf(finished);
  for (const key of unique) {
    const at = end.get(key)?.piece, to = wanted.get(key);
    if (!at || Math.hypot(at.x - to.x, at.z - to.z) > 0.01) return no(`放不下：${nameOf(key, space)}移到那裡會超出房間。`);
    const verdict = validate(finished, { op: 'move', target: key, x: at.x, z: at.z });
    if (!verdict.ok) return no(verdict.reason);
    if (verdict.clamped) return no(`放不下：${nameOf(key, space)}會碰到牆或別的家具。`);
  }
  return { ok: true, edits, cmds, keys: unique };
}

/** One line for the history and the notice. */
export const groupMoveLabel = (count) => `${count} 件家具已一起移動`;
