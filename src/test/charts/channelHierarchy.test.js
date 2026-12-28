// The Indicators Chart shows the current channel hierarchy only: the selection, its depth labels, the channel params
// without view B, yield limits and the constants block; old saved sets and links.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { currentHierarchy } from '../../components/channelExplorer/hierarchy';
import { shownChannels } from '../../components/indicatorsChart/useChannelsOverlay';
import { LABEL_ROW_PX, labelGap, labelRoom, layoutDepthLabels, rangeWithRoom } from '../../components/charts/workspace/layers/depthLabels';
import RecursiveParamsPanel, { RECURSIVE_DEFAULT_PARAMS } from '../../components/channelExplorer/RecursiveParamsPanel';
import { detectorApiParams, sanitizeItems } from '../../components/indicatorsChart/indicatorSet';
import { channelsRequestFromScreener, channelsRequestKey, formatHash, parseHash } from '../../navigation/route';

const LAST = '2026-12-24T09:00:00';
const ch = (id, parentId, depth, o = {}) => ({ id, parentId, depth, status: 'CONFIRMED', current: false, endDate: LAST, ...o });
const ids = (list) => list.map((c) => c.id);

describe('currentHierarchy', () => {
  // the shape of a real answer: two last leaves with their ancestors
  const answer = [
    ch('deadDraft', 'draft2', 5, { status: 'PROVISIONAL', endDate: '2026-12-03T09:00:00' }),
    ch('draft2', 'draft1', 4, { status: 'PROVISIONAL' }),
    ch('draft1', 'cur', 3, { status: 'PROVISIONAL' }),
    ch('cur', 'mid', 2, { current: true }),
    ch('mid', 'root', 1),
    ch('root', null, 0),
    ch('ended', 'mid', 2, { endDate: '2026-11-20T09:00:00' }),
    ch('endedDraft', 'ended', 3, { status: 'PROVISIONAL', endDate: '2026-11-20T09:00:00' }),
  ];

  it('keeps the current channel, its ancestors and the live drafts below it, in the order of the answer', () => {
    expect(ids(currentHierarchy(answer, LAST))).toEqual(['draft2', 'draft1', 'cur', 'mid', 'root']);
  });
  it('takes the latest end when the last bar is not told', () => {
    expect(ids(currentHierarchy(answer))).toEqual(['draft2', 'draft1', 'cur', 'mid', 'root']);
  });
  it('drops a draft that reaches the last bar outside the current channel', () => {
    const other = ch('sideDraft', 'mid', 2, { status: 'PROVISIONAL' });
    expect(ids(currentHierarchy([...answer, other], LAST))).not.toContain('sideDraft');
  });
  it('without a current channel: the deepest one reaching the last bar and its ancestors', () => {
    const list = answer.map((c) => ({ ...c, current: false }));
    expect(ids(currentHierarchy(list, LAST))).toEqual(['draft2', 'draft1', 'cur', 'mid', 'root']);
    expect(currentHierarchy([ch('old', null, 0, { endDate: '2020-01-01T09:00:00' })], LAST)).toEqual([]);
  });
  it('ends on a parent cycle and on empty input', () => {
    const loop = [ch('a', 'b', 1, { current: true }), ch('b', 'a', 0), ch('p', 'q', 2, { status: 'PROVISIONAL' }), ch('q', 'p', 3, { status: 'PROVISIONAL' })];
    expect(ids(currentHierarchy(loop, LAST))).toEqual(['a', 'b']);
    expect(currentHierarchy(null)).toEqual([]);
  });
  it('per timeframe, each with its own last bar; option off shows everything', () => {
    const week = ch('w', null, 0, { current: true, endDate: '2026-12-21T09:00:00' });
    const data = { channelsByTimeframe: { DAY: answer, WEEK: [week] }, viewInfo: { DAY: { lastProcessedBarDate: LAST }, WEEK: { lastProcessedBarDate: '2026-12-21T09:00:00' } } };
    const on = shownChannels(data, ['DAY', 'WEEK'], true);
    expect([on.shown.DAY.length, on.shown.WEEK.length]).toEqual([5, 1]);
    const off = shownChannels(data, ['DAY', 'WEEK'], false);
    expect([off.shown.DAY.length, off.hierarchy.DAY.length]).toEqual([8, 5]);
  });
});

