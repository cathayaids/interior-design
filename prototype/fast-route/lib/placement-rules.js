const access = (cm, shareable = false) => ({ cm, kind: 'access', shareable });
const comfort = (cm, extra = {}) => ({ cm, kind: 'comfort', shareable: true, ...extra });
const source = (kind, reference, ...links) => ({ kind, reference, links });
const frozen = (clearance, source) => ({ clearance, source, clearanceSource: 'derived', publication: 'frozen' });

const BEDROOM = 'https://www.homesandgardens.com/interior-design/bedrooms/an-expert-guide-to-bedroom-clearances-measurements-and-spacing';
const LIVING = 'https://www.homesandgardens.com/interior-design/living-rooms/a-guide-to-living-room-clearances-measurements-and-spacing';
const LOWES = 'https://www.lowes.com/n/how-to/arrange-furniture';
const WARDROBE = frozen({ front: access(76) }, source('ergonomics', 'AD-054 §5 cabinet access', BEDROOM,
  'https://codesignal.com/learn/courses/measuring-space-at-home/lessons/checking-furniture-fit'));

// placement-v2 (PO 2026-12-02, AD-054 and AD-069). Pieces face +z (catalogue-frame.js), so a bed's sides are its long
// sides. The bedside walkway is shareable: it can be a cabinet's standing space, so a bed and a wardrobe need 76 cm
// between them, not 76 + 60. Bedside tables beside the head do not block it. Only dining chairs tuck under a table.
// The desk's 107 cm comfort is the room behind the chair, in front of the desk (Houzz 42 in), not behind the desk.
// Frozen-room diff v1 → v2: Shared/interior-design/AD-054-evidence/rules-diff-v1-to-v2.json.
const BED_SIDE = { ...access(60, true), comfortCm: 76, except: ['nightA', 'nightB'] };

export const PLACEMENT_RULES = {
  version: 'placement-v2',
  bufferCm: 2,
  categories: {
    'hinged-wardrobe': WARDROBE,
    'drawer-cabinet': WARDROBE,
    bed: frozen({ side: BED_SIDE },
      source('ergonomics', 'AD-054 §5 bedside access and comfort', LOWES, BEDROOM)),
    dtable: { ...frozen({ front: { ...access(75, true), seating: true } }, source('internal', 'AD-054 §5 dining chair pull-out',
      'https://www.apartmenttherapy.com/dimensions-to-follow-proper-furniture-spacing-basics-149156', LOWES)), supportsTuckUnder: true },
    sofa: frozen({ front: comfort(40, { against: 'table' }) }, source('ergonomics', 'AD-054 §5 coffee table spacing', LIVING,
      'https://amp.cbc.ca/life/thegoods/design-by-numbers-simple-standards-to-instantly-improve-your-living-room-layout-1.4484853')),
    desk: { ...frozen({ front: { ...access(75, true), seating: true, comfortCm: 107 } },
      source('internal', 'AD-054 §5 desk access and comfort', 'https://www.houzz.com.sg/ideabooks/109239110')), supportsTuckUnder: true },
    dchair: { overlap: 'tuck-under' },
    rug: { overlap: 'underlay' },
  },
  room: {
    aisle: { minCm: 60, recommendedCm: 76, source: source('internal', 'AD-054 §5 aisle width', LIVING,
      'https://www.houzz.com/magazine/how-much-space-you-need-and-what-to-do-if-you-dont-have-it-stsetivw-vs~95713633') },
    doorBed: { recommendedCm: 91, source: source('ergonomics', 'AD-054 §5 door-to-bed distance', LOWES) },
  },
};

