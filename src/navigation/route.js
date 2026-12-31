// src/navigation/route.js
//
// Hash routes of the app (screener logs/agents/architect.md "Browser navigation" §1): which tab is
// open, the Screener sub-view (view, filter, run) and the Channel Explorer request. Pure functions;
// useHashRoute applies them to window.location / history.
//
//   #/backtest
//   #/backtest?run=AR-20261213-0007    (Helper run: fill the form, run once - then replaced by #/backtest)
//   #/backtest?case=321                 (Helper chat: load a saved case; nothing runs)
//   #/channels?ticker=AAPL&tf=DAY&from=2020-01-01&to=2026-10-28
//   #/channels?ticker=AAPL&tf=DAY&from=2020-01-01&to=2026-10-28&ch=0   (Indicators Chart
//                                       without the channels overlay; no `ch` = with channels, as
//                                       every link made before the tab was renamed). `view` (A / B) of
//                                       older links is ignored
//   #/channels?...&LEVELS.zones.swingBars=4&minStrength=3   (Indicators Chart with these level zone numbers, under
//                                       the server's names; minStrength only for the zones of a strategy's run)
//   #/screener                          (= view filters)
//   #/screener/results?filter=12&run=345
//   #/screener/universe
//   #/downloader
//   #/watchlist
//   #/constructor                       (strategy constructor: the list)
//   #/constructor?id=12                 (… with strategy 12 open in the editor)
//   #/constructor?id=12&version=3       (… the Helper talked about v3: a note when it is not current)
//   #/constructor?draft=45              (the Helper's draft 45 as an unsaved strategy)
//
// The URL of a Channels entry holds only the readable part of the request; the full request
// (detector params, lastActualChannelsOnly) travels in history.state.channelsRequest. Without it
// (a pasted link) the detector defaults apply.

import { isTimeframe } from '../api/timeframes';
import { CHART_DETECTOR_DEFAULTS } from '../components/channelExplorer/RecursiveParamsPanel';
import { minWidthAtrOf } from '../components/channelExplorer/format';
import { channelFetchTimeFrame, detectParamsFromSource } from '../utils/channelLayer';
import { LEVEL_VARIANT_RE, levelNumbersOf, wrongLevelNumbersOf } from '../utils/levelZones';
import { confirmPairOfParams, confirmParams, effectiveConfirm } from '../components/strategyConstructor/channelConfirmUnits';

export const TABS = ['backtest', 'channels', 'screener', 'constructor', 'downloader', 'watchlist'];
export const DEFAULT_TAB = 'backtest';

const SCREENER_VIEWS = ['filters', 'results', 'universe'];
// Yield limits of a Screener filter or of an older entry are not taken over: the chart has none.
const DETECTOR_PARAM_KEYS = ['coveragePct', 'minBars', 'minWidthPct'];
const TICKER_RE = /^[A-Z0-9.^=_-]{1,20}$/;
const RUN_ID_RE = /^AR-\d{8}-\d+$/;
// A bare day, or a day with a time (the Screener sends the end of the basis day: ...T23:59:59).
const DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/;

/** A positive integer id from a URL parameter, else null. */
export const parseId = (v) => (typeof v === 'string' && /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : null);

const validDate = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);

const strengthOf = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);

/** The run a view shows the zones of: `{ticker, timeframe, from}`, `from` = the day of its first bar. */
const normalizeRun = (run) => {
  const from = validDate(run?.from);
  return from && typeof run.ticker === 'string' && isTimeframe(run.timeframe) ? { ticker: run.ticker.toUpperCase(), timeframe: run.timeframe, from } : null;
};

/**
 * The Levels a request asks for `{numbers, view?, minStrength?, runMinTouches?, variant?, run?, wrong?}`, null when it
 * names no zone number (the viewer's own Levels stay). `view`: they came from a strategy's run or a link and are not
 * remembered; `runMinTouches`: the run's Min touches when it is not the default, only to say that it is not applied;
 * `wrong` {name: text}: what an address has in place of a number. It stays in the address, so a reload names it again.
 */
