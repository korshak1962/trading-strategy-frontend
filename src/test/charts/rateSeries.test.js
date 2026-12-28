// Interest rates on the Indicators Chart (screener designer_yield_2y_v1.md §3, architect_yield_2y_v1.md §6): the
// catalog, panes, chip states, the saved set, the step line and the day of a value in the tooltip.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LineType } from 'lightweight-charts';
import IndicatorParamsDialog from '../../components/indicatorsChart/IndicatorParamsDialog';
import { chartDescriptors, daysLengthHint, otherMarketNote, rateChipState } from '../../components/indicatorsChart/rateSeries';
import { itemLabel, sanitizeItems } from '../../components/indicatorsChart/indicatorSet';
import { paneKeyOf, paneRankOf } from '../../components/charts/workspace/panes';
import { dateAtBar } from '../../components/charts/workspace/bars';
import { createIndicatorLayer } from '../../components/charts/workspace/layers/indicatorLayer';
import META from '../fixtures/rates/meta_indicators.json';
import FIXTURE from '../fixtures/rates/b3_contract.json';

const [US2Y, SMA, SLOPE] = META;
const all = chartDescriptors(META, FIXTURE.displaySeries);
const byName = (name) => all.find((d) => d.name === name);

describe('catalog and panes', () => {
  it('display series run on every timeframe and are information only; none without the list', () => {
    expect(byName('RU2Y')).toMatchObject({ infoOnly: true, displayName: 'Russia 2Y yield' });
    expect(byName('RU2Y').runTimeframes).toContain('MONTH');
    expect(chartDescriptors(META, null)).toEqual(META);
    expect(chartDescriptors(undefined, FIXTURE.displaySeries)).toBeNull();
  });

  it('two panes for the rates of two countries, the slope in its own, in this order below the others', () => {
    expect([US2Y, SMA, byName('FED_UPPER')].map(paneKeyOf)).toEqual(['RATE_US', 'RATE_US', 'RATE_US']);
    expect([byName('RU2Y'), byName('RU_KEY')].map(paneKeyOf)).toEqual(['RATE_RU', 'RATE_RU']);
    expect(['kind:ATR', 'RATE_US', 'RATE_RU', paneKeyOf(SLOPE)].map(paneRankOf)).toEqual([0, 1, 2, 3]);
  });

  it('a US yield on a MOEX ticker has a note, a rate without markets has none', () => {
    expect(otherMarketNote(US2Y, 'SBER_MOEX').title).toBe('US 2Y yield is drawn for information: in strategies and filters it works on US tickers only, not on SBER_MOEX.');
    expect(otherMarketNote(US2Y, 'SPY')).toBeNull();
    expect(otherMarketNote(byName('FED_UPPER'), 'SBER_MOEX')).toBeNull();
  });
});

describe('chip states', () => {
  const ind = (patch) => ({ values: [4.8, 4.9], firstDate: '1976-06-01', lastDate: '2026-12-24', missingDates: [], ...patch });
  const state = (d, patch) => rateChipState(d, ind(patch), '2024-12-27');

  it('nothing to say, nothing stored, a hole, a late last value', () => {
    expect(state(US2Y, {})).toEqual({ state: null, message: null, load: null });
    expect(state(SMA, { values: [null, null], firstDate: null, lastDate: null }))
      .toEqual({ state: 'error', message: 'not loaded yet', load: { codes: ['US2Y'], lastMissing: null } });
    expect(state(US2Y, { missingDates: [[3, '2026-10-01'], [9, '2026-10-05']] }))
      .toEqual({ state: 'stale', message: 'not loaded for 2026-10-01 and 1 more day', load: { codes: ['US2Y'], lastMissing: '2026-10-05' } });
    expect(state(US2Y, { lastDate: '2026-12-22', missingDates: [[3, '2026-12-23']] }).message).toBe('last value 2026-12-22');
  });

  it('history that still loads, a series that starts later, Russian rates switched off', () => {
    const ru = byName('RU2Y');
    expect(state(ru, { historyLoading: true, firstDate: '2022-01-14' })).toMatchObject({ state: 'stale', message: 'history loads: back to 2022-01-14 so far', load: null });
    expect(state(ru, { firstDate: '2025-01-06' })).toMatchObject({ state: null, message: 'from 2025-01-06' });
    expect(state(ru, { values: [null], issue: { code: 'RATES_OFF', message: 'x' } })).toMatchObject({ state: 'inactive', load: null });
    expect(state(byName('RU_KEY'), { values: [null], firstDate: null, lastDate: null }).load.codes).toEqual(['RU_KEY']);
  });
});

