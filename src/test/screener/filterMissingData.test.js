// Missing prices of a filter's result (screener logs/agents/architect_filter_missing_data_v1.md §4, §5,
// contract_filter_missing_data.md): the notice in every state, the download, the one automatic rerun.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getDataStatus, downloadMissingPrices, normalizeDataStatus } from '../../api/screenerApi';
import {
  createFilterDataFlow, INITIAL_FLOW_STATE, isLatestRun, mayRerunFilter, previewInputKey, shortDay,
} from '../../components/universeScreener/useFilterData';
import { DataStatusView } from '../../components/universeScreener/DataStatusBanner';
import RunResults from '../../components/universeScreener/RunResults';

const YEAR = new Date().getFullYear();
const day = (md) => `${YEAR}-${md}`;
const status = (patch = {}) => normalizeDataStatus({
  expectedDay: day('12-11'), basisDay: day('12-11'), checked: 206, notEvaluated: 0,
  behind: { count: 0, lastDay: null, sample: [] }, historyPending: 0, noNewer: { count: 0, sample: [] }, other: [], rerun: false, ...patch,
});
const NONE = status();
const LOADED = status({ basisDay: day('12-10'), rerun: true });
const MANY = status({ basisDay: day('12-10'), notEvaluated: 202, behind: { count: 206, lastDay: day('12-09'), sample: ['A', 'AA'] } });
const FEW = status({ behind: { count: 2, lastDay: day('12-10'), sample: ['IWF', 'SCHW'] } });
const httpErr = (code, extra = {}) => Object.assign(new Error(`HTTP ${code}`), { status: code, detail: null, jobId: null }, extra);
const job = (st, done, failed = 0, tickers = 206) => ({ jobId: 'J', status: st, totals: { tickers, done, failed } });

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const text = (state, props = {}) => renderToStaticMarkup(createElement(DataStatusView, {
  state: { ...INITIAL_FLOW_STATE, phase: 'READY', ...state }, members: 206, kind: 'run', onDownload: () => {}, onRerun: () => {}, ...props,
})).replace(/<!-- -->/g, '');

