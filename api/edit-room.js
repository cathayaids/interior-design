// Room edits from one sentence: the adapter to a real model. The browser sends a sentence and a room brief (roomBrief);
// the model may answer only with the fixed command schema below.
// The model cannot change data itself: the page runs every command through validate(), and nothing is saved until the
// homeowner sees the preview and presses Apply.
//
// Off by default. All of these must hold to call a model:
//   1. A provider, EDIT_AI_PROVIDER (default openrouter):
//      - openrouter (the project's model): OPENROUTER_API_KEY, model EDIT_AI_MODEL (default openai/gpt-6.1-terra);
//      - ollama (local development, free): OLLAMA_URL (default http://127.0.0.1:11434), OLLAMA_MODEL (default
//        qwen2.5-coder:7b), OLLAMA_FAST_MODEL (when the page asks for "fast"), OLLAMA_TIMEOUT_MS (default 30000),
//        OLLAMA_NUM_PREDICT (default 320);
//      - openai / anthropic direct: OPENAI_API_KEY (OPENAI_MODEL) or ANTHROPIC_API_KEY (ANTHROPIC_MODEL).
//   2. EDIT_AI_LIVE=1.
//   3. For paid providers, every limit must admit the call: EDIT_AI_IP_HOURLY_LIMIT per client IP an hour (default 20),
//      the shared daily counter from PR #44 (UPSTASH_REDIS_REST_URL / TOKEN, EDIT_AI_DAILY_LIMIT a day, default 200;
//      the day is Taiwan's: it resets at 00:00 Taiwan time),
//      and 12 calls a minute per instance. Each call has an output cap EDIT_AI_MAX_TOKENS (default 1000, reasoning
//      included) and a timeout EDIT_AI_TIMEOUT_MS (default 20000), the same for every provider, with no retries.
//      Without a reservation no model is called (503 unavailable / 429 busy). A 429 says which limit refused it
//      (limit: minute | hour | day, or provider when the model service itself is busy), for the AI log (AD-038).
//   4. The page asks GET /api/ai-status first: { live: true } when 1–3 hold, and then uses the hybrid mode (rules first,
//      the model for what they do not understand) without any URL parameter (AD-031). ?ai=rules forces the rules,
//      ?ai=live / ?ai=model force hybrid / model-only. Automated browsers (navigator.webdriver) stay on the rules unless a
//      parameter says otherwise, so e2e runs against a keyed preview neither pay nor change their answers.
// Requests must be same-origin (the Origin header is required); the room brief is at most ROOM_MAX_BYTES, so a request
// cannot inflate the prompt cost. On failure the page falls back to the local rules and says why. Keys stay on the
// server and never reach a response or a log. Each model call writes one JSON log line (never the sentence); the call's
// cost is only in that line, the response carries token counts but no cost.
// The SDKs (openai, @anthropic-ai/sdk) load only when those providers are called; OpenRouter and Ollama use fetch.

import { createHash, randomUUID } from 'node:crypto';
import { reserveAiRequest, reserveWithCount } from '../server/design-quota.js';
import { rememberCall } from '../server/ai-log.js';
import { aiAlert, quotaAlert } from '../server/ai-alerts.js';

export const config = { maxDuration: 30 };

const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)); };

/**
 * The fixed tool: a list of edit commands. Each op only has the fields it needs (anyOf), so small models do not fill
 * unused fields. Positions are relative (dx/dz in cm) or a place word, turns are degrees: the page computes absolute
 * values from the current room (prototype/fast-route/lib/edit-ai.js normalizeModelPlan) and validates every command.
 */
const S = { type: 'string' }, N = { type: 'number' }, I = { type: 'integer' };
const PLACES = ['窗邊', '左邊', '右邊', '角落', '中間', '靠牆', '門口', '對面'];
const cmd = (op, props, required = []) => ({ type: 'object', additionalProperties: false, required: ['op', ...required],
  properties: { op: { type: 'string', enum: [op] }, ...props } });
