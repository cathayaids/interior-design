// GET /api/ai-status → { live: boolean }: whether 「用說的改」 can reach a model on this server (a provider with its key and
// EDIT_AI_LIVE=1; see api/edit-room.js). The page uses it to pick its default mode (AD-031). No provider name, model or
// key details; the daily quota is checked per call, so { live: true } can still fall back to the rules when it is used up.
import { modelReady } from './edit-room.js';

export default function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('content-type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') { res.statusCode = 405; return res.end('{"error":"failed"}'); }
  res.statusCode = 200;
  res.end(JSON.stringify({ live: modelReady() }));
}