describe('DataStatusView', () => {
  it('nothing while checking, with nothing missing or without the endpoint', () => {
    expect(text({ phase: 'CHECKING' })).toBe('');
    expect(text({ status: NONE })).toBe('');
    expect(text({ status: null })).toBe('');
  });

  it('many behind: a block with N of M, the days, what unchecked means and the button', () => {
    const t = text({ status: MANY });
    expect(t).toContain('Prices are missing for 206 of 206 tickers');
    expect(t).toContain('Most end on Dec 9; the last closed session is Dec 11.');
    expect(t).toContain('202 of 206 tickers were not checked. They did not fail the filter.');
    expect(t).toContain('data-status-download');
    expect(t).toContain('half an hour');
    expect(t).toContain('border-amber-300 bg-amber-50');
  });

  it('a few behind: one line with the tickers', () => {
    const t = text({ status: FEW });
    expect(t).toContain('Prices of 2 of 206 tickers end before Dec 11 (IWF, SCHW).');
    expect(t).toContain('data-status-download');
    expect(t).not.toContain('half an hour');
    expect(t).not.toContain('not checked');
  });

  it('10 % is the limit between the line and the block', () => {
    const at = (n) => text({ status: status({ checked: 100, behind: { count: n, lastDay: day('12-10'), sample: [] } }) });
    expect(at(9)).not.toContain('half an hour');
    expect(at(10)).toContain('half an hour');
  });

  it('history pending alone offers the download too', () => {
    const t = text({ status: status({ historyPending: 1 }) });
    expect(t).toContain('1 of 206 tickers has no price history yet.');
    expect(t).not.toContain('end before');
    expect(t).toContain('data-status-download');
  });

  it('everything evaluated on an old day', () => {
    const t = text({ status: { ...MANY, notEvaluated: 0 } });
    expect(t).toContain('These results use prices up to Dec 10.');
    expect(t).toContain('The last closed session is Dec 11. Prices are missing for 206 of 206 tickers.');
    expect(t).not.toContain('not checked');
  });

  it('loaded since: Run again / Preview again, no download', () => {
    expect(text({ status: LOADED })).toContain('Prices are loaded now.');
    expect(text({ status: LOADED })).toContain('>Run again<');
    expect(text({ status: LOADED }, { kind: 'preview' })).toContain('>Preview again<');
    expect(text({ status: LOADED })).not.toContain('data-status-download');
  });

  it('a download cannot help: the reason, no button', () => {
    const t = text({ status: status({ noNewer: { count: 7, sample: ['A', 'B', 'C', 'D', 'E'] }, other: [{ reason: 'DATA_GAP', count: 30 }] }) });
    expect(t).toContain('7 of 206 tickers have no newer prices at the source (halted or delisted?): A, B, C, D, E and 2 more.');
    expect(t).toContain('30 of 206 tickers were not checked: data gap (30).');
    expect(t).toContain('A download does not fix this; see the reason in the table.');
    expect(t).not.toContain('<button');
    expect(text({ status: status({ other: [{ reason: 'DATA_GAP', count: 5 }] }) })).toBe('');
  });

  it('running, waiting, rerunning', () => {
    const running = text({ phase: 'RUNNING', auto: true, status: MANY, progress: { done: 84, total: 206 } });
    expect(running).toContain('Downloading prices: 84 of 206 tickers');
    expect(running).toContain('aria-valuenow="41"');
    expect(running).toContain('The filter runs again when it finishes.');
    expect(running).not.toContain('<button');
    expect(text({ phase: 'RUNNING', auto: false, status: MANY })).toContain('When it finishes, run the filter again here.');
    const waiting = text({ phase: 'WAITING', status: MANY, progress: { done: 12, total: 40 } });
    expect(waiting).toContain('Another download is running (12 of 40). Yours starts after it if it is still needed.');
    expect(text({ phase: 'RERUNNING', status: MANY })).toContain('The filter is running again');
  });

  it('finished with failures: the counts, Run again and the download for the rest', () => {
    const t = text({ status: FEW, finished: { done: 204, failed: 2, total: 206 } });
    expect(t).toContain('204 of 206 tickers loaded, 2 of 206 failed.');
    expect(t).toContain('data-status-rerun');
    expect(t).toContain('data-status-download');
  });

  it('a server error is said, the button stays', () => {
    const t = text({ status: MANY, error: 'The download did not start: boom' });
    expect(t).toContain('The download did not start: boom');
    expect(t).toContain('data-status-download');
    expect(text({ status: null, error: 'Could not check' })).toContain('Could not check');
  });

  it('shortDay names the year only when it is another one', () => {
    expect(shortDay('2026-12-09', 2026)).toBe('Dec 9');
    expect(shortDay('2025-12-09', 2026)).toBe('Dec 9, 2025');
    expect(shortDay(null)).toBe('—');
  });
});

/** A flow over scripted answers; a thrown Error in a list is a rejection. */
const setup = ({ statuses = [], posts = [], jobs = [], canRerun = () => true, kind = 'run', onRerun = vi.fn(async () => {}) } = {}) => {
  const next = (list, what) => {
    if (!list.length) throw new Error(`unexpected ${what}`);
    const v = list.shift();
    if (v instanceof Error) throw v;
    return typeof v === 'function' ? v() : v;
  };
  const api = {
    getDataStatus: vi.fn(async () => next(statuses, 'status')),
    downloadMissingPrices: vi.fn(async () => next(posts, 'post')),
    waitForDownloadJob: vi.fn(async (id, { onUpdate }) => {
      const j = await next(jobs, 'job');
      onUpdate(j);
      return j;
    }),
  };
  const states = [];
  const flow = createFilterDataFlow({ source: { kind, id: 19 }, onChange: (s) => states.push(s), onRerun, canRerun, api });
  return { flow, api, states, onRerun, last: () => states[states.length - 1], phases: () => states.map((s) => s.phase) };
};

