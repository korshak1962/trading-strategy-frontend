// src/api/intervalApi.js
//
// Yield intervals of a chart (screener architect_yield_2y_v1.md §7.3) and the slope behind them.
import { apiRequest, readJson } from './httpClient';
import { fmtDt } from './channelApi';
import { fetchIndicatorSeries, specKey } from './indicatorApi';
import { exchangeTsSeconds } from '../utils/dates';
import { dateAtBar } from '../components/charts/workspace/bars';
import { INTERVAL_SOURCE, SLOPE_KIND } from '../utils/intervals';

/** GET /api/intervals: the block `intervals` of a run without its `results` (utils/intervals.js readIntervals). */
export const fetchIntervals = async (ticker, timeframe, from, to, { signal } = {}) => {
  const q = new URLSearchParams({ source: INTERVAL_SOURCE, ticker, timeframe, from: fmtDt(from), to: fmtDt(to, true) });
  return readJson(await apiRequest(`/api/intervals?${q.toString()}`, { signal }, 'Yield intervals'));
};

/** The slope on every bar, for the tooltip: a function bar time (Unix s) -> `{value, date}` or null. */
export const fetchIntervalSlope = async (ticker, timeframe, from, to, n, { barCount, signal } = {}) => {
  const spec = { kind: SLOPE_KIND, n };
  const resp = await fetchIndicatorSeries(ticker, timeframe, from, to, [spec], { barCount, signal });
  const series = resp?.bySpec.get(specKey(spec));
  const barOf = new Map((resp?.dates || []).map((d, i) => [exchangeTsSeconds(d), i]));
  return (time) => {
    const bar = barOf.get(time);
    const value = bar === undefined ? null : series?.values?.[bar];
    return typeof value === 'number' ? { value, date: dateAtBar(series.valueDates, bar) } : null;
  };
};
