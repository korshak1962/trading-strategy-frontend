// src/hooks/useHelperScreenContext.js
//
// Registers what a tab shows for the Helper (screener logs/agents/architect.md, helper §3.1 / §3.2):
// `getter` returns the tab's visible key fields (a plain object, small; a `strategyDraft` string is
// lifted to the snapshot's top level). The getter is read through a ref, so it always sees the
// latest render and is only called when a question is sent / the panel shows "Screen info shared".
import { useEffect, useRef } from 'react';
import { registerScreenContext } from '../helper/helperContextStore';

/**
 * @param {string} tab one of navigation/route.js TABS
 * @param {() => Object} getter
 */
export function useHelperScreenContext(tab, getter) {
  const ref = useRef(getter);
  useEffect(() => { ref.current = getter; });
  useEffect(() => registerScreenContext(tab, () => ref.current?.()), [tab]);
}

export default useHelperScreenContext;
