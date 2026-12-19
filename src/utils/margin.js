// src/utils/margin.js
//
// The margin of a comparison (screener architect_channel_line_margin_v1.md §5): the right value moved
// by k times an indicator, `left op right × (1 + tolerance / 100) ± k × margin value`.
// Editor and wire: `margin: {sign: 'PLUS' | 'MINUS', k, of: <indicator operand>}`, absent = none.
// Used by the strategy constructor and the screener filter editor.
//
// Which indicators may be a margin is decided by the descriptor's unit (PRICE_RANGE), never by a
// name: a new indicator with that unit is offered without a change here.
import {
  CONST_KIND, defaultLengthOf, descriptorOf, getIndicatorCatalog, isStagedOperand, operandTfsOf, operandUnitOf,
  runTfNotSupportedText, runsOn,
} from '../api/indicatorCatalog';

export const MARGIN_UNIT = 'PRICE_RANGE';
export const MARGIN_SIGNS = Object.freeze(['PLUS', 'MINUS']);
export const MARGIN_SIGN_SYMBOL = Object.freeze({ PLUS: '+', MINUS: '−' });
export const MARGIN_K = Object.freeze({ min: 0, max: 50, step: 0.1, defaultValue: 1 });
export const MARGIN_UNIT_TEXT = 'A margin is a distance in price. It fits a comparison of prices.';

/** Run timeframes where every operand must be Run TF at Bars back 0. */
const RUN_ONLY_TFS = Object.freeze(['MIN5', 'HOUR', 'MONTH']);
const RUN = 'RUN';

const numberOf = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** The indicator kinds that may be a margin: those whose value is a distance in price. */
export const marginKinds = () => getIndicatorCatalog().kinds
  .filter((kind) => descriptorOf(kind) && operandUnitOf({ kind }) === MARGIN_UNIT);

const isPriceSide = (o) => !!o && (o.kind === CONST_KIND || ['PRICE', MARGIN_UNIT].includes(operandUnitOf(o)));

/** Does the comparison's unit take a margin (a price or a price range on both sides; a number fits). */
export const marginFits = (c) => isPriceSide(c?.left) && isPriceSide(c?.right);

/** Why "+ Margin" is disabled for this comparison, or null. */
export const marginDisabledReason = (c, runTf = null) => {
  if (!marginFits(c)) return MARGIN_UNIT_TEXT;
  const kinds = marginKinds();
  return kinds.some((k) => runsOn(k, runTf)) ? null : runTfNotSupportedText(kinds[0], runTf);
};

/**
 * The margin "+ Margin" adds: + for "is above", − for "is below"; k 1; the first margin indicator at its
 * default length; the right side's timeframe (the left side's when the right is a number); Bars back −1,
 * or 0 on a run timeframe that allows only 0. null when no indicator can be a margin.
 */
export const newMargin = (c, { allowRun = false, runTf = null } = {}) => {
  const kinds = marginKinds();
  const kind = kinds.find((k) => runsOn(k, runTf)) ?? kinds[0];
  if (!kind) return null;
  const from = c?.right && c.right.kind !== CONST_KIND ? c.right : c?.left;
  const tfs = operandTfsOf(kind, allowRun ? [RUN, 'DAY', 'WEEK'] : ['DAY', 'WEEK']);
  const tf = isStagedOperand(from) ? RUN : from?.tf;
  return {
    sign: ['LT', 'LTE'].includes(c?.op) ? 'MINUS' : 'PLUS',
    k: MARGIN_K.defaultValue,
    of: {
      kind, n: defaultLengthOf(kind), tf: tfs.includes(tf) ? tf : tfs[0], offset: RUN_ONLY_TFS.includes(runTf) ? 0 : -1, value: '',
    },
  };
};

/** The problem of a multiple k (also a point of a linked axis' grid), or null. */
export const marginKProblem = (k) => {
  const v = numberOf(k);
  return v == null || v < MARGIN_K.min || v > MARGIN_K.max
    ? `the margin's multiple must be a number from ${MARGIN_K.min} to ${MARGIN_K.max}` : null;
};

/**
 * Problems of a comparison's margin, `[{field, text}]` (field: '' = the margin itself, 'k', 'of');
 * [] without a margin. `validateOf(operand)` gives the errors of a plain operand.
 */
export const marginProblems = (c, validateOf) => {
  const m = c?.margin;
  if (!m) return [];
  const out = [];
  if (!marginFits(c)) out.push({ field: '', text: `${MARGIN_UNIT_TEXT} Remove the margin or compare prices.` });
  if (!MARGIN_SIGNS.includes(m.sign)) out.push({ field: '', text: 'the margin must be added (+) or subtracted (−)' });
  const k = marginKProblem(m.k);
  if (k) out.push({ field: 'k', text: k });
  if (m.of && descriptorOf(m.of.kind) && operandUnitOf(m.of) !== MARGIN_UNIT) {
    out.push({ field: 'of', text: 'the margin must be an indicator measured as a distance in price, such as ATR' });
  } else validateOf(m.of).forEach((text) => out.push({ field: 'of', text }));
  return out;
};
