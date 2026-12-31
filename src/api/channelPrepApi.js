// src/api/channelPrepApi.js
//
// The channels of a run, found before the run when they take long:
//   POST /api/strategy/channel-prep: the body of the run (Backtest / Signals / Optimize config, or the
//     Preview request) + `confirm`; Optimize also sends `mode: 'OPTIMIZE'`, which only estimates.
//     200 {status: READY} | 202 {status: RUNNING, jobId, estimateSeconds}
//     | 200 {status: CONFIRM, estimateSeconds, pairs?, maxPairs?, items: [{ticker, timeframe, bars, widths}]} (widths =
//       number of calculations; pairs = searched sets of channel numbers, one calculation each, asked about above maxPairs)
//   The start of an Optimize / Screening job answers 428 with the same question (strategyApi.js).
//   GET  …/{jobId}: {status: QUEUED | RUNNING | DONE | CANCELLED | FAILED, ticker, timeframe, done, total,
//     elapsedSeconds, secondsLeft?, reason?}, 404 = unknown job
//   POST …/{jobId}/cancel
// The server decides what is long. The same calculation already going on answers with its jobId.
import { apiRequest, enc, jsonBody, readJson } from './httpClient';
import { recordProblem } from '../helper/helperContextStore';

const URL = '/api/strategy/channel-prep';
export const PREP_STATUS = Object.freeze({ READY: 'READY', RUNNING: 'RUNNING', CONFIRM: 'CONFIRM' });

const num = (v) => (Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === 'string' && v ? v : null);

/** The answer to "is there something to calculate first"; anything unknown reads as READY. */
export const normalizePrepAnswer = (raw) => {
  const status = raw?.status === PREP_STATUS.CONFIRM || (raw?.status === PREP_STATUS.RUNNING && str(raw.jobId))
    ? raw.status : PREP_STATUS.READY;
  return {
    status,
    jobId: status === PREP_STATUS.RUNNING ? raw.jobId : null,
    estimateSeconds: num(raw?.estimateSeconds),
    pairs: num(raw?.pairs),
    maxPairs: num(raw?.maxPairs),
    items: (Array.isArray(raw?.items) ? raw.items : []).filter((i) => i && i.timeframe)
      .map((i) => ({ ticker: str(i.ticker), timeframe: i.timeframe, bars: num(i.bars), widths: num(i.widths) ?? 1 })),
  };
};

export const normalizePrepJob = (raw) => ({
  status: raw?.status ?? null,
  ticker: str(raw?.ticker),
  timeframe: str(raw?.timeframe),
  done: num(raw?.done),
  total: num(raw?.total),
  elapsedSeconds: num(raw?.elapsedSeconds),
  secondsLeft: num(raw?.secondsLeft),
  reason: str(raw?.reason),
});

/** @param {Object} body the run's own request body @param {{confirm?: boolean, optimize?: boolean}} [opts] */
export const askChannelPrep = async (body, { confirm = false, optimize = false } = {}) => {
  const req = { ...body, ...(optimize ? { mode: 'OPTIMIZE' } : {}), confirm };
  const res = await apiRequest(URL, { method: 'POST', ...jsonBody(req) }, 'Finding channels failed', { record: confirm });
  return normalizePrepAnswer(await readJson(res));
};

export const fetchChannelPrep = async (jobId) => {
  const res = await apiRequest(`${URL}/${enc(jobId)}`, undefined, 'Channel calculation status failed', { record: false });
  const job = normalizePrepJob(await readJson(res));
  if (job.status === 'FAILED') recordProblem({ source: 'Finding channels', message: job.reason || 'failed' });
  return job;
};

export const cancelChannelPrep = async (jobId) => {
  await apiRequest(`${URL}/${enc(jobId)}/cancel`, { method: 'POST' }, 'Cancel failed', { record: false });
};
