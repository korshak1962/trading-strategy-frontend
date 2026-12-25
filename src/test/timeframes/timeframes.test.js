// Timeframes from the server: facts, limits, where a strategy can run and why not, and waiting for the answer.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../fixtures/timeframes/timeframes.json';
import {
  featureLimit, isIntraday, isLongerTimeframe, isTimeframe, setTimeframes, shortestTimeframe, startTimeframes,
  timeframeCodes, timeframeLabel, timeframesKnown, timeframesText,
} from '../../api/timeframes';
import {
  IN_EVENT, IN_POSITION, closedPeriodWidens, needsClosedPeriod, runProblemText, runTimeframesOf, valueTimeframeCodes, valueTimeframes, whereCanRun,
} from '../../utils/whereCanRun';
import { setIndicatorCatalog } from '../../api/indicatorCatalog';
import TimeframeSelect from '../../components/common/TimeframeSelect';
import TimeframesGate from '../../components/common/TimeframesGate';
import StrategyConstructorPanel from '../../components/strategyConstructor/StrategyConstructorPanel';
import RunsOnLine from '../../components/strategyConstructor/RunsOnLine';
import { watchBlockReason } from '../../components/watch/format';
import { formatTradeTime } from '../../utils/formatters';

const op = (kind, tf = 'RUN', offset = 0, more = {}) => ({ kind, tf, offset, n: null, value: '', ...more });
const num = { kind: 'CONST', value: 1 };
const cmp = (left, right = num, more = {}) => ({ type: 'COMPARE', left, op: 'GT', right, ...more });
const channel = (tf) => ({ type: 'CHANNEL_METRIC', tf, level: 0, metric: 'POSITION' });
const correlation = cmp(op('CORR'));
const event = { type: 'LEVEL_EVENT', event: 'BREAKOUT_UP' };
const rule = (...conditions) => [{ id: 1, signalType: 'LongOpen', conditions: conditions.map((condition) => ({ condition })) }];
const runs = (...conditions) => runTimeframesOf(rule(...conditions));

const DAY_WEEK = ['DAY', 'WEEK'];
const ALL = ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'];
const kind = (name, runTimeframes, timeframes = ['DAY', 'WEEK', 'RUN']) => ({ name, displayName: name, params: [], unit: 'PRICE', timeframes, runTimeframes });

