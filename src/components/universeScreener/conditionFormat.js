// src/components/universeScreener/conditionFormat.js
//
// Live captions of filter conditions, the filter's evaluation TF and the client-side copy of the
// backend FilterValidator rules (architect.md "Universe screener rev 1" §8.4). The server stays the
// authority: its 400 message is shown as is.

import { isLongerTimeframe, isTimeframe, shortestTimeframe, timeframeLabel } from '../../api/timeframes';
import { valueTimeframeProblem } from '../../utils/whereCanRun';
import { isMultiple, marginProblems, MARGIN_SIGN_SYMBOL } from '../../utils/margin';
import { channelOperandProblems, readsChannel, sameChannelSpec, channelReadsOf } from '../../utils/channelOperand';
import { CMW_ATR, CMW_ATR_UNIT, CMW_PCT } from '../strategyConstructor/channelMinWidthUnits';
import {
  confirmErrors, confirmMeta, confirmPairOfParams, confirmParams, confirmText, effectiveConfirm, legacyConfirm, sameConfirm, startConfirm,
} from '../strategyConstructor/channelConfirm';
import {
  METRICS, OPERATORS, LEVELS, OFFSET_MIN, OFFSET_MAX, TOLERANCE_LIMIT,
} from '../../api/screenerApi';
import { CHANNEL_DEFAULTS } from '../../api/constructedApi';
import {
  getIndicatorCatalog, hasLength, lengthParamOf, kindName, operandUnitOf, CONST_KIND,
  hasBenchmark, benchmarkParamOf, defaultBenchmarkOf, modeParamOf, descriptorOf, isFieldKind, offersKind, readsChannelKind,
  numberParamProblem, isChannelWidth, CHANNEL_WIDTH_UNIT_TEXT, isDailyKind, rateClashText,
} from '../../api/indicatorCatalog';
import { RATE_TEXTS } from '../../api/editorTexts';
import { rateToleranceProblem } from '../../utils/rates';
// a cycle (displayLabels → constructedFormat → this module): used only inside functions
import { unitClashText, SCREENER_MODE } from '../../utils/displayLabels';
import {
  isStrategyCondition, strategyCodeCaption, strategyShort, strategyOrdinal, validateStrategyCondition, runLimitErrors,
} from './strategyConditionFormat';

/**
 * Market of the screener's universe (S&P 500 + ETF, the backend's `universe.market`): the benchmark
 * choices of a filter's CORR operand are this market's. A constructed strategy has no ticker until
 * it runs, so its editor offers every benchmark and the run checks the market (400).
 */
export const SCREENER_MARKET = 'US';

const isFiniteNum = (v) => v !== '' && v != null && Number.isFinite(Number(v));
const MINUS = '−';

export const opSymbol = (op) => OPERATORS.find((o) => o.value === op)?.label || op;
export const metricLabel = (m) => METRICS.find((x) => x.value === m)?.label || m;

/** Trims a number for captions: 1.005, 50, -0.25. */
export const fmtNum = (v, dp = 4) => {
  if (!isFiniteNum(v)) return '?';
  const n = Number(v);
  return String(Number(n.toFixed(dp))).replace('-', MINUS);
};

/**
 * The form shown in a caption: a non-default `mode` (KAIRI's ATR / RATIO; the default form is not
 * written, as the backend's label), or a kind the catalog does not know with a `mode`; else null.
 */
const modeOfCaption = (o) => {
  const m = typeof o.mode === 'string' && o.mode ? o.mode : null;
  const mp = modeParamOf(o.kind);
  if (mp) return m && m !== mp.defaultValue ? m : null;
  return m && !descriptorOf(o.kind) && !isFieldKind(o.kind) ? m : null;
};

/**
 * `close[−1]`, `SMA(50)[0]`, `ATR_PCT(14)[0]`, `IBS[0]`, `CORR(60, QQQ)[0]`, `KAIRI(20)[0]` (the default
 * form), `KAIRI(20, ATR)[0]`; the `WEEK` prefix is added by the caller.
 * Indicators are written with their kind code, as the backend's Operand.label() writes them (so a
 * caption reads like the server's messages); bar fields in lower case.
 */
/**
 * The detector settings in a caption: `0.9/10/0.05, age ≥ 30`. `withWidth: false` (a screener filter, stage 4: its
 * min width is the filter's Min Width, so the operand's own number has no effect and is not printed): `0.9/10, age ≥ 30`.
 */
