// src/components/indicatorsChart/useIntervalsOverlay.js
//
// The Yield intervals overlay of the Indicators Chart: the server's intervals of the loaded chart and the slope of
// every bar for the tooltip. Asked for only while the overlay is in the set and the ticker is a US one.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchIntervals, fetchIntervalSlope } from '../../api/intervalApi';
import { describeApiError } from '../../api/httpClient';
import {
  INTERVAL_SOURCE, NOTHING_KNOWN_TEXT, SHADING_HINT, US_ONLY_TEXT, hasIntervals, missingDatesOf, readIntervals, settingsText,
  toneColor,
} from '../../utils/intervals';

const IDLE = Object.freeze({ intervals: null, slopeAt: null, loading: false, error: null });

/**
 * @param {{ticker: string, tf: string, from: string, to: string}|null} active the loaded chart, null before it
 * @param {boolean} wanted the overlay is in the set
 * @param {number} barCount
 * @returns {{intervals: Object|null, loading: boolean, error: string|null, layerData: Object|null, reload: () => void}}
 */
export function useIntervalsOverlay(active, wanted, barCount) {
  const [state, setState] = useState(IDLE);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const request = active && wanted && hasIntervals(active.ticker) ? active : null;
  useEffect(() => {
    setState(IDLE);
    if (!request) return undefined;
    const { ticker, tf, from, to } = request;
    const ctrl = new AbortController();
    const { signal } = ctrl;
    const set = (patch) => { if (!signal.aborted) setState((prev) => ({ ...prev, ...patch })); };
    set({ loading: true });
    (async () => {
      let intervals;
      try {
        intervals = readIntervals(await fetchIntervals(ticker, tf, from, to, { signal }));
      } catch (err) {
        set({ loading: false, error: describeApiError(err) });
        return;
      }
      set({ loading: false, intervals });
      const n = intervals?.settings?.n;
      if (!n || intervals.runs.length === 0) return;
      try {
        set({ slopeAt: await fetchIntervalSlope(ticker, tf, from, to, n, { barCount, signal }) });
      } catch { /* the tooltip names the slope at the change of side instead */ }
    })();
    return () => ctrl.abort();
  }, [request, barCount, nonce]);

  const { intervals, slopeAt, loading, error } = state;
  const timeframe = active?.tf;
  const layerData = useMemo(
    () => (intervals ? { intervals, timeframe, slopeAt } : null), [intervals, timeframe, slopeAt]);
  return useMemo(() => ({ intervals, loading, error, layerData, reload }), [intervals, loading, error, layerData, reload]);
}

const daysText = (days) => (days.length > 1 ? `${days[0]} and ${days.length - 1} more ${days.length === 2 ? 'day' : 'days'}` : days[0]);

/** State, message, settings, colours and buttons of the chip (IndicatorChips.jsx). `ticker` null: no chart yet. */
export const intervalsChipState = ({ intervals, loading, error, reload }, ticker) => {
  const base = {
    state: 'ok', message: null, sub: settingsText(intervals) || undefined, title: SHADING_HINT,
    swatches: (intervals?.sides.length ? intervals.sides.map((s) => s.tone) : ['rising', 'falling']).map(toneColor),
  };
  if (ticker && !hasIntervals(ticker)) return { ...base, state: 'inactive', message: US_ONLY_TEXT, title: US_ONLY_TEXT };
  if (loading) return { ...base, state: 'loading' };
  if (error) return { ...base, state: 'error', message: error, title: error, onRetry: reload };
  if (!intervals) return base;
  const missing = missingDatesOf(intervals);
  const load = missing.length ? { codes: [INTERVAL_SOURCE], lastMissing: missing[missing.length - 1] } : null;
  if (intervals.runs.length === 0) return { ...base, state: 'inactive', message: NOTHING_KNOWN_TEXT, load };
  if (load) return { ...base, state: 'stale', message: `US 2Y yield not loaded for ${daysText(missing)}`, load };
  return base;
};
