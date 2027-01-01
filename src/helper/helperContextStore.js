// src/helper/helperContextStore.js
//
// What the Helper is told about the screen (screener logs/agents/architect.md, helper §3.2;
// logs/agents/designer.md §4 "Context sent indicator", §5). A module store, no React:
//   - each tab registers a getter of the fields it shows (hooks/useHelperScreenContext.js);
//   - api/httpClient.js and the fetch-based API modules record the last failed request
//     (recordProblem), an "Ask helper" link records the error it sits next to while it is on screen;
//   - results with warnings record them (recordWarnings);
//   - buildHelperContext() assembles the snapshot sent with a question: canonical key order,
//     <= CONTEXT_MAX_CHARS of JSON (the backend re-checks).
// It also carries the "open the Helper" request of an "Ask helper" link (openHelper /
// subscribeHelperOpen), so a link deep in a panel needs no prop drilling.
//
// Nothing here is sent anywhere by itself: the panel shows exactly this snapshot under
// "Screen info shared" and sends it only with a question.

import { timeframeLabel } from '../api/timeframes';

export const CONTEXT_MAX_CHARS = 8000;
export const STRATEGY_DRAFT_MAX_CHARS = 4000;
export const PROBLEM_MAX_AGE_SECONDS = 15 * 60;
export const WARNINGS_MAX = 5;
/** The assistant drops a larger acktestConfig (helper.agent.backtest-config-max-chars). */
export const BACKTEST_CONFIG_MAX_CHARS = 3000;
const STR_MAX = 300;

/** The tabs of navigation/route.js TABS, as the header names them. */
export const TAB_LABELS = Object.freeze({
  backtest: 'Strategy Backtester',
  channels: 'Indicators Chart',
  screener: 'Screener',
  constructor: 'Strategy Constructor',
  downloader: 'Downloader',
  watchlist: 'Watchlist',
});

const state = {
  tab: null,
  getters: new Map(),
  problem: null,
  problemSeq: 0,
  warnings: null,
  openListeners: new Set(),
  changeListeners: new Set(),
};

let changePending = false;

/**
 * Tells the subscribers (the open Helper panel) that the snapshot may have changed. Deferred and
 * coalesced: a change made while a component renders (the App sets the tab in its render) never
 * updates another component during that render.
 */
const notifyChange = () => {
  if (changePending || state.changeListeners.size === 0) return;
  changePending = true;
  Promise.resolve().then(() => {
    changePending = false;
    state.changeListeners.forEach((fn) => { try { fn(); } catch { /* a listener's own problem */ } });
  });
};

/**
 * Subscribes to store changes (tab, registered getters, last problem, warnings). Form fields are
 * read by the getters on demand, so a subscriber that shows the snapshot also re-reads it now and then.
 * @returns {() => void} unsubscribes
 */
export const subscribeHelperContext = (fn) => {
  state.changeListeners.add(fn);
  return () => state.changeListeners.delete(fn);
};

