// 用一句話改房間：真實模型的轉接層。瀏覽器送來一句話和房間摘要（roomBrief），這裡請模型只用固定的指令格式回答。
// 模型不能直接改資料：回傳的指令還要在瀏覽器經過 validate()，屋主看過預覽按「套用」才寫入。
//
// 預設關閉，不會呼叫付費 API。要開啟，必須同時：
//   1. 選一個供應商：
//      - 本機 Ollama（免費，只在本機）：EDIT_AI_PROVIDER=ollama，可選 OLLAMA_URL（預設 http://127.0.0.1:11434）、
//        OLLAMA_MODEL（預設 qwen2.5-coder:7b）、OLLAMA_TIMEOUT_MS（預設 30000）；
//      - 或付費模型：OPENAI_API_KEY（模型可用 OPENAI_MODEL 換）或 ANTHROPIC_API_KEY（金鑰只在伺服器，同 api/read-plan.js）；
//   2. 設定 EDIT_AI_LIVE=1；
//   3. 前端以 ?ai=live 開啟編輯頁（否則一律用本機 mock）。
// 少任何一項都回 503；模型逾時回 504、格式不對回 502。前端都會退回本機 mock，並在畫面上說明原因。
// The SDKs load only when a model is actually called, so the off / no-key paths need no dependencies.

export const config = { maxDuration: 30 };

const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)); };

/** The fixed tool: a list of EditCommands, the same contract as prototype/fast-route/lib/edit-commands.js. */
export const EDIT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['commands', 'explanation', 'unknown'],
  properties: {
    commands: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['op', 'target', 'item', 'x', 'z', 'ry', 'variant', 'material', 'color', 'style', 'look', 'mode', 'said'],
      properties: {
        op: { type: 'string', enum: ['move', 'rotate', 'remove', 'restore', 'add', 'swap', 'material', 'style'] },
        target: { type: ['string', 'null'] }, item: { type: ['string', 'null'] },
        x: { type: ['number', 'null'] }, z: { type: ['number', 'null'] }, ry: { type: ['number', 'null'] },
        variant: { type: ['integer', 'null'] }, material: { type: ['string', 'null'] }, color: { type: ['string', 'null'] },
        style: { type: ['string', 'null'] }, look: { type: ['string', 'null'] }, mode: { type: ['string', 'null'], enum: ['all', 'untouched', null] },
        said: { type: 'string' },
      } } },
    explanation: { type: 'string' },
    unknown: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'reason'], properties: { text: { type: 'string' }, reason: { type: 'string' } } } },
  },
};
export const EDIT_PROMPT = `你是室內設計編輯助理。屋主用一句話描述要怎麼改房間。只能用 commands 回答；一句話裡有幾件事就給幾個指令。
座標：公尺，房間中心是 (0,0)。x 往右變大、往左變小；z 往前（門口方向）變大、往後（窗邊）變小。窗在後牆（z = -d/2），門在右牆前端。
指令（用不到的欄位一律填 null）：
- move：target、x、z 是「移動後的絕對位置」。相對移動要用目前位置計算，例如「沙發往窗邊移 50 公分」→ z = 沙發目前 z - 0.5，x 不變。
- rotate：target、ry 是「轉完後的絕對角度（弧度）」= 目前 turn + 要轉的角度，例如轉 90 度加 1.5708、轉 45 度加 0.7854。
- remove／restore：target。
- add：item 是 addable 的 key（例如 lamp）或物件庫的 'lib:<key>'；有說位置就給 x、z，否則填 null。
- swap：target、variant 是 variants 陣列的索引。
- material：target 是家具 key，或表面 wall:north／wall:west（左牆）／wall:east（右牆）／wall:south／wall:all（所有牆）／floor／ceiling／cabinet:door（門片）／cabinet:top（檯面）／cabinet:handle（把手）；
  material 必須是房間摘要裡列出的 id（家具用它自己的 materials，表面用 surfaces 的清單），或改用 color（'#rrggbb'）。
- style：style 是 styles 之一，可給 look；mode 為 all（整間）或 untouched（只換沒改過的，例如「但保留沙發」）。
target 只能用房間摘要裡的 key；fixed 的不能 move／rotate／remove；locked 的不要改。不確定或做不到的片段放進 unknown 並說明原因，不要猜。`;

