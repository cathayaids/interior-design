export const STILL_MARKUP = Object.freeze({width:1536, height:1024, strokes:12, points:128, note:280});

export function normalizeStillAnnotation(value) {
  if (!Array.isArray(value?.strokes) || value.strokes.length > STILL_MARKUP.strokes ||
    typeof value.note !== 'string' || value.note.length > STILL_MARKUP.note) return null;
  const within = (coordinate, max) => Number.isInteger(coordinate) && coordinate >= 0 && coordinate <= max;
  const validPoint = point => Array.isArray(point) && point.length === 2 &&
    within(point[0], STILL_MARKUP.width) && within(point[1], STILL_MARKUP.height);
  if (!Array.from(value.strokes).every(stroke => Array.isArray(stroke) && stroke.length >= 3 &&
    stroke.length <= STILL_MARKUP.points && Array.from(stroke).every(validPoint))) return null;
  return {strokes:value.strokes.map(stroke => stroke.map(point => [...point])), note:value.note.trim()};
}
