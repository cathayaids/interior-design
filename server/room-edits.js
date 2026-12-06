// Run edit commands against a room's state the way the editor does (oak.js runCommand): the same editing step,
// prototype/fast-route/lib/edit-session.js (AD-113), over the shared edit-commands.js rules. Each command is validated
// against the evolving state and only the valid ones are applied.
// Not here: the living room's sofa and chair colourways, which the editor keeps on the draft (meta), not in RoomState.
import { normalizeRoomState, setCatalog } from '../prototype/fast-route/lib/edit-commands.js';
import { piecesFor } from '../prototype/fast-route/lib/edit-furniture-catalog.js';
import { applyEditStep, checkEdit, editLabel } from '../prototype/fast-route/lib/edit-session.js';
import { projectCatalog } from './project-catalog.js';

let catalogLoaded = false;
function loadCatalog() {
  if (catalogLoaded) return;
  // One catalogue per process (edit-commands.js keeps it in module state), the same files as the editor.
  const { styles, measured } = projectCatalog();
  setCatalog(styles, measured);
  catalogLoaded = true;
}

const LEGACY_REASON = '客廳的沙發和單椅換款、換材質目前只能在頁面上改。';

/**
 * @param {{ space: string, geometry: object }} room
 * @param {object} state  current RoomState
 * @param {object[]} commands
 * @returns {{ state: object, results: { ok, label, reason, warnings, clamped }[], labels: string[], applied: object[] }}
 */
export function runCommands(room, state, commands) {
  loadCatalog();
  let current = normalizeRoomState(state);
  const results = [], labels = [], applied = [];
  for (const cmd of commands) {
    const target = { ...room.geometry, space: room.space, edits: current };
    const label = editLabel(cmd ?? {}, cmd ?? {}, target);
    if (room.space === '客廳' && piecesFor('客廳')[cmd?.target]?.legacy && (cmd.op === 'swap' || cmd.op === 'material')) {
      results.push({ ok: false, label, reason: LEGACY_REASON, warnings: [], clamped: null });
      continue;
    }
    let verdict;
    try { verdict = checkEdit(target, cmd); } catch { verdict = { ok: false, reason: '看不懂這個修改。', warnings: [] }; }
    if (!verdict.ok) {
      results.push({ ok: false, label, reason: verdict.reason, warnings: verdict.warnings ?? [], clamped: null });
      continue;
    }
    // A move that the validator slid against a wall keeps the slid position, and a swap or material puts a removed
    // piece back, as on the page (edit-session.js).
    const { final } = verdict;
    current = applyEditStep({ room: target, edits: current, cmd, final }).edits;
    results.push({ ok: true, label, reason: '', warnings: verdict.warnings, clamped: verdict.clamped });
    labels.push(label);
    applied.push(final);
  }
  return { state: current, results, labels, applied };
}
