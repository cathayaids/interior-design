// AI edit log (AD-031, a lean version of B5): one record per sentence the homeowner sends to 「用說的改」, so the team can
// see how often the AI does not understand and why. A record holds the sentence (kept 30 days), what kind of edit it
// asked for, the outcome, the reasons (out of the command set / failed validation / did not match the sentence), latency
// and cost. Never a key, an IP address or a project id.
//
// Where records go is pluggable, like server/design-quota.js:
//   - default: one JSON line on stdout WITHOUT the sentence (safe on Vercel, where log retention is not ours to set);
//   - fileBackend(dir): daily JSONL files ai-YYYY-MM-DD.jsonl, files older than RETENTION_DAYS deleted. The local dev
//     server (scripts/dev-server.mjs, the 5181/5182 previews) uses this, EDIT_AI_LOG_DIR (default .data/ai-log).
// Postgres (the ai_requests table in db/migrations/0001_init.sql) is AD-004's job; this module's record shape maps onto it.
import { appendFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { taipeiDate, taipeiDateBefore } from './taipei-day.js';

export const RETENTION_DAYS = 30;
export const SENTENCE_MAX = 500;
export const REASON_KINDS = ['out_of_scope', 'invalid', 'mismatch'];
export const OUTCOMES = ['ok', 'partial', 'unknown', 'blocked', 'choice'];
/** Which limit sent a sentence back to the rules: the per-minute, per-hour (client) or daily quota, or the model service. */
export const LIMITS = ['minute', 'hour', 'day', 'provider'];

/**
 * What kind of edit a sentence asks for, by keywords: several kinds can apply. Used only to group the log, never to
 * decide what the AI does. 'relative' and 'abstract' are the kinds the current command set cannot express (AD-033).
 */
const KINDS = [
  ['undo', /復原|上一步|剛剛|剛才|還原/],
  ['relative', /對著|面向|朝向|面對|旁邊|隔壁|前面|後面|床尾|床頭|中間|之間|離.{0,6}(公分|cm|米)|離.{1,8}[近遠]|靠近/],
  ['abstract', /寬敞|擠|溫馨|舒服|好看|質感|明亮|放鬆|動線|空間感|大一點的感覺|協調|整齊|高級|溫暖|冷/],
  ['resize', /尺寸|寬度|長度|高度|公分寬|cm寬|大一點|小一點|加大|縮小|改成\s*\d+|\d+\s*(公分|cm)\s*(寬|長|高)/],
  ['style', /風格|風$|風，|北歐|日式|工業|現代|極簡|鄉村|復古|侘寂|無印|套用/],
  ['material', /顏色|色|材質|木紋|大理石|布|皮|刷|漆|壁紙|牆|地板|天花|磁磚|石材|鋪|[白灰黑綠藍紅黃粉棕]/],
  ['remove', /拿掉|移除|刪除|不要|收起來|丟掉|去掉/],
  ['add', /加|添|多放|多一|放一|擺一|買/],
  ['swap', /換一款|換款|換成.{0,4}(款|張|個|座)|換個/],
  ['rotate', /轉|度/],
  ['move', /移|搬|挪|推|拉|放到|放在|擺到|擺在|靠牆|窗邊|角落/],
];
export function classifySentence(text) {
  const t = String(text ?? '');
  const kinds = KINDS.filter(([, re]) => re.test(t)).map(([k]) => k);
  return kinds.length ? kinds : ['other'];
}

/* ---------- the model calls, so a report can be joined with trusted latency and cost ---------- */

// requestId → { provider, status, outcome, ms, usage } for calls made by this instance in the last 10 minutes. The page's
// report names the requestId; latency and cost then come from the server, not from the page.
const calls = new Map();
const CALL_TTL_MS = 10 * 60 * 1000, CALLS_MAX = 2000;
export function rememberCall(id, info, now = Date.now()) {
  for (const [k, v] of calls) { if (now - v.at < CALL_TTL_MS && calls.size < CALLS_MAX) break; calls.delete(k); }
  calls.set(id, { ...info, at: now });
}
export function takeCall(id) {
  const c = calls.get(id);
  if (!c) return null;
  calls.delete(id);
  return c;
}

/* ---------- validating a report from the page ---------- */

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null);
const int = (v, max) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(Math.round(Number(v)), max) : null);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

