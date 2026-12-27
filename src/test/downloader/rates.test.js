// "Rates" block of the Downloader (screener logs/agents/designer_yield_2y_v1.md §6,
// architect_yield_2y_v1.md §6.4): every row state, the requests and the polling. Answers are mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fetchRates, loadRates, pauseRateHistory, resumeRateHistory, setRussianRates } from '../../api/ratesApi';
import { RatesView } from '../../components/downloader/RatesPanel';
import {
  createRatesFlow, HISTORY_POLL_MS, IDLE_POLL_MS, INITIAL_RATES_STATE, LOADING_POLL_MS, rateHistory, rateStatus, RETRY_MS,
} from '../../components/downloader/ratesState';
import RATES from '../fixtures/rates/rates.json';

const [US2Y, , RU2Y, RU_KEY] = RATES.series;
const withSeries = (...series) => ({ ...RATES, series });
const noop = () => {};
const html = (state) => renderToStaticMarkup(createElement(RatesView, {
  state: { ...INITIAL_RATES_STATE, phase: 'READY', ...state }, onLoad: noop, onPause: noop, onResume: noop, onRussian: noop,
}));
const text = (state) => html(state).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('RatesView', () => {
  it('up to date and history in progress, sources and their notice', () => {
    const t = text({ rates: RATES });
    expect(t).toContain('|US 2Y yield|conditions, chart|4.85 % |2026-12-24|2026-12-27 10:02 ET|up to date|');
    expect(t).toContain('|Russia 2Y yield (OFZ)|shown here only|14.12 % |2026-12-26|2026-12-27 10:02 MSK|loading history|');
    expect(t).toContain('|1,240 of about 3,270 days, back to 2022-01-14 · runs in the background · about 2 h left|Pause|');
    expect(t).toContain('Sources: US Department of the Treasury · Federal Reserve Bank of New York · Moscow Exchange · Bank of Russia|TEST NOTICE');
    expect(t).not.toContain('Try again');
    expect(html({ rates: RATES })).toContain('checked=""');
  });

  it('paused history has Continue', () => {
    const s = { ...RU2Y, status: 'PAUSED', history: { ...RU2Y.history, state: 'PAUSED' } };
    const t = text({ rates: withSeries(s) });
    expect(t).toContain('|paused|');
    expect(t).toContain('|paused at 1,240 of about 3,270 days, back to 2022-01-14|Continue|');
  });

  it('Try again only on a failed or refused row', () => {
    const t = text({ rates: withSeries(US2Y, { ...RU_KEY, status: 'FAILED' }) });
    expect(t.match(/Try again/g)).toHaveLength(1);
  });

  it('never loaded: no value, no check', () => {
    const s = { ...US2Y, status: 'NEVER_LOADED', lastValue: null, lastValueDate: null, lastCheckAt: null };
    expect(text({ rates: withSeries(s) })).toContain('|conditions, chart|—|—|not loaded yet|');
  });

  it('Russian series off: unticked, rows stay without a retry or a history line', () => {
    const off = [RU2Y, RU_KEY].map((s) => ({ ...s, enabled: false, status: 'OFF' }));
    const state = { rates: { ...withSeries(US2Y, ...off), russianEnabled: false } };
    const t = text(state);
    expect(t.match(/\|off\|Stored values are kept\./g)).toHaveLength(2);
    expect(t).not.toContain('Pause');
    expect(html(state)).not.toContain('checked=""');
  });

  it('the value and check of a switched-off series are muted, those of a current one are not', () => {
    const mutedCells = (s) => html({ rates: withSeries(s) }).match(/<td class="[^"]*tabular-nums text-gray-500">/g) ?? [];
    expect(mutedCells({ ...RU_KEY, enabled: false, status: 'OFF' })).toHaveLength(2);
    expect(mutedCells(RU_KEY)).toHaveLength(0);
  });

  it('nothing on a backend without rates; an unreachable one keeps the last state', () => {
    expect(html({ phase: 'UNAVAILABLE' })).toBe('');
    expect(text({ phase: 'LOADING' })).toContain('Loading…');
    const t = text({ rates: RATES, pollError: 'down' });
    expect(t).toContain('retrying… (down)');
    expect(t).toContain('4.85 %');
  });
});

