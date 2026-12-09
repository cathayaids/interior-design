/**
 * row key → the revision that first inserted the row (from the revision log). Rows written before the log existed, or
 * outside a publish, count as 0: they are older than anything published since. New rows sort by this, then by id, so
 * a row added later never moves in front of an existing one (editor-openapi-v2.yaml CatalogStyle.looks).
 */
export function firstRevisions(db, table) {
  const rows = db.prepare(`SELECT row_key, min(revision) AS revision FROM catalog_change WHERE tbl = ? AND op = 'insert' GROUP BY row_key`).all(table);
  return new Map(rows.map((r) => [r.row_key, r.revision ?? 0]));
}
/** Compare ids by first revision, then id. */
export const byFirstRevision = (first) => (a, b) => (first.get(a) ?? 0) - (first.get(b) ?? 0) || (a < b ? -1 : a > b ? 1 : 0);
