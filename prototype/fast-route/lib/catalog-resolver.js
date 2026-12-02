// AD-082 (B-061-2): look things up in the furniture catalogue. A pure function of one CatalogDocument (GET
// /api/catalog-document, editor-openapi-v2.yaml): AD-075 fetches and caches the document, this module only reads it,
// in the browser and on the server alike. Nothing here fetches, writes or throws on an unknown id.
//
//   const catalog = createCatalogResolver(doc);
//   catalog.resolveId('added.item', 'lamp')                       → 'addable:lamp'   (canonical id, alias, or null)
//   catalog.item({ itemId: 'piece:rug', variantIndex: 1 })         → { sizeMode: 'range', footprintMm: { w: 1600, d: 2300 }, … }
//   catalog.finish('materials.chair', 'brick')                     → the finish row, or null
//
// Sizes are whole millimetres in the catalogue frame (front faces +z, w is the front width); convert with
// lib/units.js and lib/catalog-frame.js. Discontinued and hidden rows resolve as usual: old rooms still use them.

const COLOR_VALUE = /^color\/#[0-9a-f]{6}$/i;
const USER_VARIANT = /^user:/;

/**
 * @param {object} doc CatalogDocument (v2.2)
 * @returns resolver bound to that document; build a new one when AD-075 loads a newer revision.
 */
export function createCatalogResolver(doc) {
  if (!doc || !Array.isArray(doc.items)) throw new TypeError('createCatalogResolver needs a CatalogDocument');
  const items = new Map(doc.items.map((i) => [i.id, i]));
  const finishes = new Map((doc.finishes ?? []).map((f) => [f.id, f]));
  const styles = new Map((doc.styles ?? []).map((s) => [s.id, s]));
  const looks = new Map((doc.styles ?? []).flatMap((s) => s.looks ?? []).map((l) => [l.id, l]));
  const assets = new Map((doc.assets ?? []).map((a) => [a.id, a]));
  const aliases = new Map((doc.aliases ?? []).map((a) => [`${a.scope}\u0000${a.legacy}`, a.target]));
  const canonical = (id) => items.has(id) || finishes.has(id) || styles.has(id) || looks.has(id);

  /** A canonical id stays itself; otherwise the alias of that scope; a custom colour is a value, not a row. */
  function resolveId(scope, legacy) {
    if (typeof legacy !== 'string' || !legacy) return null;
    if (canonical(legacy)) return legacy;
    const target = aliases.get(`${scope}\u0000${legacy}`);
    if (target !== undefined) return canonical(target) ? target : null;
    return COLOR_VALUE.test(legacy) ? legacy : null;
  }

  // Answers are copies, frozen: a caller changing one never changes the cached document.
  const copy = (row) => (row == null ? null : Object.freeze(structuredClone(row)));
  const colour = (id) => Object.freeze({ id, color: id.slice('color/'.length).toLowerCase() });

  const itemOf = (itemId, scope = 'added.item') => {
    const id = resolveId(scope, itemId);
    return id ? items.get(id) ?? null : null;
  };

  /**
   * One placement's catalogue facts, or null when the item or variant is not in the catalogue, or for
   * `variantRef: "user:<id>"` (homeowner variants, D6, not in v2's first version).
   * `finishOptionId` is checked against the item's finishes (legacy short ids through the `materials.<category>` scope).
   * A finish that does not resolve does not lose the piece: it still draws (an offline cache may not know a new
   * finish yet, plan §8.3), with `finish: null` and `unresolved: ['finish']`; commands that set a finish refuse it.
   */
  function item({ itemId, variantIndex = 0, finishOptionId, variantRef } = {}) {
    if (variantRef != null && (typeof variantRef !== 'string' || USER_VARIANT.test(variantRef))) return null;
    const row = itemOf(itemId);
    if (!row || !Number.isInteger(variantIndex)) return null;
    const variant = row.variants.find((v) => v.index === variantIndex);
    if (!variant) return null;
    const finishIds = row.finishIds ?? [];
    let chosen = null;
    const unresolved = [];
    if (finishOptionId != null) {
      const id = resolveId(`materials.${row.category}`, finishOptionId);
      if (id && COLOR_VALUE.test(id)) chosen = colour(id);
      else if (id && finishIds.includes(id)) chosen = copy(finishes.get(id));
      if (!chosen) unresolved.push('finish');
    }
    return Object.freeze({
      itemId: row.id, variantIndex, kind: row.kind, name: row.name, variantName: variant.name, category: row.category,
      status: row.status === 'active' ? variant.status : row.status, replacedBy: row.replacedBy ?? null,
      sizeMode: row.sizeMode,
      // fixed and variants: the variant's whole size. range and room: none; the placement freezes its own (D3, D15).
      sizeMm: variant.sizeMm ? { ...variant.sizeMm } : null,
      footprintMm: variant.footprintMm ? { ...variant.footprintMm } : null,
      resize: row.sizeMode === 'range' ? structuredClone(row.resize) : null,
      roomRule: row.sizeMode === 'room' ? structuredClone(row.roomRule) : null,
      fixed: row.fixed === true,
      wall: row.wall,
      assetId: variant.assetId ?? row.assetId ?? null,
      finishes: [...finishIds],
      finish: chosen,
      unresolved: Object.freeze(unresolved),
      price: structuredClone(variant.price ?? row.price ?? null),
    });
  }

  /** A finish by id or legacy short id; a custom colour comes back as { id, color }. */
  function finish(scope, legacy) {
    const id = resolveId(scope, legacy);
    if (!id) return null;
    if (COLOR_VALUE.test(id)) return colour(id);
    return copy(finishes.get(id));
  }

  return Object.freeze({
    revision: doc.revision,
    resolveId,
    item,
    finish,
    style: (scope, legacy) => copy(styles.get(resolveId(scope, legacy))),
    look: (id) => copy(looks.get(id)),
    asset: (id) => copy(assets.get(id)),
  });
}
