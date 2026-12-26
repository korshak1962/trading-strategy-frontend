// The channel of a clicked bar (utils/barChannels.js): which tree a strategy reads, which channel of
// it, the lines extended to the bar, and the channels recorded for a class strategy's signal.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  barChannelSources, channelEndDate, channelStatusText, channelTfName, currentChain, extendLine, fetchedLines,
  channelBarBack, countsChannelBars, parseConstructedKey, readChannels, readsFromDefinition, readsFromDepths, readsFromParams,
  panelDate, recordedChannels, recordedLines,
} from '../../utils/barChannels';
import { detectChannels, fetchPrices } from '../../api/channelApi';
import { loadBarChannels } from '../../hooks/useBarChannels';

vi.mock('../../api/channelApi', async (original) => ({ ...(await original()), detectChannels: vi.fn(), fetchPrices: vi.fn() }));

const structure = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, logPrice: true };
const quartile = { strategy: 'ChannelQuartileStrategy', strategyKey: 'ChannelQuartileStrategy', barSet: 'STRATEGY', timeFrame: 'DAY', structure };
const breakout = { ...quartile, strategy: 'CausalChannelBreakoutStrategy', strategyKey: 'CausalChannelBreakoutStrategy' };
const day = { strategy: 'Mine', strategyKey: 'Constructed:63@4', barSet: 'CONSTRUCTED', timeFrame: 'DAY', channelTimeFrame: 'DAY', structure, depths: [0, 1] };
const week = { ...day, channelTimeFrame: 'WEEK', depths: [0] };
const prices = ['2024-01-04T09:00:00', '2024-01-05T09:00:00', '2024-01-08T09:00:00'].map((date) => ({ date }));

const channel = (id, parentId, start, end, extra = {}) => ({
  id, parentId, startBarIndex: start, endBarIndex: end, startDate: '2023-01-03T09:00:00', logPrice: true, direction: 1,
  upperPoints: [{ date: 'a', price: 100 }, { date: 'b', price: 121 }],
  lowerPoints: [{ date: 'a', price: 50 }, { date: 'b', price: 60.5 }], ...extra,
});

describe('which channels a strategy saw on a bar (no look-ahead)', () => {
  it('a class strategy reads the bar before, the breakout strategy the bar itself', () => {
    expect(channelEndDate(quartile, prices, 2)).toBe('2024-01-05T09:00:00');
    expect(channelEndDate(breakout, prices, 2)).toBe('2024-01-08T09:00:00');
  });

  it('a constructed source is asked at the opening of the bar: the bar and its week are still open', () => {
    expect(channelEndDate(day, prices, 2)).toBe('2024-01-08T09:00:00');
    expect(channelEndDate(week, prices, 1)).toBe('2024-01-05T09:00:00');
  });

  it('the first bar has no bar before', () => {
    expect(channelEndDate(quartile, prices, 0)).toBeNull();
    expect(channelEndDate(quartile, prices, 9)).toBeNull();
  });
});

describe('what a strategy reads', () => {
  it('constructed: the channel conditions of this time frame and these detector settings', () => {
    const cond = (tf, level, minAgeBars, minWidthPct = 0.05) => ({
      condition: { type: 'CHANNEL_METRIC', tf, level, channel: { coveragePct: 0.95, minBars: 5, minWidthPct, minAgeBars } },
    });
    const definition = { rules: [
      { conditions: [cond('RUN', 1, 20), cond('DAY', 0, 0), cond('DAY', 0, 0), { condition: { type: 'COMPARE' } }] },
      { conditions: [cond('WEEK', 2, 8), cond('DAY', 2, 0, 0.1)] },
    ] };
    expect(readsFromDefinition(definition, day)).toEqual([{ level: 0, minAge: 0 }, { level: 1, minAge: 20 }]);
    expect(readsFromDefinition(definition, week)).toEqual([{ level: 2, minAge: 8 }]);
    expect(readsFromDefinition(null, day)).toEqual(readsFromDepths(day));
  });

  it('ChannelQuartile: at least Min Frontier Bars long, the parents only when they are required', () => {
    expect(readsFromParams(quartile, {})).toEqual([{ level: 0, minAge: 30 }]);
    expect(readsFromParams(quartile, { MinFrontierBars: { value: 60 }, ParentDirectionReq: { value: 1 }, GrandparentDirectionReq: { value: 0 } }))
      .toEqual([{ level: 0, minAge: 60 }, { level: 1, minAge: 60 }]);
  });

  it('a candle reads every source of the picked strategy, not the other strategies', () => {
    const list = barChannelSources([quartile, day, week], 2, { strategyNameToParams: {} });
    expect(list).toEqual([day, week]);
    expect(barChannelSources([quartile, day], 0, { strategyNameToParams: { ChannelQuartileStrategy: { MinFrontierBars: { value: 45 } } } })[0].reads)
      .toEqual([{ level: 0, minAge: 45 }]);
    expect(barChannelSources([], 0, null)).toEqual([]);
  });

  it('parses a saved strategy key only', () => {
    expect(parseConstructedKey('Constructed:63@4')).toEqual({ id: 63, version: 4 });
    expect(parseConstructedKey('ChannelQuartileStrategy')).toBeNull();
  });
});