export const EDIT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['commands', 'explanation', 'unknown'],
  properties: {
    commands: { type: 'array', maxItems: 4, items: { anyOf: [
      cmd('move', { target: S, dx: N, dz: N, place: { type: 'string', enum: PLACES } }, ['target']),
      cmd('rotate', { target: S, deg: N }, ['target', 'deg']),
      cmd('remove', { target: S }, ['target']),
      cmd('restore', { target: S }, ['target']),
      cmd('add', { item: S, place: { type: 'string', enum: PLACES }, near: S }, ['item']),
      cmd('swap', { target: S, variant: I }, ['target', 'variant']),
      cmd('material', { target: S, material: S, color: S }, ['target']),
      cmd('style', { style: S, mode: { type: 'string', enum: ['all', 'untouched'] } }, ['style']),
    ] } },
    explanation: { type: 'string' },
    unknown: { type: 'array', maxItems: 4, items: { type: 'object', additionalProperties: false, required: ['text', 'reason'], properties: { text: S, reason: S } } },
  },
};
/** The prompt for any model: the task, the coordinate convention and where the names come from. Facts about the room are in the brief. */
export const EDIT_PROMPT = `你是室內設計編輯助理，把屋主的一句話轉成 commands（格式見 schema）。只做句子裡說到的事。
房間摘要裡沒有的東西，不要用別的家具代替；做不到或聽不懂的放進 unknown，寫明原因。explanation 用繁體中文寫一句話。
座標：x 往右為正；z 往前（門口）為正、往後（窗戶）為負。dx、dz 單位公分；rotate 的 deg 是要再轉幾度。
target 用房間摘要 items 的 key，或 wall:north／west／east／south／all（每面牆在哪裡、上面有什麼、誰靠著它，見 walls）、floor、ceiling、cabinet:door、cabinet:top、cabinet:handle。
material 用 surfaces 或該家具 materials 裡的名稱，清單沒有的顏色寫在 color。style 用 styles 之一；mode：all＝全部換，untouched＝只換沒改過的。
add 的 item 用 addable 的 key 或物件庫名稱；放在某件家具旁邊時寫 near（items 的 key），位置由程式算。swap 的 variant 是 variants 的索引（從 0 開始）。
吊燈是 lights 的 pendant，換款式用 material（target pendant，名稱見 surfaces.pendant）。各表面目前的材質見 current。`;

/**
 * The same schema in the form strict structured outputs accept (OpenAI-style strict mode: every property listed in
 * `required`, optional ones nullable). clean() drops the nulls, so the answer has the same shape as EDIT_SCHEMA's.
 */
export function strictSchema(schema) {
  if (Array.isArray(schema)) return schema.map(strictSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out = Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, strictSchema(v)]));
  if (out.type === 'object' && out.properties) {
    const required = new Set(schema.required ?? []);
    out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, required.has(k) ? v
      : { ...v, ...(v.enum ? { enum: [...v.enum, null] } : {}), type: [].concat(v.type ?? 'string', 'null') }]));
    out.required = Object.keys(out.properties);
  }
  return out;
}
export const EDIT_SCHEMA_STRICT = strictSchema(EDIT_SCHEMA);

const OPS = EDIT_SCHEMA.properties.commands.items.anyOf.map((o) => o.properties.op.enum[0]);
/** Drop null fields; null when the answer is not the agreed shape (the page then falls back to the mock and says so). */
export const clean = (body) => {
  if (!body || !Array.isArray(body.commands) || !body.commands.every((c) => c && OPS.includes(c.op))) return null;
  return {
    commands: body.commands.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null && v !== ''))),
    explanation: typeof body.explanation === 'string' ? body.explanation : '',
    unknown: Array.isArray(body.unknown) ? body.unknown.filter((u) => u && typeof u.text === 'string') : [],
  };
};
/**
 * The messages: the fixed instructions and the room brief first (the same text for every sentence about this room, so the
 * model server can reuse it: prompt caching), the sentence last. `handled` is the local rules' reading, as context only.
 */
export const messagesFor = (text, room, handled = []) => [
  { role: 'system', content: `${EDIT_PROMPT}\n房間摘要：${JSON.stringify(room)}` },
  { role: 'user', content: (handled.length ? `本機規則對這句話的理解（僅供參考，可能有錯；請回覆整句完整的指令）：${handled.join('、')}\n` : '') + `屋主說：${text}` },
];
const asOneText = (text, room, handled) => messagesFor(text, room, handled).map((m) => m.content).join('\n');

