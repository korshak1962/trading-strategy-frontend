// src/helper/showActions.js
//
// The whitelist of the Helper's buttons (screener architect_assistant_stage2_v1.md §5.1 / §5.2,
// designer_assistant_stage2_v1.md §3, owner Q4 "Run one more"). A button the server sends is generic
// `{actionId, type, payload, label?}` (a run card's own buttons come flat: `{type, runId}`); this
// module maps `type` to the label, glyph and tooltip, so the model can never word a button or make
// "Open in Backtest" do something else. An unknown type, or a payload missing a required id, is
// dropped (not rendered). Nothing happens until the user clicks.

import { isTimeframe, timeframeLabel } from '../api/timeframes';

const RUN_ID_RE = /^AR-\d{8}-\d+$/;
const TICKER_RE = /^[A-Z0-9.^=_-]{1,20}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}/;

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const posInt = (v) => {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  return Number.isInteger(n) && n > 0 ? n : null;
};
const day = (v) => (typeof v === 'string' && DAY_RE.test(v) ? v.slice(0, 10) : null);

/** Payload validators: → the clean payload, or null when a required field is missing. */
const PAYLOADS = {
  OPEN_RUN: (p) => (typeof p.runId === 'string' && RUN_ID_RE.test(p.runId) ? { runId: p.runId } : null),
  OPEN_CASE: (p) => (posInt(p.caseId) ? { caseId: posInt(p.caseId) } : null),
  OPEN_STRATEGY: (p) => (posInt(p.strategyId)
    ? { strategyId: posInt(p.strategyId), version: posInt(p.version) } : null),
  OPEN_DRAFT: (p) => (posInt(p.draftId) ? { draftId: posInt(p.draftId) } : null),
  SHOW_CHART: (p) => {
    const ticker = String(p.ticker || '').trim().toUpperCase();
    if (!TICKER_RE.test(ticker) || !isTimeframe(p.timeframe)) return null;
    return { ticker, timeframe: p.timeframe, from: day(p.from), to: day(p.to) };
  },
  OFFER_DOWNLOAD: (p) => {
    const tickers = (Array.isArray(p.tickers) ? p.tickers : []).map((t) => String(t || '').trim().toUpperCase())
      .filter((t) => TICKER_RE.test(t));
    if (!tickers.length || !isTimeframe(p.timeFrame) || typeof p.market !== 'string' || !p.market
      || typeof p.source !== 'string' || !p.source) return null;
    return { market: p.market, source: p.source, tickers, timeFrame: p.timeFrame, from: p.from ?? null, to: null };
  },
  RUN_ONE_MORE: (p) => (typeof p.grantId === 'string' && p.grantId.trim() ? { grantId: p.grantId.trim() } : null),
  // frontend-only (a notice's second button, owner O-D2)
  OPEN_DOWNLOADER: () => ({}),
};

export const SHOW_ACTION_TYPES = Object.freeze(Object.keys(PAYLOADS));

/** The actions that open another screen (the App applies them); the rest act inside the panel. */
export const NAVIGATING = Object.freeze(['OPEN_RUN', 'OPEN_CASE', 'OPEN_STRATEGY', 'OPEN_DRAFT', 'SHOW_CHART', 'OPEN_DOWNLOADER']);

/**
 * One button item → `{actionId, type, payload}` or null (unknown type / bad payload). Accepts the
 * generic shape and the flat shape of a run card's buttons. The item's `label` is ignored.
 */
export const normalizeAction = (item, fallbackId = null) => {
  if (!isObj(item) || typeof item.type !== 'string' || !PAYLOADS[item.type]) return null;
  let raw = item.payload;
  if (!isObj(raw)) {
    const { type: _t, actionId: _a, label: _l, ...rest } = item;
    raw = rest;
  }
  const payload = PAYLOADS[item.type](raw);
  if (!payload) return null;
  const actionId = typeof item.actionId === 'string' && item.actionId ? item.actionId
    : (fallbackId || `${item.type}:${JSON.stringify(payload)}`);
  return { actionId, type: item.type, payload };
};

/** A list of button items → the whitelisted ones (unknown / malformed dropped). */
export const normalizeActions = (items, idPrefix = 'a') => (Array.isArray(items) ? items : [])
  .map((it, i) => normalizeAction(it, `${idPrefix}-${i}`))
  .filter(Boolean);

/**
 * Label, glyph and tooltip of a whitelisted action (designer §3.1 / §7). `ctx.name` = the strategy
 * name when the caller knows it.
 */