beforeEach(() => {
  setIndicatorCatalog({ indicators: [kind('SMA', ALL), kind('ATR', ALL.slice(1)), kind('CORR', DAY_WEEK), { ...kind('CH_LINE', DAY_WEEK), readsChannel: true }] });
  setTimeframes(fixture);
});
afterEach(() => { setTimeframes(fixture); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('facts', () => {
  it('order, names and intraday come from the answer', () => {
    expect(timeframeCodes()).toEqual(ALL);
    expect(isLongerTimeframe('WEEK', 'DAY')).toBe(true);
    expect(isLongerTimeframe('WEEK', 'FOO')).toBe(false);
    expect(shortestTimeframe(['WEEK', 'HOUR', 'DAY'])).toBe('HOUR');
    expect(shortestTimeframe([])).toBeNull();
    expect(ALL.filter(isIntraday)).toEqual(['MIN5', 'HOUR']);
    expect([timeframeLabel('MIN5'), timeframeLabel('RUN'), timeframeLabel('FOO')]).toEqual(['5 Min', 'Run TF', 'FOO']);
    expect(timeframesText(['HOUR', 'DAY', 'WEEK'])).toBe('Hour, Day and Week');
  });

  it('an invented timeframe takes its place everywhere without a change of code', () => {
    setTimeframes({ ...fixture, timeframes: [...fixture.timeframes.map((t) => ({ ...t, rank: t.rank * 10 })), { code: 'HOUR4', label: '4 Hours', rank: 15, intraday: true }] });
    expect(timeframeCodes()).toEqual(['MIN5', 'HOUR', 'HOUR4', 'DAY', 'WEEK', 'MONTH']);
    expect(isTimeframe('HOUR4')).toBe(true);
    expect(runs(cmp(op('SMA', 'HOUR4')))).toEqual(['MIN5', 'HOUR', 'HOUR4']);
    expect(valueTimeframeCodes('SMA')).toContain('HOUR4');
    const html = renderToStaticMarkup(createElement(TimeframeSelect, { value: 'HOUR4', options: valueTimeframes('SMA'), onChange: () => {} }));
    expect(html).toContain('4 Hours');
  });
});

describe('where a strategy can run (rules of the server)', () => {
  it('its own timeframe or a longer one; Run TF, earlier bars and channels everywhere', () => {
    expect(runs(cmp(op('CLOSE', 'DAY')))).toEqual(['MIN5', 'HOUR', 'DAY']);
    expect(runs(cmp(op('CLOSE', 'RUN', -3)))).toEqual(ALL);
    expect(runs(channel('RUN'))).toEqual(ALL);
    expect(runs(channel('WEEK'), cmp(op('CLOSE', 'MONTH')))).toEqual(['MIN5', 'HOUR', 'DAY', 'WEEK']);
    expect(runs(cmp(op('CLOSE'), op('SMA'), { margin: { sign: 'PLUS', k: 1, of: op('ATR', 'HOUR') } }))).toEqual(['MIN5', 'HOUR']);
  });

  it('T1 / T2: a correlation of Day on an intraday run needs Bars back −1; of Run TF it stays on Day and longer', () => {
    expect(runs(cmp(op('CORR', 'DAY', 0)))).toEqual(['DAY']);
    expect(runs(cmp(op('CORR', 'DAY', -1)))).toEqual(['MIN5', 'HOUR', 'DAY']);
    expect(runs(cmp(op('CORR', 'RUN', -1)))).toEqual(['DAY', 'WEEK', 'MONTH']);
    expect(valueTimeframeCodes('CORR')).toEqual(['RUN', 'DAY', 'WEEK', 'MONTH']);
  });

  it('T3, T3_EVENT: position and events everywhere, a remembered longer period only when it is finished, Levels everywhere', () => {
    const atEntry = (x) => op('AT_ENTRY', 'RUN', 0, { x });
    expect(runs(cmp(op('CLOSE'), atEntry(op('LOW', 'WEEK', 0))))).toEqual(['WEEK']);
    expect(runs(cmp(op('CLOSE'), atEntry(op('LOW', 'MONTH', -1))))).toEqual(ALL);
    expect(runs(cmp(op('CLOSE'), atEntry(op('LOW'))))).toEqual(ALL);
    expect(runs(cmp(op('CLOSE'), op('TRAIL_ATR_SINCE_ENTRY', 'RUN', 0, { x: op('CLOSE'), k: 2, n: 14, atrTf: 'DAY' })))).toEqual(ALL);
    expect(runs(event)).toEqual(ALL);
    expect(runs(cmp(op('CLOSE'), op('LEVEL', 'RUN', -1)))).toEqual(ALL);
    expect(runs(event, channel('WEEK'))).toEqual(ALL.slice(0, 4)); // an hourly event with a longer channel
    // the event is an ordinary condition: it reads the run's timeframe or a longer one, also the period so far
    const within = (of) => runs({ type: 'WITHIN', bars: 3, of });
    expect([within(cmp(op('CLOSE'))), within(cmp(op('CLOSE', 'WEEK'))), within(cmp(op('CLOSE', 'WEEK', -1)))]).toEqual([ALL, ALL.slice(0, 4), ALL.slice(0, 4)]);
    expect(within(channel('WEEK'))).toEqual(ALL.slice(0, 4));
    expect(within(event)).toEqual(ALL);
    expect(runs(cmp(op('CLOSE'), op('AT_LAST', 'RUN', 0, { x: op('HIGH'), a: channel('DAY') })))).toEqual(['MIN5', 'HOUR', 'DAY']);
    // the remembered value: a longer period only when it is finished
    expect(runs(cmp(op('CLOSE'), op('AT_LAST', 'RUN', 0, { x: op('HIGH', 'WEEK'), a: cmp(op('CLOSE')) })))).toEqual(['WEEK']);
    expect(runs(cmp(op('CLOSE'), op('AT_LAST', 'RUN', 0, { x: op('HIGH', 'WEEK', -1), a: cmp(op('CLOSE')) })))).toEqual(ALL.slice(0, 4));
    // an event function as the X of a value of the open long keeps both rules
    expect(runs(cmp(op('CLOSE'), atEntry(op('AT_LAST', 'RUN', 0, { x: op('HIGH', 'WEEK'), a: channel('MONTH') }))))).toEqual(['WEEK']);
    [IN_POSITION, IN_EVENT].forEach((inside) => {
      expect(['RUN', ...ALL].filter((tf) => closedPeriodWidens(tf, inside))).toEqual(ALL.slice(1));
      expect(ALL.some((tf) => needsClosedPeriod(tf, inside))).toBe(false);
      expect(valueTimeframeCodes('HIGH', { inside })).toEqual(['RUN', ...ALL]);
    });
    // sticky support is a Levels value
    expect(runs(cmp(op('CLOSE'), op('STICKY_SINCE_ENTRY')))).toEqual(ALL);
  });

  it('names every cause of every excluded timeframe', () => {
    const rules = [
      { id: 1, conditions: [{ condition: channel('RUN') }, { condition: cmp(op('CLOSE', 'DAY')) }] },
      { id: null, filterLinks: [{ filterId: 7, name: 'Dips' }], conditions: [{ condition: channel('RUN') }, { fromFilter: 7, condition: cmp(op('CLOSE', 'WEEK')) }] },
      { id: 5, conditions: [{ id: 9, condition: correlation }] },
    ];
    const { allowed, causes } = whereCanRun(rules);
    expect(allowed).toEqual(['DAY']);
    expect(causes.map((c) => [c.timeframes, c.text])).toEqual([
      [['WEEK', 'MONTH'], 'R1, condition 2 reads Day. A strategy can read its own timeframe or a longer one.'],
      [['MONTH'], 'new rule 2, condition 1 of filter «Dips» reads Week. A strategy can read its own timeframe or a longer one.'],
      [['MIN5', 'HOUR'], 'R5, condition 1 (Correlation with a benchmark): intraday bars of different tickers do not start at the same minute. Pick Day, Week or Month.'],
    ]);
    expect(causes[2]).toMatchObject({ ruleId: 5, conditionId: 9, filterName: null });
    const html = renderToStaticMarkup(createElement(RunsOnLine, { rules, testId: 'r' }));
    expect(html).toContain('Why not 5 Min, Hour, Week, Month?');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('r-causes');
  });

  it('no timeframe left: the causes are open; no limit: no question', () => {
    const none = renderToStaticMarkup(createElement(RunsOnLine, { rules: rule(correlation, cmp(op('CLOSE', 'HOUR'))), testId: 'r' }));
    expect(none).toContain('Runs on no timeframe.');
    expect(none).toContain('r-causes');
    const any = renderToStaticMarkup(createElement(RunsOnLine, { rules: rule(channel('RUN')), testId: 'r' }));
    expect(any).toContain('Runs on any timeframe.');
    expect(any).not.toContain('Why not');
  });

  it('the line under Time Frame', () => {
    const a = { name: 'A', rules: rule(cmp(op('CLOSE', 'DAY'))) };
    const b = { name: 'B', rules: rule(correlation) };
    const c = { name: 'C', rules: rule(cmp(op('CLOSE', 'HOUR'))) };
    expect(runProblemText([b], 'HOUR')).toBe('B does not run on Hour: R1, condition 1 (Correlation with a benchmark): intraday bars of different tickers do not start at the same minute. Pick Day, Week or Month. It runs on Day, Week and Month.');
    expect(runProblemText([a, b], 'HOUR')).toMatch(/^B does not run on Hour: .* All of them run on Day\.$/);
    expect(runProblemText([c, b], 'DAY')).toMatch(/ No timeframe fits all of them\.$/);
    expect(runProblemText([a, b], 'DAY')).toBeNull();
    expect(runProblemText([], 'HOUR')).toBeNull();
  });
});

it('the constructor renders with and without the rules of the server', () => {
  [fixture, null].forEach((raw) => {
    setTimeframes(raw);
    expect(renderToStaticMarkup(createElement(StrategyConstructorPanel, {}))).toContain('strategy-constructor');
  });
});

describe('selects, screener, watches', () => {
  const html = (value, options) => renderToStaticMarkup(createElement(TimeframeSelect, { value, options, onChange: () => {}, testId: 's' }));

  it('all timeframes are listed; one line for one reason, tied to the select', () => {
    const h = html('DAY', valueTimeframes('CORR'));
    expect(h.match(/<option/g)).toHaveLength(6);
    expect(h).toContain('disabled="">5 Min (not available)');
    expect(h).toContain('5 Min, Hour: intraday bars of different tickers do not start at the same minute. Pick Day, Week or Month.');
    const id = /aria-describedby="([^"]+)"/.exec(h)[1];
    expect(h).toContain(`id="${id}"`);
    expect(html('DAY', valueTimeframes('SMA'))).not.toContain('s-why');
  });

  it('a stored timeframe that is not possible any more stays chosen, enabled and amber', () => {
    const h = html('HOUR', valueTimeframes('CORR'));
    expect(h).toContain('<option value="HOUR" selected="">Hour (not available)');
    expect(h).toContain('text-amber-700">Hour is not available here: intraday bars');
  });

  it('a screener filter: Month possible, intraday not (T7); a watch likewise (T8)', () => {
    expect(valueTimeframeCodes('CLOSE', { strategy: false })).toEqual(['DAY', 'WEEK', 'MONTH']);
    expect(valueTimeframeCodes(null, { strategy: false })).toEqual(['DAY', 'WEEK', 'MONTH']);
    expect(featureLimit('SCREENER', 'HOUR').reason).toMatch(/few tickers/);
    expect(watchBlockReason({ timeframe: 'MONTH', longOnly: true })).toBeNull();
    expect(watchBlockReason({ timeframe: 'HOUR' })).toBe('This case runs on Hour and cannot be watched: prices arrive once a day after the close, '
      + 'so an intraday signal would come too late. Watch a Day, Week or Month case.');
  });

  it('trades: the time of the bar on an intraday timeframe only', () => {
    expect(formatTradeTime('2026-12-23T10:30:00', true)).toBe('Dec 23, 2026, 10:30');
    expect(formatTradeTime('2026-12-23T09:00:00', false)).toBe('Dec 23, 2026');
    expect(formatTradeTime(null, true)).toBe('');
  });
});

describe('waiting for the server', () => {
  const answer = (status, body) => ({ ok: status === 200, status, statusText: '', json: async () => body, text: async () => JSON.stringify(body) });

  it('asks until the timeframes come, also a server that does not know the endpoint yet', async () => {
    setTimeframes(null);
    expect(timeframesKnown()).toBe(false);
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(answer(500, null)).mockResolvedValueOnce(answer(404, { error: 'Not Found' }))
      .mockResolvedValueOnce(answer(200, fixture)));
    const problems = [];
    startTimeframes({ retryMs: 100, onProblem: (k) => problems.push(k) });
    await vi.advanceTimersByTimeAsync(50);
    expect([timeframesKnown(), problems]).toEqual([false, ['DOWN']]);
    await vi.advanceTimersByTimeAsync(300);
    expect([timeframesKnown(), problems]).toEqual([true, ['DOWN', 'OLD']]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('stopped: no more questions', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(500, null)));
    startTimeframes({ retryMs: 100 })();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('the app opens only with the timeframes', () => {
    const gate = () => renderToStaticMarkup(createElement(TimeframesGate, null, 'the app'));
    expect(gate()).toBe('the app');
    setTimeframes(null);
    expect(gate()).not.toContain('the app');
  });
});
