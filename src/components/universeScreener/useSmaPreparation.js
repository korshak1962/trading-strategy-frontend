// src/components/universeScreener/useSmaPreparation.js
//
// Constructor stage 4d, Amendment A1 (screener logs/agents/architect_constructor_stage4d_v2.md A1.3 /
// A1.4): the SMA preparation the backend starts when a filter with a strategy condition is saved.
// Starts from the status a FilterDTO / draft carried (`initial`), reads GET /sma-preparation once
// when `enabled`, then every 5 s while the status is WAITING / RUNNING, and stops at IDLE or on
// unmount. `finished` = this page saw the preparation go from active to IDLE (the "SMA ready - run
// the filter again" hint).
import { useEffect, useRef, useState } from 'react';
import { getSmaPreparation } from '../../api/screenerApi';
import { prepActive } from './strategyConditionFormat';

export const SMA_PREP_POLL_MS = 5000;

/**
 * The poll loop (no React, for the tests): reads `load()` now, then every `intervalMs` while the
 * answer is active; `onUpdate(prep, finished)` per answer (`finished` = active → not active). A
 * failed read keeps polling only while the last known status was active. → `stop()`.
 */
export const startSmaPrepPolling = ({
  load, onUpdate, intervalMs = SMA_PREP_POLL_MS, wasActive = false,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t),
}) => {
  let alive = true;
  let timer = null;
  let active = wasActive;
  const tick = async () => {
    let next = null;
    try {
      next = await load();
    } catch {
      next = null; // an older backend (404) or a blip
    }
    if (!alive) return;
    if (next) {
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
 * @param {Object|null} initial normalized SmaPreparationDTO from the filter / draft, or null
 * @param {{enabled?: boolean, refreshKey?: any}} [opts] `enabled` false = no requests (a filter
 *   without strategy conditions); a new `refreshKey` (a new run) reads the status again
 * @returns {{prep: Object|null, finished: boolean}}
 */
export default function useSmaPreparation(initial = null, { enabled = true, refreshKey = null } = {}) {
  const [prep, setPrep] = useState(initial);
  const [finished, setFinished] = useState(false);
  const wasActive = useRef(prepActive(initial));

  useEffect(() => {
    if (!enabled) return undefined;
    return startSmaPrepPolling({
      load: getSmaPreparation,
      wasActive: wasActive.current,
      onUpdate: (next, done) => {
        wasActive.current = prepActive(next);
        if (done) setFinished(true);
        setPrep(next);
      },
    });
  }, [enabled, refreshKey]);

  return { prep, finished };
}
