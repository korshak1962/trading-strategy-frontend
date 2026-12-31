// Numbers of an indicator in the run form, drawn from the server's description (meta.indicatorTree). The second
// indicator of the tree does not exist: a new one must work without form code.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromConstructedDTO } from '../../api/constructedApi';
import { formatStrategyConfig } from '../../api/strategyApi';
import StrategyConfig from '../../components/StrategyConfig';
import { withDefaultRanges } from '../../components/screening/screeningFormat';
import { groupThresholds } from '../../components/strategyConstructor/constructedFormat';
import IndicatorParamField from '../../components/strategyConstructor/IndicatorParamField';
import {
  commitIndicatorParam, conditionNumbersText, indicatorParamLabel, indicatorParamProblem, indicatorSpecs, rememberIndicatorTree, searchedText,
  withIndicatorFields,
} from '../../components/strategyConstructor/indicatorParams';
import { refusedParam } from '../../components/strategyConstructor/runMinWidth';
import { getParamDescription } from '../../utils/paramDescriptions';
import { withParamValue } from '../../utils/paramRange';

const spec = (path, label, over = {}) => ({
  path, label, help: `Help of ${label}.`, unit: 'BARS', whole: true, min: 0, minExclusive: false, max: 500, step: 5, start: null,
  optional: false, scope: 'STRATEGY', cost: 'READ', ...over,
});
const COVERAGE = 'CHANNEL.coverage';
const LENGTH = 'CHANNEL.minLength';
const AGE = 'CHANNEL.minAge';
const TREE = [
  { name: 'CHANNEL',
    params: [
      spec(COVERAGE, 'Coverage, %', { unit: 'PERCENT', whole: false, min: 50, minExclusive: true, max: 100, step: 1, start: 95, cost: 'WHOLE' }),
      spec(LENGTH, 'Min channel length, bars', { min: 2, max: 1000, step: 1, start: 5, cost: 'WHOLE' }),
      spec(AGE, 'Min age, bars', { optional: true }),
    ],
    children: [{ name: 'CH_LINE', role: 'line', params: [spec('CHANNEL.line.position', 'Position', { scope: 'CONDITION' })], children: [] }] },
  { name: 'NEW', params: [], children: [{ name: 'PART', role: 'part', params: [spec('NEW.part.size', 'Size, bars')], children: [] }] },
];
const KEY = 'Constructed:3@2';
const fixed = (paramName, value, step = 1) => ({ paramName, value, min: value, max: value, step });
const range = (paramName, value, min, max) => ({ paramName, value, min, max, step: 1 });
const PARAMS = { [AGE]: fixed(AGE, 0, 5), [COVERAGE]: fixed(COVERAGE, 95), 'channelConfirm.bars': fixed('channelConfirm.bars', 7) };
const DTO = { key: KEY, params: Object.values(PARAMS), conditionIndicatorParams: { [LENGTH]: [5, 10], [AGE]: [0] } };
const form = (mode, params = PARAMS, refused = null) => renderToStaticMarkup(createElement(StrategyConfig, {
  selectedStrategies: { [KEY]: params }, onRemoveStrategy: () => {}, onUpdateParam: () => {}, onReplaceParams: () => {},
  mode, timeFrame: 'DAY', ticker: 'SPY', refused,
}));
const field = (name, param, optimize = false) => renderToStaticMarkup(createElement(IndicatorParamField, {
  name, param, dto: DTO, optimize, onCommit: () => {},
}));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  rememberIndicatorTree({ indicatorTree: TREE });
});

describe('the description', () => {
  it('strategy-wide numbers of every indicator and part, labels and help from the server', () => {
    expect(indicatorSpecs(TREE).map((s) => s.path)).toEqual([COVERAGE, LENGTH, AGE, 'NEW.part.size']);
    expect(indicatorParamLabel(COVERAGE)).toBe('Coverage, %');
    expect(getParamDescription(KEY, 'NEW.part.size')).toContain('Help of Size, bars.');
    expect(getParamDescription(KEY, COVERAGE)).toContain('its own long calculation');
    expect(getParamDescription(KEY, AGE)).not.toContain('its own long calculation');
  });

  it('a server without it: no fields, nothing added to a run', () => {
    rememberIndicatorTree({});
    expect(withIndicatorFields({}, DTO)).toEqual({});
    expect(indicatorParamLabel(COVERAGE)).toBeNull();
    expect(form('backtest', { 'channelConfirm.bars': PARAMS['channelConfirm.bars'] })).not.toContain('Coverage');
  });
});

