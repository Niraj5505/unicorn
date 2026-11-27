/**
 * Format a raw user/MongoDB ID into a compact Member ID for display.
 * Preserves short custom IDs and shortens 24-char ObjectIds to UC-XXXXXX.
 */
export function formatMemberId(id) {
  if (!id) return 'UC-000000';
  const raw = String(id).trim();
  if (raw.length > 10) {
    return `UC-${raw.slice(-6).toUpperCase()}`;
  }
  if (/^UNC-/i.test(raw)) {
    return `UC-${raw.slice(4)}`;
  }
  return raw;
}

/**
 * Normalize legacy "Unicorn" rank/tier labels to "UC Fincorp".
 */
export function formatRank(rank, fallback = 'Starter UC Fincorp') {
  if (!rank) return fallback;
  return String(rank).replace(/unicorn/gi, 'UC Fincorp');
}