export const channelSpecText = (spec, fmt = fmtNum, { withWidth = true } = {}) => `${fmt(spec.coveragePct)}/${fmt(spec.minBars)}${
  withWidth ? `/${fmt(spec.minWidthPct)}` : ''}${Number(spec.minAgeBars) > 0 ? `, age ≥ ${spec.minAgeBars}` : ''}`;

/** Same coverage / min bars / min age as the defaults (the min width not counted: a filter's operand). */
const sameSpecButWidth = (a, b) => ['coveragePct', 'minBars', 'minAgeBars'].every((k) => Number(a?.[k]) === Number(b?.[k]));

const operandBody = (o, { filter = false } = {}) => {
  const off = Number(o.offset) || 0;
  const idx = off === 0 ? '[0]' : `[${MINUS}${Math.abs(off)}]`;
  const kind = String(o.kind || '?');
  if (hasBenchmark(o.kind, o.benchmark)) { // CORR(60, QQQ)[0], as the backend's IndicatorRef.label
    const n = hasLength(o.kind, o.n) ? `${isFiniteNum(o.n) ? Number(o.n) : '?'}, ` : '';
    return `${kind}(${n}${o.benchmark || defaultBenchmarkOf(o.kind) || '?'})${idx}`;
  }
  if (readsChannel(o)) { // CH_LINE(position=1, L0)[−1] {…}, as the backend's IndicatorRef.label
    const params = Object.keys(o.params || {}).sort().map((k) => `${k}=${fmtNum(o.params[k])}`);
    const form = modeOfCaption(o); // CH_WIDTH(PCT, L0)[0]
    if (form) params.unshift(form);
    const spec = filter
      ? (sameSpecButWidth(o.channel, CHANNEL_DEFAULTS) ? '' : ` {${channelSpecText(o.channel, fmtNum, { withWidth: false })}}`)
      : (sameChannelSpec(o.channel, CHANNEL_DEFAULTS) ? '' : ` {${channelSpecText(o.channel)}}`);
    return `${kind}(${[...params, `L${o.level ?? 0}`].join(', ')})${idx}${spec}`;
  }
  const mode = modeOfCaption(o);
  if (mode) { // KAIRI(20, ATR)[0], as the backend's IndicatorRef.label (the default form: KAIRI(20)[0])
    const n = hasLength(o.kind, o.n) ? `${isFiniteNum(o.n) ? Number(o.n) : '?'}, ` : '';
    return `${kind}(${n}${mode})${idx}`;
  }
  if (hasLength(o.kind, o.n)) return `${kind}(${isFiniteNum(o.n) ? Number(o.n) : '?'})${idx}`;
  if (getIndicatorCatalog().byName.has(kind)) return `${kind}${idx}`;
  return `${kind.toLowerCase()}${idx}`;
};

/**
 * Evaluation TF of a filter: the shortest one it reads (spec §5.4), DAY without any. Stage 4d (Q-A3): a
 * strategy condition (DAY or WEEK) makes the filter a DAY filter.
 */
export const evalTfOf = (conditions) => {
  const tfs = [];
  (conditions || []).forEach((c) => {
    if (isStrategyCondition(c)) tfs.push('DAY');
    else if (c.type === 'CHANNEL_METRIC') tfs.push(c.tf);
    else {
      [c.left, c.right].forEach((o) => { if (o && o.kind !== 'CONST' && !isDailyKind(o.kind)) tfs.push(o.tf); });
      if (c.margin?.of) tfs.push(c.margin.of.tf);
    }
  });
  return shortestTimeframe(tfs) || 'DAY';
};

/** A value of a longer timeframe at [0] (WEEK[0] in a DAY filter): the period so far, provisional until it closes. */
export const isProvisionalOperand = (o, evalTf) =>
  !!o && o.kind !== 'CONST' && !isDailyKind(o.kind) && (Number(o.offset) || 0) === 0 && isLongerTimeframe(o.tf, evalTf);

/** The tooltip of that provisional value: "The week so far, built from the bars up to the basis day: ..." */
export const provisionalText = (tf, evalTf) => {
  const period = timeframeLabel(tf).toLowerCase();
  return `The ${period} so far, built from the bars up to the last ${timeframeLabel(evalTf).toLowerCase()} the filter sees: provisional until the ${period} closes.`;
};

