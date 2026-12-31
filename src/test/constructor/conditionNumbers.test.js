// Numbers inside the conditions of a strategy version (stage 3). `CONTRACT` is what the server sends in the version
// answer; the form knows no name and no label of its own.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromConstructedDTO } from '../../api/constructedApi';
import StrategyConfig from '../../components/StrategyConfig';
import StrategyResults from '../../components/StrategyResults';
import { groupThresholds } from '../../components/strategyConstructor/constructedFormat';
import { commitIndicatorParam, withIndicatorFields, withoutFixedConditionNumbers } from '../../components/strategyConstructor/indicatorParams';
import { refusedParam } from '../../components/strategyConstructor/runMinWidth';
import { firstRangeProblem } from '../../components/strategyConstructor/runRanges';
import { strategyParamRows } from '../../components/universeScreener/strategyConditionFormat';

const versions = vi.hoisted(() => ({ current: {} }));
vi.mock('../../components/strategyConstructor/useConstructedVersions', () => ({ default: () => versions.current }));

const KEY = 'Constructed:63@4';
const LOWEST = 'R2.C1.right.x.n';
const K = 'R2.C2.right.k';
const BUFFER = 'R1.C1.levels.breakBuffer';
const DWELL = 'R1.C1.levels.maxDwellBars';
const TOLERANCE = 'R2.C1.tolerancePct';
const fixed = (paramName, value, step = 1) => ({ paramName, value, min: value, max: value, step });
const group = { key: 'R1.C1.levels', title: 'Levels settings · R1 · 1, R2 · 3' };
const CONTRACT = {
  id: 63, version: 4, name: 'S', rules: [{ id: 1, signalType: 'LongOpen', conditions: [] }, { id: 2, signalType: 'LongClose', conditions: [] }],
  params: [fixed(TOLERANCE, 0, 0.1), fixed(LOWEST, 10), fixed(K, 2, 0.5), fixed(BUFFER, 0.5, 0.05), fixed(DWELL, 3)],
  conditionNumbers: [
    { name: BUFFER, rule: 1, condition: 1, label: 'Break buffer', help: 'How far beyond the zone.', unit: 'ATR_MULTIPLE', whole: false, min: 0, minOpen: false, max: 5, group },
    { name: DWELL, rule: 1, condition: 1, label: 'Max bars in zone', help: '', unit: 'BARS', whole: true, min: 1, minOpen: false, max: 500, group },
    { name: LOWEST, rule: 2, condition: 1, label: 'R2 · 1 · Lowest at entry, length', help: 'How many bars.', unit: 'BARS', whole: true, min: 1, minOpen: false, max: 500 },
    { name: K, rule: 2, condition: 2, label: 'R2 · 2 · trailing stop, multiple', help: '', unit: 'ATR_MULTIPLE', whole: false, min: 0.5, minOpen: false, max: 5 },
  ],
};
const DTO = fromConstructedDTO(CONTRACT);
const PARAMS = Object.fromEntries(CONTRACT.params.map((p) => [p.paramName, p]));
const OLD_CASE = { [TOLERANCE]: PARAMS[TOLERANCE] };
const range = (name, min, max, step = 1) => ({ ...PARAMS, [name]: { ...PARAMS[name], min, max, step } });
const form = (mode, params = PARAMS, refused = null) => renderToStaticMarkup(createElement(StrategyConfig, {
  selectedStrategies: { [KEY]: params }, onRemoveStrategy: () => {}, onUpdateParam: () => {}, onReplaceParams: () => {},
  mode, timeFrame: 'DAY', ticker: 'SPY', refused,
}));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  versions.current = { [KEY]: DTO };
});

