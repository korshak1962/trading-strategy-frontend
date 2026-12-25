// src/utils/barChannelQueue.js
//
// The answers of the selected bar (hooks/useBarChannels.js), without React. An answer takes no time on Day and up to
// minutes on the shortest timeframe, and the server goes on calculating after the page stops waiting. So:
//   - another bar abandons what is still loading; a late answer never shows on another bar;
//   - a source that was slow once is asked for the next bars only on a click (`ask`), so that a walk along the bars
//     does not pile up work on the server;
//   - the user can stop waiting (`cancel`) and ask again.

export const SLOW_MS = 5000;
const CACHE_MAX = 200;

/** 12000 -> "12 s", 75000 -> "1 min 15 s". */
export const waitingText = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

/**
 * @param {Object} p
 * @param {(request: Object, signal: AbortSignal) => Promise<Object>} p.load the answer of one request
 * @param {() => void} p.onChange called after every change of `results()`
 * @param {() => number} [p.now]
 */
export const createBarChannelQueue = ({ load, onChange, now = Date.now }) => {
  const done = new Map(); // key -> answer
  const running = new Map(); // key -> {controller, startedAt, sourceKey}
  const slow = new Set(); // sourceKey of a source that was slow
  let requests = [];

  const noteTime = ({ startedAt, sourceKey }) => { if (now() - startedAt >= SLOW_MS) slow.add(sourceKey); };
  const stop = (key) => {
    const r = running.get(key);
    if (!r) return;
    running.delete(key);
    noteTime(r);
    r.controller.abort();
  };
  const start = (request) => {
    const { key, sourceKey, source } = request;
    if (running.has(key)) return;
    done.delete(key);
    const run = { controller: new AbortController(), startedAt: now(), sourceKey };
    running.set(key, run);
    load(request, run.controller.signal)
      .catch((err) => ({ source, error: err.message }))
      .then((answer) => {
        if (running.get(key) !== run) return; // abandoned
        running.delete(key);
        noteTime(run);
        if (done.size >= CACHE_MAX) done.delete(done.keys().next().value);
        done.set(key, answer);
        onChange();
      });
  };
  const find = (key) => requests.find((r) => r.key === key);

  return {
    /** The requests of the selected bar ([] = none): `[{key, sourceKey, source, ...}]`. Asks what is not known yet. */
    select(list) {
      requests = list;
      [...running.keys()].forEach((key) => { if (!find(key)) stop(key); });
      list.forEach((r) => {
        const hit = done.get(r.key);
        if ((!hit || hit.error) && !slow.has(r.sourceKey)) start(r); // a failed bar is asked again
      });
      onChange();
    },
    ask(key) {
      const r = find(key);
      if (r) { start(r); onChange(); }
    },
    cancel(key) { stop(key); onChange(); },
    dispose() { [...running.keys()].forEach(stop); requests = []; },
    /** What there is for `request`: the answer, `{loading, startedAt}` or `{idle}` (asked only on a click). */
    resultOf({ key, source }) {
      const run = running.get(key);
      if (run) return { source, key, loading: true, startedAt: run.startedAt };
      const hit = done.get(key);
      return hit ? { ...hit, key } : { source, key, idle: true };
    },
  };
};
