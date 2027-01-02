// src/utils/displayLabels.js
//
// Constructor editor UX Stage B, sub-step B2 (screener logs/agents/architect.md §2, §5): the JS
// mirror of the backend's plain-English DISPLAY texts (`serviceImpl/condition/DisplayLabels` +
// the caption words of `EditorHelpTexts`): `R2 Sell: close is below the entry's stop`.
//
// The CODE captions (`ruleCaption`, `ruleConditionCaption`, `conditionCaption`, `levelsLegendLines`
// in constructedFormat.js / conditionFormat.js) are not touched: they stay the machine text and are
// shown in the ⓘ beside a display text. Both grammars are checked against one shared fixture
// (`src/test/fixtures/display_labels/display_labels.json`, a byte-identical copy of the backend's),
// so a drift fails `displayLabels.test.js` and the backend's `DisplayLabelsFixtureTest`.
//
// Modes (the timeframe word, owner Q1):
//   {kind: 'editor'}          - no run known: RUN unworded, a fixed DAY / WEEK operand worded;
//   {kind: 'run', runTf}      - a fixed operand worded only when its TF differs from the run's;
//   {kind: 'screener'}        - every fixed operand worded.
// A worded bar field / indicator is possessive (screener Problem 2b): `the current week's high`
// (+ ` (so far)` on a run shorter than the week), `the previous week's high`, `the high 3 weeks ago`.
// In a compare whose other side is worded, an unworded bar field / indicator is possessive of the
// run's `bar` in every mode: `the bar's close is above the previous week's high`.
// A kind this version does not know shows its code caption + " (not in this version)", never empty.

import { isLongerTimeframe, timeframeLabel } from '../api/timeframes';
import { ownKeyOf } from '../components/strategyConstructor/channelMinWidth';
import {
  applyLinks, pruneLinks, linkValue, isLevelEvent, isWithin, LEVEL_FIELDS, LEVELS_DEFAULTS, rearmOf,
  ANCHORED_KINDS, POSITION_WINDOW_KINDS, LEVEL_KIND, RUN_TF,
} from '../api/constructedApi';
import { FIELD_KINDS, CONST_KIND, descriptorOf, isDailyKind } from '../api/indicatorCatalog';
import { LEVELS_PARAM_TEXTS } from '../api/editorTexts';
import { MARGIN_SIGN_SYMBOL } from './margin';
import { channelReadsOf, positionWord, readsChannel } from './channelOperand';
import { levelsSpecsOf, levelsSpecOf, anyOperandCaption, anyConditionCaption, orderedLinkSuffixes } from '../components/strategyConstructor/constructedFormat';

/** The Unicode minus of display numbers. */
export const MINUS = '−';

export const EDITOR_MODE = Object.freeze({ kind: 'editor' });
export const SCREENER_MODE = Object.freeze({ kind: 'screener' });
/** The run mode of a run timeframe. */
export const runMode = (runTf) => ({ kind: 'run', runTf });

const NOT_IN_VERSION = ' (not in this version)';

// ---- words (EditorHelpTexts caption methods; keep in sync, the shared fixture checks) ----

const INDICATOR_WORDS = Object.freeze({
  SMA: 'SMA {n}',
  SMA_TILT: 'SMA {n} slope',
  RSI: 'RSI {n}',
  ATR: 'ATR {n}',
  ATR_PCT: 'ATR % {n}',
  ER: 'efficiency ratio {n}',
  IBS: 'IBS',
  CORR: 'correlation {n} with {b}',
  STDDEV: 'standard deviation ({n})',
});

// Average of N bars by what is averaged; absent = volume
const AVERAGE_WORDS = Object.freeze({ VOLUME: 'average volume ({n})', ATR_PCT: 'average ATR % ({n})' });

const KAIRI_WORDS = Object.freeze({
  PCT: 'distance from SMA {n} (%)',
  RATIO: 'close ÷ SMA {n}',
  ATR: 'distance from SMA {n} (ATR)',
});

// LOWEST / HIGHEST (architect lowest_highest_n v1 §2 item 7): `the lowest low of the last 3 weeks`
const RANGE_WORDS = Object.freeze({ LOWEST: { word: 'lowest', field: 'LOW' }, HIGHEST: { word: 'highest', field: 'HIGH' } });
const RANGE_FIELDS = Object.freeze({ LOW: 'low', HIGH: 'high', CLOSE: 'close' });

const OP_WORDS = Object.freeze({ GT: 'is above', GTE: 'is at or above', LT: 'is below', LTE: 'is at or below' });

const SIGNAL_WORDS = Object.freeze({
  LongOpen: 'Buy', LongClose: 'Sell', LongBlock: 'Block long entry', ShortOpen: 'Open short', ShortClose: 'Cover short',
});

const EVENT_WORDS = Object.freeze({
  BREAKOUT_UP: 'Breakout above a zone',
  CONFIRMED_RETEST: 'Breakout confirmed by a retest',
  CONFIRMED_RUNAWAY: 'Breakout confirmed by a runaway',
  CONFIRMED_BASE: 'Breakout confirmed by a base',
  CONFIRMED_ANY: 'Breakout confirmed (any way)',
  FAILED: 'Breakout failed',
  SUPPORT_BREAK: 'Support broken (strength ≥ {s})',
  RESISTANCE_REACHED: 'Resistance reached (strength ≥ {s})',
  BROKEN_DOWN: 'Confirmed zone broken down',
});

