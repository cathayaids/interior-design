import { resolvePlacementClearance } from './placement-catalog.js';
import { EPSILON, dot, footprint, heightOverlap, outsidePolygon, outsideRoom, planarOverlap, translatedBox, wallGap } from './placement-geometry.js';
import { PLACEMENT_RULES, RULE, validatePlacementRules } from './placement-rules.js';

const DIRECTIONS = { front: [1, 1], back: [1, -1], left: [0, -1], right: [0, 1] };
const DATA_RANK = { unverified: 0, derived: 1, verified: 2 };
const combineData = (a, b) => DATA_RANK[a] < DATA_RANK[b] ? a : b;
const dataOf = (source) => ['measured', 'written', 'stated'].includes(source) ? 'verified' : 'derived';
const cm = (metres) => Math.ceil((metres - EPSILON) * 100);
const validSize = (...values) => values.every((value) => Number.isFinite(value) && value > 0);
const ownCategory = (profile, key) => Object.hasOwn(profile.categories, key) ? profile.categories[key] : undefined;

function resolvePiece(placement, profile) {
  const { item, variant, size, y, turn = 0, x, z } = placement;
  const categoryId = item?.category;
  const category = ownCategory(profile, categoryId);
  const catalogSize = variant?.size ?? item?.size;
  const dimensions = catalogSize
    ? { w: catalogSize.w / 100, d: catalogSize.d / 100, h: catalogSize.h / 100 } : size;
  const sizeSource = variant?.size ? variant.sizeSource : item?.sizeSource;
  const wall = variant?.wall ?? item?.wall;
  const bottom = y ?? (['ceiling', 'mounted', 'on-surface'].includes(wall) ? undefined : 0);
  const box = dimensions && validSize(dimensions.w, dimensions.d) && [x, z, turn].every(Number.isFinite)
    ? footprint({ x, z, turn, ...dimensions }) : null;
  const band = Number.isFinite(bottom) && validSize(dimensions?.h) ? [bottom, bottom + dimensions.h] : null;
  return { ...placement, categoryId, category, wall, box, band, data: catalogSize ? dataOf(sizeSource) : 'derived' };
}

function allowedPair(a, b) {
  const overlap = a.category?.overlap;
  if (overlap === 'underlay') {
    return a.band[0] <= b.band[0] + EPSILON && a.band[1] < b.band[1] - EPSILON;
  }
  return overlap === 'tuck-under' && b.category?.supportsTuckUnder === true
    && Math.abs(a.band[0] - b.band[0]) <= EPSILON;
}

function findings(report, profile, { mode, previous } = {}) {
  const ruleChanged = mode === 'reopen' && previous?.rulesVersion !== profile.version;
  report.rulesUpdated = ruleChanged;
  const conflictKey = ({ ruleId, objects, direction }) => JSON.stringify([ruleId, [...objects].sort(), direction]);
  const priorConflicts = new Set((previous?.findings ?? []).filter((f) => f.severity === 'conflict').map(conflictKey));
  const assessed = new Map();
  function add(ruleId, objects, data, { hard = false, deficit = Infinity, direction, suggestion, linkedRules } = {}) {
    const buffered = deficit <= profile.bufferCm / 100 + EPSILON;
    const entry = { ruleId, objects, data, severity: 'warning', message: RULE[ruleId], suggestion };
    if (direction) entry.direction = direction;
    if (linkedRules) entry.linkedRules = linkedRules;
    if (Number.isFinite(deficit)) entry.deficitCm = cm(deficit);
    if (hard && !buffered && !(ruleChanged && !priorConflicts.has(conflictKey(entry)))) entry.severity = 'conflict';
    report.findings.push(entry);
  }
  function assess(ruleId, objects, data, direction) {
    const key = JSON.stringify([ruleId, objects, direction]);
    if (!assessed.has(key)) assessed.set(key, { ruleId, objects, data, ...(direction ? { direction } : {}) });
  }
  report.checks = [];
  return { add, assess, finish: () => report.checks.push(...assessed.values()) };
}

