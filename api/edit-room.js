// 用一句話改房間：真實模型的轉接層。瀏覽器送來一句話和房間摘要（roomBrief），這裡請模型只用固定的指令格式回答。
// 模型不能直接改資料：回傳的指令還要在瀏覽器經過 validate()，屋主看過預覽按「套用」才寫入。
//
// 預設關閉，不會呼叫付費 API。要開啟，必須同時：
//   1. 設定 OPENAI_API_KEY（模型可用 OPENAI_MODEL 換）或 ANTHROPIC_API_KEY（金鑰只在伺服器，同 api/read-plan.js）；
//   2. 設定 EDIT_AI_LIVE=1；
//   3. 前端以 ?ai=live 開啟編輯頁（否則一律用本機 mock）。
// 少任何一項都回 503，前端退回本機 mock，畫面標「AI 示意模式」。
// The SDKs load only when a model is actually called, so the off / no-key paths need no dependencies.

export const config = { maxDuration: 30 };

const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)); };

/** The fixed tool: a list of EditCommands, the same contract as prototype/fast-route/lib/edit-commands.js. */
export const EDIT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['commands', 'explanation', 'unknown'],
  properties: {
    commands: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['op', 'target', 'item', 'x', 'z', 'ry', 'variant', 'material', 'said'],
      properties: {
        op: { type: 'string', enum: ['move', 'rotate', 'remove', 'restore', 'add', 'swap', 'material'] },
        target: { type: ['string', 'null'] }, item: { type: ['string', 'null'] },
        x: { type: ['number', 'null'] }, z: { type: ['number', 'null'] }, ry: { type: ['number', 'null'] },
        variant: { type: ['integer', 'null'] }, material: { type: ['string', 'null'] }, said: { type: 'string' },
      } } },
    explanation: { type: 'string' },
    unknown: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'reason'], properties: { text: { type: 'string' }, reason: { type: 'string' } } } },
  },
};
export const EDIT_PROMPT = `你是室內設計編輯助理。屋主用一句話描述要怎麼改房間。只能用 commands 回答，每一項是一個編輯指令：
move（target, x, z：公尺，房間中心為原點，x 左到右，z 從後牆到前方；窗在後牆，門在右牆前端）、rotate（target, ry：絕對角度弧度，90° 一格）、
remove／restore（target）、add（item：只能是 addable 之一）、swap（target, variant：variants 的索引）、material（target 可為 wall／floor／cabinet 或家具, material：materials 之一）。
target 只能用房間摘要裡的 key；fixed 的不能 move／rotate／remove。不確定或做不到的片段放進 unknown 並說明原因，不要猜。用不到的欄位填 null。`;

const clean = (body) => ({
  commands: body.commands.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null))),
  explanation: body.explanation, unknown: body.unknown,
});

async function viaOpenAI(text, room) {
  const { default: OpenAI } = await import('openai');
  const response = await new OpenAI().responses.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.5', store: false,
    input: [{ role: 'user', content: [{ type: 'input_text', text: `${EDIT_PROMPT}\n房間摘要：${JSON.stringify(room)}\n屋主說：${text}` }] }],
    text: { format: { type: 'json_schema', name: 'room_edits', strict: true, schema: EDIT_SCHEMA } },
  });
  return response.status === 'completed' ? response.output_text : null;
}

async function viaClaude(text, room) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const message = await new Anthropic().messages.create({
    model: 'claude-opus-5-5', max_tokens: 4000,
    output_config: { format: { type: 'json_schema', schema: EDIT_SCHEMA } },
    messages: [{ role: 'user', content: `${EDIT_PROMPT}\n房間摘要：${JSON.stringify(room)}\n屋主說：${text}` }],
  });
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') return null;
  return message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'failed' });
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* 壞掉的 Origin 當成外站 */ } if (host !== req.headers.host) return send(res, 403, { error: 'failed' }); }
  const ask = process.env.OPENAI_API_KEY ? viaOpenAI : process.env.ANTHROPIC_API_KEY ? viaClaude : null;
  if (!ask) return send(res, 503, { error: 'nokey' });
  if (process.env.EDIT_AI_LIVE !== '1') return send(res, 503, { error: 'off' });
  const { text, room } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !room || typeof room !== 'object') return send(res, 400, { error: 'failed' });
  try {
    const raw = await ask(text.trim(), room);
    let body = null; try { body = JSON.parse(raw); } catch { /* 下面當成失敗 */ }
    if (!body || !Array.isArray(body.commands)) return send(res, 502, { error: 'failed' });
    return send(res, 200, clean(body));
  } catch (error) {
    if (error?.status === 401 || error?.status === 403) return send(res, 503, { error: 'nokey' });
    if (error?.status === 429) return send(res, 429, { error: 'busy' });
    console.error('edit-room', error?.name);
    return send(res, 502, { error: 'failed' });
  }
}
