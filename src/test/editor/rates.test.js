// Interest rates in the constructor and the filter editor (screener architect_yield_2y_v1.md §4, §6.1;
// designer_yield_2y_v1.md §1, §2.3, §6.3). The descriptors are the server's own.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import rateIndicators from '../fixtures/rates/meta_indicators.json';
import rates from '../fixtures/rates/rates.json';
import { getIndicatorCatalog, setIndicatorCatalog, unitLabel } from '../../api/indicatorCatalog';
import { fromConditionDTO, toConditionDTO, fromOperand, toOperand } from '../../api/screenerApi';
import { fromAnyConditionDTO, previewConstructed, toAnyConditionDTO } from '../../api/constructedApi';
import { sourceGroups, transition } from '../../components/strategyConstructor/operandSource';
import { axisHintFor, constructedErrorHint, dailyLengthsOf, newAxis, parseThresholdName, thresholdTextsOf, validateStagedCondition, withClosedPeriod } from '../../components/strategyConstructor/constructedFormat';
import { conditionCaption, evalTfOf, reasonText, isProvisionalOperand, validateCondition } from '../../components/universeScreener/conditionFormat';
import { CompareConditionRow } from '../../components/universeScreener/ConditionRows';
import { conditionText } from '../../utils/displayLabels';
import { isMarketWideCondition, marketWideNote, passesWhenYieldsFall, rateMarketProblem, withRateRules } from '../../utils/rates';
import { getParamDescription } from '../../utils/paramDescriptions';
import { locateRuleProblem } from '../../utils/problemPath';
import { warningEntries } from '../../utils/warningItems';
import { buildChecklistModel, checklistAt, conditionLine, ruleHead, sideValue, valuesText } from '../../utils/ruleChecklist';
import { IN_EVENT, runTimeframesOf } from '../../utils/whereCanRun';
import { timeframeCodes } from '../../api/timeframes';
import { formatIndicatorValue, reasonText as chartReasonText } from '../../components/charts/workspace/layers/indicatorLayer';
import RunResults from '../../components/universeScreener/RunResults';
import { normalizeRun } from '../../api/screenerApi';
import { createRateLoad, missingRatesOf, rateLoadOutcome } from '../../components/common/rateLoad';
import { LoadRatesView } from '../../components/common/LoadRates';

const SMA = { name: 'SMA', displayName: 'SMA', params: [{ name: 'n', min: 5, max: 200, defaultValue: 50, step: 5 }], unit: 'PRICE' };
const ATR = { name: 'ATR', displayName: 'ATR', params: [{ name: 'n', min: 2, max: 100, defaultValue: 14 }], unit: 'PRICE_RANGE' };
const withRates = () => setIndicatorCatalog({ indicators: [SMA, ATR, ...rateIndicators] });
const withoutRates = () => setIndicatorCatalog({ indicators: [SMA, ATR] });

beforeAll(withRates);
beforeEach(withRates);
afterAll(withoutRates);

const slope = (extra = {}) => ({ kind: 'US2Y_SLP', n: 20, tf: null, offset: 0, value: '', ...extra });
const us2y = (extra = {}) => ({ kind: 'US2Y', n: null, tf: null, offset: 0, value: '', ...extra });
const num = (value) => ({ kind: 'CONST', value, n: null, tf: 'DAY', offset: 0 });
const close = (tf = 'DAY') => ({ kind: 'CLOSE', n: null, tf, offset: 0, value: '' });
const compare = (left, right, extra = {}) => ({ type: 'COMPARE', left, op: 'LT', right, tolerancePct: 0, ...extra });
const ruleOf = (...conditions) => ({ id: 1, conditions: conditions.map((condition, i) => ({ id: i + 1, condition })) });
const row = (condition, props = {}) => renderToStaticMarkup(createElement(CompareConditionRow, {
  condition, onChange: () => {}, evalTf: 'DAY', index: 0, count: 1, errors: [], onRemove: () => {}, onMove: () => {}, ...props,
}));

