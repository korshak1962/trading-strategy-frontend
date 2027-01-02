// src/utils/channelLayer.js
//
// The channels of a strategy result's chart: the channel tree layer and the channels the trades read.
// The result lists every channel source of the run (chartDataDTO.channelSources), each with the
// replay's {ticker, timeFrame, startDate, endDate, structure, gate}; a run that reads no channel has none.
// View B (INCREMENTAL, "as the strategy saw them") is the replay the strategy traded on, A (FULL, "as
// seen today") the full detection.

import { timeframeLabel } from '../api/timeframes';
import { confirmPairOfParams, confirmParams } from '../components/strategyConstructor/channelConfirmUnits';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * RecursiveChannelParams for POST /api/channels/detect from a channel source. Fields the source
 * does not carry are left out (the backend fills its defaults), so a partial source still works.
 */
export const detectParamsFromSource = (src) => {
  if (!src) return null;
  const s = src.structure || {};
  const g = src.gate || {};
  const out = { logPrice: s.logPrice !== false };
  if (isNum(s.coveragePct)) out.coveragePct = s.coveragePct;
  if (isNum(s.minBars)) out.minBars = s.minBars;
  if (isNum(s.minWidthPct)) out.minWidthPct = s.minWidthPct;
  // the strategy's Min channel width in × ATR (architect_channel_min_width_v1 §5): without it the chart would draw
  // the channels of the % width, not the ones the strategy read
  if (isNum(s.minWidthAtr)) out.minWidthAtr = s.minWidthAtr;
  // Confirm bars / Confirm width the strategy read with (both or none): without them the server takes 10 / 5
  Object.assign(out, confirmParams(confirmPairOfParams(s)));
  if (isNum(g.minAnnualYieldPct)) out.minAnnualYieldPct = g.minAnnualYieldPct;
  if (isNum(g.maxAnnualYieldPct)) out.maxAnnualYieldPct = g.maxAnnualYieldPct;
  return out;
};

/** Stable identity of a channel source (re-fetch only when it changes). */
export const channelSourceKey = (src) => (src ? JSON.stringify([
  src.ticker, src.timeFrame, src.startDate, src.endDate,
  src.structure?.coveragePct, src.structure?.minBars, src.structure?.minWidthPct, src.structure?.minWidthAtr ?? null,
  src.structure?.confirmBars ?? null, src.structure?.confirmWidthAtr ?? null,
  src.structure?.logPrice,
  src.gate?.minAnnualYieldPct, src.gate?.maxAnnualYieldPct,
  src.barSet || BAR_SET.STRATEGY, src.channelTimeFrame || null, src.strategyKey || null,
]) : '');

// ---------------------------------------------------------------------------------------------
// Constructed chart layers, Part 1 (screener constructed_channel_layer, architect P1.4): a result
// lists every channel source of the run (chartDataDTO.channelSources: one per channel TF + detector
// of a constructed strategy, barSet CONSTRUCTED), and the per-trade channels a constructed strategy's channel conditions read
// (chartDataDTO.tradeChannels).

/** Key prefix of a constructed strategy ("Constructed:63@1"). */
export const CONSTRUCTED_CHANNEL_PREFIX = 'Constructed:';

export const isConstructedKey = (name) => typeof name === 'string' && name.startsWith(CONSTRUCTED_CHANNEL_PREFIX);

/** Bar set of POST /api/channels/detect: the strategies' stored bars, or the conditions' own bars. */
export const BAR_SET = Object.freeze({ STRATEGY: 'STRATEGY', CONSTRUCTED: 'CONSTRUCTED' });

/** "Week channel"; with `before` "Week channel as of the week before" (a channel longer than the run). */
export const channelTimeframeTitle = (tf, before) => {
  const label = timeframeLabel(tf);
  return `${label} channel${before ? ` as of the ${label.toLowerCase()} before` : ''}`;
};

const validSource = (s) => !!(s?.ticker && s?.startDate && s?.endDate);

const normalizeSource = (s) => {
  const strategy = isConstructedKey(s.strategyKey) ? null : s.strategyKey || null;
  return { ...s, strategy, barSet: s.barSet || BAR_SET.STRATEGY, label: s.label || strategy || 'Channels' };
};

