// src/api/timeframes.js
//
// The timeframes of the app and what limits them. GET /api/timeframes, asked once at app start:
//   {timeframes: [{code, label, rank, intraday}],
//    rules: [{id, feature, runTimeframes?, operandTimeframes?, maxBarsBack?, reason, advice?}]}
// Nothing else in the app lists timeframes, names them or decides where something runs
// (test/guard/timeframeLiterals.test.js). The general rule is code: a strategy reads its own timeframe or a
// longer one. Every exception is a rule of the server; `reason` and `advice` are shown as they come.
//
// `feature`: an indicator's code (CORR) or POSITION (a value of the open long), POSITION_VALUE (the value
// inside one), EVENTS (Within, From the last event), LEVELS, SCREENER, WATCH. A rule reads:
// - without maxBarsBack the lists say what is allowed: `runTimeframes` the run, `operandTimeframes` the
//   timeframe of the value (Run TF = the run's); a missing list is no limit;
// - with maxBarsBack the lists say where the limit holds: there the value needs Bars back ≤ maxBarsBack.
// A rule of an unknown feature limits nothing here: the server refuses such a run itself.
//
// Module state like indicatorCatalog.js: pure helpers read it, components re-render through useTimeframes().
import { useSyncExternalStore } from 'react';
import { apiRequest, readJson } from './httpClient';
import { FALLBACK_TIMEFRAMES } from './timeframesFallback'; // FALLBACK

/** The timeframe of a value "the timeframe the strategy runs on". */
export const RUN = 'RUN';
export const RUN_LABEL = 'Run TF';

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const codeList = (v) => (Array.isArray(v) ? Object.freeze(v.filter((x) => typeof x === 'string' && x)) : null);

/** The answer cleaned and sorted from short to long; null when it holds no timeframe. */
export const normalizeTimeframes = (raw, fromServer = true) => {
  const timeframes = (Array.isArray(raw?.timeframes) ? raw.timeframes : [])
    .filter((t) => t && typeof t.code === 'string' && t.code)
    .map((t, i) => Object.freeze({
      code: t.code, label: text(t.label) || t.code, rank: Number.isFinite(t.rank) ? t.rank : i, intraday: t.intraday === true,
    }))
    .sort((a, b) => a.rank - b.rank);
  if (!timeframes.length) return null;
  const rules = (Array.isArray(raw.rules) ? raw.rules : [])
    .filter((r) => r && typeof r.feature === 'string' && r.feature)
    .map((r) => Object.freeze({
      id: r.id ?? null,
      feature: r.feature,
      runTimeframes: codeList(r.runTimeframes),
      operandTimeframes: codeList(r.operandTimeframes),
      maxBarsBack: Number.isInteger(r.maxBarsBack) ? r.maxBarsBack : null,
      reason: text(r.reason),
      advice: text(r.advice),
    }));
  return Object.freeze({
    fromServer,
    timeframes: Object.freeze(timeframes),
    rules: Object.freeze(rules),
    codes: Object.freeze(timeframes.map((t) => t.code)),
    byCode: new Map(timeframes.map((t) => [t.code, t])),
  });
};

const FALLBACK_STATE = normalizeTimeframes(FALLBACK_TIMEFRAMES, false); // FALLBACK
let state = FALLBACK_STATE;
const listeners = new Set();

/** Registers a server answer; null (or an answer without timeframes) = the fallback. */
export const setTimeframes = (raw) => {
  state = normalizeTimeframes(raw) || FALLBACK_STATE;
  listeners.forEach((l) => l());
};
export const getTimeframes = () => state;
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** The current timeframes; the component re-renders when the server's answer arrives. */
export const useTimeframes = () => useSyncExternalStore(subscribe, getTimeframes, getTimeframes);

const RETRY_MS = 15000;

/**
 * Asks the server until it gives a definite answer: 200, or 404 = it does not know the endpoint. Anything else
 * (it is starting, no connection) is asked again. → a function that stops asking.
 */
