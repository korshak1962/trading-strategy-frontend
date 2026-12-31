// src/utils/paramDescriptions.js
// Human-readable descriptions for strategy parameters, shown as hover tooltips in
// StrategyConfig. Keyed by strategy name -> paramName, sourced from each strategy's
// own logic/comments in the backend (serviceImpl/strategy/*.java).

import { sideParamOf } from '../api/constructedApi';
import { CHANNEL_METRIC_TEXTS } from '../api/editorTexts';
import { numberParamByName } from '../api/indicatorCatalog';
import { minWidthParamOf, ownWidthTooltip, MIN_WIDTH_PARAM_TOOLTIP } from '../components/strategyConstructor/channelMinWidth';
import { indicatorParamTooltip } from '../components/strategyConstructor/indicatorParams';
import { CONFIRM_SEARCH_TOOLTIP, confirmParamTooltip } from '../components/strategyConstructor/channelConfirm';

const STRATEGY_PARAM_DESCRIPTIONS = {
  CausalChannelBreakoutStrategy: {
    MinBars: 'Minimum number of bars a channel segment must span. Splitting stops once a segment’s length drops to or below this.',
    MinWidthPct: 'Narrowest channel in the picture, as a fraction of price (e.g. 0.05 = 5%). Narrower channels are not shown and are never the current channel; the widest (first) channel is always kept.',
    MinAnnualYieldPct: 'Lower bound on a channel’s annualized slope, as a fraction (e.g. -2.0 = -200%), not a percent. Channels declining steeper than this are rejected. Any value ≤ -1.0 (-100%) is a sentinel meaning "no floor", since an annualized decline can’t mathematically reach -100%.',
    MaxAnnualYieldPct: 'Upper bound on a channel’s annualized slope, as a fraction (e.g. 2.0 = 200%), not a percent. Channels rising steeper than this are rejected.',
    CoveragePct: 'How much of the bars\' highs and lows the channel must contain; the rest may stick out. A fraction: 0.95 = 95%.',
    WarmupBars: 'Bars skipped at the start of the walk-forward loop before entries/exits are evaluated, giving the detector enough history to build an initial channel tree.',
  },
  // position in the channel: 0 = lower line, 1 = upper line; the offsets and the stop are fractions of its width
  ChannelQuartileStrategy: {
    BuyOffsetPct: 'How far below the middle of the channel the close must be to buy, as a fraction of the channel width: a buy needs a position below 0.5 − this value (0 = lower line, 1 = upper line). 0.10 = below 0.40. Larger = buys only closer to the lower line.',
    SellOffsetPct: 'How far above the middle of the channel the close must be for the profit exit, as a fraction of the channel width: the exit needs a position above 0.5 + this value (0 = lower line, 1 = upper line), and also a falling SMA or a new N-bar low. 0.10 = above 0.60. Larger = sells closer to the upper line.',
    StopPct: 'Distance of the stop below the channel\'s lower line, as a fraction of the channel width, not of the price: 0.10 = 10% of the width below the line, 0 = on the line. The long is closed when a bar closes below the stop; a buy also needs a close above it.',
    MinFrontierBars: 'Minimum age, in bars, of the channel the strategy trades. When the current channel is younger, the larger channel around it is used; when none is old enough, the strategy gives no signal on that bar, the stop included. Larger = longer channels that change direction less often.',
    SmaLength: 'Length, in bars, of the SMA whose direction confirms the timing: a rising SMA allows a buy, a falling one allows the profit exit. A new N-bar high / low does the same (see N): either one is enough.',
    N: 'Number of previous bars for the breakout confirmation: a close above the highest close of the last N bars allows a buy, a close below their lowest close allows the profit exit. A rising / falling SMA does the same (see SmaLength): either one is enough.',
    ParentDirectionReq: 'Required direction of the parent channel (the next larger one) for a buy: 1 = it must exist and rise, −1 = it must exist and fall, 0 = not checked. Exits do not use it.',
    GrandparentDirectionReq: 'Required direction of the grandparent channel (two sizes larger) for a buy: 1 = it must exist and rise, −1 = it must exist and fall, 0 = not checked. Exits do not use it.',
    StopRatchet: 'How the stop follows the channel while the long is open: 1 = it only moves up, 0 = it follows the channel\'s lower line and can also move down.',
    CoveragePct: 'How much of the bars\' highs and lows the channel must contain; the rest may stick out. A fraction: 0.95 = 95%.',
    MinBars: 'How short channels may get, in bars. Larger = fewer, longer channels.',
    MinWidthPct: 'Narrowest channel the strategy may trade, as a fraction of the price: 0.05 = 5%. Larger = fewer, wider channels. The widest channel is always kept, even when it is narrower.',
    MinAnnualYieldPct: 'Lowest slope per year of a channel the strategy may use, as a fraction, not a percent: −0.5 = −50% per year. Steeper falling channels are skipped. Any value of −1.0 or below means no lower limit.',
    MaxAnnualYieldPct: 'Highest slope per year of a channel the strategy may use, as a fraction, not a percent: 2.0 = 200% per year. Steeper rising channels are skipped. 100 or more means no upper limit.',
    WarmupBars: 'Number of bars at the start of the run without any signal: they only give the channels enough history.',
  },
  DropFromPeakStrategy: {
    LookbackPeriod: 'Number of bars used for the rolling peak (highest high). E.g. 10 DAY bars ≈ 2 trading weeks, 65 ≈ 3 calendar months.',
    DropPercent: 'Percent drop from the rolling peak that triggers an exit (LongClose). Only applies after a long position is already open.',
  },
  MeanReversionStrategy: {
    lookback: 'Number of bars in the rolling window used to compute the mean, standard deviation, and Z-score.',
    zEntry: 'Z-score entry threshold: opens a long once price falls this many standard deviations below the rolling mean (e.g. -2.0).',
    zExit: 'Z-score exit threshold: closes the position once price rises this many standard deviations above the rolling mean (e.g. 2.0).',
    rsiBuy: 'RSI must be below this value, alongside the Z-score condition, to confirm an oversold entry.',
    rsiSell: 'RSI must be above this value (with Z-score > 0.5) to confirm a mean-reversion exit.',
    volumeFactor: 'Entry requires the bar’s volume to exceed this fraction of the rolling average volume (e.g. 0.7 = 70% of the average).',
    rsiLength: 'Period, in bars, of the RSI indicator used by the buy/sell filters.',
  },
  SimpleStoplossStrategy: {
    StopLossPercent: 'Percent drop below the entry price that triggers a stop-loss exit.',
  },
};