export const RULE = Object.freeze({
  'placement.collision': '這兩件家具的外框重疊。',
  'placement.access': '家具的操作空間不足。',
  'placement.comfort': '家具的建議間距不足。',
  'placement.outside': '家具超出房間可擺放範圍。',
  'placement.door': '家具擋住門片或門口。',
  'placement.window': '家具擋住窗戶可使用的範圍。',
  'placement.aisle-width': '走道未達最低通行寬度。',
  'placement.aisle-comfort': '走道比建議通行寬度窄。',
  'placement.door-bed': '門和床之間的距離不足。',
  'placement.aisle': '家具占用走道所需的通行空間。',
  'placement.column': '家具與柱子重疊。',
  'placement.wall': '家具背面需要貼合可用的牆段。',
  'placement.required': '方案缺少必需的家具。',
  'placement.support': '家具超出支撐面的範圍，或下方沒有可用的支撐面。',
  'placement.no-candidate': '這次沒有可供驗證的配置。',
  'placement.locked': '方案移動或更換了鎖定的家具。',
});

const validSource = (source) => ['ergonomics', 'regulation', 'internal'].includes(source?.kind)
  && typeof source.reference === 'string' && Boolean(source.reference.trim());
const validCm = (cm) => Number.isSafeInteger(cm) && cm >= 0;

export function validatePlacementRules(profile) {
  const errors = [];
  if (typeof profile?.version !== 'string' || !profile.version.trim()) errors.push('version is required');
  if (!Number.isInteger(profile?.bufferCm) || profile.bufferCm < 2 || profile.bufferCm > 3) {
    errors.push('bufferCm must be 2 or 3');
  }
  if (!profile?.categories || typeof profile.categories !== 'object' || Array.isArray(profile.categories)) {
    errors.push('categories must be an object');
    return errors;
  }
  const { aisle, doorBed } = profile.room ?? {};
  if (aisle !== undefined && (!validCm(aisle?.minCm) || !validCm(aisle?.recommendedCm)
      || aisle.minCm > aisle.recommendedCm || !validSource(aisle.source))) errors.push('invalid aisle thresholds or source');
  if (doorBed !== undefined && (!validCm(doorBed?.recommendedCm) || !validSource(doorBed.source))) {
    errors.push('invalid door-to-bed threshold or source');
  }
  for (const [category, entry] of Object.entries(profile.categories)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${category}: category constraints must be an object`);
      continue;
    }
    if (entry.supportsTuckUnder !== undefined && typeof entry.supportsTuckUnder !== 'boolean') {
      errors.push(`${category}: supportsTuckUnder must be a boolean`);
    }
    if (entry.overlap !== undefined && !['blocks', 'underlay', 'tuck-under'].includes(entry.overlap)) {
      errors.push(`${category}: invalid overlap`);
    }
    if (entry.clearance === undefined) continue;
    if (!entry.clearance || typeof entry.clearance !== 'object' || Array.isArray(entry.clearance)) {
      errors.push(`${category}: clearance must be an object`);
      continue;
    }
    if (!['draft', 'frozen'].includes(entry.publication)
        || !validSource(entry.source)) {
      errors.push(`${category}: clearance requires a source and publication status`);
    }
    if (!['measured', 'written', 'derived'].includes(entry.clearanceSource)) errors.push(`${category}: invalid clearanceSource`);
    for (const [direction, rule] of Object.entries(entry.clearance)) {
      if (!rule || !['front', 'back', 'side', 'left', 'right'].includes(direction)
          || !validCm(rule.cm) || !['access', 'comfort'].includes(rule.kind) || typeof rule.shareable !== 'boolean'
          || (rule.seating !== undefined && (typeof rule.seating !== 'boolean' || !entry.supportsTuckUnder))
          || (rule.comfortCm !== undefined && (rule.kind !== 'access' || !validCm(rule.comfortCm) || rule.comfortCm < rule.cm))
          || (rule.against !== undefined && (rule.kind !== 'comfort' || typeof rule.against !== 'string' || !rule.against))
          || (rule.except !== undefined && (!Array.isArray(rule.except)
            || rule.except.some((key) => typeof key !== 'string' || !key)))) {
        errors.push(`${category}.${direction}: invalid clearance rule`);
      }
    }
  }
  return errors;
}