function checkSolidPairs(pieces, { assess, add }) {
  const rule = 'placement.collision';
  for (const [index, a] of pieces.entries()) {
    for (const b of pieces.slice(index + 1)) {
      const objects = [a.id, b.id];
      if (!a.box || !b.box) { assess(rule, objects, 'unverified'); continue; }
      const overlap = planarOverlap(a.box, b.box);
      const data = combineData(a.data, b.data);
      if (overlap <= EPSILON) { assess(rule, objects, data); continue; }
      if (!a.band || !b.band) { assess(rule, objects, 'unverified'); continue; }
      assess(rule, objects, data);
      const depth = Math.min(overlap, heightOverlap(a.band, b.band));
      if (depth <= EPSILON || allowedPair(a, b) || allowedPair(b, a)) continue;
      add(rule, objects, data, { hard: true, deficit: depth, suggestion: `沿最短分離方向把其中一件移開至少 ${cm(depth)} 公分。` });
    }
  }
}

const outsideBoundary = (box, bounds) => bounds.polygon ? outsidePolygon(box, bounds.polygon) : outsideRoom(box, bounds.box);

function checkRoom(piece, geometry, { assess, add }) {
  const { box, band, data, id } = piece;
  const { bounds, zones, walls } = geometry;
  const outsideData = bounds && box ? combineData(data, bounds.data) : 'unverified';
  assess('placement.outside', [id, 'room'], outsideData);
  if (outsideData !== 'unverified') {
    const deficit = Math.max(outsideBoundary(box, bounds), band && bounds.h ? Math.max(-band[0], band[1] - bounds.h) : 0);
    if (deficit > EPSILON) add('placement.outside', [id, 'room'], outsideData, {
      hard: true, deficit, suggestion: `把家具往房內移或降低至少 ${cm(deficit)} 公分。`,
    });
  }
  for (const kind of ['door', 'window', 'aisle', 'column']) {
    const rule = `placement.${kind}`;
    const present = zones?.filter((zone) => zone.kind === kind);
    if (!present?.length) {
      assess(rule, [id, 'room'], box && geometry.verifiedEmptyZones?.includes(kind) ? data : 'unverified');
      continue;
    }
    for (const zone of present) {
      const objects = [id, zone.id];
      const horizontal = box && zone.box ? planarOverlap(box, zone.box) : null;
      const zoneData = horizontal === null || (horizontal > EPSILON && (!band || !zone.band))
        ? 'unverified' : combineData(data, zone.data);
      assess(rule, objects, zoneData);
      if (zoneData === 'unverified' || horizontal <= EPSILON) continue;
      const deficit = Math.min(horizontal, heightOverlap(band, zone.band));
      if (deficit > EPSILON) add(rule, objects, zoneData, {
        hard: true, deficit, suggestion: `把家具向區域外移至少 ${cm(horizontal)} 公分，或改用較小的款式。`,
      });
    }
  }
  if (!['require', 'mounted'].includes(piece.wall)) return;
  const wallRule = 'placement.wall';
  const geometryKnown = box && band && Array.isArray(walls);
  assess(wallRule, [id, 'room'], geometryKnown ? data : 'unverified');
  if (!geometryKnown) return;
  const eligible = walls.filter((wall) => wall.y <= band[0] + EPSILON && wall.y + wall.h >= band[1] - EPSILON);
  const gaps = eligible.map((wall) => ({ id: wall.id, gap: wallGap(box, wall.segment) })).sort((a, b) => a.gap - b.gap);
  const nearest = gaps[0];
  if (nearest && nearest.gap <= EPSILON) return;
  const width = box.half[0] * 2;
  const anyLongEnough = eligible.some(({ segment: [a, b] }) => Math.hypot(b[0] - a[0], b[1] - a[1]) + EPSILON >= width);
  add(wallRule, [id, nearest?.id ?? 'room'], data, {
    hard: true, deficit: nearest?.gap, linkedRules: !anyLongEnough && piece.required ? ['placement.required', wallRule] : undefined,
    suggestion: anyLongEnough
      ? '旋轉或移動家具，讓整個背面落在可用的牆段上。'
      : `可用牆段需要至少 ${cm(width)} 公分，請選較窄的款式，或放寬必需靠牆的條件。`,
  });
}

