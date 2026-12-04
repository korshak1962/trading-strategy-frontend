// src/components/universeScreener/useSmaPreparation.js
//
// Constructor stage 4d, Amendment A1 (screener logs/agents/architect_constructor_stage4d_v2.md A1.3 /
// A1.4): the SMA preparation the backend starts when a filter with a strategy condition is saved.
// Starts from the status a FilterDTO / draft carried (`initial`), reads GET /sma-preparation once
// when `enabled`, then every 5 s while the status is WAITING / RUNNING, and stops at IDLE or on
// unmount. `finished` = this page saw the preparation go from active to IDLE (the "SMA ready - run
// the filter again" hint). At IDLE the backend sends `lengths: {}`: the lengths of the last active
// status are kept on the IDLE status (F10), so the finished texts can name them.
import { useEffect, useRef, useState } from 'react';
import { getSmaPreparation } from '../../api/screenerApi';
import { prepActive } from './strategyConditionFormat';

export const SMA_PREP_POLL_MS = 5000;

const hasLengths = (lengths) => !!lengths && typeof lengths === 'object'
  && Object.values(lengths).some((ns) => Array.isArray(ns) && ns.length > 0);

/**
 * `next` with the remembered lengths when it is not active and carries none (IDLE sends `{}`);
 * else `next` as it is. → `{prep, lengths}` (`lengths` = what to remember now).
 */
export const withRememberedLengths = (next, remembered = null) => {
  if (!next) return { prep: next, lengths: remembered };
  if (hasLengths(next.lengths)) return { prep: next, lengths: next.lengths };
  if (!prepActive(next) && hasLengths(remembered)) return { prep: { ...next, lengths: remembered }, lengths: remembered };
  return { prep: next, lengths: remembered };
};

/**
 * The poll loop (no React, for the tests): reads `load()` now, then every `intervalMs` while the
 * answer is active; `onUpdate(prep, finished)` per answer (`finished` = active → not active). A
 * failed read keeps polling only while the last known status was active. `lastLengths` = the
 * lengths of the last active status seen before (an IDLE answer gets them). → `stop()`.
 */
export const startSmaPrepPolling = ({
  load, onUpdate, intervalMs = SMA_PREP_POLL_MS, wasActive = false, lastLengths = null,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t),
}) => {
  let alive = true;
  let timer = null;
  let active = wasActive;
  let remembered = lastLengths;
  const tick = async () => {
    let next = null;
    try {
      next = await load();
    } catch {
      next = null; // an older backend (404) or a blip
    }
    if (!alive) return;
    if (next) {
      ({ prep: next, lengths: remembered } = withRememberedLengths(next, remembered));
      const finished = active && !prepActive(next);
      active = prepActive(next);
      onUpdate(next, finished);
    }
    if (alive && active) timer = setTimer(tick, intervalMs);
  };
  tick();
  return () => {
    alive = false;
    if (timer != null) clearTimer(timer);
  };
};

/**
 * F11: "finished" belongs to the run (or preview) shown when this page saw the job end: a run shown
 * or started later is newer than the job and keeps its plain NOT_STORED text. `seen` = `{key}` of
 * that moment (or null). → boolean.
 */
export const finishedFor = (seen, refreshKey) => !!seen && seen.key === refreshKey;

/**
 * @param {Object|null} initial normalized SmaPreparationDTO from the filter / draft, or null
 * @param {{enabled?: boolean, refreshKey?: any}} [opts] `enabled` false = no requests (a filter
 *   without strategy conditions); a new `refreshKey` (a new run / preview) reads the status again,
 *   and `finished` is true only while the `refreshKey` seen at the transition is shown (F11)
 * @returns {{prep: Object|null, finished: boolean}}
 */
export default function useSmaPreparation(initial = null, { enabled = true, refreshKey = null } = {}) {
  const [prep, setPrep] = useState(initial);
  const [finishedSeen, setFinishedSeen] = useState(null); // {key}: the refreshKey shown at active → IDLE
  const wasActive = useRef(prepActive(initial));
  const lastLengths = useRef(hasLengths(initial?.lengths) ? initial.lengths : null);

  useEffect(() => {
    if (!enabled) return undefined;
    return startSmaPrepPolling({
      load: getSmaPreparation,
      wasActive: wasActive.current,
      lastLengths: lastLengths.current,
      onUpdate: (next, done) => {
        wasActive.current = prepActive(next);
        if (hasLengths(next.lengths)) lastLengths.current = next.lengths;
        if (done) setFinishedSeen({ key: refreshKey });
        setPrep(next);
      },
    });
  }, [enabled, refreshKey]);

  return { prep, finished: finishedFor(finishedSeen, refreshKey) };
}