/** `opts.filter`: a screener filter's operand (its channel's min width is the filter's, not printed). */
export const operandCaption = (o, evalTf, opts = {}) => {
  if (!o) return '?';
  if (o.kind === 'CONST') return fmtNum(o.value);
  return `${isDailyKind(o.kind) ? 'DAILY' : o.tf} ${operandBody(o, opts)}${isProvisionalOperand(o, evalTf) ? ' (provisional)' : ''}`;
};

/** ` + 2 × DAY ATR(14)[−1]`: the margin after the right side of a caption; '' without one. */
export const marginCaption = (c, evalTf, opts = {}) => (c?.margin
  ? ` ${MARGIN_SIGN_SYMBOL[c.margin.sign] || '?'} ${fmtNum(c.margin.k)} × ${operandCaption(c.margin.of, evalTf, opts)}` : '');

/**
 * One-line caption of a condition, e.g. `DAY close[0] > WEEK close[−1] × 1.005`. `opts.filter` (a screener filter's
 * row): the channel operands' own min width is left out.
 */
export const conditionCaption = (c, evalTf, opts = {}) => {
  if (!c) return '';
  if (isStrategyCondition(c)) return strategyCodeCaption(c);
  if (c.type === 'CHANNEL_METRIC') {
    const lvl = Number(c.level) === 0 ? 'current channel' : Number(c.level) === 1 ? 'parent (L1)' : 'grandparent (L2)';
    const m = metricLabel(c.metric);
    const hasMin = isFiniteNum(c.min);
    const hasMax = isFiniteNum(c.max);
    let range = '?';
    if (hasMin && hasMax) range = `${fmtNum(c.min)} ≤ ${m} ≤ ${fmtNum(c.max)}`;
    else if (hasMin) range = `${m} ≥ ${fmtNum(c.min)}`;
    else if (hasMax) range = `${m} ≤ ${fmtNum(c.max)}`;
    else range = `${m} (no bound)`;
    return `${c.tf} ${lvl}: ${range}`;
  }
  const tol = Number(c.tolerancePct) || 0;
  const factor = tol === 0 ? '' : ` × ${fmtNum(1 + tol / 100, 6)}`;
  return `${operandCaption(c.left, evalTf, opts)} ${opSymbol(c.op)} ${operandCaption(c.right, evalTf, opts)}${factor}${marginCaption(c, evalTf, opts)}`;
};

/**
 * Short header of a condition column in the results table; a strategy condition needs ll (the
 * filter's conditions) for its ordinal S1.
 */
export const conditionShort = (c, i, all = null) => {
  if (!c) return `#${i + 1}`;
  if (isStrategyCondition(c)) return strategyShort(c, all ? strategyOrdinal(all, i) : null);
  if (c.type === 'CHANNEL_METRIC') return `${timeframeLabel(c.tf)} L${c.level} ${metricLabel(c.metric)}`;
  const side = (o) => (o?.kind === 'CONST' ? fmtNum(o.value) : `${isLongerTimeframe(o?.tf, 'DAY') ? `${timeframeLabel(o.tf)[0]} ` : ''}${operandBody(o || {}, { filter: true })}`);
  const margin = c.margin ? ` ${MARGIN_SIGN_SYMBOL[c.margin.sign] || '?'} ${fmtNum(c.margin.k)} × ${side(c.margin.of)}` : '';
  // "k × indicator" without its zero, as the row shows it
  const right = isMultiple(c) ? margin.replace(/^ \+ /, '') : `${side(c.right)}${margin}`;
  return `${side(c.left)} ${opSymbol(c.op)} ${right}`;
};

// ---- validation (copy of FilterValidator) ----

/**
 * Unit of an operand's value (backend ValueUnit): price fields → PRICE, volume → VOLUME, an
 * indicator → its descriptor's unit (SMA PRICE, ATR PRICE_RANGE, ATR % / RSI / tilt PERCENT, IBS /
 * ER RATIO); a constant → null (compatible with any unit).
 */
export const operandUnit = (o) => operandUnitOf(o);

/** Two units that may not be compared (null = either side is a constant or unknown). */
export const unitsClash = (a, b) => !!a && !!b && a !== b;

