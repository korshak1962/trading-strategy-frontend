// Free pane heights of the Indicators Chart: the store, the stack math and the scrolling at the window's edge.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INDICATOR_PANE_PX, MAX_PANE_PX, MIN_PANE_PX, PANE_HEIGHTS_KEY, PRICE_PANE_PX,
  clampPaneHeight, edgeScrollStep, loadPaneHeights, sanitizePaneHeights, savePaneHeights, stackPanes,
} from '../../components/charts/workspace/paneHeights';

afterEach(() => vi.unstubAllGlobals());
const stubStorage = (value) => {
  const store = { [PANE_HEIGHTS_KEY]: value };
  vi.stubGlobal('window', { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
  return store;
};

describe('pane heights', () => {
  it('the chart is as tall as its panes; one height moves the panes below, not their size', () => {
    const keys = ['price', 'kind:ATR', 'PERCENT:0:100'];
    const before = stackPanes(keys, {});
    expect(before.rows.map((r) => r.height)).toEqual([PRICE_PANE_PX, INDICATOR_PANE_PX, INDICATOR_PANE_PX]);
    expect(before.total).toBe(PRICE_PANE_PX + 2 * INDICATOR_PANE_PX + 2);
    const after = stackPanes(keys, { 'kind:ATR': 5000 });
    expect(after.rows.map((r) => r.height)).toEqual([PRICE_PANE_PX, 5000, INDICATOR_PANE_PX]);
    expect(after.total - before.total).toBe(5000 - INDICATOR_PANE_PX);
    expect(after.rows[2].top).toBe(after.rows[1].bottom + 1);
  });
  it('a height belongs to its pane group, whatever else is on the chart', () => {
    const heights = { 'kind:ATR': 300 };
    expect(stackPanes(['price', 'kind:ATR'], heights).rows[1].height).toBe(300);
    expect(stackPanes(['price', 'PERCENT:0:100', 'kind:ATR'], heights).rows[2].height).toBe(300);
  });
  it('clamps to the minimum, even px', () => {
    expect([clampPaneHeight(-50), clampPaneHeight(101), clampPaneHeight(1e9)]).toEqual([MIN_PANE_PX, 102, MAX_PANE_PX]);
  });
  it('ignores invalid stored values', () => {
    expect(sanitizePaneHeights({ price: 600, a: '300', b: -5, c: 1e99, d: null, e: 29 })).toEqual({ price: 600 });
    for (const raw of [null, [1], 'x', 5]) expect(sanitizePaneHeights(raw)).toEqual({});
  });
  it('saves and loads; broken or blocked storage does not throw', () => {
    stubStorage(null);
    savePaneHeights({ price: 700 });
    expect(loadPaneHeights()).toEqual({ price: 700 });
    vi.stubGlobal('window', { get localStorage() { throw new Error('blocked'); } });
    savePaneHeights({ price: 800 });
    expect(loadPaneHeights()).toEqual({ price: 800 });
    stubStorage('{broken');
    expect(() => loadPaneHeights()).not.toThrow();
  });
  it('scrolls at the edges of the window only, faster further out', () => {
    expect(edgeScrollStep(450, 900)).toBe(0);
    expect(edgeScrollStep(870, 900)).toBeGreaterThan(0);
    expect(edgeScrollStep(1200, 900)).toBeGreaterThan(edgeScrollStep(870, 900));
    expect(edgeScrollStep(10, 900)).toBeLessThan(0);
  });
});
