// 讀平面圖：瀏覽器把圖片或 PDF 送來，這裡請模型讀出房間與尺寸，有可核對比例時也回傳格局草案。
// 金鑰只放在伺服器（Vercel 環境變數），不會到瀏覽器。檔案不留存。
// 有 OPENAI_API_KEY 就用 OpenAI（模型可用 OPENAI_MODEL 換）；否則有 ANTHROPIC_API_KEY 就用 Claude。
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {reserveAiRequest} from '../server/design-quota.js';
import { PLAN_SCHEMA, PLAN_PROMPT, SPACE_IMAGE_SCHEMA, SPACE_IMAGE_PROMPT, ROOM_PHOTOS_SCHEMA, ROOM_PHOTOS_PROMPT,
  planResponseFromAnalysis, photoFromAnalysis, roomPhotosFromAnalysis, MAX_BYTES, MEDIA } from '../prototype/fast-route/lib/plan.js';

export const config = { maxDuration: 60 };

const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)); };
const MAX_ALBUM_PHOTO_BYTES = 256_000;
const MAX_ALBUM_PHOTO_BASE64 = 4 * Math.ceil(MAX_ALBUM_PHOTO_BYTES / 3);

function fromAlbumOrigin(req) {
  const {host, origin, 'sec-fetch-site':site} = req.headers;
  if (typeof host !== 'string' || !/^[a-z0-9.:[\]-]+$/i.test(host) || site && site !== 'same-origin') return false;
  // Hosted Vercel routes are HTTPS; the local development server uses its actual socket.
  const environment = process.env.VERCEL_ENV;
  const hosted = environment === 'preview' || environment === 'production' || (environment !== 'development' && process.env.VERCEL === '1');
  const scheme = hosted || req.socket?.encrypted ? 'https' : 'http';
  try { return origin === new URL(scheme + '://' + host).origin; } catch { return false; }
}

/** 兩家各自回 { text } 或 { stop: true }（被拒答或被截斷）。 */
async function viaOpenAI(files, {schema, prompt, name = 'floor_plan', album = false}) {
  const content = files.map(({media,data}) => {
    const url = `data:${media};base64,${data}`;
    return media === 'application/pdf' ? { type: 'input_file', filename: 'plan.pdf', file_data: url }
      : { type: 'input_image', image_url: url, detail: 'high' };
  });
  const response = await new OpenAI(album ? {maxRetries:0} : {}).responses.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.5',
    store: false,
    input: [{ role: 'user', content: [...content, { type: 'input_text', text: prompt }] }],
    text: { format: { type: 'json_schema', name, strict: true, schema } },
  });
  if (response.status !== 'completed') return { stop: true };
  return { text: response.output_text };
}

async function viaClaude(files, {schema, prompt, album = false}) {
  const content = files.map(({media,data}) => media === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: media, data } }
    : { type: 'image', source: { type: 'base64', media_type: media, data } });
  const message = await new Anthropic(album ? {maxRetries:0} : {}).beta.messages.stream({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    ...(!album ? {betas:['server-side-fallback-2026-07-01'],fallbacks:'default'} : {}),
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: [...content, { type: 'text', text: prompt }] }],
  }).finalMessage();
  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') return { stop: true };
  return { text: message.content.filter((b) => b.type === 'text').map((b) => b.text).join('') };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'failed' });
  // 只收自己網站送來的請求
  const batch = req.body?.mode === 'room-photos';
  const origin = req.headers.origin;
  if (batch && !fromAlbumOrigin(req)) return send(res, 403, {error:'failed'});
  if (!batch && origin) { let host = ''; try { host = new URL(origin).host; } catch { /* 壞掉的 Origin 當成外站 */ } if (host !== req.headers.host) return send(res, 403, { error: 'failed' }); }
  const read = process.env.OPENAI_API_KEY ? viaOpenAI : process.env.ANTHROPIC_API_KEY ? viaClaude : null;
  if (!read) return send(res, 503, { error: 'nokey' });

  const { media, data, allowPhoto, photos } = req.body ?? {};
  const files = batch ? photos : [{media,data}];
  if (batch && (!Array.isArray(files) || files.length < 3 || files.length > 6)) return send(res, 400, {error:'failed'});
  if (!files.every(file => MEDIA.includes(file?.media) && typeof file.data === 'string')) return send(res, 400, {error:'failed'});
  if (files.some(file => batch ? file.data.length > MAX_ALBUM_PHOTO_BASE64 : file.data.length * .75 > MAX_BYTES)) {
    return send(res, 413, {error:'toobig'});
  }
  if (batch) {
    if (files.some(({data,media}) => media !== 'image/jpeg' || !data.startsWith('/9j/') ||
      data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) ||
      new Set(files.map(file => file.data)).size !== files.length) return send(res, 400, {error:'failed'});
    if (files.some(file => Buffer.byteLength(file.data, 'base64') > MAX_ALBUM_PHOTO_BYTES)) return send(res, 413, {error:'toobig'});
  } else if (!/^[A-Za-z0-9+/]+=*$/.test(data)) return send(res, 400, {error:'failed'});

  try {
    if (batch) {
      const quota = await reserveAiRequest('interior-design:room-photo-album:v1', 200, undefined, {postgresIfNoRedis:true});
      if (quota !== 'allowed') return send(res, quota === 'limited' ? 429 : 503, {error:'busy'});
    }
    const readPhoto = allowPhoto === true && media !== 'application/pdf';
    const got = await read(files, batch ? {schema:ROOM_PHOTOS_SCHEMA,prompt:ROOM_PHOTOS_PROMPT,name:'room_photos',album:true} : readPhoto
      ? {schema:SPACE_IMAGE_SCHEMA, prompt:SPACE_IMAGE_PROMPT}
      : {schema:PLAN_SCHEMA, prompt:PLAN_PROMPT});
    if (got.stop) return send(res, 502, { error: 'failed' });
    let raw = null; try { raw = JSON.parse(got.text); } catch { /* 下面當成讀不出來 */ }
    if (batch) {
      const album = roomPhotosFromAnalysis(raw, files.length);
      return send(res, 200, album ?? {error:'notplan'});
    }
    if (raw?.is_floor_plan === false) {
      const photo = readPhoto && photoFromAnalysis(raw.photo);
      return send(res, 200, photo ? {photo} : {error:'notplan'});
    }
    let layoutStatus;
    const plan = planResponseFromAnalysis(raw, reason => { layoutStatus = reason; });
    if (!plan) return send(res, 502, { error: 'failed' });
    return send(res, 200, layoutStatus && plan.rooms.length > 1 ? {...plan, layoutStatus} : plan);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError || error instanceof OpenAI.AuthenticationError || error instanceof OpenAI.PermissionDeniedError) return send(res, 503, { error: 'nokey' });
    if (error instanceof Anthropic.RateLimitError || error instanceof OpenAI.RateLimitError) return send(res, 429, { error: 'busy' });
    if (error instanceof Anthropic.APIError || error instanceof OpenAI.APIError) { console.error('read-plan', error.status, error.code); return send(res, 502, { error: error.status === 413 ? 'toobig' : error.status >= 500 ? 'busy' : 'failed' }); }
    console.error('read-plan', error?.name);
    return send(res, 500, { error: 'failed' });
  }
}