describe('rateStatus', () => {
  const detail = (patch, s = US2Y) => rateStatus({ ...s, ...patch }).detail;

  it('not published yet', () => {
    expect(detail({ status: 'NOT_PUBLISHED', expectedDate: '2026-12-24', publicationHint: 'usually by 18:00 New York' }))
      .toBe('2026-12-24 is not published yet (usually by 18:00 New York)');
  });

  it('behind, with and without a known missing day', () => {
    expect(detail({ status: 'BEHIND', expectedDate: '2026-12-23' })).toBe('value of 2026-12-23 is missing');
    expect(detail({ status: 'BEHIND' }, RU2Y)).toBe('no value after 2026-12-26');
  });

  it('failed: cause, time, next try; a chart-only series says runs are not affected', () => {
    const failed = { status: 'FAILED', error: 'Moscow Exchange did not answer', lastCheckAt: '2026-12-27T19:05:00', nextTryAt: '2026-12-27T20:05:00' };
    expect(detail(failed, RU2Y)).toBe('Moscow Exchange did not answer (2026-12-27 19:05 MSK). Stored values are kept; next try at 20:05. Runs are not affected.');
    expect(detail({ ...failed, nextTryAt: '2026-12-28T00:05:00' })).toBe('Moscow Exchange did not answer (2026-12-27 19:05 ET). Stored values are kept; next try at 2026-12-28 00:05.');
    expect(detail({ status: 'FAILED', lastCheckAt: null })).toBe('US Department of the Treasury did not answer. Stored values are kept.');
  });

  it('value refused', () => {
    expect(detail({ status: 'REFUSED', error: 'The source sent a value that cannot be right (−73 %)' }))
      .toBe('The source sent a value that cannot be right (−73 %). It was not stored.');
  });

  it('loading and a status this version does not know', () => {
    expect(rateStatus({ ...US2Y, status: 'LOADING' })).toMatchObject({ label: 'loading', detail: null, canRetry: false });
    expect(rateStatus({ ...US2Y, status: 'NEW_ONE' })).toMatchObject({ label: 'new one', canRetry: false });
  });
});

describe('rateHistory', () => {
  const h = (patch) => rateHistory({ ...RU2Y, history: { ...RU2Y.history, ...patch } });

  it('no time left before the server knows the speed', () => {
    expect(h({ perMinute: undefined }).text).not.toContain('left');
    expect(h({ perMinute: 100 }).text).toContain('about 20 min left');
  });

  it('runs in the background also while new values load, not when paused', () => {
    const loading = { ...RU2Y, status: 'LOADING' };
    expect(rateHistory(loading).text).toContain('runs in the background');
    expect(rateHistory({ ...loading, history: { ...RU2Y.history, state: 'PAUSED' } }).text).not.toContain('background');
  });

  it('names skipped days only when there are some', () => {
    expect(h({ skipped: 3 }).text).toContain(' · 3 days skipped · ');
    expect(h({ skipped: 1, state: 'PAUSED' }).text).toMatch(/ · 1 day skipped$/);
    expect(h({ skipped: 0 }).text).not.toContain('skipped');
    expect(h({}).text).not.toContain('skipped');
  });

  it('no line when done, not started, or without a history', () => {
    expect(h({ state: 'DONE' })).toBeNull();
    expect(h({ state: 'NONE' })).toBeNull();
    expect(rateHistory(US2Y)).toBeNull();
  });
});

