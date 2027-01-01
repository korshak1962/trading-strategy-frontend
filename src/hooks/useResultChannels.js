// src/hooks/useResultChannels.js
//
// The channels of a strategy result's chart, for the Backtest / Optimize result (App.jsx) and the constructor's
// Preview: the source list, the picked source and view, the channel tree layer, the Trade channels switch and what a
// click on a candle reads. Every channel source of the run is listed (utils/channelLayer.js resolveChannelSources); the
// picked one is drawn. A constructed source opens in B, a class strategy in A; a picked view or source holds for that
// result only. Both layers start off: a click on a signal or a candle draws only the channels of that bar.

import { useCallback, useMemo, useState } from 'react';
import { CHANNEL_VIEW } from '../api/channelApi';
import { barChannelSources } from '../utils/barChannels';
import {
  channelSourceKey, defaultChannelView, resolveChannelSources, resultTradeChannels, tradeChannelsMissing,
} from '../utils/channelLayer';
import { useStrategyChannelLayer } from './useStrategyChannelLayer';

/**
 * @param {Object|null} results the result on screen (StrategyResultDTO); null = no channels
 * @param {Object} [options]
 * @param {Object|null} [options.config] the request of the result (strategyNameToParams)
 * @param {Object|null} [options.definition] the constructed strategy the result was computed from, when its key does not
 *   name a saved version (a preview); absent = the version is loaded by its key
 * @param {*} [options.run] what stands for the run when `results` can be rebuilt for the same one
 * @returns {{source: Object|null, controlProps: Object|null, chartProps: Object}} `controlProps` of ChannelLayerControl
 *   (null = the strategy reads no channel: no control), `chartProps` of ReporterStyleChart
 */
export function useResultChannels(results, { config = null, definition = null, run = results } = {}) {
  const [layerOn, setLayerOn] = useState(false);
  const [viewChoice, setViewChoice] = useState({ run: null, key: null, view: null });
  const [sourcePick, setSourcePick] = useState({ run: null, index: 0 });
  const [tradeChannelsOn, setTradeChannelsOn] = useState(false);

  const sources = useMemo(() => (results ? resolveChannelSources(results, config) : []), [results, config]);
  // A new result starts from its first source (the first channel condition in rule order)
  const index = sourcePick.run === run && sourcePick.index < sources.length ? sourcePick.index : 0;
  const source = sources[index] || null;
  const sourceId = channelSourceKey(source);
  const picked = source && viewChoice.run === run && viewChoice.key === sourceId;
  const view = picked ? viewChoice.view : (source ? defaultChannelView(source) : CHANNEL_VIEW.FULL);
  const setView = useCallback((v) => setViewChoice({ run, key: sourceId, view: v }), [run, sourceId]);
  const selectSource = useCallback((i) => setSourcePick({ run, index: i }), [run]);
  const sourcesKey = useMemo(() => sources.map(channelSourceKey).join('|'), [sources]);
  const layer = useStrategyChannelLayer(source, { enabled: layerOn, view, owner: sourcesKey });
  const tradeChannels = useMemo(() => resultTradeChannels(results), [results]);
  // What a click on a candle reads: every channel source of the strategy picked in the source list
  const barSources = useMemo(
    () => barChannelSources(sources, index, config, results?.paramsDTO, definition), [sources, index, config, results, definition]);
  const missing = useMemo(() => tradeChannelsMissing(results, sources), [results, sources]);

  return {
    source,
    controlProps: source ? {
      source,
      sources,
      selectedIndex: index,
      onSelectSource: selectSource,
      tradeChannels: tradeChannels.length > 0
        ? { count: tradeChannels.length, on: tradeChannelsOn, onToggle: setTradeChannelsOn } : null,
      tradeChannelsMissing: missing,
      enabled: layerOn,
      onToggle: setLayerOn,
      view,
      onViewChange: setView,
      layer,
    } : null,
    chartProps: {
      channelTree: source && layerOn && layer.channels.length > 0 ? layer.channels : null,
      tradeChannels: tradeChannelsOn && tradeChannels.length > 0 ? tradeChannels : null,
      barChannelSources: barSources,
    },
  };
}
