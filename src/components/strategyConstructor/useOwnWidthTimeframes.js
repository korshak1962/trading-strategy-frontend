// src/components/strategyConstructor/useOwnWidthTimeframes.js
//
// The timeframes the server takes an own Min channel width for in a run; [] while it loads, when it fails and when the
// server does not say (then a run offers no "+ Own number"). Asked only when `enabled`.
import { useEffect, useState } from 'react';
import { getOwnWidthTimeframes } from '../../api/constructedApi';

const NONE = Object.freeze([]);

export default function useOwnWidthTimeframes(enabled) {
  const [list, setList] = useState(NONE);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    getOwnWidthTimeframes().then((tfs) => { if (alive) setList(tfs); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled]);
  return list;
}
