import axios from 'axios';
import { NUMBER_PATTERN, isNumeral, numberToWords, numberWordParts } from './numberWords';

const API_BASE_URL = '/api/dictionary';
export const CACHE_KEY = 'ev-trainer-cache-v7'; // v7: refetch so -s/-ing/-ed forms get pronunciations from their base word

// Simple in-memory cache for the current session
const memoryCache = {};

/**
 * Fetches word details from the local Cambridge scraping proxy.
 * Implements LocalStorage and Memory caching.
 */
export const fetchWordDetails = async (word) => {
  const normalizedWord = word.toLowerCase().trim();

  // 1. Check Memory Cache
  if (memoryCache[normalizedWord]) {
    return memoryCache[normalizedWord];
  }

  // 2. Check LocalStorage Cache
  const localCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  if (localCache[normalizedWord]) {
    memoryCache[normalizedWord] = localCache[normalizedWord];
    return localCache[normalizedWord];
  }

  try {
    // Calling our local Vite proxy / Vercel Serverless Function
    // Use query parameter for better compatibility with Vercel routing
    const response = await axios.get(`${API_BASE_URL}?word=${normalizedWord}`);
    const result = response.data;

    // Meanings missing only because translation sources were unavailable: don't cache,
    // so the next analysis tries again instead of keeping the word without meanings forever
    if (result.found && !(result.vnEntries?.length > 0)) {
      return result;
    }

    // Save to Cache
    memoryCache[normalizedWord] = result;
    localCache[normalizedWord] = result;
    localStorage.setItem(CACHE_KEY, JSON.stringify(localCache));

    return result;
  } catch (error) {
    const errorResult = {
      word: normalizedWord,
      found: false,
      error: error.response?.status === 404 ? 'Not found in Cambridge' : 'Proxy Error'
    };
    
    // Cache the "not found" to avoid repeated failed calls
    memoryCache[normalizedWord] = errorResult;
    return errorResult;
  }
};

const stripSlashes = (ipa = '') => ipa.replace(/\//g, '').trim();

/**
 * Builds a result card for a numeral ("21", "1,250", "3.5", "21st"):
 * spells it out in US and UK English, looks up every word it is read with,
 * and joins their IPA into the pronunciation of the whole number.
 */
export const fetchNumberDetails = async (numeral) => {
  const spelled = { us: numberToWords(numeral, 'us'), uk: numberToWords(numeral, 'uk') };
  const partWords = [...new Set([...numberWordParts(spelled.us), ...numberWordParts(spelled.uk)])];

  const lookups = {};
  for (const w of partWords) {
    lookups[w] = await fetchWordDetails(w);
  }
  const ipaOf = (w, acc) => stripSlashes(lookups[w]?.phonetics?.[acc]?.text || lookups[w]?.phonetics?.[acc === 'uk' ? 'us' : 'uk']?.text);

  const joinIpa = (acc) => {
    const parts = numberWordParts(spelled[acc]).map(w => ipaOf(w, acc));
    return parts.every(Boolean) ? `/${parts.join(' ')}/` : '';
  };
  const uk = { text: joinIpa('uk'), audio: '' };
  const us = { text: joinIpa('us'), audio: '' };

  return {
    word: numeral,
    found: Boolean(uk.text || us.text),
    isNumber: true,
    spelled,
    // What the audio player should say instead of the digits
    speakText: spelled,
    phonetics: { uk, us },
    pronunciations: [{ pos: [], uk: [uk], us: [us] }],
    numberParts: partWords.map(w => ({
      word: w,
      uk: ipaOf(w, 'uk') ? `/${ipaOf(w, 'uk')}/` : '',
      us: ipaOf(w, 'us') ? `/${ipaOf(w, 'us')}/` : ''
    })),
    entries: [],
    vnEntries: [],
    examples: [],
    collocations: []
  };
};

/** Looks up a token from parseTextToWords: a numeral or a word */
export const fetchTokenDetails = (token) =>
  isNumeral(token) ? fetchNumberDetails(token) : fetchWordDetails(token);

/**
 * Parses text into unique tokens: words, and numerals ("21", "1,000", "3.5", "21st")
 * whose pronunciation is looked up through their spelled-out English words.
 */
export const parseTextToWords = (text) => {
  if (!text) return [];

  const tokens = text.toLowerCase().match(new RegExp(`${NUMBER_PATTERN}|[a-z']+`, 'g')) || [];

  // Return unique tokens
  return [...new Set(tokens)];
};