describe('layoutDepthLabels', () => {
  const end = (depth, y, o = {}) => ({ key: `k${depth}`, x: 500, y, depth, tfRank: 3, tfLabel: null, color: 'c', ...o });
  const text = (row) => row.parts.map((p) => p.text).join(' ');
  const layout = (ends, height, width = 1000) => layoutDepthLabels(ends, { width, height, gap: 8 }, (t) => t.length * 7);

  it('no two rows overlap and no channel is lost when all the ends meet', () => {
    const ends = Array.from({ length: 9 }, (_, d) => [end(d, 100 + d), end(d, 130 + d * 7)]).flat();
    for (const height of [400, 200, 30]) {
      const rows = layout(ends, height);
      rows.slice(1).forEach((r, i) => expect(r.y - rows[i].y).toBeGreaterThanOrEqual(LABEL_ROW_PX));
      rows.forEach((r) => { expect(r.y).toBeGreaterThanOrEqual(LABEL_ROW_PX / 2); expect(r.y).toBeLessThanOrEqual(height - LABEL_ROW_PX / 2); });
    }
    const all = layout(ends, 400).map(text).join(' ');
    for (let d = 0; d < 9; d++) expect(all).toContain(`d${d}`);
  });
  it('a channel once a row, by depth; ends outside the pane have no label', () => {
    expect(layout([end(2, 50), end(0, 52), end(2, 55), end(1, 500), end(3, -5)], 400).map(text)).toEqual(['d0 d2']);
  });
  it('names the timeframe before its first label, the coarser first', () => {
    const ends = [end(1, 50, { key: 'a', tfLabel: 'Day' }), end(0, 51, { key: 'b', tfLabel: 'Day' }), end(0, 52, { key: 'c', tfLabel: 'Week', tfRank: 4 })];
    expect(layout(ends, 400).map(text)).toEqual(['Week d0 Day d0 d1']);
  });
  it('ends far apart in time are labelled apart', () => {
    expect(layout([end(0, 50, { x: 100 }), end(1, 50)], 400).map((r) => r.x)).toEqual([100, 500]);
  });
  it('columns do not chain: no label is a column away from its line', () => {
    const rows = layout([0, 60, 120, 180].map((x, d) => end(d, 50 + 40 * d, { x })), 400);
    expect(rows.map((r) => [text(r), r.x])).toEqual([['d0', 60], ['d1', 60], ['d2', 180], ['d3', 180]]);
  });
  it('wide rows of neighbouring columns do not overlap, also at the edge of the plot', () => {
    const week = (d, y, x) => end(d, y, { key: `w${d}`, x, tfLabel: 'Week', tfRank: 4 });
    const ends = [week(0, 50, 300), week(1, 52, 310), end(0, 50, { x: 385, tfLabel: 'Day' }), end(1, 60, { x: 390, tfLabel: 'Day' }), end(2, 55, { x: 470, tfLabel: 'Day' })];
    for (const width of [1000, 480]) {
      const rows = layout(ends, 200, width);
      expect(rows.flatMap((r) => r.parts)).toHaveLength(5);
      rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => {
        const apart = a.left + a.width <= b.left || b.left + b.width <= a.left || Math.abs(a.y - b.y) >= LABEL_ROW_PX - 1e-6;
        expect(apart).toBe(true);
      }));
      rows.forEach((r) => expect(r.left + r.width).toBeLessThanOrEqual(width));
    }
  });
});

describe('room for the depth labels', () => {
  it('is what the widest row at the last bar needs', () => {
    expect(labelRoom([{ x: 900, width: 100 }, { x: 900, width: 290 }, { x: 200, width: 400 }], 8, 902)).toBe(297);
    expect(labelRoom([], 8, 902)).toBe(0);
    expect(labelRoom([{ x: 200, width: 40 }], 8, 902)).toBe(0);
  });
  it('the label starts clear of a wide candle', () => {
    expect(labelGap(2)).toBe(8);
    expect(labelGap(40)).toBe(23);
  });
  it('the range leaves the room after the last bar, a third of the plot at most', () => {
    const o = { from: -0.5, last: 99, plot: 1000, minBarSpacing: 0.5 };
    expect(rangeWithRoom({ ...o, room: 0 })).toEqual({ from: -0.5, to: 99.5 });
    const { from, to } = rangeWithRoom({ ...o, room: 200 });
    expect((to - 99.5) * (1000 / (to - from))).toBeCloseTo(200);
    const wide = rangeWithRoom({ ...o, room: 900 });
    expect((wide.to - 99.5) * (1000 / (wide.to - wide.from))).toBeCloseTo(1000 / 3);
  });
  it('more bars than the plot can hold: the room keeps its size in px', () => {
    expect(rangeWithRoom({ from: -0.5, last: 9999, plot: 1000, room: 200, minBarSpacing: 0.5 }).to).toBe(9999.5 + 400);
  });
});

