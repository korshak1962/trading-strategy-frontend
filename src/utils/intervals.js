// src/utils/intervals.js
//
// Yield intervals (screener architect_yield_2y_v1.md §7, designer_yield_2y_v1.md §4, §5): the time of a chart or a
// run divided by the side of a source (US 2Y yields rising / falling), as known on each bar. The server decides the
// sides and calculates the results; here its block `intervals` is read for the shading, the tooltip and the tab.
// Bars are numbered as in the chart's prices. The names of the sides come from the server. No React.
import { marketOfTicker } from '../api/indicatorCatalog';
import { formatBarKey } from '../components/charts/workspace/bars';
import { formatSlope } from './ruleChecklist';

/** The only source there is; its slope is a series of the Indicators Chart. */
export const INTERVAL_SOURCE = 'US2Y';
export const SLOPE_KIND = 'US2Y_SLP';
const SOURCE_NAME = 'US 2Y yield';

export const UNKNOWN_SIDE = 'UNKNOWN';
export const WHOLE_RUN = 'ALL';

export const US_ONLY_TEXT = 'US tickers only';
export const NOTHING_KNOWN_TEXT = 'No yield data for this period';
export const SHADING_HINT = 'Shows whether US 2Y yields were rising or falling, as known on each bar. An interval starts some days after the true top or bottom; nobody could have known earlier. It changes no trades.';

/** Yield intervals exist for US tickers only. */
export const hasIntervals = (ticker) => Boolean(ticker) && marketOfTicker(ticker) === 'US';

/** The part of a run's address that asks for the intervals; a ticker not known here is asked for too. */
export const intervalsQuery = (ticker) => (marketOfTicker(ticker) === 'US' ? `&intervals=${INTERVAL_SOURCE}` : '');

const TONES = Object.freeze(['rising', 'falling']);
const TONE_OF_CODE = Object.freeze({ RISING: 'rising', FALLING: 'falling' });

/** CSS colours of a side: `ribbon` (also its swatch) and `fill`. */
export const toneColor = (tone) => `var(--interval-${tone})`;
export const toneFill = (tone) => `var(--interval-${tone}-fill)`;

const list = (v) => (Array.isArray(v) ? v : []);
const isRange = (r) => Number.isInteger(r?.fromBar) && Number.isInteger(r?.toBar) && r.toBar >= r.fromBar;

/**
 * The server's block for the screen, or null without one:
 * `{settings, sides: [{code, label, tone}], runs, unknown, results: {side: row}, minTrades, openPosition, issue}`;
 * `runs` = its `list` with the `tone` and `label` of the side.
 */
export const readIntervals = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const sides = list(raw.sides).map((s, i) => ({
    code: s.code, label: s.label, tone: TONE_OF_CODE[s.code] || TONES[i % TONES.length],
  }));
  const byCode = new Map(sides.map((s) => [s.code, s]));
  return {
    settings: raw.settings || null,
    sides,
    runs: list(raw.list).filter((r) => isRange(r) && byCode.has(r.side))
      .map((r) => ({ ...r, tone: byCode.get(r.side).tone, label: byCode.get(r.side).label })),
    unknown: list(raw.unknown).filter(isRange),
    results: Array.isArray(raw.results) ? Object.fromEntries(raw.results.map((r) => [r.side, r])) : null,
    minTrades: raw.minTrades,
    openPosition: raw.openPosition || null,
    issue: raw.issue || null,
  };
};

/** "SMA 20 days · band 0.005", or '' while the settings are not known. */
export const settingsText = (iv) => (iv?.settings ? `SMA ${iv.settings.n} days · band ${iv.settings.band}` : '');

/** The range of `ranges` (ascending) that holds a bar, or null. */
const rangeAt = (ranges, bar) => {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ranges[mid].toBar < bar) lo = mid + 1;
    else if (ranges[mid].fromBar > bar) hi = mid - 1;
    else return ranges[mid];
  }
  return null;
};

/** Why the side of these bars is not known. */
export const unknownReason = (u) => {
  if (u.reason === 'RATE_MISSING' || u.missingDate) return `${SOURCE_NAME} not loaded${u.missingDate ? ` for ${u.missingDate}` : ''}`;
  return u.reason === 'INSUFFICIENT_HISTORY' ? 'too few values for the average' : 'no value for this bar';
};

/** Why there are no sides at all, as text; null when there are. */
export const issueText = (iv) => (iv?.issue ? iv.issue.message || String(iv.issue.code || iv.issue) : null);

const slopeText = (value, date) => `slope ${formatSlope(value)} pp per day${date ? ` (yield of ${date})` : ''}`;

/**
 * The tooltip of a bar: `{label, value?, tone?, note?}`, or null when the server says nothing about the bar.
 * `slope`: `{value, date}` of this bar, when it is loaded; else the slope at the start of the interval is named.
 */
export const intervalAtBar = (iv, bar, { timeframe, slope = null } = {}) => {
  const run = iv ? rangeAt(iv.runs, bar) : null;
  if (run) {
    let note;
    if (slope) note = slopeText(slope.value, slope.date);
    else if (Number.isFinite(run.value)) note = `at the change: ${slopeText(run.value, run.valueDate)}`;
    return { label: run.label, value: run.since ? `since ${formatBarKey(run.since, timeframe)}` : undefined, tone: run.tone, note };
  }
  const gap = iv ? rangeAt(iv.unknown, bar) : null;
  return gap ? { label: 'Yield side not known', note: unknownReason(gap) } : null;
};

/** The days without a stored yield, in order. */
export const missingDatesOf = (iv) => [...new Set(list(iv?.unknown).map((u) => u.missingDate).filter(Boolean))].sort();

/** The missing days as a run's warning, which "Load rates" (common/LoadRates.jsx) understands; [] without one. */
export const missingWarnings = (iv) => {
  const missingDates = missingDatesOf(iv);
  return missingDates.length ? [{ code: 'RATE_MISSING', series: INTERVAL_SOURCE, missingDates }] : [];
};

/** "Yields rising" -> "yields were rising", for a sentence. */
export const whileText = (side) => (/^Yields \S+$/.test(side.label)
  ? side.label.replace(/^Yields /, 'yields were ') : `the side was ${side.label}`);

const STORAGE_KEY = 'reporterChart.yieldIntervals';
/** The shading of the result charts: off until it is switched on, then remembered in this browser. */
export const loadShadingOn = () => {
  try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
};
export const saveShadingOn = (on) => {
  try { window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
};
