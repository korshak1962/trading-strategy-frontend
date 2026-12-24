// src/components/charts/workspace/runSession.js
//
// The strategy run session on the chart. The rule belongs to the server and depends on the market
// of the ticker: /api/channels/prices marks every HOUR / MIN5 bar with `inRunSession`, and the
// ticker's /api/indicators/meta names the session for the texts. No session time is known here.
import { toBarTime } from './bars';

/**
 * Times of the bars outside the run session. Only an explicit `inRunSession: false` counts: DAY /
 * WEEK / MONTH bars and the bars of an older server have no mark, so nothing is shaded.
 */
export const offSessionTimes = (prices) => {
  const out = new Set();
  for (const p of prices || []) if (p?.inRunSession === false) out.add(toBarTime(p.date));
  return out;
};

/** "outside the strategy run session (10:00-18:50 Moscow)"; without the brackets while the rule is not known. */
export const outsideSessionText = (rule) => `outside the strategy run session${rule ? ` (${rule})` : ''}`;