describe('the menu', () => {
  it('has the group Rates after Market data; without the kinds in the metadata there is no such group', () => {
    const groups = sourceGroups({ side: 'right', current: 'CONST' });
    expect(groups.map((g) => g.label)).toEqual(['Market data', 'Rates', 'Number']);
    expect(groups[1].items.map((i) => i.label)).toEqual(['US 2Y yield', 'US 2Y yield SMA', 'US 2Y yield slope']);
    expect(groups[1].title).toMatch(/US tickers only/);
    withoutRates();
    expect(sourceGroups({ side: 'right', current: 'CONST' }).map((g) => g.label)).toEqual(['Market data', 'Number']);
  });

  it('disables values of another unit with a reason of its own', () => {
    const reasons = (otherUnit) => Object.fromEntries(sourceGroups({ side: 'right', otherUnit, current: 'CONST' })
      .flatMap((g) => g.items).map((i) => [i.source, i.disabledReason]));
    const yieldLeft = reasons('YIELD_PCT');
    expect(yieldLeft.US2Y_SMA).toBeNull();
    expect(yieldLeft.SMA).toBe('US 2Y yield compares with its own SMA or a number.');
    expect(yieldLeft.US2Y_SLP).toBe('US 2Y yield compares with its own SMA or a number.');
    expect(reasons('PRICE').US2Y).toBe('US 2Y yield compares with its own SMA or a number.');
    expect(reasons('PRICE').SMA).toBeNull();
  });
});

describe('the operand', () => {
  it('a picked rate has no timeframe and its default length; leaving it gives a timeframe back', () => {
    const picked = transition(close('RUN'), 'US2Y_SLP', null, { allowRun: true });
    expect(toOperand(picked)).toEqual({ kind: 'US2Y_SLP', n: 20, tf: null, offset: 0 });
    expect(toOperand(transition(picked, 'US2Y', null, { allowRun: true }))).toEqual({ kind: 'US2Y', tf: null, offset: 0 });
    expect(transition(picked, 'SMA', null, { allowRun: true }).tf).toBe('RUN');
    expect(timeframeCodes()).toContain(transition(picked, 'SMA', null, {}).tf);
  });

  it('round trip of a filter condition and of a strategy condition with a remembered yield', () => {
    const dto = { type: 'COMPARE', left: { kind: 'US2Y_SLP', n: 20, tf: null, offset: -1 }, op: 'LT', right: { kind: 'CONST', value: 0 }, tolerancePct: 0 };
    expect(toConditionDTO(fromConditionDTO(dto))).toEqual(dto);
    const entry = {
      type: 'COMPARE', left: { kind: 'US2Y', tf: null, offset: 0 }, op: 'LT',
      right: { kind: 'AT_ENTRY', tf: 'RUN', offset: 0, x: { kind: 'US2Y', tf: null, offset: 0 } }, tolerancePct: 0,
    };
    expect(toAnyConditionDTO(fromAnyConditionDTO(entry))).toEqual(entry);
  });

  it('other operands keep their JSON', () => {
    const sma = { kind: 'SMA', tf: 'WEEK', offset: -1, n: 50 };
    expect(toOperand(fromOperand(sma))).toEqual(sma);
    expect(fromOperand({ kind: 'CLOSE' }).tf).toBe('DAY');
  });

  it('limits no run timeframe, is never provisional, and gets no closed period', () => {
    const rule = ruleOf(compare(slope(), num(0)), compare(us2y(), { kind: 'AT_LAST', tf: 'RUN', offset: 0, x: us2y(), a: compare(close('RUN'), num(1)) }));
    expect(runTimeframesOf([rule])).toEqual([...timeframeCodes()]);
    expect(isProvisionalOperand(slope({ tf: 'WEEK' }), 'DAY')).toBe(false);
    expect(withClosedPeriod(close('RUN'), us2y(), IN_EVENT).offset).toBe(0);
    expect(evalTfOf([compare(slope(), num(0))])).toBe('DAY');
    expect(evalTfOf([compare(slope(), num(0)), compare(close('WEEK'), num(1))])).toBe('WEEK');
  });

  it('captions', () => {
    expect(conditionCaption(compare(slope(), num(0)), 'DAY')).toBe('DAILY US2Y_SLP(20)[0] < 0');
    expect(conditionText(compare(slope(), num(0)))).toBe('US 2Y yield slope (20 days) is below 0');
    expect(conditionText(compare(us2y({ offset: -1 }), us2y({ kind: 'US2Y_SMA', n: 50, offset: -3 }))))
      .toBe("the previous day's US 2Y yield is below US 2Y yield SMA (50 days) 3 days ago");
    expect(conditionText(compare(slope({ n: '' }), num(0)))).toBe('US 2Y yield slope (? days) is below 0');
  });
});