const normalizeLevels = (raw) => {
  const numbers = levelNumbersOf(raw?.numbers);
  if (raw?.view !== true) return numbers && { numbers };
  const wrong = wrongLevelNumbersOf({ ...raw.wrong, ...raw.numbers });
  if (!numbers && !wrong) return null;
  const run = normalizeRun(raw.run);
  return {
    numbers: numbers ?? {}, view: true, minStrength: strengthOf(raw.minStrength), runMinTouches: strengthOf(raw.runMinTouches),
    ...(typeof raw.variant === 'string' && LEVEL_VARIANT_RE.test(raw.variant) ? { variant: raw.variant } : {}),
    ...(run ? { run } : {}),
    ...(wrong ? { wrong } : {}),
  };
};
const levelsInAddress = (levels) => (levels ? JSON.stringify([levels.numbers, levels.wrong ?? null, levels.minStrength ?? null]) : '');

/**
 * A Channels / Indicators Chart request {ticker, from, to, timeframes, params,
 * lastActualChannelsOnly, withChannels, levels?}, every field validated and defaulted; null if it has
 * no ticker or no valid dates. The candles are drawn on the finest of `timeframes`; the channels
 * overlay (when `withChannels`, the default) is detected on all of them.
 */
export const normalizeChannelsRequest = (req) => {
  if (!req || typeof req !== 'object') return null;
  const ticker = String(req.ticker || '').trim().toUpperCase();
  const from = validDate(req.from);
  const to = validDate(req.to);
  if (!TICKER_RE.test(ticker) || !from || !to) return null;
  const tfs = (Array.isArray(req.timeframes) ? req.timeframes : []).filter(isTimeframe);
  const timeframes = tfs.length ? [...new Set(tfs)] : ['DAY'];
  const params = { ...CHART_DETECTOR_DEFAULTS };
  DETECTOR_PARAM_KEYS.forEach((k) => {
    const v = req.params?.[k];
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    if (Number.isFinite(n)) params[k] = n;
  });
  params.logPrice = true;
  const levels = normalizeLevels(req.levels);
  const atr = minWidthAtrOf(req.params?.minWidthAtr); // Min width in × ATR (Indicators Chart), else in %
  if (atr != null) params.minWidthAtr = atr;
  // Confirm bars / Confirm width: both or none (none = the user's own last numbers)
  Object.assign(params, confirmParams(confirmPairOfParams(req.params)));
  return {
    ticker,
    from,
    to,
    timeframes,
    params,
    lastActualChannelsOnly: req.lastActualChannelsOnly !== false,
    withChannels: req.withChannels !== false,
    // the pair is not the user's own one: it came from a Screener filter and belongs to this view only
    ...(req.viewConfirm === true && params.confirmBars != null ? { viewConfirm: true } : {}),
    ...(levels ? { levels } : {}),
  };
};

/**
 * The request the tab opens with when the user clicks it: the chart shown last, but with the user's own Confirm bars /
 * Confirm width when that chart had a Screener filter's, and the own Levels when it had those of a run or a link.
 */
export const directChannelsRequest = (req) => {
  if (req?.levels?.view) {
    const { levels: _l, ...own } = req;
    return directChannelsRequest(own);
  }
  if (!req?.viewConfirm) return req;
  const { viewConfirm: _v, params, ...rest } = req;
  const { confirmBars: _b, confirmWidthAtr: _w, ...detector } = params;
  return { ...rest, params: detector };
};

/**
 * The route of a click on a tab, the open one included: what the tab showed last (`last`: {screener, channels,
 * constructed}), the Indicators Chart with the user's own pair. For a chart that has no filter's pair this is the
 * entry already shown, so a click on the open tab moves nowhere (useHashRoute).
 */
export const tabClickRoute = (tab, last) => {
  if (tab === 'screener') return { tab, screener: last.screener };
  if (tab === 'channels') return { tab, channels: directChannelsRequest(last.channels) };
  if (tab === 'constructor') return { tab, constructed: last.constructed };
  return { tab };
};

