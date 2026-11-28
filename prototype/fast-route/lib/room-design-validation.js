import { RULE } from './placement-rules.js';
import { evaluatePlacements } from './placement-validation.js';

function replace(placements, targetId, replacement) {
  if (!placements.some(({ id }) => id === targetId)) throw new RangeError('Unknown replacement target');
  return placements.map((piece) => piece.id === targetId ? { ...replacement, id: targetId } : piece);
}

/**
 * Shared validation stage for the three planned room-propose actions. Call after the
 * handler has checked the room version and resolved its catalog, walls and dimensions.
 * Candidates are already generated; validation does not alter or persist them.
 */
export function validateRoomDesign(action, { current, candidates, targetId, requiredIds = [], lockedIds = [], ...context }) {
  if (action === 'evaluate') return evaluatePlacements({ ...context, placements: current, requiredIds });
  if (action !== 'assemble' && action !== 'alternatives') throw new RangeError('Unknown design action');

  const options = candidates.map(({ id, placements, replacement, measurements }) => {
    const pieces = action === 'assemble' ? placements : replace(current, targetId, replacement);
    return {
      optionId: id,
      validation: evaluatePlacements({
        ...context, geometry: { ...context.geometry, measurements }, placements: pieces, requiredIds, lockedIds, current,
      }),
    };
  });
  const outcome = options.some(({ validation }) => validation.applicable) ? 'ok' : 'no_fit';
  const blockers = options.flatMap(({ optionId, validation }) => validation.findings
    .filter(({ severity }) => severity === 'conflict').map((finding) => ({ optionId, ...finding })));
  if (!options.length) blockers.push({
    ruleId: 'placement.no-candidate', objects: targetId ? ['room', targetId] : ['room'],
    severity: 'conflict', data: 'unverified', message: RULE['placement.no-candidate'],
    suggestion: '請放寬款式篩選或重新產生候選方案。',
  });
  return { outcome, options, blockers };
}
