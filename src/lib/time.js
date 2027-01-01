// Hong Kong has no daylight saving time, so a fixed offset is always right.
const HK_OFFSET_MS = 8 * 60 * 60 * 1000;

function hkIso(date) {
  return new Date(new Date(date).getTime() + HK_OFFSET_MS).toISOString();
}

/** 2026-12-28 18:30 */
export function formatHk(date) {
  return hkIso(date).slice(0, 16).replace('T', ' ');
}

/** 202612281830 */
export function compactHk(date) {
  return hkIso(date).slice(0, 16).replace(/\D/g, '');
}
