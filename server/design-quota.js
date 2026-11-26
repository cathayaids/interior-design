// Shared AI quota (PR #44): counters in the same Redis primary, used by every deployment instance: one daily counter per
// feature, plus short per-client windows (api/edit-room.js counts each client IP per hour).
// INCR and its expiry run atomically so failures cannot create an unbounded or permanent counter. Any failure answers
// 'unavailable' and the caller does not call a model (fail closed).
// The script answers 0 when the counter is full, otherwise the new count (1 or more), so callers can alert at 80 %
// (server/ai-alerts.js).
const reserve = `
  local used = tonumber(redis.call('GET', KEYS[1]) or '0')
  if used >= tonumber(ARGV[1]) then return 0 end
  local now = redis.call('INCR', KEYS[1])
  if now == 1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
  end
  return now
`;
const dailyLimit = 200;

// Local development only (scripts/dev-server.mjs): an in-memory counter instead of Redis. Never set on Vercel.
// It answers a state string, or {state, used} when it knows the count.
let localBackend = null;
export function setQuotaBackend(fn) { localBackend = typeof fn === 'function' ? fn : null; }

/**
 * Reserve one request on the counter `key`: at most `limit` per window of `windowSeconds` (default 24 h), counted from
 * the counter's first request. Answers 'allowed', 'limited' or 'unavailable'.
 */
export async function reserveAiRequest(key, limit, windowSeconds = 86400) {
  return (await reserveWithCount(key, limit, windowSeconds)).state;
}

/** Like reserveAiRequest, plus the count after this request when allowed: {state, used} (used may be undefined locally). */
export async function reserveWithCount(key, limit, windowSeconds = 86400) {
  if (localBackend) {
    const answer = await localBackend(key, limit, windowSeconds);
    return typeof answer === 'string' ? {state:answer} : {state:answer?.state ?? 'unavailable', used:answer?.used};
  }
  const {UPSTASH_REDIS_REST_URL:url, UPSTASH_REDIS_REST_TOKEN:token} = process.env;
  if (!url || !token) return {state:'unavailable'};

  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:') return {state:'unavailable'};
    const response = await fetch(endpoint, {
      method:'POST',
      headers:{'authorization':'Bearer ' + token,'content-type':'application/json'},
      body:JSON.stringify(['EVAL',reserve,1,key,limit,windowSeconds]),
      signal:AbortSignal.timeout(800),
      redirect:'error',
    });
    if (!response.ok) return {state:'unavailable'};
    const {result} = await response.json();
    if (Number.isInteger(result) && result >= 1) return {state:'allowed', used:result};
    if (result === 0) return {state:'limited'};
  } catch {}
  return {state:'unavailable'};
}

/** The AI proposal feature's counter (unchanged: 200 a day). */
export async function reserveDesignRequest() {
  return reserveAiRequest('interior-design:ai-proposal:v1', dailyLimit);
}
