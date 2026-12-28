// Yield intervals (screener architect_yield_2y_v1.md §7, designer_yield_2y_v1.md §4, §5): the requests, the shading of both
// charts, the tooltip, the chip and the result tab Intervals.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIntervalLayer, RIBBON_PX } from '../../components/charts/workspace/layers/intervalLayer';
import { toBarTime } from '../../components/charts/workspace/bars';
import IndicatorChips from '../../components/indicatorsChart/IndicatorChips';
import { sanitizeItems } from '../../components/indicatorsChart/indicatorSet';
import { intervalsChipState } from '../../components/indicatorsChart/useIntervalsOverlay';
import ChartTooltip from '../../components/charts/ChartTooltip';
import IntervalLayerControl from '../../components/intervals/IntervalLayerControl';
import IntervalResults from '../../components/intervals/IntervalResults';
import { notesOf, verdictOf } from '../../components/intervals/intervalNotes';
import StrategyResults from '../../components/StrategyResults';
import { missingRatesOf } from '../../components/common/rateLoad';
import { fetchIntervals, fetchIntervalSlope } from '../../api/intervalApi';
import { submitStrategies } from '../../api/strategyApi';
import { drawIntervalShading, INTERVAL_RIBBON_PX, DATE_AXIS_BAND, plotDateRange } from '../../utils/ChartDrawingUtils';
import {
  intervalAtBar, loadShadingOn, missingWarnings, readIntervals, settingsText, toneColor, toneFill,
} from '../../utils/intervals';

vi.mock('../../theme/theme', async (original) => ({ ...(await original()), resolveColor: (c) => c }));

const row = (side, patch) => ({
  side, bars: 0, intervals: 0, pnl: 0, pnlPercent: 0, maxDrawdown: 0, maxDrawdownPercent: 0, buyHoldPnl: 0,
  buyHoldPnlPercent: 0, closedTrades: 0, winners: 0, tradePnl: 0, averageTrade: 0, ...patch,
});
const RISING = row('RISING', { bars: 892, intervals: 19, pnl: 12.4, pnlPercent: 3.7, maxDrawdown: -21.3, maxDrawdownPercent: -5.9,
  buyHoldPnl: 30.1, buyHoldPnlPercent: 9, closedTrades: 18, winners: 8, tradePnl: 9.9, averageTrade: 0.55 });
const FALLING = row('FALLING', { bars: 858, intervals: 20, pnl: 48.1, pnlPercent: 14.4, maxDrawdown: -14.8, maxDrawdownPercent: -4.1,
  buyHoldPnl: 95.2, buyHoldPnlPercent: 28.5, closedTrades: 21, winners: 12, tradePnl: 50.6, averageTrade: 2.41 });
const ALL = row('ALL', { bars: 1750, intervals: 39, pnl: 60.5, pnlPercent: 18.1, maxDrawdown: -24.1, maxDrawdownPercent: -6.6,
  buyHoldPnl: 125.3, buyHoldPnlPercent: 37.5, closedTrades: 39, winners: 20, tradePnl: 60.5, averageTrade: 1.55 });
const RAW = {
  source: 'US2Y', settings: { n: 20, band: 0.005 }, minTrades: 30,
  sides: [{ code: 'RISING', label: 'Yields rising' }, { code: 'FALLING', label: 'Yields falling' }],
  list: [
    { side: 'RISING', fromBar: 1, toBar: 2, since: '2026-12-02', valueDate: '2026-12-01', value: 0.0062 },
    { side: 'FALLING', fromBar: 4, toBar: 5, since: '2026-12-15', valueDate: '2026-12-14', value: -0.0055 },
  ],
  unknown: [{ fromBar: 3, toBar: 3, reason: 'RATE_MISSING', missingDate: '2026-12-10' }],
  results: [RISING, FALLING, ALL],
};
const IV = readIntervals(RAW);
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const RERUN = { key: 'r1', againLabel: 'Run again', onAgain: () => {}, disabled: false };

