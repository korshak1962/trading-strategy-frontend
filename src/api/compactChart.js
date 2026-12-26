// src/api/compactChart.js
//
// Decoder of the compact chart answer (`?chart=compact`): a 5 Min history has 130 000 bars, so the server
// sends its prices, lines and zones as columns. Here they become the lists every reader knows:
//   priceColumns           -> prices          [{date, open, high, low, close, volume}]
//   priceIndicatorColumns  -> priceIndicators {name: [{date, value}]}
//   levelZoneColumns       -> levelZones      [{zoneId, from, to, ...}]
// Every part is decided alone: one that is not there came in the old form and stays as it is, so the answer
// of an older server passes unchanged. Dates are the exchange's wall clock, calculated as if UTC, never in
// the browser's zone.

import { rememberTimes } from '../utils/timeIndex';

/** Query of the requests whose answer is decoded here. */
export const COMPACT_CHART_QUERY = '?chart=compact';

const DAY_S = 86400;
const NO_BREAKOUTS = Object.freeze({ up: 0, down: 0, failed: 0, last: null });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pad2 = (n) => String(n).padStart(2, '0');

/** Copy of `obj` with `newKey: value` instead of `key`. */
const replaced = (obj, key, newKey, value) => {
  const out = { ...obj, [newKey]: value };
  delete out[key];
  return out;
};

/** The dates of the bars and their times (ms, as utils/dates.js parseExchangeTs reads them). */
const datesOf = ({ first, step }) => {
  const n = step.length;
  const dates = new Array(n);
  const times = new Array(n);
  const clocks = new Map(); // second of the day -> 'HH:mm:ss'
  let day = null;
  let dayText = '';
  let sec = Date.parse(`${first}Z`) / 1000;
  for (let i = 0; i < n; i += 1) {
    sec += step[i];
    const d = Math.floor(sec / DAY_S);
    if (d !== day) {
      day = d;
      dayText = new Date(d * DAY_S * 1000).toISOString().slice(0, 11); // 'YYYY-MM-DDT'
    }
    const s = sec - d * DAY_S;
    let clock = clocks.get(s);
    if (clock === undefined) {
      clock = `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
      clocks.set(s, clock);
    }
    dates[i] = dayText + clock;
    times[i] = sec * 1000;
  }
  return { dates, times };
};

/** The bars of an answer part: `{prices, dates, times}`; `times` null when they came in the old form. */
const barsOf = (holder) => {
  const c = holder?.priceColumns;
  if (!isObject(c)) {
    const prices = Array.isArray(holder?.prices) ? holder.prices : [];
    return { prices, dates: prices.map((p) => p.date), times: null };
  }
  const { dates, times } = datesOf(c);
  const prices = dates.map((date, i) => ({
    date, open: c.open[i], high: c.high[i], low: c.low[i], close: c.close[i], volume: c.volume[i],
  }));
  rememberTimes(prices, times);
  return { prices, dates, times };
};

const lineOf = (line, { dates, times }) => {
  if (Array.isArray(line)) return line;
  const { from, values } = line;
  // the old form writes a point without a value as the string "NaN"
  const points = values.map((v, i) => ({ date: dates[from + i], value: v === null ? 'NaN' : v }));
  if (times) rememberTimes(points, times.slice(from, from + values.length));
  return points;
};

const linesOf = (columns, bars) => Object.fromEntries(
  Object.entries(columns).map(([name, line]) => [name, lineOf(line, bars)]),
);

const zonesOf = (c, { dates }) => {
  const dateOf = (v) => (typeof v === 'number' ? dates[v] : v); // a bar number, else the date itself or null
  const zones = c.zoneId.map((zoneId, i) => {
    const flags = c.flags[i];
    const zone = {
      zoneId,
      from: dateOf(c.from[i]),
      to: dateOf(c.to[i]),
      low: c.low[i],
      high: c.high[i],
      strong: (flags & 1) !== 0,
      armed: (flags & 2) !== 0,
      trigger: (flags & 4) !== 0,
      center: c.center[i],
      touchCount: c.touchCount[i],
      flipCount: c.flipCount[i],
      firstTouchDate: dateOf(c.firstTouchDate[i]),
      lastTouchDate: dateOf(c.lastTouchDate[i]),
      strengthAtFrom: c.strengthAtFrom[i],
    };
    if (c.breakouts) zone.breakouts = NO_BREAKOUTS;
    return zone;
  });
  const b = c.breakouts;
  if (b) {
    b.at.forEach((at, k) => {
      zones[at].breakouts = { up: b.up[k], down: b.down[k], failed: b.failed[k], last: dateOf(b.last[k]) };
    });
    (b.none || []).forEach((at) => { delete zones[at].breakouts; });
  }
  return zones;
};

/** chartDataDTO in today's form; `bars` = the bars its lines and zones count, else its own. */
const decodeChart = (chart, bars) => {
  let out = chart;
  if (isObject(chart.priceColumns)) out = replaced(out, 'priceColumns', 'prices', bars.prices);
  if (isObject(chart.priceIndicatorColumns)) {
    out = replaced(out, 'priceIndicatorColumns', 'priceIndicators', linesOf(chart.priceIndicatorColumns, bars));
  }
  if (isObject(chart.levelZoneColumns)) {
    out = replaced(out, 'levelZoneColumns', 'levelZones', zonesOf(chart.levelZoneColumns, bars));
  }
  return out;
};

const isCompact = (chart) => isObject(chart)
  && ['priceColumns', 'priceIndicatorColumns', 'levelZoneColumns'].some((k) => isObject(chart[k]));

/** StrategyResultDTO of a Backtest or an Optimize result in today's form. */
export const decodeResult = (result) => {
  const chart = result?.chartDataDTO;
  if (!isCompact(chart)) return result;
  return { ...result, chartDataDTO: decodeChart(chart, barsOf(chart)) };
};

/** PreviewDTO in today's form: the bars are the envelope's, the lines and zones of `backtest` count them. */
export const decodePreview = (preview) => {
  const chart = preview?.backtest?.chartDataDTO;
  if (!isObject(preview?.priceColumns) && !isCompact(chart)) return preview;
  const bars = barsOf(preview);
  const out = isObject(preview.priceColumns) ? replaced(preview, 'priceColumns', 'prices', bars.prices) : { ...preview };
  if (isCompact(chart)) out.backtest = { ...preview.backtest, chartDataDTO: decodeChart(chart, bars) };
  return out;
};
