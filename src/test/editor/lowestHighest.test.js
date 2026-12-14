// LOWEST / HIGHEST of the last N bars (screener logs/agents/architect_lowest_highest_n_v1.md §1 D1 / D4,
// §2 item 7, §4): the price field is the `mode` choice param (LOW / HIGH / CLOSE, default LOW / HIGH,
// left out of the JSON at its default) with its own label "Price"; display phrase D7.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  setIndicatorCatalog, normalizeChoiceParams, operandUnitOf, modeParamOf, defaultModeOf, descriptorOf,
  effectiveDescriptor,
} from '../../api/indicatorCatalog';
import { toOperand, fromOperand } from '../../api/screenerApi';
import { specParam } from '../../api/indicatorApi';
import { specOf, itemLabel, defaultParams } from '../../components/indicatorsChart/indicatorSet';
import { paneKeyOf } from '../../components/charts/workspace/panes';
import { operandCaption } from '../../components/universeScreener/conditionFormat';
import { INDICATOR_TEXTS } from '../../api/editorTexts';
import { EDITOR_MODE, SCREENER_MODE, runMode, operandText } from '../../utils/displayLabels';

const choices = [{ value: 'LOW', label: 'Low' }, { value: 'HIGH', label: 'High' }, { value: 'CLOSE', label: 'Close' }];
const desc = (name, displayName, dflt) => ({
  name, displayName,
  description: `${displayName} low / high / close of the last n bars of its timeframe`,
  params: [{ name: 'n', integer: true, min: 1, max: 250, storedOnly: false, defaultValue: 10, step: 1, description: 'Number of bars in the window' }],
  unit: 'PRICE', lo: null, hi: null, linearInNextClose: false,
  timeframes: ['DAY', 'WEEK', 'RUN'], runTimeframes: ['HOUR', 'DAY', 'WEEK', 'MONTH'],
  choiceParams: [{ name: 'mode', label: 'Price', defaultValue: dflt, defaultOmitted: true, description: 'Which price of each bar: low, high or close', choices }],
});
const LOWEST = desc('LOWEST', 'Lowest', 'LOW');
const HIGHEST = desc('HIGHEST', 'Highest', 'HIGH');
const SMA = { name: 'SMA', displayName: 'SMA', params: [{ name: 'n', min: 5, max: 200, defaultValue: 50, step: 5 }], unit: 'PRICE', lo: 0, hi: null, timeframes: ['DAY', 'WEEK', 'RUN'] };
const KAIRI = {
  name: 'KAIRI', displayName: 'Kairi', params: [{ name: 'n', min: 5, max: 250, defaultValue: 20, step: 5 }], unit: 'PERCENT',
  timeframes: ['DAY', 'WEEK', 'RUN'],
  choiceParams: [{ name: 'mode', defaultValue: 'PCT', defaultOmitted: true, description: 'Form', choices: [{ value: 'PCT', label: '% of SMA', unit: 'PERCENT' }] }],
};

beforeAll(() => setIndicatorCatalog({ indicators: [SMA, KAIRI, LOWEST, HIGHEST] }));

const lo = (extra = {}) => ({ kind: 'LOWEST', n: 3, tf: 'WEEK', offset: -1, value: '', ...extra });

describe('catalog', () => {
  it('the choice param keeps its label "Price"; KAIRI has none (picker falls back to "Form")', () => {
    const [mode] = normalizeChoiceParams(LOWEST.choiceParams);
    expect(mode).toMatchObject({ name: 'mode', label: 'Price', defaultValue: 'LOW', defaultOmitted: true });
    expect(mode.choices.map((c) => [c.value, c.label, c.unit])).toEqual([['LOW', 'Low', null], ['HIGH', 'High', null], ['CLOSE', 'Close', null]]);
    expect(normalizeChoiceParams(KAIRI.choiceParams)[0].label).toBeNull();
    expect(modeParamOf('HIGHEST').label).toBe('Price');
    expect(defaultModeOf('LOWEST')).toBe('LOW');
    expect(defaultModeOf('HIGHEST')).toBe('HIGH');
  });

  it('a price in every field (no per-choice unit)', () => {
    ['LOW', 'HIGH', 'CLOSE', undefined].forEach((mode) => expect(operandUnitOf(lo({ mode }))).toBe('PRICE'));
    expect(effectiveDescriptor(descriptorOf('LOWEST'), { mode: 'CLOSE' })).toBe(descriptorOf('LOWEST'));
  });

  it('menu label and tooltip', () => {
    expect(INDICATOR_TEXTS.LOWEST.menuLabel).toBe('Lowest of N bars');
    expect(INDICATOR_TEXTS.HIGHEST.menuLabel).toBe('Highest of N bars');
  });
});