function clearanceRules(piece, direction) {
  const category = piece.category?.publication === 'frozen' ? piece.category : null;
  const rule = resolvePlacementClearance(piece.item, piece.variant, category, direction);
  if (!rule) return [];
  return rule.comfortCm === undefined ? [rule] : [
    rule, { ...rule, cm: rule.comfortCm, kind: 'comfort', shareable: true },
  ];
}

function clearanceAreas(piece, assess) {
  const areas = [];
  let hasRules = false;
  for (const [direction, [index, sign]] of Object.entries(DIRECTIONS)) {
    for (const rule of clearanceRules(piece, direction)) {
      hasRules = true;
      const ruleId = `placement.${rule.kind}`;
      if (!piece.box || !piece.band) {
        assess(ruleId, [piece.id], 'unverified', direction);
        continue;
      }
      const total = rule.cm / 100;
      const data = combineData(piece.data, dataOf(rule.source));
      assess(ruleId, [piece.id], data, direction);
      if (total > EPSILON) areas.push({ direction, index, sign, piece, rule, total, data,
        box: translatedBox(piece.box, index, sign, total) });
    }
  }
  if (!hasRules) {
    assess('placement.access', [piece.id], 'unverified');
  }
  return areas;
}

function addClearanceFinding(area, id, data, deficit, add, penetration = deficit) {
  add(`placement.${area.rule.kind}`, [area.piece.id, id], data, {
    hard: area.rule.kind === 'access', deficit: penetration, direction: area.direction,
    suggestion: `往家具的${{ front: '前', back: '後', left: '左', right: '右' }[area.direction]}側留 ${cm(area.total)} 公分。請將障礙移開至少 ${cm(deficit)} 公分，或調整家具位置。`,
  });
}

function checkClearances(pieces, geometry, { add, assess }) {
  const allAreas = pieces.flatMap((piece) => clearanceAreas(piece, assess));
  for (const [index, area] of allAreas.entries()) {
    const { piece, box, rule, data, direction } = area;
    const ruleId = `placement.${rule.kind}`;
    const bounds = geometry.bounds;
    if (bounds && !rule.against) {
      const deficit = outsideBoundary(box, bounds);
      if (deficit > EPSILON) addClearanceFinding(area, 'room', combineData(data, bounds.data), deficit, add);
    }
    for (const other of pieces) {
      if (piece === other || (rule.against && rule.against !== other.categoryId)) continue;
      if (rule.except?.includes(other.categoryId)) continue;   // e.g. bedside tables beside the bed's head
      if (rule.seating && other.hostId === piece.id && other.category?.overlap === 'tuck-under') continue;
      if (!other.box || !other.band) {
        assess(ruleId, [piece.id, other.id], 'unverified', direction);
        continue;
      }
      if (allowedPair(other, piece) && other.category?.overlap === 'underlay') continue;
      const penetration = planarOverlap(box, other.box);
      if (penetration <= EPSILON || heightOverlap(piece.band, other.band) <= EPSILON) continue;
      // The deficit is the translation along the defined direction; shallow side incursions also get the buffer.
      const normal = box.axes[area.index];
      const gap = area.sign * dot(other.box.center.map((v, i) => v - box.center[i]), normal)
        + box.half[area.index] - other.box.half.reduce((total, half, i) => total + half * Math.abs(dot(other.box.axes[i], normal)), 0);
      const deficit = area.total - gap;
      addClearanceFinding(area, other.id, combineData(data, other.data), deficit, add, penetration);
    }
    if (rule.against) continue;
    for (const zone of geometry.zones ?? []) {
      if (!['aisle', 'door', 'column'].includes(zone.kind) || (zone.kind === 'aisle' && rule.shareable)) continue;
      const horizontal = zone.box ? planarOverlap(box, zone.box) : null;
      if (horizontal === null || (horizontal > EPSILON && !zone.band)) {
        assess(ruleId, [piece.id, zone.id], 'unverified', direction);
      } else if (horizontal > EPSILON && heightOverlap(piece.band, zone.band) > EPSILON) {
        addClearanceFinding(area, zone.id, combineData(data, zone.data), horizontal, add);
      }
    }
    for (const other of allAreas.slice(index + 1)) {
      // placement-v2: two clearance areas conflict only when neither is shareable (a walkway can be standing space).
      if (!other.box || piece === other.piece || other.rule.against || rule.shareable || other.rule.shareable) continue;
      const deficit = planarOverlap(box, other.box);
      if (deficit <= EPSILON || heightOverlap(piece.band, other.piece.band) <= EPSILON) continue;
      const target = rule.kind === 'access' && other.rule.kind === 'comfort' ? other : area;
      const partner = target === area ? other : area;
      addClearanceFinding(target, partner.piece.id, combineData(data, other.data), deficit, add);
    }
  }
}