/**
 * Plain-language hint under a server UNIT_MISMATCH 400 (screener filter or constructed strategy),
 * e.g. "conditions[0]: UNIT_MISMATCH: 'DAY ATR(14)[0]' (PRICE_RANGE) vs 'DAY close[0]' (PRICE)".
 * null when the message is no unit mismatch.
 * Editor UX Stage B3: `reason` (the 400 body's ProblemReason) decides first: `UNIT_MISMATCH` → a
 * hint whatever the (now plain) wording, another reason → null; no reason (older backend) → the
 * message regexes, unchanged.
 */
export const unitMismatchHint = (message, reason = null) => {
  const m = String(message || '');
  const hasReason = typeof reason === 'string' && reason !== '';
  if (hasReason ? reason !== 'UNIT_MISMATCH' : !/UNIT_MISMATCH/i.test(m)) return null;
  if (hasReason && /channel width in price/i.test(m)) return null; // the message has the advice
  if (/PP_PER_DAY|pp per day/.test(m)) return rateClashText('PP_PER_DAY');
  if (/YIELD_PCT|% a year/.test(m)) return rateClashText('YIELD_PCT');
  // the plain message names the units in words ("is a price range"), the old one by code
  if (/PRICE_RANGE/.test(m) || (hasReason && /price range|\bATR \d/i.test(m))) {
    return 'ATR is a distance in price, not a price: compare it only with another ATR or a number. '
      + 'For a threshold in % of the price take ATR % instead.';
  }
  return 'Both sides of a comparison must be in one unit: a price (open / high / low / close / SMA) with a price, '
    + 'volume with volume, a % value (RSI, ATR %, SMA tilt) with a % value, a ratio (IBS, efficiency ratio) with a ratio. '
    + 'A constant fits any side.';
};

/** The TF "the run's TF" of a constructed strategy's operand (never in a screener filter). */
export const RUN_TF = 'RUN';

/**
 * Errors of one plain operand (field / indicator / CONST); also the constructor's brick X (stage 4b).
 * `inside`: IN_POSITION / IN_EVENT, a value inside a function that limits its timeframes (whereCanRun.js).
 */
export const validateOperand = (o, side, allowRun, inside = null) => {
  const errs = [];
  const { kinds } = getIndicatorCatalog();
  if (side === 'left' && o?.kind === CONST_KIND) {
    errs.push('the left operand must be a bar field or an indicator (not a constant)');
    return errs;
  }
  if (!o || (o.kind !== CONST_KIND && !kinds.includes(o.kind))) {
    errs.push(`unknown ${side} operand${o?.kind ? ` ${o.kind}` : ''}`);
    return errs;
  }
  if (o.kind === 'CONST') {
    if (!isFiniteNum(o.value)) errs.push('the constant must be a number');
    return errs;
  }
  if (readsChannelKind(o.kind)) {
    if (!offersKind(o.kind, allowRun)) return [`${kindName(o.kind)} is for strategies: a filter cannot use it yet`];
    errs.push(...channelOperandProblems(o).map((e) => `${kindName(o.kind)}: ${e}`));
  }
  (descriptorOf(o.kind)?.numberParams || []).forEach((p) => {
    const e = numberParamProblem(p, o.params?.[p.name]);
    if (e) errs.push(`${kindName(o.kind)}: ${e}`);
  });
  if (isDailyKind(o.kind)) { /* no timeframe to check */ } else if (o.tf === RUN_TF && !allowRun) errs.push('RUN is for constructed strategies');
  else {
    const tfProblem = valueTimeframeProblem(o.kind, o.tf, { strategy: allowRun, inside });
    if (tfProblem) errs.push(`${kindName(o.kind)}: ${tfProblem}`);
  }
  const off = Number(o.offset);
  if (!Number.isInteger(off) || off < OFFSET_MIN || off > OFFSET_MAX) {
    errs.push(`${kindName(o.kind)}: ${isDailyKind(o.kind) ? 'Days back' : 'Bars back'} must be a whole number from ${fmtNum(OFFSET_MIN)} to ${OFFSET_MAX}`);
  }
  const p = lengthParamOf(o.kind);
  if (p) {
    const n = Number(o.n);
    const okInt = p.integer ? Number.isInteger(n) : Number.isFinite(n);
    if (o.n === '' || o.n == null || !okInt || (p.min != null && n < p.min) || (p.max != null && n > p.max)) {
      errs.push(`${kindName(o.kind)} length must be ${p.integer ? 'a whole number ' : ''}${p.min ?? '…'}..${p.max ?? '…'}${isDailyKind(o.kind) ? ' days' : ''}`);
    }
  }
  const bp = benchmarkParamOf(o.kind);
  if (bp) {
    // CORR: one of the descriptor's benchmarks; a screener filter: of the universe's market
    const c = bp.choices.find((x) => x.value === o.benchmark);
    const known = bp.choices.map((x) => x.value).join(', ');
    if (o.benchmark && !c) errs.push(`unknown benchmark '${o.benchmark}' for ${kindName(o.kind)}; known: ${known}`);
    else if (c && !allowRun && c.market && c.market !== SCREENER_MARKET) {
      errs.push(`${o.benchmark} is a ${c.market} benchmark; the screener's universe trades on ${SCREENER_MARKET}`);
    }
  }
  const mp = modeParamOf(o.kind);
  if (mp && o.mode && !mp.choices.some((x) => x.value === o.mode)) {
    // KAIRI: one of the descriptor's forms (absent = the default)
    errs.push(`unknown form '${o.mode}' for ${kindName(o.kind)}; known: ${mp.choices.map((x) => x.value).join(', ')}`);
  }
  return errs;
};

