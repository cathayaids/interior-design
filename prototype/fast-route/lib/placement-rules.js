const access = (cm, shareable = false) => ({ cm, kind: 'access', shareable });
const draft = (clearance) => ({
  clearance,
  clearanceSource: 'derived',
  source: { kind: 'internal', reference: 'AD-054 §5 (illustrative; pending PO source review)' },
  publication: 'draft',
});

export const PLACEMENT_RULES = {
  version: 'placement-p0.1',
  bufferCm: 2,
  categories: {
    'hinged-wardrobe': draft({ front: { ...access(60), addDepth: 'doorDepthCm' } }),
    bed: draft({ side: access(45) }),
    dchair: { ...draft({ front: access(75, true) }), overlap: 'tuck-under' },
    sofa: draft({ front: { cm: 40, kind: 'comfort', shareable: true, against: 'table' } }),
    desk: { ...draft({ front: access(75, true) }), supportsTuckUnder: true },
    'drawer-cabinet': draft({ front: { ...access(30), addDepth: 'drawerDepthCm' } }),
    chair: { overlap: 'tuck-under' },
    dtable: { supportsTuckUnder: true },
    rug: { overlap: 'underlay' },
  },
};

export const RULE = Object.freeze({
  'placement.collision': '這兩件家具的外框重疊。',
  'placement.access': '家具的操作空間不足。',
  'placement.comfort': '家具的建議間距不足。',
  'placement.outside': '家具超出房間可擺放範圍。',
  'placement.door': '家具擋住門片或門口。',
  'placement.window': '家具擋住窗戶可使用的範圍。',
  'placement.aisle': '家具占用走道所需的通行空間。',
  'placement.column': '家具與柱子重疊。',
  'placement.wall': '家具背面需要貼合可用的牆段。',
  'placement.required': '方案缺少必需的家具。',
  'placement.no-candidate': '這次沒有可供驗證的配置。',
  'placement.locked': '方案移動或更換了鎖定的家具。',
});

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
        || !['ergonomics', 'regulation', 'internal'].includes(entry.source?.kind)
        || typeof entry.source?.reference !== 'string' || !entry.source.reference.trim()) {
      errors.push(`${category}: clearance requires a source and publication status`);
    }
    if (!['measured', 'written', 'derived'].includes(entry.clearanceSource)) errors.push(`${category}: invalid clearanceSource`);
    for (const [direction, rule] of Object.entries(entry.clearance)) {
      if (!rule || !['front', 'back', 'side', 'left', 'right'].includes(direction)
          || !Number.isSafeInteger(rule.cm) || rule.cm < 0 || !['access', 'comfort'].includes(rule.kind)
          || typeof rule.shareable !== 'boolean' || (rule.addDepth !== undefined && !['doorDepthCm', 'drawerDepthCm'].includes(rule.addDepth))
          || (rule.against !== undefined && (rule.kind !== 'comfort' || typeof rule.against !== 'string' || !rule.against))) {
        errors.push(`${category}.${direction}: invalid clearance rule`);
      }
    }
  }
  return errors;
}
