// Charts of a long 5 Min history: dates are read once, a crowded view is thinned, the range slider keeps the exact
// window, and the zone bands are those of the plain walk over every bar.
import { describe, expect, it } from 'vitest';
import {
  barTimesMs, itemsBetween, nearestBarIndex, sortedByTime, valueAtMs, valuesBetween,
} from '../../utils/timeIndex';
import { isDense, rowsToWindow, sliderRowsOf, sliderStep, thinCandles, thinLine, windowToRows } from '../../utils/thinning';
import { buildLevelZoneRuns, levelZoneRunsOf, normalizeLevelZoneSegments, selectNearest, slotEdges } from '../../utils/levelZones';

const random = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const dateOf = (i) => new Date(Date.UTC(2026, 0, 5, 9, 30) + i * 300000).toISOString().slice(0, 19);
const msOf = (i) => Date.UTC(2026, 0, 5, 9, 30) + i * 300000;
const list = (n) => Array.from({ length: n }, (_, i) => ({ date: dateOf(i), value: i % 7 === 3 ? null : i }));

describe('times of a list', () => {
  it('are read once, and a part of the list knows its own', () => {
    const points = list(50);
    expect(barTimesMs(points)).toBe(barTimesMs(points));
    const part = itemsBetween(points, msOf(10), msOf(20));
    expect(part).toEqual(points.slice(10, 21));
    expect(barTimesMs(part)[0]).toBe(msOf(10));
    expect(itemsBetween(points, msOf(0), msOf(49))).toBe(points);
    expect(itemsBetween(points, msOf(10) + 1, msOf(11) - 1)).toEqual([]);
    expect(itemsBetween(points, msOf(60), msOf(70))).toEqual([]);
    expect(itemsBetween(undefined, 0, 1)).toEqual([]);
  });

  it('a list out of order or with a broken date is filtered as before', () => {
    const mixed = [2, 0, 1].map((i) => ({ date: dateOf(i) }));
    expect(itemsBetween(mixed, msOf(1), msOf(2))).toEqual([mixed[0], mixed[2]]);
    expect(sortedByTime(mixed)).toEqual([mixed[1], mixed[2], mixed[0]]);
    expect(itemsBetween([{ date: 'x' }, { date: dateOf(1) }], msOf(0), msOf(2))).toHaveLength(1);
  });

  it('values: gaps are left out, the last of two points of one time counts', () => {
    expect(valuesBetween(list(10), msOf(2), msOf(5)).map((p) => p.value)).toEqual([2, 4, 5]);
    expect(valueAtMs(list(10), msOf(4))).toBe(4);
    expect(valueAtMs(list(10), msOf(3))).toBeUndefined();
    expect(valueAtMs(list(10), msOf(4) + 1)).toBeUndefined();
    expect(valueAtMs([{ date: dateOf(1), value: 5 }, { date: dateOf(1), value: 6 }], msOf(1))).toBe(6);
  });

  it('the nearest drawn bar equals a search over all of them', () => {
    const times = [0, 10, 20, 100, 110, 300];
    const plain = (ms, from, to) => {
      const any = times.some((t) => t >= from && t <= to);
      let best = -1;
      times.forEach((t, i) => {
        if (any && (t < from || t > to)) return;
        if (best === -1 || Math.abs(t - ms) < Math.abs(times[best] - ms)) best = i;
      });
      return best;
    };
    [[0, 300], [10, 100], [21, 99], [105, 400], [-50, -10]].forEach(([from, to]) => {
      for (let ms = -20; ms <= 320; ms += 5) expect(nearestBarIndex(times, ms, from, to)).toBe(plain(ms, from, to));
    });
    expect(nearestBarIndex([], 5, 0, 9)).toBe(-1);
  });
});

describe('a crowded view', () => {
  it('is one with more than two bars per pixel', () => {
    expect(isDense(3000, 1500)).toBe(false);
    expect(isDense(3001, 1500)).toBe(true);
  });

  it('one candle per pixel with the extremes of its bars', () => {
    const prices = [[10, 12, 9, 11], [11, 15, 10, 14], [14, 14, 5, 6], [6, 8, 6, 7]].map(([open, high, low, close]) => ({ open, high, low, close }));
    expect(thinCandles(prices, (i) => i / 3)).toEqual([
      { x: 0.5, open: 10, high: 15, low: 5, close: 6 }, { x: 1.5, open: 6, high: 8, low: 6, close: 7 }]);
  });

  it('a line keeps first, lowest, highest and last per pixel, its gaps and its pieces', () => {
    const values = [5, 1, 9, 6, NaN, NaN, 3, 3, 4, 8];
    const at = (starts) => thinLine(0, 9, (i) => values[i], (i) => i / 10, starts);
    expect(at()).toEqual([0, 1, 2, 3, 4, 6, 9]);
    expect(at((i) => i === 8)).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9]);
    const rnd = random(5);
    const many = Array.from({ length: 20000 }, () => rnd());
    const kept = thinLine(0, many.length - 1, (i) => many[i], (i) => (i / many.length) * 300);
    expect(kept.length).toBeLessThanOrEqual(1200);
    expect(kept).toEqual([...new Set(kept)].sort((a, b) => a - b));
    expect(Math.max(...kept.map((i) => many[i]))).toBe(Math.max(...many));
  });
});

