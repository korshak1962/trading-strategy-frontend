// The market condition of a filter above its results (screener designer_yield_2y_v1.md §2): every state, "Load rates"
// only for the latest result, the day in a RATE_MISSING cell, nothing new for an old run.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeRun } from '../../api/screenerApi';
import RunResults from '../../components/universeScreener/RunResults';
import { DataStatusView } from '../../components/universeScreener/DataStatusBanner';
import { INITIAL_FLOW_STATE } from '../../components/universeScreener/useFilterData';
import { cellReason, marketLine, missingRateEntries, tickerReason } from '../../components/universeScreener/marketLines';
import { runMessage, withPolledRun } from '../../components/universeScreener/runList';
import { missingRatesOf } from '../../components/common/rateLoad';
import FIXTURE from '../fixtures/rates/b3_contract.json';

const { passes, fails, notEvaluated, againstItsAverage } = FIXTURE.market;
const COND = { type: 'COMPARE', left: { kind: 'US2Y_SLP', n: 20, offset: 0 }, op: 'LT', right: { kind: 'CONST', value: 0 }, tolerancePct: 0 };
const cell = (status, extra = {}) => ({ status, left: { v: 0.0096, date: '2026-12-23' }, right: { v: 0 }, ...extra });
const run = (status, marketConditions, extra = {}) => normalizeRun({
  id: 7, status: 'DONE', basisDay: '2026-12-24', results: ['AAA', 'BBB'].map((ticker) => ({
    ticker, status, close: 10, reason: extra.reason ?? null, conditions: [cell(status, extra)],
  })), ...(marketConditions ? { marketConditions } : {}),
});
const html = (r, props = {}) => renderToStaticMarkup(createElement(RunResults, {
  run: r, conditions: [COND], labels: ['US2Y_SLP(20) < 0'], onOpenTicker: () => {}, ...props,
})).replace(/<!-- -->/g, '');
const EARLIER = '2 tickers without a price for 2026-12-24 were judged by an earlier yield.';
const AGAIN = { label: 'Run again', run: () => {} };
const lineOf = (raw, canLoad) => marketLine(normalizeRun({ marketConditions: raw }).marketConditions[0], canLoad).text;

describe('market line', () => {
  it('passes, fails and against its average', () => {
    expect(lineOf(passes)).toBe('US 2Y yield slope (20 days) −0.0069 pp per day, yield of 2026-12-16. Below 0: every ticker passes this condition.');
    expect(lineOf(fails)).toBe('US 2Y yield slope (20 days) +0.0096 pp per day, yield of 2026-12-23. Not below 0: no ticker can pass.');
    expect(lineOf(againstItsAverage)).toBe('US 2Y yield 4.86 %, yield of 2026-12-22. Above US 2Y yield SMA (50 days) 4.78 %: every ticker passes this condition.');
  });

  it('not evaluated: the missing day, the last value when there is one, other reasons in words', () => {
    expect(lineOf(notEvaluated, true)).toBe('The US 2Y yield of 2026-12-23 is not loaded; the last value is 4.86 % of 2026-12-22. No ticker can pass until it is loaded.');
    const { lastValue: _v, lastValueDate: _d, ...never } = notEvaluated[0];
    expect(lineOf([never], true)).toBe('The US 2Y yield of 2026-12-23 is not loaded. No ticker can pass until it is loaded.');
    expect(lineOf([{ ...never, missingDate: undefined, reason: 'INSUFFICIENT_HISTORY' }], true))
      .toBe('US 2Y yield slope (20 days): not enough history. No ticker could pass.');
  });

  it('a value newer than the missing day is not told as the last one', () => {
    expect(lineOf([{ ...notEvaluated[0], lastValueDate: '2026-12-24' }], true))
      .toBe('The US 2Y yield of 2026-12-23 is not loaded. No ticker can pass until it is loaded.');
  });

  it('tickers judged by an earlier yield: no line speaks for every ticker', () => {
    const earlier = (raw) => [{ ...raw[0], earlierTickers: 2, earlierText: EARLIER }];
    expect(lineOf(earlier(fails))).toMatch(/Not below 0: no ticker judged by this yield can pass\.$/);
    expect(lineOf(earlier(passes))).toMatch(/Below 0: every ticker judged by this yield passes this condition\.$/);
    expect(lineOf(earlier(notEvaluated), true)).toMatch(/A ticker that needs it cannot pass until it is loaded\.$/);
    expect(lineOf(earlier(notEvaluated))).toMatch(/A ticker that needs it could not pass\.$/);
    const t = html(run('FAIL', earlier(fails)));
    expect(t).toContain(`data-testid="market-condition-earlier">${EARLIER}<`);
    expect(t).not.toContain('fails for all of them');
    expect(t).not.toContain('Same value for all tickers.');
    expect(html(run('FAIL', fails))).not.toContain('market-condition-earlier');
  });

  it('what Load rates loads', () => {
    const { marketConditions } = normalizeRun({ marketConditions: notEvaluated });
    expect(missingRatesOf(missingRateEntries(marketConditions))).toEqual({ codes: ['US2Y'], lastMissing: '2026-12-23' });
  });
});