const strOrNull = (v, max = STR_MAX) => {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** The tab on screen (App sets it on every route change); problems are stamped with it. */
export const setHelperActiveTab = (tab) => {
  const next = tab || null;
  if (state.tab === next) return;
  state.tab = next;
  notifyChange();
};

/**
 * Registers the getter of a tab's visible fields. The getter returns a plain object (the tab's
 * `view` entry); a `strategyDraft` string in it is lifted to the snapshot's top level, and so are
 * `backtestConfig` (the on-screen result's StrategiesConfigDTO) and `backtestSummary` ({closedTrades,
 * longPnL, lastBar}) - the Helper's agent re-runs the on-screen backtest from them (assistant stage 2,
 * architect_assistant_stage2_v1.md §5.1 REPLAY).
 * @returns {() => void} unregisters (only if this getter is still the registered one)
 */
export const registerScreenContext = (tab, getter) => {
  state.getters.set(tab, getter);
  notifyChange();
  return () => { if (state.getters.get(tab) === getter) { state.getters.delete(tab); notifyChange(); } };
};

/**
 * Records the most recent error the user was shown. Fields (all optional): source (what failed,
 * e.g. "Optimize"), status (HTTP; null = backend unreachable), code, message, path, reason (the
 * backend's problem locator), jobErrorReason (a failed job's errorReason).
 * @returns {number} a token for clearProblem
 */
export const recordProblem = (p, now = Date.now()) => {
  if (!p) return 0;
  const message = strOrNull(p.message);
  if (!message && !strOrNull(p.code) && !strOrNull(p.reason) && !strOrNull(p.jobErrorReason)) return 0;
  state.problemSeq += 1;
  state.problem = {
    seq: state.problemSeq,
    at: now,
    tab: p.tab ?? state.tab,
    source: strOrNull(p.source, 80),
    status: Number.isInteger(p.status) ? p.status : null,
    code: strOrNull(p.code, 80),
    message,
    path: strOrNull(p.path, 120),
    reason: strOrNull(p.reason, 80),
    jobErrorReason: strOrNull(p.jobErrorReason, 80),
  };
  notifyChange();
  return state.problemSeq;
};

/** Forgets the problem recorded under `token` (the error left the screen); a newer one is kept. */
export const clearProblem = (token) => {
  if (token && state.problem?.seq === token) { state.problem = null; notifyChange(); }
};

/**
 * The warnings of the last result shown (`warningItems` entries {code, message}, or strings),
 * max WARNINGS_MAX; an empty list clears them.
 */
export const recordWarnings = (list, tab = state.tab) => {
  const items = (Array.isArray(list) ? list : [])
    .map((w) => (typeof w === 'string'
      ? { code: null, message: strOrNull(w) }
      : { code: strOrNull(w?.code, 80), message: strOrNull(w?.message ?? w?.text) }))
    .filter((w) => w.message || w.code)
    .slice(0, WARNINGS_MAX);
  state.warnings = items.length ? { tab, items } : null;
  notifyChange();
};

/** Test helper: back to an empty store. */
export const resetHelperContextStore = () => {
  state.tab = null;
  state.getters.clear();
  state.problem = null;
  state.warnings = null;
  state.openListeners.clear();
  state.changeListeners.clear();
};

const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** A copy with every string cut to `max` chars (arrays / objects walked). */
const cutStrings = (v, max) => {
  if (typeof v === 'string') return v.length > max ? `${v.slice(0, max - 1)}…` : v;
  if (Array.isArray(v)) return v.map((x) => cutStrings(x, max));
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cutStrings(x, max)]));
  return v;
};

/** Drops undefined values so the JSON (and the "what the helper sees" list) has no empty keys. */
const clean = (v) => {
  if (Array.isArray(v)) return v.map(clean);
  if (isPlain(v)) {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, clean(x)]));
  }
  return v;
};

const sizeOf = (ctx) => JSON.stringify(ctx).length;

/**
 * Fits a snapshot into `max` chars: the strategy draft is cut first, then the warnings dropped,
 * then every string cut to 300 chars, then the view dropped.
 */
export const capHelperContext = (ctx, max = CONTEXT_MAX_CHARS) => {
  let c = { ...ctx };
  if (c.backtestConfig && JSON.stringify(c.backtestConfig).length > BACKTEST_CONFIG_MAX_CHARS) delete c.backtestConfig;
  if (sizeOf(c) <= max) return c;
  delete c.backtestConfig;
  if (sizeOf(c) <= max) return c;
  if (c.strategyDraft) {
    const over = sizeOf(c) - max;
    const keep = c.strategyDraft.length - over - 1;
    if (keep >= 200) c.strategyDraft = `${c.strategyDraft.slice(0, keep - 1)}…`;
    else delete c.strategyDraft;
    if (sizeOf(c) > max) delete c.strategyDraft;
  }
  while (sizeOf(c) > max && c.warnings?.length) {
    c.warnings = c.warnings.slice(0, -1);
    if (!c.warnings.length) delete c.warnings;
  }
  if (sizeOf(c) > max) c = cutStrings(c, STR_MAX);
  if (sizeOf(c) > max) delete c.view;
  return c;
};

