import { FINISHES } from './edit-furniture-catalog.js';

const floorOptions = [
  [/^(?:(?:深|淺)?灰色?|灰色系)?(?:滿鋪)?(?:地毯|方塊地毯|地毯磚)$/, {floor:'#817e7a', floorType:'carpet'}],
  [/^(?:深色|深棕色|深咖啡色)(?:實木|木質|木紋|木)地板$/, 'dark'],
  [/^(?:淺色|原木色|淺棕色)(?:實木|木質|木紋|木)地板$/, 'light'],
  [/^(?:實木|木質|木紋|木)地板$/, {floor:'#c9a77c', floorType:'wood'}],
  [/^(?:清水模|水泥|混凝土)(?:地坪|地板)?$/, 'mineral'],
  [/^(?:米色|灰色|白色)?(?:石材質感|石紋)?(?:磁磚|地磚|瓷磚)(?:地坪|地板)?$/, {floor:'#c6beb1', floorType:'tile'}],
];
const wallOptions = [
  // 塗裝牆面 is the same painted wall the photo reader also calls 乳膠漆 or 漆面牆 (#95).
  [/^(?:白色|米白色?|暖白色?)(?:乳膠漆|塗料|塗裝牆面|塗裝牆|漆面牆|牆面|牆)$/, 'warm'],
  [/^(?:淺灰色?|淡灰色?)(?:乳膠漆|塗料|塗裝牆面|塗裝牆|漆面牆|牆面|牆)$/, 'grey'],
  [/^(?:清水模|混凝土|礦物塗料)(?:牆面|牆)?$/, 'mineral'],
  [/^(?:米色|灰色|白色)?(?:石材質感|石紋)?(?:磁磚|壁磚|瓷磚)(?:牆面|牆)?$/, {wall:'#d7cfc2', wallType:'tile'}],
];

export const photoFinishFields = {floorMaterial:'地板材質', wallMaterial:'牆面材質'};

/** Map supported, unambiguous surfaces onto renderer finishes. Mixed/unknown materials stay observations. */
export function photoFinish(field, value) {
  if (typeof value !== 'string' || !Object.hasOwn(photoFinishFields, field)) return null;
  const floor = field === 'floorMaterial';
  const options = floor ? floorOptions : wallOptions;
  const finish = options.find(([pattern]) => pattern.test(value.trim()))?.[1];
  if (!finish) return null;
  const surface = floor ? 'floor' : 'wall';
  const look = typeof finish === 'string' ? FINISHES[surface].options.find(option => option.id === finish).look : finish;
  return floor ? {...look, floorTex:undefined, proposalFloor:true, existingFloor:true}
    : {...look, wallTex:undefined, proposalWall:true};
}

export function photoFinishLook(space, edits) {
  const result = {};
  if (space?.source !== 'photo' || edits?.style?.name) return result;
  const photos = space.photos ?? [];
  for (const [field,surface] of [['floorMaterial','floor'], ['wallMaterial','wall']]) {
    if (edits?.materials?.[surface] != null || (surface === 'wall' && edits?.materials?.['wall:north'] != null)) continue;
    const mediaId = space.photoApplied?.[field];
    if (!mediaId) continue;
    const analysis = photos.find(photo => photo.mediaId === mediaId)?.analysis;
    if (analysis?.review?.[field] !== 'rejected') Object.assign(result, photoFinish(field, analysis?.[field]));
  }
  return result;
}
