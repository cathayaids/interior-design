// The page reports how one 「用說的改」 sentence ended (AD-031): understood, partly, not understood, blocked by the checks,
// or a choice offered. The server adds the sentence kind and, for a model call it made itself (requestId), the provider,
// latency and cost, then stores the record (server/ai-log.js: daily files kept 30 days locally, stdout without the
// sentence elsewhere). Same-origin only; small bodies; at most 60 reports a minute per instance. Answers 204, or an error
// the page ignores: logging never gets in the way of editing.
import { buildRecord, takeCall, writeRecord } from '../server/ai-log.js';

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('cache-control', 'no-store');
  if (body === undefined) return res.end();
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};

export const REPORT_MAX_BYTES = 8 * 1024;
const recent = [];
/** Tests only: forget the per-minute window. */
export const resetLogWindow = () => { recent.length = 0; };

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'failed' });
  let sameOrigin = false;
  try { sameOrigin = new URL(req.headers.origin).host === req.headers.host; } catch { /* missing or malformed Origin */ }
  const fetchSite = req.headers['sec-fetch-site'];
  if (!sameOrigin || (fetchSite && fetchSite !== 'same-origin')) return send(res, 403, { error: 'failed' });
  if (Buffer.byteLength(JSON.stringify(req.body ?? null)) > REPORT_MAX_BYTES) return send(res, 413, { error: 'failed' });
  const now = Date.now();
  while (recent.length && now - recent[0] >= 60000) recent.shift();
  if (recent.length >= 60) return send(res, 429, { error: 'busy' });
  const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId.slice(0, 64) : null;
  const record = buildRecord(req.body, { call: requestId ? takeCall(requestId) : null });
  if (!record) return send(res, 400, { error: 'failed' });
  recent.push(now);
  try {
    await writeRecord(record);
  } catch (error) {
    console.error('edit-log', error?.code ?? error?.name);
    return send(res, 503, { error: 'failed' });
  }
  return send(res, 204);
}