describe('a channel line in a comparison', () => {
  const spec = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 };
  const lineOp = (over) => ({ kind: 'CH_LINE', tf: 'RUN', offset: 0, params: { position: 1 }, level: 0, channel: spec, ...over });
  const cmp = (right) => ({ condition: { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right } });
  beforeEach(() => { detectChannels.mockReset(); fetchPrices.mockReset(); });

  it('is a read of its time frame, depth and Bars back', () => {
    const definition = { rules: [{ conditions: [cmp(lineOp()), cmp(lineOp({ offset: -1 })), cmp(lineOp({ tf: 'WEEK', level: 1 })),
      cmp({ kind: 'AT_LAST', tf: 'RUN', x: lineOp({ level: 2 }), a: null })] }] };
    expect(readsFromDefinition(definition, day)).toEqual([{ level: 0, minAge: 0 }, { level: 2, minAge: 0 }, { level: 0, minAge: 0, offset: -1 }]);
    expect(readsFromDefinition(definition, week)).toEqual([{ level: 1, minAge: 0 }]);
  });

  it('Bars back counts bars of the channel: a channel longer than the run and an intraday one need the stored bars', () => {
    const hour = { ...day, timeFrame: 'HOUR', channelTimeFrame: 'HOUR' };
    expect([day, week, hour, { ...hour, channelTimeFrame: 'DAY' }].map(countsChannelBars)).toEqual([false, true, true, true]);
    const bars = [
      { date: '2024-01-05T08:30:00', inRunSession: false }, { date: '2024-01-05T09:30:00', inRunSession: true },
      { date: '2024-01-05T10:30:00', inRunSession: true }, { date: '2024-01-05T17:30:00', inRunSession: false },
      { date: '2024-01-08T09:30:00', inRunSession: true },
    ];
    const back = (barDate, k) => channelBarBack(bars, barDate, k);
    expect([back('2024-01-08T09:30:00', -1), back('2024-01-08T09:55:00', -2), back('2024-01-08T09:30:00', -3)])
      .toEqual(['2024-01-05T10:30:00', '2024-01-05T09:30:00', null]);
  });

  it('a clicked bar sends the timeframe of the run; k weeks back is asked as a weekly run saw it', async () => {
    const signal = new AbortController().signal;
    detectChannels.mockResolvedValue({ channelsByTimeframe: { WEEK: [] } });
    fetchPrices.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { date: '2023-12-18T09:00:00' }, { date: '2023-12-25T09:00:00' }, { date: '2024-01-01T09:00:00' }, { date: '2024-01-08T09:00:00' },
    ]);
    const reads = [{ level: 0, minAge: 0 }, { level: 0, minAge: 0, offset: -2 }];
    const at = prices.findIndex((p) => p.date.startsWith('2024-01-05'));
    const out = await loadBarChannels({ ...week, ticker: 'SPY', startDate: '1993-01-29T00:00:00', reads }, prices, at, signal);
    const calls = detectChannels.mock.calls.map((c) => [c[2], c[7].runTimeFrame, c[7].barSet, c[7].signal === signal]);
    expect(calls).toHaveLength(2);
    expect(calls).toContainEqual(['2024-01-05T09:00:00', 'DAY', 'CONSTRUCTED', true]);
    expect(calls).toContainEqual(['2023-12-18T09:00:00', 'WEEK', 'CONSTRUCTED', true]);
    // the run began too late for the earlier week: the whole history is read
    expect(fetchPrices.mock.calls.map((c) => c[2])).toEqual([prices[0].date, '1993-01-29T00:00:00']);
    expect(out.entries[1]).toMatchObject({ offset: -2, readDate: '2023-12-18T09:00:00' });
  });

  it('asks the channel of the earlier bar separately and names its date', async () => {
    detectChannels.mockResolvedValue({ channelsByTimeframe: { DAY: [] } });
    const reads = [{ level: 0, minAge: 0 }, { level: 0, minAge: 0, offset: -1 }];
    const out = await loadBarChannels({ ...day, ticker: 'SPY', startDate: '2023-01-01', reads }, prices, 2);
    expect(detectChannels.mock.calls.map((c) => c[2])).toEqual([prices[2].date, prices[1].date]);
    expect(out.entries).toHaveLength(2);
    expect(out.entries[0]).not.toHaveProperty('readDate');
    expect(out.entries[1]).toMatchObject({ offset: -1, readDate: prices[1].date });
  });
});