describe('the comparison', () => {
  it('a left value that becomes a slope turns a right value of another unit into 0 and keeps a typed number', () => {
    const before = compare(close(), { kind: 'SMA', n: 50, tf: 'DAY', offset: 0, value: '' }, { tolerancePct: 2 });
    const after = withRateRules(before, { ...before, left: slope() });
    expect(after.right).toMatchObject({ kind: 'CONST', value: 0 });
    expect(after.tolerancePct).toBe(0);
    const typed = compare(close(), num(0.004));
    expect(withRateRules(typed, { ...typed, left: slope() }).right.value).toBe(0.004);
    // a later edit of a slope never replaces the right side
    const odd = compare(slope(), close());
    expect(withRateRules(odd, { ...odd, left: slope({ n: 30 }) }).right.kind).toBe('CLOSE');
    // a comparison without rates is passed through
    const plain = { ...before, left: close('WEEK') };
    expect(withRateRules(before, plain)).toBe(plain);
  });

  it('"k × indicator" is left together with its margin', () => {
    const before = compare({ kind: 'ATR', n: 14, tf: 'DAY', offset: 0 }, { ...num(0), asMultiple: true },
      { margin: { sign: 'PLUS', k: 1, of: { kind: 'ATR', n: 14, tf: 'DAY', offset: -1 } } });
    const after = withRateRules(before, { ...before, left: slope() });
    expect(after.margin).toBeUndefined();
    expect(after.right.asMultiple).toBeUndefined();
  });

  it('client checks: length, unit, tolerance', () => {
    expect(validateCondition(compare(slope(), num(0)))).toEqual([]);
    expect(validateCondition(compare(slope({ n: 3 }), num(0)))[0]).toMatch(/length must be a whole number 5\.\.250 days/);
    expect(validateCondition(compare(us2y(), close()))[0]).toMatch(/is in % a year.*US 2Y yield compares with its own SMA or a number/);
    expect(validateCondition(compare(slope(), num(0), { tolerancePct: 1 }))[0]).toMatch(/tolerance/);
    expect(validateStagedCondition(compare(slope(), num(0)))).toEqual([]);
    expect(validateStagedCondition(compare(slope(), close('RUN')))[0]).toMatch(/slope compares with another yield slope/);
  });

  it('the row: Daily, Days back, units, notes; no timeframe, no tolerance', () => {
    const html = row(compare(slope(), num(0)));
    expect(html).toContain('>Daily<');
    expect(html).toContain('Days back');
    expect(html).toContain('pp per day');
    expect(html).toContain('Same value for all tickers.');
    expect(html).not.toContain('stay fixed in Optimize');
    expect(html).not.toContain('Tolerance %');
    expect(html).not.toContain('left timeframe');
    const strategy = row(compare(slope(), num(0)), { allowRun: true });
    expect(strategy).toContain('Length and threshold stay fixed in Optimize unless you link them.');
    expect(strategy).not.toContain('Same value for all tickers.');
    const noLength = row(compare(us2y(), num(4)), { allowRun: true });
    expect(noLength).toContain('The threshold stays fixed in Optimize unless you link it.');
    expect(noLength).not.toMatch(/Length and threshold|Keep 20/);
    expect(row(compare(us2y(), us2y({ kind: 'US2Y_SMA', n: 20 })), { allowRun: true })).toContain('Length and threshold stay fixed');
    expect(row(compare(slope(), num(0), { tolerancePct: 1 }))).toContain('Tolerance %');
    const plain = row(compare(close(), num(1)));
    expect(plain).toContain('Tolerance %');
    expect(plain).toContain('Bars back');
    expect(plain).not.toContain('rate-notes');
  });
});

