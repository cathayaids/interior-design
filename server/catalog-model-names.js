// Display-only style-model names. Baked geometry, atlas cells and finish identities stay unchanged.
export function namedLibraryItems(db, items) {
  const names = new Map(db.prepare("SELECT asset_id, name FROM item WHERE kind = 'part-model' ORDER BY id")
    .all().map(row => [row.asset_id, row.name]));
  return Object.fromEntries(Object.entries(items).map(([model, item]) => [model,
    names.has(`asset:${model}`) ? { ...item, name: names.get(`asset:${model}`) } : { ...item }]));
}
