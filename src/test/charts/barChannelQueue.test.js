// The answers of the selected bar without piling up slow work (utils/barChannelQueue.js), and the texts of the panel.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { createBarChannelQueue, SLOW_MS, waitingText } from '../../utils/barChannelQueue';
import BarDecisionPanel from '../../components/charts/BarDecisionPanel';
import { TradeChannelSections } from '../../components/charts/ChartTooltip';

let time;
let calls;
let queue;
const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });
const request = (bar, sourceKey = 's') => ({ key: `${sourceKey}|${bar}`, sourceKey, source: { id: sourceKey } });

beforeEach(() => {
  time = 0;
  calls = [];
  queue = createBarChannelQueue({
    now: () => time,
    onChange: () => {},
    load: (r, signal) => new Promise((resolve, reject) => { calls.push({ key: r.key, signal, resolve, reject }); }),
  });
});

describe('selected bar', () => {
  it('loads, answers from the cache, asks a failed bar again', async () => {
    const [a, b] = [request('a'), request('b')];
    queue.select([a]);
    expect(queue.resultOf(a)).toMatchObject({ loading: true, startedAt: 0 });
    calls[0].resolve({ source: a.source, entries: [] });
    await flush();
    expect(queue.resultOf(a)).toMatchObject({ entries: [] });
    queue.select([b]);
    calls[1].reject(new Error('down'));
    await flush();
    expect(queue.resultOf(b)).toMatchObject({ error: 'down' });
    queue.select([a]);
    queue.select([b]);
    expect(calls.map((c) => c.key)).toEqual(['s|a', 's|b', 's|b']);
  });

  it('another bar abandons the one that loads; its late answer shows nowhere', async () => {
    const [a, b] = [request('a'), request('b')];
    queue.select([a]);
    queue.select([b]);
    expect(calls[0].signal.aborted).toBe(true);
    calls[0].resolve({ source: a.source, entries: ['late'] });
    await flush();
    expect(queue.resultOf(a).idle).toBe(true);
    expect(queue.resultOf(b).loading).toBe(true);
  });

  it('after a slow answer the next bars wait for a click', async () => {
    const [a, b] = [request('a'), request('b')];
    queue.select([a, request('a', 'quick')]);
    calls[1].resolve({ entries: [] });
    await flush();
    time = SLOW_MS;
    calls[0].resolve({ entries: [] });
    await flush();
    queue.select([b, request('b', 'quick')]);
    expect(queue.resultOf(b).idle).toBe(true);
    expect(calls.map((c) => c.key)).toEqual(['s|a', 'quick|a', 'quick|b']);
    queue.ask(b.key);
    expect(queue.resultOf(b).loading).toBe(true);
  });

  it('"Stop waiting" gives up; asking again starts anew', () => {
    const a = request('a');
    queue.select([a]);
    queue.cancel(a.key);
    expect(calls[0].signal.aborted).toBe(true);
    expect(queue.resultOf(a).idle).toBe(true);
    queue.ask(a.key);
    expect(calls).toHaveLength(2);
  });
});

describe('texts', () => {
  it('waiting time', () => {
    expect([waitingText(12400), waitingText(75000), waitingText(-5)]).toEqual(['12 s', '1 min 15 s', '0 s']);
  });

  const source = { barSet: 'CONSTRUCTED', timeFrame: 'HOUR', channelTimeFrame: 'DAY', label: 'S' };
  const panel = (result) => renderToStaticMarkup(createElement(BarDecisionPanel, {
    title: 't', reasons: [], tradeChannels: [], recorded: [], sources: [{ source, key: 'k', ...result }], checklist: null, runTimeFrame: 'HOUR',
    onClear: () => {}, onAskChannel: () => {}, onCancelChannel: () => {},
  }));

  it('the panel: loading with a way out, a click for a slow channel, the day before as the last known', () => {
    expect(panel({ loading: true, startedAt: Date.now() })).toContain('Stop waiting');
    const slow = panel({ loading: true, startedAt: Date.now() - 90000 });
    expect(slow).toContain('1 min 30 s');
    expect(slow).toContain('this can take several minutes');
    expect(panel({ idle: true })).toContain('Day channel as of the day before: <button');
    expect(panel({ idle: true })).toContain('Show the channel of this bar');
    expect(panel({ error: 'x' })).toContain('Try again');
    expect(panel({ entries: [], asOf: '2026-12-22T09:00:00' })).toContain('as known after the close of the day of 2026-12-22');
  });

  it('a trade channel longer than the run reads the period so far', () => {
    const line = [{ date: '2026-12-01T09:00:00', price: 1 }, { date: '2026-12-22T10:30:00', price: 2 }];
    const tc = {
      side: 'ENTRY', signalType: 'LongOpen', channelTf: 'DAY', asOfPreviousPeriod: true, depth: 0, upper: line, lower: line,
      startDate: '2026-12-01T09:00:00', values: [{ rule: 'R1', displayText: 'Position 0.2 ≤ 0.25', provisional: true }],
    };
    const html = (over) => renderToStaticMarkup(createElement(TradeChannelSections, { tradeChannels: [{ ...tc, ...over }] }));
    expect(html()).toContain('Day channel as of the day before · current channel');
    expect(html()).toContain('(day so far)');
    expect(html()).toContain('started 2026-12-01<');
    const own = html({ channelTf: 'HOUR', asOfPreviousPeriod: undefined, startDate: '2026-12-01T10:30:00' });
    expect(own).toContain('Hour channel · current channel');
    expect(own).toContain('(bar not closed yet)');
    expect(own).toContain('started 2026-12-01 10:30');
  });
});
