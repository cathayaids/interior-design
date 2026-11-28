// AD-054 catalog extension. Source records use integer centimetres; the room engine uses metres.
export const CLEARANCE_DIRECTIONS = Object.freeze(['front', 'back', 'side', 'left', 'right']);
const SPEC_FIELDS = ['material', 'care', 'warranty', 'origin', 'assemblyUrl'];
const SPEC_SOURCES = ['official-site', 'catalog', 'manual'];
const CLEARANCE_SOURCES = ['measured', 'written', 'derived'];

const isRecord = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
const includesOnly = (record, keys) => Object.keys(record).every((key) => keys.includes(key));
const nonEmptyText = (value) => typeof value === 'string' && value.trim().length > 0;
const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function validateClearance(record, problems) {
  const { clearance, clearanceSource } = record;
  if (clearance === undefined && clearanceSource === undefined) return;
  if (!isRecord(clearance) || !includesOnly(clearance, CLEARANCE_DIRECTIONS)) {
    problems.push('clearance must be an object with only known directions');
    return;
  }
  if (!CLEARANCE_SOURCES.includes(clearanceSource)) problems.push('clearanceSource is required with clearance');
  for (const [direction, value] of Object.entries(clearance)) {
    if (!isRecord(value) || !includesOnly(value, ['cm', 'kind', 'shareable'])
        || !Number.isSafeInteger(value.cm) || value.cm < 0
        || !['access', 'comfort'].includes(value.kind) || typeof value.shareable !== 'boolean') {
      problems.push(`clearance.${direction} requires nonnegative integer cm, kind and shareable`);
    }
  }
}

function validateSpecs(specs, problems) {
  if (specs === undefined) return;
  if (!isRecord(specs) || !includesOnly(specs, SPEC_FIELDS)) {
    problems.push('specs accepts material, care, warranty, origin and assemblyUrl only; prices belong to offers');
    return;
  }
  for (const [key, entry] of Object.entries(specs)) {
    if (!isRecord(entry) || !includesOnly(entry, ['value', 'source', 'date']) || !nonEmptyText(entry.value)
        || !SPEC_SOURCES.includes(entry.source) || !validDate(entry.date)
        || (key === 'assemblyUrl' && !/^https?:\/\/[^\s]+$/i.test(entry.value))) {
      problems.push(`specs.${key} requires a value, official source and ISO date (assemblyUrl must be HTTP(S))`);
    }
  }
}

/** Validate optional AD-054 item or variant fields before catalog publication. */
export function validatePlacementFields(record) {
  const problems = [];
  if (!isRecord(record)) return ['item or variant must be an object'];
  validateClearance(record, problems);
  validateSpecs(record.specs, problems);
  if (record.needs !== undefined && (!Array.isArray(record.needs)
      || record.needs.some((need) => typeof need !== 'string' || !/^[a-z][a-z0-9-]*$/.test(need))
      || new Set(record.needs).size !== record.needs.length)) problems.push('needs must be a list of distinct identifiers');
  if (record.knockdown !== undefined && typeof record.knockdown !== 'boolean') problems.push('knockdown must be a boolean');
  if (record.overlap !== undefined) problems.push('overlap belongs to the category');
  return problems;
}

/** Populate only values the engine may read. A specific variant wins over its item. */
export function resolvePlacementClearance(item, variant, category, direction) {
  const keys = direction === 'left' || direction === 'right' ? [direction, 'side'] : [direction];
  for (const record of [variant, item, category]) {
    for (const key of keys) {
      const value = record?.clearance?.[key];
      if (value !== undefined) return { ...value, source: record.clearanceSource };
    }
  }
  return null;
}
