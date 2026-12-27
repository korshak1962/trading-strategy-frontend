// Yield 2Y, fix round 1: runs that show no intervals do not ask for them, "Load rates" after Optimize does not repeat
// the search without need, and the Russian series follow their switch without a page reload.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { submitStrategies } from '../../api/strategyApi';
import { LoadRatesView } from '../../components/common/LoadRates';
import { nextDisplaySeries } from '../../components/indicatorsChart/rateSeries';
import { JOB_GONE_TEXT, optimizeRerun, reloadIntervals } from '../../hooks/useOptimizeRerun';
import { hasRateOperand, runReadsYield } from '../../utils/yieldReads';
import stabilityView from '../../components/stability/ChannelStabilityView.jsx?raw';
import chartTab from '../../components/indicatorsChart/IndicatorsChartTab.jsx?raw';
import addMenu from '../../components/indicatorsChart/AddIndicatorMenu.jsx?raw';

afterEach(() => vi.unstubAllGlobals());
const answer = (body, status = 200) => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

describe('Backtests of the parameter stability levels', () => {
  it('do not ask for intervals', async () => {
    const fetch = answer({});
    await submitStrategies({ ticker: 'SPY' }, { intervals: false });
    expect(fetch.mock.calls[0][0]).toBe('/api/strategy/submitStrategies?chart=compact');
    expect(stabilityView).toMatch(/submitStrategies\(.*, \{ intervals: false \}\)/);
  });
});

const compare = (left, right) => [{ id: 1, conditions: [{ id: 1, condition: { type: 'COMPARE', left, op: 'GT', right } }] }];
const CLOSE = { kind: 'PRICE', field: 'CLOSE' };
const SMA = { kind: 'SMA', n: 50 };

describe('does a run read the yield', () => {
  const config = (...keys) => ({ strategyNameToParams: Object.fromEntries(keys.map((k) => [k, {}])) });

  it('looks at both sides, the margin and operands inside operands', () => {
    expect(hasRateOperand(compare(CLOSE, SMA))).toBe(false);
    expect(hasRateOperand(compare({ kind: 'US2Y_SLP', n: 20 }, { kind: 'CONST', value: 0 }))).toBe(true);
    expect(hasRateOperand(compare(CLOSE, { ...SMA, margin: { k: 1, of: { kind: 'US2Y' } } }))).toBe(true);
    expect(hasRateOperand(compare(CLOSE, { kind: 'AT_ENTRY', x: { kind: 'US2Y_SMA', n: 20 } }))).toBe(true);
  });

  it('one of several strategies is enough; built-in ones never read it', async () => {
    const load = vi.fn(async (id) => ({ rules: compare(id === 7 ? { kind: 'US2Y' } : CLOSE, SMA) }));
    expect(await runReadsYield(config('TiltStrategy'), load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(await runReadsYield(config('TiltStrategy', 'Constructed:5@2'), load)).toBe(false);
    expect(load).toHaveBeenCalledWith(5, 2);
    expect(await runReadsYield(config('Constructed:5@2', 'Constructed:7@1'), load)).toBe(true);
  });

  it('an unknown request or a strategy that cannot be read counts as reading it', async () => {
    expect(await runReadsYield(null, vi.fn())).toBe(true);
    expect(await runReadsYield(config(), vi.fn())).toBe(true);
    expect(await runReadsYield(config('Constructed:5@2'), async () => { throw new Error('x'); })).toBe(true);
    expect(await runReadsYield(config('Constructed:5@2'), async () => null)).toBe(true);
  });
});

describe('Load rates after Optimize', () => {
  const runAgain = { againLabel: 'Run again', onAgain: vi.fn(), disabled: false };
  const onUpdate = vi.fn();

  it('reads the finished job again, not the grid', async () => {
    const fetch = answer({ ticker: 'SPY', intervals: { source: 'US2Y' } });
    expect(await reloadIntervals('j1', 'SPY')).toEqual({ intervals: { source: 'US2Y' } });
    expect(fetch.mock.calls).toEqual([['/api/strategy/optimize-jobs/j1/result?chart=compact&intervals=US2Y']]);
  });

  it('a job the server does not have, or whose result it released, is gone; another failure is told', async () => {
    answer({}, 404);
    expect(await reloadIntervals('j1', 'SPY')).toEqual({ gone: true });
    answer({ status: 'DONE', error: 'released' }, 409);
    expect(await reloadIntervals('j1', 'SPY')).toEqual({ gone: true });
    answer({ message: 'boom' }, 500);
    expect((await reloadIntervals('j1', 'SPY')).error).toContain('boom');
  });

  it('offers the update, the normal run for a strategy that reads the yield, and the normal run when the job is gone', () => {
    expect(optimizeRerun({ readsYield: false }, runAgain, onUpdate))
      .toEqual({ againLabel: 'Update results', onAgain: onUpdate, disabled: false, note: null });
    expect(optimizeRerun({ readsYield: false, busy: true }, runAgain, onUpdate).disabled).toBe(true);
    expect(optimizeRerun({ readsYield: false, error: 'boom' }, runAgain, onUpdate))
      .toMatchObject({ againLabel: 'Update results', note: 'Could not update the results: boom' });
    expect(optimizeRerun({ readsYield: true }, runAgain, onUpdate)).toEqual({ ...runAgain, note: null });
    expect(optimizeRerun({ readsYield: false, gone: true }, runAgain, onUpdate)).toEqual({ ...runAgain, note: JOB_GONE_TEXT });
  });

  it('the note stands beside the button', () => {
    const html = renderToStaticMarkup(createElement(LoadRatesView, { state: { phase: 'LOADED', text: 't' }, againLabel: 'Run again', note: 'gone' }));
    expect(html).toMatch(/role="alert"[^>]*>gone</);
    expect(html).toContain('Run again');
  });
});

describe('the Russian series on an open chart', () => {
  const FED = { name: 'FED_UPPER' };
  const RU = { name: 'RU2Y' };
  const KEY = { name: 'RU_KEY' };

  it('come and go with a newer meta; the same series keep the list', () => {
    const all = [FED, RU, KEY];
    expect(nextDisplaySeries(all, [FED])).toEqual({ series: [FED], changed: ['RU2Y', 'RU_KEY'] });
    expect(nextDisplaySeries([FED], all)).toEqual({ series: all, changed: ['RU2Y', 'RU_KEY'] });
    expect(nextDisplaySeries(all, [{ ...FED }, { ...RU }, { ...KEY }]).series).toBe(all);
    expect(nextDisplaySeries(null, [FED]).series).toEqual([FED]);
    expect(nextDisplaySeries(all, undefined)).toEqual({ series: all, changed: [] });
  });

  it('are asked for when the tab is shown again and when the menu opens', () => {
    expect(chartTab).toContain('onOpen={refreshDisplaySeries}');
    expect(chartTab).toContain('if (tabActive && !wasActive.current) refreshDisplaySeries();');
    expect(addMenu).toContain('if (!open) onOpen?.();');
  });
});
