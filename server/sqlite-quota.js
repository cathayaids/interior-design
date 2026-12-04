// Durable single-machine quotas, separate from the catalogue. Never installed by Vercel handlers.
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { dailyBucket } from './design-quota.js';
import { secondsToTaipeiMidnight } from './taipei-day.js';

export function sqliteQuota(path, { now = Date.now } = {}) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  chmodSync(path, 0o600);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS request_quota (key TEXT PRIMARY KEY, used INTEGER NOT NULL, expires_at INTEGER NOT NULL);`);
  const reserve = db.prepare(`INSERT INTO request_quota AS q (key,used,expires_at) VALUES (?,1,?)
    ON CONFLICT(key) DO UPDATE SET
      used = CASE WHEN q.expires_at <= ? THEN 1 ELSE q.used+1 END,
      expires_at = CASE WHEN q.expires_at <= ? THEN excluded.expires_at ELSE q.expires_at END
    WHERE q.expires_at <= ? OR q.used < ? RETURNING used`);
  const purge = db.prepare('DELETE FROM request_quota WHERE expires_at <= ?');
  let lastPurge = -Infinity;
  return {
    reserve(key, limit, windowSeconds = 86400, options = {}) {
      try {
        if (!Number.isInteger(limit) || limit <= 0 || !Number.isInteger(windowSeconds) || windowSeconds <= 0) return { state: 'unavailable' };
        const at = now(), day = dailyBucket(options, at);
        if (at - lastPurge >= 3600000) { purge.run(at); lastPurge = at; }
        const expires = at + 1000 * (day ? secondsToTaipeiMidnight(at) + 3600 : windowSeconds);
        const row = reserve.get(day ? `${key}:${day}` : key, expires, at, at, at, limit);
        return row ? { state: 'allowed', used: row.used } : { state: 'limited' };
      } catch { return { state: 'unavailable' }; } // Fail closed: no paid call on a storage error.
    },
    close() { db.close(); },
  };
}
