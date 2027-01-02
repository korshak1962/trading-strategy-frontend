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
// Which indicators may be a margin is decided by the value's scale (a distance in price), never by a
// name: a new indicator with that scale is offered without a change here. "k × indicator" takes the
// scale of the left value: a distance, a volume or ATR %.
import {
  CONST_KIND, defaultLengthOf, descriptorOf, getIndicatorCatalog, isStagedOperand, operandUnitOf,
  modeParamOf, offersKind, operandScaleOf, readsChannelKind,
} from '../api/indicatorCatalog';
import { RUN } from '../api/timeframes';
import { valueTimeframeCodes } from './whereCanRun';

export const MARGIN_UNIT = 'PRICE_RANGE';
export const MARGIN_SIGNS = Object.freeze(['PLUS', 'MINUS']);
export const MARGIN_SIGN_SYMBOL = Object.freeze({ PLUS: '+', MINUS: '−' });
export const MARGIN_K = Object.freeze({ min: 0, max: 50, step: 0.1, defaultValue: 1 });
export const MARGIN_UNIT_TEXT = 'A margin is a distance in price. It fits a comparison of prices.';

const numberOf = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** The form (`mode`) of a kind whose value has this scale: null = its default form, undefined = it has none. */
const formOfScale = (kind, scale) => (operandScaleOf({ kind }) === scale ? null
  : modeParamOf(kind)?.choices.find((c) => operandScaleOf({ kind, mode: c.value }) === scale)?.value);

/**
 * The indicator kinds that may be multiplied here: those with a value of this scale, by default a distance in price (a
 * margin). `allowRun` false = a screener filter, which takes a value read from a channel only when its metadata lists it.
 */
export const marginKinds = (allowRun = true, scale = MARGIN_UNIT) => getIndicatorCatalog().kinds
  .filter((kind) => descriptorOf(kind) && formOfScale(kind, scale) !== undefined && offersKind(kind, allowRun));

/** The scale the margin of this comparison is measured in: the left value's own, a distance in price for every other one. */
export const marginScaleOf = (c) => {
  const scale = operandScaleOf(c?.left);
  return scale && marginKinds(true, scale).length ? scale : MARGIN_UNIT;
};

/** Does the kind have forms of different scales (Average: of volume, of ATR %), so that the form is a choice here too? */
export const hasScaleForms = (kind) => new Set((modeParamOf(kind)?.choices || [])
  .map((m) => operandScaleOf({ kind, mode: m.value })).filter(Boolean)).size > 1;

/** Does this form of the kind have the scale? */
export const fitsScale = (kind, mode, scale) => operandScaleOf({ kind, mode }) === scale;

/** An indicator of a margin with the form of that scale. */
export const withScaleForm = (of, scale) => {
  const mode = formOfScale(of.kind, scale);
  return mode ? { ...of, mode } : of;
};

/**
 * The Bars back a margin indicator starts at: the bar before, but this bar for a channel (known since the bar before)
 * and for a standard deviation (a band is drawn with the bar itself).
 */
export const marginOffsetOf = (kind) => (readsChannelKind(kind) || kind === 'STDDEV' ? 0 : -1);

/** The indicator a multiple starts with: the average where there is one (volume, ATR %), else the first. */
const FIRST_KIND = 'AVERAGE';

const isPriceSide = (o) => !!o && (o.kind === CONST_KIND || ['PRICE', MARGIN_UNIT].includes(operandUnitOf(o)));

/** Does the comparison's unit take a margin (a price or a price range on both sides; a number fits). */
export const marginFits = (c) => isPriceSide(c?.left) && isPriceSide(c?.right);

/** Why "+ Margin" is disabled for this comparison, or null. */
export const marginDisabledReason = (c) => (marginFits(c) ? null : MARGIN_UNIT_TEXT);

/**
 * The margin "+ Margin" adds: + for "is above", − for "is below"; k 1; the first indicator of the left value's scale at
 * its default length; the right side's timeframe (the left side's when the right is a number); Bars back as
 * marginOffsetOf. null when no indicator can be a margin.
 */