export const startTimeframes = ({ retryMs = RETRY_MS } = {}) => {
  let timer = null;
  let stopped = false;
  const ask = async () => {
    try {
      const raw = await readJson(await apiRequest('/api/timeframes', undefined, 'Loading timeframes failed', { record: false }));
      if (!stopped) setTimeframes(raw);
    } catch (err) {
      if (!stopped && err?.status !== 404) timer = setTimeout(ask, retryMs);
    }
  };
  ask();
  return () => { stopped = true; clearTimeout(timer); };
};

// ---- facts ----

/** Every timeframe, from short to long. */
export const timeframeCodes = () => state.codes;
export const isTimeframe = (tf) => state.byCode.has(tf);
export const timeframeLabel = (tf) => (tf === RUN ? RUN_LABEL : state.byCode.get(tf)?.label ?? String(tf ?? ''));
/** Bars inside a trading day: their time matters. */
export const isIntraday = (tf) => state.byCode.get(tf)?.intraday === true;
/** The place from short to long; -1 for an unknown one. */
export const timeframeRank = (tf) => state.codes.indexOf(tf);
/** Is `a` longer than `b` (false when one of them is unknown). */
export const isLongerTimeframe = (a, b) => isTimeframe(a) && isTimeframe(b) && timeframeRank(a) > timeframeRank(b);
/** The shortest of `tfs`, null for none. */
export const shortestTimeframe = (tfs) => (tfs || []).reduce((a, b) => (a == null || isLongerTimeframe(a, b) ? b : a), null);

/** "Hour, Day and Week" (`word` 'or': "Hour, Day or Week"). */
export const timeframesText = (tfs, word = 'and') => {
  const l = (tfs || []).map(timeframeLabel);
  return l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} ${word} ${l[l.length - 1]}`;
};
/** "Hour, Day, Week". */
export const timeframesList = (tfs) => (tfs || []).map(timeframeLabel).join(', ');

// ---- limits ----

const sentence = (s) => (!s || /[.!?]$/.test(s) ? s : `${s}.`);
/** The server's words of a limit: "reason. advice" */
export const limitText = (rule) => [rule?.reason, rule?.advice].filter(Boolean).map(sentence).join(' ');

const breaks = (rule, run, tf, barsBack) => {
  const runIn = !rule.runTimeframes || rule.runTimeframes.includes(run);
  const tfIn = !rule.operandTimeframes || rule.operandTimeframes.includes(tf);
  return rule.maxBarsBack == null ? !(runIn && tfIn) : runIn && tfIn && barsBack > rule.maxBarsBack;
};

/**
 * What stops a run on `run` from reading one value: `{general}` when the value's timeframe is shorter than the
 * run's (then no rule is asked), and the broken rules.
 * @param {{features: string[], tf?: string, barsBack?: number, extraRules?: Array}} read `tf` RUN / absent = the run's
 */
export const limitsOf = (read, run) => {
  const tf = !read.tf || read.tf === RUN ? run : read.tf;
  if (isLongerTimeframe(run, tf)) return { general: true, rules: [] };
  const rules = [...state.rules, ...(read.extraRules || [])]
    .filter((r) => read.features.includes(r.feature) && breaks(r, run, tf, Number(read.barsBack) || 0));
  return { general: false, rules };
};

/** The first limit of a feature on a run timeframe (a screener filter, a watch), or null. */
export const featureLimit = (feature, tf) => limitsOf({ features: [feature], tf }, tf).rules[0] || null;
/** The timeframes a feature works on. */
export const featureTimeframes = (feature) => timeframeCodes().filter((tf) => !featureLimit(feature, tf));
/** Can a run on this timeframe read earlier bars. FALLBACK: always true with the server's rules. */
export const readsEarlierBars = (run) => !isTimeframe(run) || !featureLimit('BARS_BACK', run);