describe('RunResults with a market condition', () => {
  it('a failed condition is grey, explains the empty table, and the column says it is the same for all', () => {
    const t = html(run('FAIL', fails), { again: AGAIN });
    expect(t).toMatch(/data-status="FAIL" class="[^"]*border-gray-300/);
    expect(t).toContain('No ticker passed: the market condition fails for all of them.');
    expect(t).toContain('Same value for all tickers.');
    expect(t).not.toContain('load-rates');
  });

  it('a missing yield is amber with Load rates; an older run has no button', () => {
    const r = run('NOT_EVALUATED', notEvaluated, { reason: 'RATE_MISSING', missingDate: '2026-12-23' });
    const t = html(r, { again: AGAIN });
    expect(t).toMatch(/data-status="NOT_EVALUATED" class="[^"]*border-amber-300/);
    expect(t).toContain('data-testid="load-rates-start">Load rates<');
    const old = html(r);
    expect(old).toContain('No ticker could pass.');
    expect(old).not.toContain('load-rates');
  });

  it('an old run and a filter without a rate stay as they were', () => {
    const t = html(run('FAIL', null), { again: AGAIN });
    expect(t).not.toContain('market-condition');
    expect(t).not.toContain('Same value for all tickers.');
    expect(t).toContain('No rows match the filter.');
  });

  it('the price notice does not tell the missing yield again', () => {
    const status = {
      checked: 10, notEvaluated: 10, basisDay: '2026-12-24', expectedDay: '2026-12-24', behind: { count: 0, sample: [] },
      historyPending: 0, noNewer: { count: 0, sample: [] }, other: [{ reason: 'RATE_MISSING', count: 10 }], rerun: false,
    };
    const view = (ratesTold) => renderToStaticMarkup(createElement(DataStatusView, {
      state: { ...INITIAL_FLOW_STATE, phase: 'READY', status }, members: 10, kind: 'run', ratesTold, onDownload: () => {}, onRerun: () => {},
    }));
    expect(view(true)).toBe('');
    expect(view(false)).toContain('US 2Y yield not loaded');
  });
});

describe('the run and the list of runs', () => {
  it('"basis unchanged" is told once, the rest of the message stays', () => {
    const t = html({ ...run('FAIL', null), basisUnchanged: true, message: 'basis unchanged' });
    expect(t.match(/>basis unchanged</g)).toHaveLength(1);
    expect(t).not.toContain('run-message');
    expect(runMessage({ basisUnchanged: true, message: 'basis unchanged; SMA 100 was being computed' })).toBe('SMA 100 was being computed');
    expect(runMessage({ basisUnchanged: false, message: 'other' })).toBe('other');
    expect(runMessage({ basisUnchanged: true, message: null })).toBeNull();
  });

  it('a new run gets its basis day in the list as soon as it is known', () => {
    const list = [{ id: 30, status: 'QUEUED', basisDay: null, passCount: null }, { id: 29, status: 'DONE', basisDay: '2026-12-23' }];
    const next = withPolledRun(list, { id: 30, status: 'DONE', basisDay: '2026-12-24', passCount: 16 });
    expect(next[0]).toEqual({ id: 30, status: 'DONE', basisDay: '2026-12-24', passCount: 16 });
    expect(next[1]).toBe(list[1]);
    expect(withPolledRun(next, { id: 30, status: 'DONE', basisDay: '2026-12-24', passCount: 16 })).toBe(next);
    expect(withPolledRun(next, { id: 7, status: 'DONE' })).toBe(next);
  });
});

describe('the reason of a missing yield', () => {
  it('names the day in the cell and under the status', () => {
    const [row] = run('NOT_EVALUATED', null, { reason: 'RATE_MISSING', missingDate: '2026-12-23' }).results;
    expect(cellReason(row.conditions[0])).toBe('US 2Y yield not loaded for 2026-12-23');
    expect(tickerReason(row)).toBe('US 2Y yield not loaded for 2026-12-23');
    expect(tickerReason({ ...row, conditions: [] })).toBe('US 2Y yield not loaded for a day it needs');
  });
});