export const newMargin = (c, { allowRun = false } = {}) => {
  const scale = marginScaleOf(c);
  const kinds = marginKinds(allowRun, scale);
  const kind = kinds.includes(FIRST_KIND) ? FIRST_KIND : kinds[0];
  if (!kind) return null;
  const from = c?.right && c.right.kind !== CONST_KIND ? c.right : c?.left;
  const tfs = valueTimeframeCodes(kind, { strategy: allowRun });
  const tf = isStagedOperand(from) ? RUN : from?.tf;
  return {
    sign: ['LT', 'LTE'].includes(c?.op) ? 'MINUS' : 'PLUS',
    k: MARGIN_K.defaultValue,
    of: withScaleForm({
      kind, n: defaultLengthOf(kind), tf: tfs.includes(tf) ? tf : tfs[0], offset: marginOffsetOf(kind), value: '',
    }, scale),
  };
};

// ---- "k × indicator" ----

/** The pseudo-source of the form in the Source menu; never an operand kind. */
export const MULTIPLE_SOURCE = 'MULTIPLE';
/** The multiple of a Channel width the form starts from (above the width from which a channel is confirmed). */
const CHANNEL_WIDTH_K = 7;

/** Is the comparison shown as "k × indicator"? */
export const isMultiple = (c) => !!c?.margin && c.right?.kind === CONST_KIND && c.right.asMultiple === true;

/** The right side of the form: the number 0 with the mark, in the key order of a loaded operand. */
export const multipleRight = (tf = null) => ({ kind: CONST_KIND, value: 0, n: null, tf: tf || RUN, offset: 0, asMultiple: true });

/** Why "k × indicator" cannot be picked for a left value of this scale, or null. */
export const multipleDisabledReason = (leftScale, allowRun = true) => {
  if (leftScale && marginKinds(allowRun, leftScale).length) return null;
  const more = marginKinds(allowRun, 'VOLUME').length > 0;
  return `k × indicator fits a left value that is a distance in price, such as ATR or Channel width${more ? ', a volume or ATR %' : ''}`;
};

/**
 * The comparison after its right side became `right`: picking the form writes 0 + k × the first indicator of the
 * left value's scale, on its timeframe and without a tolerance, leaving it removes the margin. `allowRun` false = a screener filter.
 */
export const withRight = (c, right, { allowRun = true } = {}) => {
  const was = isMultiple(c);
  if (!!right?.asMultiple === was) return { ...c, right };
  if (was) {
    const { margin: _margin, ...rest } = c;
    return { ...rest, right };
  }
  const margin = newMargin({ ...c, right }, { allowRun });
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

// the backend's texts (FilterValidator)
const MULTIPLE_WHOLE_TEXT = 'A multiple of a volume or of ATR % is the whole right value. Set the right value to k × indicator.';
const MULTIPLE_SIGN_TEXT = 'A multiple of a volume or of ATR % is added, not subtracted. Set the sign to +.';
const multipleOfText = (scale) => (scale === 'VOLUME'
  ? 'Volume compares only with a multiple of an average volume. Pick Average of N bars of Volume.'
  : 'ATR % compares only with a multiple of ATR % or of its average. Pick Average of N bars of ATR %.');

/**
 * Problems of a comparison's margin, `[{field, text}]` (field: '' = the margin itself, 'k', 'of');
 * [] without a margin. `validateOf(operand)` gives the errors of a plain operand.
 */
export const marginProblems = (c, validateOf) => {
  const m = c?.margin;
  if (!m) return [];
  const out = [];
  const scale = marginScaleOf(c);
  const distance = scale === MARGIN_UNIT;
  if (!distance) {
    if (c.right?.kind !== CONST_KIND) out.push({ field: '', text: MULTIPLE_WHOLE_TEXT });
    if (m.sign === 'MINUS') out.push({ field: '', text: MULTIPLE_SIGN_TEXT });
  } else if (!marginFits(c)) out.push({ field: '', text: `${MARGIN_UNIT_TEXT} ${isMultiple(c) ? 'Pick another right value' : 'Remove the margin'} or compare prices.` });
  if (!MARGIN_SIGNS.includes(m.sign)) out.push({ field: '', text: 'the margin must be added (+) or subtracted (−)' });
  const k = marginKProblem(m.k);
  if (k) out.push({ field: 'k', text: k });
  if (m.of && descriptorOf(m.of.kind) && operandScaleOf(m.of) !== scale) {
    out.push({ field: 'of', text: !distance ? multipleOfText(scale) : `the margin must be an indicator measured as a distance in price, such as ATR${
      readsChannelKind(m.of.kind) ? ` or ${descriptorOf(m.of.kind).displayName} in price` : ''}` });
  } else validateOf(m.of).forEach((text) => out.push({ field: 'of', text }));
  return out;
};