describe('requests', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('a run asks for the intervals of a US ticker only', async () => {
    const fetch = answer({});
    await submitStrategies({ ticker: 'SPY' });
    await submitStrategies({ ticker: 'SBER_MOEX' });
    expect(fetch.mock.calls.map((c) => c[0].split('?')[1])).toEqual(['chart=compact&intervals=US2Y', 'chart=compact']);
  });

  it('the chart asks for whole days', async () => {
    const fetch = answer(RAW);
    expect(await fetchIntervals('SPY', 'DAY', '2026-01-01', '2026-12-24')).toEqual(RAW);
    const url = new URL(fetch.mock.calls[0][0], 'http://x');
    expect(url.pathname).toBe('/api/intervals');
    expect(Object.fromEntries(url.searchParams)).toEqual(
      { source: 'US2Y', ticker: 'SPY', timeframe: 'DAY', from: '2026-01-01T00:00:00', to: '2026-12-24T23:59:59' });
  });

  it('the slope of a bar comes with the day of its yield', async () => {
    const dates = ['2026-12-22T09:00:00', '2026-12-23T09:00:00', '2026-12-24T09:00:00'];
    const fetch = answer({ dates, indicators: [{ values: [null, 0.0091, 0.0096], valueDates: [[1, '2026-12-22'], [2, '2026-12-23']] }] });
    const at = await fetchIntervalSlope('SPY', 'DAY', dates[0], dates[2], 20, { barCount: 3 });
    expect(new URL(fetch.mock.calls[0][0], 'http://x').searchParams.get('ind')).toBe('US2Y_SLP:20');
    expect(dates.map((d) => at(toBarTime(d)))).toEqual([null, { value: 0.0091, date: '2026-12-22' }, { value: 0.0096, date: '2026-12-23' }]);
    expect(at(1)).toBeNull();
  });
});

describe('the block', () => {
  it('no block, a block of a refused market', () => {
    expect(readIntervals(undefined)).toBeNull();
    expect(readIntervals({ issue: 'SERIES_MARKET' })).toMatchObject({ sides: [], runs: [], unknown: [], results: null });
  });

  it('settings and the tooltip: side, since, slope; the reason of an unknown side; nothing outside', () => {
    expect(settingsText(IV)).toBe('SMA 20 days · band 0.005');
    expect(intervalAtBar(IV, 2, { timeframe: 'DAY', slope: { value: 0.0096, date: '2026-12-23' } })).toEqual(
      { label: 'Yields rising', value: 'since 2026-12-02', tone: 'rising', note: 'slope +0.0096 pp per day (yield of 2026-12-23)' });
    expect(intervalAtBar(IV, 5, { timeframe: 'DAY' })).toEqual({ label: 'Yields falling', value: 'since 2026-12-15', tone: 'falling',
      note: 'at the change: slope −0.0055 pp per day (yield of 2026-12-14)' });
    expect(intervalAtBar(IV, 3)).toEqual({ label: 'Yield side not known', note: 'US 2Y yield not loaded for 2026-12-10' });
    expect(intervalAtBar(readIntervals({ ...RAW, unknown: [{ fromBar: 0, toBar: 0, reason: 'INSUFFICIENT_HISTORY' }] }), 0).note)
      .toBe('too few values for the average');
    expect(intervalAtBar(readIntervals({ ...RAW, unknown: [{ fromBar: 0, toBar: 0, reason: 'DATA_GAP' }] }), 0).note).toBe('no value for this bar');
    expect(intervalAtBar(IV, 0)).toBeNull();
    expect(intervalAtBar(null, 0)).toBeNull();
  });

  it('missing days are what Load rates loads', () => {
    expect(missingRatesOf(missingWarnings(IV))).toEqual({ codes: ['US2Y'], lastMissing: '2026-12-10' });
    expect(missingWarnings(readIntervals({ ...RAW, unknown: [] }))).toEqual([]);
  });

  it('the shading is off when nothing is remembered', () => expect(loadShadingOn()).toBe(false));
});

