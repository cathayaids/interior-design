// GET /api/catalog-document?rev=r<N> — the whole catalogue in one document (CatalogDocument, editor-openapi-v2.yaml
// v2.2; AD-073). Always the newest revision; `rev` only keys HTTP caches. ETag is the revision, so If-None-Match gives 304.
import { catalogDocumentHandler } from '../server/catalog-http.js';

export default catalogDocumentHandler();