describe('the form', () => {
  it('Backtest: one box each, after the confirmation, in the order of the description', () => {
    expect(groupThresholds(PARAMS)).toHaveLength(1);
    expect(groupThresholds(PARAMS)[0].entries.map(([n]) => n)).toEqual(['channelConfirm.bars', COVERAGE, AGE]);
    const h = form('backtest', { ...PARAMS, 'NEW.part.size': fixed('NEW.part.size', 3) });
    ['Coverage, %', 'Min age, bars', 'Size, bars'].forEach((label) => expect(h).toContain(`aria-label="${label}"`));
  });

  it('Optimize: fixed by default, a range stands outside the fixed thresholds', () => {
    expect(form('optimize')).toContain('fixed thresholds (3)');
    const h = form('optimize', { ...PARAMS, [COVERAGE]: range(COVERAGE, 95, 80, 95) });
    expect(h).toContain('fixed thresholds (2)');
    expect(h).toContain('aria-label="Coverage, %, Min"');
  });

  it('a refused number is found and marked', () => {
    const refused = refusedParam({ path: COVERAGE, text: 'Backtest failed: NO' }, { [KEY]: PARAMS });
    expect(refused).toEqual({ strategyName: KEY, paramName: COVERAGE, text: 'NO' });
    const h = form('optimize', PARAMS, refused);
    expect(h.slice(h.indexOf('data-testid="fixed-thresholds-list"'))).toContain('NO</div>');
  });

  it('different numbers in the conditions: an empty box that is not sent', () => {
    const shown = withIndicatorFields(PARAMS, DTO);
    expect(shown[LENGTH].value).toBeNull();
    expect(field(LENGTH, shown[LENGTH])).toContain('5 bars and 10 bars, set in each condition. A number here is used for all of them.');
    expect(conditionNumbersText(LENGTH, fixed(LENGTH, 8), DTO)).toContain('clear the box to return to them');
    expect(conditionNumbersText(AGE, PARAMS[AGE], DTO)).toBe('');
    expect(fromConstructedDTO({ id: 3, version: 2, conditionIndicatorParams: DTO.conditionIndicatorParams }).conditionIndicatorParams[LENGTH]).toEqual([5, 10]);
    const day = new Date(2024, 0, 2);
    expect(formatStrategyConfig('SPY', 'DAY', day, day, { [KEY]: PARAMS }).strategyNameToParams[KEY]).toEqual(PARAMS);
  });

  it('a strategy without these numbers gets no field', () => {
    expect(withIndicatorFields({}, { key: KEY, params: [] })).toEqual({});
  });
});

describe('typing', () => {
  const commit = (params, name, f, x) => commitIndicatorParam(params, DTO, name, f, x, 'DAY');
  it('a fixed number is one number, a range stays', () => {
    expect(commit(PARAMS, COVERAGE, 'value', 90)[COVERAGE]).toMatchObject({ value: 90, min: 90, max: 90 });
    expect(commit(PARAMS, COVERAGE, 'min', 80)[COVERAGE]).toMatchObject({ value: 95, min: 80, max: 95 });
    expect(commit({ [COVERAGE]: range(COVERAGE, 95, 80, 95) }, COVERAGE, 'value', 90)[COVERAGE]).toMatchObject({ value: 90, min: 80, max: 95 });
  });
  it('an empty box: the first number fixes it; a step alone sends nothing', () => {
    expect(commit(PARAMS, LENGTH, 'min', 8)[LENGTH]).toEqual({ paramName: LENGTH, value: 8, min: 8, max: 8, step: 1, timeframe: 'DAY' });
    expect(commit(PARAMS, LENGTH, 'step', 2)).toBe(PARAMS);
  });
  it('a cleared box: back to the strategy\'s number, or to those of the conditions', () => {
    expect(commit({ ...PARAMS, [AGE]: range(AGE, 30, 0, 60) }, AGE, 'min', null)[AGE]).toMatchObject({ value: 0, min: 0, max: 0 });
    expect(commit({ ...PARAMS, [LENGTH]: fixed(LENGTH, 8) }, LENGTH, 'value', null)).toEqual(PARAMS);
  });
  it('wrong numbers are named with the limits of the description', () => {
    expect(indicatorParamProblem(COVERAGE, fixed(COVERAGE, 50), 'backtest')).toBe('Coverage must be above 50 and at most 100 %.');
    expect(indicatorParamProblem(AGE, fixed(AGE, 1.5), 'optimize')).toBe('Min age must be a whole number from 0 to 500 bars.');
    expect(indicatorParamProblem(COVERAGE, range(COVERAGE, 95, 97, 95), 'optimize')).toBe('Coverage: Min must not be above Max.');
    expect(indicatorParamProblem(COVERAGE, range(COVERAGE, 40, 80, 95), 'optimize')).toBeNull();
    expect(searchedText([COVERAGE, AGE])).toContain('Coverage, Min age were searched.');
  });
});

it('any strategy: a new Value moves Min and Max of a fixed parameter, never a range', () => {
  const p = fixed('CoveragePct', 0.95, 0.01);
  expect(withParamValue(p, 0.9)).toEqual({ ...p, value: 0.9, min: 0.9, max: 0.9 });
  expect(withParamValue({ ...p, min: 0.8 }, 0.9)).toEqual({ ...p, value: 0.9, min: 0.8 });
  expect(withParamValue({ value: 1, min: null, max: null }, 2)).toEqual({ value: 2, min: null, max: null });
  // "Revert to defaults" keeps it too
  const reverted = withDefaultRanges({ S: { CoveragePct: { ...p, value: 0.9, min: 0.8, max: 0.99 } } }, [{ name: 'S', parameters: [p] }]);
  expect(reverted.S.CoveragePct).toMatchObject({ value: 0.9, min: 0.9, max: 0.9 });
});