/** The model to use: OLLAMA_MODEL (accurate default), or OLLAMA_FAST_MODEL when the page asks for the fast option. */
const ollamaModel = (fast) => (fast && process.env.OLLAMA_FAST_MODEL) || process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b';

/** Local Ollama with structured output: POST /api/chat, the JSON schema in `format` (docs/api.md, 「Structured outputs」). */
export async function viaOllama(text, room, { fetchImpl = globalThis.fetch, handled = [], fast = false } = {}) {
  const base = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = ollamaModel(fast);
  const response = await fetchImpl(`${base}/api/chat`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(Number(process.env.OLLAMA_TIMEOUT_MS) || 30000),
    // think:false keeps thinking models (qwen3) from writing their reasoning first; other models ignore it.
    body: JSON.stringify({ model, messages: messagesFor(text, room, handled), stream: false, format: EDIT_SCHEMA,
      options: { temperature: 0, num_predict: Number(process.env.OLLAMA_NUM_PREDICT) || 320 }, think: process.env.OLLAMA_THINK === '1' }),
  });
  if (!response.ok) { const e = new Error('ollama'); e.status = response.status; throw e; }
  const data = await response.json();
  return data?.message?.content ?? null;
}

/** OpenRouter (OpenAI-compatible chat completions, https://openrouter.ai/docs/api-reference/chat-completion). */
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const openrouterModel = () => process.env.EDIT_AI_MODEL || 'openai/gpt-6.1-terra';
const num = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);

/**
 * One call to OpenRouter with structured output (response_format json_schema, strict), an output cap that includes
 * reasoning (max_completion_tokens), low reasoning effort with the reasoning text left out, providers limited to those
 * that support every parameter, and a timeout. No attribution headers (they would publish the site name).
 * Returns { raw, usage }; throws { status, kind } on an HTTP error or an error body (OpenRouter can send one with 200).
 */
export async function viaOpenRouter(text, room, { fetchImpl = globalThis.fetch, handled = [] } = {}) {
  const response = await fetchImpl(OPENROUTER_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(num(process.env.EDIT_AI_TIMEOUT_MS, 20000)),
    redirect: 'error',
    body: JSON.stringify({
      model: openrouterModel(),
      messages: messagesFor(text, room, handled),
      response_format: { type: 'json_schema', json_schema: { name: 'room_edits', strict: true, schema: EDIT_SCHEMA_STRICT } },
      max_completion_tokens: num(process.env.EDIT_AI_MAX_TOKENS, 1000),
      reasoning: { effort: 'low', exclude: true },
      provider: { require_parameters: true },
    }),
  });
  // Only a body that is not JSON counts as no data; a timeout while reading the body must stay a timeout (504).
  const data = await response.json().catch((error) => { if (error?.name === 'SyntaxError') return null; throw error; });
  if (!response.ok || data?.error) {
    const e = new Error('openrouter');
    e.status = Number(data?.error?.code) || response.status;
    e.kind = data?.error?.metadata?.limit_source ? 'credits' : null;
    throw e;
  }
  const u = data?.usage ?? {};
  const usage = { promptTokens: u.prompt_tokens ?? null, completionTokens: u.completion_tokens ?? null,
    reasoningTokens: u.completion_tokens_details?.reasoning_tokens ?? null, cachedTokens: u.prompt_tokens_details?.cached_tokens ?? null, cost: u.cost ?? null };
  const choice = data?.choices?.[0];
  // finish_reason 'length': the cap was reached (reasoning counts), the JSON is cut off.
  return { raw: choice?.finish_reason === 'length' ? null : choice?.message?.content ?? null, usage };
}

/**
 * The provider: EDIT_AI_PROVIDER = openrouter (default) | ollama | openai | anthropic. A paid provider without its key
 * is null (503 nokey), so nothing paid is called unless the key is set on the server.
 */
function pickProvider() {
  const p = process.env.EDIT_AI_PROVIDER || 'openrouter';
  if (p === 'ollama') return viaOllama;
  if (p === 'openrouter') return process.env.OPENROUTER_API_KEY ? viaOpenRouter : null;
  if (p === 'openai') return process.env.OPENAI_API_KEY ? viaOpenAI : null;
  if (p === 'anthropic') return process.env.ANTHROPIC_API_KEY ? viaClaude : null;
  return null;
}

