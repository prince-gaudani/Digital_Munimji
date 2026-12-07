export const MIN_CUSTOM_DAYS = 1;
export const MAX_CUSTOM_DAYS = 1095; // 3 years

export const DEFAULT_EXPIRY_PRESETS = [
  { days: 3, label: '3 દિવસ' },
  { days: 15, label: '15 દિવસ' },
  { days: 90, label: '3 મહિના' },
  { days: 180, label: '6 મહિના' },
  { days: 365, label: '1 વર્ષ' },
  { days: 730, label: '2 વર્ષ' },
  { days: 1095, label: '3 વર્ષ' },
];
export const DEFAULT_PREDICT_PRESETS = [1, 3, 7, 15, 30, 90, 365];

/**
 * Clamp any numeric or string input to the valid integer range [1, 1095].
 */
export function clampCustomDays(value, min = MIN_CUSTOM_DAYS, max = MAX_CUSTOM_DAYS) {
  const cleaned = String(value ?? '').trim();
  if (!/^-?\d+$/.test(cleaned)) {
    return min;
  }
  const parsed = Number.parseInt(cleaned, 10);
  if (Number.isNaN(parsed)) {
    return min;
  }
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Apply a quick-stepper delta (-10, -1, +1, +10) and clamp to [min, max].
 */
export function stepCustomDays(current, delta, min = MIN_CUSTOM_DAYS, max = MAX_CUSTOM_DAYS) {
  const base = clampCustomDays(current, min, max);
  return Math.min(max, Math.max(min, base + delta));
}

/**
 * Compute target expiry date string (YYYY-MM-DD) as baseDate + customDays.
 */
export function computeExpiryDateISO(customDays, baseDate = new Date()) {
  const days = clampCustomDays(customDays);
  const result = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + days,
  );
  const yyyy = result.getFullYear();
  const mm = String(result.getMonth() + 1).padStart(2, '0');
  const dd = String(result.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
