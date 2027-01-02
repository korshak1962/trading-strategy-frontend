// src/hooks/useStrategyChannelLayer.js
//
// Fetches the channel tree layer of the strategy result chart (utils/channelLayer.js) through the
// same POST /api/channels/detect the Channel Explorer uses - "last actual channels" (the two
// freshest leaves + their ancestor chains, which always contains the whole visible frontier:
// confirmed ancestors, the current channel and the drafts), in the A or B view.
//
// Responses are cached per (source incl. its bar set and channel TF, view) for the life of the hook, so flipping A <-> B
// back and forth does not refetch. A response that arrives after the source / view changed is
// dropped. The whole history of a short timeframe can take a minute or more: `stop` gives up waiting, `retry` asks again.

import { useCallback, useEffect, useRef, useState } from 'react';
import { detectChannels, normalizeViewInfo, CHANNEL_VIEW } from '../api/channelApi';
import {
  channelSourceKey, detectParamsFromSource, channelFetchTimeFrame, isConstructedSource, BAR_SET,
} from '../utils/channelLayer';

const IDLE = { channels: [], viewInfo: null, loading: false, error: null };
const STOPPED = { ...IDLE, stopped: true };

/**
 * @param {Object|null} source an entry of resolveChannelSources(...); null = no layer
 * @param {{enabled: boolean, view: 'FULL'|'INCREMENTAL', owner?: string}} options `owner` names the result: channels
 *   loaded for another one are never given back, also not while the new ones load
 * @returns {{channels: Array, viewInfo: Object|null, loading: boolean, startedAt?: number,
 *   error: string|null, stopped?: boolean, stop: () => void, retry: () => void}}
 */
export function useStrategyChannelLayer(source, { enabled, view = CHANNEL_VIEW.FULL, owner = '' }) {
  const sourceKey = channelSourceKey(source);
  const cache = useRef(new Map());
  const [state, setState] = useState(IDLE);
  const [attempt, setAttempt] = useState(0);
  const running = useRef(null); // the AbortController of the request on its way

  useEffect(() => {
    if (!enabled || !source) { setState(IDLE); return undefined; }
    // A constructed source is detected on its channel TF, on the conditions' own bars
    // in view B; its view A is the plain full detection over the same data window.
    const tf = channelFetchTimeFrame(source);
    const barSet = isConstructedSource(source) && view === CHANNEL_VIEW.INCREMENTAL ? BAR_SET.CONSTRUCTED : null;
    const key = `${sourceKey}|${view}`;
    const hit = cache.current.get(key);
    if (hit) { setState({ ...hit, owner, loading: false, error: null }); return undefined; }

    const controller = new AbortController();
    running.current = controller;
    setState((prev) => ({ ...(prev.owner === owner ? prev : IDLE), owner, loading: true, startedAt: Date.now(), error: null, stopped: false }));
    detectChannels(
      source.ticker, source.startDate, source.endDate, [tf], detectParamsFromSource(source), true, view,
      { barSet, signal: controller.signal }
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        const entry = { channels: data?.channelsByTimeframe?.[tf] || [], viewInfo: normalizeViewInfo(data, tf) };
        cache.current.set(key, entry);
        setState({ ...entry, owner, loading: false, error: null });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setState({ ...IDLE, owner, error: err.message });
      });
    return () => controller.abort();
    // `source` is represented by sourceKey (a parent may rebuild the object every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey, view, enabled, attempt, owner]);

  const stop = useCallback(() => { running.current?.abort(); setState({ ...STOPPED, owner }); }, [owner]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...(state.owner === owner ? state : IDLE), stop, retry };
}
