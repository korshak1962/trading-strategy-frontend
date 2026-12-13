// src/helper/guideSections.js
//
// Translation units of a user-guide file (screener logs/agents/architect.md guide_translation T4,
// T5): the same rule as the assistant repo's GuideSectionSplitter, proven equal by the shared fixture
// (src/test/fixtures/guide_units/guide_units_fixture.json).
//
//  - A unit starts at a heading of level 1-3 outside code fences and runs up to the next unit. Level
//    4-6 headings stay inside their unit. So a level-2 heading with level-3 children is a unit of
//    the heading and its intro only.
//  - `<a id="x"></a>` lines right above a unit heading (blank lines allowed between) belong to that
//    unit: it starts at the first of them. Any other `<a id>` belongs to the unit it stands in.
//  - Text before the first unit is a preamble (no id, never translated).
//  - Unit id = (slug, occurrence): slug = slugify(heading) (the DOM id the page uses), occurrence =
//    1-based index among ALL headings (levels 1-6) of the file with the same slug (`FAQ`).
//  - sourceHash = sha256 (first 12 hex) of the unit's raw markdown: CRLF / CR -> LF, trailing spaces /
//    tabs of every line removed, leading / trailing empty lines dropped.
// Pure module.

import { slugify } from './markdown';

const FENCE_RE = /^\s{0,3}(```|~~~)/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const ANCHOR_RE = /^\s*<a\s+id="([\w-]+)"\s*>\s*<\/a>\s*$/;

/** The normalised source of a unit (the input of sourceHash). */
export const normalizeUnitSource = (lines) => {
  const out = lines.map((l) => l.replace(/[ \t]+$/, ''));
  while (out.length && !out[0]) out.shift();
  while (out.length && !out[out.length - 1]) out.pop();
  return out.join('\n');
};

/** Heading / anchor marks per line, fences skipped; `occurrence` counts all headings (1-6) by id. */
const scanLines = (lines) => {
  const marks = new Array(lines.length).fill(null);
  const seen = new Map();
  let fence = null;
  lines.forEach((line, i) => {
    if (fence) {
      if (line.trim().startsWith(fence)) fence = null;
      return;
    }
    const f = FENCE_RE.exec(line);
    if (f) { fence = f[1]; return; }
    const a = ANCHOR_RE.exec(line);
    if (a) { marks[i] = { anchor: a[1] }; return; }
    const h = HEADING_RE.exec(line);
    if (h) {
      const slug = slugify(h[2]);
      const occurrence = (seen.get(slug) || 0) + 1;
      seen.set(slug, occurrence);
      marks[i] = { level: h[1].length, text: h[2], slug, occurrence };
    }
  });
  return marks;
};

/**
 * @param {string} md a guide file
 * @returns {Array<{key: string|null, slug: string|null, occurrence: number, level: number,
 *   heading: string|null, source: string, headingIds: string[], headings: Array<{slug, occurrence}>,
 *   anchors: string[]}>} in file order; the preamble (if any) has key / slug null and level 0
 */
export const splitGuideUnits = (md) => {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const marks = scanLines(lines);
  const bounds = [];
  marks.forEach((m, i) => {
    if (!m?.level || m.level > 3) return;
    let from = i;
    for (let k = i - 1; k >= 0; k--) {
      if (marks[k]?.anchor) from = k;
      else if (lines[k].trim()) break;
    }
    if (bounds.length && from <= bounds[bounds.length - 1].from) from = i;
    bounds.push({ from, head: i });
  });
  if (!bounds.length || bounds[0].from > 0) bounds.unshift({ from: 0, head: null });
  const units = [];
  bounds.forEach((b, n) => {
    const to = n + 1 < bounds.length ? bounds[n + 1].from : lines.length;
    const source = normalizeUnitSource(lines.slice(b.from, to));
    const inside = marks.slice(b.from, to).filter(Boolean);
    const heads = inside.filter((m) => m.level);
    const headingIds = heads.map((m) => m.slug);
    const headings = heads.map((m) => ({ slug: m.slug, occurrence: m.occurrence }));
    const anchors = inside.filter((m) => m.anchor).map((m) => m.anchor);
    if (b.head == null) {
      if (source) units.push({ key: null, slug: null, occurrence: 0, level: 0, heading: null, source, headingIds, headings, anchors });
      return;
    }
    const h = marks[b.head];
    units.push({
      key: `${h.slug}~${h.occurrence}`, slug: h.slug, occurrence: h.occurrence, level: h.level, heading: h.text,
      source, headingIds, headings, anchors,
    });
  });
  return units;
};

/**
 * The unit that shows `anchor` on the page (backend GuideSectionSplitter.resolve): the unit holding
 * the `occurrence`-th heading (any level) with that id, else (occurrence 1) the unit holding an
 * explicit `<a id>` with that id. A URL hash is occurrence 1 (the browser's getElementById).
 * An empty anchor → the file's first unit (the h1 intro). Null when nothing matches.
 */
export const unitForAnchor = (units, anchor, occurrence = 1) => {
  const list = (units || []).filter((u) => u.key);
  const a = String(anchor ?? '').trim();
  if (!a) return list[0] || null;
  return list.find((u) => u.headings.some((h) => h.slug === a && h.occurrence === occurrence))
    || (occurrence === 1 ? list.find((u) => u.anchors.includes(a)) : null)
    || null;
};

/**
 * The units translated when a unit is opened (owner decision 2): a level-2 unit → itself and its
 * level-3 sub-sections; level 1 (intro only) and level 3 → itself.
 */
export const unitsToOpen = (units, unit) => {
  if (!unit?.key) return [];
  if (unit.level !== 2) return [unit];
  const list = units || [];
  const i = list.indexOf(unit);
  if (i < 0) return [unit];
  const out = [unit];
  for (let j = i + 1; j < list.length && list[j].level > 2; j++) out.push(list[j]);
  return out;
};

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/** sha256 of a unit source, first 12 hex characters (null where Web Crypto is missing). */
export const unitSourceHash = async (source) => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  return hex(await subtle.digest('SHA-256', new TextEncoder().encode(String(source ?? '')))).slice(0, 12);
};

/**
 * Splits a unit's markdown into the `<a id>` / blank lines before its heading, the heading line and
 * the rest (rendered apart, so the state line sits under the heading). No heading → all in `body`.
 */
export const splitHeadingLine = (md) => {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && (!lines[i].trim() || ANCHOR_RE.test(lines[i]))) i++;
  if (i < lines.length && HEADING_RE.test(lines[i])) {
    return { pre: lines.slice(0, i).join('\n'), head: lines[i], body: lines.slice(i + 1).join('\n') };
  }
  return { pre: '', head: null, body: lines.join('\n') };
};
