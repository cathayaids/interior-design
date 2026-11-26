// 「用說的改」: which mode to use by default, and the outcome report for each sentence (AD-031).
//
// Mode: a URL parameter wins (?ai=rules → rules only, ?ai=live → hybrid, ?ai=model → model only). Without one, the page
// asks GET /api/ai-status; when the server has a model ({ live: true }) it uses hybrid (rules first, the model for what
// the rules do not understand), otherwise the rules. Automated browsers (navigator.webdriver: Playwright e2e) stay on the
// rules without a parameter, so test runs against a keyed preview are free and repeatable.
//
// Report: after each sentence the page posts how it ended to /api/edit-log (server/ai-log.js stores it). Fire and forget:
// a failed report never shows to the homeowner.

/** 'mock' | 'hybrid' | 'live' from the ?ai parameter, or null when there is none (or it is unknown). */
export function providerFromParam(param) {
  if (param === 'rules' || param === 'off' || param === 'mock') return 'mock';
  if (param === 'live') return 'hybrid';
  if (param === 'model') return 'live';
  return null;
}

/**
 * The mode to use, and whether to send outcome reports (only when a model can be involved: a server with a model, or
 * ?ai=live / ?ai=model). Never throws: anything unexpected (no API, offline, a static preview) means the rules.
 * @returns {Promise<{provider:'mock'|'hybrid'|'live', log:boolean}>}
 */
export async function chooseProvider({ param = null, webdriver = false, fetchImpl = globalThis.fetch, endpoint = '/api/ai-status' } = {}) {
  const forced = providerFromParam(param);
  if (forced) return { provider: forced, log: forced !== 'mock' };
  if (webdriver || !fetchImpl) return { provider: 'mock', log: false };
  try {
    const res = await fetchImpl(endpoint, { method: 'GET', headers: { accept: 'application/json' } });
    if (!res.ok) return { provider: 'mock', log: false };
    const body = await res.json();
    return body?.live === true ? { provider: 'hybrid', log: true } : { provider: 'mock', log: false };
  } catch {
    return { provider: 'mock', log: false };
  }
}

/**
 * The report for one sentence. `items` are the page's verdicts for the plan's commands ({ ok, reason, label }, candidates
 * excluded). Outcome: ok (all understood and valid), partial (some edits and some not), unknown (nothing understood),
 * blocked (understood, but every edit failed the checks), choice (only options for the homeowner to pick).
 * Reasons: out_of_scope (the rules or the model could not express it), invalid (failed validation), mismatch (the
 * model's edits did not match the sentence and were dropped).
 */
export function buildEditReport({ text, plan, items = [], mode = 'mock', latencyMs = null }) {
  const valid = items.filter((i) => i.ok).length, invalid = items.filter((i) => !i.ok);
  const unknown = Array.isArray(plan?.unknown) ? plan.unknown : [];
  const choices = Array.isArray(plan?.choices) ? plan.choices.length : 0;
  const dropped = Number(plan?.dropped) || 0;
  const reasons = [
    ...unknown.map((u) => ({ kind: /對不上/.test(u.reason ?? '') ? 'mismatch' : 'out_of_scope', text: String(u.text ?? '').slice(0, 120), reason: String(u.reason ?? '').slice(0, 200) })),
    ...invalid.map((i) => ({ kind: 'invalid', text: String(i.label ?? '').slice(0, 120), reason: String(i.reason ?? '').slice(0, 200) })),
    ...(dropped && !unknown.some((u) => /對不上/.test(u.reason ?? '')) ? [{ kind: 'mismatch', reason: `模型多給的 ${dropped} 項和這句話對不上，沒有採用` }] : []),
  ].slice(0, 12);
  const outcome = valid && !unknown.length && !invalid.length ? 'ok'
    : valid ? 'partial'
    : invalid.length ? 'blocked'
    : choices ? 'choice'
    : 'unknown';
  return {
    text: String(text ?? '').slice(0, 500), mode, outcome, reasons,
    answeredBy: plan?.model ? 'model' : 'rules',
    requestId: plan?.requestId ?? null,
    fallback: plan?.fallback ?? null,
    limit: plan?.fallbackLimit ?? null,   // which limit refused the model: minute / hour / day / provider (AD-038)
    counts: { commands: items.length, invalid: invalid.length, unknown: unknown.length, choices, dropped },
    latencyMs: Number.isFinite(latencyMs) ? Math.round(latencyMs) : null,
  };
}

/** Post the report; resolves to true when stored. Never throws. */
export async function sendEditReport(report, { fetchImpl = globalThis.fetch, endpoint = '/api/edit-log' } = {}) {
  if (!fetchImpl || !report?.text) return false;
  try {
    const res = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(report), keepalive: true });
    return res.status === 204;
  } catch {
    return false;
  }
}
