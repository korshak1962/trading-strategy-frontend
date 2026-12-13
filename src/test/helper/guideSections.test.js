// guide_translation T4 / T5 / §5: translation units of a guide file, the same rule as the assistant
// repo's GuideSectionSplitter. Parity with the assistant is proven by the shared fixture
// (src/test/fixtures/guide_units/guide_units_fixture.json, a copy of the assistant repo's canonical
// src/test/resources/helper/guide_units_fixture.json, copied byte for byte: edit it in the assistant
// repo, copy it here, check with its scripts/check_fixture_parity.ps1). The parity test fails when
// the copy is missing.
import { readFileSync } from 'node:fs';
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

  it('anchor lines right above a unit heading open that unit; the source is normalised', () => {
    expect(units[2].anchors).toEqual([]);
    expect(units[3].anchors).toEqual(['templates']);
    expect(units[2].source).toBe('### 1.1 Fields\n\n#### Ticker\n\nText');
    expect(units[3].source).toBe('<a id="templates"></a>\n### 1.2 FAQ\n\nq');
    expect(units[0].source).toBe('# Strategy Backtester\n\nIntro of the file.');
  });

  it('occurrence counts all headings (levels 1-6) with the same slug', () => {
    const u = splitGuideUnits('# A\n\n#### FAQ\n\n## FAQ\n\nx\n\n## B\n\n### FAQ\n\ny\n\n#### FAQ\n\nz');
    expect(u.filter((x) => x.slug === 'faq').map((x) => [x.occurrence, x.level])).toEqual([[2, 2], [3, 3]]);
    expect(u.map((x) => x.key)).toEqual(['a~1', 'faq~2', 'b~1', 'faq~3']);
    expect(u[3].headings).toEqual([{ slug: 'faq', occurrence: 3 }, { slug: 'faq', occurrence: 4 }]);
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
    expect(unitForAnchor(units, 'templates').key).toBe('12-faq~1');
    const inside = splitGuideUnits(['# A', '', '<a id="in"></a>', '', 'text', '', '## B'].join('\n'));
    expect(inside[0].anchors).toEqual(['in']);
    expect(unitForAnchor(inside, 'in').key).toBe('a~1');
    // a heading id wins over an explicit anchor; occurrence > 1 never matches an anchor
    const both = splitGuideUnits(['# A', '<a id="b"></a>', 'x', '', '## B'].join('\n'));
    expect(unitForAnchor(both, 'b').key).toBe('b~1');
    expect(unitForAnchor(both, 'b', 2)).toBeNull();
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
    expect(splitHeadingLine('\n## 3. Режим\n\nТекст')).toEqual({ pre: '', head: '## 3. Режим', body: '\nТекст' });
    expect(splitHeadingLine('<a id="x"></a>\n\n## 3. Режим\nТекст'))
      .toEqual({ pre: '<a id="x"></a>\n', head: '## 3. Режим', body: 'Текст' });
    expect(splitHeadingLine('Just text')).toEqual({ pre: '', head: null, body: 'Just text' });
  });
});

// --- shared fixture parity -------------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, '../fixtures/guide_units/guide_units_fixture.json');
const { cases } = JSON.parse(readFileSync(FIXTURE, 'utf8'));

describe('shared fixture parity with the assistant GuideSectionSplitter', () => {
  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases.map((c) => [c.name, c]))('%s: units', async (name, c) => {
    const got = splitGuideUnits(c.markdown).filter((u) => u.key);
    const shaped = await Promise.all(got.map(async (u) => ({
      slug: u.slug,
      occurrence: u.occurrence,
      level: u.level,
      headingIds: u.headingIds,
      anchors: u.anchors,
      sourceHash: await unitSourceHash(u.source),
      source: u.source,
    })));
    expect(shaped).toEqual(c.units);
  });

  it.each(cases.map((c) => [c.name, c]))('%s: resolve', (name, c) => {
    const units = splitGuideUnits(c.markdown);
    for (const r of c.resolve || []) {
      const u = unitForAnchor(units, r.anchor, r.occurrence);
      const got = u ? { slug: u.slug, occurrence: u.occurrence } : null;
      expect(got, `${r.anchor}~${r.occurrence}`).toEqual(r.expect);
    }
  });
});
