// Shared AI quota (PR #44): counters in the same Redis primary, used by every deployment instance: one daily counter per
// feature, plus short per-client windows (api/edit-room.js counts each client IP per hour).
// INCR and its expiry run atomically so failures cannot create an unbounded or permanent counter. Any failure answers
// 'unavailable' and the caller does not call a model (fail closed).
const reserve = `
  local used = tonumber(redis.call('GET', KEYS[1]) or '0')
  if used >= tonumber(ARGV[1]) then return 0 end
  if redis.call('INCR', KEYS[1]) == 1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
  end
  return 1
`;
const dailyLimit = 200;

// Local development only (scripts/dev-server.mjs): an in-memory counter instead of Redis. Never set on Vercel.
let localBackend = null;
export function setQuotaBackend(fn) { localBackend = typeof fn === 'function' ? fn : null; }

/**
 * Reserve one request on the counter `key`: at most `limit` per window of `windowSeconds` (default 24 h), counted from
 * the counter's first request. Answers 'allowed', 'limited' or 'unavailable'.
 */
export async function reserveAiRequest(key, limit, windowSeconds = 86400) {
  if (localBackend) return localBackend(key, limit, windowSeconds);
  const {UPSTASH_REDIS_REST_URL:url, UPSTASH_REDIS_REST_TOKEN:token} = process.env;
  if (!url || !token) return 'unavailable';

  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:') return 'unavailable';
    const response = await fetch(endpoint, {
      method:'POST',
      headers:{'authorization':'Bearer ' + token,'content-type':'application/json'},
      body:JSON.stringify(['EVAL',reserve,1,key,limit,windowSeconds]),
      signal:AbortSignal.timeout(800),
      redirect:'error',
    });
    if (!response.ok) return 'unavailable';
    const {result} = await response.json();
    if (result === 1) return 'allowed';
    if (result === 0) return 'limited';
  } catch {}
  return 'unavailable';
}

/** The AI proposal feature's counter (unchanged: 200 a day). */
export async function reserveDesignRequest() {
  return reserveAiRequest('interior-design:ai-proposal:v1', dailyLimit);
}