/** What a distance in price compares with, in the words of the value that is one. */
const distanceClashText = (o) => `${o.kind === 'STDDEV' ? 'a standard deviation compares only with ATR, another standard deviation'
  : 'ATR compares only with ATR'} or a number (for a % threshold use ATR %)`;

/**
 * Errors of one condition (array of strings, empty = valid). `allowRun`: the RUN operand TF is
 * accepted (constructed strategies only; a screener filter never passes it).
 */
export const validateCondition = (c, { allowRun = false, today = null } = {}) => {
  const errs = [];
  if (isStrategyCondition(c)) {
    // stage 4d: a screener filter only; a constructed rule refuses it (400 STRATEGY_IN_RULE)
    if (allowRun) return ['a strategy condition cannot be used inside a strategy'];
    return validateStrategyCondition(c, { today });
  }
  if (c.type === 'CHANNEL_METRIC') {
    const tfProblem = valueTimeframeProblem(null, c.tf, { strategy: false });
    if (tfProblem) errs.push(tfProblem);
    if (!LEVELS.includes(Number(c.level))) errs.push('level must be 0, 1 or 2');
    if (!METRICS.some((m) => m.value === c.metric)) errs.push('unknown metric');
    const hasMin = isFiniteNum(c.min);
    const hasMax = isFiniteNum(c.max);
    if (c.min !== '' && c.min != null && !hasMin) errs.push('min must be a number');
    if (c.max !== '' && c.max != null && !hasMax) errs.push('max must be a number');
    if (!hasMin && !hasMax) errs.push('set min, max or both');
    if (hasMin && hasMax && Number(c.min) > Number(c.max)) errs.push('min must be ≤ max');
    return errs;
  }
  if (c.type === 'COMPARE') {
    errs.push(...validateOperand(c.left, 'left', allowRun));
    errs.push(...validateOperand(c.right, 'right', allowRun));
    const lu = operandUnit(c.left);
    const ru = operandUnit(c.right);
    if (unitsClash(lu, ru)) {
      // Stage B3: the plain sentence (utils/displayLabels.js, screener mode: every operand worded)
      errs.push(`${unitClashText(c.left, lu, c.right, ru, { mode: SCREENER_MODE })} — `
        + (rateClashText(lu, ru) || (isChannelWidth(c.left) || isChannelWidth(c.right) ? CHANNEL_WIDTH_UNIT_TEXT : lu === 'PRICE_RANGE' || ru === 'PRICE_RANGE'
          ? distanceClashText(lu === 'PRICE_RANGE' ? c.left : c.right)
          : 'compare values of one unit (a constant fits any)')));
    }
    if (!OPERATORS.some((o) => o.value === c.op)) errs.push('unknown operator');
    if (!isFiniteNum(c.tolerancePct)) errs.push('tolerance must be a number');
    else if (Math.abs(Number(c.tolerancePct)) >= TOLERANCE_LIMIT) {
      errs.push(`tolerance must be between −${TOLERANCE_LIMIT} and ${TOLERANCE_LIMIT} % (exclusive)`);
    }
    if (rateToleranceProblem(c)) errs.push(RATE_TEXTS.tolerance);
    errs.push(...marginProblems(c, (of) => validateOperand(of, 'margin', allowRun)).map((p) => p.text));
    return errs;
  }
  return ['unknown condition type'];
};