describe('numbers inside conditions', () => {
  it('a field under its rule after the known ones; the numbers of a Levels set in one closed group', () => {
    expect(groupThresholds(PARAMS, DTO).map((g) => [g.rule, g.entries.map(([n]) => n)])).toEqual([[1, [BUFFER, DWELL]], [2, [TOLERANCE, LOWEST, K]]]);
    const h = form('backtest');
    expect(h).toContain('>1 · Lowest at entry, length:</span>');
    expect(h).toContain('aria-label="R2 · 1 · Lowest at entry, length"');
    expect(h).toContain(`${group.title}</span>: as in the rules`);
    expect(h).not.toContain('Break buffer');
    expect(form('backtest', { ...PARAMS, [BUFFER]: fixed(BUFFER, 0.7) })).toContain(`${group.title}</span>: Break buffer 0.7 × ATR`);
    expect(form('optimize')).toContain('fixed thresholds (5)');
    expect(form('optimize', range(DWELL, 1, 5))).toContain(': Max bars in zone 1–5 bars');
  });

  it('without the description from the server the form is as before', () => {
    versions.current = { [KEY]: fromConstructedDTO({ ...CONTRACT, conditionNumbers: undefined }) };
    expect(versions.current[KEY]).not.toHaveProperty('conditionNumbers');
    expect(withIndicatorFields(OLD_CASE, versions.current[KEY])).toEqual(OLD_CASE);
    const h = form('backtest', OLD_CASE);
    expect(h).toContain('>1 · tolerance %:</span>');
    expect(h).not.toContain('indicator-numbers-group');
  });

  it('an older case or profile: the number of the condition, no message; a cleared box returns to it', () => {
    expect(withIndicatorFields(OLD_CASE, DTO)[LOWEST]).toMatchObject({ value: 10 });
    const typed = commitIndicatorParam(OLD_CASE, DTO, LOWEST, 'value', 20, 'DAY');
    expect(typed[LOWEST]).toMatchObject({ value: 20, min: 20, max: 20 });
    expect(commitIndicatorParam(typed, DTO, LOWEST, 'value', null, 'DAY')[LOWEST]).toMatchObject({ value: 10, min: 10, max: 10 });
    const missing = [`${KEY}.${LOWEST}`, `${KEY}.${TOLERANCE}`];
    expect(withoutFixedConditionNumbers(missing, { [KEY]: PARAMS }, { [KEY]: DTO })).toEqual([`${KEY}.${TOLERANCE}`]);
    expect(withoutFixedConditionNumbers(missing, { [KEY]: range(LOWEST, 5, 20) }, { [KEY]: DTO })).toEqual(missing);
  });

  it('a wrong range and the refusal of the server stand at the number', () => {
    const problem = (params) => firstRangeProblem({ [KEY]: params }, { [KEY]: DTO }, 'DAY')?.text ?? null;
    expect(problem(PARAMS)).toBeNull();
    expect(problem(range(LOWEST, 0, 20))).toBe('R2 · 1 · Lowest at entry, length must be a whole number from 1 to 500 bars.');
    expect(problem(range(BUFFER, 0, 9))).toBe('R1 · 1 · Break buffer must be from 0 to 5 × ATR.');
    const text = "The multiple can be optimized only when this trailing stop is the strategy's only exit.";
    const params = range(K, 1, 3);
    const refused = refusedParam({ path: K, reason: 'TRAIL_ATR_AXIS', text: `Optimization failed: ${text}` }, { [KEY]: params }, { [KEY]: DTO });
    expect(refused).toEqual({ strategyName: KEY, paramName: K, text });
    expect(form('optimize', params, refused)).toContain('is the strategy&#x27;s only exit.</div>');
  });

  it('Best Parameters and the Screener use the same labels', () => {
    const h = renderToStaticMarkup(createElement(StrategyResults, {
      mode: 'optimize', results: { ticker: 'SPY', paramsDTO: [{ ...PARAMS[BUFFER], strategy: KEY }, { ...PARAMS[LOWEST], strategy: KEY }] },
      constructed: { config: { strategyNameToParams: { [KEY]: PARAMS } }, availableStrategies: [] },
    }));
    expect(h).toContain('>R1 · 1 · Break buffer</td>');
    expect(h).toContain('>R2 · 1 · Lowest at entry, length</td>');
    expect(strategyParamRows([{ name: LOWEST, value: 10 }], {}, DTO)[0]).toMatchObject({ label: 'R2 · 1 · Lowest at entry, length', tooltip: 'How many bars.' });
  });
});
