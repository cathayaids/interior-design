// Load one revision before the editor starts. A malformed response never replaces the last usable document.
const REVISION = /^r[1-9][0-9]*$/;
const TIMEOUT_MS = 4000;
// Raise when the front end starts reading a document field the server added without a new revision (AD-082 added
// items[].finishIds to r3 and r4). A cached copy in an older format is still used offline, but refreshed when online.
export const DOCUMENT_FORMAT = 2;

export function catalogCache(backend, origin) {
  const key = `catalog-document:${origin}`;
  return {
    read: () => backend.tx('readonly', tx => tx.get('meta', key)),
    write: (document, previousRevision) => backend.tx('readwrite', async tx => {
      const current = await tx.get('meta', key);
      if (current?.document?.revision === previousRevision) await tx.put('meta', { key, format: DOCUMENT_FORMAT, document });
    }),
  };
}

function prepare(document, adapt) {
  if (!REVISION.test(document?.revision ?? '')) throw new TypeError('Invalid catalogue revision');
  return adapt(document);
}

/** The latest usable catalogue, or null so the caller can use the bundled scripts. */
export async function loadEditorCatalogue({ origin, cache, adapt, fetchImpl = globalThis.fetch }) {
  const stored = await cache.read().catch(() => null);
  const cachedDocument = stored?.document;
  let cached = null;
  try { cached = prepare(cachedDocument, adapt); } catch { /* Old or interrupted cache. */ }
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const get = async (path, options) => {
    const response = await fetchImpl(`${origin}${path}`, { ...options, signal, credentials: 'omit' });
    if (!response.ok) throw new Error(`Catalogue HTTP ${response.status}`);
    return response.json();
  };
  try {
    const head = await get('/api/catalog', { cache: 'no-cache' });
    if (!REVISION.test(head?.revision ?? '')) throw new TypeError('Invalid catalogue revision');
    if (cached && cachedDocument.revision === head.revision && stored.format === DOCUMENT_FORMAT) return cached;
    const fresh = await get(`/api/catalog-document?rev=${head.revision}`, { cache: 'no-cache' });
    const ready = prepare(fresh, adapt);
    await cache.write(fresh, cachedDocument?.revision).catch(() => {});
    return ready;
  } catch {
    return cached;
  }
}