/**
 * The screen-context snapshot of a question (architect §3.2), or null when the user turned
 * sharing off. Canonical key order: route, tab, view, lastProblem, warnings, strategyDraft.
 * @param {{now?: number, route?: string, share?: boolean}} [opts]
 */
export const buildHelperContext = ({ now = Date.now(), route, share = true } = {}) => {
  if (!share) return null;
  const tab = state.tab;
  const hash = route ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const ctx = { route: strOrNull(hash, 200), tab };

  let view = null;
  let draft = null;
  let btConfig = null;
  let btSummary = null;
  const getter = tab ? state.getters.get(tab) : null;
  if (getter) {
    try {
      const v = getter();
      if (isPlain(v)) {
        const { strategyDraft, backtestConfig, backtestSummary, ...rest } = v;
        view = clean(rest);
        btConfig = isPlain(backtestConfig) ? clean(backtestConfig) : null;
        btSummary = isPlain(backtestSummary) ? clean(backtestSummary) : null;
        draft = typeof strategyDraft === 'string' && strategyDraft.trim() ? strategyDraft.trim() : null;
      }
    } catch {
      view = null;
    }
  }
  if (tab) ctx.view = { [tab]: view || {} };

  const p = state.problem;
  if (p && (p.tab == null || p.tab === tab)) {
    const age = Math.max(0, Math.round((now - p.at) / 1000));
    if (age <= PROBLEM_MAX_AGE_SECONDS) {
      ctx.lastProblem = {
        ageSeconds: age, source: p.source, status: p.status, code: p.code,
        message: p.message, path: p.path, reason: p.reason, jobErrorReason: p.jobErrorReason,
      };
    }
  }
  const w = state.warnings;
  if (w && (w.tab == null || w.tab === tab)) ctx.warnings = w.items.map((x) => ({ code: x.code, message: x.message }));
  if (draft) {
    ctx.strategyDraft = draft.length > STRATEGY_DRAFT_MAX_CHARS
      ? `${draft.slice(0, STRATEGY_DRAFT_MAX_CHARS - 1)}…` : draft;
  }
  if (btConfig) ctx.backtestConfig = btConfig;
  if (btSummary) ctx.backtestSummary = btSummary;
  return capHelperContext(ctx);
};

// ---- "What the helper sees": the snapshot as plain label: value lines ----

const LABELS = {
  mode: 'Mode', ticker: 'Ticker', timeframe: 'Time frame', timeframes: 'Time frames', startDate: 'Start date',
  endDate: 'End date', tradeStart: 'Trade start', longOnly: 'Long only', objective: 'Optimize for',
  strategies: 'Strategies', jobStatus: 'Job status', hasResult: 'Result on screen', resultSummary: 'Result',
  from: 'From', to: 'To', indicators: 'Indicators', withChannels: 'Channels', levels: 'Level zones',
  view: 'View', filterName: 'Filter', basis: 'Basis', runStatus: 'Run status', strategyName: 'Strategy',
  version: 'Version', dirty: 'Unsaved changes', selectedRule: 'Selected rule', source: 'Source',
  watchCount: 'Watches', selectedWatch: 'Selected watch', market: 'Market', validationErrors: 'Errors shown',
};

const human = (k) => LABELS[k] || k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

// a timeframe by its label, as everywhere on the screen; the snapshot itself keeps the code
const TIMEFRAME_KEYS = ['timeframe', 'timeframes'];
const SENTENCE_KEYS = ['validationErrors']; // whole sentences, with commas inside
const valueText = (v, key = null) => {
  if (v == null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (Array.isArray(v)) return v.length ? v.map((x) => valueText(x, key)).join(SENTENCE_KEYS.includes(key) ? ' | ' : ', ') : '—';
  if (isPlain(v)) return Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => `${human(k)} ${valueText(x, k)}`).join(', ') || '—';
  return TIMEFRAME_KEYS.includes(key) ? timeframeLabel(v) : String(v);
};

