// Standard deviation, Average of N bars and "k × indicator" of a volume or of ATR % (screener
// architect_replace_coded_strategies_step3_v1.md §2, §3, §6): the start values, the scale, the refusals, the JSON, the texts.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { fromConstructedDTO, toConstructedRequest } from '../../api/constructedApi';
import { operandScaleOf, setIndicatorCatalog } from '../../api/indicatorCatalog';
import { setEditorHelp } from '../../api/editorTexts';
import { formatIndicatorValue, reasonText } from '../../components/charts/workspace/layers/indicatorLayer';
import { sourceGroups, transition } from '../../components/strategyConstructor/operandSource';
import { CompareConditionRow } from '../../components/universeScreener/ConditionRows';
import { conditionCaption, validateCondition } from '../../components/universeScreener/conditionFormat';
import { conditionText, EDITOR_MODE, operandText, runMode, SCREENER_MODE } from '../../utils/displayLabels';
import { isMultiple, marginDisabledReason, marginKinds, MULTIPLE_SOURCE, newMargin, withRight } from '../../utils/margin';

const CONSTRUCTED = JSON.parse(readFileSync(new URL('../fixtures/meta/constructed_meta_master.json', import.meta.url), 'utf8'));
const LENGTH = { name: 'n', integer: true, min: 2, max: 250, storedOnly: false, defaultValue: 20, step: 1, description: '' };
const STDDEV = { name: 'STDDEV', displayName: 'Standard deviation', unit: 'PRICE_RANGE', lo: 0, params: [LENGTH] };
const AVERAGE = {
  name: 'AVERAGE', displayName: 'Average', menuLabel: 'Average of N bars', unit: 'VOLUME', lo: 0, params: [LENGTH],
  choiceParams: [{
    name: 'mode', label: 'Source of the average', description: '', defaultValue: 'VOLUME', defaultOmitted: true,
    choices: [{ value: 'VOLUME', label: 'Volume', unit: 'VOLUME' }, { value: 'ATR_PCT', label: 'ATR %', unit: 'PERCENT' }],
  }],
};
const INDICATORS = [...CONSTRUCTED.indicators.map((d) => (d.name === 'ATR_PCT' ? { ...d, scale: 'ATR_PCT' } : d)), STDDEV, AVERAGE];

const op = (kind, over = {}) => ({ kind, n: null, tf: 'RUN', offset: 0, value: '', ...over });
const number = (value = 0) => op('CONST', { value });
const volume = op('VOLUME');
const atrPct = op('ATR_PCT', { n: 14 });
const avg = (over = {}) => op('AVERAGE', { n: 20, ...over });
const sd = (over = {}) => op('STDDEV', { n: 20, ...over });
const cmp = (over = {}) => ({ type: 'COMPARE', left: volume, op: 'GT', right: number(), tolerancePct: 0, ...over });
const plus = (k, of) => ({ sign: 'PLUS', k, of });
const pickMultiple = (left) => withRight(cmp({ left }), transition(number(), MULTIPLE_SOURCE, null, { allowRun: true }));
const errors = (c) => validateCondition(c, { allowRun: true });
const row = (condition) => renderToStaticMarkup(createElement(CompareConditionRow, {
  condition, onChange: () => {}, evalTf: 'DAY', index: 0, count: 1, errors: [], allowRun: true,
}));

beforeEach(() => {
  setIndicatorCatalog({ indicators: INDICATORS });
  setEditorHelp({ operandHelp: { help: { margin: 'server text' } } });
});