describe('market', () => {
  const TEXT = 'US 2Y yield works on US tickers only. Remove the condition or choose a US ticker.';
  it('a MOEX ticker is refused wherever the value stands', () => {
    expect(rateMarketProblem([ruleOf(compare(slope(), num(0)))], 'SBER_MOEX')).toBe(TEXT);
    expect(rateMarketProblem([ruleOf({ type: 'WITHIN', bars: 3, of: compare(us2y(), num(4)) })], 'sber_moex')).toBe(TEXT);
    expect(rateMarketProblem([ruleOf(compare(slope(), num(0)))], 'SPY')).toBeNull();
    expect(rateMarketProblem([ruleOf(compare(slope(), num(0)))], '')).toBeNull();
    expect(rateMarketProblem([ruleOf(compare(close(), num(0)))], 'SBER_MOEX')).toBeNull();
    expect(constructedErrorHint(TEXT, 'SERIES_MARKET')).toBeNull();
  });

  it('the 400 of the server is said once and points at its condition', async () => {
    const message = 'S, rule R1 (Buy): US 2Y yield works on US tickers only. Remove the condition or choose a US ticker.';
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 400, statusText: 'Bad Request',
      json: async () => ({ error: 'CONSTRUCTED_SERIES_MARKET', code: 'CONSTRUCTED_SERIES_MARKET', message, path: 'R1.C2', reason: 'SERIES_MARKET' }),
    })));
    try {
      const err = await previewConstructed({}).catch((e) => e);
      expect(err).toMatchObject({ status: 400, message, path: 'R1.C2', reason: 'SERIES_MARKET' });
      expect(constructedErrorHint(err.message, err.reason)).toBeNull();
      expect(locateRuleProblem(err.path, [ruleOf(compare(close(), num(1)), compare(slope(), num(0)))]))
        .toMatchObject({ ruleIndex: 0, condIndex: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a condition is the same for all tickers when every value is a rate or a number', () => {
    expect(isMarketWideCondition(compare(slope(), num(0)))).toBe(true);
    expect(isMarketWideCondition(compare(us2y(), us2y({ kind: 'US2Y_SMA', n: 20 })))).toBe(true);
    expect(isMarketWideCondition(compare(us2y(), close()))).toBe(false);
    expect(marketWideNote([compare(close(), num(1))])).toBeNull();
    expect(marketWideNote([compare(close(), num(1)), compare(slope(), num(0))])).toMatch(/the filter finds nothing/);
    expect(marketWideNote([compare(slope(), num(0))], [{ earlierTickers: null }])).toMatch(/the filter finds nothing/);
    expect(marketWideNote([compare(slope(), num(0))], [{ earlierTickers: 2 }]))
      .toBe('This condition is the same for all tickers whose last price is of the same day.');
  });

  it('the recession note stands only where falling yields lead to a pass', () => {
    const average = (n = 20, extra = {}) => us2y({ kind: 'US2Y_SMA', n, ...extra });
    const falling = [
      compare(slope(), num(0)), compare(us2y(), num(4.5), { op: 'LTE' }), compare(us2y(), average()),
      compare(us2y(), us2y({ offset: -5 })), compare(average(50), average(20), { op: 'GT' }),
      { type: 'WITHIN', bars: 5, of: compare(slope(), num(0)) },
    ];
    const other = [
      compare(slope(), num(0), { op: 'GT' }), compare(us2y(), num(4.5), { op: 'GTE' }), compare(us2y(), average(), { op: 'GT' }),
      compare(us2y({ offset: -5 }), us2y()), compare(slope(), slope({ n: 60 })), compare(us2y(), us2y()),
      { type: 'WITHIN', bars: 5, of: compare(slope(), num(0), { op: 'GT' }) }, compare(close(), num(1)),
    ];
    expect(falling.map(passesWhenYieldsFall)).toEqual(falling.map(() => true));
    expect(other.map(passesWhenYieldsFall)).toEqual(other.map(() => false));
    expect(row(falling[0])).toContain('info-rate-recession');
    const above = row(other[0]);
    expect(above).toContain('rate-notes');
    expect(above).not.toContain('info-rate-recession');
  });
});

