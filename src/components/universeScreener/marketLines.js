// src/components/universeScreener/marketLines.js
//
// Conditions of a filter that are the same for every ticker (US 2Y yield): how the answer of a run or preview tells
// them once above the table (screener designer_yield_2y_v1.md §2, architect_yield_2y_v1.md §5.3). No React.
import { formatSlope } from '../../utils/ruleChecklist';
import { RATE_MISSING } from '../common/rateLoad';
import { RATE_TEXTS } from '../../api/editorTexts';
import { reasonText } from './conditionFormat';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

const yieldText = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)} %`;

/** A value in its unit: "4.86 %", "+0.0096 pp per day". */
const valueText = (v, unit) => {
  if (unit === 'PP_PER_DAY') return `${formatSlope(v)} pp per day`;
  return unit === 'YIELD_PCT' ? yieldText(v) : String(v);
};

/** "below 0", "at or above 4.50 %", "above US 2Y yield SMA (50 days) 4.78 %"; null without an operator or a number. */
const comparisonText = (c) => {
  const word = { GT: 'above', GTE: 'at or above', LT: 'below', LTE: 'at or below' }[c.op];
  if (!word || !isNum(c.threshold)) return null;
  return [word, c.thresholdLabel, c.threshold === 0 ? '0' : valueText(c.threshold, c.unit)].filter(Boolean).join(' ');
};

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const sentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** What "Load rates" loads, in the form of the warnings of a run. */
export const missingRateEntries = (market) => market.filter((c) => c.reason === RATE_MISSING)
  .map((c) => ({ code: RATE_MISSING, series: c.series, missingDates: c.missingDate ? [c.missingDate] : [] }));

/** Does the result miss a rate that "Load rates" can load? */
export const missesRate = (market) => (market || []).some((c) => c.status === 'NOT_EVALUATED' && c.reason === RATE_MISSING);

/** Were some tickers judged by an earlier value than the line's? Then its answer is not the answer of every ticker. */
export const judgedEarlier = (c) => !!c.earlierText || c.earlierTickers > 0;

/** Can no ticker pass because of a failed market condition? */
export const failsForAll = (market) => (market || []).some((c) => c.status === 'FAIL' && !judgedEarlier(c));

const openResult = (c, loadable) => {
  if (judgedEarlier(c)) return loadable ? 'A ticker that needs it cannot pass until it is loaded.' : 'A ticker that needs it could not pass.';
  return loadable ? 'No ticker can pass until it is loaded.' : 'No ticker could pass.';
};

/**
 * One market condition in words: `{status, title, text}`.
 * `canLoad`: the box offers "Load rates" (the latest result); an older result only says what happened.
 */
export const marketLine = (c, canLoad = false) => {
  if (c.status === 'NOT_EVALUATED') {
    const missing = c.reason === RATE_MISSING;
    // a value newer than the missing day is not the last one before the hole
    const beforeHole = !(c.missingDate && c.lastValueDate > c.missingDate);
    const last = isNum(c.lastValue) && beforeHole ? ` the last value is ${yieldText(c.lastValue)}${c.lastValueDate ? ` of ${c.lastValueDate}` : ''}.` : null;
    const why = missing
      ? `The ${c.seriesName || 'US 2Y yield'} of ${c.missingDate || 'a day it needs'} is not loaded${last ? `;${last}` : '.'}`
      : sentence(`${c.label ? `${c.label}: ` : ''}${reasonText(c.reason) || 'no value'}`);
    return {
      status: c.status,
      title: 'Market condition not evaluated.',
      text: `${why} ${openResult(c, missing && canLoad)}`,
    };
  }
  const pass = c.status === 'PASS';
  const what = [c.label, isNum(c.value) ? valueText(c.value, c.unit) : null].filter(Boolean).join(' ');
  const comparison = comparisonText(c);
  const day = c.valueDate ? `${what ? ', ' : ''}yield of ${c.valueDate}` : '';
  const earlier = judgedEarlier(c);
  const result = pass
    ? `${comparison ? capital(comparison) : 'It holds'}: every ticker ${earlier ? 'judged by this yield ' : ''}passes this condition.`
    : `${comparison ? `Not ${comparison}` : 'It does not hold'}: no ticker ${earlier ? 'judged by this yield ' : ''}can pass.`;
  return { status: c.status, title: 'Market condition:', text: `${what || day ? `${sentence(what + day)} ` : ''}${result}` };
};

/** The reason of a condition's cell; a missing yield with its day. */
export const cellReason = (cr) => (cr.reason === RATE_MISSING ? RATE_TEXTS.missing(cr.missingDate) : reasonText(cr.reason, cr.status));

/** The reason of a ticker; a missing yield with the day its first condition without one names. */
export const tickerReason = (row) => (row.reason === RATE_MISSING
  ? RATE_TEXTS.missing(row.conditions.find((cr) => cr.reason === RATE_MISSING && cr.missingDate)?.missingDate)
  : reasonText(row.reason, row.status));