// ---- the filter's Min Width (stage 4, designer_channel_min_width_filters_v1 §2.4) ----

export const FILTER_MIN_WIDTH_ERRORS = Object.freeze({
  empty: 'Enter Min width.',
  atrRange: (u = CMW_ATR_UNIT) => `Min width must be ${u.max == null ? `${u.min} × ATR or more` : `from ${u.min} to ${u.max} × ATR`}.`,
  pctRange: 'Min width must be in [0, 100) %',
});

/** "10 %" / "7 × ATR" (as channelMinWidth.valueText; kept here to add no import cycle). */
const valueText = (v, unit) => `${String(Number(Number(v).toFixed(6)))}${unit === CMW_ATR ? ' × ATR' : ' %'}`;

const blankText = (v) => v == null || (typeof v === 'string' && v.trim() === '');

/** Is the filter's Min Width in × ATR (the draft key present, also while its text is invalid). */
export const isAtrFilterWidth = (p) => p?.minWidthAtr != null;

/**
 * The error of the filter's Min Width, or null. × ATR: `atrUnit` (screener meta) or from 1; no step check (the server
 * has none either). %: the fraction in [0, 1).
 */
export const filterMinWidthError = (p, atrUnit = null) => {
  if (isAtrFilterWidth(p)) {
    const u = atrUnit || CMW_ATR_UNIT;
    if (blankText(p.minWidthAtr)) return FILTER_MIN_WIDTH_ERRORS.empty;
    const n = Number(p.minWidthAtr);
    return Number.isFinite(n) && n >= u.min && (u.max == null || n <= u.max) ? null : FILTER_MIN_WIDTH_ERRORS.atrRange(u);
  }
  if (blankText(p?.minWidthPct)) return FILTER_MIN_WIDTH_ERRORS.empty;
  const n = Number(p.minWidthPct);
  return Number.isFinite(n) && n >= 0 && n < 1 ? null : FILTER_MIN_WIDTH_ERRORS.pctRange;
};

/**
 * The filter's width for the value blocks and texts: `{unit: 'PCT'|'ATR', value (in the unit: 5 = 5 %, 7 = 7 × ATR),
 * text ("5 %" / "7 × ATR"), invalid}`. `value` null and `invalid` while the field has an error.
 */
export const filterMinWidthOf = (p, atrUnit = null) => {
  const atr = isAtrFilterWidth(p);
  const unit = atr ? CMW_ATR : CMW_PCT;
  if (filterMinWidthError(p, atrUnit)) return { unit, value: null, text: '', invalid: true };
  const value = atr ? Number(p.minWidthAtr) : Number((Number(p.minWidthPct) * 100).toFixed(6));
  return { unit, value, text: valueText(value, unit), invalid: false };
};

/** Does the filter read a channel (+ Channel metric, or a Channel line / width operand): its Min Width has effect. */
export const filterReadsAnyChannel = (conditions) => (conditions || [])
  .some((c) => !isStrategyCondition(c) && (c.type === 'CHANNEL_METRIC' || channelReadsOf(c).length > 0));

/** A run's width is shown in the results header only when it is not the default 5 % (designer §4). */
export const runMinWidthText = (p) => {
  if (!p) return '';
  if (isAtrFilterWidth(p)) return Number.isFinite(Number(p.minWidthAtr)) ? valueText(Number(p.minWidthAtr), CMW_ATR) : '';
  const pct = Number(p.minWidthPct);
  if (!Number.isFinite(pct) || Math.abs(pct - 0.05) < 1e-12) return '';
  return valueText(Number((pct * 100).toFixed(6)), CMW_PCT);
};

// ---- the filter's Confirm bars / Confirm width (architect_channel_confirm_thresholds_v1 §3.2, §8.2) ----

/** The numbers of the filter as typed, null = saved before the setting existed (it confirms with the older numbers). */
export const filterConfirmOf = (p) => (p?.confirmBars == null && p?.confirmWidthAtr == null ? null
  : { bars: p.confirmBars ?? '', widthAtr: p.confirmWidthAtr ?? '' });

/** The detector params with these numbers; null takes them out (an older filter again). */
export const withFilterConfirm = (p, pair) => {
  const out = { ...p };
  delete out.confirmBars;
  delete out.confirmWidthAtr;
  return Object.assign(out, confirmParams(pair));
};

