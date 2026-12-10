/**
 * Converts numerals written with digits ("21", "1,250", "3.5") into English words,
 * so the analyzer can look up the pronunciation of every word the number is read with.
 *
 * US and UK read numbers above 100 differently:
 *   121 → US "one hundred twenty-one", UK "one hundred and twenty-one"
 */

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen'
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];

// A numeral: thousands-grouped "1,250,000" or plain "1250", optional decimal part,
// optional ordinal suffix ("21st", "3rd") when no other letter follows it
export const NUMBER_PATTERN =
  '(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?:(?:st|nd|rd|th)(?![a-z]))?';
export const isNumeral = (token) => /^\d/.test(token);

// 0–99
const twoDigits = (n) => {
  if (n < 20) return ONES[n];
  const tens = TENS[Math.floor(n / 10)];
  return n % 10 ? `${tens}-${ONES[n % 10]}` : tens;
};

// 1–999
const threeDigits = (n, useAnd) => {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts = [];
  if (hundreds) parts.push(`${ONES[hundreds]} hundred`);
  if (rest) {
    if (hundreds && useAnd) parts.push('and');
    parts.push(twoDigits(rest));
  }
  return parts.join(' ');
};

const integerToWords = (digits, useAnd) => {
  const n = Number(digits);
  if (n === 0) return 'zero';

  const groups = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 1000)) groups.push(rest % 1000);

  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    // UK: "two thousand and five" — "and" before a final group below 100
    if (i === 0 && useAnd && groups.length > 1 && g < 100) parts.push('and');
    parts.push(threeDigits(g, useAnd) + (SCALES[i] ? ` ${SCALES[i]}` : ''));
  }
  return parts.join(' ');
};

/**
 * @param {string} numeral e.g. "21", "1,250", "3.14"
 * @param {'us'|'uk'} accent
 * @returns {string} the number in English words
 */
export const numberToWords = (numeral, accent = 'us') => {
  const ordinal = /(st|nd|rd|th)$/.test(numeral);
  const clean = numeral.replace(/,/g, '').replace(/(st|nd|rd|th)$/, '');
  const [intPart, decPart] = clean.split('.');
  const useAnd = accent === 'uk';

  // Above the trillions, or with leading zeros ("007"), English reads digit by digit
  const readDigitByDigit = intPart.length > 15 || (intPart.length > 1 && intPart.startsWith('0'));
  let words = readDigitByDigit
    ? intPart.split('').map(d => ONES[d]).join(' ')
    : integerToWords(intPart, useAnd);

  if (decPart) {
    words += ` point ${decPart.split('').map(d => ONES[d]).join(' ')}`;
  } else if (ordinal) {
    words = toOrdinalWords(words);
  }
  return words;
};

const ORDINAL_IRREGULAR = {
  one: 'first', two: 'second', three: 'third', five: 'fifth',
  eight: 'eighth', nine: 'ninth', twelve: 'twelfth'
};

/** "twenty-one" → "twenty-first", "forty" → "fortieth", "one hundred" → "one hundredth" */
export const toOrdinalWords = (spelled) => spelled.replace(/([a-z]+)$/, (last) => {
  if (ORDINAL_IRREGULAR[last]) return ORDINAL_IRREGULAR[last];
  if (last.endsWith('y')) return `${last.slice(0, -1)}ieth`;
  return `${last}th`;
});

/** Distinct words a spelled-out number is made of ("one hundred and twenty-one" → one, hundred, and, twenty) */
export const numberWordParts = (spelled) => spelled.split(/[\s-]+/).filter(Boolean);