const EVENT_NOUNS = Object.freeze({
  BREAKOUT_UP: 'breakout',
  CONFIRMED_RETEST: 'retest-confirmed breakout',
  CONFIRMED_RUNAWAY: 'runaway breakout',
  CONFIRMED_BASE: 'base breakout',
  CONFIRMED_ANY: 'confirmed breakout',
  FAILED: 'failed breakout',
  SUPPORT_BREAK: 'support break (strength ≥ {s})',
  RESISTANCE_REACHED: 'resistance touch (strength ≥ {s})',
  BROKEN_DOWN: 'zone break-down',
});

const OUTPUT_WORDS = Object.freeze({
  IN_ZONE: 'inside a zone',
  SETUP_STOP: 'the setup stop',
  SETUP_ZONE_LINE: 'the setup zone line',
  SUPPORT_LINE: 'the support line',
  DIST_SUPPORT_ATR: 'the distance to support (ATR)',
  DIST_RESISTANCE_ATR: 'the distance to resistance (ATR)',
  OPEN_STOP: 'the stop if bought here',
  OPEN_LINE: 'the support line if bought here',
});

const METRIC_WORDS = Object.freeze({
  POSITION: 'position in channel',
  SLOPE_PCT_YEAR: 'slope (% per year)',
  WIDTH_PCT: 'width (% of price)',
  WIDTH: 'width (price)',
  AGE_BARS: 'age (bars)',
  EXISTS: 'existence (1 = yes)',
  TOUCHES_UPPER: 'touches of the upper line',
  TOUCHES_LOWER: 'touches of the lower line',
});

const CHANNEL_LEVEL_WORDS = Object.freeze({ 0: 'current', 1: 'parent', 2: 'grandparent' });

/** The channel detector defaults the backend compares with (ChannelSpec.DEFAULT). */
const CHANNEL_SPEC_DEFAULT = Object.freeze({ coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 });

// ---- numbers ----

