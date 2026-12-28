// The compact chart answer decodes to exactly the full answer. Pairs `<name>_full.json` / `<name>_compact.json`
// in fixtures/compact_chart are written by the backend's own test.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodePreview, decodeResult } from '../../api/compactChart';
import { fetchOptimizationResult, submitStrategies } from '../../api/strategyApi';
import { previewConstructed } from '../../api/constructedApi';
import { barTimesMs } from '../../utils/timeIndex';
import { exchangeTsMs } from '../../utils/dates';

const files = import.meta.glob('../fixtures/compact_chart/*.json', { eager: true, import: 'default' });
const pairs = Object.keys(files).filter((f) => f.endsWith('_compact.json')).map((f) => {
  const name = f.split('/').pop().replace('_compact.json', '');
  return [name, files[f], files[f.replace('_compact.json', '_full.json')]];
});
const clone = (v) => JSON.parse(JSON.stringify(v));
const isPreview = (a) => 'rules' in a || 'backtest' in a;
const decode = (a) => (isPreview(a) ? decodePreview(a) : decodeResult(a));
const chartOf = (a) => (isPreview(a) ? a.backtest?.chartDataDTO : a.chartDataDTO);

const COLUMNS = {
  first: '2025-11-26T14:00:00', step: [0, 3600, 151200], open: [100.5, 101.25, 101], high: [101.5, 101.75, 102],
  low: [100.25, 100.5, 100.75], close: [101.25, 101, 101.5], volume: [1200, 900, 1500],
};
const PRICES = [
  { date: '2025-11-26T14:00:00', open: 100.5, high: 101.5, low: 100.25, close: 101.25, volume: 1200 },
  { date: '2025-11-26T15:00:00', open: 101.25, high: 101.75, low: 100.5, close: 101, volume: 900 },
  { date: '2025-11-28T09:00:00', open: 101, high: 102, low: 100.75, close: 101.5, volume: 1500 },
];
const ZONES = {
  zoneId: [4, 7], from: [0, 1], to: [2, 2], low: [98.5, 103], high: [99.25, 104.5], flags: [1, 6], center: [98.75, 103.5],
  touchCount: [3, 1], flipCount: [1, 0], firstTouchDate: ['2025-10-02T10:00:00', 0], lastTouchDate: [1, null], strengthAtFrom: [2.5, null],
};

