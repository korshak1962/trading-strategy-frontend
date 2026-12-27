// src/components/universeScreener/runList.js
//
// The run on screen beside the list of runs, and the message of a run. No React, for the tests.

const POLLED = ['status', 'passCount', 'basisDay'];

/** The list of runs with what the polled `run` knows by now; the same list when nothing changed. */
export const withPolledRun = (runs, run) => {
  const old = run?.id != null ? runs.find((x) => x.id === run.id) : null;
  const changed = old ? POLLED.filter((k) => run[k] != null && run[k] !== old[k]) : [];
  if (!changed.length) return runs;
  const next = { ...old, ...Object.fromEntries(changed.map((k) => [k, run[k]])) };
  return runs.map((x) => (x === old ? next : x));
};

/** The message of a run without "basis unchanged", which has its own badge; null when nothing is left. */
export const runMessage = (run) => (run.basisUnchanged
  ? (run.message || '').replace(/^basis unchanged(; |$)/, '') : run.message) || null;