describe('start values', () => {
  it('an average starts at Bars back −1; the next value is back at this bar, a typed number stays', () => {
    const ctx = { allowRun: true };
    const a = transition(op('CLOSE'), 'AVERAGE', null, ctx);
    expect(a).toMatchObject({ kind: 'AVERAGE', n: 20, offset: -1 });
    for (const next of ['SMA', 'CONST']) expect(transition(a, next, null, ctx).offset, next).toBe(0);
    expect(transition({ ...a, offset: -3 }, 'SMA', null, ctx).offset).toBe(-3);
    expect(transition(op('CLOSE'), 'STDDEV', null, ctx)).toMatchObject({ kind: 'STDDEV', n: 20, offset: 0 });
  });

  it.each([
    ['ATR', op('ATR', { n: 5 }), { kind: 'ATR', n: 14, offset: -1 }],
    ['a standard deviation', sd(), { kind: 'ATR', n: 14, offset: -1 }],
    ['volume', volume, { kind: 'AVERAGE', n: 20, offset: -1 }],
    ['ATR %', atrPct, { kind: 'AVERAGE', n: 20, offset: -1, mode: 'ATR_PCT' }],
    ['an average ATR %', avg({ mode: 'ATR_PCT' }), { kind: 'AVERAGE', mode: 'ATR_PCT' }],
  ])('k × indicator for %s', (_name, left, of) => {
    const c = pickMultiple(left);
    expect(isMultiple(c)).toBe(true);
    expect(c.margin).toMatchObject({ sign: 'PLUS', k: 1, of });
    if (of.kind === 'AVERAGE' && !of.mode) expect('mode' in c.margin.of).toBe(false);
    expect(errors(c)).toEqual([]);
  });
});

describe('the scale of a value', () => {
  it('a distance and a volume by the unit, ATR % by the server, an average by its source', () => {
    expect([sd(), volume, avg(), atrPct, avg({ mode: 'ATR_PCT' }), op('AT_ENTRY', { x: volume })].map(operandScaleOf))
      .toEqual(['PRICE_RANGE', 'VOLUME', 'VOLUME', 'ATR_PCT', 'ATR_PCT', 'VOLUME']);
    for (const o of [op('RSI', { n: 14 }), op('CLOSE'), op('IBS'), op('KAIRI', { n: 20, mode: 'ATR' }), number()]) expect(operandScaleOf(o), o.kind).toBeNull();
    expect([marginKinds(), marginKinds(true, 'VOLUME'), marginKinds(true, 'ATR_PCT')])
      .toEqual([['ATR', 'STDDEV'], ['AVERAGE'], ['ATR_PCT', 'AVERAGE']]);
  });

  it('k × indicator is offered by the scale, the margin button for prices only', () => {
    const reason = (otherUnit, otherScale) => sourceGroups({ side: 'right', multiple: true, current: 'CONST', otherUnit, otherScale })
      .flatMap((g) => g.items).find((i) => i.source === MULTIPLE_SOURCE).disabledReason;
    expect([reason('VOLUME', 'VOLUME'), reason('PERCENT', 'ATR_PCT'), reason('PRICE_RANGE', 'PRICE_RANGE')]).toEqual([null, null, null]);
    expect(reason('PERCENT', null)).toMatch(/a volume or ATR %$/);
    expect(marginDisabledReason(cmp())).not.toBeNull();
    expect(newMargin(cmp({ left: op('CLOSE'), right: op('SMA', { n: 20 }) }), { allowRun: true }).of.kind).toBe('ATR');
  });

  it('an older server without averages: the rule of before', () => {
    setIndicatorCatalog({ indicators: CONSTRUCTED.indicators });
    expect(marginKinds()).toEqual(['ATR']);
    expect(errors(cmp({ margin: plus(1, op('ATR', { n: 14 })) })).join()).toContain('A margin is a distance in price');
  });
});

