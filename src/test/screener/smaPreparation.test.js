// Constructor stage 4d, Amendment A1 (screener logs/agents/architect_constructor_stage4d_v2.md A1.3 / A1.4):
// the SMA preparation started on save - wire shape, editor line, result cell, run note, polling.
// The SmaPreparationDTO bodies are hand-written from the amendment's contract (backend B12 in progress).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeSmaPreparation, getSmaPreparation, normalizeFilter, fromFilterDTO, normalizeStrategyDraft, SMA_PREP_STATUS,
} from '../../api/screenerApi';
import {
  prepActive, smaPreparationText, smaPrepCellText, strategyRunNotes, prepLengthsFor,
} from '../../components/universeScreener/strategyConditionFormat';
import { startSmaPrepPolling } from '../../components/universeScreener/useSmaPreparation';

const RUNNING = {
  status: 'RUNNING', jobId: 'j-42', lengths: { DAY: [100] }, missing: { members: 182, of: 206 },
  done: 57, total: 182, startedAt: '2026-12-03T18:00:00+03:00',
};
const WAITING = { status: 'WAITING', lengths: { DAY: [100] }, missing: { members: 182, of: 206 } };
const IDLE = { status: 'IDLE', lengths: {}, missing: { members: 0, of: 206 }, lastFinishedAt: '2026-12-03T18:04:00+03:00' };
const FAILED = { status: 'IDLE', lengths: { DAY: [100] }, missing: { members: 182, of: 206 }, lastError: 'Yahoo timeout' };

const smaCell = (n = 100) => ({ status: 'NOT_EVALUATED', reason: 'SMA_NOT_STORED', strategy: { state: 'ENTRY', sma: [{ tf: 'DAY', n, kind: 'NOT_STORED', storedTo: null }], context: {} } });

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('wire shape (A1.3)', () => {
  it('normalizes the status object', () => {
    expect(normalizeSmaPreparation(RUNNING)).toEqual({
      status: 'RUNNING', jobId: 'j-42', lengths: { DAY: [100] }, missing: { members: 182, of: 206 },
      done: 57, total: 182, startedAt: '2026-12-03T18:00:00+03:00', lastFinishedAt: null, lastError: null,
    });
    expect(normalizeSmaPreparation({ status: 'WHAT', lengths: { day: [50, 'x', 50, 20] } })).toMatchObject({ status: 'IDLE', lengths: { DAY: [20, 50] } });
    expect(normalizeSmaPreparation(null)).toBeNull();
  });

  it('GET /sma-preparation, an empty body = IDLE', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(RUNNING), { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 200 }));
    expect((await getSmaPreparation()).done).toBe(57);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/screener/sma-preparation');
    expect((await getSmaPreparation()).status).toBe(SMA_PREP_STATUS.IDLE);
  });

  it('FilterDTO.smaPreparation and the draft copy are kept', () => {
    expect(normalizeFilter({ id: 1, smaPreparation: RUNNING }).smaPreparation.status).toBe('RUNNING');
    expect(normalizeFilter({ id: 1 }).smaPreparation).toBeNull();
    expect(fromFilterDTO({ id: 1, conditions: [], smaPreparation: WAITING }, {}).smaPreparation.status).toBe('WAITING');
    expect(normalizeStrategyDraft({ strategy: { key: 'Constructed:4@1', smaPreparation: RUNNING } }).strategy.smaPreparation.done).toBe(57);
    expect(normalizeStrategyDraft({ strategy: { key: 'Constructed:4@1' }, smaPreparation: WAITING }).strategy.smaPreparation.status).toBe('WAITING');
  });
});

describe('editor line (A1.4)', () => {
  const p = (x) => normalizeSmaPreparation(x);

  it('RUNNING / WAITING / IDLE with missing members (a failed job)', () => {
    expect(smaPreparationText(p(RUNNING), { DAY: [100] })).toEqual({ tone: 'blue', text: 'SMA 100 (day) is being computed for 182 of 206 members… 57 / 182' });
    expect(smaPreparationText(p(WAITING), { DAY: [100] })).toEqual({ tone: 'blue', text: 'SMA 100 will be computed when the current download finishes' });
    expect(smaPreparationText(p(FAILED), { DAY: [100] }).text)
      .toBe('SMA 100 (day) is not stored for 182 of 206 members (the last computation failed: Yahoo timeout). Use “Recalc indicators” in the Universe tab, or save the filter again to retry.');
    expect(smaPreparationText(p(IDLE), { DAY: [100] })).toBeNull();
  });

  it('only for the lengths the condition needs', () => {
    expect(smaPreparationText(p(RUNNING), { DAY: [50] })).toBeNull();
    expect(prepLengthsFor(p(RUNNING), null)).toEqual([{ tf: 'DAY', n: 100 }]);
    expect(prepActive(p(RUNNING))).toBe(true);
    expect(prepActive(p(IDLE))).toBe(false);
  });
});

