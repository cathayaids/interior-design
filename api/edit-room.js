// 用一句話改房間：真實模型的轉接層。瀏覽器送來一句話和房間摘要（roomBrief），這裡請模型只用固定的指令格式回答。
// 模型不能直接改資料：回傳的指令還要在瀏覽器經過 validate()，屋主看過預覽按「套用」才寫入。
//
// 預設關閉，不會呼叫付費 API。要開啟，必須同時：
//   1. 選一個供應商：
//      - 本機 Ollama（免費，只在本機）：EDIT_AI_PROVIDER=ollama，可選 OLLAMA_URL（預設 http://127.0.0.1:11434）、
//        OLLAMA_PROFILE（小模型設定，Ollama 預設 small：提示加上範例與細規定，頁面也開啟規則修正模型；換成強模型時設 standard 整組關掉）、OLLAMA_MODEL（預設 qwen2.5-coder:7b）、OLLAMA_FAST_MODEL（頁面選「快速」時用，例如 qwen3:1.7b）、OLLAMA_TIMEOUT_MS（預設 30000）、OLLAMA_NUM_PREDICT（輸出上限，預設 320 tokens）；
//      - 或付費模型：EDIT_AI_PROVIDER=openai＋OPENAI_API_KEY（模型可用 OPENAI_MODEL 換），或 EDIT_AI_PROVIDER=anthropic＋ANTHROPIC_API_KEY（金鑰只在伺服器，同 api/read-plan.js）；
//   2. 設定 EDIT_AI_LIVE=1；
//   3. 前端以 ?ai=live 開啟編輯頁（否則一律用本機 mock）。
// 少任何一項都回 503；模型逾時回 504、格式不對回 502。前端都會退回本機 mock，並在畫面上說明原因。
// The SDKs load only when a model is actually called, so the off / no-key paths need no dependencies.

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
 * Small-model profile (OLLAMA_PROFILE=small, the default for Ollama): extra wording and worked examples that small local
 * models need. A strong model does not; with OLLAMA_PROFILE=standard only EDIT_PROMPT is sent.
 */
export const EDIT_PROMPT_SMALL = `補充：一句話有幾件事就給幾個指令，不要硬編。
方向：往窗邊／往後 = dz 為負；往門口／往前 = dz 為正；往右 = dx 為正；往左 = dx 為負。半公尺 = 50。
左牆 = wall:west、右牆 = wall:east、窗牆 = wall:north、前牆 = wall:south、所有牆 = wall:all；櫃子門片 = cabinet:door、檯面 = cabinet:top、把手 = cabinet:handle。
「但保留／先別動某樣」用 mode untouched，否則 all。
例子：
「沙發往窗邊移 50 公分」→ {"op":"move","target":"sofa","dz":-50}
「單椅往右 30 公分」→ {"op":"move","target":"chair","dx":30}
「茶几放中間」→ {"op":"move","target":"table","place":"中間"}
「床轉 90 度」→ {"op":"rotate","target":"bed","deg":90}
「拿掉地毯」→ {"op":"remove","target":"rug"}
「窗邊加一盞立燈」→ {"op":"add","item":"lamp","place":"窗邊"}
「左邊的牆換灰綠」→ {"op":"material","target":"wall:west","material":"灰綠"}
「櫃子門片換胡桃木」→ {"op":"material","target":"cabinet:door","material":"胡桃木皮"}
「換成侘寂風，但沙發不要動」→ {"op":"style","style":"侘寂","mode":"untouched"}
「幫我訂機票」→ commands 空陣列，unknown 寫原因。`;

/**
 * The profile: OLLAMA_PROFILE=small | standard when set; unset, 'small' for Ollama (today's local models) and 'standard'
 * for the paid providers. Set OLLAMA_PROFILE=standard to switch the small-model helpers off. Sent back so the page applies
 * the same profile.
 */
