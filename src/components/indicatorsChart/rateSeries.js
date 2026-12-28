// src/components/indicatorsChart/rateSeries.js
//
// Interest-rate series on the Indicators Chart (screener designer_yield_2y_v1.md §3, architect_yield_2y_v1.md §6):
// US 2Y yield, its SMA and slope (registry indicators) and the series for information only (`displaySeries[]` of the
// chart's meta, which no condition can name). No React.
import { marketOfTicker } from '../../api/indicatorCatalog';
import { timeframeCodes, timeframeLabel, tradingDaysPerBar } from '../../api/timeframes';

export const INFO_ONLY_TEXT = 'For information. Cannot be used in strategies or filters.';
export const RUSSIAN_OFF_TEXT = 'Russian rates are switched off in the Downloader';

/** The registry's descriptors + the information-only series of `displaySeries`, marked `infoOnly`. */
export const chartDescriptors = (indicators, displaySeries) => {
  if (!indicators) return null;
  const known = new Set(indicators.map((d) => d.name));
  return [
    ...indicators,
    ...(displaySeries || []).filter((d) => d?.name && !known.has(d.name)).map((d) => ({
      ...d,
      displayName: d.displayName || d.name,
      infoOnly: true,
      runTimeframes: d.runTimeframes?.length ? d.runTimeframes : timeframeCodes(),
    })),
  ];
};

/**
 * The information-only series after a newer meta: `{series, changed}`. `changed` = the names that came or went (the
 * Russian ones are switched in the Downloader), whose loaded lines are no longer right; `series` is the list shown
 * when nothing changed, or when the answer has none (an older server).
 */
export const nextDisplaySeries = (shown, next) => {
  if (!Array.isArray(next)) return { series: shown, changed: [] };
  const names = (list) => new Set((list || []).map((d) => d.name));
  const before = names(shown);
  const after = names(next);
  const changed = [...new Set([...before, ...after])].filter((n) => before.has(n) !== after.has(n));
  return { series: shown && changed.length === 0 ? shown : next, changed };
};

/** Is it an interest-rate series (one value a day, drawn with the day of its value)? */
export const isRateSeries = (d) => d?.infoOnly === true || d?.daily === true;

/**
 * The line under a length in days, for the typed number: "100 days ≈ 20 weeks. The same on every timeframe."; on a
 * day and shorter, and without a number, "Days, not bars. …".
 */
export const daysLengthHint = (value, tf) => {
  const days = Number(value);
  const perBar = tradingDaysPerBar(tf);
  if (perBar === null || !Number.isInteger(days) || days <= 0) return 'Days, not bars. The same on every timeframe.';
  const unit = timeframeLabel(tf).toLowerCase();
  const bars = Math.round(days / perBar);
  const about = days < perBar ? `: less than a ${unit}` : ` ≈ ${bars} ${unit}${bars === 1 ? '' : 's'}`;
  return `${days} day${days === 1 ? '' : 's'}${about}. The same on every timeframe.`;
};

/** The series "Load rates" loads for a descriptor. */
const rateCodeOf = (d) => (d.infoOnly ? d.name : d.source || d.name);

/** A rate of another market than the ticker's: `{sub, title}` of its chip, or null. */
export const otherMarketNote = (d, ticker) => {
  if (!ticker || !d?.markets?.length || d.markets.includes(marketOfTicker(ticker))) return null;
  const markets = d.markets.join(' / ');
  return {
    sub: 'chart only',
    title: `${d.displayName} is drawn for information: in strategies and filters it works on ${markets} tickers only, not on ${ticker}.`,
  };
};

const daysText = (days) => (days.length > 1 ? `${days[0]} and ${days.length - 1} more ${days.length === 2 ? 'day' : 'days'}` : days[0]);

/**
 * State of a rate's chip from its series: `{state, message, load}`; `load` = `{codes, lastMissing}` for "Load rates"
 * or null. `state` null: nothing to say. `from`: the first day of the chart.
 */
export const rateChipState = (d, ind, from) => {
  const load = (lastMissing = null) => ({ codes: [rateCodeOf(d)], lastMissing });
  const values = ind.values || [];
  const drawn = values.some((v) => typeof v === 'number');
  if (ind.issue?.code === 'RATES_OFF') return { state: 'inactive', message: RUSSIAN_OFF_TEXT, load: null };
  if (!drawn && !ind.lastDate) {
    return { state: 'error', message: 'not loaded yet', load: load() };
  }
  const missing = [...new Set((ind.missingDates || []).map(([, date]) => date))].sort();
  if (missing.length > 0) {
    const newest = missing[missing.length - 1];
    const late = ind.lastDate && ind.lastDate < missing[0];
    return { state: 'stale', message: late ? `last value ${ind.lastDate}` : `not loaded for ${daysText(missing)}`, load: load(newest) };
  }
  if (ind.historyLoading) {
    return { state: 'stale', message: `history loads${ind.firstDate ? `: back to ${ind.firstDate} so far` : ''}`, load: null };
  }
  if (ind.firstDate && from && ind.firstDate > String(from).slice(0, 10)) {
    return { state: null, message: `from ${ind.firstDate}`, load: null };
  }
  return { state: null, message: null, load: null };
};