/** Every channel source of a result, in config order; [] = no channel layer. */
export const resolveChannelSources = (results) => {
  const list = results?.chartDataDTO?.channelSources || results?.channelSources;
  return Array.isArray(list) ? list.filter(validSource).map(normalizeSource) : [];
};

/** True for a source read on a constructed strategy's own bars (view B only). */
export const isConstructedSource = (src) => src?.barSet === BAR_SET.CONSTRUCTED;

/** The view a source opens in: B for a constructed source (owner Q2), A for any other. */
export const defaultChannelView = (src) => (isConstructedSource(src) ? 'INCREMENTAL' : 'FULL');

/** The time frame the channel tree is detected on: the source's channel TF, else the run TF. */
export const channelFetchTimeFrame = (src) => src?.channelTimeFrame || src?.timeFrame || null;

/** The trade channels of a result ([] when none). */
export const resultTradeChannels = (results) => {
  const list = results?.chartDataDTO?.tradeChannels || results?.tradeChannels;
  return Array.isArray(list) ? list : [];
};

/**
 * True when the result has a constructed channel source and trades but no trade channels: a
 * stored result computed before trade channels existed (owner Q5) - the chart shows the note
 * "Re-run to see the channels the trades used".
 */
export const tradeChannelsMissing = (results, sources) => {
  if (!(sources || []).some(isConstructedSource)) return false;
  if (resultTradeChannels(results).length > 0) return false;
  const signals = results?.chartDataDTO?.signals;
  return Array.isArray(signals) && signals.some((s) => s?.type !== 'LongBlock');
};

/** At most this many trade channels are drawn at once (more: only the clicked trade's). */
export const TRADE_CHANNELS_MAX_DRAWN = 60;

const hasGeometry = (tc) => Array.isArray(tc?.upper) && tc.upper.length > 1
  && Array.isArray(tc?.lower) && tc.lower.length > 1;

const msOf = (d, parse) => {
  if (!d) return NaN;
  return parse(d).getTime();
};

/**
 * The trade channels to draw in the visible window: those with lines whose signal bar is in
 * [from, to]. More than TRADE_CHANNELS_MAX_DRAWN: only the selected trade's (none without a
 * selection), and `capped` is set so the chart can ask to zoom in.
 * @param {Array} tradeChannels chartDataDTO.tradeChannels
 * @param {[Date, Date]|null} range the visible window
 * @param {number|null} selectedTradeIndex the clicked trade
 * @param {(s: string) => Date} parse date parser (parseExchangeTs)
 * @returns {{shown: Array, inView: number, capped: boolean}}
 */
export const visibleTradeChannels = (tradeChannels, range, selectedTradeIndex, parse) => {
  const drawable = (tradeChannels || []).filter(hasGeometry);
  const inRange = range && range[0] && range[1]
    ? drawable.filter((tc) => {
      const ms = msOf(tc.date, parse);
      return ms >= range[0].getTime() && ms <= range[1].getTime();
    })
    : drawable;
  if (inRange.length <= TRADE_CHANNELS_MAX_DRAWN) return { shown: inRange, inView: inRange.length, capped: false };
  const shown = selectedTradeIndex === null || selectedTradeIndex === undefined
    ? [] : inRange.filter((tc) => tc.tradeIndex === selectedTradeIndex);
  return { shown, inView: inRange.length, capped: true };
};

/** The trade channels read on a bar (signal date == bar time), in payload order. */
export const tradeChannelsAt = (tradeChannels, barMs, parse) =>
  (tradeChannels || []).filter((tc) => msOf(tc.date, parse) === barMs);

const LEVEL_NAME = Object.freeze({ 0: 'current channel', 1: 'parent channel', 2: 'grandparent channel' });

/** True when a trade channel is longer than the run; a result stored earlier names only its week channels. */
export const readsPeriodBefore = (tc) => Boolean(tc?.asOfPreviousPeriod ?? tc?.weekAsOfPrevious);

/** "Day channel · current channel" / "Week channel as of the week before · parent channel". */
export const tradeChannelTitle = (tc) => {
  const channel = channelTimeframeTitle(tc?.channelTf, readsPeriodBefore(tc));
  const level = LEVEL_NAME[tc?.depth];
  return level ? `${channel} · ${level}` : channel;
};
