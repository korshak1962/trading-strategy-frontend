// Step F3: indicator numbers through unpack, a filter copy / link, and the channels of a strategy on a chart.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeUnpack, toConstructedRequest, unpackRequestOf } from '../../api/constructedApi';
import { applyFilterImport } from '../../components/strategyConstructor/filterLinkFormat';
import { rememberIndicatorTree } from '../../components/strategyConstructor/indicatorParams';
import { filterCopyNumbers, filterLinkNumbersNote } from '../../components/strategyConstructor/strategyNumbers';
import { UnpackNumberChoice } from '../../components/strategyConstructor/UnpackDialog';
import { applyUnpack } from '../../components/strategyConstructor/unpackFormat';
import {
  numbersIntoTarget, unpackNumberQuestions, unpackNumbersFromSource, unpackNumbersRequest,
} from '../../components/strategyConstructor/unpackNumbers';
import ChannelLayerControl from '../../components/charts/ChannelLayerControl';
import { resolveChannelSources } from '../../utils/channelLayer';
import { channelsRequestFromStrategy } from '../../navigation/route';
import { barChannelSources, readsFromDefinition } from '../../utils/barChannels';

const COVERAGE = 'CHANNEL.coverage';
const AGE = 'CHANNEL.minAge';
const spec = (path, label, unit) => ({ path, label, unit, min: 0, max: 500, step: 1, scope: 'STRATEGY' });
const TREE = [{ name: 'CHANNEL', params: [spec(COVERAGE, 'Coverage, %', 'PERCENT'), spec(AGE, 'Min age, bars', 'BARS')] }];
const metric = (coveragePct, over = {}) => ({
  id: 1, links: {}, condition: { type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', max: 0.2, channel: { coveragePct, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 } }, ...over,
});
const rule = (...conditions) => ({ id: 1, signalType: 'LongOpen', note: '', conditions });
const draft = (over = {}) => ({ id: null, name: 'T', note: '', rules: [rule(metric(0.95))], axes: [], constraints: [], ...over });
const answer = (indicatorParams, definition = {}) => normalizeUnpack({ definition: { rules: [], ...definition }, source: { name: 'S', version: 1 }, indicatorParams });
const DIFFER = { [COVERAGE]: { state: 'CHOOSE', target: { value: 90, axis: '$Coverage' }, source: { ownValues: [80, 95] } } };

beforeEach(() => rememberIndicatorTree({ indicatorTree: TREE }));

describe('unpack: the numbers of the two sides', () => {
  it('differ: both are kept unless one is taken; a side with several numbers cannot be taken', () => {
    const [q] = unpackNumberQuestions(answer(DIFFER).indicatorParams, 'T', 'S');
    expect(q.options.map((o) => o.key)).toEqual(['OWN', 'TARGET']);
    const html = renderToStaticMarkup(createElement(UnpackNumberChoice, { question: q, choice: 'OWN', onChoice: () => {} }));
    expect(html).toContain('Coverage differs');
    expect(html).toContain('Keep both: 90 % ($Coverage) for the rules of «T», 80 % / 95 % for the added rules');
    expect(html).toContain('it changes no results');
    expect(html).toMatch(/coverage-own"[^>]*checked=""/);
    expect([unpackNumbersRequest({ [COVERAGE]: 'OWN' }), unpackNumbersRequest({ [COVERAGE]: 'SOURCE', [AGE]: 'OWN' })]).toEqual([null, { [COVERAGE]: 'SOURCE' }]);
  });

  it('the request always names the target\'s numbers; a server without them gets no field', () => {
    const body = (d, choice) => unpackRequestOf({ draft: d, source: { key: 'Constructed:3@1' }, indicatorParams: choice });
    expect(body(draft({ indicatorParams: { values: { [COVERAGE]: 90 } } }), { [COVERAGE]: 'TARGET' }))
      .toMatchObject({ target: { indicatorParams: { values: { [COVERAGE]: 90 } } }, indicatorParams: { [COVERAGE]: 'TARGET' } });
    expect(body(draft(), null).target.indicatorParams).toEqual({});
    expect(body(draft(), null)).not.toHaveProperty('indicatorParams');
    rememberIndicatorTree({});
    expect(body(draft(), null).target).not.toHaveProperty('indicatorParams');
    expect(normalizeUnpack({}).indicatorParams).toBeNull();
  });

  it('the answer goes into the draft and the save as it came, `{}` too, and the status line says what was kept', () => {
    const dto = answer(DIFFER, { indicatorParams: {}, rules: [{ id: 1, signalType: 'LongOpen', conditions: [metric(0.9)] }] });
    expect(numbersIntoTarget(dto)).toBe('Coverage 90 %');
    const next = applyUnpack({ draft: draft({ id: 7 }), saved: { version: 2 }, dto, mode: 'NEW_VERSION' });
    expect(toConstructedRequest(next.draft, null).indicatorParams).toEqual({});
    expect(next.notice).toContain('Different Coverage: each side\'s numbers are in its own conditions.');
    const taken = answer({ [COVERAGE]: { state: 'FROM_SOURCE', source: { value: 80 } } }, { indicatorParams: { values: { [COVERAGE]: 80 } } });
    expect(unpackNumbersFromSource(taken.indicatorParams)).toBe(' · Coverage 80 %, from the source');
    expect(applyUnpack({ draft: draft(), saved: null, dto: taken, mode: 'NEW_STRATEGY' }).draft.indicatorParams).toEqual({ values: { [COVERAGE]: 80 } });
  });
});

describe('a filter in a strategy', () => {
  it('a strategy with its own number keeps it, one that reads no channel takes the filter\'s', () => {
    const mine = draft({ indicatorParams: { values: { [COVERAGE]: 90 } } });
    const dto = { mode: 'COPY', filter: { name: 'F', version: 1 }, conditions: [metric(0.8)], indicatorParams: { values: { [COVERAGE]: 80 } } };
    const into = (d) => applyFilterImport(d, {}, dto);
    expect(into(mine).draft.indicatorParams).toEqual(mine.indicatorParams);
    expect(into(mine).message).toContain('The filter uses Coverage 80 %, this strategy Coverage 90 %. The copied conditions will use the strategy\'s.');
    // a number left from removed conditions must not change the copied ones
    const empty = draft({ rules: [], indicatorParams: { values: { [COVERAGE]: 90, [AGE]: 30 } } });
    expect(into(empty).draft.indicatorParams).toEqual({ values: { [COVERAGE]: 80 } });
    expect(filterCopyNumbers(empty, dto.conditions).numbers).toBeNull(); // an older server: the conditions decide
    expect(filterLinkNumbersNote(mine, dto.conditions)).toBe('The linked conditions keep the filter\'s Coverage 80 %. This strategy\'s own rules use Coverage 90 %.');
    expect(applyFilterImport(draft(), {}, { ...dto, indicatorParams: null }).draft).not.toHaveProperty('indicatorParams');
  });
});

describe('the channels of a strategy on a chart', () => {
  const source = { ticker: 'SPY', timeFrame: 'DAY', channelTimeFrame: 'WEEK', strategyKey: 'Constructed:63@4', barSet: 'CONSTRUCTED', depths: [0],
    startDate: '1993-01-29T09:00:00', endDate: '2026-12-30T16:00:00', structure: { coveragePct: 0.8, minBars: 5, minWidthPct: 0, minWidthAtr: 7 } };

  it('a clicked candle reads with the number of the run, else the strategy\'s; a linked filter with its own', () => {
    const day = { ...source, channelTimeFrame: 'DAY', readBy: ['R1.C1'] };
    const definition = { rules: [rule(metric(0.95))], indicatorParams: { values: { [COVERAGE]: 80, [AGE]: 30 }, links: { [AGE]: { terms: [{ sign: 1, axis: '$Age' }] } } } };
    expect(readsFromDefinition(definition, day)).toEqual([{ level: 0, minAge: 30 }]);
    const [run] = barChannelSources([{ ...day, structure: { ...day.structure, coveragePct: 0.85 } }], 0,
      { strategyNameToParams: { 'Constructed:63@4': { [COVERAGE]: { value: 85 }, $Age: { value: 40 } } } });
    expect(readsFromDefinition(definition, run)).toEqual([{ level: 0, minAge: 40 }]);
    const linked = { ...definition, rules: [rule(metric(0.8, { fromFilter: 3 }))] };
    expect(readsFromDefinition(linked, day)).toEqual([{ level: 0, minAge: 0 }]);
  });

  it('opens the Indicators Chart with the channel\'s timeframe and the run\'s numbers, an older pair named', () => {
    expect(channelsRequestFromStrategy(source)).toMatchObject({
      ticker: 'SPY', from: '1993-01-29', to: '2026-12-30T23:59:59', timeframes: ['WEEK'], withChannels: true, viewConfirm: true,
      params: { coveragePct: 0.8, minBars: 5, minWidthAtr: 7, confirmBars: 10, confirmWidthAtr: 5 },
    });
  });

  it('the button opens the picked source of the result: the run\'s number, not the strategy\'s', () => {
    const [, picked] = resolveChannelSources({ chartDataDTO: { channelSources: [source, { ...source, structure: { ...source.structure, coveragePct: 0.85 } }] } },
      { strategyNameToParams: { 'Constructed:63@4': { [COVERAGE]: { value: 85 } } } });
    const opened = [];
    // no hooks inside, so the element tree is at hand without a DOM
    const tree = ChannelLayerControl({ source: picked, enabled: false, onToggle: () => {}, view: 'FULL', onViewChange: () => {}, layer: null,
      onOpenChart: () => opened.push(channelsRequestFromStrategy(picked)) });
    const find = (n) => (Array.isArray(n) ? n.map(find).find(Boolean)
      : n?.props?.['data-testid'] === 'channel-layer-open-chart' ? n : n?.props ? find(n.props.children) : null);
    const button = find(tree);
    expect(button.props.title).toContain('with hindsight');
    button.props.onClick();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ ticker: 'SPY', timeframes: ['WEEK'], params: { coveragePct: 0.85, minBars: 5 } });
  });
});
