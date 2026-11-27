// Calendar days in Taiwan (UTC+8, no daylight saving): daily AI quotas reset at 00:00 Taiwan time and the AI edit log
// is filed by Taiwan date (AD-038), so a day in the numbers is the homeowner's day, not UTC's (which ends at 08:00).
const OFFSET_MS = 8 * 3600 * 1000;

/** 'YYYY-MM-DD' of `at` (a Date, ISO string or epoch ms) in Taiwan. */
export function taipeiDate(at = Date.now()) {
  return new Date(new Date(at).getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Seconds from `at` until the next 00:00 in Taiwan (1–86400). */
export function secondsToTaipeiMidnight(at = Date.now()) {
  const ms = new Date(at).getTime() + OFFSET_MS;
  return Math.ceil((86400 * 1000 - (((ms % 86400000) + 86400000) % 86400000)) / 1000) || 86400;
}

/** The Taiwan date `days` days before the Taiwan date of `at`. */
export function taipeiDateBefore(days, at = Date.now()) {
  return taipeiDate(new Date(at).getTime() - days * 86400 * 1000);
}