describe('channel params of the Indicators Chart', () => {
  const old = { coarserTfs: ['WEEK'], view: 'INCREMENTAL', lastActualChannelsOnly: true, detector: { ...RECURSIVE_DEFAULT_PARAMS, minAnnualYieldPct: -0.1, maxAnnualYieldPct: 0.1, minBars: 7 } };

  it('an older saved set opens without the view and the yield limits', () => {
    const { items, dropped } = sanitizeItems([{ id: 'c', kind: 'CHANNELS', params: old }], []);
    expect(dropped).toEqual([]);
    expect(items[0].params).toEqual({
      coarserTfs: ['WEEK'], lastActualChannelsOnly: true, detector: { coveragePct: 0.95, minBars: 7, minWidthPct: 0.05, logPrice: true },
    });
    expect(detectorApiParams(items[0].params.detector)).toMatchObject({ minBars: 7, minAnnualYieldPct: -5, maxAnnualYieldPct: 1e9 });
  });
  it('an older link: the view is ignored, the entry state without its yield limits', () => {
    const hash = '#/channels?ticker=SPY&tf=DAY&from=2024-01-01&to=2024-06-01&view=INCREMENTAL';
    const state = { channelsRequest: { ticker: 'SPY', from: '2024-01-01', to: '2024-06-01', timeframes: ['DAY'], view: 'INCREMENTAL', params: old.detector } };
    const route = parseHash(hash, state);
    expect(route.channels.params).toEqual({ coveragePct: 0.95, minBars: 7, minWidthPct: 0.05, logPrice: true });
    expect(route.channels).not.toHaveProperty('view');
    expect(formatHash(route)).toBe('#/channels?ticker=SPY&tf=DAY&from=2024-01-01&to=2024-06-01');
    expect(channelsRequestKey(parseHash(hash).channels)).toBe(channelsRequestKey(parseHash(hash.replace('INCREMENTAL', 'FULL')).channels));
  });
  it('from the Screener: the filter\'s detector params without its yield limits', () => {
    const req = channelsRequestFromScreener({ ticker: 'SPY', timeframe: 'DAY', startDate: '2020-01-01', endDate: '2024-06-01', params: old.detector });
    expect(req.params).toEqual({ coveragePct: 0.95, minBars: 7, minWidthPct: 0.05, logPrice: true });
  });

  const panel = (props) => renderToStaticMarkup(createElement(RecursiveParamsPanel, { params: RECURSIVE_DEFAULT_PARAMS, setParam: () => {}, onReset: () => {}, ...props }));
  it('the dialog says the draft rule in one line, with numbers when known', () => {
    const html = panel({ context: 'indicators', constants: { minConfirmBars: 10, minConfirmWidthAtr: 5, exitToleranceAtr: 0.5 } });
    expect(html).toContain('A new channel is a dashed draft until it is at least 10 bars long and 5 ATR wide. This rule is fixed, also in strategies: their Min channel width can only ask for more.');
    expect(html).not.toMatch(/Annual Yield|Confirmation constants/);
    expect(panel({ context: 'indicators' })).toContain('until it is long and wide enough. This rule is fixed');
  });
  it('the Screener filter and Stability keep the yield fields and the constants block', () => {
    for (const context of ['filter', undefined]) {
      const html = panel({ context });
      expect(html).toContain('Min Annual Yield (%)');
      expect(html).toContain('Max Annual Yield (%)');
      expect(html).toContain('Confirmation constants (fixed, read-only)');
      expect(html).toContain('Shown after a detection (the backend reports them).');
    }
  });
});
