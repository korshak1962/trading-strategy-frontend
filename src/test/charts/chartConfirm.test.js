// Confirm bars / Confirm width on the charts (screener architect_channel_confirm_thresholds_v1.md §8.2, §9).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import ChannelLayerControl from '../../components/charts/ChannelLayerControl';
import RecursiveParamsPanel, { RECURSIVE_DEFAULT_PARAMS } from '../../components/channelExplorer/RecursiveParamsPanel';
import {
  channelParamsOfDialog, channelParamsOfRequest, chartDetectorErrors, chartDetectorStart, detectorApiParams, hasViewConfirm, itemsToStore,
  sanitizeChannelParams, sanitizeItems,
} from '../../components/indicatorsChart/indicatorSet';
import { rememberConfirmMeta } from '../../components/strategyConstructor/channelConfirmUnits';
import {
  channelsRequestFromScreener, channelsRequestKey, directChannelsRequest, normalizeChannelsRequest, parseHash, formatHash, routeState, tabClickRoute,
} from '../../navigation/route';
import { barChannelSources, readsFromDefinition } from '../../utils/barChannels';
import { channelSourceKey, detectParamsFromSource } from '../../utils/channelLayer';

beforeEach(() => { rememberConfirmMeta({ channelConfirm: { start: { bars: 7, widthAtr: 3 }, legacy: { bars: 10, widthAtr: 5 }, minBars: 5, minWidthAtr: 1 } }); });

describe('Indicators Chart', () => {
  it('starts at 7 / 3 and always sends the numbers; a set kept before opens the same way', () => {
    expect(chartDetectorStart()).toMatchObject({ confirmBars: 7, confirmWidthAtr: 3 });
    const kept = sanitizeChannelParams({ detector: RECURSIVE_DEFAULT_PARAMS }).detector;
    expect(detectorApiParams(kept)).toMatchObject({ confirmBars: 7, confirmWidthAtr: 3 });
    expect(detectorApiParams({ ...kept, confirmBars: 12, confirmWidthAtr: 6 })).toMatchObject({ confirmBars: 12, confirmWidthAtr: 6 });
  });
  it('the dialog has both boxes', () => {
    const html = renderToStaticMarkup(createElement(RecursiveParamsPanel, {
      params: { ...RECURSIVE_DEFAULT_PARAMS, confirmBars: 7, confirmWidthAtr: 3, minWidthAtr: 2 }, setParam: () => {}, setConfirm: () => {},
      onReset: () => {}, allowAtr: true, context: 'indicators',
    }));
    expect(html).toContain('data-testid="ce-confirm-bars"');
    expect(html).toContain('data-testid="ce-confirm-widthAtr"');
    expect(html).toContain('Channels are confirmed from 3 × ATR, so 2 leaves out none of them.');
    expect(html).not.toContain('ce-confirm-legacy');
  });
  it('Min width in × ATR below the lower limit is reported, the limit comes from the meta', () => {
    const d = { ...chartDetectorStart(), minWidthAtr: 0.5 };
    expect(chartDetectorErrors(d)).toEqual({ minWidth: 'Min width must be 1 × ATR or more.' });
    expect(chartDetectorErrors({ ...d, minWidthAtr: '' })).toEqual({ minWidth: 'Enter Min width.' });
    expect(chartDetectorErrors({ ...d, minWidthAtr: 25 })).toEqual({});
    expect(chartDetectorErrors(chartDetectorStart())).toEqual({}); // in %
    expect(Object.keys(chartDetectorErrors({ ...d, confirmBars: 4, confirmWidthAtr: 0.5 }))).toEqual(['minWidth', 'bars', 'widthAtr']);
    rememberConfirmMeta({ channelConfirm: { start: { bars: 7, widthAtr: 3 }, minBars: 5, minWidthAtr: 2 } });
    expect(chartDetectorErrors({ ...d, minWidthAtr: 1.5 })).toEqual({ minWidth: 'Min width must be 2 × ATR or more.' });
    expect(detectorApiParams({ ...d, minWidthAtr: 1.5 })).not.toHaveProperty('minWidthAtr');
  });
  it('the box keeps the wrong number with the message under it, without the "leaves out none" line', () => {
    const params = { ...chartDetectorStart(), minWidthAtr: 0.5 };
    const html = renderToStaticMarkup(createElement(RecursiveParamsPanel, {
      params, setParam: () => {}, setConfirm: () => {}, onReset: () => {}, allowAtr: true, context: 'indicators',
      showErrors: true, minWidthError: chartDetectorErrors(params).minWidth,
    }));
    expect(html).toContain('value="0.5"');
    expect(html).toContain('data-testid="ce-min-width-error"');
    expect(html).not.toContain('leaves out none');
  });
  it('a link keeps the numbers and another pair is another request', () => {
    const req = (params) => normalizeChannelsRequest({ ticker: 'SPY', from: '2024-01-01', to: '2024-06-01', params });
    const a = req({ ...RECURSIVE_DEFAULT_PARAMS, confirmBars: 10, confirmWidthAtr: 5 });
    expect(a.params).toMatchObject({ confirmBars: 10, confirmWidthAtr: 5 });
    expect(channelsRequestKey(a)).not.toBe(channelsRequestKey(req({ ...RECURSIVE_DEFAULT_PARAMS, confirmBars: 7, confirmWidthAtr: 3 })));
  });
});

