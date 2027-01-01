// The channels of the constructor's Preview chart (hooks/useResultChannels.js): they come from the rules and numbers
// that were previewed, not from a saved version; and the control and the layers of a result's chart.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { detectChannels } from '../../api/channelApi';
import { previewedDefinition, relabelUnsavedDraft } from '../../components/strategyConstructor/previewFormat';
import { loadBarChannels } from '../../hooks/useBarChannels';
import { useResultChannels } from '../../hooks/useResultChannels';
import { barChannelSources } from '../../utils/barChannels';

vi.mock('../../api/channelApi', async (original) => ({ ...(await original()), detectChannels: vi.fn() }));

const spec = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 };
const cond = (over = {}, row = {}) => ({
  id: null, condition: { type: 'CHANNEL_METRIC', tf: 'RUN', metric: 'POSITION', level: 0, min: 0, max: 0.5, channel: spec, ...over }, ...row,
});
const rule = (conditions, id = null) => ({ id, signalType: 'LongOpen', conditions });
const source = (over = {}) => ({
  ticker: 'SPY', strategyKey: 'Constructed:preview', barSet: 'CONSTRUCTED', timeFrame: 'DAY', channelTimeFrame: 'DAY', label: 'preview · Day',
  startDate: '1993-01-29T09:00:00', endDate: '2026-12-31T09:00:00', depths: [0],
  structure: { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, confirmBars: 10, confirmWidthAtr: 5, logPrice: true }, ...over,
});
const readsOf = (definition, ...sources) => barChannelSources(sources, 0, null, null, previewedDefinition({ definition })).map((s) => s.reads);

describe('what a click on a candle of a preview reads', () => {
  it('the depth, age and Bars back of the previewed rules, also of a draft without a saved version', () => {
    const line = { type: 'COMPARE', op: 'GT', left: { kind: 'PRICE', field: 'CLOSE', tf: 'RUN', offset: 0 },
      right: { kind: 'CH_LINE', tf: 'RUN', offset: -2, params: { position: 1 }, level: 0, channel: spec } };
    expect(readsOf({ rules: [rule([cond({ level: 1, channel: { ...spec, minAgeBars: 30 } }), { id: null, condition: line }])] }, source()))
      .toEqual([[{ level: 1, minAge: 30 }, { level: 0, minAge: 0, offset: -2 }]]);
  });

  it('new rules and conditions are found by the ids the server gave them', () => {
    const definition = { channelMinWidth: { unit: 'ATR', value: 7, week: 4 }, rules: [
      rule([cond({ level: 1 }, { id: 2 }), cond({ level: 2 })], 3), rule([cond({ tf: 'WEEK', channel: { ...spec, minAgeBars: 8 } })]),
    ] };
    const structure = (minWidthAtr) => ({ ...source().structure, minWidthPct: 0, minWidthAtr });
    expect(readsOf(definition, source({ structure: structure(7), readBy: ['R3.C2', 'R3.C3'] }),
      source({ structure: structure(4), channelTimeFrame: 'WEEK', readBy: ['R4.C1'] })))
      .toEqual([[{ level: 1, minAge: 0 }, { level: 2, minAge: 0 }], [{ level: 0, minAge: 8 }]]);
  });

  it('a number of the whole strategy wins over the one of the condition', () => {
    const definition = { indicatorParams: { values: { 'CHANNEL.minAge': 20 } }, rules: [rule([cond()])] };
    expect(readsOf(definition, source())).toEqual([[{ level: 0, minAge: 20 }]]);
  });

  it('later edits of the draft change nothing; a request by key reads the saved version', () => {
    const definition = { rules: [rule([cond({ level: 1 })])] };
    const kept = previewedDefinition({ definition });
    definition.rules[0].conditions[0].condition.level = 2;
    definition.rules.push(rule([cond()]));
    expect(barChannelSources([source()], 0, null, null, kept)[0].reads).toEqual([{ level: 1, minAge: 0 }]);
    const saved = { rules: [] };
    expect(previewedDefinition({ key: 'Constructed:100@1' }, saved)).toBe(saved);
  });

  it('a Backtest result still loads the version its key names', () => {
    expect(barChannelSources([source({ strategyKey: 'Constructed:63@4' })], 0, null)[0]).not.toHaveProperty('reads');
  });
});

describe('a clicked candle of a draft', () => {
  beforeEach(() => detectChannels.mockReset());

  it('asks the detection with the numbers of the preview and draws the parent the rule reads', async () => {
    const ch = (id, parentId, start) => ({ id, parentId, startBarIndex: start, endBarIndex: 50, logPrice: true, direction: 1,
      upperPoints: [{ date: 'a', price: 100 }, { date: 'b', price: 121 }], lowerPoints: [{ date: 'a', price: 50 }, { date: 'b', price: 60 }] });
    detectChannels.mockResolvedValue({ channelsByTimeframe: { DAY: [ch('p', null, 0), ch('c', 'p', 30)] },
      viewInfo: { DAY: { currentChannelId: 'c', lastProcessedBarDate: '2024-01-05T09:00:00' } } });
    const [s] = barChannelSources([source()], 0, null, null, previewedDefinition({ definition: { rules: [rule([cond({ level: 1 })])] } }));
    const prices = [{ date: '2024-01-05T09:00:00' }, { date: '2024-01-08T09:00:00' }];
    const got = await loadBarChannels(s, prices, 1);
    expect(got.entries.map((e) => e.channel?.id)).toEqual(['p']);
    expect(detectChannels.mock.calls[0][4]).toMatchObject({ confirmBars: 10, confirmWidthAtr: 5, minWidthPct: 0.05 });
  });

  it('typing another name keeps the key of the channel sources (nothing is loaded again)', () => {
    const preview = { backtest: { chartDataDTO: { channelSources: [source()] } } };
    const [s] = relabelUnsavedDraft(preview, 'Mine (unsaved)').backtest.chartDataDTO.channelSources;
    expect(s).toMatchObject({ strategyKey: 'Constructed:preview', label: 'Mine (unsaved) · Day' });
    expect(preview.backtest.chartDataDTO.channelSources[0].label).toBe('preview · Day');
  });
});

describe('useResultChannels', () => {
  const use = (results, options) => {
    let out;
    const Probe = () => { out = useResultChannels(results, options); return null; };
    renderToStaticMarkup(createElement(Probe));
    return out;
  };

  it('no control and nothing to read without a channel', () => {
    [null, { chartDataDTO: { signals: [] } }].forEach((r) => {
      const { source: s, controlProps, chartProps } = use(r);
      expect([s, controlProps, chartProps]).toEqual([null, null, { channelTree: null, tradeChannels: null, barChannelSources: [] }]);
    });
  });

  it('opens with both layers off, view B, and the candles ready to click', () => {
    const results = { chartDataDTO: { channelSources: [source()], tradeChannels: [{ date: 'x' }] } };
    const { controlProps, chartProps } = use(results, { definition: previewedDefinition({ definition: { rules: [rule([cond()])] } }) });
    expect(controlProps).toMatchObject({ enabled: false, view: 'INCREMENTAL', tradeChannels: { count: 1, on: false } });
    expect(chartProps).toMatchObject({ channelTree: null, tradeChannels: null, barChannelSources: [{ reads: [{ level: 0, minAge: 0 }] }] });
  });
});