const OPS = EDIT_SCHEMA.properties.commands.items.properties.op.enum;
/** Drop null fields; null when the answer is not the agreed shape (the page then falls back to the mock and says so). */
export const clean = (body) => {
  if (!body || !Array.isArray(body.commands) || !body.commands.every((c) => c && OPS.includes(c.op))) return null;
  return {
    commands: body.commands.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null && v !== ''))),
    explanation: typeof body.explanation === 'string' ? body.explanation : '',
    unknown: Array.isArray(body.unknown) ? body.unknown.filter((u) => u && typeof u.text === 'string') : [],
  };
};
const ask = (text, room) => `${EDIT_PROMPT}\n房間摘要：${JSON.stringify(room)}\n屋主說：${text}`;

/** Local Ollama with structured output: POST /api/chat, the JSON schema in `format` (docs/api.md, 「Structured outputs」). */
export async function viaOllama(text, room, { fetchImpl = globalThis.fetch } = {}) {
  const base = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b';
  const response = await fetchImpl(`${base}/api/chat`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(Number(process.env.OLLAMA_TIMEOUT_MS) || 30000),
    // think:false keeps thinking models (qwen3) from writing their reasoning first; other models ignore it.
    body: JSON.stringify({ model, messages: [{ role: 'user', content: ask(text, room) }], stream: false, format: EDIT_SCHEMA,
      options: { temperature: 0 }, think: process.env.OLLAMA_THINK === '1' }),
  });
  if (!response.ok) { const e = new Error('ollama'); e.status = response.status; throw e; }
  const data = await response.json();
  return data?.message?.content ?? null;
}

async function viaOpenAI(text, room) {
  const { default: OpenAI } = await import('openai');
  const response = await new OpenAI().responses.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.5', store: false,
    input: [{ role: 'user', content: [{ type: 'input_text', text: ask(text, room) }] }],
    text: { format: { type: 'json_schema', name: 'room_edits', strict: true, schema: EDIT_SCHEMA } },
  });
  return response.status === 'completed' ? response.output_text : null;
}

async function viaClaude(text, room) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const message = await new Anthropic().messages.create({
    model: 'claude-opus-5-5', max_tokens: 4000,
    output_config: { format: { type: 'json_schema', schema: EDIT_SCHEMA } },
    messages: [{ role: 'user', content: ask(text, room) }],
  });
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') return null;
  return message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'failed' });
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* 壞掉的 Origin 當成外站 */ } if (host !== req.headers.host) return send(res, 403, { error: 'failed' }); }
  const provider = process.env.EDIT_AI_PROVIDER === 'ollama' ? viaOllama
    : process.env.OPENAI_API_KEY ? viaOpenAI : process.env.ANTHROPIC_API_KEY ? viaClaude : null;
  if (!provider) return send(res, 503, { error: 'nokey' });
  if (process.env.EDIT_AI_LIVE !== '1') return send(res, 503, { error: 'off' });
  const { text, room } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !room || typeof room !== 'object') return send(res, 400, { error: 'failed' });
  try {
    const raw = await provider(text.trim(), room);
    let body = null; try { body = JSON.parse(raw); } catch { /* 下面當成格式不對 */ }
    const out = clean(body);
    if (!out) return send(res, 502, { error: 'badformat' });
    return send(res, 200, { ...out, provider: process.env.EDIT_AI_PROVIDER === 'ollama' ? `ollama:${process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b'}` : 'live' });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return send(res, 504, { error: 'timeout' });
    if (error?.cause?.code === 'ECONNREFUSED') return send(res, 503, { error: 'unreachable' });
    if (error?.status === 401 || error?.status === 403) return send(res, 503, { error: 'nokey' });
    if (error?.status === 429) return send(res, 429, { error: 'busy' });
    console.error('edit-room', error?.name);
    return send(res, 502, { error: 'failed' });
  }
}