// Fallback by bare param name, used if a strategy/param combo isn't listed above yet.
const GENERIC_PARAM_DESCRIPTIONS = {
  MinBars: 'Minimum number of bars required.',
  Length: 'Period, in bars, of the underlying indicator.',
};

// Thresholds of a constructed strategy (key Constructed:<id>@<v>), named R<rule>.C<cond>.<field>
// (screener architect.md "Конструктор стратегий" D5). Fixed by default (min = max = the value in
// the rule); set a range in Optimize to sweep one. Every field of constructedFormat's THRESHOLD_FIELDS
// has a text here (src/test/constructor/paramDescriptions.test.js).
const FIXED_NOTE = 'Fixed at the rule\'s value unless you set a range.';
const CONSTRUCTED_THRESHOLD_DESCRIPTIONS = {
  tolerancePct: 'Tolerance of the comparison, %: the right side is multiplied by (1 + tolerance / 100). Plus makes ">" stricter, minus loosens it.',
  'left.n': 'Length of the indicator on the left side of the comparison, in bars of its timeframe. The allowed range depends on the indicator.',
  'right.n': 'Length of the indicator on the right side of the comparison, in bars of its timeframe. The allowed range depends on the indicator.',
  'margin.k': 'Multiple of the margin: the right side is moved by this many times the margin\'s indicator (0..50).',
  'margin.n': 'Length of the margin\'s indicator, in bars of its timeframe.',
  'right.const': 'The constant on the right side of the comparison.',
  strength: 'Minimum zone strength of the Levels event (Support broken / Resistance reached), above 0 and up to 50: only zones at least this strong count. Higher = fewer, stronger levels.',
  bars: 'Within the last k bars, 1 to 250: the condition is met when the event happened on this bar or on any of the k − 1 bars before.',
};
const DAILY_LENGTH_DESCRIPTION = 'Length of the average, in days, not bars: the number of daily values in it, on every timeframe of the run.';
const BOUND_TEXT = {
  min: 'This is the lower bound: the condition is met only when the value is at least this number.',
  max: 'This is the upper bound: the condition is met only when the value is at most this number.',
};
const THRESHOLD_NAME_RE = /^(R\d+\.C\d+)\.(.+)$/;