describe('createFilterDataFlow', () => {
  it('a check never starts a download', async () => {
    const f = setup({ statuses: [MANY] });
    await f.flow.check();
    expect(f.last()).toMatchObject({ phase: 'READY', status: MANY, error: null });
    expect(f.api.downloadMissingPrices).not.toHaveBeenCalled();
    expect(f.onRerun).not.toHaveBeenCalled();
  });

  it('404 (an older backend) and 409 (not finished) are silent; another failure is said', async () => {
    for (const code of [404, 409]) {
      const f = setup({ statuses: [httpErr(code)] });
      await f.flow.check();
      expect(f.last()).toMatchObject({ phase: 'READY', status: null, error: null });
    }
    const f = setup({ statuses: [httpErr(500, { detail: 'boom' })] });
    await f.flow.check();
    expect(f.last().error).toBe('Could not check whether prices are missing: boom');
  });

  it('click → our job → one rerun, also when some tickers failed', async () => {
    for (const failed of [0, 3]) {
      const f = setup({ statuses: [MANY], posts: [{ jobId: 'J', tickers: 206 }], jobs: [job('DONE', 206 - failed, failed)] });
      await f.flow.check();
      await f.flow.download();
      expect(f.phases()).toContain('RUNNING');
      expect(f.states.find((s) => s.phase === 'RUNNING')).toMatchObject({ auto: true, progress: { done: 0, total: 206 } });
      expect(f.onRerun).toHaveBeenCalledTimes(1);
    }
  });

  it('a double click starts one job', async () => {
    const f = setup({ statuses: [MANY], posts: [{ jobId: 'J', tickers: 206 }], jobs: [job('DONE', 206)] });
    await f.flow.check();
    await Promise.all([f.flow.download(), f.flow.download()]);
    expect(f.api.downloadMissingPrices).toHaveBeenCalledTimes(1);
    expect(f.onRerun).toHaveBeenCalledTimes(1);
  });

  it('the draft was edited (or the filter / page changed): no rerun, the button instead', async () => {
    const f = setup({ statuses: [MANY, LOADED], posts: [{ jobId: 'J', tickers: 206 }], jobs: [job('DONE', 204, 2)], canRerun: () => false });
    await f.flow.check();
    await f.flow.download();
    expect(f.onRerun).not.toHaveBeenCalled();
    expect(f.last()).toMatchObject({ phase: 'READY', status: LOADED, finished: { done: 204, failed: 2, total: 206 } });
    await f.flow.rerun();
    expect(f.onRerun).toHaveBeenCalledTimes(1);
  });

  it('a cancelled or failed job: no rerun, a message, the status again', async () => {
    for (const [st, msg] of [['CANCELLED', 'The download was cancelled.'], ['FAILED', 'The download failed. See the Downloader tab.']]) {
      const f = setup({ statuses: [MANY, FEW], posts: [{ jobId: 'J', tickers: 206 }], jobs: [job(st, 10)] });
      await f.flow.check();
      await f.flow.download();
      expect(f.onRerun).not.toHaveBeenCalled();
      expect(f.last()).toMatchObject({ phase: 'READY', status: FEW, error: msg, finished: null });
    }
  });

  it('a job the server lost: no rerun, a message', async () => {
    const f = setup({ statuses: [MANY, MANY], posts: [{ jobId: 'J', tickers: 206 }], jobs: [httpErr(404)] });
    await f.flow.check();
    await f.flow.download();
    expect(f.onRerun).not.toHaveBeenCalled();
    expect(f.last().error).toContain('no longer on the server');
  });

  it('another run opened / page closed (stop): no rerun and no later state', async () => {
    let finish;
    const f = setup({ statuses: [MANY], posts: [{ jobId: 'J', tickers: 206 }], jobs: [() => new Promise((r) => { finish = r; })] });
    await f.flow.check();
    const p = f.flow.download();
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    const n = f.states.length;
    f.flow.stop();
    finish(job('DONE', 206));
    await p;
    expect(f.onRerun).not.toHaveBeenCalled();
    expect(f.states.length).toBe(n);
  });

  it('409 with a job: waits for it, then starts ours only if still needed', async () => {
    const busy = () => httpErr(409, { jobId: 'OTHER' });
    const a = setup({ statuses: [MANY, FEW], posts: [busy(), { jobId: 'J', tickers: 2 }], jobs: [job('DONE', 40, 0, 40), job('DONE', 2, 0, 2)] });
    await a.flow.check();
    await a.flow.download();
    expect(a.api.waitForDownloadJob.mock.calls.map((c) => c[0])).toEqual(['OTHER', 'J']);
    expect(a.phases()).toContain('WAITING');
    expect(a.onRerun).toHaveBeenCalledTimes(1);

    const b = setup({ statuses: [MANY, LOADED], posts: [busy()], jobs: [job('DONE', 40, 0, 40)] });
    await b.flow.check();
    await b.flow.download();
    expect(b.api.downloadMissingPrices).toHaveBeenCalledTimes(1);
    expect(b.onRerun).toHaveBeenCalledTimes(1);
  });

  it('409 without a job, and a server error: a message and the button again', async () => {
    const a = setup({ statuses: [MANY], posts: [httpErr(409)] });
    await a.flow.check();
    await a.flow.download();
    expect(a.last()).toMatchObject({ phase: 'READY', status: MANY, error: 'Data is being changed. Try again in a moment.' });

    const b = setup({ statuses: [MANY, MANY], posts: [httpErr(500, { detail: 'boom' })] });
    await b.flow.check();
    await b.flow.download();
    expect(b.last()).toMatchObject({ phase: 'READY', status: MANY, error: 'The download did not start: boom' });
    expect(b.onRerun).not.toHaveBeenCalled();
  });

  it('nothing behind at the click (200, no job): runs again only when newer prices are there', async () => {
    const a = setup({ statuses: [MANY, LOADED], posts: [{ tickers: 0 }] });
    await a.flow.check();
    await a.flow.download();
    expect(a.onRerun).toHaveBeenCalledTimes(1);
    const b = setup({ statuses: [MANY, NONE], posts: [{ tickers: 0 }] });
    await b.flow.check();
    await b.flow.download();
    expect(b.onRerun).not.toHaveBeenCalled();
    expect(b.last()).toMatchObject({ phase: 'READY', status: NONE });
  });

  it('after a reload the running job is followed; then Run again, not by itself', async () => {
    const withJob = { ...MANY, job: { jobId: 'J', done: 84, total: 206 } };
    const f = setup({ statuses: [withJob, LOADED], jobs: [job('DONE', 206)] });
    await f.flow.check();
    expect(f.states.find((s) => s.phase === 'RUNNING')).toMatchObject({ auto: false, progress: { done: 84, total: 206 } });
    expect(f.api.downloadMissingPrices).not.toHaveBeenCalled();
    expect(f.onRerun).not.toHaveBeenCalled();
    expect(f.last()).toMatchObject({ phase: 'READY', status: LOADED });
  });

  it('a rerun that does not start says so', async () => {
    const f = setup({
      statuses: [MANY, LOADED], posts: [{ jobId: 'J', tickers: 206 }], jobs: [job('DONE', 206)],
      onRerun: vi.fn(async () => { throw httpErr(500, { detail: 'boom' }); }),
    });
    await f.flow.check();
    await f.flow.download();
    expect(f.onRerun).toHaveBeenCalledTimes(1);
    expect(f.last()).toMatchObject({ phase: 'READY', error: 'The filter did not start again: boom' });
  });

  it('polls the real job endpoint and stops polling on stop()', async () => {
    vi.useFakeTimers();
    const json = (body, code = 200) => new Response(JSON.stringify(body), { status: code });
    const fetchMock = vi.fn(async (url) => {
      if (url.endsWith('/data-status')) return json(MANY);
      if (url.endsWith('/download-prices')) return json({ jobId: 'J', tickers: 206 }, 202);
      return json(job('RUNNING', 5));
    });
    vi.stubGlobal('fetch', fetchMock);
    const flow = createFilterDataFlow({ source: { kind: 'run', id: 19 }, onChange: () => {}, onRerun: vi.fn(), canRerun: () => true });
    await flow.check();
    flow.download();
    await vi.advanceTimersByTimeAsync(4100);
    const polls = () => fetchMock.mock.calls.filter(([u]) => u === '/api/downloader/jobs/J').length;
    expect(polls()).toBe(3);
    flow.stop();
    await vi.advanceTimersByTimeAsync(20000);
    expect(polls()).toBe(3);
  });
});

