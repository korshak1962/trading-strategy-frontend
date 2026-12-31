// Confirm bars / Confirm width on the charts (screener architect_channel_confirm_thresholds_v1.md §8.2, §9).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import ChannelLayerControl from '../../components/charts/ChannelLayerControl';
import RecursiveParamsPanel, { RECURSIVE_DEFAULT_PARAMS } from '../../components/channelExplorer/RecursiveParamsPanel';
import { chartDetectorErrors, chartDetectorStart, detectorApiParams, sanitizeChannelParams } from '../../components/indicatorsChart/indicatorSet';
import { rememberConfirmMeta } from '../../components/strategyConstructor/channelConfirmUnits';
import { channelsRequestKey, normalizeChannelsRequest } from '../../navigation/route';
import { readsFromDefinition } from '../../utils/barChannels';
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
