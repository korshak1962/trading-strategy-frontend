// Selecting a bar of the strategy chart and the place of its tooltip.
import { describe, expect, it } from 'vitest';
import { isClick, keyIsForeign, signalHitRadius, stepBar, toggleBar, viewWithBar } from '../../utils/barSelection';
import { placeTooltip } from '../../utils/tooltipPlacement';

describe('bar selection', () => {
  it('a drag is not a click', () => {
    expect(isClick(2, 3)).toBe(true);
    expect(isClick(6, 0)).toBe(false);
  });

  it('the same bar clears, the arrows stop at the ends', () => {
    expect(toggleBar(null, 5)).toBe(5);
    expect(toggleBar(5, 5)).toBeNull();
    expect(toggleBar(5, 6)).toBe(6);
    expect(stepBar(0, -1, 10)).toBe(0);
    expect(stepBar(9, 1, 10)).toBe(9);
  });

  it('a signal is easy to hit in a wide view and does not steal the next candle in a close one', () => {
    expect(signalHitRadius(1)).toBe(22);
    expect(signalHitRadius(12)).toBe(8);
    expect(signalHitRadius(12, false)).toBe(22);
  });

  it('the window follows the selected bar and keeps its width', () => {
    const times = Array.from({ length: 100 }, (_, i) => i);
    const view = { startIndex: 20, endIndex: 40 };
    expect(viewWithBar(times, view, 30)).toBe(view);
    expect(viewWithBar(times, view, 41)).toEqual({ startIndex: 21, endIndex: 41 });
    expect(viewWithBar(times, view, 19)).toEqual({ startIndex: 19, endIndex: 39 });
  });

  it('keys of a field, a widget, a dialog or with a modifier are not ours', () => {
    const el = (match = null, contains = false) => ({ closest: (q) => (match && q.includes(match) ? { contains: () => contains } : null) });
    expect(keyIsForeign({ target: el() }, {})).toBe(false);
    expect(keyIsForeign({ target: el('textarea') }, {})).toBe(true);
    expect(keyIsForeign({ target: el('[role="dialog"]') }, {})).toBe(true);
    expect(keyIsForeign({ target: el('[role="dialog"]', true) }, {})).toBe(false);
    expect(keyIsForeign({ target: el(), altKey: true }, {})).toBe(true);
    expect(keyIsForeign({ target: el() }, {}, [{ contains: () => false }])).toBe(true);
  });
});

describe('tooltip corner', () => {
  const area = { left: 0, top: 0, right: 1000, bottom: 400 };
  const size = { width: 200, height: 150 };
  const line = (yAt) => Array.from({ length: 100 }, (_, i) => ({ x: i * 10 + 5, top: yAt(i), bottom: yAt(i) + 10 }));
  const place = (candles, i, y, previous = null) => placeTooltip({ area, size, candles, cursor: { x: candles[i].x, y, barX: candles[i].x }, previous }).corner;
  const rising = line((i) => 380 - i * 3.6);

  it('takes a corner without candles', () => {
    expect(['left-top', 'right-bottom']).toContain(place(rising, 50, 200));
  });

  it('keeps its corner on small moves, leaves it when the cursor comes in', () => {
    expect(place(rising, 50, 200, 'right-bottom')).toBe('right-bottom');
    expect(place(rising, 51, 205, 'right-bottom')).toBe('right-bottom');
    expect(place(rising, 90, 350, 'right-bottom')).toBe('left-top');
  });

  it('with no free corner goes to the side away from the cursor', () => {
    const full = rising.map((c) => ({ ...c, top: 0, bottom: 400 }));
    expect(place(full, 80, 200)).toMatch(/^left/);
    expect(place(full, 10, 200)).toMatch(/^right/);
    // just past the middle: no jump
    expect(place(full, 53, 200, 'right-top')).toMatch(/^right/);
  });
});
