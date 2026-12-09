// Local development server: serves the built site (dist/) and the serverless functions in api/ on one origin,
// so the editor can reach /api/edit-room. Not used in production (Vercel serves both there).
//
//   sh scripts/build-site.sh
//   node --env-file=.env.local scripts/dev-server.mjs                       (variables in a KEY=VALUE file, see .env.example)
//   OPENROUTER_API_KEY="$(cat '<key file>')" EDIT_AI_LIVE=1 node scripts/dev-server.mjs   (a file that holds only the key)
//   EDIT_AI_LIVE=1 EDIT_AI_PROVIDER=ollama node scripts/dev-server.mjs      (local Ollama, free)
//   open http://127.0.0.1:5182/      (with a model set up, the editor uses it by default; ?ai=rules for the rules only)
//
// Each 「用說的改」 sentence is logged to EDIT_AI_LOG_DIR (default .data/ai-log, git-ignored): daily JSONL files with the
// sentence, its kind, outcome, reasons, latency and cost, deleted after 30 days. `node scripts/ai-log-report.mjs` sums it up.
//
// PORT (default 5182) and HOST (default 127.0.0.1) can be changed. Nothing paid is called unless you set a key yourself.
// The daily AI quota is counted in memory here (same limits as production); on Vercel it is the shared Redis counter.
import { resolve } from 'node:path';
import { createAppServer } from '../server/http-server.js';
import { dailyBucket, setQuotaBackend } from '../server/design-quota.js';
import { fileBackend, setAiLogBackend } from '../server/ai-log.js';
import { assertCatalogConfig } from '../server/catalog-db.js';

// Local daily quota: the same limits as the shared Redis counter (server/design-quota.js), kept in this process only
// (a restart starts at zero). Calendar-day counters (the AI edit one) are filed by Taiwan date like their Redis keys, so
// they reset at 00:00 Taiwan.
const used = new Map();
setQuotaBackend((key, limit, windowSeconds = 86400, options = {}) => {
  const k = `${dailyBucket(options) ?? Math.floor(Date.now() / 1000 / windowSeconds)}:${key}`;
  if ((used.get(k) ?? 0) >= limit) return 'limited';
  used.set(k, (used.get(k) ?? 0) + 1);
  return { state: 'allowed', used: used.get(k) };   // the count lets server/ai-alerts.js alert at 80 % locally too
});

const aiLogDir = resolve(process.env.EDIT_AI_LOG_DIR || '.data/ai-log');
setAiLogBackend(fileBackend(aiLogDir));

assertCatalogConfig();
const port = process.env.PORT === '0' ? 0 : Number(process.env.PORT) || 5182;
const host = process.env.HOST || '127.0.0.1';
const server = createAppServer();

server.listen(port, host, () => {
  // Never print a key: only whether one is set.
  const p = process.env.EDIT_AI_PROVIDER || 'openrouter';
  const keyed = (name) => (process.env[name] ? 'key set' : `no ${name}`);
  const provider = p === 'ollama' ? `ollama ${process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b'}${process.env.OLLAMA_FAST_MODEL ? ` (fast: ${process.env.OLLAMA_FAST_MODEL})` : ''}`
    : p === 'openrouter' ? `openrouter ${process.env.EDIT_AI_MODEL || 'openai/gpt-6.1-terra'} (${keyed('OPENROUTER_API_KEY')}, daily limit ${process.env.EDIT_AI_DAILY_LIMIT || 200}, local count)`
    : p === 'openai' ? `openai (${keyed('OPENAI_API_KEY')})` : p === 'anthropic' ? `anthropic (${keyed('ANTHROPIC_API_KEY')})` : `unknown provider ${p}`;
  const live = process.env.EDIT_AI_LIVE === '1';
  console.log(`dev server http://${host}:${server.address().port}/  AI: ${provider}, EDIT_AI_LIVE=${live ? 'on (editor default: rules first, then the model)' : 'off (editor: rules only)'}, log: ${aiLogDir}`);
});