describe('values on the result chart', () => {
  it('a slope has a sign and four decimals', () => {
    const model = buildChecklistModel({
      prices: [{ date: '2026-12-24' }], ruleChecklist: [{ rules: [] }],
      ruleSeries: [{ id: 's', unit: 'PP_PER_DAY', values: [0.0096] }, { id: 'p', unit: 'PRICE', values: [0.5] }],
    });
    expect(valuesText(sideValue({ series: 's' }, 0, model), sideValue({ const: 0 }, 0, model))).toBe('+0.0096 vs 0');
    expect(sideValue({ series: 'p' }, 0, model)).toEqual({ value: 0.5 });
    expect(unitLabel('YIELD_PCT')).toBe('% a year');
  });
});

describe('values on the Indicators Chart and in the screener', () => {
  it('chart: a yield has two decimals, a slope four and a sign', () => {
    expect(formatIndicatorValue(4.256, 'YIELD_PCT')).toBe('4.26');
    expect(formatIndicatorValue(0.00957, 'PP_PER_DAY')).toBe('+0.0096');
    expect(formatIndicatorValue(-0.0021, 'PP_PER_DAY')).toBe('−0.0021');
    expect(chartReasonText('RATE_MISSING')).toBe('US 2Y yield not loaded for a day it needs');
  });

  it('the result cell and its hover show the sign of a slope, other values as before', () => {
    const html = (left, l, r) => renderToStaticMarkup(createElement(RunResults, {
      run: normalizeRun({ id: 1, status: 'DONE', basisDay: '2026-12-23', results: [{ ticker: 'SPY', status: 'PASS', flags: [],
        conditions: [{ index: 0, status: 'PASS', left: { v: l, date: '2026-12-23' }, right: { v: r } }] }] }),
      conditions: [compare(left, num(r))], evalTf: 'DAY', onOpenTicker: () => {},
    }));
    const up = html(slope(), 0.0095, 0);
    expect(up).toContain('+0.0095<span class="text-gray-400"> vs </span>0.0000');
    expect(up).toContain('left +0.0095 @');
    expect(html(slope(), -0.0021, 0)).toContain('left −0.0021 @');
    expect(html(close(), 0.5, 0)).toContain('left 0.5000 @');
  });
});

describe('a value that is not loaded', () => {
  it('is named with its day when the chart knows it', () => {
    expect(reasonText('RATE_MISSING')).toBe('US 2Y yield not loaded for a day it needs');
    const at = (missingDates) => {
      const model = buildChecklistModel({
        prices: [{ date: '2026-12-23' }, { date: '2026-12-24' }],
        ruleSeries: [{ id: 's', unit: 'PP_PER_DAY', values: [0.01, null], ...(missingDates ? { missingDates } : {}) }],
        ruleChecklist: [{
          strategyKey: 'k', reasonTexts: { RATE_MISSING: 'US 2Y yield not loaded for a day it needs' },
          rules: [{ rule: 'R1', label: 'R1 Buy', runs: [[0, 'F'], [1, 'N', 'RATE_MISSING']],
            conditions: [{ index: 0, text: 'slope', left: { series: 's' }, right: { const: 0 }, runs: [[0, 'F'], [1, 'N', 'RATE_MISSING']] }] }],
        }],
      });
      const [rule] = checklistAt(model, [...model.barIndexByMs.keys()][1])[0].rules;
      return [ruleHead(rule), conditionLine(rule.conditions[0])];
    };
    expect(at([[1, '2026-12-22']])).toEqual([
      'R1 Buy: not evaluated (US 2Y yield not loaded for 2026-12-22)', '– slope: not evaluated: US 2Y yield not loaded for 2026-12-22']);
    expect(at(null)[1]).toBe('– slope: not evaluated: US 2Y yield not loaded for a day it needs');
  });
});

