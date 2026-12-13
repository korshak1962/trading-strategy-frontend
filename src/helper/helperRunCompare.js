// src/helper/helperRunCompare.js
//
// "Data changed since the run" (screener architect_assistant_stage2_v1.md §5.3, designer §3.3):
// after Open in Backtest re-runs a Helper run, the App compares its own result with the run's
// `expected` {closedTrades, longPnL, lastBar} - closed trades, then Long PnL to the cent, then the
// last bar. Nothing is recomputed: the Backtest result is the one on screen.

const cents = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : null);

/** Closed long trades, Long PnL and the last bar of a Backtest result (StrategyResultDTO). */
export const resultFigures = (results) => {
  if (!results) return null;
  const closed = Number.isFinite(results.profitableTradesCount) || Number.isFinite(results.lostTradesCount)
    ? (results.profitableTradesCount ?? 0) + (results.lostTradesCount ?? 0) : null;
  const prices = results.chartDataDTO?.prices;
  // the FULL bar timestamp (a US DAY bar is 09:00): screener compares it exactly
  const lastBar = Array.isArray(prices) && prices.length ? (prices[prices.length - 1]?.date ?? null) : null;
  return { closedTrades: closed, longPnL: typeof results.longPnL === 'number' ? results.longPnL : null, lastBar };
};

const sameBar = (a, b) => String(a || '').slice(0, 16) === String(b || '').slice(0, 16);

/**
 * → {differs, barChanged, lastBarFrom, lastBarTo} ; differs false when there is nothing to compare.
 */
export const compareHelperRun = (expected, results) => {
  const now = resultFigures(results);
  if (!expected || !now) return { differs: false, barChanged: false, lastBarFrom: null, lastBarTo: null };
  const tradesDiffer = expected.closedTrades != null && now.closedTrades != null && expected.closedTrades !== now.closedTrades;
  const pnlDiffers = cents(expected.longPnL) != null && cents(now.longPnL) != null && cents(expected.longPnL) !== cents(now.longPnL);
  const barChanged = !!expected.lastBar && !!now.lastBar && !sameBar(expected.lastBar, now.lastBar);
  return {
    differs: tradesDiffer || pnlDiffers || barChanged,
    barChanged,
    lastBarFrom: expected.lastBar || null,
    lastBarTo: now.lastBar || null,
  };
};

const day = (v) => (typeof v === 'string' ? v.slice(0, 10) : '');

/** The banner sentence when the numbers differ (designer §3.3 / §7). */
export const differsText = (cmp) => (cmp.barChanged
  ? `Numbers differ from the Helper's run: data changed since (last bar ${day(cmp.lastBarFrom)} → ${day(cmp.lastBarTo)}). The screen shows the current result.`
  : 'Numbers differ from the Helper\'s run: data changed since. The screen shows the current result.');

/** The amber marker the card gets in the chat (designer §2.3). */
export const cardMarkText = (cmp, today) => (cmp.barChanged
  ? `Re-opened ${today}: numbers differ — data changed since (last bar ${day(cmp.lastBarFrom)} → ${day(cmp.lastBarTo)}).`
  : `Re-opened ${today}: numbers differ — data changed since.`);