function checkRoomMeasurements(pieces, measurements, thresholds, { assess, add }) {
  const { aisleWidths, doorBedGaps } = measurements ?? {};
  const { aisle, doorBed } = thresholds ?? {};
  const validMeasurement = (n) => Number.isFinite(n) && n >= 0;
  if (aisle && !aisleWidths?.length) assess('placement.aisle-width', ['room'], 'unverified');
  for (const { aisleId, blockerId, widthCm, source } of aisle ? aisleWidths ?? [] : []) {
    const objects = [aisleId, blockerId ?? 'room'];
    const data = validMeasurement(widthCm) ? dataOf(source) : 'unverified';
    assess('placement.aisle-width', objects, data);
    assess('placement.aisle-comfort', objects, data);
    if (data === 'unverified' || widthCm + EPSILON * 100 >= aisle.recommendedCm) continue;
    const hard = aisle.minCm - widthCm > EPSILON * 100;
    const target = hard ? aisle.minCm : aisle.recommendedCm;
    add(hard ? 'placement.aisle-width' : 'placement.aisle-comfort', objects, data, {
      hard, deficit: (target - widthCm) / 100, suggestion: `將走道淨寬增加至 ${target} 公分。`,
    });
  }
  if (!doorBed) return;
  for (const bed of pieces.filter(({ categoryId }) => categoryId === 'bed')) {
    const gaps = doorBedGaps?.filter(({ bedId }) => bedId === bed.id);
    if (!gaps?.length) assess('placement.door-bed', [bed.id, 'room'], 'unverified');
    for (const { doorId, gapCm, source } of gaps ?? []) {
      const objects = [doorId, bed.id];
      const data = validMeasurement(gapCm) ? dataOf(source) : 'unverified';
      assess('placement.door-bed', objects, data);
      const deficit = (doorBed.recommendedCm - gapCm) / 100;
      if (data !== 'unverified' && deficit > EPSILON) add('placement.door-bed', objects, data, {
        deficit, suggestion: `將床和門的距離增加至 ${doorBed.recommendedCm} 公分。`,
      });
    }
  }
}

function checkSupport(pieces, { add, assess }) {
  for (const piece of pieces) {
    if (['ceiling', 'mounted'].includes(piece.wall)) continue;
    if (!piece.band || !piece.box) {
      if (piece.wall === 'on-surface') assess('placement.support', [piece.id, 'support'], 'unverified');
      continue;
    }
    if (piece.band[0] <= EPSILON) continue;
    const candidates = pieces.filter((other) => other !== piece && other.box && other.band
      && Math.abs(other.band[1] - piece.band[0]) <= EPSILON
      && planarOverlap(piece.box, other.box) > EPSILON);
    if (!candidates.length) {
      add('placement.support', [piece.id, 'support'], piece.data, {
        hard: true,
        suggestion: '將家具放回支撐面範圍內，或移至地面擺放。',
      });
      continue;
    }
    let bestSupport = candidates[0];
    let minDeficit = outsideRoom(piece.box, bestSupport.box);
    for (const candidate of candidates.slice(1)) {
      const deficit = outsideRoom(piece.box, candidate.box);
      if (deficit < minDeficit) {
        minDeficit = deficit;
        bestSupport = candidate;
      }
    }
    if (minDeficit > EPSILON) {
      add('placement.support', [piece.id, bestSupport.id], combineData(piece.data, bestSupport.data), {
        hard: true,
        deficit: minDeficit,
        suggestion: '家具尺寸超出支撐面，請換較大的支撐面或改放地面。',
      });
    }
  }
}

