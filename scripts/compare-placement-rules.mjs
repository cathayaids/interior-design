import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import { evaluatePlacements } from '../prototype/fast-route/lib/placement-validation.js';
import { fixtureRooms } from '../prototype/fast-route/test/fixtures/placement-rooms.mjs';

function signature({ findings, checks, applicable }) {
  return { applicable, findings, checks };
}

/** Compare validation output for frozen synthetic rooms; rulesVersion is shown once in the report. */
export function comparePlacementRules(before, after) {
  if (before.version === after.version && !isDeepStrictEqual(before, after)) {
    throw new RangeError('Rule changes require a new profile version');
  }
  const differences = fixtureRooms.flatMap((room) => {
    const oldResult = signature(evaluatePlacements({ ...room, profile: before }));
    const newResult = signature(evaluatePlacements({ ...room, profile: after }));
    return isDeepStrictEqual(oldResult, newResult) ? []
      : [{ room: room.id, before: oldResult, after: newResult }];
  });
  return { before: before.version, after: after.version, roomsChecked: fixtureRooms.length, differences };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) {
    console.error('Usage: node scripts/compare-placement-rules.mjs before.json after.json');
    process.exitCode = 2;
  } else {
    const [before, after] = await Promise.all(process.argv.slice(2).map(async (path) => JSON.parse(await readFile(path, 'utf8'))));
    console.log(JSON.stringify(comparePlacementRules(before, after), null, 2));
  }
}