describe('reading the channel', () => {
  const channels = [channel('r', null, 0, 100), channel('p', 'r', 40, 100), channel('c', 'p', 90, 100), channel('old', 'r', 0, 39)];
  const read = (reads, source = day, list = channels, currentId = 'c') => readChannels({ source, reads, channels: list, currentId, barDate: 'x' });

  it('walks from the current channel to its parents', () => {
    expect(currentChain(channels, 'c').map((c) => c.id)).toEqual(['c', 'p', 'r']);
    expect(currentChain(channels, null)).toEqual([]);
    expect(read([{ level: 0, minAge: 0 }, { level: 1, minAge: 0 }]).map((e) => e.channel.id)).toEqual(['c', 'p']);
  });

  it('climbs to the first channel old enough, and counts the levels from there', () => {
    const out = read([{ level: 0, minAge: 30 }, { level: 1, minAge: 30 }]);
    expect(out.map((e) => [e.channel.id, e.deeperTooYoung])).toEqual([['p', true], ['r', true]]);
  });

  it('says so when there is nothing to draw', () => {
    expect(read([{ level: 0, minAge: 0 }], day, [], null)).toEqual([{ level: 0, missing: 'No current channel on this bar' }]);
    expect(read([{ level: 0, minAge: 200 }])[0].missing).toContain('at least 200 bars old');
    expect(read([{ level: 2, minAge: 60 }])[0].missing).toBe('No grandparent channel on this bar');
  });

  it('extends the lines by one bar, except for a strategy that reads the bar itself', () => {
    const one = channel('c', null, 98, 100);
    const [before] = read([{ level: 0, minAge: 0 }], day, [one]);
    expect(before.upper).toHaveLength(3);
    expect(before.upper[2]).toEqual({ date: 'x', price: expect.closeTo(133.1, 9) });
    expect(read([{ level: 0, minAge: 0 }], breakout, [one])[0].upper).toBe(one.upperPoints);
    expect(extendLine([{ price: 10 }, { price: 14 }], 2, false, 'x')[2].price).toBe(16);
  });

  it('lines to draw and the one-line status', () => {
    const entries = read([{ level: 0, minAge: 0 }]);
    expect(fetchedLines([{ source: week, entries }, { source: day, loading: true }], 'DAY'))
      .toMatchObject([{ level: 0, longer: true, direction: 1 }]);
    expect(channelStatusText([], [{ source: day, entries }])).toBeNull();
    expect(channelStatusText([{ note: { text: 'exit rule R2 has no channel condition' } }], [{ loading: true }]))
      .toBe('exit rule R2 has no channel condition · loading the channel…');
    expect(channelTfName(week, 'DAY')).toBe('Week channel as of the week before');
    expect(channelTfName(week, 'WEEK')).toBe('Week channel');
  });
});

