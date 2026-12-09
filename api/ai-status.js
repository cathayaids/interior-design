// GET /api/ai-status → { live: boolean }: whether 「用說的改」 can reach a model on this server (a provider with its key and
// EDIT_AI_LIVE=1; see api/edit-room.js). The page uses it to pick its default mode (AD-031). No provider name, model or
// key details; the daily quota is checked per call, so { live: true } can still fall back to the rules when it is used up.
// `projects` (AD-004): project storage is switched on (PROJECT_STORAGE_ENABLED=1) and a database is configured, so the page
// may call the project API. A configured database can still be unreachable (503 db_unavailable); otherwise the page keeps
// localStorage and makes no project calls at all.
import { modelReady } from './edit-room.js';
import { cors, projectStorageEnabled } from '../server/api-http.js';

export default function handler(req, res) {
  // A page on an ALLOWED_ORIGINS origin reads this first to learn whether the shared API has projects (AD-004).
  if (cors(req, res, 'GET')) return;
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') { res.statusCode = 405; return res.end('{"error":"failed"}'); }
  res.statusCode = 200;
  res.end(JSON.stringify({ live: modelReady(), projects: projectStorageEnabled() && Boolean(process.env.DATABASE_URL) }));
}
