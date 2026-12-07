// src/helper/questionLanguage.js
//
// The language of a Helper question, by script (screener logs/agents/architect.md guide_translation
// T1, §3.3): a guide citation of an answer to a Russian question opens the guide page translated
// into Russian (`&lang=ru`). Deterministic, no model tag. Latin-script languages cannot be told
// apart by script; they are decided when such a language is added (owner decision 3). Pure module.

const CODE_RE = /`+[^`]*`+/g;
const BOLD_RE = /(\*\*|__)[\s\S]*?\1/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const LETTER_RE = /\p{L}/gu;
const CYRILLIC_RE = /\p{Script=Cyrillic}/u;
const UKRAINIAN_ONLY_RE = /[іїєґІЇЄҐ]/u;

/** Share of Cyrillic letters at and above which a question is Cyrillic. */
export const CYRILLIC_SHARE = 0.6;
/** Fewer letters than this: no language (too short to tell). */
export const MIN_LETTERS = 4;

/**
 * @param {string} text the user's question (not the answer: answers quote English UI labels)
 * @returns {'ru' | 'uk' | null} `uk` when a Ukrainian-only letter occurs; null for anything not
 *   mostly Cyrillic, or too short
 */
export const detectQuestionLanguage = (text) => {
  const s = String(text ?? '').replace(CODE_RE, ' ').replace(BOLD_RE, ' ').replace(URL_RE, ' ');
  const letters = s.match(LETTER_RE) || [];
  if (letters.length < MIN_LETTERS) return null;
  const cyr = letters.filter((c) => CYRILLIC_RE.test(c));
  if (cyr.length / letters.length < CYRILLIC_SHARE) return null;
  return cyr.some((c) => UKRAINIAN_ONLY_RE.test(c)) ? 'uk' : 'ru';
};

/** The language codes the server translates the guide into (`/status` → `translate.languages`). */
export const translateLanguages = (status) => {
  const list = status?.translate?.languages;
  return Array.isArray(list) ? list.filter((l) => l && typeof l.code === 'string') : [];
};

/**
 * Whether the guide page may offer / try a translation: the server lists languages and translation
 * is available, or unavailable only for want of an API key (cached sections are still served).
 */
export const translateOffered = (status) => {
  const t = status?.translate;
  if (!t || !translateLanguages(status).length) return false;
  return t.available === true || t.reason === 'NO_API_KEY';
};

/**
 * The `lang` a guide link carries for a question: its detected language when the server
 * translates into it, else null (English page).
 */
export const guideLangForQuestion = (question, status) => {
  if (!translateOffered(status)) return null;
  const lang = detectQuestionLanguage(question);
  return lang && translateLanguages(status).some((l) => l.code === lang) ? lang : null;
};

// The last question's language, for the guide page's "Translate to …" offer. localStorage, not
// sessionStorage: a citation opens the guide in a new tab with rel=noopener, which does not copy
// sessionStorage.
export const LAST_QUESTION_LANG_KEY = 'helper.lastQuestionLang';

const defaultStorage = () => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};

/** Remembers the script language of the last question (null clears it). */
export const rememberQuestionLanguage = (question, storage = defaultStorage()) => {
  const lang = detectQuestionLanguage(question);
  try {
    if (lang) storage?.setItem(LAST_QUESTION_LANG_KEY, lang);
    else storage?.removeItem?.(LAST_QUESTION_LANG_KEY);
  } catch { /* private mode: not remembered */ }
};

export const lastQuestionLanguage = (storage = defaultStorage()) => {
  try { return storage?.getItem(LAST_QUESTION_LANG_KEY) || null; } catch { return null; }
};
