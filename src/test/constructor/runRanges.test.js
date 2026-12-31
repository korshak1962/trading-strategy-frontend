// Optimize does not start with a wrong range (runRanges.js): Min above Max, no Step, a number outside its limits.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StrategyConfig from '../../components/StrategyConfig';
import { problemReducer } from '../../components/common/problemError';
import { withParamValues } from '../../components/stability/stabilityFormat';
import { rememberIndicatorTree } from '../../components/strategyConstructor/indicatorParams';
import { firstRangeProblem } from '../../components/strategyConstructor/runRanges';

const KEY = 'Constructed:3@2';
const COVERAGE = 'CHANNEL.coverage';
const p = (min, max, step = 1, value = min) => ({ value, min, max, step });
const problem = (name, param, key = KEY, versions = {}) => firstRangeProblem({ [key]: { [name]: param } }, versions, 'DAY');
const form = (selectedStrategies, refused = null, mode = 'optimize') => renderToStaticMarkup(createElement(StrategyConfig, {
  selectedStrategies, onRemoveStrategy: () => {}, onUpdateParam: () => {}, onReplaceParams: () => {}, mode, timeFrame: 'DAY', refused,
}));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  rememberIndicatorTree({ indicatorTree: [{ name: 'CHANNEL', children: [], params: [
    { path: COVERAGE, label: 'Coverage, %', unit: 'PERCENT', min: 50, minExclusive: true, max: 100, step: 1, scope: 'STRATEGY' }] }] });
});

describe('the range check of a run', () => {
  it.each([
    ['Length', 'Old', 'Length: '], ['$Gap', KEY, '$Gap: '], ['R1.C2.tolerancePct', KEY, ''], [COVERAGE, KEY, 'Coverage: '],
    ['channelConfirm.bars', KEY, 'Confirm bars: '], ['channelMinWidth.pct', KEY, 'Min channel width'],
  ])('%s: Min above Max and a Step of 0 stop it, a fixed number needs no Step', (name, key, label) => {
    const wrong = problem(name, p(70, 60), key);
    expect(wrong.field).toEqual({ strategyName: key, paramName: name });
    expect(wrong.text).toMatch(/must not be (above Max|below Min)/);
    expect(wrong.text).toContain(label);
    expect(problem(name, p(60, 70, 0), key).text).toContain('Step must be above 0.');
    expect(problem(name, p(60, 70, -1), key).text).toContain('Step must be above 0.');
    expect(problem(name, p(60, 60, 0), key)).toBeNull();
    expect(problem(name, p(60, 70, 1), key)).toBeNull();
  });

  it('numbers outside their limits stop it, also on an axis that carries the setting', () => {
    expect(problem(COVERAGE, p(40, 40)).text).toBe('Coverage must be above 50 and at most 100 %.');
    expect(problem('channelConfirm.bars', p(0, 0)).text).toContain('Confirm bars');
    expect(problem('channelMinWidth.pct', p(-1, -1)).text).toContain('Min and Max must be');
    const dto = { rules: [], channelConfirm: { bars: 7, widthAtr: 3, links: { bars: [{ sign: 1, axis: '$N' }] } } };
    expect(problem('$N', p(0, 5), KEY, { [KEY]: dto })?.text).toContain('Confirm bars');
  });

  it('numbers that are not there, and an empty form, are no problem', () => {
    expect(problem('Length', { value: 5, min: null, max: null, step: null }, 'Old')).toBeNull();
    expect(problem(COVERAGE, { value: null, min: null, max: null, step: 1 })).toBeNull();
    expect(firstRangeProblem({}, {}, 'DAY')).toBeNull();
  });
});

describe('the field', () => {
  it('any strategy: the red line stands at the parameter in Optimize only', () => {
    const params = { Old: { Length: p(9, 5) } };
    expect(form(params)).toContain('Length: Min must not be above Max.');
    expect(form(params)).toContain('aria-invalid="true"');
    expect(form(params, null, 'backtest')).not.toContain('Min must not');
    expect(form({ Old: { Length: p(5, 9) } })).not.toContain('aria-invalid');
  });

  it('a wrong fixed number opens the fixed thresholds', () => {
    const params = { [KEY]: { [COVERAGE]: p(40, 40) } };
    expect(form(params)).not.toContain('fixed-thresholds-list');
    const { text, field } = problemReducer(null, firstRangeProblem(params, {}, 'DAY'));
    const h = form(params, { ...field, text });
    expect(h.slice(h.indexOf('fixed-thresholds-list'))).toContain('Coverage must be above 50');
  });
});

it('applied values: a fixed parameter follows its value, a range stays', () => {
  expect(withParamValues({ S: { A: p(5, 5), B: p(1, 9), C: p(2, 2) } }, { S: { A: 7, B: 4 } }))
    .toEqual({ S: { A: p(7, 7), B: p(1, 9, 1, 4), C: p(2, 2) } });
});