describe('channels recorded for a class strategy signal', () => {
  const g = (tradeIndex, role, start, end, dates = []) => ({
    tradeIndex, role, channel: channel(role, null, start, end, { startDate: dates[0], endDate: dates[1] }),
  });

  it('ChannelQuartile: a buy its entry channels, a sell its exit channel - never the other end', () => {
    const groups = [g(0, 'refAtEntry', 10, 50), g(0, 'parent', 0, 50), g(0, 'refAtExit', 10, 70), g(1, 'refAtEntry', 10, 90)];
    const roles = (type, comment) => recordedChannels(groups, { type, comment }).map((r) => r.role);
    expect(roles('LongOpen', 'ChannelQuartile entry: q=0.1 ref=[10,50] span=40')).toEqual(['refAtEntry', 'parent']);
    expect(roles('LongClose', 'ChannelQuartile exit (STOP): q=0.1 ref=[10,70] span=60')).toEqual(['refAtExit']);
    expect(roles('LongClose', 'ChannelQuartile veto: ref=[10,60]')).toEqual([]);
    expect(roles('LongOpen', 'R1 LongOpen: close > SMA')).toEqual([]);
  });

  it('CausalChannelBreakout: two trades on one falling leg are told apart by the parent', () => {
    const leg = ['2023-07-27T12:00:00', '2023-10-27T14:00:00'];
    const groups = [
      g(0, 'parent', 5, 60, ['2023-01-05T10:00:00', '2023-12-08T10:00:00']), g(0, 'entryChild', 20, 40, leg),
      g(1, 'parent', 0, 40, ['2023-01-03T10:00:00', '2023-10-27T14:00:00']), g(1, 'entryChild', 20, 40, leg),
      g(1, 'resumptionLeg', 40, 80, ['2023-10-27T14:00:00', '2024-03-01T10:00:00']),
    ];
    const open = { type: 'LongOpen', comment: 'CausalChannelBreakout entry: down-child [2023-07-27T12:00 to 2023-10-27T14:00] confirmed by x under up-parent [2023-01-03T10:00 to 2023-10-27T14:00]' };
    expect(recordedChannels(groups, open).map((r) => r.channel)).toEqual([groups[2].channel, groups[3].channel]);
    const close = { type: 'LongClose', comment: 'CausalChannelBreakout exit: resumption leg [2023-10-27T14:00 to 2024-03-01T10:00] confirmed' };
    expect(recordedChannels(groups, close).map((r) => r.role)).toEqual(['resumptionLeg']);
  });

  it('a Quartile channel is extended to the signal bar, a finished breakout leg is not', () => {
    const c = channel('x', null, 0, 2, { endDate: '2024-01-05T09:00:00' });
    expect(recordedLines({ role: 'refAtExit', channel: c, extend: true }, '2024-01-08T09:00:00')).toMatchObject({ endDate: null });
    expect(recordedLines({ role: 'refAtExit', channel: c, extend: true }, '2024-01-08T09:00:00').upper).toHaveLength(3);
    expect(recordedLines({ role: 'entryChild', channel: c }, '2024-01-08T09:00:00')).toMatchObject({ endDate: '2024-01-05T09:00:00' });
    expect(recordedLines({ role: 'entryChild', channel: c }, '2024-01-08T09:00:00').upper).toHaveLength(2);
  });

  it('a channel recorded without points is drawn from its line', () => {
    const line = { anchorBarIndex: 0, anchorPrice: 100, slope: Math.log(1.1) };
    const c = { ...channel('x', null, 0, 1, { startDate: prices[0].date, endDate: prices[1].date, upperPoints: [], lowerPoints: [] }), upper: line, lower: line };
    const { upper } = recordedLines({ role: 'entryChild', channel: c }, prices[2].date, prices);
    expect(upper.map((p) => p.date)).toEqual([prices[0].date, prices[1].date]);
    expect(upper[1].price).toBeCloseTo(110, 9);
  });
});

it('the date of a bar by its timeframe: a 09:00 bar of an hourly run keeps its time', () => {
  expect(panelDate('2025-06-04T09:00:00', 'HOUR')).toBe('2025-06-04 09:00');
  expect(panelDate('2025-06-04T00:00:00', 'MIN5')).toBe('2025-06-04 00:00');
  ['DAY', 'WEEK', 'MONTH'].forEach((tf) => expect(panelDate('2025-06-04T09:00:00', tf)).toBe('2025-06-04'));
  // an unknown timeframe: as before
  expect(panelDate('2025-06-04T09:00:00')).toBe('2025-06-04');
  expect(panelDate('2025-06-04T10:00:00')).toBe('2025-06-04 10:00');
  expect(panelDate(null, 'HOUR')).toBe('');
});
