// src/hooks/useBarChannels.js
//
// The channels of the selected bar (utils/barChannels.js): asks the detection for the channels as
// the strategy saw them on that bar, once per source and bar. Nothing is asked until a bar is
// selected; a response for a bar that is no longer selected is kept in the cache, never shown.

import { useEffect, useMemo, useRef, useState } from 'react';
import { detectChannels, normalizeViewInfo, CHANNEL_VIEW } from '../api/channelApi';
import { getConstructedVersionCached } from '../api/constructedApi';
import {
  BAR_SET, channelFetchTimeFrame, channelSourceKey, detectParamsFromSource, isConstructedSource,
} from '../utils/channelLayer';
import {
  channelEndDate, parseConstructedKey, readBarIndex, readChannels, readsAfterBar, readsFromDefinition, readsFromDepths,
} from '../utils/barChannels';

const CACHE_MAX = 200;
// While the arrow keys are held only the bar they stop on is asked for
const KEY_DEBOUNCE_MS = 180;

const readsOf = async (source) => {
  if (source.reads) return source.reads;
  const key = parseConstructedKey(source.strategyKey);
  if (!key) return readsFromDepths(source);
  return readsFromDefinition(await getConstructedVersionCached(key.id, key.version), source);
};

/** The channels `reads` (of one Bars back) give on bar `barIndex`: {entries, asOf}. */
const loadReads = async (source, prices, barIndex, reads) => {
  const endDate = channelEndDate(source, prices, barIndex);
  const barDate = prices[barIndex].date;
  if (!endDate) return { entries: [{ level: 0, missing: 'No earlier bar: no channel yet' }], asOf: null };
  const tf = channelFetchTimeFrame(source);
  const data = await detectChannels(source.ticker, source.startDate, endDate, [tf], detectParamsFromSource(source), true,
    CHANNEL_VIEW.INCREMENTAL, { barSet: isConstructedSource(source) ? BAR_SET.CONSTRUCTED : null });
  const info = normalizeViewInfo(data, tf);
  const asOf = info?.lastProcessedBarDate || null;
  // Never show a channel that already knows the selected bar to a strategy that did not
  if (asOf && !readsAfterBar(source) && asOf >= barDate) throw new Error('The channel of the bar before is not available');
  return {
    asOf,
    entries: readChannels({
      source, reads, channels: data?.channelsByTimeframe?.[tf] || [], currentId: info?.currentChannelId || null, barDate,
    }),
  };
};

/**
 * One source on one bar: {source, entries, asOf}. A channel line with Bars back -k reads the channel of an earlier
 * bar: that bar is asked separately and its entries carry `offset` and `readDate`. `asOf` is of the latest bar read.
 */
export const loadBarChannels = async (source, prices, barIndex) => {
  const reads = await readsOf(source);
  const offsets = [...new Set(reads.map((r) => r.offset || 0))].sort((a, b) => b - a);
  const groups = await Promise.all((offsets.length ? offsets : [0]).map(async (offset) => {
    const at = readBarIndex(source, prices, barIndex, offset);
    if (at === null) return { entries: [{ level: 0, missing: 'No earlier bar: no channel yet' }], asOf: null };
    const got = await loadReads(source, prices, at, reads.filter((r) => (r.offset || 0) === offset));
    return offset ? { ...got, entries: got.entries.map((e) => ({ ...e, offset, readDate: prices[at].date })) } : got;
  }));
  return { source, asOf: groups[0].asOf, entries: groups.flatMap((g) => g.entries) };
};

/**
 * @param {Array|null} sources barChannelSources(...); null / [] = nothing to read
 * @param {Array} prices the run's bars
 * @param {number|null} barIndex the selected bar, null = none
 * @param {boolean} viaKey moved there with the arrow keys
 * @returns {Array<{source, loading?: boolean, error?: string, entries?: Array, asOf?: string}>} per source
 */
export function useBarChannels(sources, prices, barIndex, viaKey = false) {
  const cache = useRef(new Map());
  const [, setVersion] = useState(0);
  const active = barIndex !== null && prices?.[barIndex] && Array.isArray(sources) && sources.length > 0;
  const requests = useMemo(() => (active
    ? sources.map((source) => ({
      source, key: `${channelSourceKey(source)}|${JSON.stringify(source.reads || null)}|${prices[barIndex].date}`,
    })) : []), [active, sources, prices, barIndex]);

  useEffect(() => {
    let current = true;
    const missing = requests.filter(({ key }) => {
      const hit = cache.current.get(key);
      return !hit || hit.error;
    });
    if (missing.length === 0) return undefined;
    const run = () => missing.forEach(({ source, key }) => {
      cache.current.delete(key); // a failed bar is asked again when it is selected again
      loadBarChannels(source, prices, barIndex)
        .catch((err) => ({ source, error: err.message }))
        .then((result) => {
          if (cache.current.size >= CACHE_MAX) cache.current.delete(cache.current.keys().next().value);
          cache.current.set(key, result);
          if (current) setVersion((v) => v + 1);
        });
    });
    const timer = viaKey ? setTimeout(run, KEY_DEBOUNCE_MS) : null;
    if (!viaKey) run();
    return () => { current = false; clearTimeout(timer); };
    // viaKey only delays the request of this bar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests]);

  // Read from the cache by the selected bar's own key, so a late answer never shows on another bar
  const results = requests.map(({ source, key }) => cache.current.get(key) || { source, loading: true });
  const stamp = results.map((r) => (r.loading ? 'l' : r.error ? 'e' : 'd')).join('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => results, [requests, stamp]);
}
