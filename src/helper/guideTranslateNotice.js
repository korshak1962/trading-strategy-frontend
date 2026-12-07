// src/helper/guideTranslateNotice.js
//
// The guide page is in English only (owner 2026-12-07: no stored translations, rely on the browser's
// built-in page translation). When the browser language is not English, the guide page shows a
// small dismissible notice pointing at the browser's Translate. Pure logic, unit-tested.

export const GUIDE_TRANSLATE_NOTICE_KEY = 'guide.translateNotice.dismissed';

const HINTS = {
  ru: 'Чтобы читать на русском: правый клик → «Перевести на русский» (Chrome / Edge).',
};

const GENERIC_HINT = "Use your browser's Translate (right-click → Translate).";

/** The first preferred browser language, lower-case ('' when unknown). */
export const browserLanguage = (nav) => {
  const n = nav || (typeof navigator !== 'undefined' ? navigator : null);
  if (!n) return '';
  const first = (Array.isArray(n.languages) && n.languages[0]) || n.language || '';
  return String(first).toLowerCase();
};

/**
 * The notice for a browser language, or null for English / unknown.
 * @param {string} lang e.g. 'ru-RU'
 * @returns {{lang: string, hint: string, hintLang: string} | null}
 */
export const guideTranslateNotice = (lang) => {
  const base = String(lang || '').toLowerCase().split(/[-_]/)[0];
  if (!base || base === 'en') return null;
  if (HINTS[base]) return { lang: base, hint: HINTS[base], hintLang: base };
  return { lang: base, hint: GENERIC_HINT, hintLang: 'en' };
};

const defaultStorage = () => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};

export const isGuideTranslateNoticeDismissed = (storage = defaultStorage()) => {
  try { return storage?.getItem(GUIDE_TRANSLATE_NOTICE_KEY) === '1'; } catch { return false; }
};

export const dismissGuideTranslateNotice = (storage = defaultStorage()) => {
  try { storage?.setItem(GUIDE_TRANSLATE_NOTICE_KEY, '1'); } catch { /* private mode: not remembered */ }
};
