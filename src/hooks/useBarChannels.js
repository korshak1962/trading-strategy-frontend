// src/hooks/useBarChannels.js
//
// The channels of the selected bar (utils/barChannels.js): asks the detection for the channels as
// the strategy saw them on that bar, once per source and bar (utils/barChannelQueue.js). Nothing is
// asked until a bar is selected.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { detectChannels, fetchPrices, normalizeViewInfo, CHANNEL_VIEW } from '../api/channelApi';
import { getConstructedVersionCached } from '../api/constructedApi';
import {
  BAR_SET, channelFetchTimeFrame, channelSourceKey, detectParamsFromSource, isConstructedSource,
} from '../utils/channelLayer';
import {
  channelBarBack, channelEndDate, countsChannelBars, parseConstructedKey, readChannels, readsAfterBar, readsFromDefinition,
  readsFromDepths,
} from '../utils/barChannels';
import { createBarChannelQueue } from '../utils/barChannelQueue';

// While the arrow keys are held only the bar they stop on is asked for
const KEY_DEBOUNCE_MS = 180;
const NO_EARLIER_BAR = { entries: [{ level: 0, missing: 'No earlier bar: no channel yet' }], asOf: null };

const readsOf = async (source) => {
  if (source.reads) return source.reads;
  const key = parseConstructedKey(source.strategyKey);
  if (!key) return readsFromDepths(source);
  return readsFromDefinition(await getConstructedVersionCached(key.id, key.version), source);
};

/**
 * The channels `reads` (of one Bars back) give on the bar `barDate`: {entries, asOf}. `endDate` ends the detection;
 * `runTimeFrame`: the timeframe of the run whose bar it is.
 */
const loadReads = async (source, { barDate, endDate, runTimeFrame }, reads, signal) => {
  const tf = channelFetchTimeFrame(source);
  const data = await detectChannels(source.ticker, source.startDate, endDate, [tf], detectParamsFromSource(source), true,
    CHANNEL_VIEW.INCREMENTAL, isConstructedSource(source) ? { barSet: BAR_SET.CONSTRUCTED, runTimeFrame, signal } : { signal });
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
 * The bar a read with `offset` (-k) uses: k bars of the channel before the selected one. A channel longer than the
 * run is read as a run on the channel's own timeframe reads it k periods before. null = before the first bar.
 */
const barOf = async (source, prices, barIndex, offset, signal) => {
  const own = (i) => {
    const endDate = channelEndDate(source, prices, i);
    return endDate ? { barDate: prices[i].date, endDate, runTimeFrame: source.timeFrame } : null;
  };
  if (!offset) return own(barIndex);
  if (!countsChannelBars(source)) return barIndex + offset < 0 ? null : own(barIndex + offset);
  const tf = channelFetchTimeFrame(source);
  const barDate = prices[barIndex].date;
  const back = async (from) => channelBarBack(await fetchPrices(source.ticker, tf, from, barDate, { signal }), barDate, offset);
  const date = await back(prices[0].date) ?? await back(source.startDate); // the bar can be before the run's start
  return date ? { barDate: date, endDate: date, runTimeFrame: tf } : null;
};

/**
 * One source on one bar: {source, entries, asOf}. A channel line with Bars back -k reads the channel of an earlier
 * bar: that bar is asked separately and its entries carry `offset` and `readDate`. `asOf` is of the latest bar read.
 */
export const loadBarChannels = async (source, prices, barIndex, signal = null) => {
  const reads = await readsOf(source);
  const offsets = [...new Set(reads.map((r) => r.offset || 0))].sort((a, b) => b - a);
  const groups = await Promise.all((offsets.length ? offsets : [0]).map(async (offset) => {
    const at = await barOf(source, prices, barIndex, offset, signal);
    if (at === null) return NO_EARLIER_BAR;
    const got = await loadReads(source, at, reads.filter((r) => (r.offset || 0) === offset), signal);
    return offset ? { ...got, entries: got.entries.map((e) => ({ ...e, offset, readDate: at.barDate })) } : got;
  }));
  return { source, asOf: groups[0].asOf, entries: groups.flatMap((g) => g.entries) };
};

/**
 * @param {Array|null} sources barChannelSources(...); null / [] = nothing to read
 * @param {Array} prices the run's bars
 * @param {number|null} barIndex the selected bar, null = none
 * @param {boolean} viaKey moved there with the arrow keys
 * @returns {{results: Array<{source, key, loading?: boolean, startedAt?: number, idle?: boolean, error?: string,
 *   entries?: Array, asOf?: string}>, ask: (key) => void, cancel: (key) => void}} one result per source
 */
export function useBarChannels(sources, prices, barIndex, viaKey = false) {
  const [version, setVersion] = useState(0);
  const [queue] = useState(() => createBarChannelQueue({
    load: ({ source, prices: bars, barIndex: at }, signal) => loadBarChannels(source, bars, at, signal),
    onChange: () => setVersion((v) => v + 1),
  }));
  const active = barIndex !== null && prices?.[barIndex] && Array.isArray(sources) && sources.length > 0;
  const requests = useMemo(() => (active
    ? sources.map((source) => {
      const sourceKey = `${channelSourceKey(source)}|${JSON.stringify(source.reads || null)}`;
      return { source, prices, barIndex, sourceKey, key: `${sourceKey}|${prices[barIndex].date}` };
    }) : []), [active, sources, prices, barIndex]);

  useEffect(() => {
    const timer = viaKey ? setTimeout(() => queue.select(requests), KEY_DEBOUNCE_MS) : null;
    if (!viaKey) queue.select(requests);
    return () => clearTimeout(timer);
    // viaKey only delays the request of this bar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, queue]);
  useEffect(() => () => queue.dispose(), [queue]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const results = useMemo(() => requests.map((r) => queue.resultOf(r)), [requests, queue, version]);
  const ask = useCallback((key) => queue.ask(key), [queue]);
  const cancel = useCallback((key) => queue.cancel(key), [queue]);
  return { results, ask, cancel };
}