describe('the pair of a Screener filter belongs to its view only', () => {
  const OF_FILTER = { confirmBars: 10, confirmWidthAtr: 5 };
  const MINE = { confirmBars: 12, confirmWidthAtr: 6 };
  const pairOf = (p) => ({ confirmBars: p.detector.confirmBars, confirmWidthAtr: p.detector.confirmWidthAtr });
  const asRequest = (r) => ({ coarserTfs: [], lastActualChannelsOnly: true, params: r.params });
  const screener = channelsRequestFromScreener({
    ticker: 'AAPL', timeframe: 'DAY', startDate: '2024-01-01', endDate: '2024-06-01', params: { ...RECURSIVE_DEFAULT_PARAMS, minWidthPct: 0.2, ...OF_FILTER },
  });
  const mine = sanitizeChannelParams({ detector: { ...RECURSIVE_DEFAULT_PARAMS, ...MINE } });
  /** What a later page finds in the browser's storage. */
  const reopened = (params) => sanitizeItems(JSON.parse(JSON.stringify(itemsToStore([{ id: 'c', kind: 'CHANNELS', params }]))), null).items[0].params;

  it('shown now, not remembered: later the own pair, or 7 / 3 when there is none', () => {
    const view = channelParamsOfRequest(mine, asRequest(screener));
    expect(pairOf(view)).toEqual(OF_FILTER);
    expect(detectorApiParams(view.detector)).toMatchObject(OF_FILTER);
    expect(pairOf(reopened(view))).toEqual(MINE);
    expect(reopened(view)).not.toHaveProperty('ownConfirm');
    expect(pairOf(reopened(channelParamsOfRequest(undefined, asRequest(screener))))).toEqual({ confirmBars: 7, confirmWidthAtr: 3 });
    // the other detector settings of the filter are remembered, as before
    expect(reopened(view).detector.minWidthPct).toBe(0.2);
  });
  it('survives the check against the registry and a second filter', () => {
    const view = channelParamsOfRequest(mine, asRequest(screener));
    const checked = sanitizeItems([{ id: 'c', kind: 'CHANNELS', params: view }], []).items[0].params;
    const second = channelParamsOfRequest(checked, asRequest({ params: { ...screener.params, confirmBars: 20 } }));
    expect(second.detector.confirmBars).toBe(20);
    expect(pairOf(reopened(second))).toEqual(MINE);
  });
  it('a pair typed in the dialog is remembered; saving the dialog without touching it is not typing', () => {
    const view = channelParamsOfRequest(mine, asRequest(screener));
    const untouched = channelParamsOfDialog(view, sanitizeChannelParams({ ...view, lastActualChannelsOnly: false }));
    expect(untouched.lastActualChannelsOnly).toBe(false);
    expect(pairOf(untouched)).toEqual(OF_FILTER);
    expect(pairOf(reopened(untouched))).toEqual(MINE);
    const typed = channelParamsOfDialog(view, sanitizeChannelParams({ ...view, detector: { ...view.detector, confirmBars: 8 } }));
    expect(hasViewConfirm(typed)).toBe(false);
    expect(pairOf(reopened(typed))).toEqual({ confirmBars: 8, confirmWidthAtr: 5 });
  });
  it('a click on the tab opens the same chart with the own pair; Back and a reload keep the filter\'s', () => {
    const route = { tab: 'channels', channels: screener };
    expect(parseHash(formatHash(route), JSON.parse(JSON.stringify(routeState(route)))).channels).toEqual(screener);
    const direct = normalizeChannelsRequest(directChannelsRequest(screener));
    expect(direct).toMatchObject({ ticker: 'AAPL', params: { minWidthPct: 0.2 } });
    expect(channelsRequestKey(direct)).not.toBe(channelsRequestKey(screener));
    const view = channelParamsOfRequest(mine, asRequest(screener));
    const own = channelParamsOfRequest(view, asRequest(direct));
    expect(pairOf(own)).toEqual(MINE);
    expect(hasViewConfirm(own)).toBe(false);
    const typed = normalizeChannelsRequest({ ...screener, viewConfirm: false });
    expect(directChannelsRequest(typed)).toBe(typed);
    expect(directChannelsRequest(null)).toBeNull();
  });
  it('a click on the tab already open: another entry for a filter\'s chart, the entry shown for any other', () => {
    const last = { screener: { view: 'results', filterId: 2, runId: 20 }, channels: screener, constructed: { id: 5 } };
    const click = tabClickRoute('channels', last);
    expect(formatHash(click)).toBe(formatHash({ tab: 'channels', channels: screener })); // same ticker, timeframe, dates
    expect(channelsRequestKey(click.channels)).not.toBe(channelsRequestKey(screener));
    expect(click.channels.params).not.toHaveProperty('confirmBars');
    // the chart writes its own pair into the new entry: the next click stays there
    const own = normalizeChannelsRequest({ ...click.channels, params: { ...click.channels.params, ...MINE } });
    expect(tabClickRoute('channels', { ...last, channels: own })).toEqual({ tab: 'channels', channels: own });
    expect(tabClickRoute('channels', { ...last, channels: null })).toEqual({ tab: 'channels', channels: null });
    expect(tabClickRoute('screener', last)).toEqual({ tab: 'screener', screener: last.screener });
    expect(tabClickRoute('constructor', last)).toEqual({ tab: 'constructor', constructed: { id: 5 } });
    expect(tabClickRoute('watchlist', last)).toEqual({ tab: 'watchlist' });
  });
});