/** Detector params for the Indicators Chart: there "absent" would mean the new start numbers, so the filter's own go along. */
export const chartParamsOfFilter = (p) => (confirmMeta() ? { ...p, ...confirmParams(effectiveConfirm(confirmPairOfParams(p))) } : { ...p });

/** "7 bars, 3 × ATR" when a filter (or a run's) reads channels with other numbers than the older ones; '' otherwise. */
export const filterConfirmText = (p) => {
  const pair = confirmMeta() ? confirmPairOfParams(p) : null;
  return pair && !sameConfirm(pair, legacyConfirm()) ? confirmText(pair) : '';
};

/**
 * A draft after its conditions changed: a filter without numbers starts with the new ones when it gets its first channel
 * condition. `savedReads` - the filter as opened reads a channel: then it is an older one and keeps its numbers.
 */
export const withStartConfirm = (draft, savedReads) => {
  if (savedReads || filterConfirmOf(draft.detectorParams) || !filterReadsAnyChannel(draft.conditions) || !confirmMeta()) return draft;
  return { ...draft, detectorParams: withFilterConfirm(draft.detectorParams, startConfirm()) };
};

/**
 * F5 (BA): an operand of an older filter version saved with its own min width. `savedOwnMinWidthPct` is marked on
 * the channel by fromFilterDTO (screenerApi) when the stored number differs from the version's % Min Width. The
 * notice of a condition row, or '' (none, × ATR filter, or equal to the filter's number now).
 */
export const ownWidthNotice = (condition, filterWidth) => {
  if (!filterWidth || filterWidth.invalid || filterWidth.unit !== CMW_PCT || isStrategyCondition(condition)) return '';
  const reads = channelReadsOf(condition).filter((x) => !x.isCondition && Number.isFinite(Number(x.at?.channel?.savedOwnMinWidthPct)));
  const own = reads.map((x) => ({ side: x.path.split('.')[0], v: Number((Number(x.at.channel.savedOwnMinWidthPct) * 100).toFixed(6)) }))
    .filter((x) => x.v !== filterWidth.value);
  if (!own.length) return '';
  const SIDE = { left: 'left', right: 'right', margin: 'margin' };
  const list = own.length === 1 ? valueText(own[0].v, CMW_PCT)
    : own.map((x, i) => `${i === own.length - 1 ? 'and ' : ''}${valueText(x.v, CMW_PCT)} (${SIDE[x.side] || x.side})`).join(own.length > 2 ? ', ' : ' ');
  return `Saved with its own Min width ${list} for this value. It now uses the filter's Min Width (${filterWidth.text}); Save stores that as a new version.`;
};

/**
 * Errors of a filter draft: `{general: string[], conditions: string[][], minWidthError, confirmError}`; `ok` when both lists are
 * empty. `today` = the exchange's today (YYYY-MM-DD); `atrUnit` = the × ATR unit of the screener meta (stage 4).
 */
export const validateFilter = (draft, today, atrUnit = null) => {
  const general = [];
  const name = (draft.name || '').trim();
  if (!name) general.push('Name is required');
  else if (name.length > 128) general.push('Name is at most 128 characters');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.startDate || '')) general.push('Start date is required');
  else if (today && draft.startDate > today) general.push('Start date must not be in the future');
  const p = draft.detectorParams || {};
  // Same bounds as the backend FilterValidator (fractions, as /api/channels/detect).
  if (!(Number(p.coveragePct) > 0.5 && Number(p.coveragePct) <= 1)) general.push('Channel coverage must be in (50, 100] %');
  if (!(Number.isInteger(Number(p.minBars)) && Number(p.minBars) >= 2 && Number(p.minBars) <= 1000)) general.push('Min bars must be an integer 2..1000');
  const minWidthError = filterMinWidthError(p, atrUnit);
  if (minWidthError) general.push(minWidthError);
  const confirm = confirmErrors(filterConfirmOf(p));
  const confirmError = confirm.bars[0] || confirm.widthAtr[0] || null;
  general.push(...confirm.bars, ...confirm.widthAtr);
  if (!(Number.isFinite(Number(p.minAnnualYieldPct)) && Number.isFinite(Number(p.maxAnnualYieldPct))
    && Number(p.minAnnualYieldPct) <= Number(p.maxAnnualYieldPct))) general.push('Min annual yield must not exceed max annual yield');
  const conds = draft.conditions || [];
  if (conds.length === 0) general.push('Add at least one condition');
  const limitErrs = runLimitErrors(conds, draft.startDate);
  const conditions = conds.map((c, i) => {
    const errs = validateCondition(c, { today });
    return limitErrs[i] ? [...errs, limitErrs[i]] : errs;
  });
  return { general, conditions, minWidthError, confirmError, ok: general.length === 0 && conditions.every((e) => e.length === 0) };
};

