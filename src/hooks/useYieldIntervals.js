// src/hooks/useYieldIntervals.js
//
// Yield intervals of a finished run (Backtest, the best result of Optimize, Preview): the server's block read for the
// toolbar row, the shading and the tab **Intervals**. The shading is off until it is switched on.
import { useEffect, useMemo, useState } from 'react';
import { fetchIntervalSlope } from '../api/intervalApi';
import { hasIntervals, loadShadingOn, readIntervals, saveShadingOn } from '../utils/intervals';

/**
 * @param {Object|null} results StrategyResultDTO
 * @param {string|null} ticker the run's ticker
 * @param {string|null} timeframe the run's timeframe
 * @returns {{intervals: Object|null, on: boolean, setOn: (on: boolean) => void,
 *   shading: {intervals: Object, slopeAt: Function|null}|null}} `intervals` null: no US ticker, or a result without them
 */
export function useYieldIntervals(results, ticker, timeframe) {
  const intervals = useMemo(() => (hasIntervals(ticker) ? readIntervals(results?.intervals) : null), [results, ticker]);
  const [on, setOnState] = useState(loadShadingOn);
  const setOn = (value) => { setOnState(value); saveShadingOn(value); };

  // The slope of each bar is only for the tooltip: without it the tooltip names the slope at the change of side
  const [slope, setSlope] = useState({ of: null, at: null });
  const prices = results?.chartDataDTO?.prices;
  const n = intervals?.settings?.n;
  const wanted = Boolean(on && n && timeframe && intervals.runs.length && prices?.length);
  useEffect(() => {
    if (!wanted) return undefined;
    const ctrl = new AbortController();
    fetchIntervalSlope(ticker, timeframe, prices[0].date, prices[prices.length - 1].date, n,
      { barCount: prices.length, signal: ctrl.signal })
      .then((at) => { if (!ctrl.signal.aborted) setSlope({ of: intervals, at }); })
      .catch(() => {});
    return () => ctrl.abort();
  }, [wanted, intervals, prices, ticker, timeframe, n]);

  const slopeAt = slope.of === intervals ? slope.at : null;
  const shading = useMemo(() => (on && intervals ? { intervals, slopeAt } : null), [on, intervals, slopeAt]);
  return { intervals, on, setOn, shading };
}
