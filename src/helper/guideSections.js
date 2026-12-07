// src/helper/guideSections.js
//
// Translation units of a user-guide file (screener logs/agents/architect.md guide_translation T4,
// T5): the same rule as the backend's GuideSectionSplitter, proven equal by the shared fixture
// (src/test/fixtures/guide_units/guide_units_fixture.json).
//
//  - A unit starts at a heading of level 1-3 outside code fences and runs up to the next heading of
//    level <= 3. Level 4-6 headings stay inside their unit. So a level-2 heading with level-3
//    children is a unit of the heading and its intro only.
//  - Text before the first unit heading is a preamble (no id, never translated).
//  - Unit id = (slug, occurrence): slug = slugify(heading) (the DOM id the page uses), occurrence =
//    1-based index among the unit headings (level 1-3) of the file with the same slug (`FAQ`).
//  - An explicit `<a id="x"></a>` belongs to the unit it stands in (its source), but one that
//    stands right before a unit heading (only blank lines / anchors between) names that next unit
//    (`leadAnchors`): `<a id="templates"></a>` above `## Create from a template` opens that section.
//  - sourceHash = sha256 (first 12 hex) of the unit's raw markdown: CRLF -> LF, trailing spaces of
//    every line trimmed, leading / trailing blank lines dropped.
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

/** Heading lines and explicit anchors of markdown lines, fences skipped. */
const scanLines = (lines) => {
  const out = [];
  let fence = null;
  lines.forEach((line, i) => {
    if (fence) {
      if (line.trim().startsWith(fence)) fence = null;
      return;
    }
    const f = FENCE_RE.exec(line);
    if (f) { fence = f[1]; return; }
    const a = ANCHOR_RE.exec(line);
    if (a) { out.push({ i, anchor: a[1] }); return; }
    const h = HEADING_RE.exec(line);
    if (h) out.push({ i, level: h[1].length, text: h[2] });
  });
  return out;
};

/**
 * @param {string} md a guide file
 * @returns {Array<{key: string|null, slug: string|null, occurrence: number, level: number,
 *   heading: string|null, source: string, headingIds: string[], anchors: string[], leadAnchors: string[]}>}
 *   in file order; the preamble (if any) has key / slug null and level 0
 */
export const splitGuideUnits = (md) => {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const marks = scanLines(lines);
  const starts = marks.filter((m) => m.level && m.level <= 3);
  const units = [];
  const seen = new Map();
  const bounds = [];
  if (!starts.length || starts[0].i > 0) bounds.push({ from: 0, head: null });
  starts.forEach((m) => bounds.push({ from: m.i, head: m }));
  let lead = [];
  bounds.forEach((b, n) => {
    const to = n + 1 < bounds.length ? bounds[n + 1].from : lines.length;
    const leadAnchors = lead;
    lead = [];
    for (let j = to - 1; j >= b.from && n + 1 < bounds.length; j--) {
      const a = ANCHOR_RE.exec(lines[j]);
      if (a) lead.unshift(a[1]);
      else if (lines[j].trim()) break;
    }
    const source = normalizeUnitSource(lines.slice(b.from, to));
    const inside = marks.filter((m) => m.i >= b.from && m.i < to);
    const headingIds = inside.filter((m) => m.level).map((m) => slugify(m.text));
    const anchors = inside.filter((m) => m.anchor).map((m) => m.anchor);
    if (!b.head) {
      if (source) units.push({ key: null, slug: null, occurrence: 0, level: 0, heading: null, source, headingIds, anchors, leadAnchors });
      return;
    }
    const slug = slugify(b.head.text);
    const occurrence = (seen.get(slug) || 0) + 1;
    seen.set(slug, occurrence);
    units.push({
      key: `${slug}~${occurrence}`, slug, occurrence, level: b.head.level, heading: b.head.text, source, headingIds, anchors, leadAnchors,
    });
  });
  return units;
};

/**
 * The unit an anchor of the URL points at: a unit heading's id (its first occurrence, as the
 * browser's getElementById does), else an explicit `<a id>` right before a unit heading (that
 * unit), else a level-4+ heading id or an explicit `<a id>` inside a unit.
 * An empty anchor → the file's first unit (the h1 intro). Null when nothing matches.
 */
export const unitForAnchor = (units, anchor) => {
  const list = (units || []).filter((u) => u.key);
  const a = String(anchor ?? '').trim();
  if (!a) return list[0] || null;
  return list.find((u) => u.slug === a)
    || list.find((u) => u.leadAnchors.includes(a))
    || list.find((u) => u.headingIds.includes(a) || u.anchors.includes(a))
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

/** Splits a unit's markdown into its heading line and the rest (rendered apart, so the state line sits under the heading). */
export const splitHeadingLine = (md) => {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (i < lines.length && HEADING_RE.test(lines[i])) {
    return { head: lines[i], body: lines.slice(i + 1).join('\n') };
  }
  return { head: null, body: lines.join('\n') };
};
