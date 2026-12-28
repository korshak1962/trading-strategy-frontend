// src/utils/rates.js
//
// Interest-rate values in conditions (US 2Y yield, its SMA and slope; screener architect_yield_2y_v1.md §4, §6.1):
// one value a day (`daily`: no timeframe to choose), the same for every ticker (`marketWide`), only for the tickers
// of some markets (`markets`). The indicator descriptors say which kinds these are; nothing here names one.
import {
  CONST_KIND, RATE_UNITS, hasLength, isMarketWideKind, marketOfTicker, marketsOfKind, operandUnitOf, seriesNameOf,
} from '../api/indicatorCatalog';
import { fromOperand } from '../api/screenerApi';
import { isMultiple } from './margin';

/** Every market-wide value a condition reads, also inside Within, an event and a remembered value. */
export const rateValuesOf = (condition) => {
  const out = [];
  const walkOperand = (o) => {
    if (!o) return;
    if (isMarketWideKind(o.kind)) out.push(o);
    walkOperand(o.x);
    walkCondition(o.a);
  };
  const walkCondition = (c) => {
    if (!c) return;
    [c.left, c.right, c.margin?.of].forEach(walkOperand);
    walkCondition(c.of);
  };
  walkCondition(condition);
  return out;
};

/** Is the condition the same for every ticker: each value is market-wide or a number, at least one is market-wide. */
export const isMarketWideCondition = (c) => c?.type === 'COMPARE' && !c.margin && rateValuesOf(c).length > 0
  && [c.left, c.right].every((o) => o?.kind === CONST_KIND || isMarketWideKind(o?.kind));

/** Does a side of the comparison have a rate's unit (it then takes no percent tolerance)? */
export const comparesRates = (c) => [c?.left, c?.right].some((o) => RATE_UNITS.includes(operandUnitOf(o)));

/** A percent tolerance on a comparison of rates: the server refuses it. */
export const rateToleranceProblem = (c) => comparesRates(c) && Number(c.tolerancePct) !== 0;

const SLOPE_UNIT = 'PP_PER_DAY';

/**
 * A comparison after the user changed a side of `before`. A left value that became a yield slope: a right value of
 * another unit becomes the number 0, a typed number stays. With a rate the tolerance, which is then hidden, is 0.
 */
export const withRateRules = (before, after) => {
  let out = after;
  const right = operandUnitOf(after.right);
  if (operandUnitOf(after.left) === SLOPE_UNIT && operandUnitOf(before.left) !== SLOPE_UNIT
    && (isMultiple(after) || (right && right !== SLOPE_UNIT))) {
    const { margin: _margin, ...rest } = after;
    out = { ...rest, right: fromOperand({ kind: CONST_KIND, value: 0 }) };
  }
  return rateToleranceProblem(out) ? { ...out, tolerancePct: 0 } : out;
};

/** Twice the mean age, in published values, of what a rate operand is made of. */
const ageOf = (o) => (hasLength(o.kind, o.n) ? Number(o.n) - 1 : 0) - 2 * Number(o.offset || 0);

/**
 * Do falling yields lead to a pass: a yield or a slope below a number, or a yield below an older or slower one of
 * itself (its SMA); also as the condition of Within. The server's note on a filter follows the same rule.
 */
export const passesWhenYieldsFall = (c) => {
  if (c?.of) return passesWhenYieldsFall(c.of);
  if (!isMarketWideCondition(c) || !isMarketWideKind(c.left?.kind)) return false;
  const below = c.op === 'LT' || c.op === 'LTE';
  if (c.right.kind === CONST_KIND) return below;
  const older = ageOf(c.right) - ageOf(c.left);
  return operandUnitOf(c.left) === 'YIELD_PCT' && (below ? older > 0 : older < 0);
};

/**
 * The note after Save and above a preview of a filter with a market-wide condition, or null.
 * `market`: the market conditions of the preview; some tickers may have been judged by an earlier value.
 */
export const marketWideNote = (conditions, market = null) => {
  if (!(conditions || []).some(isMarketWideCondition)) return null;
  return (market || []).some((m) => m.earlierTickers > 0)
    ? 'This condition is the same for all tickers whose last price is of the same day.'
    : 'This condition is the same for all tickers: on a day when it fails, the filter finds nothing.';
};

/**
 * Why rules cannot run on `ticker`: "US 2Y yield works on US tickers only. …", or null. The server refuses the same
 * run with the same words.
 */
export const rateMarketProblem = (rules, ticker) => {
  if (!String(ticker || '').trim()) return null;
  const market = marketOfTicker(String(ticker).trim());
  const value = (rules || []).flatMap((r) => (r.conditions || []).flatMap((rc) => rateValuesOf(rc.condition)))
    .find((o) => marketsOfKind(o.kind).length > 0 && !marketsOfKind(o.kind).includes(market));
  if (!value) return null;
  const markets = marketsOfKind(value.kind).join(' / ');
  return `${seriesNameOf(value.kind)} works on ${markets} tickers only. Remove the condition or choose a ${markets} ticker.`;
};
