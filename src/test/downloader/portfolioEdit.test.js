import { describe, expect, it } from 'vitest';
import {
  addTickers, defaultPortfolio, parseTickers, portfolioState, requestErrorText, sameTickers, savedText, usedByText,
} from '../../components/downloader/portfolioEdit';

const EM = { id: 4, name: 'EM', market: 'US', tickers: ['EEM', 'FXI'], version: 2, usedBy: [], dynamic: false };
const WATCH = { id: null, name: 'WATCH_US', market: 'US', tickers: ['SPY'], version: null, usedBy: ['WATCH_US'], dynamic: true };
const stateOf = (tickers, over = {}) => portfolioState({ base: EM, listed: EM, tickers, ...over });

describe('ticker lists', () => {
  it('parses typed text: upper case, separators, no duplicates', () => {
    expect(parseTickers(' nvda, amd;spy  NVDA')).toEqual(['NVDA', 'AMD', 'SPY']);
    expect(parseTickers('  ')).toEqual([]);
  });

  it('adds only new tickers and returns the same list when there are none', () => {
    const list = ['SPY'];
    expect(addTickers(list, 'tlt spy')).toEqual(['SPY', 'TLT']);
    expect(addTickers(list, 'spy')).toBe(list);
  });

  it('compares lists with their order, repeats ignored', () => {
    expect(sameTickers(['A', 'B'], ['A', 'B'])).toBe(true);
    expect(sameTickers(['A', 'B', 'A'], ['A', 'B'])).toBe(true);
    expect(sameTickers(['A', 'B'], ['B', 'A'])).toBe(false);
    expect(sameTickers(['A'], ['A', 'B'])).toBe(false);
    expect(sameTickers(['A', 'C'], ['A', 'B'])).toBe(false);
  });
});

describe('default portfolio', () => {
  it('is the last used one, else the first, else none', () => {
    expect(defaultPortfolio([WATCH, EM], 'EM')).toBe(EM);
    expect(defaultPortfolio([EM, WATCH], 'DELETED')).toBe(EM);
    expect(defaultPortfolio([EM, WATCH], null)).toBe(EM);
    expect(defaultPortfolio([], 'EM')).toBeNull();
  });
});

describe('portfolioState', () => {
  it('unchanged: nothing to save, can be deleted', () => {
    expect(stateOf(['EEM', 'FXI'])).toMatchObject({ dirty: false, canSave: false, canSaveAs: true, canDelete: true });
  });

  it('a ticker removed and added again at the end: the new order can be saved', () => {
    const reordered = addTickers(EM.tickers.filter((t) => t !== 'EEM'), 'eem');
    expect(reordered).toEqual(['FXI', 'EEM']);
    expect(stateOf(reordered)).toMatchObject({ dirty: true, canSave: true });
  });

  it('only the order changed in another window: still a change there', () => {
    const listed = { ...EM, tickers: ['FXI', 'EEM'], version: 3 };
    expect(stateOf(['EEM', 'FXI'], { listed })).toMatchObject({ changedElsewhere: true, canSave: false, canDelete: false });
  });

  it('changed: can be saved; an empty list cannot', () => {
    expect(stateOf(['EEM'])).toMatchObject({ dirty: true, canSave: true });
    expect(stateOf([])).toMatchObject({ dirty: true, canSave: false, canSaveAs: false });
  });

  it('auto portfolio: only Save as new', () => {
    expect(stateOf(['SPY', 'TLT'], { base: WATCH, listed: WATCH }))
      .toMatchObject({ auto: true, dirty: true, canSave: false, canSaveAs: true, canDelete: false });
  });

  it('a portfolio without an id (older backend) can be neither saved nor deleted', () => {
    const old = { ...EM, id: undefined };
    expect(stateOf(['EEM'], { base: old, listed: old })).toMatchObject({ canSave: false, canDelete: false, missing: false });
  });

  it('used by a job: cannot be deleted, can be saved', () => {
    expect(stateOf(['EEM'], { listed: { ...EM, usedBy: ['EM'] } })).toMatchObject({ canSave: true, canDelete: false });
  });

  it('changed in another window: neither saved nor deleted until the saved list is loaded', () => {
    const expected = { changedElsewhere: true, canSave: false, canSaveAs: true, canDelete: false };
    expect(stateOf(['EEM'], { listed: { ...EM, version: 3 } })).toMatchObject(expected);
    expect(stateOf(['EEM'], { conflict: true })).toMatchObject(expected);
  });

  it('deleted in another window: the list on screen counts as unsaved', () => {
    expect(stateOf(['EEM', 'FXI'], { listed: null, conflict: true }))
      .toMatchObject({ missing: true, changedElsewhere: false, dirty: true, canSave: false, canSaveAs: true, canDelete: false });
  });

  it('no portfolio', () => {
    expect(stateOf([], { base: null, listed: null })).toMatchObject({ missing: false, dirty: false, canSave: false, canDelete: false });
  });
});

describe('texts', () => {
  it('names the jobs that use the portfolio', () => {
    expect(usedByText([])).toBeNull();
    expect(usedByText(['EM'])).toBe('Used by the scheduled job "EM". To delete the portfolio, delete that job first.');
    expect(usedByText(['A', 'B'])).toContain('scheduled jobs "A", "B"');
  });

  it('after Save tells about the job, and about history only when a ticker was added', () => {
    const saved = { name: 'EM', tickers: ['EEM'] };
    expect(savedText(saved, EM.tickers)).toBe('Saved "EM" (1 ticker).');
    expect(savedText(saved, EM.tickers, ['J'])).toBe('Saved "EM" (1 ticker). The scheduled job "J" uses the new list from its next run.');
    expect(savedText({ name: 'EM', tickers: ['EEM', 'VWO'] }, EM.tickers, ['J'])).toContain('press Download once');
    expect(savedText({ name: 'EM', tickers: ['FXI', 'EEM'] }, EM.tickers, ['J'])).not.toContain('new ticker');
  });

  it('errors: backend text first, never a bare code', () => {
    const err = (o) => Object.assign(new Error('Saving: x'), o);
    expect(requestErrorText(err({ status: 400, detail: 'Bad tickers: A B', hasMessage: true }), 'W')).toBe('Bad tickers: A B');
    expect(requestErrorText(new TypeError('Failed to fetch'), 'Saving "EM" failed')).toContain('Saving "EM" failed: the backend did not answer');
    expect(requestErrorText(err({ status: 409, code: 'NAME_EXISTS', detail: 'NAME_EXISTS' }), 'W')).toBe('W: a portfolio with this name already exists.');
    expect(requestErrorText(err({ status: 409, code: 'PORTFOLIO_IN_USE', detail: 'PORTFOLIO_IN_USE', schedules: ['J'] }), 'W')).toContain('"J"');
    expect(requestErrorText(err({ status: 500, detail: null }), 'W')).toBe('Saving: x');
  });
});
