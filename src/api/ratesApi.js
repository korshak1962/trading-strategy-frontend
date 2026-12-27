// src/api/ratesApi.js
//
// Interest rates (US 2Y yield, Fed rate, Russian 2Y yield, Bank of Russia key rate): state, load,
// history of the Russian 2Y yield, the Russian switch.
// Contract: screener logs/agents/architect_yield_2y_v1.md §6.4.
import { apiRequest, enc, jsonBody, readJson } from './httpClient';

const BASE = '/api/rates';

/**
 * GET /api/rates → { russianEnabled, sources: [{name, notice}], series: [{ code, name, source,
 *   group: 'US'|'RU', usedIn, enabled, lastValue, lastValueDate, lastCheckAt, zone, status, error?,
 *   nextTryAt?, expectedDate?, publicationHint?,
 *   history?: {state, done, totalEstimate, oldestDate, perMinute?} }] }.
 * `lastCheckAt` / `nextTryAt` are wall-clock times in the series' own `zone`.
 * null when the answer is not this contract. It is polled, so a failure is not the user's last problem.
 */
export const fetchRates = async () => {
  const body = await readJson(await apiRequest(BASE, undefined, 'Loading the state of the rates failed', { record: false }));
  return Array.isArray(body?.series) ? body : null;
};

/** POST /load → 202; every series, or only the codes given. 409 while the same load runs. */
export const loadRates = async (codes = null) => {
  await apiRequest(`${BASE}/load`, { method: 'POST', ...jsonBody(codes ? { series: codes } : {}) }, 'Loading rates failed');
};

export const pauseRateHistory = async (code) => {
  await apiRequest(`${BASE}/${enc(code)}/history/pause`, { method: 'POST' }, 'Pausing the history failed');
};

export const resumeRateHistory = async (code) => {
  await apiRequest(`${BASE}/${enc(code)}/history/resume`, { method: 'POST' }, 'Continuing the history failed');
};

/** PUT /russian: both Russian series on / off; stored values are kept. */
export const setRussianRates = async (enabled) => {
  await apiRequest(`${BASE}/russian`, { method: 'PUT', ...jsonBody({ enabled }) }, 'Changing Load Russian rates failed');
};
