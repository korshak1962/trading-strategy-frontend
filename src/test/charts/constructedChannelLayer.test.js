// Constructed chart layers, Part 1 (screener architect_constructed_chart_layers_v1.md P1.4): the
// channel source list of a result, the default view per source, the trade channels of the visible
// window (cap) and the "Re-run" note of a stored result without trade channels.
import { describe, expect, it } from 'vitest';
import {
  resolveChannelSources, defaultChannelView, channelFetchTimeFrame, channelSourceKey, visibleTradeChannels,
  tradeChannelsAt, tradeChannelsMissing, tradeChannelTitle, TRADE_CHANNELS_MAX_DRAWN, BAR_SET,
} from '../../utils/channelLayer';
import { parseExchangeTs } from '../../utils/dates';

const structure = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, logPrice: true };
const classSource = {
  ticker: 'SPY', timeFrame: 'DAY', startDate: '2023-01-01T00:00:00', endDate: '2024-01-01T23:59:59',
  structure, gate: {}, barSet: 'STRATEGY', strategyKey: 'ChannelQuartileStrategy', label: 'ChannelQuartileStrategy · Day',
};
const constructedSource = {
  ticker: 'SPY', timeFrame: 'DAY', channelTimeFrame: 'WEEK', startDate: '1993-01-29T00:00:00',
  endDate: '2024-01-01T23:59:59', structure, gate: {}, barSet: 'CONSTRUCTED', strategyKey: 'Constructed:63@1',
  label: 'ChannelDayBuyWeek · Week · default settings', depths: [0], firstChannelCondition: true,
};

const line = (d1, d2, p) => [{ date: d1, price: p }, { date: d2, price: p + 1 }];
const tc = (date, tradeIndex, extra = {}) => ({
  strategyKey: 'Constructed:63@1', tradeIndex, side: 'ENTRY', signalType: 'LongOpen', date,
  channelTf: 'DAY', depth: 0, upper: line('2023-01-03T00:00:00', date, 110), lower: line('2023-01-03T00:00:00', date, 100),
  values: [{ rule: 'R1', displayText: 'Position in channel 0.18 ≤ 0.25' }], ...extra,
});

describe('resolveChannelSources', () => {
  it('lists the backend sources in order, a class keeps its short name', () => {
    const list = resolveChannelSources({ chartDataDTO: { channelSources: [classSource, constructedSource] } }, null);
    expect(list.map((s) => s.label)).toEqual(['ChannelQuartile', 'ChannelDayBuyWeek · Week · default settings']);
    expect(list[1].barSet).toBe(BAR_SET.CONSTRUCTED);
    expect(list[1].strategy).toBeNull();
  });

  it('falls back to the single source of an older result', () => {
    const old = { ...classSource, barSet: undefined, strategyKey: undefined, label: undefined };
    const list = resolveChannelSources({ channelSource: old }, { strategyNameToParams: { ChannelQuartileStrategy: {} } });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ barSet: 'STRATEGY', strategy: 'ChannelQuartileStrategy', label: 'ChannelQuartile' });
  });

  it('a class the page has no name for (an older server) keeps the label of the server', () => {
    const other = { ...classSource, strategyKey: 'RemovedStrategy', label: 'RemovedStrategy · Day' };
    expect(resolveChannelSources({ chartDataDTO: { channelSources: [other] } }, null)[0].label).toBe('RemovedStrategy · Day');
  });

  it('no channel strategy: no source', () => {
    expect(resolveChannelSources({ chartDataDTO: {} }, { strategyNameToParams: { 'Constructed:1@1': {} } })).toEqual([]);
  });
});

describe('source view and fetch', () => {
  it('B for a constructed source, A for a class strategy; the channel TF is fetched', () => {
    expect(defaultChannelView(constructedSource)).toBe('INCREMENTAL');
    expect(defaultChannelView(classSource)).toBe('FULL');
    expect(channelFetchTimeFrame(constructedSource)).toBe('WEEK');
    expect(channelFetchTimeFrame(classSource)).toBe('DAY');
  });

  it('the key tells sources apart by bar set and channel TF', () => {
    expect(channelSourceKey(constructedSource)).not.toBe(channelSourceKey({ ...constructedSource, channelTimeFrame: 'DAY' }));
    expect(channelSourceKey(constructedSource)).not.toBe(channelSourceKey({ ...constructedSource, barSet: 'STRATEGY' }));
  });
});

describe('visibleTradeChannels', () => {
  const range = [parseExchangeTs('2023-02-01T00:00:00'), parseExchangeTs('2023-03-31T00:00:00')];

  it('only the window, only entries with lines', () => {
    const list = [
      tc('2023-01-20T00:00:00', 0), tc('2023-02-10T00:00:00', 1),
      { ...tc('2023-02-20T00:00:00', 1), side: 'EXIT', upper: undefined, lower: undefined, note: { text: 'exit rule R2 has no channel condition' } },
    ];
    const v = visibleTradeChannels(list, range, null, parseExchangeTs);
    expect(v.shown.map((x) => x.tradeIndex)).toEqual([1]);
    expect(v.capped).toBe(false);
  });

  it(`more than ${TRADE_CHANNELS_MAX_DRAWN}: only the selected trade's, capped`, () => {
    const list = Array.from({ length: TRADE_CHANNELS_MAX_DRAWN + 1 }, (_, i) => tc('2023-03-01T00:00:00', i));
    expect(visibleTradeChannels(list, range, null, parseExchangeTs)).toMatchObject({ shown: [], capped: true, inView: 61 });
    expect(visibleTradeChannels(list, range, 7, parseExchangeTs).shown.map((x) => x.tradeIndex)).toEqual([7]);
  });

  it('tradeChannelsAt matches the bar', () => {
    const list = [tc('2023-02-10T00:00:00', 1), tc('2023-02-13T00:00:00', 2)];
    expect(tradeChannelsAt(list, parseExchangeTs('2023-02-13T00:00:00').getTime(), parseExchangeTs)).toHaveLength(1);
  });

  it('title names the TF and the level', () => {
    expect(tradeChannelTitle({ channelTf: 'DAY', depth: 0 })).toBe('Day channel · current channel');
    expect(tradeChannelTitle({ channelTf: 'WEEK', weekAsOfPrevious: true, depth: 1 }))
      .toBe('Week channel as of the week before · parent channel');
  });
});

describe('tradeChannelsMissing', () => {
  const signals = [{ type: 'LongOpen', date: '2023-02-10T00:00:00', price: 1 }];
  it('a constructed source with trades but no trade channels: the Re-run note', () => {
    const sources = [constructedSource];
    expect(tradeChannelsMissing({ chartDataDTO: { signals } }, sources)).toBe(true);
    expect(tradeChannelsMissing({ chartDataDTO: { signals, tradeChannels: [tc('2023-02-10T00:00:00', 0)] } }, sources)).toBe(false);
    expect(tradeChannelsMissing({ chartDataDTO: { signals: [] } }, sources)).toBe(false);
    expect(tradeChannelsMissing({ chartDataDTO: { signals } }, [classSource])).toBe(false);
  });
});
