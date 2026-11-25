// The same Redis primary is used by every deployment instance. INCR and its
// expiry run atomically so failures cannot create an unbounded or permanent counter.
const reserve = `
  local used = tonumber(redis.call('GET', KEYS[1]) or '0')
  if used >= tonumber(ARGV[1]) then return 0 end
  if redis.call('INCR', KEYS[1]) == 1 then
    redis.call('EXPIRE', KEYS[1], 86400)
  end
  return 1
`;
const dailyLimit = 200;

export async function reserveDesignRequest() {
  const {UPSTASH_REDIS_REST_URL:url, UPSTASH_REDIS_REST_TOKEN:token} = process.env;
  if (!url || !token) return 'unavailable';

  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:') return 'unavailable';
    const response = await fetch(endpoint, {
      method:'POST',
      headers:{'authorization':'Bearer ' + token,'content-type':'application/json'},
      body:JSON.stringify(['EVAL',reserve,1,'interior-design:ai-proposal:v1',dailyLimit]),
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
