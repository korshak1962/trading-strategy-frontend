// Channel line and Channel width in a screener filter (screener architect_channel_line_margin_v1.md §9, §10).
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { CHANNEL_DEFAULTS, fromConstructedDTO, normalizeFilterConditions, toConstructedRequest } from '../../api/constructedApi';
import { FILTER_CHANNEL_TEXTS, setEditorHelp } from '../../api/editorTexts';
import { getIndicatorCatalog, setIndicatorCatalog } from '../../api/indicatorCatalog';
import { fromFilterDTO, toFilterRequest } from '../../api/screenerApi';
import { snapshotDiff, applyFilterImport } from '../../components/strategyConstructor/filterLinkFormat';
import { sourceGroups, transition } from '../../components/strategyConstructor/operandSource';
import { CompareConditionRow } from '../../components/universeScreener/ConditionRows';
import FilterEditor from '../../components/universeScreener/FilterEditor';
import RunResults from '../../components/universeScreener/RunResults';
import { conditionShort, evalTfOf, newCompareCondition, validateCondition } from '../../components/universeScreener/conditionFormat';
import { screenerConditionText } from '../../utils/displayLabels';
import { isMultiple, marginKinds, MULTIPLE_SOURCE, newMargin, withRight } from '../../utils/margin';
import { blockErrorOf, filterProblemRest } from '../../utils/problemPath';

const meta = (name) => JSON.parse(readFileSync(new URL(`../fixtures/meta/${name}_meta_master.json`, import.meta.url), 'utf8'));
const CONSTRUCTED = meta('constructed');
const SCREENER = meta('screener');
const TFS = { timeframes: ['RUN', 'DAY', 'WEEK'], runTimeframes: ['DAY', 'WEEK'], params: [], readsChannel: true };
const LINE = {
  ...TFS, name: 'CH_LINE', displayName: 'Channel line', unit: 'PRICE',
  numberParams: [{ name: 'position', label: 'Position', min: -10, max: 10, step: 0.1, defaultValue: 1 }],
};
const WIDTH = {
  ...TFS, name: 'CH_WIDTH', displayName: 'Channel width', unit: 'PRICE_RANGE',
  choiceParams: [{ name: 'mode', label: 'In', defaultValue: 'PRICE', defaultOmitted: true,
    choices: [{ value: 'PRICE', label: 'Price', unit: 'PRICE_RANGE' }, { value: 'PCT', label: '% of price', unit: 'PERCENT' }] }],
};
const plainOf = (m) => m.indicators.filter((d) => !d.readsChannel);
const KINDS = SCREENER.operandKinds.filter((k) => !['CH_LINE', 'CH_WIDTH'].includes(k));
const constructor = () => setIndicatorCatalog({ indicators: [...plainOf(CONSTRUCTED), LINE, WIDTH] });
const newScreener = () => setIndicatorCatalog({ indicators: [...plainOf(SCREENER), LINE, WIDTH], operandKinds: [...KINDS, 'CH_LINE', 'CH_WIDTH'] });
const oldScreener = () => setIndicatorCatalog({ indicators: plainOf(SCREENER), operandKinds: KINDS });

const SPEC = { coveragePct: 0.9, minBars: 8, minWidthPct: 0.04, minAgeBars: 3 };
const CLOSE = { kind: 'CLOSE', tf: 'DAY', offset: 0 };
const ATR = { kind: 'ATR', n: 14, tf: 'DAY', offset: -1 };
const BREAKOUT = {
  type: 'COMPARE', left: CLOSE, op: 'GT', tolerancePct: 0,
  right: { kind: 'CH_LINE', tf: 'WEEK', offset: -1, params: { position: 0.5 }, level: 1, channel: SPEC },
  margin: { sign: 'PLUS', k: 0.3, of: { kind: 'CH_WIDTH', tf: 'DAY', offset: 0, level: 2, channel: SPEC } },
};
const WIDE = {
  type: 'COMPARE', left: { kind: 'CH_WIDTH', tf: 'DAY', offset: 0, level: 0, channel: SPEC }, op: 'GTE',
  right: { kind: 'CONST', value: 0 }, tolerancePct: 0, margin: { sign: 'PLUS', k: 7, of: ATR },
};
const PERCENT = {
  type: 'COMPARE', left: { kind: 'CH_WIDTH', mode: 'PCT', tf: 'WEEK', offset: 0, level: 0, channel: SPEC }, op: 'GT',
  right: { kind: 'CONST', value: 10 }, tolerancePct: 0,
};
const OLD = { type: 'COMPARE', left: CLOSE, op: 'GT', right: { kind: 'SMA', n: 50, tf: 'DAY', offset: 0 }, tolerancePct: 0 };
const DEFAULTS = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAnnualYieldPct: -1000, maxAnnualYieldPct: 1000 };
const filter = (conditions) => ({ id: 4, version: 2, name: 'F', startDate: '2020-01-01', detectorParams: DEFAULTS, active: true, scheduleIds: [], conditions });
const load = (conditions) => fromFilterDTO(filter(conditions), DEFAULTS);