describe('ratesApi', () => {
  const stub = (status, body) => {
    const f = vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', f);
    return f;
  };

  it('sends the contract requests', async () => {
    const f = stub(202);
    await loadRates();
    await loadRates(['RU2Y']);
    await pauseRateHistory('RU2Y');
    await resumeRateHistory('RU2Y');
    await setRussianRates(false);
    expect(f.mock.calls.map(([url, o]) => [o.method, url, o.body])).toEqual([
      ['POST', '/api/rates/load', '{}'],
      ['POST', '/api/rates/load', '{"series":["RU2Y"]}'],
      ['POST', '/api/rates/RU2Y/history/pause', undefined],
      ['POST', '/api/rates/RU2Y/history/resume', undefined],
      ['PUT', '/api/rates/russian', '{"enabled":false}'],
    ]);
  });

  it('reads the state; another answer is null; 404 carries its status', async () => {
    stub(200, RATES);
    expect(await fetchRates()).toEqual(RATES);
    stub(200, { hello: 1 });
    expect(await fetchRates()).toBeNull();
    stub(404, { error: 'Not Found' });
    await expect(fetchRates()).rejects.toMatchObject({ status: 404 });
  });
});

describe('createRatesFlow', () => {
  const httpErr = (status, detail = null) => Object.assign(new Error(detail || `HTTP ${status}`), { status, detail });
  let state;
  let api;
  let flow;
  const create = (fetcher) => {
    state = INITIAL_RATES_STATE;
    api = { fetchRates: vi.fn(fetcher) };
    flow = createRatesFlow(api, (patch) => { state = { ...state, ...patch }; });
  };
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { flow.stop(); });

  it.each([
    ['nothing loads', withSeries(US2Y), IDLE_POLL_MS],
    ['history runs', RATES, HISTORY_POLL_MS],
    ['a series loads', withSeries({ ...US2Y, status: 'LOADING' }), LOADING_POLL_MS],
  ])('polls at the pace of the state: %s', async (_, rates, delay) => {
    create(async () => rates);
    await flow.start();
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(api.fetchRates).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.fetchRates).toHaveBeenCalledTimes(2);
  });

  it('404: unavailable, never asked again', async () => {
    create(async () => { throw httpErr(404); });
    await flow.start();
    expect(state.phase).toBe('UNAVAILABLE');
    await vi.advanceTimersByTimeAsync(10 * IDLE_POLL_MS);
    expect(api.fetchRates).toHaveBeenCalledTimes(1);
  });

  it('another failure is retried and forgotten when it works again', async () => {
    let up = false;
    create(async () => { if (!up) throw httpErr(502); return RATES; });
    await flow.start();
    expect(state).toMatchObject({ phase: 'LOADING', pollError: 'HTTP 502' });
    up = true;
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(state).toMatchObject({ phase: 'READY', pollError: null, rates: RATES });
  });

  it('a click: busy, the new state at once, then faster polling for a moment', async () => {
    create(async () => withSeries(US2Y));
    await flow.start();
    const done = flow.run(async () => {});
    expect(state.busy).toBe(true);
    await done;
    expect(state.busy).toBe(false);
    expect(api.fetchRates).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(LOADING_POLL_MS);
    expect(api.fetchRates).toHaveBeenCalledTimes(3);
  });

  it('409 is a notice, any other failure of a click is an error; both leave the buttons usable', async () => {
    create(async () => RATES);
    await flow.run(async () => { throw httpErr(409); });
    expect(state).toMatchObject({ busy: false, actionError: null, notice: 'These rates are being loaded already.' });
    await flow.run(async () => { throw httpErr(500, 'boom'); });
    expect(state).toMatchObject({ busy: false, actionError: 'boom', notice: null });
  });

  it('an answer older than the last click is dropped, and nothing happens after stop', async () => {
    const answers = [];
    create(() => new Promise((resolve) => { answers.push(resolve); }));
    const first = flow.start();
    const click = flow.run(async () => {});
    await vi.advanceTimersByTimeAsync(0);
    answers[1](RATES);
    await click;
    answers[0](withSeries());
    await first;
    expect(state.rates).toBe(RATES);
    flow.stop();
    await vi.advanceTimersByTimeAsync(10 * IDLE_POLL_MS);
    expect(api.fetchRates).toHaveBeenCalledTimes(2);
  });
});