const recorder = () => {
  const rects = [];
  const ctx = { fillStyle: null, save() {}, restore() {}, fillRect(...r) { rects.push([ctx.fillStyle, ...r]); } };
  return { ctx, rects };
};

describe('shading', () => {
  it('Indicators Chart: whole bars, every pane, the ribbon only in the price pane, plain where not known', () => {
    const { ctx: context, rects } = recorder();
    const panes = [0, 1].map(() => ({ prims: [], attachPrimitive(p) { this.prims.push(p); }, detachPrimitive(p) { this.prims = this.prims.filter((x) => x !== p); } }));
    const layer = createIntervalLayer();
    const times = [1, 2, 3, 4, 5, 6].map((d) => ({ time: d * 86400 }));
    layer.attach({
      candleData: () => times, subscribePanes: (cb) => { cb(panes); return () => {}; },
      chart: { timeScale: () => ({ getVisibleLogicalRange: () => null, logicalToCoordinate: (i) => 10 * i + 5 }) },
    });
    layer.update({ intervals: IV, timeframe: 'DAY', slopeAt: (t) => (t === 3 * 86400 ? { value: 0.01, date: '2026-12-03' } : null) });
    const draw = (pane) => pane.prims.forEach((p) => p.paneViews()[0].renderer().draw({
      useMediaCoordinateSpace: (f) => f({ context, mediaSize: { width: 60, height: 100 } }) }));
    draw(panes[0]);
    expect(rects).toEqual([
      [toneFill('rising'), 10, 0, 20, 100], [toneColor('rising'), 10, 100 - RIBBON_PX, 20, RIBBON_PX],
      [toneFill('falling'), 40, 0, 20, 100], [toneColor('falling'), 40, 100 - RIBBON_PX, 20, RIBBON_PX],
    ]);
    rects.length = 0;
    draw(panes[1]);
    expect(rects.map((r) => r[0])).toEqual([toneFill('rising'), toneFill('falling')]);
    expect(layer.tooltipRows(2)).toEqual([{ label: 'Yields rising', value: 'since 2026-12-02', color: toneColor('rising'),
      note: 'slope +0.0100 pp per day (yield of 2026-12-03)' }]);
    expect(layer.tooltipRows(3)[0].label).toBe('Yield side not known');
    expect(layer.tooltipRows(0)).toEqual([]);
    layer.detach();
    expect(panes.every((p) => p.prims.length === 0)).toBe(true);
  });

  it('result chart: from the left edge of the first bar, across a weekend, the ribbon above the dates', () => {
    const times = ['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'].map((d) => Date.parse(`${d}T09:00:00Z`));
    const range = plotDateRange([new Date(times[0]), new Date(times[3])], times);
    const { ctx, rects } = recorder();
    const spans = [{ startMs: times[1], endMs: times[2], fill: 'F', ribbon: 'R' }];
    drawIntervalShading(ctx, spans, range, 400, 200, { ribbon: true });
    expect(rects.map(([c, ...r]) => [c, ...r.map(Math.round)])).toEqual([
      ['F', 100, 0, 200, 200], ['R', 100, 200 - DATE_AXIS_BAND - INTERVAL_RIBBON_PX, 200, INTERVAL_RIBBON_PX]]);
    rects.length = 0;
    drawIntervalShading(ctx, null, range, 400, 200);
    expect(rects).toEqual([]);
  });

  it('result chart: the tooltip has the line only while the shading is on', () => {
    const tip = { kind: 'price', position: { x: 0, y: 0 }, signals: [], indicators: [],
      price: { date: new Date(0), open: 1, high: 1, low: 1, close: 1, volume: 1 } };
    expect(render(ChartTooltip, { tooltipData: tip })).not.toContain('tooltip-interval');
    expect(textOf(render(ChartTooltip, { tooltipData: { ...tip, interval: intervalAtBar(IV, 1, { timeframe: 'DAY' }) } })))
      .toContain('Yields rising since 2026-12-02');
  });
});

