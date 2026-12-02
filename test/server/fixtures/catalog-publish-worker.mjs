// AD-072 test helper: publish one approved change set from its own process, starting at a shared moment, so two
// workers publish at the same time. Prints { revision } or { error } as JSON.
//   node catalog-publish-worker.mjs <catalog.sqlite> <change set id> <start epoch ms>
import { admin, openCatalogWriter } from '../../../server/catalog-admin.js';

const [dbPath, id, startAt] = process.argv.slice(2);
const db = openCatalogWriter({ dbPath });
while (Date.now() < Number(startAt)) { /* wait for the shared start */ }
try {
  const r = admin.publish(db, { actor: 'PO', now: new Date().toISOString(), id: Number(id) });
  console.log(JSON.stringify({ revision: r.revision }));
} catch (error) {
  console.log(JSON.stringify({ error: error.code ?? error.message }));
} finally {
  db.close();
}
