// src/hooks/useOptimizeRerun.js
//
// What "Load rates" of an Optimize result offers after a load. The best strategy does not read the yield: the finished
// job is read again and only its yield intervals are replaced, no combination runs again. It reads the yield, or that
// is not known: "Run again", the whole search.
import { useEffect, useState } from 'react';
import { getConstructedVersionCached } from '../api/constructedApi';
import { describeApiError } from '../api/httpClient';
import { fetchOptimizationResult } from '../api/strategyApi';
import { runReadsYield } from '../utils/yieldReads';

export const UPDATE_LABEL = 'Update results';
export const JOB_GONE_TEXT = 'The server no longer has this optimization, so its results cannot be updated. "Run again" starts the whole search anew.';

/**
 * Reads the job's result again for its intervals: `{intervals}`, `{gone: true}` (unknown job, or its result was
 * released for a newer one) or `{error}`.
 */
export const reloadIntervals = async (jobId, ticker, fetchResult = fetchOptimizationResult) => {
  try {
    return { intervals: (await fetchResult(jobId, ticker))?.intervals ?? null };
  } catch (err) {
    if (err.status === 404 || err.status === 409) return { gone: true };
    return { error: describeApiError(err) };
  }
};

/**
 * The button after the load: `{againLabel, onAgain, disabled, note}`.
 * @param {{readsYield: boolean, gone?: boolean, error?: string|null, busy?: boolean}} state
 * @param {{againLabel: string, onAgain: () => void, disabled: boolean}} runAgain the normal run
 * @param {() => void} onUpdate
 */
export const optimizeRerun = ({ readsYield, gone = false, error = null, busy = false }, runAgain, onUpdate) => {
  if (readsYield) return { ...runAgain, note: null };
  if (gone) return { ...runAgain, note: JOB_GONE_TEXT };
  return { againLabel: UPDATE_LABEL, onAgain: onUpdate, disabled: busy, note: error ? `Could not update the results: ${error}` : null };
};

const NEW = Object.freeze({ jobId: null, times: 0, gone: false, error: null, busy: false });

/**
 * @param {Object} props
 * @param {string|null} props.jobId the optimization on screen; null = not an Optimize result
 * @param {Object|null} props.results its result on screen
 * @param {Object|null} props.config the job's request, null when it is not known (after a page reload)
 * @param {{againLabel: string, onAgain: () => void, disabled: boolean}} props.runAgain
 * @param {(update: (shown: Object|null) => Object|null) => void} props.setResults
 * @returns {{key: string, againLabel: string, onAgain: () => void, disabled: boolean, note: string|null}}
 */
export function useOptimizeRerun({ jobId, results, config, runAgain, setResults }) {
  const [reads, setReads] = useState({ jobId: null, value: true });
  const [stored, setStored] = useState(NEW);
  const state = stored.jobId === jobId ? stored : { ...NEW, jobId };
  const wanted = Boolean(jobId && results);
  useEffect(() => {
    if (!wanted) return undefined;
    let current = true;
    runReadsYield(config, getConstructedVersionCached).then((value) => { if (current) setReads({ jobId, value }); });
    return () => { current = false; };
  }, [wanted, jobId, config]);

  const update = async () => {
    const patch = (change) => setStored((prev) => (prev.jobId === jobId ? { ...prev, ...change } : prev));
    setStored({ ...state, busy: true, error: null });
    const { intervals, gone = false, error = null } = await reloadIntervals(jobId, results.ticker);
    if (gone || error) {
      patch({ busy: false, gone, error });
      return;
    }
    // Another result may be on screen by now, or none: then this answer is dropped
    setResults((shown) => (shown === results ? { ...shown, intervals } : shown));
    patch({ busy: false, times: state.times + 1 });
  };
  return {
    key: `job-${jobId}-${state.times}`,
    ...optimizeRerun({ ...state, readsYield: reads.jobId !== jobId || reads.value }, runAgain, update),
  };
}