describe('refusals before saving', () => {
  it.each([
    ['volume against ATR', { margin: plus(1, op('ATR', { n: 14 })) }, 'Pick Average of N bars of Volume.'],
    ['ATR % against an average volume', { left: atrPct, margin: plus(1, avg()) }, 'Pick Average of N bars of ATR %.'],
    ['not the whole right value', { right: volume, margin: plus(1, avg()) }, 'is the whole right value'],
    ['a minus', { margin: { ...plus(1, avg()), sign: 'MINUS' } }, 'is added, not subtracted'],
    ['k', { margin: plus(51, avg()) }, 'from 0 to 50'],
    ['RSI', { left: op('RSI', { n: 14 }), margin: plus(1, avg({ mode: 'ATR_PCT' })) }, 'A margin is a distance in price'],
    ['a price against a standard deviation', { left: op('CLOSE'), right: sd() }, 'a standard deviation compares only with'],
  ])('%s', (_name, over, text) => {
    expect(errors(cmp(over)).join(' | ')).toContain(text);
  });

  it('the lower Bollinger band and ATR % against itself are fine', () => {
    expect(errors(cmp({ left: op('CLOSE'), op: 'LT', right: op('SMA', { n: 20 }), margin: { ...plus(2, sd()), sign: 'MINUS' } }))).toEqual([]);
    expect(errors(cmp({ left: atrPct, margin: plus(1.5, { ...atrPct, offset: -1 }) }))).toEqual([]);
  });
});

it('the JSON of the contract opens as k × indicator and is written back unchanged', () => {
  const wire = {
    type: 'COMPARE', left: { kind: 'VOLUME', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'CONST', value: 0 }, tolerancePct: 0,
    margin: { sign: 'PLUS', k: 0.7, of: { kind: 'AVERAGE', tf: 'RUN', offset: 0, n: 20 } },
  };
  const pct = { ...wire, left: { kind: 'ATR_PCT', tf: 'RUN', offset: 0, n: 14 }, margin: { ...wire.margin, of: { ...wire.margin.of, mode: 'ATR_PCT' } } };
  const dto = { id: 1, name: 'T', definition: { axes: [], rules: [{ signalType: 'LongOpen', conditions: [wire, pct].map((condition) => ({ condition })) }] } };
  const draft = fromConstructedDTO(dto);
  expect(draft.rules[0].conditions.map((c) => isMultiple(c.condition))).toEqual([true, true]);
  expect(toConstructedRequest(draft).rules[0].conditions.map((c) => c.condition)).toEqual([wire, pct]);
});

describe('texts', () => {
  it.each([
    [sd(), 'standard deviation (20)'],
    [avg({ offset: -1 }), 'average volume (20), previous bar'],
    [avg({ n: 100, mode: 'ATR_PCT', offset: -3 }), 'average ATR % (100), 3 bars ago'],
  ])('editor %#', (o, text) => expect(operandText(o, { mode: EDITOR_MODE })).toBe(text));

  it('a longer timeframe, a multiple, a screener filter', () => {
    expect(operandText(avg({ tf: 'WEEK' }), { mode: runMode('DAY') })).toBe('average volume (20), current week (so far)');
    expect(operandText(avg({ tf: 'WEEK', offset: -1 }), { mode: SCREENER_MODE })).toBe('average volume (20), previous week');
    const c = cmp({ margin: plus(0.7, avg()) });
    expect(conditionText(c, { mode: EDITOR_MODE })).toBe('volume is above 0.7 × average volume (20)');
    expect(conditionCaption(cmp({ margin: plus(1, avg({ mode: 'ATR_PCT' })) }), 'DAY')).toContain('AVERAGE(20, ATR_PCT)[0]');
  });

  it('on the Indicators Chart: whole volumes, and why an average has no value', () => {
    expect(formatIndicatorValue(67469793.4, 'VOLUME')).toBe('67,469,793');
    expect(reasonText('ZERO_RANGE', { kind: 'AVERAGE' })).toBe('the average is zero (no volume)');
  });
});

it('the row: what is averaged is a choice, the other scale is disabled; a distance has no such choice', () => {
  const html = row(pickMultiple(volume));
  expect(html).toContain('data-testid="margin-mode"');
  expect(html).toContain('Source of the average');
  expect(html).toMatch(/<option value="ATR_PCT" disabled=""[^>]*>ATR %/);
  expect(html).not.toContain('data-testid="margin-sign"');
  expect(row(pickMultiple(sd()))).not.toContain('data-testid="margin-mode"');
  // the left value changed after the pick: the old indicator stays named, with the way out
  expect(row({ ...pickMultiple(sd()), left: volume })).toContain('ATR (does not fit)');
});
