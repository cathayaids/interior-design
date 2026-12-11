// Sum up the 「用說的改」 log (server/ai-log.js file backend) for the last N days.
//   node scripts/ai-log-report.mjs [days=7] [dir=.data/ai-log] [--json]
// "Not understood" = outcome unknown, blocked or partial (some part of the sentence was not done); choice counts as understood.
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { taipeiDateBefore } from '../server/taipei-day.js';
import { isMain } from './lib/is-main.mjs';

export function summarize(records) {
  const count = (fn) => records.reduce((m, r) => { for (const k of [].concat(fn(r))) m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const missed = records.filter((r) => ['unknown', 'blocked', 'partial'].includes(r.outcome));
  const ms = records.map((r) => r.latencyMs).filter(Number.isFinite).sort((a, b) => a - b);
  const pct = (p) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] : null);
  const cost = records.reduce((s, r) => s + (typeof r.costUsd === 'number' ? r.costUsd : 0), 0);
  return {
    sentences: records.length,
    notUnderstoodRate: records.length ? Math.round((missed.length / records.length) * 1000) / 10 : null,
    outcomes: count((r) => r.outcome),
    answeredBy: count((r) => r.answeredBy),
    modelCalls: records.filter((r) => r.model).length,
    // which limit sent sentences back to the rules: busy:minute / busy:hour / busy:day / busy:provider (AD-038)
    fallbacks: count((r) => (r.fallback ? (r.limit ? `${r.fallback}:${r.limit}` : r.fallback) : [])),
    missedByKind: count((r) => (missed.includes(r) ? r.kinds : [])),
    reasons: count((r) => r.reasons.map((x) => x.kind)),
    latencyMs: { p50: pct(0.5), p90: pct(0.9) },
    costUsd: Math.round(cost * 1e6) / 1e6,
  };
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--json');
  const days = Number(args[0]) || 7;
  const dir = resolve(args[1] || process.env.EDIT_AI_LOG_DIR || '.data/ai-log');
  const since = taipeiDateBefore(days);   // files are named by Taiwan date
  const names = (await readdir(dir).catch(() => [])).filter((n) => /^ai-\d{4}-\d{2}-\d{2}\.jsonl$/.test(n) && n.slice(3, 13) >= since).sort();
  const records = [];
  for (const n of names) for (const line of (await readFile(join(dir, n), 'utf8')).split('\n')) if (line.trim()) { try { records.push(JSON.parse(line)); } catch { /* a cut-off line */ } }
  const s = summarize(records);
  if (process.argv.includes('--json')) return console.log(JSON.stringify(s, null, 2));
  console.log(`「用說的改」紀錄：最近 ${days} 天，${dir}`);
  console.log(`句數 ${s.sentences}，聽不懂比例 ${s.notUnderstoodRate ?? '—'}%，模型呼叫 ${s.modelCalls} 次，費用 US$${s.costUsd}`);
  console.log(`延遲 P50 ${s.latencyMs.p50 ?? '—'} ms，P90 ${s.latencyMs.p90 ?? '—'} ms`);
  console.log('結果', s.outcomes);
  console.log('原因', s.reasons);
  console.log('聽不懂的句型', s.missedByKind);
  if (Object.keys(s.fallbacks).length) console.log('退回規則', s.fallbacks);
}

if (isMain(import.meta.url)) main();