describe('a length in days', () => {
  it('the label names the unit, other indicators keep theirs', () => {
    expect(itemLabel({ kind: 'US2Y_SLP', params: { n: 100 } }, SLOPE)).toBe('US 2Y yield slope (100 days)');
    expect(itemLabel({ kind: 'US2Y_SMA', params: { n: 50 } }, SMA)).toBe('US 2Y yield SMA (50 days)');
    expect(itemLabel({ kind: 'US2Y', params: {} }, US2Y)).toBe('US 2Y yield');
    expect(itemLabel({ kind: 'SMA', params: { n: 50 } }, { displayName: 'SMA' })).toBe('SMA(50)');
  });

  it.each([
    ['100', 'WEEK', '100 days ≈ 20 weeks.'], ['5', 'WEEK', '5 days ≈ 1 week.'], ['3', 'WEEK', '3 days: less than a week.'],
    ['100', 'MONTH', '100 days ≈ 5 months.'], ['20', 'MONTH', '20 days: less than a month.'], ['21', 'MONTH', '21 days ≈ 1 month.'],
    ['100', 'DAY', 'Days, not bars.'], ['100', 'HOUR', 'Days, not bars.'], ['', 'WEEK', 'Days, not bars.'],
  ])('%s on %s: %s', (n, tf, text) => {
    expect(daysLengthHint(n, tf)).toBe(`${text} The same on every timeframe.`);
  });

  it('the dialog: the field is in days, with the line under it', () => {
    const dialog = (descriptor, chartTf) => renderToStaticMarkup(createElement(IndicatorParamsDialog, {
      kind: descriptor.name, descriptor, item: null, defaultColor: '#112233', meta: null, chartTf, onSubmit: () => {}, onCancel: () => {},
    }));
    expect(dialog(SLOPE, 'WEEK')).toMatch(/Length, days.*20 days ≈ 4 weeks\. The same on every timeframe\./s);
    expect(dialog({ name: 'SMA', displayName: 'SMA', params: [{ name: 'n', defaultValue: 50 }] }, 'WEEK')).not.toMatch(/days/);
  });
});

describe('saved set', () => {
  const saved = [
    { id: 'a', kind: 'US2Y_SLP', params: { n: 30 }, color: '#112233', hidden: true },
    { id: 'b', kind: 'RU2Y', params: {}, color: '#445566', hidden: false, info: true, name: 'Russia 2Y yield' },
  ];

  it('is restored whole, before and after the registry is known', () => {
    const before = sanitizeItems(saved, null).items;
    expect(before).toEqual(saved);
    expect(sanitizeItems(before, all)).toEqual({ items: saved, dropped: [] });
  });

  it('keeps a Russian series that is not offered now, with its name', () => {
    const { items, dropped } = sanitizeItems(saved, META);
    expect(dropped).toEqual([]);
    expect(itemLabel(items[1], null)).toBe('Russia 2Y yield');
  });
});

describe('layer', () => {
  const draw = (data) => {
    const calls = [];
    const series = { applyOptions() {}, setData() {}, createPriceLine: () => ({}), removePriceLine() {} };
    const layer = createIndicatorLayer();
    layer.attach({
      candleData: () => [1, 2, 3, 4].map((time) => ({ time })),
      addPaneSeries: (key, _def, options, label) => { calls.push({ key, options, label }); return series; },
      removePaneSeries() {},
    });
    layer.update({ hidden: false, color: '#112233', paneKey: 'RATE_US', paneLabel: 'US rates, %', unit: 'YIELD_PCT', ...data });
    return { calls, row: (i) => layer.tooltipRows(i)[0] };
  };
  const series = (patch) => ({ times: [1, 2, 3, 4], values: [null, 4.86, 4.86, null], reasons: {}, ...patch });

  it('the date at a bar is the one of the last change', () => {
    const e = [[1, '2026-12-22'], [3, '2026-12-23']];
    expect([0, 1, 2, 3, 9].map((i) => dateAtBar(e, i))).toEqual([null, '2026-12-22', '2026-12-22', '2026-12-23', '2026-12-23']);
    expect(dateAtBar(undefined, 1)).toBeNull();
  });

  it('a yield: a plain line, "of" its day, and the day that is missing', () => {
    const { calls, row } = draw({
      label: 'US 2Y yield',
      series: series({ valueDates: [[1, '2026-12-22']], missingDates: [[3, '2026-12-23']], reasons: { 3: 'RATE_MISSING' } }),
    });
    expect(calls[0]).toMatchObject({ key: 'RATE_US', label: 'US rates, %', options: { lineType: LineType.Simple } });
    expect(row(2).value).toBe('4.86 % (of 2026-12-22)');
    expect(row(3)).toMatchObject({ value: '–', note: 'US 2Y yield not loaded for 2026-12-23' });
  });

  it('a policy rate: a step line, "since" its day, no value before the first', () => {
    const { calls, row } = draw({
      label: 'US Fed rate', step: true,
      series: series({ valueDates: [[1, '2026-12-10']], firstDate: '2026-12-10', reasons: { 0: 'INSUFFICIENT_HISTORY' } }),
    });
    expect(calls[0].options.lineType).toBe(LineType.WithSteps);
    expect(row(1).value).toBe('4.86 % (since 2026-12-10)');
    expect(row(0).note).toBe('the first value is of 2026-12-10');
  });

  it('another indicator keeps its text', () => {
    const { row } = draw({ label: 'ATR(14)', paneKey: 'kind:ATR', unit: 'PRICE_RANGE', series: series({}) });
    expect(row(1).value).toBe('4.86');
  });
});
