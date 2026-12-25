// src/api/channelApi.js
//
// Recursive channel detection, served from screener's single consolidated backend (same
// dev-server proxy strategyApi.js already relies on — see vite.config.js's '/api' -> screener
// proxy). The old "windowed" algorithm and its separate channel-recursive:8081 base URL are
// gone: windowed detection was deleted server-side, and channel-recursive is no longer a
// separately-deployed service, so there is exactly one algorithm and one backend to call.

import { toLocalIsoDate } from '../utils/dates';
import { recordProblem } from '../helper/helperContextStore';

const API_BASE_URL = '/api/channels';

// A date-only value becomes the start of that day for a range start and the END of that day for a
// range end: DAY / WEEK / MONTH bars are stamped 09:00 and the backend filters `date <= endDate`,
// so an end of T00:00:00 would drop the end day's bar (TASK_channel_explorer_end_date_bug).
// A value that already carries a time (e.g. the Screener deep link's ...T23:59:59) is sent as is.
export const fmtDt = (val, endOfDay = false) => {
  if (!val) return '';
  const dayTime = endOfDay ? 'T23:59:59' : 'T00:00:00';
  // A user-picked Date → its literal calendar day (decision 0.18; toISOString() would shift it to UTC).
  if (val instanceof Date) return toLocalIsoDate(val) + dayTime;
  const s = String(val);
  return s.length === 10 ? `${s}${dayTime}` : s.substring(0, 19);
};

// Channel views (screener TASK_incremental_channels rev 2, architect.md §6.1):
//   FULL        - A, "as seen today": one full detect() over [startDate, endDate]. Knows the
//                 future of the range (look-ahead by meaning) - the default, the pre-feature contract.
//   INCREMENTAL - B, "as the strategy saw it": the bar-by-bar replay the channel strategies trade
//                 on, ending on the last CLOSED bar <= endDate (a forming bar is drawn, not processed).
export const CHANNEL_VIEW = Object.freeze({ FULL: 'FULL', INCREMENTAL: 'INCREMENTAL' });

let requests = 0;
const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${requests += 1}`;
const stopDetection = (requestId) => {
  fetch(`${API_BASE_URL}/detect/${requestId}/cancel`, { method: 'POST' }).catch(() => {});
};

/**
 * POST /api/channels/detect.
 * `signal` abandons the answer. With `barSet` (a whole history, up to minutes) the server is told to stop too:
 * POST /api/channels/detect/{requestId}/cancel; an older backend knows neither and calculates on.
 * `view` is sent only for B: an A request stays byte-for-byte the pre-feature one (the backend
 * treats a missing view as FULL). The response carries, per timeframe, `viewInfo[tf]`
 * ({view, semantics, firstBarDate, lastProcessedBarDate, barCount, formingBarDate,
 * currentChannelId, currentChannelAgeBars, constants {minConfirmBars, minConfirmWidthAtr, exitToleranceAtr},
 * lastExits[], message, replayMs}) - absent on an older backend, see normalizeViewInfo - and
 * `barsPerYear` ({HOUR: n, DAY: n}), the base of every slope per year on the ticker's market.
 */
export const detectChannels = async (
  ticker, startDate, endDate, timeframes, params = null, lastActualChannelsOnly = false,
  view = CHANNEL_VIEW.FULL, { barSet = null, runTimeFrame = null, signal = null } = {}
) => {
  const body = { ticker, startDate: fmtDt(startDate), endDate: fmtDt(endDate, true), timeframes, params, lastActualChannelsOnly };
  if (view === CHANNEL_VIEW.INCREMENTAL) body.view = CHANNEL_VIEW.INCREMENTAL;
  // A constructed strategy's own bars (view B only): absent = the strategies' bars
  if (barSet) body.barSet = barSet;
  // The channels a run on this timeframe saw on its bar `endDate`
  if (runTimeFrame) body.runTimeFrame = runTimeFrame;
  const requestId = barSet && signal ? newRequestId() : null;
  if (requestId) body.requestId = requestId;
  const onAbort = () => stopDetection(requestId);
  if (requestId) signal.addEventListener('abort', onAbort, { once: true });
  let res;
  try {
    res = await fetch(`${API_BASE_URL}/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } finally {
    if (requestId) signal.removeEventListener('abort', onAbort); // answered: nothing to stop
  }
  if (!res.ok) {
    let detail = '';
    try { const j = await res.json(); detail = j?.message || j?.error || ''; } catch { /* not JSON */ }
    recordProblem({ source: 'Channel detection', status: res.status, message: detail || `${res.status} ${res.statusText}` });
    throw new Error(`Channel detection failed: ${res.status} ${res.statusText}${detail ? ` - ${detail}` : ''}`);
  }
  return res.json();
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * viewInfo[tf] of a detect response, normalized: missing collections become [] / null, so the
 * UI can read it without guards. Returns null when the backend sent none for this timeframe
 * (an older backend). `constants` stays null when absent - the UI then shows nothing invented.
 */
export const normalizeViewInfo = (result, tf) => {
  const raw = result?.viewInfo?.[tf];
  if (!raw) return null;
  const c = raw.constants || null;
  return {
    view: raw.view || null,
    semantics: raw.semantics || null,
    firstBarDate: raw.firstBarDate || null,
    lastProcessedBarDate: raw.lastProcessedBarDate || null,
    barCount: isNum(raw.barCount) ? raw.barCount : null,
    formingBarDate: raw.formingBarDate || null,
    currentChannelId: raw.currentChannelId || null,
    currentChannelAgeBars: isNum(raw.currentChannelAgeBars) ? raw.currentChannelAgeBars : null,
    constants: c ? {
      minConfirmBars: isNum(c.minConfirmBars) ? c.minConfirmBars : null,
      minConfirmWidthAtr: isNum(c.minConfirmWidthAtr) ? c.minConfirmWidthAtr : null,
      exitToleranceAtr: isNum(c.exitToleranceAtr) ? c.exitToleranceAtr : null,
    } : null,
    lastExits: Array.isArray(raw.lastExits) ? raw.lastExits.filter(Boolean).map(e => ({ ...e, timeframe: tf })) : [],
    message: raw.message || null,
    replayMs: isNum(raw.replayMs) ? raw.replayMs : null,
  };
};

/**
 * OHLCV bars of one ticker / timeframe (GET /api/channels/prices):
 * [{date, open, high, low, close, volume}] ascending. `volume` (shares, MOEX too) is missing on an
 * older backend: callers treat a non-numeric volume as "no volume". HOUR / MIN5 bars also carry
 * `inRunSession` (does a strategy decide on the bar); other timeframes and an older backend do not.
 */
export const fetchPrices = async (ticker, timeframe, startDate, endDate, { signal = null } = {}) => {
  const params = new URLSearchParams({
    ticker,
    timeframe,
    start: fmtDt(startDate),
    end: fmtDt(endDate, true),
  });
  const res = await fetch(`${API_BASE_URL}/prices?${params}`, signal ? { signal } : undefined);
  if (!res.ok) {
    recordProblem({ source: 'Price fetch', status: res.status, message: `Price fetch failed: ${res.status} ${res.statusText}` });
    throw new Error(`Price fetch failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
};
