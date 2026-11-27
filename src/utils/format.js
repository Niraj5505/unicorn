/**
 * Format a raw user/MongoDB ID into a compact numeric Member ID like UC1000.
 */
export function formatMemberId(id) {
  if (!id) return 'UC1000';
  const raw = String(id).trim();
  if (/^UC\d{4,6}$/i.test(raw)) {
    return raw.toUpperCase();
  }
  if (/^(UC|UNC)-?\d+$/i.test(raw)) {
    const digits = raw.replace(/\D/g, '').slice(-4).padStart(4, '0');
    return `UC${digits}`;
  }
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const code = 1000 + (hash % 9000);
  return `UC${code}`;
}

/**
 * Normalize legacy "Unicorn" rank/tier labels to "UC Fincorp".
 */
export function formatRank(rank, fallback = 'Starter UC Fincorp') {
  if (!rank) return fallback;
  return String(rank).replace(/unicorn/gi, 'UC Fincorp');
}