const items = (ctx) => sourceGroups({ filter: true, current: 'CLOSE', ...ctx }).flatMap((g) => g.items);
const row = (condition, props = {}) => renderToStaticMarkup(createElement(CompareConditionRow, {
  condition, onChange: () => {}, evalTf: 'DAY', index: 0, count: 1, errors: [], ...props,
}));

beforeEach(() => {
  constructor();
  newScreener();
  setEditorHelp({ operandHelp: { help: { margin: 'server text' } } });
});

describe('offered by the screener metadata only', () => {
  it('both values, the margin and "k × indicator"', () => {
    expect(items({ side: 'left' }).map((i) => i.source)).toEqual(expect.arrayContaining(['CH_LINE', 'CH_WIDTH']));
    expect(marginKinds(false)).toEqual(['ATR', 'CH_WIDTH']);
    expect(newMargin(newCompareCondition()).of.kind).toBe('ATR');
    const html = row(load([{ ...WIDE, margin: undefined }]).conditions[0]);
    expect(html).toContain('+ Margin (ATR / Channel width)');
    expect(html).toMatch(/<option value="MULTIPLE"[^>]*>k × indicator/);
  });

  it.each(['before', 'after'])('an older backend offers none, the constructor metadata loaded %s it', (order) => {
    oldScreener();
    if (order === 'after') constructor();
    expect(items({ side: 'left' }).map((i) => i.source).filter((s) => s.startsWith('CH_'))).toEqual([]);
    expect(marginKinds(false)).toEqual(['ATR']);
    expect(marginKinds()).toEqual(['ATR', 'CH_WIDTH']); // strategies keep them
    expect(getIndicatorCatalog().kinds).toContain('CH_LINE');
    expect(validateCondition(load([BREAKOUT]).conditions[0]).join()).toContain('a filter cannot use it yet');
    const html = row(newCompareCondition());
    for (const t of ['Channel line', 'Channel width', 'k × indicator']) expect(html).not.toContain(t);
  });

  it('the constructor metadata loaded later does not hide them', () => {
    constructor();
    expect(items({ side: 'left' }).map((i) => i.source)).toContain('CH_LINE');
  });
});

describe('a new value', () => {
  it('starts from the strategy defaults on DAY, not from the filter\'s settings', () => {
    const o = transition(load([OLD]).conditions[0].left, 'CH_LINE', null, { allowRun: false });
    expect(o).toMatchObject({ kind: 'CH_LINE', tf: 'DAY', level: 0, params: { position: 1 }, channel: CHANNEL_DEFAULTS });
  });

  it('"k × indicator" on DAY: 7 × ATR without Run TF', () => {
    const c = { ...load([WIDE]).conditions[0], left: load([{ ...WIDE, left: { ...WIDE.left, tf: 'WEEK' } }]).conditions[0].left, right: newCompareCondition().right };
    delete c.margin;
    const out = withRight(c, transition(c.right, MULTIPLE_SOURCE, null, { allowRun: false }), { allowRun: false });
    expect(isMultiple(out)).toBe(true);
    expect(out.margin).toMatchObject({ sign: 'PLUS', k: 7, of: { kind: 'ATR', n: 14, tf: 'WEEK', offset: -1 } });
    expect(JSON.stringify(toFilterRequest({ ...load([]), conditions: [out] }))).not.toContain('RUN');
    expect(validateCondition(out)).toEqual([]);
  });
});

describe('JSON', () => {
  it.each([['line', BREAKOUT], ['width', WIDE], ['width %', PERCENT], ['old', OLD]])('a filter round trips: %s', (_name, wire) => {
    const draft = load([wire]);
    expect(validateCondition(draft.conditions[0])).toEqual([]);
    const req = toFilterRequest(draft);
    expect(req.conditions).toEqual([wire]);
    expect(toFilterRequest(fromFilterDTO({ ...filter([]), ...req }, DEFAULTS))).toEqual(req);
    expect(Object.keys(req.detectorParams)).not.toContain('minAgeBars');
  });

  it('an old condition is the same text', () => {
    expect(JSON.stringify(toFilterRequest(load([OLD])).conditions[0])).toBe('{"type":"COMPARE","left":{"kind":"CLOSE","tf":"DAY","offset":0},'
      + '"op":"GT","right":{"kind":"SMA","tf":"DAY","offset":0,"n":50},"tolerancePct":0}');
  });

  it.each(['LINK', 'COPY'])('%s into a strategy loses nothing', (mode) => {
    const wires = [BREAKOUT, WIDE, PERCENT];
    const dto = normalizeFilterConditions({
      mode, filter: { id: 4, name: 'F', version: 2, currentVersion: 2 }, link: mode === 'LINK' ? { filterId: 4, version: 2, name: 'F' } : null,
      conditions: wires.map((condition) => ({ condition })),
    });
    const base = fromConstructedDTO({ id: 1, name: 'S', rules: [], axes: [], constraints: [] });
    const req = toConstructedRequest(applyFilterImport(base, {}, dto).draft);
    expect(req.rules[0].conditions.map((c) => c.condition)).toEqual(wires);
    const back = fromConstructedDTO({ ...req, id: 1 });
    expect(toConstructedRequest(back).rules).toEqual(req.rules);
    expect(JSON.stringify(snapshotDiff(back.rules[0].conditions, dto.conditions, (c) => JSON.stringify(c.condition ?? c))))
      .not.toMatch(/"(added|removed|changed)":\[[^\]]/);
  });
});