/** A number of a draft (`''` / null / not a number → null). */
const toNum = (v) => {
  if (v === '' || v == null || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** `1e-7` → `0.0000001` (the plain form of BigDecimal.toPlainString). */
const plain = (s) => {
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(s);
  if (!m) return s;
  const [, sign, int, frac = '', expS] = m;
  const exp = Number(expS);
  const digits = int + frac;
  const point = int.length + exp;
  let out;
  if (point <= 0) out = `0.${'0'.repeat(-point)}${digits}`;
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
  else out = `${digits.slice(0, point)}.${digits.slice(point)}`;
  out = out.replace(/^0+(?=\d)/, '');
  if (out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '');
  return sign + out;
};

/** `0`, `−0.25`, `1.5`, `0.000001`: trailing zeros trimmed, Unicode minus; `?` when not a number. */
export const num = (v) => {
  const n = toNum(v);
  if (n == null) return '?';
  const s = plain(String(n === 0 ? 0 : n));
  return s.startsWith('-') ? MINUS + s.slice(1) : s;
};

/** A fraction as the editor's percent (`0.95` → `95`), 6 decimals at most. */
const pct = (v) => {
  const n = toNum(v);
  return n == null ? '?' : num(Math.round(n * 100 * 1e6) / 1e6);
};

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** A phrase without its leading article (`the setup stop` → `setup stop`). */
export const bare = (phrase) => (phrase.startsWith('the ') ? phrase.slice(4) : phrase);

// ---- options: mode + Levels set tags ----

const tfWordOf = (tf) => timeframeLabel(tf).toLowerCase();

/**
 * The TF an operand is worded with in the mode, null when unworded (RUN: the run's own TF; a fixed
 * TF equal to the run's in run mode).
 */
const wordedTf = (tf, mode) => {
  if (!tf || tf === RUN_TF) return null;
  if (mode?.kind === 'run' && tf === mode.runTf) return null;
  return tf;
};

const specKey = (spec) => JSON.stringify(levelsSpecOf(spec, LEVELS_DEFAULTS));

/**
 * The Min channel width the texts of a run do not repeat (architect_channel_width_backtest_v1 §4), as a function of a
 * channel's timeframe: the strategy's setting, else the one width of its own conditions (one, or one for each timeframe), as `{pct}` / `{atr}`; own conditions with different widths → null = every channel names its own; no own channel
 * read → the default (a linked filter names another width).
 */
const runWidthOf = (rules, runTf, setting) => {
  const num2 = (v) => (v == null ? null : Number(v.toFixed(6)));
  if (setting) {
    const key = setting.unit === 'ATR' ? 'atr' : 'pct';
    return (tf) => ({ [key]: num2(toNum(setting[ownKeyOf(tf === RUN_TF ? runTf : tf)]) ?? toNum(setting.value)) });
  }
  const own = (rules || []).flatMap((r) => (r.conditions || []).flatMap((rc) => (rc.fromFilter != null ? [] : channelReadsOf(rc.condition))))
    .map(({ at }) => ({ tf: at.tf || RUN_TF, pct: num2((toNum(at.channel?.minWidthPct) ?? CHANNEL_SPEC_DEFAULT.minWidthPct) * 100) }));
  if (own.length === 0) return () => ({ pct: CHANNEL_SPEC_DEFAULT.minWidthPct * 100 });
  const widths = (list) => [...new Set(list.map((x) => x.pct))];
  if (widths(own).length === 1) return () => ({ pct: own[0].pct });
  if (own.some((x) => x.tf === RUN_TF) || own.some((x) => own.some((y) => y.tf === x.tf && y.pct !== x.pct))) return () => null;
  const byTf = Object.fromEntries(own.map((x) => [x.tf, x.pct]));
  return (tf) => {
    const pct = byTf[tf === RUN_TF ? runTf : tf];
    return pct == null ? null : { pct };
  };
};

/**
 * The display options of a strategy's texts: `{mode, tagOf}`, `tagOf(spec)` = ` [Levels set n]`
 * when the rules have 2+ distinct Levels specs (links applied at the axes' values), else ''. `setting`: the strategy's
 * Min channel width `{unit, value, <own key>?}`, for the texts of a run. `strategyKeys`: the detector fields the strategy
 * decides (`coveragePct`, …), not printed at its own conditions.
 */
export const displayOpts = (rules, axes = [], baseMode = EDITOR_MODE, { minWidthDecides = false, setting = null, strategyKeys = null } = {}) => {
  // one Min channel width per strategy (architect_channel_min_width_v1 §3 "Condition texts"): when the strategy
  // decides, a condition's own min width has no effect and is not printed
  let mode = minWidthDecides ? { ...baseMode, minWidthDecides: true } : baseMode;
  if (strategyKeys?.length) mode = { ...mode, strategyKeys };
  if (mode.kind === 'run') mode = { ...mode, widthOf: runWidthOf(rules, mode.runTf, setting) };
  const specs = levelsSpecsOf(rules || [], axes || [], LEVELS_DEFAULTS);
  if (specs.length < 2) return { mode, tagOf: () => '' };
  return {
    mode,
    tagOf: (spec) => {
      const k = specKey(spec);
      const i = specs.findIndex((x) => x.key === k);
      return i < 0 ? '' : ` [Levels set ${i + 1}]`;
    },
  };
};

const optsOf = (opts) => ({ mode: opts?.mode || EDITOR_MODE, tagOf: opts?.tagOf || (() => '') });

// ---- operands ----

/** `close`; −1 `the previous close`; −n `close n bars ago`. */
const offsetWords = (phrase, offset) => {
  const off = toNum(offset) || 0;
  if (off === 0) return phrase;
  if (off === -1) return `the previous ${phrase}`;
  return `${phrase} ${Math.abs(off)} bars ago`;
};

/** `the current week's high` / `the previous week's high` / `the high 3 weeks ago` (unit `bar`: `the bar's close`). */
const possessive = (phrase, offset, unit, head0, tail0) => {
  const off = toNum(offset) || 0;
  if (off === 0) return `${head0}${unit}'s ${phrase}${tail0}`;
  if (off === -1) return `the previous ${unit}'s ${phrase}`;
  const k = Math.abs(off);
  return `the ${phrase} ${k} ${k === 1 ? unit : `${unit}s`} ago`;
};

/**
 * A bar field / indicator phrase with its offset and TF (backend DisplayLabels.timed): worded →
 * possessive of the TF word (` (so far)` at offset 0 on a shorter run); unworded and `runPossessive`
 * → possessive of `bar`; otherwise offsetWords.
 */
const timed = (phrase, offset, tf, mode, runPossessive) => {
  const w = wordedTf(tf, mode);
  if (w != null) {
    const soFar = mode?.kind === 'run' && mode.runTf && isLongerTimeframe(w, mode.runTf)
      ? ' (so far)' : '';
    return possessive(phrase, offset, tfWordOf(w), 'the current ', soFar);
  }
  if (runPossessive) return possessive(phrase, offset, 'bar', 'the ', '');
  return offsetWords(phrase, offset);
};

/** A Levels output's offset: ` of the previous bar` / ` n bars ago`. */
const levelOffset = (offset) => {
  const off = toNum(offset) || 0;
  if (off === 0) return '';
  return off === -1 ? ' of the previous bar' : ` ${Math.abs(off)} bars ago`;
};

/** ` (up to the previous bar)` / ` (up to n bars ago)`; nothing for lag 0. */
const lagWords = (lag) => {
  const l = toNum(lag) || 0;
  if (l === 0) return '';
  return l === 1 ? ' (up to the previous bar)' : ` (up to ${l} bars ago)`;
};

const strengthWords = (pattern, s) => {
  if (!pattern.includes('{s}')) return pattern;
  const v = toNum(s);
  return v == null ? pattern.replace(' (strength ≥ {s})', '') : pattern.replace('{s}', num(v));
};

/** `SMA 50`, `correlation 60 with QQQ`, `distance from SMA 20 (ATR)`; null for a kind no indicator. */
const indicatorWords = (o) => {
  const n = toNum(o.n);
  const nText = n == null ? '?' : String(n);
  let pattern = null;
  if (o.kind === 'KAIRI') {
    const mode = typeof o.mode === 'string' && o.mode ? o.mode : 'PCT';
    pattern = KAIRI_WORDS[mode];
    if (!pattern) return null;
  } else if (o.kind === 'AVERAGE') {
    pattern = AVERAGE_WORDS[typeof o.mode === 'string' && o.mode ? o.mode : 'VOLUME'];
    if (!pattern) return null;
  } else {
    pattern = INDICATOR_WORDS[o.kind] || null;
  }
  if (pattern == null) {
    const d = descriptorOf(o.kind);
    if (!d) return null;
    const name = d.displayName || o.kind;
    return n == null ? name : `${name} ${n}`;
  }
  const benchmark = typeof o.benchmark === 'string' && o.benchmark ? o.benchmark : 'SPY';
  return pattern.replace('{n}', nText).replace('{b}', benchmark);
};

/**
 * LOWEST / HIGHEST: the window in its own words, no trailing ` (week)`: the unit is `bar` for RUN
 * (and the run's own TF in run mode), else the TF word (`week`), plural unless the count is 1. Offset 0 `the lowest low of the last 3
 * weeks`; −1 `the lowest low of the 3 weeks before`; −k `the lowest low of 3 weeks, ending k weeks
 * back`. null for a field this version does not know.
 */
const rangeText = (o, mode) => {
  const r = RANGE_WORDS[o.kind];
  const fieldCode = typeof o.mode === 'string' && o.mode ? o.mode : r.field;
  const field = RANGE_FIELDS[fieldCode];
  if (!field) return null;
  const n = toNum(o.n);
  const nText = n == null ? '?' : String(n);
  const tf = o.tf || RUN_TF;
  const w = wordedTf(tf, mode);
  const unit = w == null ? 'bar' : tfWordOf(w);
  const units = (count) => (count === 1 ? unit : `${unit}s`);
  const off = Math.abs(toNum(o.offset) || 0);
  const head = `the ${r.word} ${field} of`;
  if (off === 0) return `${head} the last ${nText} ${units(n)}`;
  if (off === 1) return `${head} the ${nText} ${units(n)} before`;
  return `${head} ${nText} ${units(n)}, ending ${off} ${units(off)} back`;
};

// Channel width by its form: in price, in % of price
const CHANNEL_WIDTH_WORDS = Object.freeze({ PRICE: 'the width', PCT: 'the width (%)' });

/** An indicator named with its window in brackets: its offset follows a comma (backend DisplayLabels.window). */
const WINDOW_KINDS = Object.freeze(['STDDEV', 'AVERAGE']);
const isWindow = (o) => WINDOW_KINDS.includes(o?.kind);

/** `average volume (20)`, `average volume (20), previous bar`, `standard deviation (20), 3 weeks ago`, `…, current week (so far)`. */
const windowText = (o, mode) => {
  const phrase = indicatorWords(o);
  if (phrase == null) return unknownOperand(o);
  const w = wordedTf(o.tf, mode);
  const unit = w == null ? 'bar' : tfWordOf(w);
  const off = Math.abs(toNum(o.offset) || 0);
  if (off > 1) return `${phrase}, ${off} ${unit}s ago`;
  if (off === 1) return `${phrase}, previous ${unit}`;
  if (w == null) return phrase;
  return `${phrase}, current ${unit}${mode?.kind === 'run' && mode.runTf && isLongerTimeframe(w, mode.runTf) ? ' (so far)' : ''}`;
};

/** What of the channel an operand reads: `the upper line`, `the width (%)`; null for a form this version does not know. */
const channelPartText = (o) => {
  if (o.kind === 'CH_WIDTH') return CHANNEL_WIDTH_WORDS[o.mode || 'PRICE'] || null;
  const word = positionWord(o.params?.position);
  if (/^(upper line|lower line|middle)$/.test(word)) return `the ${word}`;
  return word ? `the line ${word}` : `the ${lowerFirst(descriptorOf(o.kind)?.displayName || o.kind)}`;
};

/**
 * An operand that reads a channel: `the upper line of the current channel`, `the middle of the parent channel on the
 * previous bar`, `the width of the current week channel`; non-default detector settings
 * follow in brackets, as in a channel condition.
 */
const channelValueText = (o, mode) => {
  const part = channelPartText(o);
  if (part == null) return unknownOperand(o);
  const level = toNum(o.level) ?? 0;
  const w = wordedTf(o.tf, mode);
  const unit = w == null ? 'bar' : tfWordOf(w);
  const off = Math.abs(toNum(o.offset) || 0);
  const when = off === 0 ? '' : off === 1 ? ` on the previous ${unit}` : `, ${off} ${unit}s ago`;
  return `${part} of the ${CHANNEL_LEVEL_WORDS[level] || `depth ${level}`}${w == null ? '' : ` ${unit}`} channel${when}${detectorText(o.channel, mode, o.tf)}`;
};

/** An interest rate: `US 2Y yield slope (20 days)`, `the previous day's US 2Y yield`, `US 2Y yield 3 days ago`. */
const dailyValueText = (o) => {
  const n = toNum(o.n);
  const name = `${descriptorOf(o.kind).displayName}${descriptorOf(o.kind).params.length ? ` (${n ?? '?'} days)` : ''}`;
  const off = Math.abs(toNum(o.offset) || 0);
  if (off === 0) return name;
  return off === 1 ? `the previous day's ${name}` : `${name} ${off} days ago`;
};

const unknownOperand = (o) => `${anyOperandCaption(o, null)}${NOT_IN_VERSION}`;

const NEVER_SIDE_KINDS = Object.freeze([CONST_KIND, LEVEL_KIND, 'BARS_SINCE', 'STICKY_SINCE_ENTRY', 'TRAIL_ATR_SINCE_ENTRY']);
const WRAPPER_KINDS = Object.freeze(['AT_LAST', ...ANCHORED_KINDS, 'AT_ENTRY', ...POSITION_WINDOW_KINDS]);

/**
 * Whether an operand's phrase names a TF other than the run's (`'worded'`), is a bar field /
 * indicator on the run's own TF (`'unworded'`), or neither (CONST, Levels outputs, bars since,
 * sticky / trailing stop, unknown kinds: null). A wrapper as its inner operand; LOWEST / HIGHEST
 * are worded or neither (backend DisplayLabels.worded / unworded).
 */
const sideOf = (o, mode) => {
  if (!o || !o.kind || NEVER_SIDE_KINDS.includes(o.kind) || isDailyKind(o.kind)) return null;
  if (WRAPPER_KINDS.includes(o.kind)) return sideOf(o.x, mode);
  if (readsChannel(o)) return wordedTf(o.tf, mode) != null ? 'worded' : null;
  const isField = FIELD_KINDS.includes(o.kind);
  if (!isField && !RANGE_WORDS[o.kind] && indicatorWords(o) == null) return null;
  if (wordedTf(o.tf, mode) != null) return 'worded';
  return RANGE_WORDS[o.kind] ? null : 'unworded';
};

/** The phrase of an operand: `close`, `the previous week's SMA 10`, `the entry's stop`, … */
export const operandText = (o, opts, runPossessive = false) => {
  const { mode, tagOf } = optsOf(opts);
  if (!o || !o.kind) return '?';
  const k = o.kind;
  const rp = runPossessive;
  if (FIELD_KINDS.includes(k)) return timed(k.toLowerCase(), o.offset, o.tf, mode, rp);
  if (k === CONST_KIND) return num(o.value);
  if (k === LEVEL_KIND) {
    const w = OUTPUT_WORDS[o.output];
    return w ? w + levelOffset(o.offset) + tagOf(o.levels) : unknownOperand(o);
  }
  if (k === 'AT_LAST') return `${operandText(o.x, opts, rp)} at ${anchorText(o.a, opts)}`;
  if (ANCHORED_KINDS.includes(k)) {
    const word = k === 'MAX_SINCE' ? 'highest' : 'lowest';
    return `the ${word} ${bare(operandText(o.x, opts, rp))} since ${anchorText(o.a, opts)}${lagWords(o.lag)}`;
  }
  if (k === 'BARS_SINCE') return `bars since ${anchorText(o.a, opts)}`;
  if (k === 'AT_ENTRY') {
    const x = o.x;
    if (x?.kind === LEVEL_KIND && (toNum(x.offset) || 0) === 0) {
      if (x.output === 'OPEN_STOP') return `the entry's stop${tagOf(x.levels)}`;
      if (x.output === 'OPEN_LINE') return `the entry's support line${tagOf(x.levels)}`;
    }
    // LOWEST / HIGHEST at −1: "the lowest low of the 3 weeks before entry" (backend DisplayLabels D7)
    if (RANGE_WORDS[x?.kind] && (toNum(x.offset) || 0) === -1) {
      const r = rangeText(x, optsOf(opts).mode);
      if (r != null) return `${r} entry`;
    }
    return `${operandText(x, opts, rp)} at entry`;
  }
  if (POSITION_WINDOW_KINDS.includes(k)) {
    const word = k === 'MAX_SINCE_ENTRY' ? 'highest' : 'lowest';
    return `the ${word} ${bare(operandText(o.x, opts, rp))} since entry${lagWords(o.lag)}`;
  }
  if (k === 'STICKY_SINCE_ENTRY') return `the entry's sticky support${tagOf(o.levels)}`;
  // P1 S0 (backend DisplayLabels): "the trailing stop 1.2 × ATR(14, day) below the highest close since entry"
  if (k === 'TRAIL_ATR_SINCE_ENTRY') {
    const atrWord = tfWordOf(o.atrTf || 'DAY');
    const x = String(o.x?.kind || 'CLOSE').toLowerCase();
    return `the trailing stop ${num(o.k)} × ATR(${o.n ?? '?'}, ${atrWord}) below the highest ${x} since entry`;
  }
  if (RANGE_WORDS[k]) return rangeText(o, mode) ?? unknownOperand(o);
  if (isWindow(o)) return windowText(o, mode);
  if (readsChannel(o)) return channelValueText(o, mode);
  if (isDailyKind(k)) return dailyValueText(o);
  const ind = indicatorWords(o);
  return ind == null ? unknownOperand(o) : timed(ind, o.offset, o.tf, mode, rp);
};

/**
 * The indicator of a margin: `ATR 14`, `ATR 14 of the previous bar`, `ATR 14 3 bars ago`; on a worded
 * timeframe `ATR 14 of the current week` / `of the previous week`. A channel width, a standard deviation and an average have
 * their own phrase.
 */
const marginOfText = (o, mode) => {
  if (isWindow(o)) return windowText(o, mode);
  if (readsChannel(o)) return channelValueText(o, mode);
  const phrase = o ? indicatorWords(o) : null;
  if (phrase == null) return o ? unknownOperand(o) : '?';
  const w = wordedTf(o.tf, mode);
  const unit = w == null ? 'bar' : tfWordOf(w);
  const off = Math.abs(toNum(o.offset) || 0);
  if (off === 1) return `${phrase} of the previous ${unit}`;
  if (off > 1) return `${phrase}, ${off} ${unit}s ago`;
  if (w == null) return phrase;
  const soFar = mode?.kind === 'run' && mode.runTf && isLongerTimeframe(w, mode.runTf) ? ' (so far)' : '';
  return `${phrase} of the current ${unit}${soFar}`;
};

/** `2 × ATR 14 of the previous bar`. */
const multipleText = (m, mode) => `${num(m.k)} × ${marginOfText(m.of, mode)}`;

/** ` + 2 × ATR 14 of the previous bar`, '' without a margin. */
const marginText = (m, mode) => (m ? ` ${MARGIN_SIGN_SYMBOL[m.sign] || '?'} ${multipleText(m, mode)}` : '');

/** `the last confirmed breakout` / `the last time “close is above SMA 50”`. */
const anchorText = (a, opts) => {
  const { tagOf } = optsOf(opts);
  if (isLevelEvent(a)) {
    const noun = EVENT_NOUNS[a.event];
    if (!noun) return `the last ${anyConditionCaption(a, null, { bare: true })}${NOT_IN_VERSION}`;
    return `the last ${strengthWords(noun, a.strength)}${tagOf(a.levels)}`;
  }
  return `the last time “${conditionText(a, opts)}”`;
};

// ---- client-side errors (Stage B3, F-B3a.4) ----

/** What a value of a unit is, as a predicate: `is a price`, `is in ATR multiples`. */
const UNIT_IS = Object.freeze({
  PRICE: 'is a price',
  PRICE_RANGE: 'is a price range',
  VOLUME: 'is a volume',
  PERCENT: 'is a %',
  RATIO: 'is a ratio',
  BARS: 'is a bar count',
  YIELD_PCT: 'is in % a year',
  PP_PER_DAY: 'is in pp per day',
  ATR_MULTIPLE: 'is in ATR multiples',
});
const unitIs = (u) => UNIT_IS[u] || `is in ${String(u).toLowerCase()}`;

/**
 * The plain sentence of a unit clash of a comparison, without advice:
 * `Different units: “ATR 14” is a price range, “close” is a price`. `opts` as operandText (editor
 * mode in the constructor, screener mode in a filter).
 */
export const unitClashText = (left, leftUnit, right, rightUnit, opts) => `Different units: “${operandText(left, opts)}” ${unitIs(leftUnit)}, `
  + `“${operandText(right, opts)}” ${unitIs(rightUnit)}`;

// ---- conditions ----

/** `a long is open`: exactly `AT_ENTRY(any X) > 0`, tolerance 0, no margin (owner Q2). */
export const isLongFlag = (c) => c?.left?.kind === 'AT_ENTRY' && c.op === 'GT' && c.right?.kind === CONST_KIND
  && toNum(c.right.value) === 0 && (toNum(c.tolerancePct) || 0) === 0 && !c.margin;

const compareText = (c, opts) => {
  if (isLongFlag(c)) return 'a long is open';
  const { mode } = optsOf(opts);
  const ls = sideOf(c.left, mode);
  const rs = sideOf(c.right, mode);
  let right = operandText(c.right, opts, ls === 'worded' && rs === 'unworded');
  const tol = toNum(c.tolerancePct) || 0;
  if (tol !== 0) right = `${num(100 + tol)} % of ${right}`;
  // "0 + 7 × ATR 14" is said as "7 × ATR 14", by value (a linked 0 too); a minus keeps the zero
  const noZero = c.margin?.sign === 'PLUS' && tol === 0 && c.right?.kind === CONST_KIND && toNum(c.right.value) === 0;
  right = noZero ? multipleText(c.margin, mode) : `${right}${marginText(c.margin, mode)}`;
  return `${operandText(c.left, opts, rs === 'worded' && ls === 'unworded')} ${OP_WORDS[c.op] || c.op || '?'} ${right}`;
};

/** ` (coverage 90 %, min age 30 bars)`: the detector fields that differ from the default. */
const detectorText = (s, mode = null, tf = RUN_TF) => {
  if (!s || typeof s !== 'object') return '';
  const d = CHANNEL_SPEC_DEFAULT;
  const parts = [];
  const differs = (k) => toNum(s[k]) != null && toNum(s[k]) !== d[k] && !mode?.strategyKeys?.includes(k);
  if (differs('coveragePct')) parts.push(`coverage ${pct(s.coveragePct)} %`);
  if (differs('minBars')) parts.push(`min length ${toNum(s.minBars)} bars`);
  // a screener filter's value reads the filter's Min Width (stage 4): its own number has no effect, not printed;
  // a condition linked from an × ATR filter carries `minWidthAtr`: "min width 7 × ATR"
  // the texts of a run: "channels from 10 % wide", only where the width is not the run's (the checklist header names it)
  const ownWidth = !mode?.minWidthDecides && mode?.kind !== 'screener';
  if (mode?.kind === 'run') {
    const ref = mode.widthOf ? mode.widthOf(tf || RUN_TF) : { pct: d.minWidthPct * 100 };
    const atr = toNum(s.minWidthAtr);
    const w = pct(s.minWidthPct ?? d.minWidthPct);
    if (atr != null ? ref?.atr !== atr : ref?.pct == null || pct(ref.pct / 100) !== w) {
      parts.push(`channels from ${atr != null ? `${atr} × ATR` : `${w} %`} wide`);
    }
  } else if (ownWidth && toNum(s.minWidthAtr) != null) parts.push(`min width ${toNum(s.minWidthAtr)} × ATR`);
  else if (ownWidth && differs('minWidthPct')) parts.push(`min width ${pct(s.minWidthPct)} %`);
  if (differs('minAgeBars')) parts.push(`min age ${toNum(s.minAgeBars)} bars`);
  return parts.length ? ` (${parts.join(', ')})` : '';
};

const channelText = (c, opts) => {
  const { mode } = optsOf(opts);
  let out = '';
  if (c.tf && c.tf !== RUN_TF && !(mode.kind === 'run' && c.tf === mode.runTf)) out += `${tfWordOf(c.tf)} `;
  const level = toNum(c.level) ?? 0;
  out += `${CHANNEL_LEVEL_WORDS[level] || `depth ${level}`} channel`;
  const min = toNum(c.min);
  const max = toNum(c.max);
  if (c.metric === 'EXISTS' && min === 0 && max === 0) out += ' does not exist';
  else if (c.metric === 'EXISTS' && min != null && min >= 1 && (max == null || max >= 1)) out += ' exists';
  else {
    out += `: ${METRIC_WORDS[c.metric] || `${c.metric}${NOT_IN_VERSION}`}`;
    if (min != null && max != null) out += ` is between ${num(min)} and ${num(max)}`;
    else if (min != null) out += ` is at least ${num(min)}`;
    else if (max != null) out += ` is at most ${num(max)}`;
  }
  return out + detectorText(c.channel || (mode.kind === 'run' ? {} : null), mode, c.tf);
};

const eventText = (c, opts, first) => {
  const { tagOf } = optsOf(opts);
  const w = EVENT_WORDS[c.event];
  const s = w ? strengthWords(w, c.strength) + tagOf(c.levels)
    : `${anyConditionCaption(c, null)}${NOT_IN_VERSION}`;
  return first ? s : lowerFirst(s);
};

/**
 * The sentence of a condition; `first` false lower-cases a leading Levels event
 * (`… and breakout confirmed (any way)`).
 */
export const conditionText = (c, opts, first = true) => {
  if (!c) return '?';
  if (c.type === 'COMPARE') return compareText(c, opts);
  if (isLevelEvent(c)) return eventText(c, opts, first);
  if (isWithin(c)) {
    const bars = toNum(c.bars);
    return `${conditionText(c.of, opts, first)} within the last ${bars === 1 ? 'bar' : `${bars == null ? '?' : bars} bars`}`;
  }
  if (c.type === 'CHANNEL_METRIC') return channelText(c, opts);
  if (c.type === 'STRATEGY') return strategyConditionText(c, opts);
  return `${anyConditionCaption(c, null)}${NOT_IN_VERSION}`;
};

// ---- stage 4d: the STRATEGY condition (backend DisplayLabels.condition, architect_constructor_stage4d_v2 §5.4) ----

const STRATEGY_STATE_WORDS = Object.freeze({
  ENTRY: () => 'bought on the basis bar',
  EXIT: () => 'sold on the basis bar',
  IN_LONG: () => 'is in a long after the basis bar',
  FLAT: () => 'has no long after the basis bar',
  // always "N bars" (the backend canonicalizes ENTRY_WITHIN 1 to ENTRY)
  ENTRY_WITHIN: (s) => `bought within the last ${toNum(s.bars) == null ? '?' : toNum(s.bars)} bars and is still long`,
  RULE: (s, opts) => {
    const type = opts?.ruleSignalType ? opts.ruleSignalType(s.rule) : null;
    return `rule ${s.rule || '?'}${type ? ` (${signalWord(type)})` : ''} holds on the basis bar`;
  },
});

/**
 * `“Level breakout (bricks) · base” v1 (day) bought on the basis bar · from 2020-01-01 · values from
 * case #321 (QQQ)`. The RULE state names the rule's signal (`rule R1 (Buy) holds …`) when
 * `opts.ruleSignalType(label)` knows it (the stored version's rules; the server text always does).
 */
export const strategyConditionText = (c, opts) => {
  const s = c?.strategy || {};
  const m = /@(\d+)$/.exec(s.key || '');
  const name = s.name || (s.key ? s.key : 'strategy');
  const words = STRATEGY_STATE_WORDS[s.state];
  let out = `“${name}”${m ? ` v${m[1]}` : ''} (${tfWordOf(c?.tf || '?')}) ${words ? words(s, opts) : `${s.state || '?'}${NOT_IN_VERSION}`}`;
  if (s.anchor) out += ` · from ${s.anchor}`;
  if (s.source && s.source.caseId != null) out += ` · values from case #${s.source.caseId}${s.source.ticker ? ` (${s.source.ticker})` : ''}`;
  return out;
};

/**
 * A screener filter condition (every operand worded). `ruleSignalType(label)` (optional): the signal
 * type of a rule of a strategy condition's version, for the RULE state's word.
 */
export const screenerConditionText = (c, { ruleSignalType = null } = {}) => conditionText(c, { mode: SCREENER_MODE, ruleSignalType });

// ---- rules ----

/** `R2 Sell` (`R(new) Buy` for an unsaved rule). */
export const ruleHead = (rule) => `${rule?.id != null ? `R${rule.id}` : 'R(new)'} ${SIGNAL_WORDS[rule?.signalType] || rule?.signalType || '?'}`;

/** The signal word of a type (`LongClose` → `Sell`); the type itself when unknown. */
export const signalWord = (type) => SIGNAL_WORDS[type] || type;

const appliedOf = (rc, axes) => applyLinks(rc?.condition, pruneLinks(rc?.condition, rc?.links), axes);

/** A Levels-field link path (`levels.x`, `right.a.levels.x`): never shown in a rule text (Q3). */
const isLevelsField = (suffix) => suffix.startsWith('levels.') || suffix.includes('.levels.');

/** The order the backend compiles a condition's thresholds in (ConstructedThresholds.compile). */

/** `Gap = 2`, `−Gap = −2`, `Fast + Spread = 30` (no `$`). */
const displayNote = (terms, axes) => {
  const expr = terms.map((t, i) => {
    const name = String(t.axis).replace(/\$/g, '');
    if (i === 0) return `${t.sign < 0 ? MINUS : ''}${name}`;
    return `${t.sign < 0 ? ` ${MINUS} ` : ' + '}${name}`;
  }).join('');
  return `${expr} = ${num(linkValue(terms, axes))}`;
};

/** The non-Levels link notes of a rule condition, in the backend's order. */
const otherNotes = (rc, axes) => {
  const links = pruneLinks(rc?.condition, rc?.links);
  const live = Object.keys(links).filter((s) => !isLevelsField(s));
  return orderedLinkSuffixes(live).map((s) => displayNote(links[s], axes));
};

/** A condition linked from a filter keeps the filter's numbers, so its text names them whatever the strategy decides. */
const optsFor = (rc, opts) => (rc?.fromFilter != null && opts?.mode?.strategyKeys ? { ...opts, mode: { ...opts.mode, strategyKeys: null } } : opts);

/** The sentence of one rule condition `{condition, links}` at the axes' values (no link notes). */
export const ruleConditionText = (rc, axes, opts, first = true) => conditionText(appliedOf(rc, axes), optsFor(rc, opts), first);

/** The display name of a linked filter: `filter «Rising channel, lower quarter» v2` (backend FilterLink.label). */
export const linkedFilterName = (link) => `filter «${link?.name || 'filter'}»${link?.version != null ? ` v${link.version}` : ''}`;

/** Mirror of the backend's signal display comment: a linked group collapsed to `filter «X» v2 passed` (owner Q3). */
export const linkedPassedText = (link) => `${linkedFilterName(link)} passed`;

/** Mirror of the backend's next-bar suffix: ` (filter «X» v2)` after a linked condition's text, '' for an own one. */
export const linkedSuffixText = (rule, index) => {
  const c = rule?.conditions?.[index];
  const l = c?.fromFilter != null ? (rule.filterLinks || []).find((x) => x.filterId === c.fromFilter) : null;
  return l ? ` (${linkedFilterName(l)})` : '';
};

/**
 * Stage 4c-2b: the clauses of a rule in order, a linked filter's conditions as ONE clause
 * `filter «X» v2 (c1 and c2 …)` at its first condition (the preview rule text in full, owner Q3);
 * own conditions as `own(rc, i, first)` gives them. A rule without links → its plain clauses.
 * As the backend's DisplayLabels.clauses: an own condition is `first` only at index 0, a group's
 * inner sentences never are.
 */
const clausesOf = (rule, axes, opts, own, collapse = false) => {
  const links = rule?.filterLinks || [];
  const conds = rule?.conditions || [];
  const done = new Set();
  const out = [];
  conds.forEach((rc, i) => {
    const link = rc?.fromFilter != null ? links.find((l) => l.filterId === rc.fromFilter) : null;
    if (!link) {
      out.push(own(rc, i, i === 0));
      return;
    }
    if (done.has(link.filterId)) return;
    done.add(link.filterId);
    const inner = conds.filter((x) => x?.fromFilter === link.filterId)
      .map((x) => ruleConditionText(x, axes, opts, false)).join(' and ');
    out.push(collapse ? linkedPassedText(link) : `${linkedFilterName(link)} (${inner})`);
  });
  return out;
};

/**
 * The signal display comment of a rule without confirm notes / other rules (the backend's
 * `displayComment`, its linked groups collapsed): `R1 Buy: filter «X» v2 passed and close is above SMA 50`.
 */
export const ruleCommentText = (rule, axes, opts) => `${ruleHead(rule)}: ${clausesOf(rule, axes, opts,
  (rc, i, first) => ruleConditionText(rc, axes, opts, first), true).join(' and ')}`;

/** `c1 and c2` (no head, no links). */
const sentences = (rule, axes, opts) => clausesOf(rule, axes, opts,
  (rc, i, first) => ruleConditionText(rc, axes, opts, first)).join(' and ');

/** `R2 Sell: close is below the entry's stop` (no link notes). */
export const ruleSentence = (rule, axes, opts) => {
  const body = sentences(rule, axes, opts);
  return `${ruleHead(rule)}: ${body || '(no conditions)'}`;
};

/**
 * The rule body without its head, each condition followed by its non-Levels link notes
 * (`(RegimeLength = 50)`, de-duplicated within the rule; Levels-field links never, owner Q3).
 */
export const ruleBodyText = (rule, axes, opts) => {
  const seen = new Set();
  return clausesOf(rule, axes, opts, (rc, i, first) => {
    const s = ruleConditionText(rc, axes, opts, first);
    const parts = otherNotes(rc, axes).filter((p) => p && !seen.has(p) && seen.add(p));
    return parts.length ? `${s} (${parts.join(', ')})` : s;
  }).join(' and ');
};

/** The editor caption of a rule: `R1 Buy: close is above SMA 50 (RegimeLength = 50)`. */
export const ruleText = (rule, axes, opts) => {
  const body = ruleBodyText(rule, axes, opts);
  return `${ruleHead(rule)}: ${body || '(no conditions)'}`;
};

// ---- Levels legend ----

const levelsLabel = (f) => LEVELS_PARAM_TEXTS[f]?.label || f;

/** The changed fields (or `default settings`), then re-arm and take-profit. */
const specSummary = (spec) => {
  const d = LEVELS_DEFAULTS;
  const parts = LEVEL_FIELDS.filter((f) => f !== 'takeProfitStrength')
    .filter((f) => toNum(spec?.[f]) != null && toNum(spec[f]) !== Number(d[f]))
    .map((f) => `${levelsLabel(f)} ${num(spec[f])}`);
  if (!parts.length) parts.push('default settings');
  if (rearmOf(spec, d.rearm)) {
    parts.push('re-arm');
    const tp = toNum(spec?.takeProfitStrength) || 0;
    if (tp > 0) parts.push(`take-profit ${num(tp)}`);
  } else {
    parts.push('no re-arm');
  }
  return parts.join(' · ');
};

/** `BaseMinBars = 5` per axis read by a linked Levels field, in axis order (owner Q3). */
const levelsAxisNotes = (rules, axes) => {
  const used = new Set();
  (rules || []).forEach((r) => (r.conditions || []).forEach((rc) => {
    Object.entries(pruneLinks(rc?.condition, rc?.links)).forEach(([suffix, terms]) => {
      if (isLevelsField(suffix)) terms.forEach((t) => used.add(t.axis));
    });
  }));
  return (axes || []).filter((a) => used.has(a.name)).map((a) => `${String(a.name).replace(/\$/g, '')} = ${num(a.value)}`);
};

/**
 * The Levels legend: one line per distinct spec (`Levels: default settings · re-arm · take-profit 4`,
 * `Levels set 2: Min zone strength 2 · Stop buffer, ATR 0.25 · no re-arm`), then once
 * `Levels axes: BaseMinBars = 5 · …` when Levels fields are linked. Empty without Levels.
 */
export const levelsLegendText = (rules, axes = []) => {
  const specs = levelsSpecsOf(rules || [], axes || [], LEVELS_DEFAULTS);
  if (!specs.length) return [];
  const out = specs.map((x, i) => `${specs.length < 2 ? 'Levels' : `Levels set ${i + 1}`}: ${specSummary(x.spec)}`);
  const notes = levelsAxisNotes(rules, axes);
  if (notes.length) out.push(`Levels axes: ${notes.join(' · ')}`);
  return out;
};