describe('result cell and run note (A1.4)', () => {
  const p = (x) => normalizeSmaPreparation(x);

  it('being computed, then ready', () => {
    expect(smaPrepCellText(smaCell(), p(RUNNING)).line2).toBe('SMA 100 is being computed… (57 / 182)');
    expect(smaPrepCellText(smaCell(), p(WAITING)).line2).toBe('SMA 100 is being computed…');
    expect(smaPrepCellText(smaCell(), p({ ...IDLE, lengths: { DAY: [100] } }), true).line2).toBe('SMA 100 ready - run the filter again');
    expect(smaPrepCellText(smaCell(), p(IDLE), false)).toBeNull();
    // another length, or a cell that is no SMA reason: the plain text stays
    expect(smaPrepCellText(smaCell(50), p(RUNNING))).toBeNull();
    expect(smaPrepCellText({ ...smaCell(), reason: 'NOT_MET' }, p(RUNNING))).toBeNull();
  });

  it('the run note says how the SMA gets computed', () => {
    const conds = [{ type: 'STRATEGY', tf: 'DAY', strategy: { key: 'Constructed:4@1', name: 'Price vs MA', state: 'ENTRY' } }];
    const rows = [{ conditions: [smaCell()] }, { conditions: [{ status: 'PASS' }] }];
    expect(strategyRunNotes(conds, rows, [], p(RUNNING))[0].text)
      .toMatch(/^1 of 2 tickers not evaluated by S1: the strategy needs SMA 100, .* It is being computed now \(57 \/ 182\): run the filter again when it finishes\.$/);
    expect(strategyRunNotes(conds, rows, [], p({ ...IDLE, lengths: { DAY: [100] } }), true)[0].text).toMatch(/It has been computed since this run: run the filter again\.$/);
    expect(strategyRunNotes(conds, rows, [], null)[0].text).toMatch(/Saving the active filter computes it in the background/);
  });
});

describe('polling every 5 s while not IDLE (A1.4)', () => {
  it('polls while active, reports finished, stops at IDLE and on stop()', async () => {
    vi.useFakeTimers();
    const answers = [RUNNING, { ...RUNNING, done: 120 }, IDLE].map(normalizeSmaPreparation);
    const load = vi.fn(async () => answers.shift());
    const updates = [];
    startSmaPrepPolling({ load, onUpdate: (x, finished) => updates.push([x.status, x.done, finished]) });
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(updates).toEqual([['RUNNING', 57, false], ['RUNNING', 120, false], ['IDLE', null, true]]);
    await vi.advanceTimersByTimeAsync(20000);
    expect(load).toHaveBeenCalledTimes(3); // IDLE: no more requests

    const load2 = vi.fn(async () => normalizeSmaPreparation(WAITING));
    const stop = startSmaPrepPolling({ load: load2, onUpdate: () => {} });
    await vi.advanceTimersByTimeAsync(5000);
    expect(load2).toHaveBeenCalledTimes(2);
    stop(); // unmount
    await vi.advanceTimersByTimeAsync(20000);
    expect(load2).toHaveBeenCalledTimes(2);
  });

  it('IDLE at once = one request; a failed read stops unless the last status was active', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => normalizeSmaPreparation(IDLE));
    startSmaPrepPolling({ load, onUpdate: () => {} });
    await vi.advanceTimersByTimeAsync(15000);
    expect(load).toHaveBeenCalledTimes(1);
    const failing = vi.fn(async () => { throw new Error('404'); });
    startSmaPrepPolling({ load: failing, onUpdate: () => {}, wasActive: true });
    await vi.advanceTimersByTimeAsync(10000);
    expect(failing).toHaveBeenCalledTimes(3);
  });
});