/**
 * The snapshot as [{label, value}] lines for the panel's "Screen info shared" disclosure: the
 * same data that is sent, nothing more (a timeframe is shown by its label).
 */
export const describeHelperContext = (ctx) => {
  if (!ctx) return [];
  const lines = [{ label: 'Tab', value: TAB_LABELS[ctx.tab] || ctx.tab || '—' }];
  const view = ctx.view?.[ctx.tab];
  if (isPlain(view)) {
    Object.entries(view).forEach(([k, v]) => {
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
      lines.push({ label: human(k), value: valueText(v, k) });
    });
  }
  const p = ctx.lastProblem;
  lines.push({ label: 'Last error', value: p ? `"${p.message || p.code || p.reason || p.jobErrorReason}"` : 'none' });
  if (p && (p.reason || p.code || p.jobErrorReason)) {
    lines.push({ label: 'Last error code', value: [p.code, p.reason, p.jobErrorReason].filter(Boolean).join(' · ') });
  }
  if (ctx.warnings?.length) lines.push({ label: 'Warnings', value: ctx.warnings.map((w) => w.message || w.code).join(' | ') });
  if (ctx.strategyDraft) lines.push({ label: 'Strategy rules', value: ctx.strategyDraft });
  if (ctx.backtestConfig) lines.push({ label: 'Backtest settings', value: 'the settings of the result on screen (to re-run it)' });
  const s = ctx.backtestSummary;
  if (s) {
    lines.push({ label: 'Result figures', value: [
      s.closedTrades != null ? `${s.closedTrades} closed trades` : null,
      s.longPnL != null ? `Long PnL ${s.longPnL}` : null,
      s.lastBar ? `last bar ${String(s.lastBar).slice(0, 10)}` : null,
    ].filter(Boolean).join(', ') || '—' });
  }
  return lines;
};

/** The one-line summary of the collapsed disclosure: "<tab> · <2–3 key fields> · last error: …". */
export const summarizeHelperContext = (ctx) => {
  if (!ctx) return 'not shared';
  const parts = [TAB_LABELS[ctx.tab] || ctx.tab || 'App'];
  const view = ctx.view?.[ctx.tab];
  if (isPlain(view)) {
    const keys = ['mode', 'ticker', 'timeframe', 'filterName', 'strategyName', 'view', 'selectedWatch'];
    keys.filter((k) => view[k] != null && view[k] !== '').slice(0, 3).forEach((k) => {
      const v = view[k];
      parts.push(isPlain(v) ? valueText(v.name ?? v) : valueText(v, k));
    });
  }
  const p = ctx.lastProblem;
  const err = p ? (p.message || p.code || p.reason || '') : '';
  parts.push(`last error: ${p ? `"${err.length > 40 ? `${err.slice(0, 39)}…` : err}"` : 'none'}`);
  return parts.join(' · ');
};

// ---- open requests ("Ask helper" links, Ctrl+/) ----

/** Asks the App to open the Helper, optionally with a pre-filled (never auto-sent) question. */
export const openHelper = ({ prefill = null } = {}) => {
  state.openListeners.forEach((fn) => { try { fn({ prefill }); } catch { /* a listener's own problem */ } });
};

/** @returns {() => void} unsubscribes */
export const subscribeHelperOpen = (fn) => {
  state.openListeners.add(fn);
  return () => state.openListeners.delete(fn);
};

/** The pre-filled question of an "Ask helper" link (designer §5). */
export const askQuestionFor = (text, kind = 'error') => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  const cut = t.length > STR_MAX ? `${t.slice(0, STR_MAX - 1)}…` : t;
  return kind === 'warning' ? `What does this warning mean: "${cut}"?` : `Why did I get this error: "${cut}"?`;
};