/** The largest room brief accepted (bytes of JSON). Real briefs are about 3.5 KB; the prompt pays for every byte. */
export const ROOM_MAX_BYTES = 16 * 1024;
const HANDLED_MAX_CHARS = 120;

/**
 * The caller, for the per-IP counter: a short hash of the client IP, so Redis never holds a raw address. On Vercel the
 * x-forwarded-for header is set by the platform and cannot be spoofed (vercel.com/docs/headers/request-headers);
 * locally (scripts/dev-server.mjs) it falls back to the socket address.
 */
export function clientKey(req) {
  const ip = String(req.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
  return createHash('sha256').update(ip).digest('hex').slice(0, 16);
}

/**
 * Paid calls: EDIT_AI_IP_HOURLY_LIMIT an hour per client IP, the shared daily counter (PR #44), and at most 12 a minute
 * per instance (like api/design-proposal.js). The IP check runs first, so one client cannot use up everyone's daily
 * count, and a call takes a per-minute slot only once both counters admit it, so refused calls cannot fill the window
 * and lock out other clients on the same instance.
 */
const recent = [];
/** { state: 'allowed' | 'limited' | 'unavailable', limit }: limit names the counter that refused ('minute', 'hour', 'day'). */
async function admitPaid(req) {
  const now = Date.now();
  while (recent.length && now - recent[0] >= 60000) recent.shift();
  if (recent.length >= 12) return { state: 'limited', limit: 'minute' };
  const perIp = await reserveAiRequest(`interior-design:ai-edit:ip:${clientKey(req)}`, num(process.env.EDIT_AI_IP_HOURLY_LIMIT, 20), 3600);
  if (perIp !== 'allowed') return { state: perIp, limit: 'hour' };
  const dailyLimit = num(process.env.EDIT_AI_DAILY_LIMIT, 200);
  // a calendar day in Taiwan: resets at 00:00 Taiwan time (AD-038)
  const { state: daily, used } = await reserveWithCount('interior-design:ai-edit:v1', dailyLimit, 86400, { calendarDay: true });
  if (daily === 'allowed') { recent.push(Date.now()); await quotaAlert('edit-room', used, dailyLimit); }
  return { state: daily, limit: 'day' };
}

/** One JSON line per model call for logs and alerts: provider, outcome, latency, tokens and cost. Never the sentence or a key. */
const logCall = (fields) => console.log(JSON.stringify({ event: 'edit-room', ...fields }));
/** Token counts for the browser; the cost stays on the server (it is in the log line above, not in the response). */
const forBrowser = (usage) => { if (!usage) return {}; const { cost, ...tokens } = usage; return { usage: tokens }; };
/** Tests only: forget the per-minute window. */
export const resetRateWindow = () => { recent.length = 0; };

async function viaOpenAI(text, room, handled = []) {
  const { default: OpenAI } = await import('openai');
  const client = new OpenAI({ timeout: num(process.env.EDIT_AI_TIMEOUT_MS, 20000), maxRetries: 0 });
  const response = await client.responses.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.5', store: false, max_output_tokens: num(process.env.EDIT_AI_MAX_TOKENS, 1000),
    input: [{ role: 'user', content: [{ type: 'input_text', text: asOneText(text, room, handled) }] }],
    text: { format: { type: 'json_schema', name: 'room_edits', strict: true, schema: EDIT_SCHEMA_STRICT } },
  });
  return response.status === 'completed' ? response.output_text : null;
}

async function viaClaude(text, room, handled = []) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ timeout: num(process.env.EDIT_AI_TIMEOUT_MS, 20000), maxRetries: 0 });
  const message = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5', max_tokens: num(process.env.EDIT_AI_MAX_TOKENS, 1000),
    output_config: { format: { type: 'json_schema', schema: EDIT_SCHEMA } },
    messages: [{ role: 'user', content: asOneText(text, room, handled) }],
  });
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') return null;
  return message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