/** `min` / `max` of a channel condition; `metric` null while the strategy's rules are not loaded. */
const channelBoundDescription = (bound, metric) => {
  const m = CHANNEL_METRIC_TEXTS[metric];
  const what = m ? `${m.label}. ${m.tooltip}`
    : 'Bound of a channel condition: a value measured on the price channel (position, slope, width, age, or whether it exists), in the unit of that value.';
  return `${what} ${BOUND_TEXT[bound]}`;
};

/** The text of a threshold field (`tolerancePct`, `min`, `left.position`), null for an unknown one. */
const thresholdDescription = (field, metric) => {
  if (BOUND_TEXT[field]) return channelBoundDescription(field, metric);
  const side = sideParamOf(field);
  if (side) return numberParamByName(side.name)?.description || `The ${side.name} of the ${side.side} value.`;
  return CONSTRUCTED_THRESHOLD_DESCRIPTIONS[field] || null;
};

// An axis of a constructed strategy ($Name, stage 3a): one parameter shared by its linked thresholds.
// stage 4c-2a: "_" between parts (`$Chh_BuyLow`), the constructor's AXIS_NAME_RE
const AXIS_RE = /^(?=.{2,33}$)\$[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;
const AXIS_DESCRIPTION = 'Axis (linked parameter): every threshold linked to it takes its value ($A, −$A or $A ± $B), so the optimizer sweeps it as ONE parameter. Its range here is the sweep in Optimize.';

/**
 * Tooltip of a parameter. `note`: the description the backend gives (an axis note of a constructed
 * strategy, StrategyInfoDTO.paramNotes) - wins over everything else. `metrics`: the channel metric
 * of each condition of the strategy (channelMetricsOf, `{"R1.C1": "SLOPE_PCT_YEAR"}`). `dailyLengths`: the names of
 * its lengths in days (dailyLengthsOf), an axis of such lengths too.
 * Null for an unknown parameter: InfoTooltip then shows no icon.
 */
export function getParamDescription(strategyName, paramName, note = null, metrics = null, dailyLengths = null) {
  if (note) return note;
  // the strategy's Min channel width (channelMinWidth.pct / .<timeframe>.atr …, stage 3 of designer_channel_min_width_v1 §8)
  const width = minWidthParamOf(paramName);
  if (width) return width.tf ? `${ownWidthTooltip(width.tf)} ${MIN_WIDTH_PARAM_TOOLTIP}` : MIN_WIDTH_PARAM_TOOLTIP;
  const confirm = confirmParamTooltip(paramName); // channelConfirm.bars / channelConfirm.atr
  if (confirm) return `${confirm} ${CONFIRM_SEARCH_TOOLTIP}`;
  const indicator = indicatorParamTooltip(paramName); // a number of an indicator, described by the server
  if (indicator) return indicator;
  if (AXIS_RE.test(paramName || '')) return dailyLengths?.has(paramName) ? `${AXIS_DESCRIPTION} Its values are days, not bars.` : AXIS_DESCRIPTION;
  const threshold = THRESHOLD_NAME_RE.exec(paramName || '');
  if (threshold) {
    const text = dailyLengths?.has(paramName) ? DAILY_LENGTH_DESCRIPTION : thresholdDescription(threshold[2], metrics?.[threshold[1]]);
    return text && `${text} ${FIXED_NOTE}`;
  }
  return (
    STRATEGY_PARAM_DESCRIPTIONS[strategyName]?.[paramName] ||
    GENERIC_PARAM_DESCRIPTIONS[paramName] ||
    null
  );
}

export const OPTIMIZE_FIELD_DESCRIPTIONS = {
  min: 'Lower bound of the grid-search range tried for this parameter.',
  max: 'Upper bound of the grid-search range tried for this parameter.',
  step: 'Increment between successive values tried within the Min–Max range.',
};
