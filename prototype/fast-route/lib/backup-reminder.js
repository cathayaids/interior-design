// AD-090 (F-061-7): a home lives only in this browser. Remind the owner to download a backup (the draft file) when it
// has changes that no backup holds for BACKUP_REMIND_MS, and tell Safari users why. Pure helpers; the page owns the
// storage and the drawing.
//
// Per home, in localStorage under BACKUP_PREFIX + id: {backedUpAt?, pendingSince?}
//   backedUpAt    when this browser last downloaded the home's draft file
//   pendingSince  the first design change since then (null: nothing new since the backup)
// A home without a record that has been edited counts its changes from its last edit (older homes, before AD-090).
// localStorage is the right place: when Safari clears it, the home itself is gone with it.

export const BACKUP_PREFIX = 'interior-design.backup.v1:';
/** PO 2026-12-04: N = 3 days. */
export const BACKUP_REMIND_MS = 3 * 24 * 60 * 60 * 1000;

export function readBackup(storage, id) {
  try {
    const value = JSON.parse(storage.getItem(BACKUP_PREFIX + id) ?? 'null');
    if (!value || typeof value !== 'object') return {};
    const time = n => (Number.isFinite(n) && n > 0 ? n : undefined);
    return { backedUpAt: time(value.backedUpAt), pendingSince: value.pendingSince === null ? null : time(value.pendingSince) };
  } catch { return {}; }
}

function write(storage, id, record) {
  try { storage.setItem(BACKUP_PREFIX + id, JSON.stringify(record)); } catch { /* a reminder is a convenience */ }
}

/** A design change was saved: the oldest change no backup holds keeps its time. */
export function noteDesignChange(storage, id, now) {
  const record = readBackup(storage, id);
  if (record.pendingSince) return;
  write(storage, id, { ...record, pendingSince: now });
}

/** The draft file was downloaded: everything up to now is in a backup. */
export function noteBackup(storage, id, now) {
  write(storage, id, { backedUpAt: now, pendingSince: null });
}

/** Since when the home has changes no backup holds (null: none). */
export function unbackedSince(record, editedAt) {
  if (record.pendingSince !== undefined) return record.pendingSince;
  return editedAt && editedAt > (record.backedUpAt ?? 0) ? editedAt : null;
}

/** True when those changes are BACKUP_REMIND_MS old or older. */
export const needsBackup = (record, editedAt, now) => {
  const since = unbackedSince(record, editedAt);
  return since != null && now - since >= BACKUP_REMIND_MS;
};

/** Safari on a Mac, and every browser on iOS / iPadOS (all are WebKit and clear site data the same way). */
export function isSafariStorage({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const safari = /Safari\//.test(userAgent) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\/|Android/.test(userAgent);
  return ios || safari;
}

/**
 * Ask for persistent storage without showing anything. Firefox answers with a permission prompt, so it is not asked.
 * Never throws; resolves to the browser's answer, or null when it was not asked.
 */
export async function requestPersistence(navigatorLike) {
  const storage = navigatorLike?.storage;
  if (typeof storage?.persist !== 'function' || /Firefox\//.test(navigatorLike.userAgent ?? '')) return null;
  try {
    if (typeof storage.persisted === 'function' && await storage.persisted()) return true;
    return Boolean(await storage.persist());
  } catch { return null; }
}
