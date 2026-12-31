// src/api/strategyApi.js

import { COMPACT_CHART_QUERY, decodeResult } from './compactChart';
import { intervalsQuery } from '../utils/intervals';
import { problemOf } from './httpClient';
import { normalizePrepAnswer } from './channelPrepApi';
import { recordProblem } from '../helper/helperContextStore';
import { withoutEmptyWidths } from '../components/strategyConstructor/runMinWidth';

// Base URL for API
const API_BASE_URL = '/api/strategy';

// An Error of a non-2xx body `{message, error, path?, reason?}` (editor UX Stage B3: `path` /
// `reason` null on an older backend), with the backend's message when there is one.
const bodyError = (body, fallback) => {
  const err = Object.assign(new Error(body?.message || body?.error || fallback), problemOf(body));
  recordProblem({ source: 'Strategy run', message: err.message, path: err.path, reason: err.reason });
  return err;
};
/**
 * Get available strategies from the server
 * @returns {Promise<Array>} List of available strategies
 */
export const getAvailableTickers = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/available-tickers`);
    if (!response.ok) throw new Error(`Error: ${response.status}`);
    const data = await response.json();
    return data.map(item => item.ticker).filter(Boolean);
  } catch (error) {
    console.error('Failed to fetch available tickers:', error);
    throw error;
  }
};

export const getAvailableStrategies = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/available-strategies`);
    if (!response.ok) {
      throw new Error(`Error: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.error('Failed to fetch available strategies:', error);
    throw error;
  }
};

/** `intervals` false: the caller shows nothing of the yield intervals, so they are not asked for. */
export const submitStrategies = async (config, { intervals = true } = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/submitStrategies${COMPACT_CHART_QUERY}${intervals ? intervalsQuery(config?.ticker) : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw bodyError({ ...body, error: null }, `Error: ${response.status}`);
    }
    return decodeResult(await response.json());
  } catch (error) {
    console.error('Failed to submit strategies:', error);
    throw error;
  }
};

/**
 * POST /signal-charts (screener TASK_position_dependable_and_signals_tab.md §2.3): the per-strategy
 * signal panes of the merge, plus the merged pane and the merged position. Same body as
 * submitStrategies (the StrategiesConfigDTO from formatStrategyConfig). The raw JSON is returned
 * as is - components/signals/signalPanes.js adaptSignalCharts maps it to what the view draws.
 * Errors as submitStrategies: a 400 `{message}` (no prices / no SMA / empty strategies or dates /
 * post-trade strategies in the config) throws with that message.
 */
export const fetchSignalCharts = async (config) => {
  try {
    const response = await fetch(`${API_BASE_URL}/signal-charts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw bodyError(body, `Error: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.error('Failed to fetch signal charts:', error);
    throw error;
  }
};

export const optimizeStrategies = async (config) => {
  try {
    const response = await fetch(`${API_BASE_URL}/optimize-strategies${COMPACT_CHART_QUERY}${intervalsQuery(config?.ticker)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw bodyError({ ...body, error: null }, `Error: ${response.status}`);
    }
    return decodeResult(await response.json());
  } catch (error) {
    console.error('Failed to optimize strategies:', error);
    throw error;
  }
};

// ---------------------------------------------------------------------------------------------
// Async optimization job (TASK_optimization_progress.md §2.7, §3.1). Same shape as
// downloaderApi.js: errors carry `status`, the message comes from `body.message || body.error`.
// The synchronous optimizeStrategies above is kept but the UI no longer calls it.
// ---------------------------------------------------------------------------------------------

// Error carrying the HTTP status and the parsed JSON body (null when the body is not JSON),
// with the backend's message when the body has one.
const jobHttpError = async (res, what) => {
  const body = await res.json().catch(() => null);
  const detail = body?.message || body?.error;
  const err = new Error(detail || `${what}: ${res.status} ${res.statusText}`);
  err.status = res.status;
  err.detail = detail || null;
  Object.assign(err, problemOf(body));
  err.body = body;
  recordProblem({ source: what, status: err.status, message: err.message, path: err.path, reason: err.reason });
  return err;
};

// logSince query string; omitted when undefined/null (backend default -1 = no lines).
const logSinceQuery = (logSince) =>
  (logSince === undefined || logSince === null) ? '' : `?${new URLSearchParams({ logSince: String(logSince) })}`;

// The user's yes to the question before a long search: for this start only, never part of a body.
const confirmQuery = (confirm) => (confirm ? '?confirm=true' : '');

/** 428: the start needs the user's yes → `{question}` (channelPrepApi normalizePrepAnswer); null = another answer. */
const questionOf = async (res) => (res.status === 428 ? { question: normalizePrepAnswer(await res.json().catch(() => null)) } : null);

/**
 * POST /optimize-jobs.
 * @param {Object} config the StrategiesConfigDTO body (formatStrategyConfig)
 * @param {{confirm?: boolean}} [opts] confirm: the user agreed to a search with many pairs / a long calculation
 * @returns {Promise<{jobId: string, total: number} | {conflict: true, jobId: string|null, error: string|null}>}
 *   202 → `{ jobId, total }`; 409 → `{ conflict: true, jobId, error }` (jobId = the running job); 428 → `{ question }`.
 *   400 and other failures throw with the backend message.
 */
export const startOptimization = async (config, { confirm = false } = {}) => {
  const res = await fetch(`${API_BASE_URL}/optimize-jobs${confirmQuery(confirm)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (res.status === 409) {
    const data = await res.json().catch(() => null);
    return { conflict: true, jobId: data?.jobId ?? null, error: data?.error || data?.message || null };
  }
  const asked = await questionOf(res);
  if (asked) return asked;
  if (!res.ok) throw await jobHttpError(res, 'Optimization failed to start');
  return res.json();
};

/**
 * GET /optimize-jobs/{jobId}?logSince=<seq>. A 404 (unknown / evicted / backend restarted)
 * throws an Error whose `status` is 404 so the caller can tell it from a transient failure.
 * A FAILED job carries `error` (the message) and, from editor UX Stage B3 on, `errorReason`
 * (ProblemReason of a validation failure; absent on an older backend): the JSON is returned as is.
 */
export const fetchOptimizationJob = async (jobId, logSince) => {
  const res = await fetch(`${API_BASE_URL}/optimize-jobs/${encodeURIComponent(jobId)}${logSinceQuery(logSince)}`);
  if (!res.ok) throw await jobHttpError(res, 'Optimization job fetch failed');
  return res.json();
};

/** GET /optimize-jobs/current?logSince=<seq> → the running job, else the most recent; 204 → null. */
export const fetchCurrentOptimizationJob = async (logSince) => {
  const res = await fetch(`${API_BASE_URL}/optimize-jobs/current${logSinceQuery(logSince)}`);
  if (res.status === 204) return null;
  if (!res.ok) throw await jobHttpError(res, 'Current optimization job fetch failed');
  return res.json();
};

/** GET /optimize-jobs/{jobId}/result → StrategyResultDTO (same shape as /optimize-strategies). `ticker`: the job's. */
export const fetchOptimizationResult = async (jobId, ticker = null) => {
  const res = await fetch(`${API_BASE_URL}/optimize-jobs/${encodeURIComponent(jobId)}/result${COMPACT_CHART_QUERY}${intervalsQuery(ticker)}`);
  if (!res.ok) throw await jobHttpError(res, 'Optimization result fetch failed');
  return decodeResult(await res.json());
};

/** POST /optimize-jobs/{jobId}/cancel → 202. The run finalises with the best combination so far. */
export const stopOptimization = async (jobId) => {
  const res = await fetch(`${API_BASE_URL}/optimize-jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
  if (!res.ok) throw await jobHttpError(res, 'Stop failed');
};

// ---------------------------------------------------------------------------------------------
// Saved optimization cases (screener TASK_saved_optimization_cases.md §1.4, §3.1). Every failure
// throws through jobHttpError, so the caller reads `err.status` and `err.body`: a 409 with
// `body.error === 'NAME_EXISTS'` (and `body.name`) means "resend with overwrite: true"; any
// other 409 carries `{status, error}` (the job cannot be saved).
// ---------------------------------------------------------------------------------------------

const CASES_URL = `${API_BASE_URL}/cases`;

const postJson = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/**
 * GET /cases?ticker=&timeframe= → [StrategyCaseSummaryDTO], newest first. Both filters optional.
 * @param {{ticker?: string, timeframe?: string}} [filter]
 */
export const listCases = async ({ ticker, timeframe } = {}) => {
  const params = new URLSearchParams();
  if (ticker) params.set('ticker', ticker);
  if (timeframe) params.set('timeframe', timeframe);
  const qs = params.toString();
  const res = await fetch(qs ? `${CASES_URL}?${qs}` : CASES_URL);
  if (!res.ok) throw await jobHttpError(res, 'Saved cases fetch failed');
  return res.json();
};

/** GET /cases/{id} → StrategyCaseDTO (`config` reconciled, `warnings` list). 404 throws. */
export const getCase = async (id) => {
  const res = await fetch(`${CASES_URL}/${encodeURIComponent(id)}`);
  if (!res.ok) throw await jobHttpError(res, 'Saved case fetch failed');
  return res.json();
};

/**
 * POST /optimize-jobs/{jobId}/save → 201 `{id, name, overwritten}`.
 * 404 = the job is no longer on the server; 409 = name exists or job not saveable.
 */
export const saveCaseFromJob = async (jobId, { name, note, overwrite = false } = {}) => {
  const res = await postJson(`${API_BASE_URL}/optimize-jobs/${encodeURIComponent(jobId)}/save`,
    { name, note, overwrite });
  if (!res.ok) throw await jobHttpError(res, 'Save failed');
  return res.json();
};

/** POST /cases with a StrategiesConfigDTO (manual save of a backtest) → 201 `{id, name, overwritten}`. */
export const saveCase = async ({ name, note, overwrite = false, config }) => {
  const res = await postJson(CASES_URL, { name, note, overwrite, config });
  if (!res.ok) throw await jobHttpError(res, 'Save failed');
  return res.json();
};

/** DELETE /cases/{id} → 204. 404 throws. */
export const deleteCase = async (id) => {
  const res = await fetch(`${CASES_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) throw await jobHttpError(res, 'Delete failed');
};

// ---------------------------------------------------------------------------------------------
// Parameter sensitivity screening + parameter profiles (screener BA-021, architect.md rev 3 §4).
// A screening job shares the optimize job slot and registry: polling and Stop reuse
// fetchOptimizationJob / stopOptimization (/screening-jobs/{id} is an alias). Errors throw through
// jobHttpError (`status`, `body`).
// ---------------------------------------------------------------------------------------------

const SCREENING_URL = `${API_BASE_URL}/screening-jobs`;
const PROFILES_URL = `${API_BASE_URL}/param-profiles`;

/**
 * POST /screening-jobs with a ScreeningRequestDTO {config, channels?, objective, sampleCount?,
 * maxSamples?, seed, minTrades}.
 * @returns {Promise<{jobId: string, total: number} | {conflict: true, jobId: string|null, error: string|null}>}
 *   202 → `{ jobId, total }`; 409 (any job running, shared slot) → `{ conflict: true, jobId, error }`; 428 → `{ question }`.
 *   400 and other failures throw with the backend message.
 */
export const startScreening = async (req, { confirm = false } = {}) => {
  const res = await postJson(`${SCREENING_URL}${confirmQuery(confirm)}`, req);
  if (res.status === 409) {
    const data = await res.json().catch(() => null);
    return { conflict: true, jobId: data?.jobId ?? null, error: data?.error || data?.message || null };
  }
  const asked = await questionOf(res);
  if (asked) return asked;
  if (!res.ok) throw await jobHttpError(res, 'Screening failed to start');
  return res.json();
};

/** GET /screening-jobs/{jobId}/result → ScreeningResultDTO. 409 while running / no result; 404. */
export const fetchScreeningResult = async (jobId) => {
  const res = await fetch(`${SCREENING_URL}/${encodeURIComponent(jobId)}/result`);
  if (!res.ok) throw await jobHttpError(res, 'Screening result fetch failed');
  return res.json();
};

/**
 * POST /screening-jobs/{jobId}/save-profile {searchSpace, allowPartial} → 201 ParamProfileSummaryDTO.
 * searchSpace null = the recommendations as computed. 409 = not terminal / partial without
 * allowPartial / no result; 404 = job gone; 400 = bad search space.
 */
export const saveProfileFromJob = async (jobId, { searchSpace = null, allowPartial = false } = {}) => {
  const res = await postJson(`${SCREENING_URL}/${encodeURIComponent(jobId)}/save-profile`, { searchSpace, allowPartial });
  if (!res.ok) throw await jobHttpError(res, 'Save profile failed');
  return res.json();
};

const profileKeyQuery = ({ ticker, strategyKey, timeframe }) =>
  new URLSearchParams({ ticker, strategyKey, timeframe }).toString();

/** GET /param-profiles/by-key → ParamProfileDTO; 404 → null. */
export const getProfileByKey = async ({ ticker, strategyKey, timeframe }) => {
  const res = await fetch(`${PROFILES_URL}/by-key?${profileKeyQuery({ ticker, strategyKey, timeframe })}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await jobHttpError(res, 'Profile fetch failed');
  return res.json();
};

/** GET /param-profiles?ticker=&timeframe= → [ParamProfileSummaryDTO] (CURRENT slot, newest first). */
export const listProfiles = async ({ ticker, timeframe } = {}) => {
  const params = new URLSearchParams();
  if (ticker) params.set('ticker', ticker);
  if (timeframe) params.set('timeframe', timeframe);
  const qs = params.toString();
  const res = await fetch(qs ? `${PROFILES_URL}?${qs}` : PROFILES_URL);
  if (!res.ok) throw await jobHttpError(res, 'Profiles fetch failed');
  return res.json();
};

/** DELETE /param-profiles/by-key → 204 (CURRENT + PREVIOUS). 404 throws. */
export const deleteProfile = async ({ ticker, strategyKey, timeframe }) => {
  const res = await fetch(`${PROFILES_URL}/by-key?${profileKeyQuery({ ticker, strategyKey, timeframe })}`, { method: 'DELETE' });
  if (!res.ok) throw await jobHttpError(res, 'Delete profile failed');
};

/**
 * Format the strategy configuration object for the API
 * @param {string} ticker - Stock ticker symbol
 * @param {string} timeFrame - Time frame (MIN5, HOUR, DAY, WEEK, MONTH)
 * @param {Date} startDate - Start date for backtest
 * @param {Date} endDate - End date for backtest
 * @param {Object} strategyParams - Map of strategy names to parameter maps
 * @param {boolean} [longOnly=false] - When true the backend evaluates only the long leg
 *   (short signals are ignored); applies to both backtest and optimize requests
 * @param {Date|null} [tradeStart=null] - start of the trading window (screener tradeStart): bars
 *   from startDate up to it are warm-up only, positions open from this day. Sent as T00:00:00
 *   only when given; null leaves the field out, so the request is byte-for-byte the pre-feature
 *   one (the backend then trades from startDate). The caller passes null unless the user set a
 *   day different from startDate.
 * @param {{side: string, entryPrice: number, entryDate?: string|null}|null} [initialPosition=null] -
 *   a seeded position (screener Signal watch design §1.1): only set by a deep link from the
 *   Watchlist, only for Backtest / Signals - the caller never passes it in Optimize (the backend
 *   rejects it there with 400 INITIAL_POSITION_NOT_SUPPORTED_IN_OPTIMIZE). `entryDate` is sent as
 *   'YYYY-MM-DD'. null leaves the field out.
 * @param {string|null} [objectiveFunction=null] - Optimize only (OptimizationObjective name)
 * @param {{channelTimeFrame: string, detectorParams: Object}|null} [channelStability=null] -
 *   Parameter stability by channel (screener architect.md §4.1): Optimize only and only when the
 *   form section is enabled (stabilityFormat.stabilityRequest). null leaves the field out, so the
 *   request is byte-for-byte the pre-feature one.
 * @param {{profileId: number, version: number, fitEnd: string}|null} [paramProfileRef=null] - the
 *   applied parameter profile (BA-021 §5.3): sent only together with channelStability, so the
 *   backend can compute the clean-check; null leaves the field out.
 * @returns {Object} Formatted configuration object
 */
export const formatStrategyConfig = (
  ticker, timeFrame, startDate, endDate, strategyParams, longOnly = false, tradeStart = null,
  initialPosition = null, objectiveFunction = null, channelStability = null, paramProfileRef = null
) => {
  // Convert JavaScript dates to the LocalDateTime format expected by the Java backend. The
  // pickers hand us calendar days, so the range is inclusive of both ends: start at 00:00:00,
  // end at 23:59:59. (toISOString() would give the end day's midnight and drop its bars.)
  const pad = (n) => String(n).padStart(2, '0');
  const formatDate = (date, time) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${time}`;
  
  const config = {
    ticker,
    timeFrame,
    startDate: formatDate(startDate, '00:00:00'),
    endDate: formatDate(endDate, '23:59:59'),
    strategyNameToParams: withoutEmptyWidths(strategyParams),
    longOnly
  };
  if (tradeStart) config.tradeStart = formatDate(tradeStart, '00:00:00');
  // Optimize only (OptimizationObjective name); omitted = the backend default LONG_PNL.
  if (objectiveFunction) config.objectiveFunction = objectiveFunction;
  if (channelStability) config.channelStability = channelStability;
  if (channelStability && paramProfileRef) config.paramProfileRef = paramProfileRef;
  if (initialPosition) {
    const entryDate = initialPosition.entryDate instanceof Date
      ? formatDate(initialPosition.entryDate, '').slice(0, 10)
      : (initialPosition.entryDate ? String(initialPosition.entryDate).substring(0, 10) : null);
    config.initialPosition = {
      side: initialPosition.side || 'LONG',
      entryPrice: initialPosition.entryPrice,
      entryDate,
    };
  }
  return config;
};