describe('compact chart answer', () => {
  it('there are fixtures, each with its full form', () => {
    expect(pairs.length).toBeGreaterThan(0);
    pairs.forEach(([name, , full]) => expect(full, name).toBeDefined());
  });

  it.each(pairs)('%s: decoded = full, the lines in the same order', (name, compact, full) => {
    const decoded = decode(clone(compact));
    expect(decoded).toStrictEqual(full);
    // the picker and the colours follow the order of the lines
    const lines = (a) => Object.keys(chartOf(a).priceIndicators);
    expect(lines(decoded)).toEqual(lines(full));
  });

  it.each(pairs)('%s: the known times of bars and lines are those of their dates', (name, compact) => {
    const decoded = decode(clone(compact));
    const chart = chartOf(decoded);
    [decoded.prices, chart?.prices, ...Object.values(chart?.priceIndicators || {})].filter(Array.isArray).forEach((list) => {
      expect(barTimesMs(list)).toEqual(list.map((p) => exchangeTsMs(p.date)));
    });
  });

  it.each(pairs)('%s: the full form passes unchanged (older server)', (name, compact, full) => {
    expect(decode(full)).toBe(full);
  });

  it('every part alone: columns next to parts in the old form', () => {
    const line = [{ date: PRICES[0].date, value: 1.5 }, { date: PRICES[2].date, value: 1.75 }];
    const chart = { prices: PRICES, signals: [], priceIndicatorColumns: { b: { from: 1, values: [100.9, null] }, a: line }, levelZones: [] };
    const out = decodeResult({ chartDataDTO: chart }).chartDataDTO;
    expect(Object.keys(out).sort()).toEqual(['levelZones', 'priceIndicators', 'prices', 'signals']);
    expect(out.prices).toBe(PRICES);
    expect(Object.keys(out.priceIndicators)).toEqual(['b', 'a']);
    expect(out.priceIndicators.a).toBe(line);
    expect(out.priceIndicators.b).toEqual([{ date: PRICES[1].date, value: 100.9 }, { date: PRICES[2].date, value: 'NaN' }]);
    expect(decodeResult({ chartDataDTO: { priceColumns: COLUMNS, priceIndicators: { a: line } } }).chartDataDTO)
      .toEqual({ prices: PRICES, priceIndicators: { a: line } });
  });

  it('zones: flags, dates, breakouts of all, some and none', () => {
    const zones = (breakouts) => decodeResult({ chartDataDTO: { priceColumns: COLUMNS, levelZoneColumns: { ...ZONES, ...(breakouts && { breakouts }) } } })
      .chartDataDTO.levelZones;
    const [a, b] = zones();
    expect(a).toEqual({
      zoneId: 4, from: PRICES[0].date, to: PRICES[2].date, low: 98.5, high: 99.25, strong: true, armed: false, trigger: false,
      center: 98.75, touchCount: 3, flipCount: 1, firstTouchDate: '2025-10-02T10:00:00', lastTouchDate: PRICES[1].date, strengthAtFrom: 2.5,
    });
    expect([b.strong, b.armed, b.trigger, b.firstTouchDate, b.lastTouchDate, b.strengthAtFrom]).toEqual([false, true, true, PRICES[0].date, null, null]);
    expect('breakouts' in a).toBe(false);
    const some = zones({ at: [1], up: [1], down: [0], failed: [2], last: [1] });
    expect(some.map((z) => z.breakouts)).toEqual([{ up: 0, down: 0, failed: 0, last: null }, { up: 1, down: 0, failed: 2, last: PRICES[1].date }]);
    expect('breakouts' in zones({ at: [], up: [], down: [], failed: [], last: [], none: [0] })[0]).toBe(false);
  });

  it('dates: over a clock change, midnight, before 1970', () => {
    const dates = (first, step) => decodeResult({ chartDataDTO: { priceColumns: { ...COLUMNS, first, step } } }).chartDataDTO.prices.map((p) => p.date);
    expect(dates('2026-03-07T23:55:00', [0, 300, 9000])).toEqual(['2026-03-07T23:55:00', '2026-03-08T00:00:00', '2026-03-08T02:30:00']);
    expect(dates('1969-12-31T16:00:01', [0, 1, 86400])).toEqual(['1969-12-31T16:00:01', '1969-12-31T16:00:02', '1970-01-01T16:00:02']);
  });

  it('no chart, no answer', () => {
    for (const v of [null, undefined, {}, { chartDataDTO: null }]) expect(decodeResult(v)).toBe(v);
    for (const v of [null, undefined, {}, { prices: [], backtest: null }]) expect(decodePreview(v)).toBe(v);
  });
});

describe('requests', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };
  const chartDataDTO = { priceColumns: COLUMNS, signals: [], priceIndicatorColumns: {} };

  it('Backtest and the result of Optimize ask for the compact form and give the usual one', async () => {
    const fetch = answer({ ticker: 'AAA', chartDataDTO });
    const full = { ticker: 'AAA', chartDataDTO: { prices: PRICES, signals: [], priceIndicators: {} } };
    expect(await submitStrategies({})).toEqual(full);
    expect(await fetchOptimizationResult('j1')).toEqual(full);
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/api/strategy/submitStrategies?chart=compact&intervals=US2Y', '/api/strategy/optimize-jobs/j1/result?chart=compact&intervals=US2Y']);
  });

  it('Preview: lines count the bars of the envelope; its bars are the chart\'s', async () => {
    const fetch = answer({ ticker: 'AAA', timeFrame: 'HOUR', bars: 3, priceColumns: COLUMNS, signals: [], rules: [],
      backtest: { chartDataDTO: { signals: [], priceIndicatorColumns: { s: { from: 1, values: [1, 2] } } } } });
    const p = await previewConstructed({});
    expect(fetch.mock.calls[0][0]).toBe('/api/strategy/constructed/preview?chart=compact&intervals=US2Y');
    expect(p.prices).toEqual(PRICES);
    expect(p.backtest.chartDataDTO.prices).toBe(p.prices);
    expect(p.backtest.chartDataDTO.priceIndicators.s[0]).toEqual({ date: PRICES[1].date, value: 1 });
  });
});
