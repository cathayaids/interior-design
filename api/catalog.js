// The public catalogue read API (editor-openapi-v2.yaml v2.2; AD-073), one function for three routes:
//   GET /api/catalog                     CatalogInfo: the current revision and counts
//   GET /api/catalog-document?rev=       CatalogDocument: the whole catalogue
//   GET /api/catalog-asset?model= | ?texture=&map=   the model and texture files the document points to
// vercel.json rewrites the last two here (?resource=document|asset); scripts/dev-server.mjs does the same.
import { catalogAssetHandler } from '../server/catalog-asset.js';
import { catalogRouter } from '../server/catalog-http.js';

export default catalogRouter({ asset: catalogAssetHandler() });