/**
 * The Screener's "open in Channels" request {ticker, timeframe, startDate, endDate, params}
 * as an Explorer request. The end runs through the END of the basis day: DAY bars are stamped
 * 09:00 and a bare date is sent as T00:00:00, which would drop the basis bar itself.
 */
export const channelsRequestFromScreener = (req) => normalizeChannelsRequest({
  ticker: req?.ticker,
  from: req?.startDate,
  to: /^\d{4}-\d{2}-\d{2}$/.test(req?.endDate || '') ? `${req.endDate}T23:59:59` : req?.endDate,
  timeframes: [req?.timeframe],
  params: req?.params,
  lastActualChannelsOnly: true,
  viewConfirm: true,
});

/**
 * The channels a strategy of a result read (an entry of resolveChannelSources) as an Indicators Chart request: the same
 * ticker, channel timeframe, first and last bar, and the numbers of that run. For this view only, as a filter's.
 */
export const channelsRequestFromStrategy = (source) => {
  const params = detectParamsFromSource(source);
  return normalizeChannelsRequest({
    ticker: source?.ticker,
    from: String(source?.startDate || '').slice(0, 10),
    to: `${String(source?.endDate || '').slice(0, 10)}T23:59:59`,
    timeframes: [channelFetchTimeFrame(source)],
    params: { ...params, ...confirmParams(effectiveConfirm(confirmPairOfParams(params))) },
    viewConfirm: true,
  });
};

/**
 * The level zones of a strategy's run (levelsChart.js) as an Indicators Chart request: the same ticker, timeframe and
 * dates, the run's zone numbers and Min zone strength. For this view only; the viewer's Channels stay as they are.
 */
export const levelsRequestFromStrategy = (source) => normalizeChannelsRequest({
  ticker: source?.ticker,
  from: String(source?.startDate || '').slice(0, 10),
  to: `${String(source?.endDate || '').slice(0, 10)}T23:59:59`,
  timeframes: [source?.timeFrame],
  withChannels: false,
  levels: { numbers: source?.numbers, view: true, minStrength: source?.minStrength, runMinTouches: source?.runMinTouches,
    run: { ticker: source?.ticker, timeframe: source?.timeFrame, from: String(source?.startDate || '').slice(0, 10) } },
});

/** Stable identity of a detection request: equal keys = the same detection. */
export const channelsRequestKey = (req) => {
  const r = normalizeChannelsRequest(req);
  if (!r) return null;
  const params = [...DETECTOR_PARAM_KEYS, 'minWidthAtr', 'confirmBars', 'confirmWidthAtr'].filter((k) => r.params[k] != null)
    .map((k) => `${k}=${r.params[k]}`).join(',');
  return [r.ticker, r.timeframes.join(','), r.from, r.to, r.lastActualChannelsOnly ? 1 : 0, params,
    r.withChannels ? 'ch' : 'noch', ...(r.levels ? [JSON.stringify(r.levels)] : [])].join('|');
};

const sameReadable = (a, b) => !!a && !!b && a.ticker === b.ticker && a.from === b.from && a.to === b.to
  && a.timeframes.join(',') === b.timeframes.join(',') && a.withChannels === b.withChannels
  && levelsInAddress(a.levels) === levelsInAddress(b.levels);

/**
 * Parses a location hash (with its history.state) into a route:
 * {tab, screener: {view, filterId, runId} | null, channels: request | null, constructed: {id, version,
 * draftId} | null (constructor tab), backtest: {runId, caseId} | null (backtest tab, a Helper link)}.
 * Unknown tab or garbage → the default tab; invalid ids are dropped. The caller compares
 * formatHash(route) with the hash to canonicalise the URL.
 */
