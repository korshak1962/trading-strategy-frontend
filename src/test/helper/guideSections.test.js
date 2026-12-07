// guide_translation T4 / T5 / §5: translation units of a guide file, the same rule as the backend's
// GuideSectionSplitter. Parity with the backend is proven by the shared fixture
// (src/test/fixtures/guide_units/guide_units_fixture.json, a copy of the backend's
// src/test/resources/helper/guide_units_fixture.json); the parity test is skipped until it is copied in.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  normalizeUnitSource, splitGuideUnits, splitHeadingLine, unitForAnchor, unitSourceHash, unitsToOpen,
} from '../../helper/guideSections';

const MD = [
  '# Strategy Backtester',
  '',
  'Intro of the file.',
  '',
  '## 1. Backtest mode',
  '',
  'Run **Run Backtest**.',
  '',
  '```',
  '# not a heading',
  '## nor this',
  '```',
  '',
  '### 1.1 Fields',
  '',
  '#### Ticker',
  '',
  'Text   ',
  '',
  '<a id="templates"></a>',
  '### 1.2 FAQ',
  '',
  'q',
  '',
  '## 2. Optimize mode',
  '',
  'No children.',
  '',
  '## FAQ',
  '',
  'Second FAQ (h2).',
  '',
  '### Привет, мир `x`',
  'y',
].join('\r\n');

describe('splitGuideUnits', () => {
  const units = splitGuideUnits(MD);

  it('one unit per heading of level 1-3 outside fences; h4 stays inside', () => {
    expect(units.map((u) => [u.slug, u.occurrence, u.level])).toEqual([
      ['strategy-backtester', 1, 1],
      ['1-backtest-mode', 1, 2],
      ['11-fields', 1, 3],
      ['12-faq', 1, 3],
      ['2-optimize-mode', 1, 2],
      ['faq', 1, 2],
      ['привет-мир-x', 1, 3],
    ]);
    expect(units[1].source).toContain('# not a heading');
    expect(units[2].headingIds).toEqual(['11-fields', 'ticker']);
  });

  it('an explicit anchor belongs to the unit it stands in; the source is normalised', () => {
    expect(units[2].anchors).toEqual(['templates']);
    expect(units[3].leadAnchors).toEqual(['templates']);
    expect(units[2].source).toBe('### 1.1 Fields\n\n#### Ticker\n\nText\n\n<a id="templates"></a>');
    expect(units[0].source).toBe('# Strategy Backtester\n\nIntro of the file.');
  });

  it('occurrence counts unit headings with the same slug', () => {
    const u = splitGuideUnits('# A\n\n## FAQ\n\nx\n\n## B\n\n### FAQ\n\ny\n\n#### FAQ\n\nz');
    expect(u.filter((x) => x.slug === 'faq').map((x) => [x.occurrence, x.level])).toEqual([[1, 2], [2, 3]]);
    expect(u.map((x) => x.key)).toEqual(['a~1', 'faq~1', 'b~1', 'faq~2']);
  });

  it('text before the first heading is a preamble without an id', () => {
    const u = splitGuideUnits('Preface\n\n# Title\n\nBody');
    expect(u[0]).toMatchObject({ key: null, level: 0, source: 'Preface' });
    expect(u[1]).toMatchObject({ key: 'title~1', level: 1 });
    expect(splitGuideUnits('')).toEqual([]);
  });

  it('normalizeUnitSource trims line ends and outer blank lines', () => {
    expect(normalizeUnitSource(['', 'a  ', 'b\t', '', ''])).toBe('a\nb');
  });
});

describe('unitForAnchor / unitsToOpen', () => {
  const units = splitGuideUnits(MD);
  const byKey = (k) => units.find((u) => u.key === k);

  it('resolves unit ids, h4 ids and explicit anchors; empty → the h1 intro; unknown → null', () => {
    expect(unitForAnchor(units, '12-faq').key).toBe('12-faq~1');
    expect(unitForAnchor(units, 'ticker').key).toBe('11-fields~1');
    // the anchor stands right before `### 1.2 FAQ`: it names that unit (its line is in 1.1's source)
    expect(unitForAnchor(units, 'templates').key).toBe('12-faq~1');
    const inside = splitGuideUnits(['# A', '', '<a id="in"></a>', '', 'text', '', '## B'].join('\n'));
    expect(inside[1].leadAnchors).toEqual([]);
    expect(unitForAnchor(inside, 'in').key).toBe('a~1');
    expect(unitForAnchor(units, '').key).toBe('strategy-backtester~1');
    expect(unitForAnchor(units, 'nope')).toBeNull();
  });

  it('an h2 opens with its h3 sub-sections; h1 and h3 alone', () => {
    expect(unitsToOpen(units, byKey('1-backtest-mode~1')).map((u) => u.key)).toEqual(['1-backtest-mode~1', '11-fields~1', '12-faq~1']);
    expect(unitsToOpen(units, byKey('2-optimize-mode~1')).map((u) => u.key)).toEqual(['2-optimize-mode~1']);
    expect(unitsToOpen(units, byKey('faq~1')).map((u) => u.key)).toEqual(['faq~1', 'привет-мир-x~1']);
    expect(unitsToOpen(units, byKey('strategy-backtester~1')).map((u) => u.key)).toEqual(['strategy-backtester~1']);
    expect(unitsToOpen(units, byKey('12-faq~1')).map((u) => u.key)).toEqual(['12-faq~1']);
    expect(unitsToOpen(units, null)).toEqual([]);
  });
});

describe('unitSourceHash / splitHeadingLine', () => {
  it('sha256, first 12 hex', async () => {
    // sha256("abc") = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
    expect(await unitSourceHash('abc')).toBe('ba7816bf8f01');
  });

  it('splits off the heading line', () => {
    expect(splitHeadingLine('\n## 3. Режим\n\nТекст')).toEqual({ head: '## 3. Режим', body: '\nТекст' });
    expect(splitHeadingLine('Just text')).toEqual({ head: null, body: 'Just text' });
  });
});

// --- shared fixture parity -------------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, '../fixtures/guide_units/guide_units_fixture.json');
const hasFixture = existsSync(FIXTURE);

/** The fixture's cases: `{markdown, units}` or `{cases: [{markdown, units}]}` or an array of cases. */
const fixtureCases = () => {
  const json = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const list = Array.isArray(json) ? json : (Array.isArray(json.cases) ? json.cases : [json]);
  return list.map((c, i) => ({
    name: c.name || `case ${i + 1}`,
    markdown: c.markdown ?? c.source ?? c.md,
    units: c.units ?? c.expected,
  }));
};

describe.skipIf(!hasFixture)('shared fixture parity with the backend GuideSectionSplitter', () => {
  it('every case: slug, occurrence, level, headingIds, sourceHash', async () => {
    for (const c of fixtureCases()) {
      const got = splitGuideUnits(c.markdown).filter((u) => u.key);
      const want = c.units.filter((u) => u.slug != null);
      expect(got.map((u) => u.slug), c.name).toEqual(want.map((u) => u.slug));
      for (let i = 0; i < want.length; i++) {
        const w = want[i];
        const g = got[i];
        if (w.occurrence != null) expect(g.occurrence, `${c.name} ${w.slug}`).toBe(w.occurrence);
        if (w.level != null) expect(g.level, `${c.name} ${w.slug}`).toBe(w.level);
        if (w.headingIds) expect(g.headingIds, `${c.name} ${w.slug}`).toEqual(w.headingIds);
        if (w.sourceHash) expect(await unitSourceHash(g.source), `${c.name} ${w.slug}`).toBe(w.sourceHash);
      }
    }
  });
});