/**
 * The record for one report from the page, or null when it is not a report. The page sends what only it knows (the
 * validation verdicts, what the sentence filter dropped); the server adds the time, the sentence kind and, when the
 * requestId matches a call it made, the provider, latency and cost.
 */
export function buildRecord(body, { call = null, now = new Date() } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const text = str(body.text, SENTENCE_MAX)?.trim();
  if (!text) return null;
  const reasons = list(body.reasons, 12)
    .filter((r) => r && REASON_KINDS.includes(r.kind))
    .map((r) => ({ kind: r.kind, ...(str(r.text, 120) ? { text: str(r.text, 120) } : {}), ...(str(r.reason, 200) ? { reason: str(r.reason, 200) } : {}) }));
  const outcome = OUTCOMES.includes(body.outcome) ? body.outcome : null;
  if (!outcome) return null;
  const usage = call?.usage ?? null;
  return {
    at: now.toISOString(),
    sentence: text,
    kinds: classifySentence(text),
    mode: ['hybrid', 'live', 'mock'].includes(body.mode) ? body.mode : 'mock',
    // who produced the edits: the rules alone, or the model (named only when this server made the call)
    answeredBy: call ? 'model' : body.answeredBy === 'model' ? 'model' : 'rules',
    model: call?.provider ?? null,
    modelStatus: call ? call.outcome : null,
    fallback: str(body.fallback, 32),
    limit: LIMITS.includes(body.limit) ? body.limit : null,
    outcome,
    reasons,
    counts: { commands: int(body.counts?.commands, 50) ?? 0, invalid: int(body.counts?.invalid, 50) ?? 0,
      unknown: int(body.counts?.unknown, 50) ?? 0, choices: int(body.counts?.choices, 50) ?? 0, dropped: int(body.counts?.dropped, 50) ?? 0 },
    latencyMs: int(body.latencyMs, 600000),
    modelMs: call?.ms ?? null,
    promptTokens: usage?.promptTokens ?? null,
    completionTokens: usage?.completionTokens ?? null,
    costUsd: typeof usage?.cost === 'number' ? usage.cost : null,
  };
}

/* ---------- storage ---------- */

/** stdout, without the sentence: only kinds, outcome, reason kinds and numbers. */
export const consoleBackend = (record) => {
  const { sentence, reasons, ...rest } = record;
  console.log(JSON.stringify({ event: 'edit-outcome', ...rest, reasons: reasons.map((r) => r.kind) }));
};

/** Daily JSONL files in `dir`, named by the Taiwan date (`at` stays UTC); files older than `days` are deleted (checked at most once an hour). */
export function fileBackend(dir, { days = RETENTION_DAYS } = {}) {
  let lastPurge = 0;
  const backend = async (record) => {
    await mkdir(dir, { recursive: true });
    await appendFile(join(dir, `ai-${taipeiDate(record.at)}.jsonl`), JSON.stringify(record) + '\n', 'utf8');
    if (Date.now() - lastPurge > 3600 * 1000) { lastPurge = Date.now(); await purgeOld(dir, { days }); }
  };
  backend.dir = dir;
  return backend;
}

/** Delete ai-YYYY-MM-DD.jsonl files whose (Taiwan) day is more than `days` days before today in Taiwan. Returns the deleted names. */
export async function purgeOld(dir, { days = RETENTION_DAYS, now = new Date() } = {}) {
  const cutoff = taipeiDateBefore(days, now);
  const names = await readdir(dir).catch(() => []);
  const old = names.filter((n) => /^ai-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n) && n.slice(3, 13) < cutoff);
  await Promise.all(old.map((n) => unlink(join(dir, n)).catch(() => {})));
  return old;
}

let backend = consoleBackend;
export const setAiLogBackend = (fn) => { backend = fn ?? consoleBackend; };
export const aiLogBackend = () => backend;
export async function writeRecord(record) { await backend(record); }