describe('operand JSON and caption', () => {
  it('the default field is left out; others are sent; round trip is the identity', () => {
    expect(toOperand(lo({ mode: 'LOW' }))).toEqual({ kind: 'LOWEST', n: 3, tf: 'WEEK', offset: -1 });
    expect(toOperand(lo({ mode: 'CLOSE' }))).toEqual({ kind: 'LOWEST', n: 3, tf: 'WEEK', offset: -1, mode: 'CLOSE' });
    expect(toOperand({ kind: 'HIGHEST', n: 20, tf: 'RUN', offset: -1, mode: 'HIGH' })).toEqual({ kind: 'HIGHEST', n: 20, tf: 'RUN', offset: -1 });
    [{ kind: 'HIGHEST', n: 20, tf: 'RUN', offset: -1 }, { kind: 'LOWEST', n: 10, tf: 'DAY', offset: 0, mode: 'CLOSE' }]
      .forEach((dto) => expect(toOperand(fromOperand(dto))).toEqual(dto));
  });

  it('code caption', () => {
    expect(operandCaption(lo())).toBe('WEEK LOWEST(3)[−1]');
    expect(operandCaption({ kind: 'HIGHEST', n: 20, tf: 'DAY', offset: -1, mode: 'CLOSE' })).toBe('DAY HIGHEST(20, CLOSE)[−1]');
  });
});

describe('display phrase (D7)', () => {
  it('offset 0 / −1 / −k, field words', () => {
    expect(operandText(lo({ offset: 0 }), { mode: EDITOR_MODE })).toBe('the lowest low of the last 3 weeks');
    expect(operandText(lo(), { mode: EDITOR_MODE })).toBe('the lowest low of the 3 weeks before');
    expect(operandText(lo({ offset: -2 }), { mode: EDITOR_MODE })).toBe('the lowest low of 3 weeks, ending 2 weeks back');
    expect(operandText({ kind: 'HIGHEST', n: 20, tf: 'RUN', offset: -1 }, { mode: EDITOR_MODE })).toBe('the highest high of the 20 bars before');
    expect(operandText({ kind: 'HIGHEST', n: 20, tf: 'RUN', offset: 0, mode: 'CLOSE' }, { mode: EDITOR_MODE })).toBe('the highest close of the last 20 bars');
  });

  it('bars for RUN and the run\'s own TF; the TF plural otherwise, never a trailing "(week)"', () => {
    const day = { kind: 'LOWEST', n: 10, tf: 'DAY', offset: -1 };
    expect(operandText(day, { mode: runMode('DAY') })).toBe('the lowest low of the 10 bars before');
    expect(operandText(day, { mode: runMode('WEEK') })).toBe('the lowest low of the 10 days before');
    expect(operandText(day, { mode: EDITOR_MODE })).toBe('the lowest low of the 10 days before');
    expect(operandText(day, { mode: SCREENER_MODE })).toBe('the lowest low of the 10 days before');
    expect(operandText(lo(), { mode: runMode('DAY') })).toBe('the lowest low of the 3 weeks before');
  });

  it('singular on a count of 1 (backend DisplayLabels.plural)', () => {
    expect(operandText(lo({ n: 1, offset: 0 }), { mode: EDITOR_MODE })).toBe('the lowest low of the last 1 week');
    expect(operandText({ kind: 'HIGHEST', n: 1, tf: 'RUN', offset: -1 }, { mode: EDITOR_MODE })).toBe('the highest high of the 1 bar before');
  });

  it('inside a position operand', () => {
    expect(operandText({ kind: 'AT_ENTRY', x: lo() }, { mode: EDITOR_MODE })).toBe('the lowest low of the 3 weeks before entry');
    expect(operandText({ kind: 'AT_ENTRY', x: lo({ offset: 0 }) }, { mode: EDITOR_MODE })).toBe('the lowest low of the last 3 weeks at entry');
  });

  it('an unknown field shows the code caption', () => {
    expect(operandText(lo({ mode: 'OPEN' }), { mode: EDITOR_MODE })).toMatch(/\(not in this version\)$/);
  });
});

describe('Indicators Chart', () => {
  const item = (kind, params) => ({ id: 'h', kind, params, color: '#000', hidden: false });

  it('spec HIGHEST:20:CLOSE, default field omitted; label; default params; price pane', () => {
    expect(specParam(specOf(item('HIGHEST', { n: 20, mode: 'CLOSE' }), HIGHEST))).toBe('HIGHEST:20:CLOSE');
    expect(specParam(specOf(item('HIGHEST', { n: 20, mode: 'HIGH' }), HIGHEST))).toBe('HIGHEST:20');
    expect(specParam(specOf(item('LOWEST', { n: 10 }), LOWEST))).toBe('LOWEST:10');
    expect(itemLabel(item('HIGHEST', { n: 20, mode: 'CLOSE' }), HIGHEST)).toBe('Highest(20, CLOSE)');
    expect(itemLabel(item('LOWEST', { n: 10, mode: 'LOW' }), LOWEST)).toBe('Lowest(10)');
    expect(defaultParams(LOWEST)).toEqual({ n: 10, mode: 'LOW' });
    expect(paneKeyOf(descriptorOf('HIGHEST'))).toBe('price');
  });
});