describe('channels of a result', () => {
  const src = (structure = {}) => ({
    ticker: 'SPY', timeFrame: 'DAY', startDate: '2024-01-01', endDate: '2024-06-01', strategy: 'Constructed:1@1', barSet: 'CONSTRUCTED', label: 'S · Day',
    structure: { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, ...structure },
  });
  const NEW = { confirmBars: 7, confirmWidthAtr: 3 };
  const OLD = { confirmBars: 10, confirmWidthAtr: 5 };

  it('drawn with the numbers of the run; an older result sends none', () => {
    expect(detectParamsFromSource(src(NEW))).toMatchObject(NEW);
    expect(detectParamsFromSource(src())).not.toHaveProperty('confirmBars');
    expect(channelSourceKey(src(NEW))).not.toBe(channelSourceKey(src(OLD)));
  });

  it('without the server\'s list the reads are matched by the numbers too: own by the strategy\'s, linked by the filter\'s', () => {
    const cond = (level, over = {}, extra = {}) => ({ id: level + 1, ...extra,
      condition: { type: 'CHANNEL_METRIC', tf: 'DAY', level, channel: { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0, ...over } } });
    const definition = { channelConfirm: { bars: 7, widthAtr: 3 }, rules: [{ id: 1, conditions: [cond(0), cond(1, {}, { fromFilter: 4 })] }] };
    expect(readsFromDefinition(definition, src(NEW))).toEqual([{ level: 0, minAge: 0 }]);
    expect(readsFromDefinition(definition, src(OLD))).toEqual([{ level: 1, minAge: 0 }]);
    expect(readsFromDefinition({ ...definition, channelConfirm: null }, src(OLD))).toHaveLength(2);
  });

  it('the Channels row names numbers other than the older ones', () => {
    const html = (structure) => renderToStaticMarkup(createElement(ChannelLayerControl, {
      source: src(structure), enabled: false, onToggle: () => {}, view: 'FULL', onViewChange: () => {}, layer: null,
    }));
    expect(html(NEW)).toContain('Channels confirmed from 7 bars, 3 × ATR');
    expect(html(OLD)).not.toContain('Channels confirmed from');
    expect(html()).not.toContain('Channels confirmed from');
  });
});

