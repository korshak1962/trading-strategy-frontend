// src/components/savedCasesFilter.js
//
// List filter of the Saved cases panel (owner 2026-12-10): "Only <TICKER> <TF>" lists the cases
// of the form's ticker and timeframe; unchecked lists all cases. Pure, so it is unit-tested.

import { timeframeLabel } from '../api/timeframes';

export const TICKER_DEBOUNCE_MS = 300;

/**
 * @param {boolean} onlyCurrent the "Only <TICKER> <TF>" checkbox
 * @param {string} ticker the form's ticker (may be untrimmed / empty)
 * @param {string} timeframe the form's timeframe (DAY, WEEK, ...)
 * @returns {{request: Object|null, ticker: string|null, timeframe: string|null, label: string|null}}
 *   request = listCases() argument, null when nothing is to be listed (filter on, empty ticker);
 *   label = "SPY Day" for the filter on, null for all cases
 */
export const savedCasesFilter = (onlyCurrent, ticker, timeframe) => {
  if (!onlyCurrent) return { request: {}, ticker: null, timeframe: null, label: null };
  const t = (ticker || '').trim();
  const tf = timeframe || null;
  if (!t) return { request: null, ticker: null, timeframe: tf, label: null };
  const request = tf ? { ticker: t, timeframe: tf } : { ticker: t };
  return { request, ticker: t, timeframe: tf, label: tf ? `${t} ${timeframeLabel(tf)}` : t };
};

/**
 * Delay before a list request: ticker edits are debounced (typing), everything else (timeframe,
 * the checkbox, a save / delete, ↻, the first request) is immediate.
 * @param {string|null|undefined} prevTicker ticker of the last request; undefined = no request yet
 * @param {string|null} nextTicker ticker of this request (null = no ticker filter)
 */
export const listDelayMs = (prevTicker, nextTicker) =>
  (prevTicker !== undefined && nextTicker !== null && prevTicker !== nextTicker ? TICKER_DEBOUNCE_MS : 0);

/**
 * Count suffix of the header "Saved cases (n)": shown once a list has loaded, "(0)" included, so a
 * collapsed panel tells "no cases" from "not loaded". Hidden while loading and when the filter cannot
 * run (empty ticker).
 */
export const casesCountSuffix = ({ listLoading, canList, loadedOnce, count }) =>
  (!listLoading && canList && loadedOnce ? ` (${count})` : '');