describe('Optimize', () => {
  it('a new constant axis starts with the step of the value it is compared with', () => {
    const step = (left, suffix = 'right.const') => newAxis([], 'CONST', 0, axisHintFor(suffix, compare(left, num(0)))).step;
    expect(step(slope())).toBe(0.001);
    expect(step(us2y())).toBe(0.05);
    expect(step({ kind: 'AT_ENTRY', tf: 'RUN', offset: 0, x: us2y() })).toBe(0.05);
    expect(step(close())).toBe(0.5);
    expect(step(slope(), 'margin.k')).toBe(0.1);
    expect(newAxis([], 'CONST', 0, axisHintFor('right.const', compare(slope(), num(0)))).name).toBe('$Level');
  });

  it('the tooltip of a length says days for a yield, bars for the others', () => {
    const days = dailyLengthsOf([ruleOf(compare({ kind: 'SMA', n: 50, tf: 'DAY', offset: 0 }, num(1)), compare(us2y(), us2y({ kind: 'US2Y_SMA', n: 20 })))]);
    const text = (name) => getParamDescription('Constructed:1@1', name, null, null, days);
    expect(text('R1.C2.right.n')).toMatch(/in days, not bars/);
    expect(text('R1.C1.left.n')).toMatch(/in bars of its timeframe/);
  });

  it('a length in days says so in its name; an axis when it feeds such lengths only', () => {
    const link = (axis) => [{ sign: 1, axis }];
    const bars = { kind: 'SMA', n: 50, tf: 'DAY', offset: 0 };
    const remembered = { kind: 'AT_ENTRY', tf: 'RUN', offset: 0, x: slope() };
    const rule = {
      id: 1,
      conditions: [
        { id: 1, condition: compare(slope(), num(0)), links: { 'left.n': link('$Len'), 'right.const': link('$Level') } },
        { id: 2, condition: compare(slope(), remembered), links: { 'right.x.n': link('$Len'), 'left.n': link('$Both') } },
        { id: 3, condition: compare(close(), bars), links: { 'right.n': link('$Both') } },
      ],
    };
    const texts = thresholdTextsOf([rule]);
    expect(parseThresholdName('R1.C1.left.n', texts).label).toBe('R1 · 1 · left length, days');
    expect(parseThresholdName('R1.C3.right.n', texts).label).toBe('R1 · 3 · right length');
    expect(texts.$Len).toBe('$Len, days');
    expect(texts).not.toHaveProperty('$Both');
    expect(texts).not.toHaveProperty('$Level');
    expect(getParamDescription('Constructed:1@1', '$Len', null, null, dailyLengthsOf([rule]))).toMatch(/days, not bars\.$/);
  });
});

