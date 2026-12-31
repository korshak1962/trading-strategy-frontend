// Confirm bars / Confirm width of a screener filter, and its way to the Indicators Chart
// (screener architect_channel_confirm_thresholds_v1.md §3.2, §8.2, §9).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { fromFilterDTO, toFilterRequest } from '../../api/screenerApi';
import {
  chartParamsOfFilter, filterConfirmText, filterMinWidthError, validateFilter, withFilterConfirm, withStartConfirm,
} from '../../components/universeScreener/conditionFormat';
import RecursiveParamsPanel from '../../components/channelExplorer/RecursiveParamsPanel';
import FilterEditor from '../../components/universeScreener/FilterEditor';
import RunResults from '../../components/universeScreener/RunResults';
import { rememberConfirmMeta } from '../../components/strategyConstructor/channelConfirmUnits';
import { detectorApiParams, sanitizeChannelParams } from '../../components/indicatorsChart/indicatorSet';
import { channelsRequestFromScreener } from '../../navigation/route';

const DEFAULTS = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAnnualYieldPct: -2, maxAnnualYieldPct: 2 };
const METRIC = { type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', min: null, max: 0.25 };
const PLAIN = { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'DAY', offset: 0 }, op: 'GT', right: { kind: 'CONST', value: 1 }, tolerancePct: 0 };
const PAIR = { confirmBars: 7, confirmWidthAtr: 3 };
const filter = (detectorParams, conditions = [METRIC]) => ({
  id: 4, version: 2, name: 'F', startDate: '2020-01-01', detectorParams, active: true, scheduleIds: [], conditions,
});
const open = (params, conditions) => fromFilterDTO(filter(params, conditions), { ...DEFAULTS, ...PAIR });
const editor = (params, conditions) => renderToStaticMarkup(createElement(FilterEditor, {
  initialDraft: open(params, conditions), detectorDefaults: { ...DEFAULTS, ...PAIR }, schedules: [],
  onSaved: () => {}, onCancel: () => {}, onOpenTicker: () => {},
}));

beforeEach(() => { rememberConfirmMeta({ channelConfirm: { start: { bars: 7, widthAtr: 3 }, legacy: { bars: 10, widthAtr: 5 }, minBars: 5, minWidthAtr: 1 } }); });

describe('wire', () => {
  it('an older filter opens and saves without numbers, whatever the defaults say', () => {
    const d = open(DEFAULTS);
    expect(d.detectorParams).not.toHaveProperty('confirmBars');
    expect(toFilterRequest(d).detectorParams).not.toHaveProperty('confirmBars');
    expect(toFilterRequest(d).detectorParams).not.toHaveProperty('confirmWidthAtr');
  });
  it('stored numbers round trip', () => {
    expect(toFilterRequest(open({ ...DEFAULTS, confirmBars: 8, confirmWidthAtr: 2.5 })).detectorParams)
      .toMatchObject({ confirmBars: 8, confirmWidthAtr: 2.5 });
  });
});

describe('the editor', () => {
  it('a filter without a channel gets the start numbers with its first channel condition; an older one keeps its own', () => {
    const before = open(DEFAULTS, [PLAIN]);
    const added = { ...before, conditions: [...before.conditions, METRIC] };
    expect(withStartConfirm(added, false).detectorParams).toMatchObject(PAIR);
    expect(withStartConfirm(added, true)).toBe(added);
    expect(withStartConfirm(before, false)).toBe(before);
  });
  it('the numbers are checked', () => {
    const v = validateFilter({ ...open(DEFAULTS), detectorParams: withFilterConfirm(DEFAULTS, { bars: 4, widthAtr: 3 }) }, '2026-12-24');
    expect(v.ok).toBe(false);
    expect(v.confirmError).toBe('Confirm bars must be a whole number, 5 or more.');
    expect(v.general).toContain(v.confirmError);
  });
  it('every wrong number has its message, and no "leaves out none" under a wrong width', () => {
    const panel = (params, showErrors = true) => renderToStaticMarkup(createElement(RecursiveParamsPanel, {
      params: { ...DEFAULTS, ...params }, setParam: () => {}, setConfirm: () => {}, onReset: () => {}, context: 'filter',
      allowAtr: true, showErrors, minWidthError: filterMinWidthError(params),
    }));
    const bad = panel({ confirmBars: 4, confirmWidthAtr: 0.5, minWidthAtr: 0.5 });
    expect(bad).toContain('Confirm bars must be a whole number, 5 or more.');
    expect(bad).toContain('Confirm width must be 1 × ATR or more.');
    expect(bad).toContain('Min width must be 1 × ATR or more.');
    // also before the box was left
    expect(panel({ ...PAIR, minWidthAtr: 0.5 }, false)).not.toContain('leaves out none');
    expect(panel({ ...PAIR, minWidthAtr: 2 })).toContain('so 2 leaves out none of them.');
  });
  it('renders for an older and a new filter', () => {
    expect(editor(DEFAULTS)).toContain('Detector');
    expect(editor({ ...DEFAULTS, ...PAIR })).toContain('Detector');
  });
});

describe('to the Indicators Chart', () => {
  const chartOf = (params) => detectorApiParams(sanitizeChannelParams({
    detector: channelsRequestFromScreener({ ticker: 'SPY', timeframe: 'DAY', startDate: '2020-01-01', endDate: '2024-06-01', params: chartParamsOfFilter(params) }).params,
  }).detector);
  it('an older filter hands over 10 / 5, never the start of the chart', () => {
    expect(chartOf(DEFAULTS)).toMatchObject({ confirmBars: 10, confirmWidthAtr: 5 });
  });
  it('a filter with numbers hands over its own', () => {
    expect(chartOf({ ...DEFAULTS, confirmBars: 8, confirmWidthAtr: 4 })).toMatchObject({ confirmBars: 8, confirmWidthAtr: 4 });
  });
});

it('the run header names numbers other than the older ones', () => {
  const html = (detectorParams) => renderToStaticMarkup(createElement(RunResults, {
    run: { id: 1, status: 'DONE', results: [{ ticker: 'SPY', status: 'PASS', flags: [], conditions: [{ status: 'PASS' }] }] },
    conditions: [METRIC], onOpenTicker: () => {}, detectorParams,
  }));
  expect(filterConfirmText({ ...DEFAULTS, ...PAIR })).toBe('7 bars, 3 × ATR');
  expect(html({ ...DEFAULTS, ...PAIR })).toContain('7 bars, 3 × ATR');
  expect(html(DEFAULTS)).not.toContain('run-confirm');
});