describe('the range slider of a long history', () => {
  const bars = 130299;
  const step = sliderStep(bars, 1500);
  const rows = sliderRowsOf(Array.from({ length: bars }, (_, i) => i), step);
  const move = (window, dStart, dEnd) => {
    const was = windowToRows(window, step, bars, rows.length);
    return rowsToWindow({ startIndex: was.startIndex + dStart, endIndex: was.endIndex + dEnd }, window, step, bars, rows.length);
  };

  it('has at most two rows per pixel, first and last bar included; a short one is not touched', () => {
    expect(rows.length).toBeLessThanOrEqual(3001);
    expect([rows[0], rows[rows.length - 1]]).toEqual([0, bars - 1]);
    expect(sliderStep(2000, 1500)).toBe(1);
    const short = [1, 2, 3];
    expect(sliderRowsOf(short, 1)).toBe(short);
    expect(rowsToWindow({ startIndex: 5, endIndex: 9 }, { startIndex: 4, endIndex: 8 }, 1, 2000, 2000)).toEqual({ startIndex: 5, endIndex: 9 });
  });

  it('a handle that is not dragged keeps its bar, a dragged window its length', () => {
    const window = { startIndex: 50001, endIndex: 50301 };
    expect(move(window, 0, 0)).toBe(window);
    expect(move(window, -10, 0)).toEqual({ startIndex: rows[Math.round(50001 / step) - 10], endIndex: 50301 });
    expect(move(window, 0, 5).startIndex).toBe(50001);
    expect(move(window, 20, 20)).toEqual({ startIndex: 50001 + 20 * step, endIndex: 50301 + 20 * step });
    const toStart = -windowToRows(window, step, bars, rows.length).startIndex;
    expect(move(window, toStart, toStart)).toEqual({ startIndex: 0, endIndex: 300 });
    const toEnd = rows.length - 1 - windowToRows(window, step, bars, rows.length).endIndex;
    expect(move(window, toEnd, toEnd)).toEqual({ startIndex: bars - 301, endIndex: bars - 1 });
  });
});

// The selection written out bar by bar, as it was before it was made fast
const plainRuns = (bars, raw, { nearestN, showWeak, allStrong }) => {
  const segments = normalizeLevelZoneSegments(raw);
  const times = bars.map((b) => Date.parse(`${b.date}Z`));
  const { left, right } = slotEdges(times);
  const runs = [];
  const open = new Map();
  for (let i = 1; i < bars.length; i += 1) {
    const covering = segments.filter((s) => s.fromMs <= times[i] && s.toMs >= times[i]);
    const strong = covering.filter((s) => s.strong);
    const nearest = new Set(selectNearest(strong, bars[i - 1].close, nearestN));
    const selected = new Set(allStrong ? strong : nearest);
    if (showWeak) selectNearest(covering.filter((s) => !s.strong), bars[i - 1].close, nearestN).forEach((s) => selected.add(s));
    covering.forEach((s) => { if (s.trigger) selected.add(s); });
    selected.forEach((s) => {
      const faint = allStrong && s.strong && !s.trigger && !nearest.has(s);
      const key = `${s.key}${faint}`;
      const run = open.get(key);
      if (run && run.endIndex === i - 1) { run.endIndex = i; run.endMs = right[i]; return; }
      const fresh = {
        zoneId: s.zoneId, low: s.low, high: s.high, strong: s.strong, armed: s.armed, outlined: s.trigger,
        startIndex: i, endIndex: i, startMs: left[i], endMs: right[i], segment: s, ...(allStrong ? { faint } : {}),
      };
      runs.push(fresh);
      open.set(key, fresh);
    });
  }
  return runs;
};

it('zone bands: the same as bar by bar, in the same order, for every setting', () => {
  const rnd = random(11);
  let close = 100;
  const bars = Array.from({ length: 400 }, (_, i) => { close += rnd() - 0.5; return { date: dateOf(i), close }; });
  const raw = Array.from({ length: 300 }, (_, k) => {
    const from = Math.floor(rnd() * 399);
    const low = 92 + Math.round(rnd() * 32) / 2; // equal edges happen
    return {
      zoneId: k % 40, from: dateOf(from), to: k % 50 === 0 ? null : dateOf(Math.min(399, from + Math.floor(rnd() * 60))), low, high: low + rnd() * 2,
      strong: rnd() > 0.4, armed: rnd() > 0.8, trigger: rnd() > 0.93,
    };
  });
  [0, 1, 2, 5].forEach((nearestN) => [false, true].forEach((showWeak) => [false, true].forEach((allStrong) => {
    const options = { nearestN, showWeak, allStrong };
    expect(buildLevelZoneRuns(bars, raw, options)).toEqual(plainRuns(bars, raw, options));
  })));
});

it('zone bands are kept for the last settings of a result', () => {
  const prices = Array.from({ length: 30 }, (_, i) => ({ date: dateOf(i), close: 10 }));
  const zones = [{ zoneId: 1, from: dateOf(2), to: dateOf(9), low: 9, high: 11, strong: true },
    { zoneId: 2, from: dateOf(4), to: dateOf(20), low: 12, high: 13, strong: false }];
  const runs = levelZoneRunsOf(prices, zones, { nearestN: 1 });
  expect(runs).toEqual(buildLevelZoneRuns(prices, zones, { nearestN: 1 }));
  const weak = levelZoneRunsOf(prices, zones, { nearestN: 1, showWeak: true });
  expect(weak).toEqual(buildLevelZoneRuns(prices, zones, { nearestN: 1, showWeak: true }));
  expect(weak).toHaveLength(2);
  expect(levelZoneRunsOf(prices, zones, { nearestN: 1 })).toBe(runs);
  expect(levelZoneRunsOf(prices.slice(), zones, { nearestN: 1 })).not.toBe(runs); // other bars
});