describe('when the rerun is allowed', () => {
  it('only the latest run shows the notice', () => {
    expect(isLatestRun({ id: 19 }, [{ id: 19 }, { id: 18 }], { id: 19 })).toBe(true);
    expect(isLatestRun({ id: 18 }, [{ id: 19 }, { id: 18 }], null)).toBe(false);
    expect(isLatestRun({ id: 19 }, [{ id: 19 }], { id: 20 })).toBe(false);
    expect(isLatestRun(null, [], null)).toBe(false);
  });

  it('a run: Results on screen and the same filter version', () => {
    const route = { view: 'results' };
    expect(mayRerunFilter(route, { filterVersion: 2 }, { version: 2 })).toBe(true);
    expect(mayRerunFilter(route, { filterVersion: 2 }, { version: 3 })).toBe(false);
    expect(mayRerunFilter(null, { filterVersion: 2 }, { version: 2 })).toBe(false);
    expect(mayRerunFilter(route, { filterVersion: 2 }, { version: 2, unreadable: 'x' })).toBe(false);
  });

  it('a preview: the same draft, as-of time and tickers', () => {
    const d = { conditions: [{ n: 50 }] };
    expect(previewInputKey({ conditions: [{ n: 50 }] }, '', '')).toBe(previewInputKey(d, '', ''));
    expect(previewInputKey({ conditions: [{ n: 51 }] }, '', '')).not.toBe(previewInputKey(d, '', ''));
    expect(previewInputKey(d, '', 'SPY')).not.toBe(previewInputKey(d, '', ''));
  });
});

