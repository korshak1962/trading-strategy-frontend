// Selecting a bar of the strategy chart and the place of its tooltip.
import { describe, expect, it } from 'vitest';
import { clickHelpText, isClick, keyIsForeign, signalHitRadius, stepBar, toggleBar, viewWithBar } from '../../utils/barSelection';
import { placeTooltip } from '../../utils/tooltipPlacement';

describe('bar selection', () => {
  it('the chart help promises the channel of a candle only where the chart draws it', () => {
    const backtest = clickHelpText({ barsSelectable: true, channelOnBar: true, signalChannels: true });
    expect(backtest).toContain('the channel on that bar and why nothing fired');
    const preview = clickHelpText({ barsSelectable: true, channelOnBar: false, signalChannels: true });
    expect(preview).toContain('Click a signal to see the channels its rule read');
    expect(preview).toContain('any other candle to see why nothing fired on that bar;');
    expect(preview).not.toContain('the channel on that bar');
    expect(clickHelpText({ barsSelectable: true, channelOnBar: false, signalChannels: false })).not.toContain('channel');
    expect(clickHelpText({ barsSelectable: false })).not.toContain('any other candle');
  });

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

  it('never stays over the cursor or its candle when another corner is clear', () => {
    // no free corner, a wide tooltip as tall as the pane: it would reach from the right over the middle
    const full = rising.map((c) => ({ ...c, top: 0, bottom: 400 }));
    const tall = { width: 480, height: 380 };
    for (let i = 0; i < 100; i += 1) {
      ['right-top', 'right-bottom', 'left-top', 'left-bottom', null].forEach((previous) => {
        const { x } = full[i];
        const p = placeTooltip({ area, size: tall, candles: full, cursor: { x, y: 200, barX: x }, previous });
        const avoidable = x > 8 + tall.width || x < 1000 - 8 - tall.width;
        if (avoidable) expect(x < p.left || x > p.left + tall.width, `${previous} at ${x}`).toBe(true);
      });
    }
  });

  it('prefers covering the cursor to covering its candle when one of them is unavoidable', () => {
    const candles = [{ x: 500, top: 20, bottom: 60 }];
    const p = placeTooltip({ area, size: { width: 900, height: 200 }, candles, cursor: { x: 500, y: 300, barX: 500 }, previous: 'left-top' });
    expect(p.corner).toMatch(/-bottom$/);
  });

  it('does not alternate between top and bottom corners that nearly coincide', () => {
    // every other candle is under one of the two corners only
    const candles = line((i) => (i % 3 === 0 ? 0 : 389));
    let previous = null;
    const seen = new Set();
    for (let i = 5; i < 45; i += 1) {
      const p = placeTooltip({ area, size: { width: 250, height: 360 + (i % 5) }, candles, cursor: { x: candles[i].x, y: 200, barX: candles[i].x }, previous });
      previous = p.corner;
      seen.add(`${p.corner} ${p.top}`);
    }
    expect([...seen]).toEqual(['right-top 8']);
  });

  it('a longer text on one bar does not move it to another corner', () => {
    // at the bottom right a short tooltip fits under the candles, a long one reaches them
    const candles = line((i) => (i < 60 ? 380 : 150));
    const at = (height, usualSize) => placeTooltip({
      area, size: { width: 200, height }, usualSize, candles, cursor: { x: candles[50].x, y: 100, barX: candles[50].x }, previous: 'right-bottom',
    }).corner;
    expect(at(150, size)).toBe('right-bottom');
    expect(at(260, size)).toBe('right-bottom');
    expect(at(260, undefined)).toBe('left-top');
  });

  it('does not jump back beside the cursor right after leaving it', () => {
    // the cursor over the free bottom right corner's column, the tooltip already on the crowded left
    const candles = line((i) => (i < 60 ? 200 : 50)).map((c) => (c.x < 600 ? { ...c, top: 0, bottom: 400 } : c));
    expect(place(candles, 90, 60, 'left-top')).toMatch(/^left/);
    expect(place(candles, 70, 60, 'left-top')).toBe('right-bottom');
    // a wider text of a neighbouring bar would reach the cursor there
    expect(placeTooltip({ area, size, widest: 320, candles, cursor: { x: candles[70].x, y: 60, barX: candles[70].x }, previous: 'left-top' }).corner).toMatch(/^left/);
  });

  it('keeps a corner whose crowding hovers around the limit', () => {
    // 11 of 21 candles under the right corners, 10 of 21 under the left ones
    const candles = line((i) => ((i >= 79 && i % 2 === 1) || (i < 22 && i % 2 === 0) ? 0 : 380));
    const first = place(candles, 50, 200, 'right-top');
    expect(first).toBe('right-top');
  });
});
