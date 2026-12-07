import { clampCustomDays } from './customDays.js';

const GUJARATI_DIGITS_MAP = {
  '૦': '0',
  '૧': '1',
  '૨': '2',
  '૩': '3',
  '૪': '4',
  '૫': '5',
  '૬': '6',
  '૭': '7',
  '૮': '8',
  '૯': '9',
};

const WORD_TO_DAYS = [
  { pattern: /\b(tran|teen|3)\s*(varsh|varas|saal|year|years)\b|ત્રણ\s*(વર્ષ|સાલ)/i, days: 1095 },
  { pattern: /\b(be|do|2)\s*(varsh|varas|saal|year|years)\b|બે\s*(વર્ષ|સાલ)/i, days: 730 },
  { pattern: /\b(ek|1)\s*(varsh|varas|saal|year)\b|એક\s*(વર્ષ|સાલ)/i, days: 365 },
  { pattern: /\b(chha|chhe|six|6)\s*(mahina|mahine|month|months)\b|છ\s*(મહિના|મહિનો)/i, days: 180 },
  { pattern: /\b(tran|teen|three|3)\s*(mahina|mahine|month|months)\b|ત્રણ\s*(મહિના|મહિનો)/i, days: 90 },
  { pattern: /\b(be|do|two|2)\s*(mahina|mahine|month|months)\b|બે\s*(મહિના|મહિનો)/i, days: 60 },
  { pattern: /\b(ek|one|1)\s*(mahina|mahino|month)\b|એક\s*(મહિનો|મહિના)/i, days: 30 },
  { pattern: /\b(ek|one|1)\s*(athvadiyu|hafta|week)\b|એક\s*(અઠવાડિયું|અઠવાડિયા)/i, days: 7 },
];

const SINGLE_WORD_NUMBERS = {
  'એક': 1,
  'બે': 2,
  'ત્રણ': 3,
  'ચાર': 4,
  'પાંચ': 5,
  'છ': 6,
  'સાત': 7,
  'આઠ': 8,
  'નવ': 9,
  'દસ': 10,
  'પંદર': 15,
  'વીસ': 20,
  'પચ્ચીસ': 25,
  'ત્રીસ': 30,
  'ચાલીસ': 40,
  'પિસ્તાલીસ': 45,
  'પચાસ': 50,
  'સાઠ': 60,
  'નેવું': 90,
  'સો': 100,
  ek: 1,
  be: 2,
  tran: 3,
  char: 4,
  panch: 5,
  chha: 6,
  saat: 7,
  aath: 8,
  nav: 9,
  das: 10,
  pandar: 15,
  vis: 20,
  pachis: 25,
  tris: 30,
  chalis: 40,
  pistalis: 45,
  pachas: 50,
  sath: 60,
  nevu: 90,
  so: 100,
};

export function normalizeGujaratiDigits(text) {
  return String(text ?? '').replace(/[૦-૯]/g, (ch) => GUJARATI_DIGITS_MAP[ch] ?? ch);
}

/**
 * Parse spoken Gujarati/Hinglish/English phrase into prediction days [1..1095].
 * Examples: "45 divas", "45 દિવસ", "૪૫ દિવસ", "એક મહિનો" -> 30.
 * Returns null if no valid day count is detected.
 */
export function parseSpokenDays(rawText) {
  const normalized = normalizeGujaratiDigits(rawText).trim();
  if (!normalized) return null;

  // Handle explicit month/year phrases first (e.g., "1 mahino", "2 varsh")
  for (const entry of WORD_TO_DAYS) {
    if (entry.pattern.test(normalized)) {
      return clampCustomDays(entry.days);
    }
  }

  // Extract digits (e.g., "45 divas", "10 દિવસ", "365")
  const digitMatch = normalized.match(/(\d{1,4})/);
  if (digitMatch) {
    const parsed = Number.parseInt(digitMatch[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return clampCustomDays(parsed);
    }
  }

  // Fallback to Gujarati/Hinglish number words
  const tokens = normalized.toLowerCase().split(/[\s,।.!?]+/).filter(Boolean);
  for (const token of tokens) {
    if (Object.prototype.hasOwnProperty.call(SINGLE_WORD_NUMBERS, token)) {
      return clampCustomDays(SINGLE_WORD_NUMBERS[token]);
    }
  }

  return null;
}
