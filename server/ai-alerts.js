// Alerts for the paid AI features (AD-007): the shared daily quota at 80 % and at 100 %, and provider credit errors
// (credits used up, or the key's own spending limit reached). Without them the first sign of either is homeowners
// silently falling back to the local rules.
//
// Every alert is one JSON line on stderr, {"event":"ai-alert","kind":...}, so a Vercel log drain or a log search can
// match it. With ALERT_WEBHOOK_URL set, the same alert is also POSTed there as JSON {text, content, ...fields}: Slack
// incoming webhooks read `text`, Discord webhooks read `content`. The URL must be https (http only for 127.0.0.1 or
// localhost, for local testing); it is a secret and is never logged.
//
// An alert never holds a sentence, a key or an IP address. Delivery is best effort: at most ALERT_TIMEOUT_MS
// (default 1500) on the request that crossed the threshold, failures are logged without the URL, and the request still
// gets its normal answer.
//
// Repeats: a quota alert fires once per counter window, because the counter is atomic and only one request lands on
// the threshold count. Credit alerts are throttled to one per feature every THROTTLE_MS on each instance.

export const THROTTLE_MS = 10 * 60 * 1000;
export const WARN_RATIO = 0.8;

const MESSAGES = {
  'daily-80': (f) => `[${f.feature}] AI daily quota at 80% (${f.used}/${f.limit}). At ${f.limit} the AI turns off until the window resets.`,
  'daily-100': (f) => `[${f.feature}] AI daily quota used up (${f.used}/${f.limit}). Sentences fall back to the local rules until the window resets.`,
  credits: (f) => `[${f.feature}] AI provider refused for credits (${f.provider}, HTTP ${f.status ?? '?'}): credits used up or the key limit reached. Sentences fall back to the local rules.`,
};

const last = new Map();
/** Tests only: forget the credit-alert throttle. */
export const resetAlerts = () => last.clear();

const num = (value, fallback) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : fallback; };

function webhook() {
  const raw = process.env.ALERT_WEBHOOK_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:') return url;
    if (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)) return url;
  } catch { /* a malformed URL sends nothing */ }
  return null;
}

/**
 * Raise one alert of `kind` ('daily-80' | 'daily-100' | 'credits'). Answers true when it was raised, false when a
 * credit alert was throttled.
 */
export async function aiAlert(kind, fields = {}) {
  const now = Date.now();
  if (kind === 'credits') {
    const key = `credits:${fields.feature ?? ''}`;
    if (last.has(key) && now - last.get(key) < THROTTLE_MS) return false;
    last.set(key, now);
  }
  const record = { event: 'ai-alert', kind, ...fields, at: new Date(now).toISOString() };
  const text = MESSAGES[kind]?.(fields) ?? `[${fields.feature ?? 'ai'}] ${kind}`;
  console.error(JSON.stringify({ ...record, text }));
  const url = webhook();
  if (!url) return true;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, content: text, ...record }),
      signal: AbortSignal.timeout(num(process.env.ALERT_TIMEOUT_MS, 1500)),
      redirect: 'error',
    });
    if (!response.ok) console.error(JSON.stringify({ event: 'ai-alert-delivery', kind, ok: false, status: response.status }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'ai-alert-delivery', kind, ok: false, error: error?.name ?? 'Error' }));
  }
  return true;
}

/**
 * After a reservation on a daily counter: alert when this request is the one that reached 80 % or 100 % of `limit`.
 * `used` is the count including this request; unknown counts (undefined) raise nothing.
 */
export async function quotaAlert(feature, used, limit) {
  if (!Number.isInteger(used) || !(limit > 0)) return false;
  if (used === limit) return aiAlert('daily-100', { feature, used, limit });
  if (used === Math.ceil(limit * WARN_RATIO)) return aiAlert('daily-80', { feature, used, limit });
  return false;
}
