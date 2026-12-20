// src/utils/margin.js
//
// The margin of a comparison (screener architect_channel_line_margin_v1.md §5): the right value moved
// by k times an indicator, `left op right × (1 + tolerance / 100) ± k × margin value`.
// Editor and wire: `margin: {sign: 'PLUS' | 'MINUS', k, of: <indicator operand>}`, absent = none.
// Used by the strategy constructor and the screener filter editor.
//
// "k × indicator" (architect_channel_width_v1.md §3) is a way to show `right = 0` with a
// + margin. The form is editor state, `right.asMultiple`: it is set on load (withMultipleForms) and by the
// Source menu, never derived while the user types, and it never reaches the wire.
//
// Which indicators may be a margin is decided by the descriptor's unit (PRICE_RANGE), never by a
// name: a new indicator with that unit is offered without a change here.
import {
  CONST_KIND, defaultLengthOf, descriptorOf, getIndicatorCatalog, isStagedOperand, operandTfsOf, operandUnitOf,
  offersKind, readsChannelKind, runTfNotSupportedText, runsOn,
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

/**
 * The indicator kinds that may be a margin: those whose value is a distance in price. `allowRun` false = a
 * screener filter, which takes a value read from a channel only when its metadata lists it.
 */
export const marginKinds = (allowRun = true) => getIndicatorCatalog().kinds
  .filter((kind) => descriptorOf(kind) && operandUnitOf({ kind }) === MARGIN_UNIT && offersKind(kind, allowRun));

/** The Bars back a margin indicator starts at: the bar before, but this bar for a channel (known since the bar before). */
export const marginOffsetOf = (kind, runTf) => (RUN_ONLY_TFS.includes(runTf) || readsChannelKind(kind) ? 0 : -1);

const isPriceSide = (o) => !!o && (o.kind === CONST_KIND || ['PRICE', MARGIN_UNIT].includes(operandUnitOf(o)));

/** Does the comparison's unit take a margin (a price or a price range on both sides; a number fits). */
export const marginFits = (c) => isPriceSide(c?.left) && isPriceSide(c?.right);

/** Why "+ Margin" is disabled for this comparison, or null. */
export const marginDisabledReason = (c, runTf = null, allowRun = true) => {
  if (!marginFits(c)) return MARGIN_UNIT_TEXT;
  const kinds = marginKinds(allowRun);
  return kinds.some((k) => runsOn(k, runTf)) ? null : runTfNotSupportedText(kinds[0], runTf);
};

/**
 * The margin "+ Margin" adds: + for "is above", − for "is below"; k 1; the first margin indicator at its
 * default length; the right side's timeframe (the left side's when the right is a number); Bars back −1,
 * or 0 on a run timeframe that allows only 0. null when no indicator can be a margin.
 */
export const newMargin = (c, { allowRun = false, runTf = null } = {}) => {
  const kinds = marginKinds(allowRun);
  const kind = kinds.find((k) => runsOn(k, runTf)) ?? kinds[0];
  if (!kind) return null;
  const from = c?.right && c.right.kind !== CONST_KIND ? c.right : c?.left;
  const tfs = operandTfsOf(kind, allowRun ? [RUN, 'DAY', 'WEEK'] : ['DAY', 'WEEK']);
  const tf = isStagedOperand(from) ? RUN : from?.tf;
  return {
    sign: ['LT', 'LTE'].includes(c?.op) ? 'MINUS' : 'PLUS',
    k: MARGIN_K.defaultValue,
    of: {
      kind, n: defaultLengthOf(kind), tf: tfs.includes(tf) ? tf : tfs[0], offset: marginOffsetOf(kind, runTf), value: '',
    },
  };
};

// ---- "k × indicator" ----

/** The pseudo-source of the form in the Source menu; never an operand kind. */
export const MULTIPLE_SOURCE = 'MULTIPLE';
/** The multiple of a Channel width the form starts from (a confirmed channel is at least 5 ATR wide). */
const CHANNEL_WIDTH_K = 7;

/** Is the comparison shown as "k × indicator"? */
export const isMultiple = (c) => !!c?.margin && c.right?.kind === CONST_KIND && c.right.asMultiple === true;

/** The right side of the form: the number 0 with the mark, in the key order of a loaded operand. */
export const multipleRight = (tf = null) => ({ kind: CONST_KIND, value: 0, n: null, tf: tf || RUN, offset: 0, asMultiple: true });

/** Why "k × indicator" cannot be picked for a left value of this unit, or null. */
export const multipleDisabledReason = (leftUnit, runTf = null, allowRun = true) => {
  if (leftUnit !== MARGIN_UNIT) return 'k × indicator fits a left value that is a distance in price, such as ATR or Channel width';
  const kinds = marginKinds(allowRun);
  return kinds.length === 0 || kinds.some((k) => runsOn(k, runTf)) ? null : runTfNotSupportedText(kinds[0], runTf);
};

/**
 * The comparison after its right side became `right`: picking the form writes 0 + k × ATR of the left value's
 * timeframe without a tolerance, leaving it removes the margin. `allowRun` false = a screener filter.
 */
export const withRight = (c, right, { runTf = null, allowRun = true } = {}) => {
  const was = isMultiple(c);
  if (!!right?.asMultiple === was) return { ...c, right };
  if (was) {
    const { margin: _margin, ...rest } = c;
    return { ...rest, right };
  }
  const margin = newMargin({ ...c, right }, { allowRun, runTf });
  if (!margin) return c;
  const k = readsChannelKind(c.left?.kind) ? CHANNEL_WIDTH_K : MARGIN_K.defaultValue;
  return { ...c, right, tolerancePct: 0, margin: { ...margin, sign: 'PLUS', k } };
};

/** The links a changed condition keeps: a form picked anew starts at its own k and length. */
export const linksAfterChange = (before, after, links) => (isMultiple(after) && !isMultiple(before)
  ? Object.fromEntries(Object.entries(links || {}).filter(([s]) => !s.startsWith('margin.'))) : links);

const isZero = (v) => numberOf(v) === 0;

/**
 * A loaded condition with the form marked on every comparison `0 + k × indicator` (also inside Within and an
 * event). `links` are the condition's own: a linked 0 or tolerance is shown as a number.
 */
export const withMultipleForms = (c, links = {}) => {
  if (!c || typeof c !== 'object') return c;
  if (c.of) return { ...c, of: withMultipleForms(c.of) };
  if (c.type !== 'COMPARE') return c;
  const side = (o) => {
    if (!o || (!o.a && !o.x)) return o;
    return { ...o, ...(o.x ? { x: side(o.x) } : {}), ...(o.a ? { a: withMultipleForms(o.a) } : {}) };
  };
  const right = side(c.right);
  const form = !!c.margin && c.margin.sign === 'PLUS' && right?.kind === CONST_KIND && isZero(right.value)
    && isZero(c.tolerancePct ?? 0) && !links['right.const'] && !links.tolerancePct;
  return { ...c, left: side(c.left), right: form ? { ...right, asMultiple: true } : right };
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
  if (!marginFits(c)) out.push({ field: '', text: `${MARGIN_UNIT_TEXT} ${isMultiple(c) ? 'Pick another right value' : 'Remove the margin'} or compare prices.` });
  if (!MARGIN_SIGNS.includes(m.sign)) out.push({ field: '', text: 'the margin must be added (+) or subtracted (−)' });
  const k = marginKProblem(m.k);
  if (k) out.push({ field: 'k', text: k });
  if (m.of && descriptorOf(m.of.kind) && operandUnitOf(m.of) !== MARGIN_UNIT) {
    out.push({ field: 'of', text: `the margin must be an indicator measured as a distance in price, such as ATR${
      readsChannelKind(m.of.kind) ? ` or ${descriptorOf(m.of.kind).displayName} in price` : ''}` });
  } else validateOf(m.of).forEach((text) => out.push({ field: 'of', text }));
  return out;
};