export const profileOf = () => (['small', 'standard'].includes(process.env.OLLAMA_PROFILE) ? process.env.OLLAMA_PROFILE
  : process.env.EDIT_AI_PROVIDER === 'ollama' ? 'small' : 'standard');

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
const ask = (text, room, handled = [], small = profileOf() === 'small') => `${EDIT_PROMPT}${small ? `\n${EDIT_PROMPT_SMALL}` : ''}\n房間摘要：${JSON.stringify(room)}`
  + (small && handled.length ? `\n本機規則對這句話的理解（僅供參考，可能有錯；請回覆整句完整的指令，包含規則已理解且正確的部分）：${handled.join('、')}` : '')
  + `\n屋主說：${text}`;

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
    body: JSON.stringify({ model, messages: [{ role: 'user', content: ask(text, room, handled) }], stream: false, format: EDIT_SCHEMA,
      options: { temperature: 0, num_predict: Number(process.env.OLLAMA_NUM_PREDICT) || 320 }, think: process.env.OLLAMA_THINK === '1' }),
  });
  if (!response.ok) { const e = new Error('ollama'); e.status = response.status; throw e; }
  const data = await response.json();
  return data?.message?.content ?? null;
}

/**
 * The provider: EDIT_AI_PROVIDER=ollama | openai | anthropic, or (unset) whichever paid key is present. A paid provider
 * without its key is null (503 nokey), so nothing paid is called unless the key is set on the server.
 */
function pickProvider() {
  const p = process.env.EDIT_AI_PROVIDER;
  if (p === 'ollama') return viaOllama;
  if (p === 'openai') return process.env.OPENAI_API_KEY ? viaOpenAI : null;
  if (p === 'anthropic') return process.env.ANTHROPIC_API_KEY ? viaClaude : null;
  return process.env.OPENAI_API_KEY ? viaOpenAI : process.env.ANTHROPIC_API_KEY ? viaClaude : null;
}

async function viaOpenAI(text, room, handled = []) {
  const { default: OpenAI } = await import('openai');
  const response = await new OpenAI().responses.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.5', store: false,
    input: [{ role: 'user', content: [{ type: 'input_text', text: ask(text, room, handled) }] }],
    text: { format: { type: 'json_schema', name: 'room_edits', strict: true, schema: EDIT_SCHEMA } },
  });
  return response.status === 'completed' ? response.output_text : null;
}

async function viaClaude(text, room, handled = []) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const message = await new Anthropic().messages.create({
    model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5', max_tokens: 4000,
    output_config: { format: { type: 'json_schema', schema: EDIT_SCHEMA } },
    messages: [{ role: 'user', content: ask(text, room, handled) }],
  });
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') return null;
  return message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') return send(res, 405, { error: 'failed' });
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* 壞掉的 Origin 當成外站 */ } if (host !== req.headers.host) return send(res, 403, { error: 'failed' }); }
  const provider = pickProvider();
  // GET: which profile the page should use (no model is called, nothing secret is returned).
  if (req.method === 'GET') return send(res, 200, { live: process.env.EDIT_AI_LIVE === '1' && !!provider, profile: profileOf() });
  if (!provider) return send(res, 503, { error: 'nokey' });
  if (process.env.EDIT_AI_LIVE !== '1') return send(res, 503, { error: 'off' });
  const { text, room, fast } = req.body ?? {};
  const handled = Array.isArray(req.body?.handled) ? req.body.handled.filter((h) => typeof h === 'string').slice(0, 8) : [];
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !room || typeof room !== 'object') return send(res, 400, { error: 'failed' });
  try {
    const raw = provider === viaOllama ? await viaOllama(text.trim(), room, { handled, fast: fast === true }) : await provider(text.trim(), room, handled);
    let body = null; try { body = JSON.parse(raw); } catch { /* 下面當成格式不對 */ }
    const out = clean(body);
    if (!out) return send(res, 502, { error: 'badformat' });
    const name = provider === viaOllama ? `ollama:${ollamaModel(fast === true)}` : provider === viaOpenAI ? `openai:${process.env.OPENAI_MODEL || 'gpt-5.5'}` : `anthropic:${process.env.ANTHROPIC_MODEL || 'claude-opus-5-5'}`;
    return send(res, 200, { ...out, provider: name, profile: profileOf() });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return send(res, 504, { error: 'timeout' });
    if (error?.cause?.code === 'ECONNREFUSED') return send(res, 503, { error: 'unreachable' });
    if (error?.status === 401 || error?.status === 403) return send(res, 503, { error: 'nokey' });
    if (error?.status === 429) return send(res, 429, { error: 'busy' });
    console.error('edit-room', error?.name);
    return send(res, 502, { error: 'failed' });
  }
}
