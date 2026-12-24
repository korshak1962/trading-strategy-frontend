// Timeframes from the server: facts, limits, where a strategy can run and why not, and the table for a server
// that does not know the endpoint.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../fixtures/timeframes/timeframes.json';
import {
  featureLimit, featureTimeframes, getTimeframes, isIntraday, isLongerTimeframe, isTimeframe, readsEarlierBars, setTimeframes,
  shortestTimeframe, startTimeframes, timeframeCodes, timeframeLabel, timeframesText,
} from '../../api/timeframes';
import { closedPeriodWidens, runProblemText, runTimeframesOf, valueTimeframeCodes, valueTimeframes, whereCanRun } from '../../utils/whereCanRun';
import { setIndicatorCatalog } from '../../api/indicatorCatalog';
import TimeframeSelect from '../../components/common/TimeframeSelect';
import StrategyConstructorPanel from '../../components/strategyConstructor/StrategyConstructorPanel';
import RunsOnLine from '../../components/strategyConstructor/RunsOnLine';
import { watchBlockReason } from '../../components/watch/format';
import { formatTradeTime } from '../../utils/formatters';

const op = (kind, tf = 'RUN', offset = 0, more = {}) => ({ kind, tf, offset, n: null, value: '', ...more });
const num = { kind: 'CONST', value: 1 };
const cmp = (left, right = num, more = {}) => ({ type: 'COMPARE', left, op: 'GT', right, ...more });
const channel = (tf) => ({ type: 'CHANNEL_METRIC', tf, level: 0, metric: 'POSITION' });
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
afterEach(() => { setTimeframes(null); vi.unstubAllGlobals(); vi.useRealTimers(); });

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
    expect(readsEarlierBars('HOUR')).toBe(true);
  });

  it('T1 / T2: a correlation of Day on an intraday run needs Bars back −1; of Run TF it stays on Day and longer', () => {
    expect(runs(cmp(op('CORR', 'DAY', 0)))).toEqual(['DAY']);
    expect(runs(cmp(op('CORR', 'DAY', -1)))).toEqual(['MIN5', 'HOUR', 'DAY']);
    expect(runs(cmp(op('CORR', 'RUN', -1)))).toEqual(['DAY', 'WEEK', 'MONTH']);
    expect(valueTimeframeCodes('CORR')).toEqual(['RUN', 'DAY', 'WEEK', 'MONTH']);
  });

  it('T3 to T6: position, events, Levels', () => {
    const atEntry = (x) => op('AT_ENTRY', 'RUN', 0, { x });
    expect(runs(cmp(op('CLOSE'), atEntry(op('LOW', 'WEEK', 0))))).toEqual(['WEEK']);
    expect(runs(cmp(op('CLOSE'), atEntry(op('LOW', 'MONTH', -1))))).toEqual(DAY_WEEK);
    expect(runs(event)).toEqual(DAY_WEEK);
    expect(runs({ type: 'WITHIN', bars: 3, of: cmp(op('CLOSE', 'WEEK')) })).toEqual(DAY_WEEK);
    expect(runs(cmp(op('CLOSE'), op('AT_LAST', 'RUN', 0, { x: op('HIGH'), a: channel('DAY') })))).toEqual(['DAY']);
    expect([closedPeriodWidens('WEEK'), closedPeriodWidens('MONTH'), closedPeriodWidens('DAY'), closedPeriodWidens('RUN')]).toEqual([true, true, false, false]);
    // sticky support stays a Levels value when the position rule is gone
    setTimeframes({ ...fixture, rules: fixture.rules.filter((r) => r.id !== 'T4') });
    expect(runs(cmp(op('CLOSE'), atEntry(op('LOW'))))).toEqual(ALL);
    expect(runs(cmp(op('CLOSE'), op('STICKY_SINCE_ENTRY')))).toEqual(DAY_WEEK);
  });

  it('names every cause of every excluded timeframe', () => {
    const rules = [
      { id: 1, conditions: [{ condition: channel('RUN') }, { condition: cmp(op('CLOSE', 'DAY')) }] },
      { id: null, filterLinks: [{ filterId: 7, name: 'Dips' }], conditions: [{ condition: channel('RUN') }, { fromFilter: 7, condition: cmp(op('CLOSE', 'WEEK')) }] },
      { id: 5, conditions: [{ id: 9, condition: cmp(op('CLOSE'), op('TRAIL_ATR_SINCE_ENTRY', 'RUN', 0, { x: op('CLOSE') })) }] },
    ];
    const { allowed, causes } = whereCanRun(rules);
    expect(allowed).toEqual(['DAY']);
    expect(causes.map((c) => [c.timeframes, c.text])).toEqual([
      [['WEEK', 'MONTH'], 'R1, condition 2 reads Day. A strategy can read its own timeframe or a longer one.'],
      [['MONTH'], 'new rule 2, condition 1 of filter «Dips» reads Week. A strategy can read its own timeframe or a longer one.'],
      [['MIN5', 'HOUR', 'MONTH'], 'R5, condition 1 (Trailing ATR stop): not available yet on this timeframe.'],
    ]);
    expect(causes[2]).toMatchObject({ ruleId: 5, conditionId: 9, filterName: null });
    const html = renderToStaticMarkup(createElement(RunsOnLine, { rules, testId: 'r' }));
    expect(html).toContain('Why not 5 Min, Hour, Week, Month?');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('r-causes');
  });

  it('no timeframe left: the causes are open; no limit: no question', () => {
    const none = renderToStaticMarkup(createElement(RunsOnLine, { rules: rule(event, cmp(op('CLOSE', 'HOUR'))), testId: 'r' }));
    expect(none).toContain('Runs on no timeframe.');
    expect(none).toContain('r-causes');
    const any = renderToStaticMarkup(createElement(RunsOnLine, { rules: rule(channel('RUN')), testId: 'r' }));
    expect(any).toContain('Runs on any timeframe.');
    expect(any).not.toContain('Why not');
  });

  it('the line under Time Frame', () => {
    const a = { name: 'A', rules: rule(cmp(op('CLOSE', 'DAY'))) };
    const b = { name: 'B', rules: rule(event) };
    const c = { name: 'C', rules: rule(cmp(op('CLOSE', 'HOUR'))) };
    expect(runProblemText([b], 'HOUR')).toBe('B does not run on Hour: R1, condition 1 (Levels): not available yet on this timeframe. It runs on Day and Week.');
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
    expect(h).toContain('5 Min, Hour: hourly bars of different tickers do not start at the same minute. Pick Day, Week or Month.');
    const id = /aria-describedby="([^"]+)"/.exec(h)[1];
    expect(h).toContain(`id="${id}"`);
    expect(html('DAY', valueTimeframes('SMA'))).not.toContain('s-why');
  });

  it('a stored timeframe that is not possible any more stays chosen, enabled and amber', () => {
    const h = html('HOUR', valueTimeframes('CORR'));
    expect(h).toContain('<option value="HOUR" selected="">Hour (not available)');
    expect(h).toContain('text-amber-700">Hour is not available here: hourly bars');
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

describe('a server without the endpoint', () => {
  // verbatim from before api/timeframes.js (constructedFormat.runTfsOf), without the indicators' own limits inside operands
  const legacy = (conditions) => {
    let anyDay = false; let anyWeek = false; let runOffset = false; let staged = false; let posAllowed = null;
    const xRunTfs = (x) => {
      if (!x || x.tf == null || x.tf === 'RUN') return null;
      const back = (Number(x.offset) || 0) !== 0;
      if (x.tf === 'DAY') return ['DAY'];
      if (x.tf === 'WEEK') return back ? ['DAY', 'WEEK'] : ['WEEK'];
      return back ? ['DAY', 'WEEK'] : [];
    };
    const walkOp = (o) => {
      if (!o || o.kind === 'CONST') return;
      if (o.kind === 'AT_ENTRY') {
        staged = true;
        const allowed = xRunTfs(o.x);
        if (allowed) posAllowed = posAllowed ? posAllowed.filter((tf) => allowed.includes(tf)) : allowed;
        if (o.x?.tf !== 'MONTH') walkOp(o.x);
        return;
      }
      if (o.kind === 'AT_LAST') { staged = true; walkOp(o.x); walkCond(o.a); return; }
      if (o.tf === 'RUN') { if ((Number(o.offset) || 0) !== 0) runOffset = true; } else if (o.tf === 'DAY') anyDay = true; else if (o.tf === 'WEEK') anyWeek = true;
    };
    const walkCond = (c) => {
      if (!c) return;
      if (c.type === 'CHANNEL_METRIC') { if (c.tf === 'DAY') anyDay = true; else anyWeek = true; return; }
      if (c.type === 'LEVEL_EVENT') { staged = true; return; }
      if (c.type === 'WITHIN') { staged = true; walkCond(c.of); return; }
      [c.left, c.right, c.margin?.of].forEach(walkOp);
    };
    conditions.forEach(walkCond);
    let out = anyDay ? ['DAY'] : anyWeek || runOffset || staged ? DAY_WEEK : ALL;
    if (posAllowed) out = out.filter((tf) => posAllowed.includes(tf));
    const kinds = conditions.flatMap((c) => [c.left, c.right, c.margin?.of]).map((o) => o?.kind);
    const kindRuns = { ATR: ALL.slice(1), CORR: DAY_WEEK, CH_LINE: DAY_WEEK };
    return out.filter((tf) => kinds.every((k) => !kindRuns[k] || kindRuns[k].includes(tf)));
  };

  it('allows exactly what it allowed: every pair of conditions', () => {
    setTimeframes(null);
    expect(getTimeframes().fromServer).toBe(false);
    const values = ['CLOSE', 'SMA', 'ATR', 'CORR', 'CH_LINE'].flatMap((k) => ['RUN', 'DAY', 'WEEK'].flatMap((tf) => [0, -1].map((o) => op(k, tf, o))));
    const xs = ['RUN', 'DAY', 'WEEK', 'MONTH'].flatMap((tf) => [0, -1].map((o) => op('AT_ENTRY', 'RUN', 0, { x: op('LOW', tf, o) })));
    const all = [
      ...values.map((v) => cmp(v)), ...values.map((v) => cmp(op('CLOSE'), op('SMA'), { margin: { sign: 'PLUS', k: 1, of: v } })), ...xs.map((x) => cmp(op('CLOSE'), x)),
      channel('RUN'), channel('DAY'), channel('WEEK'), event, { type: 'WITHIN', bars: 2, of: event }, { type: 'WITHIN', bars: 2, of: cmp(op('CLOSE', 'WEEK')) },
      cmp(op('CLOSE'), op('AT_LAST', 'RUN', 0, { x: op('HIGH', 'DAY'), a: event })),
    ];
    let n = 0;
    all.forEach((a) => all.forEach((b) => {
      expect(runs(a, b), JSON.stringify([a, b])).toEqual(legacy([a, b]));
      n += 1;
    }));
    expect(n).toBeGreaterThan(5000);
  });

  it('the selects list only what is possible, as before; screener and watches: Day and Week', () => {
    setTimeframes(null);
    const h = renderToStaticMarkup(createElement(TimeframeSelect, { value: 'DAY', options: valueTimeframes('CLOSE'), onChange: () => {}, testId: 's' }));
    expect(h.match(/<option/g)).toHaveLength(3);
    expect(h).not.toContain('s-why');
    expect(valueTimeframeCodes('CLOSE', { strategy: false })).toEqual(DAY_WEEK);
    expect(featureTimeframes('WATCH')).toEqual(DAY_WEEK);
    expect([readsEarlierBars('HOUR'), readsEarlierBars('DAY')]).toEqual([false, true]);
  });

  it('404 is definite; a server that is starting is asked again', async () => {
    setTimeframes(null);
    vi.useFakeTimers();
    const answer = (status, body) => ({ ok: status === 200, status, statusText: '', json: async () => body, text: async () => JSON.stringify(body) });
    const fetchMock = vi.fn().mockResolvedValueOnce(answer(500, null)).mockResolvedValueOnce(answer(200, fixture));
    vi.stubGlobal('fetch', fetchMock);
    const stop = startTimeframes({ retryMs: 100 });
    await vi.advanceTimersByTimeAsync(50);
    expect(getTimeframes().fromServer).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(getTimeframes().fromServer).toBe(true);
    stop();
    setTimeframes(null);
    fetchMock.mockReset().mockResolvedValue(answer(404, { error: 'Not Found' }));
    startTimeframes({ retryMs: 100 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getTimeframes().fromServer).toBe(false);
  });
});
