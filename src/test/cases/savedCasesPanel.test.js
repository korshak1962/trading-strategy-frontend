// Saved cases panel (owner 2026-12-10): collapsed on mount, "Only <TICKER> <TF>" filter that lists
// the cases of the form's ticker and timeframe.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SavedCasesPanel from '../../components/SavedCasesPanel';
import { TICKER_DEBOUNCE_MS, casesCountSuffix, listDelayMs, savedCasesFilter } from '../../components/savedCasesFilter';

const render = (props = {}) => renderToStaticMarkup(createElement(SavedCasesPanel, {
  ticker: 'SPY', timeframe: 'DAY', casesVersion: 0, onChanged: () => {}, onLoad: () => {}, disabled: false, ...props,
}));

describe('SavedCasesPanel', () => {
  it('is collapsed on mount: header only, no filter checkbox, no list', () => {
    const html = render();
    expect(html).toContain('Saved cases');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('►');
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('Only SPY');
  });
});

describe('savedCasesFilter', () => {
  it('filter on: the request carries ticker and timeframe', () => {
    expect(savedCasesFilter(true, ' spy ', 'DAY')).toEqual({
      request: { ticker: 'spy', timeframe: 'DAY' }, ticker: 'spy', timeframe: 'DAY', label: 'spy DAY',
    });
  });

  it('a timeframe change changes the request (the panel refetches on it)', () => {
    const day = savedCasesFilter(true, 'SPY', 'DAY');
    const week = savedCasesFilter(true, 'SPY', 'WEEK');
    expect(week.request).toEqual({ ticker: 'SPY', timeframe: 'WEEK' });
    expect(week.timeframe).not.toBe(day.timeframe);
    expect(week.label).toBe('SPY WEEK');
  });

  it('filter on with an empty ticker: nothing to request', () => {
    const f = savedCasesFilter(true, '   ', 'DAY');
    expect(f.request).toBeNull();
    expect(f.label).toBeNull();
  });

  it('filter off: all cases (no ticker, no timeframe)', () => {
    expect(savedCasesFilter(false, 'SPY', 'DAY')).toEqual({ request: {}, ticker: null, timeframe: null, label: null });
  });
});

describe('listDelayMs', () => {
  it('first request is immediate', () => {
    expect(listDelayMs(undefined, 'SPY')).toBe(0);
  });

  it('a ticker edit is debounced', () => {
    expect(listDelayMs('SPY', 'SP')).toBe(TICKER_DEBOUNCE_MS);
  });

  it('same ticker (timeframe change, save, refresh) is immediate', () => {
    expect(listDelayMs('SPY', 'SPY')).toBe(0);
  });

  it('switching the filter off is immediate', () => {
    expect(listDelayMs('SPY', null)).toBe(0);
  });
});

describe('casesCountSuffix', () => {
  it('shows (0) once an empty list has loaded', () => {
    expect(casesCountSuffix({ listLoading: false, canList: true, loadedOnce: true, count: 0 })).toBe(' (0)');
    expect(casesCountSuffix({ listLoading: false, canList: true, loadedOnce: true, count: 3 })).toBe(' (3)');
  });

  it('hidden while loading, before the first list and when the filter cannot run', () => {
    expect(casesCountSuffix({ listLoading: true, canList: true, loadedOnce: true, count: 2 })).toBe('');
    expect(casesCountSuffix({ listLoading: false, canList: true, loadedOnce: false, count: 0 })).toBe('');
    expect(casesCountSuffix({ listLoading: false, canList: false, loadedOnce: true, count: 0 })).toBe('');
  });

  it('collapsed panel before any response shows no count', () => {
    expect(render()).not.toMatch(/Saved cases \(/);
  });
});