export const actionView = (action, ctx = {}) => {
  const p = action?.payload || {};
  switch (action?.type) {
    case 'OPEN_RUN':
      return { label: 'Open in Backtest', glyph: '▶', title: 'Fill the Backtest form with this run\'s settings and run it once' };
    case 'OPEN_CASE':
      return { label: `Open case #${p.caseId}`, glyph: '▤', title: `Load case #${p.caseId} into the Backtest form. Nothing runs until you press Run.` };
    case 'OPEN_STRATEGY':
      return { label: 'Open in Constructor', glyph: '✎', title: ctx.name ? `Open «${ctx.name}» in the Constructor` : 'Open the strategy in the Constructor' };
    case 'OPEN_DRAFT':
      return { label: 'Open draft in Constructor', glyph: '✎', title: 'Open the Helper\'s draft as an unsaved strategy. Nothing is saved until you press Save.' };
    case 'SHOW_CHART': {
      const range = [p.from, p.to].filter(Boolean).join('–');
      return { label: 'Open chart', glyph: '⌇', title: `Open ${p.ticker} ${timeframeLabel(p.timeframe)}${range ? ` ${range}` : ''} on the Indicators Chart` };
    }
    case 'OFFER_DOWNLOAD': {
      const t = `${p.tickers.join(', ')} ${timeframeLabel(p.timeFrame)}`;
      return { label: `Download ${t}`, glyph: '⤓', title: `Downloads ${t} prices for the full available history, like the Downloader. Takes up to a few minutes.` };
    }
    case 'RUN_ONE_MORE':
      return { label: 'Run one more', glyph: '↻', title: 'Let the Helper run one more variant on the same data. It is counted like the others.' };
    case 'OPEN_DOWNLOADER':
      return { label: 'Open Downloader', glyph: '', title: 'Open the Downloader tab' };
    default:
      return null;
  }
};

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The Indicators Chart request of SHOW_CHART: its dates, else the last 5 years to today. The end
 * runs through the end of its day (DAY bars are stamped in the morning).
 */
export const chartRequestOf = (payload, now = new Date()) => {
  const to = payload?.to || isoDay(now);
  const fromDate = new Date(now);
  fromDate.setFullYear(fromDate.getFullYear() - 5);
  const from = payload?.from || isoDay(fromDate);
  return { ticker: payload?.ticker, timeframes: [payload?.timeframe], from, to: `${to}T23:59:59`, view: 'FULL', withChannels: false };
};

/** The plain text of a failed show action (designer §3.2), by the action and the error. */
export const showErrorText = (action, err) => {
  const status = err?.status;
  const code = err?.code || err?.body?.error || null;
  const p = action?.payload || {};
  if (status === undefined || status === null) return 'The server did not answer. Is the backend running?';
  switch (action?.type) {
    case 'OPEN_RUN':
      if (status === 404) return 'This Helper run is no longer available (older than 90 days).';
      if (code === 'STRATEGY_DELETED') return `The run's strategy${err?.body?.strategyId ? ` #${err.body.strategyId}` : ''} was deleted.`;
      if (code === 'AGENT_RUN_IS_DRAFT_PREVIEW') return 'This run is a draft preview: open the draft in the Constructor instead.';
      break;
    case 'OPEN_CASE':
      if (status === 404) return `Case #${p.caseId} no longer exists.`;
      break;
    case 'OPEN_STRATEGY':
      if (status === 404) return `Strategy #${p.strategyId} was deleted.`;
      break;
    case 'OPEN_DRAFT':
      if (status === 404) return 'This draft is no longer available (drafts last as long as the chat, at most 7 days).';
      break;
    default:
      break;
  }
  return err?.detail || err?.message || `Could not open it (error ${status}).`;
};

/**
 * The buttons of a run card (designer §2.1 / §3.1): the server's own (a run card carries only
 * `{type: OPEN_RUN, runId}`) plus the ones derived here from the card's data, all through the same
 * whitelist - Open in Constructor (the run's strategy and version; a draft preview: Open draft in
 * Constructor) and Open chart (the run's ticker, TF and period). One button per type, in the order
 * Backtest · Constructor · chart.
 */
export const runCardActions = (d) => {
  if (!isObj(d)) return [];
  const base = `${d.runId || 'run'}-a`;
  const derived = [];
  if (d.kind === 'DRAFT_PREVIEW') {
    if (d.draft?.id != null) derived.push({ type: 'OPEN_DRAFT', draftId: d.draft.id });
  } else if (d.strategy?.id != null) {
    derived.push({ type: 'OPEN_STRATEGY', strategyId: d.strategy.id, version: d.strategy.version ?? null });
  }
  if (d.ticker && d.timeframe) {
    const p = isObj(d.period) ? d.period : {};
    derived.push({ type: 'SHOW_CHART', ticker: d.ticker, timeframe: d.timeframe, from: p.start ?? null, to: p.endOpen ? null : (p.end ?? null) });
  }
  const all = [...normalizeActions(d.actions, base), ...normalizeActions(derived, `${base}-d`)];
  const order = ['OPEN_RUN', 'OPEN_STRATEGY', 'OPEN_DRAFT', 'SHOW_CHART'];
  const seen = new Set();
  return all.filter((a) => (seen.has(a.type) ? false : (seen.add(a.type), true)))
    .sort((a, b) => (order.indexOf(a.type) + 1 || 99) - (order.indexOf(b.type) + 1 || 99));
};
