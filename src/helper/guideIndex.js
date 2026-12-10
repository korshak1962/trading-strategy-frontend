// src/helper/guideIndex.js
//
// The user guide's sections, and the guide sections an answer cites (screener logs/agents/
// designer.md §4 "Guide citation"). The backend tells the model to name the section it used by its
// heading, in italics or quotes ("see *Optimize mode* in the Backtester section") and never to
// output links (architect.md §4 item 2), so the citation is found here: an emphasised / quoted span
// of the answer that equals a guide heading (its numbering ignored). Pure module; the guide texts
// come from helper/guideFiles.js (bundled at build time).

import { parseBlocks, inlinePlainText, slugify } from './markdown';

/** Short names of the guide files, as the citation line shows them. */
export const GUIDE_FILE_TITLES = Object.freeze({
  README: 'User guide',
  backtest: 'Strategy Backtester',
  constructor: 'Strategy Constructor',
  screener: 'Screener',
  'indicators-chart': 'Indicators Chart',
  'watchlist-and-data': 'Watchlist & data',
  glossary: 'Glossary',
});

/** Display order of the guide files (the guide page's navigation). */
export const GUIDE_FILE_ORDER = ['README', 'backtest', 'constructor', 'screener', 'indicators-chart', 'watchlist-and-data', 'glossary'];

// Headings too generic to be a citation on their own.
const GENERIC = new Set(['faq', 'how to', 'fields', 'behavior', 'behaviour', 'purpose', 'examples', 'example', 'errors']);

/** A heading without its numbering (`3.2 Download prices` → `Download prices`), lower case, single spaces. */
export const normalizeHeading = (text) => inlinePlainText(text)
  .replace(/^\s*(\d+(\.\d+)*\.?|[A-Z]\.)\s+/, '')
  .replace(/[“”"«»'’]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

/**
 * @param {Object<string, string>} files {name (file name without .md): markdown}
 * @returns {Array<{file, fileTitle, heading, key, anchor, level}>} every heading of level 2-4
 */
export const buildGuideIndex = (files) => {
  const out = [];
  Object.entries(files || {}).forEach(([file, md]) => {
    parseBlocks(md).forEach((b) => {
      if (b.type !== 'heading' || b.level < 2 || b.level > 4) return;
      const key = normalizeHeading(b.text);
      if (!key || key.length < 3 || GENERIC.has(key)) return;
      out.push({
        file,
        fileTitle: GUIDE_FILE_TITLES[file] || file,
        heading: inlinePlainText(b.text).replace(/^\s*(\d+(\.\d+)*\.?)\s+/, ''),
        key,
        anchor: slugify(b.text),
        level: b.level,
      });
    });
  });
  return out;
};

// Spans the model uses to name a section: *italic*, _italic_, "quotes", “curly”, «guillemets».
const SPAN_RES = [
  /(?<![*\w])\*([^*\n]{3,90})\*(?![*\w])/g,
  /(?<![_\w])_([^_\n]{3,90})_(?![_\w])/g,
  /"([^"\n]{3,90})"/g,
  /“([^”\n]{3,90})”/g,
  /«([^»\n]{3,90})»/g,
];

/**
 * The guide sections an answer names, in order of appearance, max `max` (designer: 3). A heading
 * that exists in several files is resolved by the file named in the answer, else the first file
 * in GUIDE_FILE_ORDER; the glossary only when nothing else matches.
 * @returns {Array<{file, fileTitle, heading, anchor}>}
 */
export const findCitations = (answer, index, max = 3) => {
  const text = String(answer ?? '');
  if (!text || !index?.length) return [];
  const byKey = new Map();
  index.forEach((s) => {
    const list = byKey.get(s.key) || [];
    list.push(s);
    byKey.set(s.key, list);
  });
  const spans = [];
  SPAN_RES.forEach((re) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) spans.push({ at: m.index, key: normalizeHeading(m[1]) });
  });
  spans.sort((a, b) => a.at - b.at);
  const lower = text.toLowerCase();
  const order = (f) => {
    const i = GUIDE_FILE_ORDER.indexOf(f);
    return f === 'glossary' ? 1000 : (i < 0 ? 999 : i);
  };
  const out = [];
  const seen = new Set();
  for (const { key } of spans) {
    const hits = byKey.get(key);
    if (!hits) continue;
    const named = hits.filter((h) => lower.includes(h.fileTitle.toLowerCase().replace(' & data', '')));
    const pick = (named.length ? named : hits).slice().sort((a, b) => order(a.file) - order(b.file))[0];
    const id = `${pick.file}#${pick.anchor}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ file: pick.file, fileTitle: pick.fileTitle, heading: pick.heading, anchor: pick.anchor });
    if (out.length >= max) break;
  }
  return out;
};

/** The `lang` query parameter of a guide URL (null when absent). */
export const guideLangOf = (search = (typeof window !== 'undefined' ? window.location.search : '')) => {
  const v = new URLSearchParams(search || '').get('lang');
  return v && /^[a-z]{2,3}$/i.test(v) ? v.toLowerCase() : null;
};

/**
 * The URL of a guide section, opened in a new browser tab (main.jsx renders the guide page for
 * `?guide=`). `lang` (guide_translation T2): the page shows the section translated by AI;
 * always after `guide`, so in-page links of a translated page keep the same query (no reload).
 */
export const guideUrl = (file, anchor = null, lang = null) => {
  const base = typeof window !== 'undefined' ? window.location.pathname : '/';
  return `${base}?guide=${encodeURIComponent(file)}${lang ? `&lang=${encodeURIComponent(lang)}` : ''}${anchor ? `#${anchor}` : ''}`;
};

/**
 * A link target inside the guide (`backtest.md#3-optimize-mode`, `#faq`, `glossary.md`) as a guide
 * page URL, keeping the page's `lang`; external http(s) links unchanged; anything else null
 * (rendered as text).
 */
export const guideHref = (href, currentFile = null, lang = null) => {
  const h = String(href || '').trim();
  if (/^https?:\/\//i.test(h)) return h;
  if (h.startsWith('#')) return currentFile ? guideUrl(currentFile, h.slice(1), lang) : null;
  const m = /^(?:\.\/)?([\w-]+)\.md(?:#(.*))?$/.exec(h);
  if (m) return guideUrl(m[1], m[2] || null, lang);
  return null;
};

/**
 * The target of a link in a Helper answer: guide-internal links only (`backtest.md#…`,
 * `glossary.md`); external URLs and anything else null, so they are shown as plain text.
 */
export const answerHref = (href) => {
  const h = String(href || '').trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith('//')) return null;
  return guideHref(h);
};
