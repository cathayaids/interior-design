// GET /api/catalog — the current catalogue revision and counts (CatalogInfo, editor-openapi-v2.yaml v2.2; AD-073).
// The page calls this first and keeps its cached document while the revision is the same.
import { catalogInfoHandler } from '../server/catalog-http.js';

export default catalogInfoHandler();