// ---- empty rows ----

export const newMetricCondition = () => ({
  type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'WIDTH_PCT', min: '', max: '',
});

export const newCompareCondition = () => ({
  type: 'COMPARE',
  left: { kind: 'CLOSE', n: null, tf: 'DAY', offset: 0, value: '' },
  op: 'GT',
  right: { kind: 'SMA', n: 50, tf: 'DAY', offset: 0, value: '' },
  tolerancePct: 0,
});

// ---- result display ----

export const STATUS_LABEL = Object.freeze({ PASS: 'PASS', FAIL: 'FAIL', NOT_EVALUATED: 'not evaluated' });

export const STATUS_CLASS = Object.freeze({
  PASS: 'bg-green-100 text-green-800',
  FAIL: 'bg-red-100 text-red-800',
  NOT_EVALUATED: 'bg-gray-100 text-gray-600',
});

/** Human text of a ticker / condition reason code. */
export const REASON_TEXT = Object.freeze({
  STALE_DATA: 'stale data (no bar on the basis day)',
  NO_HISTORY: 'no price history',
  NOT_IN_UNIVERSE: 'not in the universe (no prices for the day)',
  DOWNLOAD_FAILED: 'download failed',
  NOT_MET: 'condition not met',
  DATA_GAP: 'data gap (missing bar vs the SPY calendar)',
  INDICATOR_MISSING: 'indicator value missing (not computed yet or no stored row)',
  WEEK_INCONSISTENT: 'stored WEEK differs from the DAY aggregate',
  ZERO_RANGE: 'zero range (high = low, flat closes, flat returns for a correlation, SMA or ATR is zero for Kairi, or an average volume of zero): the formula divides by 0',
  BENCHMARK_MISSING: 'benchmark bar missing (the benchmark has no bar on that date)',
  RATE_MISSING: RATE_TEXTS.missing(),
  INSUFFICIENT_HISTORY: 'not enough history',
  NO_CURRENT_CHANNEL: 'no current (confirmed, visible) channel',
  NO_PARENT_LEVEL_1: 'no visible parent (level 1)',
  NO_PARENT_LEVEL_2: 'no visible grandparent (level 2)',
  // constructor stage 4b: Levels and sequence bricks
  WARMUP: 'warming up (the first 60 bars of the run)',
  NO_ZONE: 'no level zone of that strength',
  NO_EVENT: 'not a confirmation bar (no setup line)',
  NEVER: 'the anchor event never passed yet',
  EMPTY_WINDOW: 'empty window since the anchor event / the entry (no value yet)',
  NO_VALUE_AT_ANCHOR: 'X has no value on the anchor bar',
  // constructor stage 4c-1: position operands (LONG only)
  NOT_LONG: 'not in a long (position operands read only a LONG)',
  NO_VALUE_AT_ENTRY: 'X has no value on the entry bar',
  // constructor stage 4d: strategy conditions (data problems → not evaluated, never FAIL)
  SMA_NOT_STORED: 'SMA not stored for this ticker yet (saving the active filter computes it in the background)',
  SMA_STALE: 'stored SMA out of date (saving the active filter updates it in the background)',
  STRATEGY_ERROR: 'the strategy failed on this ticker',
});

/** `status`: on a timeframe with few bars a missing parent is no answer (not evaluated), else it is a fail. */
export const reasonText = (r, status = null) => {
  if (!r) return '';
  const text = REASON_TEXT[r] || r;
  return status === 'NOT_EVALUATED' && r.startsWith('NO_PARENT_') ? `${text}: too few bars in the history to expect one` : text;
};

/** The tooltip of a flag of a result row, or null. */
export const flagTitle = (flag) => {
  const stored = /^([A-Z0-9]+)_STORED_MISMATCH$/.exec(flag || '');
  if (!stored || !isTimeframe(stored[1])) return null;
  const period = timeframeLabel(stored[1]).toLowerCase();
  return `The stored ${period} differs from the ${period} built from its days. The filter used the ${period} built from the days.`;
};