function resolvedGeometry(geometry) {
  const boxOf = (record) => validSize(record.w, record.d) && [record.x, record.z, record.turn ?? 0].every(Number.isFinite)
    ? footprint(record) : null;
  const room = geometry.bounds;
  const polygon = room?.polygon?.length >= 3 && room.polygon.every((p) => p.length === 2 && p.every(Number.isFinite))
    ? room.polygon : null;
  const bounds = room && boxOf(room);
  return {
    ...geometry,
    bounds: polygon || bounds ? { h: room.h, polygon, box: bounds, data: dataOf(room.source) } : null,
    zones: geometry.zones?.map((zone) => ({ ...zone, box: boxOf(zone), data: dataOf(zone.source),
      band: Number.isFinite(zone.y) && validSize(zone.h) ? [zone.y, zone.y + zone.h] : null })),
  };
}

function checkRequirements(pieces, { requiredIds, lockedIds, current }, { add, assess }) {
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));
  const currentById = new Map(current?.map((piece) => [piece.id, piece]));
  for (const id of requiredIds) {
    assess('placement.required', [id, 'room'], 'verified');
    if (!byId.has(id)) add('placement.required', [id, 'room'], 'verified', {
      hard: true, suggestion: '保留必需家具並試另一個位置或款式。',
    });
  }
  const lockedFields = ({ item, variant, x, z, y, turn, size }) => [
    item?.id, variant?.id ?? variant?.index, x, z, y ?? 0, turn ?? 0, size?.w, size?.d, size?.h,
  ];
  for (const id of lockedIds) {
    const original = currentById.get(id), next = byId.get(id);
    if (!original) throw new RangeError('Unknown locked placement');
    assess('placement.locked', [id, 'room'], 'verified');
    if (!next || lockedFields(original).some((value, i) => value !== lockedFields(next)[i])) {
      add('placement.locked', [id, 'room'], 'verified', { hard: true, suggestion: '復原原款式及位置，或先解除家具鎖定。' });
    }
  }
}

/** Evaluate trusted, server-resolved catalog records and room inputs. Lengths in geometry/placements are metres. */
export function evaluatePlacements({ placements, geometry = {}, profile = PLACEMENT_RULES, mode = 'apply', previous,
  requiredIds = [], lockedIds = [], current }) {
  const profileErrors = validatePlacementRules(profile);
  if (profileErrors.length) throw new TypeError(profileErrors.join(' / '));
  const required = new Set(requiredIds);
  const pieces = placements.map((placement) => resolvePiece({ ...placement, required: required.has(placement.id) }, profile));
  if (pieces.some(({ id }) => typeof id !== 'string' || !id) || new Set(pieces.map(({ id }) => id)).size !== pieces.length) {
    throw new RangeError('Placements require unique IDs');
  }
  const room = resolvedGeometry(geometry);
  const report = { rulesVersion: profile.version, findings: [], applicable: true };
  const record = findings(report, profile, { mode, previous });
  checkRequirements(pieces, { requiredIds: required, lockedIds: new Set(lockedIds), current }, record);
  for (const piece of pieces) checkRoom(piece, room, record);
  checkSupport(pieces, record);
  checkSolidPairs(pieces, record);
  checkClearances(pieces, room, record);
  checkRoomMeasurements(pieces, room.measurements, profile.room, record);
  record.finish();
  report.applicable = !report.findings.some(({ severity }) => severity === 'conflict');
  if (report.rulesUpdated) report.rulesUpdateMessage = '依新版擺位規則有新提示。';
  return report;
}