describe('api and the results table', () => {
  it('the addresses of a run and a preview; an absent job is null', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ checked: 206 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const s = await getDataStatus({ kind: 'run', id: 19 });
    expect(s).toMatchObject({ checked: 206, behind: { count: 0, sample: [] }, job: null, rerun: false });
    await downloadMissingPrices({ kind: 'preview', id: 'p-1' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/screener/runs/19/data-status');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/screener/preview/p-1/download-prices');
    expect(fetchMock.mock.calls[1][1].method).toBe('POST');
  });

  it('PASS 0 with unchecked tickers: the empty table says so, the notice sits under the counts', () => {
    const row = (ticker, st) => ({ ticker, status: st, conditions: [], flags: [] });
    const run = { id: 19, status: 'PARTIAL', passCount: 0, failCount: 4, neCount: 202, membersTotal: 206, results: [row('SPY', 'FAIL')] };
    const html = renderToStaticMarkup(createElement(RunResults, {
      run, onOpenTicker: () => {}, renderDataStatus: (m) => createElement('i', null, `slot ${m}`),
    }));
    expect(html).toContain('No ticker passed. 202 of 206 were not checked.');
    expect(html.indexOf('slot 206')).toBeGreaterThan(html.indexOf('screener-counts'));
    const all = renderToStaticMarkup(createElement(RunResults, { run: { ...run, neCount: 0 }, onOpenTicker: () => {} }));
    expect(all).toContain('No rows match the filter.');
  });
});
