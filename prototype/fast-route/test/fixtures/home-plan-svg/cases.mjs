// Inputs for the wholeHomePlan baselines (the *.svg files next to this one). The files were written from the
// function as it was before it took an overlay; home-plan-svg.test.mjs checks that the output still matches them.
import { compileGenerativeHome } from '../../../lib/generative-home.js';
import { layoutAnalysis } from '../../../lib/entry-presets.js';
import { planResponseFromAnalysis } from '../../../lib/plan.js';
import { houseAAnalysis } from '../plan/house-a.mjs';

/** The common 2房1廳 at 25 坪 as the page holds it: read like an upload, then marked as a preset. */
export function presetHome(id, ping) {
  const home = planResponseFromAnalysis(layoutAnalysis(id, ping)).homeModel;
  home.source = {...home.source, kind:'preset'};
  return home;
}

/** Family B from generative-home.test.mjs: an open kitchen beside the living room and a separate study. */
function familyB() {
  const room = (id, name, kind, x, z, w, d, h = 2.8) => ({id, name, kind, x, z, w, d, h});
  const rooms = [room('living', '客廳', '客廳', -4, 0, 4, 4), room('kitchen', '開放廚房', '廚房', 0, 0, 3, 4),
    room('study', '安靜書房', '書房', -4, 4, 4, 3, 3.1)];
  const requested = rooms.map(({id, name, kind}) => ({id, name, kind}));
  requested[2].h = '3.1';
  const result = compileGenerativeHome({rooms, doors:[{from:'living', to:'kitchen', kind:'opening'}, {from:'study', to:'living'}]},
    {rooms:requested, requiredDoors:[{from:'living', to:'kitchen', kind:'opening'}], allowCorridor:false});
  if (!result.ok) throw new Error(result.message);
  return result.home;
}

/** name → [home, selected, notes] */
export const CASES = {
  'preset-2r1l-25': () => [presetHome('2r1l', 25), 'r4', [{point:[2, -3], n:1, ok:false}, {point:[6, -7], n:2, ok:true}]],
  'generative-family-b': () => [familyB(), 'study', []],
  'upload-house-a': () => {
    const home = planResponseFromAnalysis(houseAAnalysis).homeModel;
    return [home, home.rooms[0].id, [{point:home.rooms[0].polygon[0], n:3, ok:true}]];
  },
};