describe('Load rates', () => {
  const US = rates.series.find((s) => s.code === 'US2Y');
  const entries = warningEntries(['RATE_MISSING: x', 'OTHER: y'],
    [{ code: 'RATE_MISSING', message: 'US 2Y yield not loaded for 2026-12-23: …', series: 'US2Y', missingDates: ['2026-12-23'] }, { code: 'OTHER', message: 'y' }]);

  it('reads the series and the day from the warning; other warnings keep their shape', () => {
    expect(missingRatesOf(entries)).toEqual({ codes: ['US2Y'], lastMissing: '2026-12-23' });
    expect(entries[1]).toEqual({ text: 'OTHER: y', message: 'y', code: 'OTHER' });
    expect(missingRatesOf([entries[1]])).toBeNull();
  });

  it('does not take the last listed day for the last missing one when the list is cut', () => {
    const cut = { code: 'RATE_MISSING', series: 'US2Y', missingDates: ['2026-01-05', '2026-01-06'] };
    expect(missingRatesOf(warningEntries(['x'], [{ ...cut, missingTotal: 30 }])).lastMissing).toBeNull();
    expect(missingRatesOf(warningEntries(['x'], [{ ...cut, missingTotal: 2 }])).lastMissing).toBe('2026-01-06');
  });

  it('tells how the load ended', () => {
    expect(rateLoadOutcome({ ...US, lastValueDate: '2026-12-23' }, '2026-12-23'))
      .toEqual({ phase: 'LOADED', text: 'Rates are loaded up to 2026-12-23. These results are from before.' });
    expect(rateLoadOutcome({ ...US, status: 'NOT_PUBLISHED', lastValueDate: '2026-12-23', expectedDate: '2026-12-24', publicationHint: 'usually by 18:00 New York' }, '2026-12-24'))
      .toEqual({ phase: 'NOT_PUBLISHED', text: 'The yield of 2026-12-24 is not published yet (usually by 18:00 New York).' });
    expect(rateLoadOutcome({ ...US, status: 'FAILED', error: 'the US Treasury site did not answer.', lastValueDate: '2026-12-22' }, '2026-12-23').text)
      .toBe('Could not load the rates: the US Treasury site did not answer. The last value is of 2026-12-22.');
    expect(rateLoadOutcome({ ...US, status: 'BEHIND', lastValueDate: '2026-12-22' }, '2026-12-23').phase).toBe('FAILED');
    // a hole before the newest value: the day is named once, the newest value is not told
    expect(rateLoadOutcome({ ...US, status: 'FAILED', error: 'the US Treasury site did not answer.', lastValueDate: '2026-12-24' }, '2026-12-23').text)
      .toBe('Could not load the rates: the US Treasury site did not answer. The value of 2026-12-23 is missing.');
    const hole = { phase: 'FAILED', text: 'Could not load the rates: the source has no value of 2026-12-18.' };
    expect(rateLoadOutcome({ ...US, status: 'BEHIND', expectedDate: '2026-12-18' }, '2026-12-18')).toEqual(hole);
    expect(rateLoadOutcome({ ...US, status: 'BEHIND', expectedDate: '2026-12-18' }, null)).toEqual(hole);
  });

  const drive = async (answers, loadRates = vi.fn(async () => {})) => {
    vi.useFakeTimers();
    try {
      const states = [];
      let i = 0;
      const fetchRates = vi.fn(async () => {
        const a = answers[Math.min(i, answers.length - 1)];
        i += 1;
        if (a instanceof Error) throw a;
        return { series: [{ ...US, ...a }] };
      });
      const flow = createRateLoad({ fetchRates, loadRates }, (s) => states.push(s));
      const done = flow.load({ codes: ['US2Y'], lastMissing: '2026-12-23' });
      await vi.advanceTimersByTimeAsync(20000);
      await done;
      return { states, loadRates, fetchRates };
    } finally {
      vi.useRealTimers();
    }
  };
  const OLD = { status: 'BEHIND', lastValueDate: '2026-12-22', lastCheckAt: 'a' };
  const NEW = { status: 'UP_TO_DATE', lastValueDate: '2026-12-23', lastCheckAt: 'b' };

  it('follows the load to its end, also one that was already running', async () => {
    const { states, loadRates } = await drive([OLD, OLD, { ...OLD, status: 'LOADING' }, NEW]);
    expect(loadRates).toHaveBeenCalledWith(['US2Y']);
    expect(states.map((s) => s.phase)).toEqual(['LOADING', 'LOADED']);
    const busy = await drive([OLD, NEW], vi.fn(async () => { throw Object.assign(new Error('busy'), { status: 409 }); }));
    expect(busy.states.at(-1).phase).toBe('LOADED');
  });

  it('a refused load and a server that stops answering end in words', async () => {
    const refused = await drive([OLD], vi.fn(async () => { throw Object.assign(new Error('no'), { status: 500 }); }));
    expect(refused.states.at(-1)).toMatchObject({ phase: 'FAILED' });
    const gone = await drive([OLD, new Error('down')]);
    expect(gone.states.at(-1)).toEqual({ phase: 'FAILED', text: 'Could not load the rates: down.' });
    const once = await drive([OLD, new Error('down'), NEW]);
    expect(once.states.at(-1).phase).toBe('LOADED');
  });

  it('offers a retry after a failure, a rerun after a load, nothing when the value is not published', () => {
    const view = (phase) => renderToStaticMarkup(createElement(LoadRatesView, { state: { phase, text: 't' }, againLabel: 'Run again' }));
    expect(view('IDLE')).toContain('Load rates');
    expect(view('FAILED')).toContain('Try again');
    expect(view('LOADED')).toContain('Run again');
    expect(view('NOT_PUBLISHED')).not.toContain('<button');
    expect(view('LOADING')).not.toContain('<button');
  });
});

it('the catalog keeps the flags of the descriptors only where they are sent', () => {
  const { byName } = getIndicatorCatalog();
  expect(byName.get('US2Y_SLP')).toMatchObject({ group: 'Rates', daily: true, marketWide: true, markets: ['US'] });
  expect(byName.get('SMA')).not.toHaveProperty('daily');
});
