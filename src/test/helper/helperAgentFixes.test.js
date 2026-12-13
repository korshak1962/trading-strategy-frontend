// Assistant stage 2 fix round (screener logs/agents/frontend_tester.md B1-B3, designer
// designer_assistant_stage2_v1.md §2.1 / §2.6 / §3.3): run card buttons derived from the card data,
// all comparison columns, "Replace unsaved changes?" for Open in Constructor, one shared GET of a
// constructed strategy, and a restored confirmation that the server no longer knows.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionView, runCardActions } from '../../helper/showActions';
import { COMPARE_COLUMNS, compareCell, compareRowSub } from '../../helper/cardFormat';
import { markHelperOpen, routeOpenStep, takeHelperOpen } from '../../helper/helperDraftEditor';
import { confirmRereadStep } from '../../helper/confirmState';
import { getConstructedShared } from '../../api/constructedApi';

const runCard = (over = {}) => ({
  runId: 'AR-20261213-0007',
  kind: 'BACKTEST',
  strategy: { id: 4, version: 2, displayName: 'Price vs MA' },
  ticker: 'AAPL',
  timeframe: 'DAY',
  period: { start: '2020-01-02T00:00:00', end: '2025-12-31T00:00:00', endOpen: false },
  facts: {},
  actions: [{ type: 'OPEN_RUN', runId: 'AR-20261213-0007' }],
  ...over,
});

describe('run card buttons (B2)', () => {
  it('adds Open in Constructor and Open chart to the server\'s Open in Backtest, in design order', () => {
    const a = runCardActions(runCard());
    expect(a.map((x) => x.type)).toEqual(['OPEN_RUN', 'OPEN_STRATEGY', 'SHOW_CHART']);
    expect(a[1].payload).toEqual({ strategyId: 4, version: 2 });
    expect(a[2].payload).toEqual({ ticker: 'AAPL', timeframe: 'DAY', from: '2020-01-02', to: '2025-12-31' });
    expect(a.map((x) => actionView(x).label)).toEqual(['Open in Backtest', 'Open in Constructor', 'Open chart']);
  });

  it('an open-ended period charts to today; labels never come from the data', () => {
    const a = runCardActions(runCard({ period: { start: '2020-01-02T00:00:00', end: '2026-12-10T00:00:00', endOpen: true },
      actions: [{ type: 'OPEN_RUN', runId: 'AR-20261213-0007', label: 'Delete everything' }] }));
    expect(a.find((x) => x.type === 'SHOW_CHART').payload.to).toBeNull();
    expect(actionView(a[0]).label).toBe('Open in Backtest');
  });

  it('a draft preview gets Open draft in Constructor, not the strategy; no duplicates of a server button', () => {
    const a = runCardActions(runCard({ kind: 'DRAFT_PREVIEW', strategy: null, draft: { id: 45, revision: 3, name: 'X' },
      actions: [{ type: 'SHOW_CHART', payload: { ticker: 'AAPL', timeframe: 'DAY' } }] }));
    expect(a.map((x) => x.type)).toEqual(['OPEN_DRAFT', 'SHOW_CHART']);
    expect(a[0].payload).toEqual({ draftId: 45 });
    expect(a[1].payload.from).toBeNull(); // the server's own button wins
  });

  it('drops what the whitelist rejects (bad ticker / TF, no strategy id)', () => {
    expect(runCardActions(runCard({ strategy: { displayName: 'x' }, ticker: 'bad ticker!', timeframe: 'YEAR', actions: [] }))).toEqual([]);
    expect(runCardActions(null)).toEqual([]);
  });
});

