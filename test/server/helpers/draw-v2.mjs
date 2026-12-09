// AD-086: AD-083's conversion checks now exercise the production renderer.
// The conversion keyMap only keeps the old test's piece names; no geometry is reconstructed here.
import { roomLayout } from '../../../prototype/fast-route/lib/layout.js';

export function drawV2(room, { state, keyMap }, catalog) {
  const geometry = roomLayout({ ...room, edits: state, catalog });
  const names = Object.fromEntries(Object.entries(keyMap).map(([key, id]) => [geometry.instanceKeys[id], key]));
  for (const list of ['own', 'added']) {
    for (const piece of geometry.layout[list] ?? []) piece.key = names[piece.key] ?? piece.key;
  }
  return geometry;
}