describe('the row', () => {
  it('the value\'s own settings with the filter tooltip, the note, no links and no Run TF', () => {
    const html = row(load([BREAKOUT]).conditions[0]);
    expect(html).toContain('data-testid="right-channel-detector"');
    expect(html).toContain('data-testid="margin-channel-detector"');
    expect(html).toContain('data-testid="channel-value-note"');
    for (const t of ['value="RUN"', 'link-', 'Apply to all']) expect(html, t).not.toContain(t);
    expect(row(load([OLD]).conditions[0])).not.toContain('channel-value-note');
  });

  it('the strategy row keeps its own texts', () => {
    const html = row(load([BREAKOUT]).conditions[0], { allowRun: true, runTf: 'DAY' });
    expect(html).not.toContain('channel-value-note');
    expect(html).not.toContain(FILTER_CHANNEL_TEXTS.footer);
  });

  it('a server error opens the settings it names', () => {
    const rest = filterProblemRest('conditions[2].margin.of.channel.minBars');
    expect(rest).toBe('margin.of.channel.minBars');
    expect(blockErrorOf(rest, 'margin.of.', 'channel')).toBe('minBars');
    const c = load([BREAKOUT]).conditions[0];
    expect(row(c)).not.toContain(FILTER_CHANNEL_TEXTS.footer);
    const open = row(c, { problemRest: 'right.channel.minBars' });
    expect(open.split(FILTER_CHANNEL_TEXTS.footer.split("'")[0])).toHaveLength(2); // only the right value's block
  });

  it('units and ranges as in strategies', () => {
    const c = load([BREAKOUT]).conditions[0];
    const errs = (over) => validateCondition({ ...c, right: { ...c.right, ...over } }).join();
    expect(errs({ channel: { ...SPEC, minBars: 1 } })).toContain('Min channel length, bars must be');
    expect(errs({ params: { position: 11 } })).toContain('Channel line');
    expect(errs({ tf: 'RUN' })).toContain('RUN is for constructed strategies');
    expect(errs({ tf: 'MONTH' })).toBe('');
    expect(errs({ tf: 'HOUR' })).toContain('Hour is not available here');
    expect(validateCondition({ ...load([WIDE]).conditions[0], right: c.left })).not.toEqual([]);
  });
});

describe('the editor and the results', () => {
  it('opens unchanged and leaves the filter\'s shared settings closed', () => {
    const html = renderToStaticMarkup(createElement(FilterEditor, {
      initialDraft: load([BREAKOUT, WIDE]), detectorDefaults: DEFAULTS, schedules: [], onSaved: () => {}, onCancel: () => {}, onOpenTicker: () => {},
    }));
    expect(html).toContain('Detector params ▼');
    expect(html).not.toContain('Annual Yield');
    expect(evalTfOf(load([PERCENT]).conditions)).toBe('WEEK');
  });

  it('sentences and column headers', () => {
    const [a, b] = load([BREAKOUT, WIDE]).conditions;
    expect(screenerConditionText(a)).toContain('the middle of the parent week channel on the previous week');
    expect(screenerConditionText(b)).toContain('the width of the current day channel');
    expect(screenerConditionText(b)).toContain('7 × ATR 14');
    // stage 4: a filter's value reads the filter's Min Width, its own number is not printed
    expect(conditionShort(b, 0)).toBe('CH_WIDTH(L0)[0] {0.9/8, age ≥ 3} ≥ 7 × ATR(14)[−1]');
    expect(conditionShort({ ...b, right: { ...b.right, asMultiple: undefined } }, 0)).toContain('≥ 0 + 7 × ATR');
  });

  it('a cell of "k × indicator" compares with the multiple, without "before margin 0"', () => {
    const html = (wire, right) => renderToStaticMarkup(createElement(RunResults, {
      run: { id: 1, status: 'DONE', results: [{ ticker: 'SPY', status: 'PASS', flags: [],
        conditions: [{ status: 'PASS', left: { value: 30 }, right: { value: right }, threshold: 28 }] }] },
      conditions: load([wire]).conditions, onOpenTicker: () => {},
    }));
    expect(html(WIDE, 0)).toContain('28.00');
    expect(html(WIDE, 0)).not.toContain('before margin');
    expect(html(BREAKOUT, 25)).toContain('before margin');
  });
});
