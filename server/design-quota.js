// Shared AI quota (PR #44): counters in the same Redis primary, used by every deployment instance: one daily counter per
// feature, plus short per-client windows (api/edit-room.js counts each client IP per hour).
// INCR and its expiry run atomically so failures cannot create an unbounded or permanent counter. Any failure answers
// 'unavailable' and the caller does not call a model (fail closed).
// The script answers 0 when the counter is full, otherwise the new count (1 or more), so callers can alert at 80 %
// (server/ai-alerts.js).
// A counter can be a calendar day in Taiwan ({ calendarDay: true }, the AI edit counter since AD-038): its Redis key
// carries the Taiwan date and expires an hour after that day ends, so it resets at 00:00 Taiwan time. Other counters
// (the AI proposal's day, the per-IP hour) run from their first request, as before.
import { secondsToTaipeiMidnight, taipeiDate } from './taipei-day.js';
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
const reservePostgresWindow = `
  insert into ai_request_quota as quota (key, used, expires_at)
  values ($1, 1, statement_timestamp() + make_interval(secs => $3::int))
  on conflict (key) do update set
    used = case when quota.expires_at <= statement_timestamp() then 1 else quota.used + 1 end,
    expires_at = case when quota.expires_at <= statement_timestamp() then excluded.expires_at else quota.expires_at end
  where quota.expires_at <= statement_timestamp() or quota.used < $2::int
  returning used
`;

async function reserveInPostgres(key, limit, windowSeconds) {
  try {
    const url = new URL(process.env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
      return {state:'unavailable'};
    }
    const {db} = await import('./db.js');
    const {rows} = await db().query({text:reservePostgresWindow, values:[key, limit, windowSeconds], query_timeout:3000});
    if (!rows.length) return {state:'limited'};
    const [{used}] = rows;
    if (Number.isInteger(used) && used >= 1) return {state:'allowed', used};
  } catch {}
  return {state:'unavailable'};
}

// Local development only (scripts/dev-server.mjs): an in-memory counter instead of Redis. Never set on Vercel.
// It answers a state string, or {state, used} when it knows the count. It is in memory only: a restart starts every
// counter at zero. It gets the same options as reserveWithCount (the dev server files calendar-day counters by Taiwan date).
let localBackend = null;
export function setQuotaBackend(fn) { localBackend = typeof fn === 'function' ? fn : null; }

/** The window a counter is in: the Taiwan date for calendar-day counters, otherwise null (it runs from its first request). */
export const dailyBucket = (options, at = Date.now()) => (options?.calendarDay ? taipeiDate(at) : null);

/**
 * Reserve one request on the counter `key`: at most `limit` per window of `windowSeconds` (default 24 h), counted from
 * the counter's first request, or per calendar day in Taiwan with { calendarDay: true }. Answers 'allowed', 'limited'
 * or 'unavailable'. A rolling-window caller may opt in to PostgreSQL with { postgresIfNoRedis: true }.
 */
export async function reserveAiRequest(key, limit, windowSeconds = 86400, options = {}) {
  return (await reserveWithCount(key, limit, windowSeconds, options)).state;
}

/** Like reserveAiRequest, plus the count after this request when allowed: {state, used} (used may be undefined locally). */
export async function reserveWithCount(key, limit, windowSeconds = 86400, options = {}) {
  if (localBackend) {
    const answer = await localBackend(key, limit, windowSeconds, options);
    return typeof answer === 'string' ? {state:answer} : {state:answer?.state ?? 'unavailable', used:answer?.used};
  }
  const {UPSTASH_REDIS_REST_URL:url, UPSTASH_REDIS_REST_TOKEN:token} = process.env;
  // Only choose PostgreSQL before a Redis counter is configured. Falling back after a failed Redis call would split the quota.
  if (options?.postgresIfNoRedis && !options.calendarDay && url === undefined && token === undefined) {
    const validInteger = value => Number.isInteger(value) && value > 0 && value <= 2147483647;
    if (!validInteger(limit) || !validInteger(windowSeconds)) return {state:'unavailable'};
    return reserveInPostgres(key, limit, windowSeconds);
  }
  if (!url || !token) return {state:'unavailable'};

  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:') return {state:'unavailable'};
    const response = await fetch(endpoint, {
      method:'POST',
      headers:{'authorization':'Bearer ' + token,'content-type':'application/json'},
      body:JSON.stringify(redisCall(key, limit, windowSeconds, options)),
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

/** The EVAL for one reservation: a calendar-day counter's key carries the Taiwan date and lives until an hour after that day. */
export function redisCall(key, limit, windowSeconds, options = {}, at = Date.now()) {
  const day = dailyBucket(options, at);
  return day ? ['EVAL', reserve, 1, `${key}:${day}`, limit, secondsToTaipeiMidnight(at) + 3600] : ['EVAL', reserve, 1, key, limit, windowSeconds];
}

/** The AI proposal feature's counter (unchanged: 200 a day). */
export async function reserveDesignRequest() {
  return reserveAiRequest('interior-design:ai-proposal:v1', dailyLimit);
}