describe('a click on a candle: a run with another pair than the strategy stores', () => {
  // an older strategy whose own conditions have different Min widths: the server sends no `readBy`
  const metric = (id, minWidthPct, extra = {}) => ({ id, ...extra, condition: {
    type: 'CHANNEL_METRIC', tf: 'DAY', level: 1, channel: { coveragePct: 0.95, minBars: 5, minWidthPct, minAgeBars: 30 } } });
  const definition = { rules: [{ id: 1, conditions: [metric(1, 0.05), metric(2, 0.1)] }] };
  const source = { ticker: 'SPY', timeFrame: 'DAY', channelTimeFrame: 'DAY', strategyKey: 'Constructed:63@4', barSet: 'CONSTRUCTED', depths: [1],
    structure: { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, confirmBars: 7, confirmWidthAtr: 3 } };
  const runAt = (bars, atr) => ({ strategyNameToParams: { 'Constructed:63@4': {
    'channelConfirm.bars': { value: bars, min: bars, max: bars, step: 1 }, 'channelConfirm.atr': { value: atr, min: atr, max: atr, step: 1 } } } });

  it('the read keeps its minimum age, not only its depth', () => {
    const [s] = barChannelSources([source], 0, runAt(7, 3));
    expect(readsFromDefinition(definition, s)).toEqual([{ level: 1, minAge: 30 }]);
  });
  it('the best values of an Optimize count, not the ones the search started with', () => {
    const best = [['channelConfirm.bars', 7], ['channelConfirm.atr', 3]].map(([paramName, value]) => ({ strategyClass: 'Constructed:63@4', paramName, value }));
    const [s] = barChannelSources([source], 0, runAt(12, 6), best);
    expect(readsFromDefinition(definition, s)).toEqual([{ level: 1, minAge: 30 }]);
  });
  it('a number linked to an axis: the run sends the axis', () => {
    const linked = { ...definition, channelConfirm: { bars: 10, widthAtr: 3, links: { bars: [{ sign: 1, axis: '$ConfirmBars' }] } } };
    const [s] = barChannelSources([source], 0, { strategyNameToParams: { 'Constructed:63@4': { $ConfirmBars: { value: 7, min: 5, max: 15, step: 1 } } } });
    expect(readsFromDefinition(linked, s)).toEqual([{ level: 1, minAge: 30 }]);
  });
  it('a linked condition is still matched by the filter\'s pair', () => {
    const linked = { rules: [{ id: 1, conditions: [metric(1, 0.05, { fromFilter: 4 }), metric(2, 0.1)] }] };
    const own = { ...source, structure: { ...source.structure, confirmBars: 10, confirmWidthAtr: 5 } };
    const [s] = barChannelSources([own], 0, runAt(7, 3));
    expect(readsFromDefinition(linked, s)).toEqual([{ level: 1, minAge: 30 }]);
  });
});
