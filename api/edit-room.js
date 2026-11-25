// 用一句話改房間：真實模型的轉接層。瀏覽器送來一句話和房間摘要（roomBrief），這裡請模型只用固定的指令格式回答。
// 模型不能直接改資料：回傳的指令還要在瀏覽器經過 validate()，屋主看過預覽按「套用」才寫入。
//
// 預設關閉。要開啟，必須同時：
//   1. 供應商 EDIT_AI_PROVIDER（預設 openrouter）：
//      - openrouter（專案正式）：OPENROUTER_API_KEY，模型 EDIT_AI_MODEL（預設 openai/gpt-6.1-terra）；
//      - ollama（本機開發，免費）：OLLAMA_URL（預設 http://127.0.0.1:11434）、OLLAMA_MODEL（預設 qwen2.5-coder:7b）、
//        OLLAMA_FAST_MODEL（頁面選「快速」時用）、OLLAMA_TIMEOUT_MS（預設 30000）、OLLAMA_NUM_PREDICT（預設 320）；
//      - openai／anthropic 直連：OPENAI_API_KEY（OPENAI_MODEL）或 ANTHROPIC_API_KEY（ANTHROPIC_MODEL）。
//   2. EDIT_AI_LIVE=1；
//   3. 付費供應商還要有用量管控：PR #44 的共用額度（UPSTASH_REDIS_REST_URL／TOKEN，每日 EDIT_AI_DAILY_LIMIT 次，預設 200），
//      加上每台每分鐘 12 次；每次輸出上限 EDIT_AI_MAX_TOKENS（預設 1000，含推理）、逾時 EDIT_AI_TIMEOUT_MS（預設 20000）。
//      額度拿不到就不呼叫模型（503 unavailable／429 busy）。
//   4. 前端以 ?ai=live 開啟編輯頁（否則一律用本機規則）。
// 失敗時前端退回本機規則並說明原因。金鑰只在伺服器，不寫進回應或 log。
// The SDKs (openai, @anthropic-ai/sdk) load only when those providers are called; OpenRouter and Ollama use fetch.

import { reserveAiRequest } from '../server/design-quota.js';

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
      cmd('add', { item: S, place: { type: 'string', enum: PLACES } }, ['item']),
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
add 的 item 用 addable 的 key 或物件庫名稱；swap 的 variant 是 variants 的索引（從 0 開始）。`;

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
  const data = await response.json().catch(() => null);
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

/** Paid calls: at most 12 a minute per instance (like api/design-proposal.js) and the shared daily counter (PR #44). */
const recent = [];
async function admitPaid() {
  const now = Date.now();
  while (recent.length && now - recent[0] >= 60000) recent.shift();
  if (recent.length >= 12) return 'limited';
  recent.push(now);
  return reserveAiRequest('interior-design:ai-edit:v1', num(process.env.EDIT_AI_DAILY_LIMIT, 200));
}
/** Tests only: forget the per-minute window. */
export const resetRateWindow = () => { recent.length = 0; };

async function viaOpenAI(text, room, handled = []) {
  const { default: OpenAI } = await import('openai');
  const response = await new OpenAI().responses.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.5', store: false,
    input: [{ role: 'user', content: [{ type: 'input_text', text: asOneText(text, room, handled) }] }],
    text: { format: { type: 'json_schema', name: 'room_edits', strict: true, schema: EDIT_SCHEMA } },
  });
  return response.status === 'completed' ? response.output_text : null;
}

async function viaClaude(text, room, handled = []) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const message = await new Anthropic().messages.create({
    model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5', max_tokens: 4000,
    output_config: { format: { type: 'json_schema', schema: EDIT_SCHEMA } },
    messages: [{ role: 'user', content: asOneText(text, room, handled) }],
  });
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') return null;
  return message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'failed' });
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* 壞掉的 Origin 當成外站 */ } if (host !== req.headers.host) return send(res, 403, { error: 'failed' }); }
  const provider = pickProvider();
  if (!provider) return send(res, 503, { error: 'nokey' });
  if (process.env.EDIT_AI_LIVE !== '1') return send(res, 503, { error: 'off' });
  const { text, room, fast } = req.body ?? {};
  const handled = Array.isArray(req.body?.handled) ? req.body.handled.filter((h) => typeof h === 'string').slice(0, 8) : [];
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !room || typeof room !== 'object') return send(res, 400, { error: 'failed' });
  if (provider !== viaOllama) {
    const quota = await admitPaid();
    if (quota === 'limited') return send(res, 429, { error: 'busy' });
    if (quota !== 'allowed') return send(res, 503, { error: 'unavailable' });
  }
  try {
    let raw, usage = null;
    if (provider === viaOllama) raw = await viaOllama(text.trim(), room, { handled, fast: fast === true });
    else if (provider === viaOpenRouter) ({ raw, usage } = await viaOpenRouter(text.trim(), room, { handled }));
    else raw = await provider(text.trim(), room, handled);
    let body = null; try { body = JSON.parse(raw); } catch { /* 下面當成格式不對 */ }
    const out = clean(body);
    if (!out) return send(res, 502, { error: 'badformat', ...(usage ? { usage } : {}) });
    const name = provider === viaOllama ? `ollama:${ollamaModel(fast === true)}` : provider === viaOpenRouter ? `openrouter:${openrouterModel()}`
      : provider === viaOpenAI ? `openai:${process.env.OPENAI_MODEL || 'gpt-5.5'}` : `anthropic:${process.env.ANTHROPIC_MODEL || 'claude-opus-5-5'}`;
    return send(res, 200, { ...out, provider: name, ...(usage ? { usage } : {}) });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError' || error?.status === 408) return send(res, 504, { error: 'timeout' });
    if (error?.cause?.code === 'ECONNREFUSED') return send(res, 503, { error: 'unreachable' });
    if (error?.status === 402 || error?.kind === 'credits') return send(res, 503, { error: 'credits' });
    if (error?.status === 401 || error?.status === 403) return send(res, 503, { error: 'nokey' });
    if (error?.status === 429) return send(res, 429, { error: 'busy' });
    console.error('edit-room', error?.name, error?.status ?? '');
    return send(res, 502, { error: 'failed' });
  }
}