describe('Indicators Chart: chip, saved set', () => {
  const chip = (state, ticker = 'SPY') => intervalsChipState({ intervals: null, loading: false, error: null, reload: () => {}, ...state }, ticker);

  it('states of the chip', () => {
    expect(chip({})).toMatchObject({ state: 'ok', message: null, swatches: [toneColor('rising'), toneColor('falling')] });
    expect(chip({ loading: true }).state).toBe('loading');
    expect(chip({ intervals: IV })).toMatchObject({ state: 'stale', sub: 'SMA 20 days · band 0.005',
      message: 'US 2Y yield not loaded for 2026-12-10', load: { codes: ['US2Y'], lastMissing: '2026-12-10' } });
    expect(chip({ intervals: readIntervals({ ...RAW, unknown: [] }) })).toMatchObject({ state: 'ok' });
    expect(chip({ intervals: readIntervals({ ...RAW, list: [] }) })).toMatchObject({ state: 'inactive', message: 'No yield data for this period' });
    expect(chip({ error: 'boom' })).toMatchObject({ state: 'error', message: 'boom', onRetry: expect.any(Function) });
    expect(chip({}, 'SBER_MOEX')).toMatchObject({ state: 'inactive', message: 'US tickers only' });
  });

  it('the chip has nothing to edit; one item per set', () => {
    const item = { id: 'a', kind: 'YIELD_INTERVALS', params: {}, hidden: false };
    const html = render(IndicatorChips, { chips: [{ item, label: 'Yield intervals', color: null, ...chip({ error: 'boom' }) }] });
    expect(html).toContain('ic-chip-hide');
    expect(html).toContain('ic-chip-retry');
    expect(html).not.toContain('ic-chip-edit');
    expect(sanitizeItems([item, { ...item, id: 'b' }], []).items).toEqual([item]);
  });

});

describe('toolbar row of a result', () => {
  it('legend, settings without a way to change them; Load rates when nothing is known', () => {
    const html = render(IntervalLayerControl, { intervals: IV, on: false, onToggle: () => {}, rerun: RERUN });
    expect(textOf(html)).toMatch(/Yield intervals .* Yields rising Yields falling SMA 20 days · band 0\.005/);
    expect(html).not.toContain('Change');
    expect(html).not.toContain('checked=""');
    const empty = readIntervals({ ...RAW, list: [] });
    expect(textOf(render(IntervalLayerControl, { intervals: empty, on: true, onToggle: () => {}, rerun: RERUN })))
      .toMatch(/No yield data for this period .*Load rates/);
    expect(render(IntervalLayerControl, { intervals: null, on: true, onToggle: () => {}, rerun: RERUN })).toBe('');
  });
});

