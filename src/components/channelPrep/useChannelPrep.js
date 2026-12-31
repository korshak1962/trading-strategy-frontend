// src/components/channelPrep/useChannelPrep.js
import { useEffect, useMemo, useRef, useState } from 'react';
import { createChannelPrep, IDLE_STATE, PHASE } from './channelPrepFlow';
import { prepPercent } from './channelPrepText';

/**
 * The channel calculation in front of the runs of one form (channelPrepFlow.js); the functions are stable.
 * `buttonText`: the label of the Run button while the channels are found, else null.
 */
export function useChannelPrep() {
  const [state, setState] = useState(IDLE_STATE);
  const flow = useRef(null);
  useEffect(() => {
    flow.current = createChannelPrep({ onState: setState });
    return () => { flow.current.dispose(); flow.current = null; };
  }, []);
  const actions = useMemo(() => ({
    start: (req) => (flow.current ? flow.current.start(req) : Promise.resolve(true)),
    ask: (req) => (flow.current ? flow.current.ask(req) : Promise.resolve(null)),
    finish: (ok) => flow.current?.finish(ok),
    cancel: () => flow.current?.cancel(),
    decide: (yes) => flow.current?.decide(yes),
    reset: () => flow.current?.reset(),
  }), []);
  const finding = state.shown && state.phase === PHASE.FINDING;
  const pct = prepPercent(state.job);
  return {
    ...actions,
    state,
    finding,
    buttonText: finding ? `Finding channels…${pct === null ? '' : ` ${pct} %`}` : null,
  };
}

/**
 * Gives the focus back to the Run button once it is enabled again → `request()`.
 * @param {{current: HTMLElement|null}} buttonRef @param {boolean} busy the button is disabled
 */
export function useReturnFocus(buttonRef, busy) {
  const wanted = useRef(false);
  useEffect(() => {
    if (busy || !wanted.current) return;
    wanted.current = false;
    // only from nowhere: the user may have moved on
    if (!document.activeElement || document.activeElement === document.body) buttonRef.current?.focus();
  });
  return useRef(() => { wanted.current = true; }).current;
}