/** fetch's TypeError for a server that cannot be reached: refused, unknown host, unreachable, reset (also inside an AggregateError). */
const NETWORK_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET']);
export const networkFailure = (error) => {
  const cause = error?.cause;
  return [cause?.code, ...(cause?.errors ?? []).map((e) => e?.code)].some((code) => NETWORK_CODES.has(code));
};

/** Whether a sentence can reach a model at all (key and switch); the quota is checked per call, not here. */
export const modelReady = () => Boolean(pickProvider()) && process.env.EDIT_AI_LIVE === '1';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'failed' });
  // Same origin only, and the Origin header is required (browsers always send it on a POST), like api/design-proposal.js.
  let sameOrigin = false;
  try { sameOrigin = new URL(req.headers.origin).host === req.headers.host; } catch { /* a missing or malformed Origin counts as cross-site */ }
  const fetchSite = req.headers['sec-fetch-site'];
  if (!sameOrigin || (fetchSite && fetchSite !== 'same-origin')) return send(res, 403, { error: 'failed' });
  const provider = pickProvider();
  if (!provider) return send(res, 503, { error: 'nokey' });
  if (process.env.EDIT_AI_LIVE !== '1') return send(res, 503, { error: 'off' });
  const { text, room, fast } = req.body ?? {};
  const handled = Array.isArray(req.body?.handled) ? req.body.handled.filter((h) => typeof h === 'string' && h.length <= HANDLED_MAX_CHARS).slice(0, 8) : [];
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !room || typeof room !== 'object' || Array.isArray(room)) return send(res, 400, { error: 'failed' });
  if (Buffer.byteLength(JSON.stringify(room)) > ROOM_MAX_BYTES) return send(res, 413, { error: 'failed' });
  if (provider !== viaOllama) {
    const quota = await admitPaid(req);
    if (quota.state === 'limited') return send(res, 429, { error: 'busy', limit: quota.limit });
    if (quota.state !== 'allowed') return send(res, 503, { error: 'unavailable' });
  }
  const name = provider === viaOllama ? `ollama:${ollamaModel(fast === true)}` : provider === viaOpenRouter ? `openrouter:${openrouterModel()}`
    : provider === viaOpenAI ? `openai:${process.env.OPENAI_MODEL || 'gpt-5.5'}` : `anthropic:${process.env.ANTHROPIC_MODEL || 'claude-opus-5-5'}`;
  const started = Date.now();
  // The id the page sends back with its outcome report (api/edit-log.js), so latency and cost come from here.
  const requestId = randomUUID();
  let usage = null;
  const reply = (status, body) => {
    const ms = Date.now() - started, outcome = body.error ?? 'ok';
    logCall({ provider: name, status, outcome, ms,
      ...(usage ? { promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, cost: usage.cost } : {}) });
    rememberCall(requestId, { provider: name, status, outcome, ms, usage });
    return send(res, status, { ...body, requestId });
  };
  try {
    let raw;
    if (provider === viaOllama) raw = await viaOllama(text.trim(), room, { handled, fast: fast === true });
    else if (provider === viaOpenRouter) ({ raw, usage } = await viaOpenRouter(text.trim(), room, { handled }));
    else raw = await provider(text.trim(), room, handled);
    let body = null; try { body = JSON.parse(raw); } catch { /* handled below as a bad format */ }
    const out = clean(body);
    if (!out) return reply(502, { error: 'badformat', ...forBrowser(usage) });
    return reply(200, { ...out, provider: name, ...forBrowser(usage) });
  } catch (error) {
    // fetch aborts with TimeoutError/AbortError; the SDKs throw APIConnectionTimeoutError.
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError' || /Timeout/.test(error?.constructor?.name ?? '') || error?.status === 408) return reply(504, { error: 'timeout' });
    if (networkFailure(error)) return reply(503, { error: 'unreachable' });
    if (error?.status === 402 || error?.kind === 'credits') {
      await aiAlert('credits', { feature: 'edit-room', provider: name, status: error?.status ?? null });
      return reply(503, { error: 'credits' });
    }
    if (error?.status === 401 || error?.status === 403) return reply(503, { error: 'nokey' });
    if (error?.status === 429) return reply(429, { error: 'busy', limit: 'provider' });
    console.error('edit-room', error?.name, error?.status ?? '');
    return reply(502, { error: 'failed' });
  }
}
