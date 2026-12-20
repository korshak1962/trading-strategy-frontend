// src/components/universeScreener/useFilterData.js
//
// Missing prices of a filter's result (screener logs/agents/architect_filter_missing_data_v1.md §4,
// §5): checks a finished run / preview against the prices as they are now, starts the download on the
// user's click, follows the job and runs the filter again once. `createFilterDataFlow` is the whole
// logic without React (for the tests); the hook binds one flow to the result on screen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getDataStatus, downloadMissingPrices } from '../../api/screenerApi';
import { describeApiError } from '../../api/httpClient';
import { waitForDownloadJob } from './poll';

/**
 * phase: CHECKING | READY (the status decides what is shown) | STARTING | RUNNING (a price download
 * of the screener) | WAITING (another download holds the slot) | RERUNNING.
 * finished = `{done, failed, total}` of our download that ended without an automatic rerun.
 * error = the last failed step, in words. auto = the followed download was started by a click on this
 * result, so the filter runs again by itself.
 */
export const INITIAL_FLOW_STATE = Object.freeze({
  phase: 'CHECKING', status: null, progress: null, finished: null, error: null, auto: false,
});

export const missingCount = (status) => (status ? status.behind.count + status.historyPending : 0);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' → "Dec 9", with the year when it is not the current one. */
export const shortDay = (v, thisYear = new Date().getFullYear()) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  if (!m) return '—';
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}${Number(m[1]) === thisYear ? '' : `, ${m[1]}`}`;
};

/** What a preview was made of; another key = the draft (or the preview fields) was edited since. */
export const previewInputKey = (draft, asOf, tickers) => JSON.stringify([draft, asOf, tickers]);

/** The filter's latest run (a stored run is never changed; only the latest one offers the download). */
export const isLatestRun = (run, runs, lastRun) => run?.id != null
  && run.id >= Math.max(0, ...(runs || []).map((r) => r.id), lastRun?.id ?? 0);

/** A run repeats by itself only while Results is on screen and the filter is still the version it used. */
export const mayRerunFilter = (route, run, filter) => route?.view === 'results' && !!filter && !filter.unreadable
  && (run?.filterVersion == null || filter.version == null || run.filterVersion === filter.version);

/** A download job's progress: failed tickers are processed too. */
export const jobProgress = (job) => {
  const t = job?.totals;
  if (!Number.isFinite(t?.tickers)) return null;
  return { done: (t.done || 0) + (t.failed || 0), total: t.tickers };
};

/**
 * @param {Object} o
 * @param {{kind: 'run'|'preview', id}} o.source the result on screen
 * @param {(state) => void} o.onChange
 * @param {() => (void|Promise)} o.onRerun runs the same filter / draft again; a throw is shown
 * @param {() => boolean} o.canRerun asked when the download ends: the same result is still on screen
 *   and the filter / draft is unchanged
 * @returns {{check, download, rerun, stop}} `stop()` ends the polling and every later effect
 */
export const createFilterDataFlow = ({
  source, onChange, onRerun, canRerun,
  api = { getDataStatus, downloadMissingPrices, waitForDownloadJob },
}) => {
  let state = INITIAL_FLOW_STATE;
  let stopped = false;
  let busy = false; // a click's whole flow or a followed job: a second click does nothing
  const set = (patch) => {
    if (stopped) return;
    state = { ...state, ...patch };
    onChange(state);
  };

  /** Reads the status; a missing endpoint / unknown id (404) and "not finished yet" (409) show nothing. */
  const readStatus = async () => {
    try {
      return { status: await api.getDataStatus(source), error: null };
    } catch (err) {
      if (err?.status === 404 || err?.status === 409) return { status: null, error: null };
      return { status: state.status, error: `Could not check whether prices are missing: ${describeApiError(err)}` };
    }
  };

  const refresh = async (patch = {}) => {
    const r = await readStatus();
    set({ phase: 'READY', progress: null, ...patch, status: r.status, error: patch.error ?? r.error });
  };

  const follow = (jobId, phase, { auto, progress = null }) => {
    set({ phase, progress, auto });
    return api.waitForDownloadJob(jobId, {
      onUpdate: (job) => set({ progress: jobProgress(job) ?? state.progress }),
      isCancelled: () => stopped,
    });
  };

  const runAgain = async () => {
    set({ phase: 'RERUNNING', progress: null, error: null });
    try {
      await onRerun();
      set({ phase: 'READY' }); // still here: nothing started (e.g. an edited draft with errors)
    } catch (err) {
      await refresh({ error: `The filter did not start again: ${describeApiError(err)}` });
    }
  };

  /** Our job ended (`auto` = the click that started it was made on this result). */
  const afterOwnJob = async (job, auto) => {
    if (job.status === 'CANCELLED') { await refresh({ error: 'The download was cancelled.' }); return; }
    if (job.status === 'FAILED') { await refresh({ error: 'The download failed. See the Downloader tab.' }); return; }
    if (auto && canRerun()) { await runAgain(); return; }
    const t = job.totals || {};
    await refresh({ finished: { done: t.done || 0, failed: t.failed || 0, total: t.tickers || 0 } });
  };

  const followOwn = async (jobId, auto, progress = null) => {
    let job;
    try {
      job = await follow(jobId, 'RUNNING', { auto, progress });
    } catch (err) {
      await refresh({
        error: err?.status === 404
          ? 'The download is no longer on the server (was it restarted?).'
          : `Lost track of the download: ${describeApiError(err)}`,
      });
      return;
    }
    if (job && !stopped) await afterOwnJob(job, auto);
  };

  /** One click: start, or wait for the other download and start only if tickers are still behind. */
  const startOrWait = async () => {
    while (!stopped) {
      set({ phase: 'STARTING', progress: null, finished: null, error: null });
      let started;
      try {
        started = await api.downloadMissingPrices(source);
      } catch (err) {
        if (stopped) return;
        if (err?.status !== 409) {
          await refresh({
            error: err?.status === 404 && source.kind === 'preview'
              ? 'This preview is no longer on the server (only the last few are kept): preview again.'
              : `The download did not start: ${describeApiError(err)}`,
          });
          return;
        }
        if (!err.jobId) {
          set({ phase: 'READY', error: 'Data is being changed. Try again in a moment.' });
          return;
        }
        try {
          await follow(err.jobId, 'WAITING', { auto: true });
        } catch (e) {
          if (stopped) return;
          // a job the server no longer knows is over; anything else: stop and say so
          if (e?.status !== 404) {
            await refresh({ error: `Lost track of the other download: ${describeApiError(e)}` });
            return;
          }
        }
        if (stopped) return;
        const { status, error } = await readStatus();
        if (stopped) return;
        if (error || !status) { set({ phase: 'READY', progress: null, status, error }); return; }
        set({ status });
        if (missingCount(status) > 0) continue;
        if (status.rerun && canRerun()) { await runAgain(); return; }
        set({ phase: 'READY', progress: null });
        return;
      }
      if (stopped) return;
      if (started?.jobId) {
        await followOwn(started.jobId, true, started.tickers ? { done: 0, total: started.tickers } : null);
        return;
      }
      // nothing is behind any more: the prices arrived since the check
      const { status, error } = await readStatus();
      if (stopped) return;
      set({ status, error });
      if (status?.rerun && canRerun()) { await runAgain(); return; }
      set({ phase: 'READY' });
      return;
    }
  };

  const exclusive = async (fn) => {
    if (busy || stopped) return;
    busy = true;
    try { await fn(); } finally { busy = false; }
  };

  return {
    /** On show: the status, and a price download that is already running (a reload, a return) is followed. */
    check: () => exclusive(async () => {
      const { status, error } = await readStatus();
      if (stopped) return;
      set({ phase: 'READY', status, error });
      if (status?.job) await followOwn(status.job.jobId, false, { done: status.job.done, total: status.job.total });
    }),
    download: () => exclusive(startOrWait),
    rerun: () => exclusive(runAgain),
    stop: () => { stopped = true; },
  };
};

/**
 * The flow of the result `source` on screen. A new source (another run, a new preview) or an unmount
 * stops the old flow: no polling, no rerun.
 * @returns {{state, download: () => void, rerun: () => void}}
 */
export default function useFilterData({ kind, id, onRerun, canRerun }) {
  const [state, setState] = useState(INITIAL_FLOW_STATE);
  const latest = useRef({ onRerun, canRerun });
  useEffect(() => { latest.current = { onRerun, canRerun }; });
  const flow = useRef(null);
  useEffect(() => {
    if (id == null) return undefined;
    setState(INITIAL_FLOW_STATE);
    const f = createFilterDataFlow({
      source: { kind, id },
      onChange: setState,
      onRerun: () => latest.current.onRerun(),
      canRerun: () => latest.current.canRerun(),
    });
    flow.current = f;
    f.check();
    return () => { f.stop(); flow.current = null; };
  }, [kind, id]);
  const download = useCallback(() => { flow.current?.download(); }, []);
  const rerun = useCallback(() => { flow.current?.rerun(); }, []);
  return { state, download, rerun };
}