export const parseHash = (hash, state = null) => {
  const raw = String(hash || '').replace(/^#/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const query = new URLSearchParams(queryPart);
  const tab = TABS.includes(segments[0]) ? segments[0] : DEFAULT_TAB;

  if (tab === 'screener') {
    const view = SCREENER_VIEWS.includes(segments[1]) ? segments[1] : 'filters';
    const filterId = view === 'results' ? parseId(query.get('filter')) : null;
    const runId = view === 'results' && filterId != null ? parseId(query.get('run')) : null;
    return { tab, screener: { view, filterId, runId }, channels: null, constructed: null, backtest: null };
  }

  if (tab === 'constructor') {
    const draftId = parseId(query.get('draft'));
    const id = draftId != null ? null : parseId(query.get('id'));
    const version = id != null ? parseId(query.get('version')) : null;
    return { tab, screener: null, channels: null, constructed: { id, version, draftId }, backtest: null };
  }

  if (tab === 'channels') {
    const fromUrl = query.get('ticker') ? normalizeChannelsRequest({
      ticker: query.get('ticker'),
      from: query.get('from'),
      to: query.get('to'),
      timeframes: (query.get('tf') || '').split(','),
      withChannels: query.get('ch') !== '0',
      levels: { numbers: Object.fromEntries(query), view: true, minStrength: query.get('minStrength') },
    }) : null;
    // The full request from history.state when it is the one this URL names.
    const fromState = normalizeChannelsRequest(state?.channelsRequest);
    const channels = fromState && (!fromUrl || sameReadable(fromState, fromUrl)) && query.get('ticker')
      ? fromState : fromUrl;
    return { tab, screener: null, channels, constructed: null, backtest: null };
  }

  if (tab === 'backtest') {
    const run = query.get('run');
    const runId = typeof run === 'string' && RUN_ID_RE.test(run) ? run : null;
    const caseId = runId == null ? parseId(query.get('case')) : null;
    return { tab, screener: null, channels: null, constructed: null, backtest: runId || caseId != null ? { runId, caseId } : null };
  }

  return { tab, screener: null, channels: null, constructed: null, backtest: null };
};

/** The canonical hash of a route. */
export const formatHash = (route) => {
  const tab = TABS.includes(route?.tab) ? route.tab : DEFAULT_TAB;
  if (tab === 'screener') {
    const s = route.screener || {};
    const view = SCREENER_VIEWS.includes(s.view) ? s.view : 'filters';
    if (view === 'filters') return '#/screener';
    if (view === 'universe') return '#/screener/universe';
    const q = new URLSearchParams();
    if (s.filterId != null) {
      q.set('filter', String(s.filterId));
      if (s.runId != null) q.set('run', String(s.runId));
    }
    const qs = q.toString();
    return `#/screener/results${qs ? `?${qs}` : ''}`;
  }
  if (tab === 'constructor') {
    const { id, version, draftId } = route.constructed || {};
    if (Number.isInteger(draftId) && draftId > 0) return `#/constructor?draft=${draftId}`;
    if (!(Number.isInteger(id) && id > 0)) return '#/constructor';
    return Number.isInteger(version) && version > 0 ? `#/constructor?id=${id}&version=${version}` : `#/constructor?id=${id}`;
  }
  if (tab === 'channels') {
    const r = normalizeChannelsRequest(route.channels);
    if (!r) return '#/channels';
    const q = new URLSearchParams({ ticker: r.ticker, tf: r.timeframes.join(','), from: r.from, to: r.to });
    if (!r.withChannels) q.set('ch', '0');
    Object.entries({ ...r.levels?.numbers, ...r.levels?.wrong }).forEach(([path, v]) => q.set(path, String(v)));
    if (r.levels?.minStrength != null) q.set('minStrength', String(r.levels.minStrength));
    return `#/channels?${q.toString()}`;
  }
  if (tab === 'backtest') {
    const b = route.backtest || {};
    if (typeof b.runId === 'string' && RUN_ID_RE.test(b.runId)) return `#/backtest?run=${b.runId}`;
    if (Number.isInteger(b.caseId) && b.caseId > 0) return `#/backtest?case=${b.caseId}`;
  }
  return `#/${tab}`;
};

/** history.state for a route (the full Channels request travels here). */
export const routeState = (route) => ({
  channelsRequest: route?.tab === 'channels' ? normalizeChannelsRequest(route.channels) : null,
});