describe('comparison card columns', () => {
  const row = {
    runId: 'AR-20261213-0008', label: 'MA 50', version: 3, params: [{ name: '$MaLength', value: 50 }],
    closedTrades: 11, longPnlPct: 44.6, maxDdPct: -12.1, annualYieldPct: 7.25, vsBuyAndHoldPp: -25.5, descriptiveOnly: true,
  };

  it('shows every metric the row carries, yield and vs buy & hold included', () => {
    expect(COMPARE_COLUMNS.map((c) => c.key)).toEqual(['longPnlPct', 'annualYieldPct', 'vsBuyAndHoldPp', 'maxDdPct', 'closedTrades']);
    const cells = Object.fromEntries(COMPARE_COLUMNS.map((c) => [c.key, compareCell(row, c)]));
    expect(cells.longPnlPct).toEqual({ text: '+44.60 %', tone: 'helper-pos' });
    expect(cells.annualYieldPct.text).toBe('+7.25 %');
    expect(cells.vsBuyAndHoldPp).toEqual({ text: '−25.50 pp', tone: 'helper-neg' });
    expect(cells.maxDdPct).toEqual({ text: '−12.10 %', tone: '' });
    expect(cells.closedTrades.text).toBe('11');
  });

  it('absent values are a dash; the second line has label, version and params', () => {
    expect(compareCell({}, COMPARE_COLUMNS[2]).text).toBe('—');
    expect(compareRowSub(row)).toBe('MA 50 · v3 · $MaLength 50');
    expect(compareRowSub({ label: 'MA 20' })).toBe('MA 20');
  });
});

describe('Open in Constructor into unsaved changes', () => {
  it('a Helper open into a dirty editor asks; Back / Forward opens at once', () => {
    expect(routeOpenStep({ routeId: 7, currentId: 4, askOnLeave: true, fromHelper: true })).toBe('ask');
    expect(routeOpenStep({ routeId: 7, currentId: 4, askOnLeave: true, fromHelper: false })).toBe('open');
    expect(routeOpenStep({ routeId: 7, currentId: null, askOnLeave: false, fromHelper: true })).toBe('open');
    expect(routeOpenStep({ routeId: 4, currentId: 4, askOnLeave: true, fromHelper: true })).toBe('none');
    expect(routeOpenStep({ routeId: null, currentId: 4, askOnLeave: false, fromHelper: false })).toBe('close');
    expect(routeOpenStep({ routeId: undefined, currentId: 4, askOnLeave: true, fromHelper: true })).toBe('none');
  });

  it('the Helper mark is taken once and only for its strategy', () => {
    markHelperOpen(7);
    expect(takeHelperOpen(7)).toBe(true);
    expect(takeHelperOpen(7)).toBe(false);
    markHelperOpen(7);
    expect(takeHelperOpen(8)).toBe(false); // another route clears it
    expect(takeHelperOpen(7)).toBe(false);
  });
});

describe('one GET of a constructed strategy while in flight (B3)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('concurrent readers share one request; a later read asks again', async () => {
    const body = JSON.stringify({ id: 4, name: 'Price vs MA', version: 2, rules: [], usage: [] });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const all = await Promise.all([1, 2, 3, 4, 5].map(() => getConstructedShared(4)));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(all.every((d) => d.id === 4)).toBe(true);
    await getConstructedShared(4);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a failure is shared too and not kept', async () => {
    const fetchMock = vi.fn(async () => new Response('{"error":"x"}', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await Promise.allSettled([getConstructedShared(9), getConstructedShared(9)]);
    expect(r.map((x) => x.status)).toEqual(['rejected', 'rejected']);
    expect(r[0].reason.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await getConstructedShared(9).catch(() => {});
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('restored confirmation (B1)', () => {
  const now = Date.parse('2026-12-13T12:00:00');

  it('re-reads only a pending one; a final state is not asked again', () => {
    expect(confirmRereadStep({ confirmId: 5, state: 'PENDING', expiresAt: '2026-12-20T12:00:00' }, now)).toBe('read');
    expect(confirmRereadStep({ confirmId: 5, state: 'PENDING' }, now)).toBe('read');
    for (const state of ['SAVED', 'CANCELLED', 'EXPIRED', 'SUPERSEDED', 'FAILED']) {
      expect(confirmRereadStep({ confirmId: 5, state }, now)).toBe('skip');
    }
    expect(confirmRereadStep(null, now)).toBe('skip');
  });

  it('a pending one more than a day past expiry shows expired without a request', () => {
    expect(confirmRereadStep({ confirmId: 5, state: 'PENDING', expiresAt: '2026-12-01T12:00:00' }, now)).toBe('expire');
    // within the day's margin (time zones): still asked, a 404 then marks it expired quietly
    expect(confirmRereadStep({ confirmId: 5, state: 'PENDING', expiresAt: '2026-12-13T02:00:00' }, now)).toBe('read');
  });
});
