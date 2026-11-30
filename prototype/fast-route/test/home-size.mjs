// The pure part of the HomeModel test helpers (no file access), so a browser test page can use it too.
// The room `size` is HomeModel's own roomGeometry; tests pin the frame so a room's orientation stays put.
import { roomGeometry, inscribedRect } from '../lib/home-model.js';

export { inscribedRect };

/**
 * `size` for room `roomId` of `home`: roomGeometry(home, roomId) with the frame fixed to opts.rotation / opts.mirror
 * (no turn, no mirror by default) instead of the orientation roomGeometry would choose. opts.space names the room's use.
 */
export function shapeSize(home, roomId, { rotation = 0, mirror = false, space } = {}) {
  return roomGeometry(home, roomId, { frame: { rotation, mirror }, space });
}