describe('tab Intervals', () => {
  const tab = (patch = {}, props = {}) => textOf(render(IntervalResults, { intervals: readIntervals({ ...RAW, unknown: [], ...patch }), rerun: RERUN, ...props }));

  it('the numbers of the server by side and for the whole run', () => {
    const t = tab();
    [
      'Share of time 51 % 49 % 100 %', 'Intervals 19 20 39',
      'P&L +12.40 (+3.7%) +48.10 (+14.4%) +60.50 (+18.1%)',
      'Max drawdown -21.30 (-5.9%) -14.80 (-4.1%) -24.10 (-6.6%)',
      'Buy & Hold P&L +30.10 (+9.0%) +95.20 (+28.5%) +125.30 (+37.5%)',
      'Closed trades 18 21 39', 'Win rate 44 % 57 % 51 %', 'P&L +9.90 +50.60 +60.50', 'Average trade +0.55 +2.41 +1.55',
      'Too few trades to judge: 18 opened while yields were rising, 21 while falling. At least 30 on each side are needed.',
    ].forEach((s) => expect(t).toContain(s));
    expect(t).not.toMatch(/better|Not known|Change…|long leg/);
  });

  it('few trades mute the average and the win rate of that side only', () => {
    const html = render(IntervalResults, { intervals: readIntervals({ ...RAW, results: [RISING, { ...FALLING, closedTrades: 30 }, ALL] }) });
    expect(html.match(/opacity-50/g)).toHaveLength(2);
    expect(verdictOf(readIntervals({ ...RAW, results: [{ ...RISING, closedTrades: 30 }, { ...FALLING, closedTrades: 30 }, ALL] })))
      .toMatchObject({ few: false, text: expect.stringMatching(/not a proof/) });
  });

  it('bars without a side: a column, the reason and Load rates', () => {
    const t = tab({ unknown: RAW.unknown, results: [RISING, FALLING, row('UNKNOWN', { bars: 4 }), ALL] });
    expect(t).toContain('Yields falling Not known Whole run');
    expect(t).toContain('4 of 1,750 bars have no known side (US 2Y yield not loaded for 2026-12-10).');
    expect(t).toContain('Load rates');
  });

  it('no trades, one side only, an open position, the short leg, Optimize', () => {
    const none = { closedTrades: 0, winners: 0, tradePnl: 0, averageTrade: 0 };
    const t = tab({ results: [{ ...ALL, ...none, side: 'RISING' }, row('FALLING'), { ...ALL, ...none }] });
    expect(t).toContain('Closed trades — — —');
    expect(t).toContain('Buy & Hold P&L +125.30 (+37.5%) — +125.30 (+37.5%)');
    expect(t).toContain('Yields were rising during the whole run.');
    expect(t).toContain('The strategy made no trades.');
    expect(t).not.toContain('Too few');
    expect(notesOf(readIntervals({ ...RAW, unknown: [], openPosition: { side: 'FALLING', pnl: 4.2 } })))
      .toEqual(['1 open position, opened while yields were falling: +4.20 (not in the trade rows).']);
    expect(tab({}, { longOnly: false })).toContain('Time (long leg)');
    expect(tab({}, { optimize: true })).toContain('Best result only. It was chosen on the whole period, so this is not a test of the split.');
  });

  it('a failed calculation: its message in the tab and in the row, not "no yield data"', () => {
    const failed = readIntervals({ source: 'US2Y', settings: RAW.settings, sides: RAW.sides, minTrades: 30, list: [], unknown: [],
      issue: { code: 'INTERNAL', message: 'The intervals could not be calculated.' } });
    expect(textOf(render(IntervalResults, { intervals: failed }))).toContain('No results by side. The intervals could not be calculated.');
    const control = textOf(render(IntervalLayerControl, { intervals: failed, on: true, onToggle: () => {}, rerun: RERUN }));
    expect(control).toContain('The intervals could not be calculated.');
    expect(control).not.toContain('No yield data');
  });

  it('a side without closed trades comes without an average', () => {
    const { averageTrade, ...noTrades } = row('RISING', { bars: 5 });
    expect(averageTrade).toBe(0);
    expect(tab({ results: [noTrades, FALLING, ALL] })).toContain('Average trade — +2.41 +1.55');
  });

  it('a result without the block', () => {
    expect(textOf(render(IntervalResults, { intervals: null }))).toContain('Run the backtest again to see the results by side.');
  });

  it('is there for US tickers only, after Trades', () => {
    const tabs = (ticker) => [...render(StrategyResults, { results: { ticker, intervals: RAW }, mode: 'backtest', fileContext: {} })
      .matchAll(/<button[^>]*chart-view-tab[^>]*>([^<]*)/g)].map((m) => m[1]);
    expect(tabs('SPY')).toEqual(['Summary', 'Performance', 'Trades', 'Intervals']);
    expect(tabs('SBER_MOEX')).toEqual(['Summary', 'Performance', 'Trades']);
  });
});
