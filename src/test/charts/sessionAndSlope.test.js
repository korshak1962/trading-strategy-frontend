// The run session and the bars per year come from the server (any timeframe, stage 0): the chart
// only reads them, and an older server without the fields gives no shading and no slope.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { offSessionTimes, outsideSessionText } from '../../components/charts/workspace/runSession';
import { formatSlopePctYear, slopePctYear } from '../../components/channelExplorer/format';
import { createSessionShadeLayer, offSessionRuns } from '../../components/charts/workspace/layers/sessionShadeLayer';
import ChannelsPanel from '../../components/indicatorsChart/ChannelsPanel';
import { toBarTime } from '../../components/charts/workspace/bars';

vi.mock('../../theme/theme', async (original) => ({ ...(await original()), readToken: () => '#000' }));

const bar = (date, inRunSession) => ({ date, open: 1, high: 1, low: 1, close: 1, ...(inRunSession === undefined ? {} : { inRunSession }) });
const day = '2026-10-02T';

describe('offSessionTimes', () => {
  it('takes the mark of each bar and never its clock time', () => {
    const us = [bar(`${day}08:30:00`, false), bar(`${day}09:30:00`, true), bar(`${day}15:30:00`, true), bar(`${day}16:30:00`, false)];
    expect([...offSessionTimes(us)]).toEqual([toBarTime(`${day}08:30:00`), toBarTime(`${day}16:30:00`)]);
    const moex = [bar(`${day}09:00:00`, false), bar(`${day}18:00:00`, true), bar(`${day}19:00:00`, false)];
    expect([...offSessionTimes(moex)]).toEqual([toBarTime(`${day}09:00:00`), toBarTime(`${day}19:00:00`)]);
  });

  it('shades nothing without the mark: DAY bars, an older server, no bars', () => {
    expect(offSessionTimes([bar(`${day}09:00:00`), bar(`${day}23:00:00`)]).size).toBe(0);
    expect(offSessionTimes([]).size).toBe(0);
    expect(offSessionTimes(null).size).toBe(0);
  });
});

describe('session texts', () => {
  it('use the words of the server, or no times at all', () => {
    expect(outsideSessionText('10:00-18:50 Moscow')).toBe('outside the strategy run session (10:00-18:50 Moscow)');
    expect(outsideSessionText(null)).toBe('outside the strategy run session');
  });

  it('the tooltip row stands on off-session bars only', () => {
    const times = [1, 2, 3, 4];
    const offSession = new Set([1, 4]);
    expect(offSessionRuns(times, offSession)).toEqual([[0, 0], [3, 3]]);
    const layer = createSessionShadeLayer();
    layer.attach({ candleData: () => times.map((time) => ({ time })), subscribePanes: () => () => {} });
    layer.update({ offSession, rule: '10:00-18:50 Moscow' });
    expect(layer.tooltipRows(1)).toEqual([]);
    expect(layer.tooltipRows(3)).toEqual([{
      label: 'Off session', note: 'outside the strategy run session (10:00-18:50 Moscow) — no strategy decision on this bar',
    }]);
    layer.update({ offSession, rule: null });
    expect(layer.tooltipRows(0)[0].note).toBe('outside the strategy run session — no strategy decision on this bar');
  });
});

describe('slope per year', () => {
  const hour = { timeframe: 'HOUR', slopePctPerBar: 0.0001, logPrice: true };

  it('is counted on the bars per year of the response, so it differs by market', () => {
    expect(slopePctYear(hour, { HOUR: 1764 })).toBeCloseTo(100 * Math.expm1(0.1764), 10);
    expect(formatSlopePctYear(hour, { HOUR: 1764, DAY: 252 })).toBe('+19.3 %/yr');
    expect(formatSlopePctYear(hour, { HOUR: 2268, DAY: 252 })).toBe('+25.5 %/yr');
  });

  it('a linear channel is normalised by its starting mid price', () => {
    const ch = { timeframe: 'DAY', slopePctPerBar: -0.1, logPrice: false, upperPoints: [{ price: 110 }], lowerPoints: [{ price: 90 }] };
    expect(slopePctYear(ch, { DAY: 252 })).toBeCloseTo(-25.2, 10);
  });

  it('is unknown, not guessed, when the server does not send the number', () => {
    for (const map of [undefined, null, {}, { DAY: 252 }, { HOUR: null }, { HOUR: 0 }]) {
      expect(slopePctYear(hour, map)).toBeNull();
      expect(formatSlopePctYear(hour, map)).toBeNull();
    }
  });

  it('the channel card shows it from the response and drops it on an older server', () => {
    const ch = {
      ...hour, startDate: '2026-01-02T10:00:00', endDate: '2026-02-02T10:00:00', direction: 1, depth: 0, status: 'CONFIRMED',
      upper: { anchorBarIndex: 1 }, lower: { anchorBarIndex: 2 }, score: 1, touchesUpper: 2, touchesLower: 2, widthPct: 0.05, widthAtr: 6,
    };
    const html = (barsPerYear) => renderToStaticMarkup(createElement(ChannelsPanel, {
      scrollToSelection: { current: false }, onToggleCard: () => {},
      overlay: {
        result: { channelsByTimeframe: { HOUR: [ch] }, ...(barsPerYear ? { barsPerYear } : {}) },
        tfs: ['HOUR'], visibleTfs: new Set(['HOUR']), toggleVisibleTf: () => {}, cards: [ch], channels: [ch],
        selectedKey: null, viewInfos: [], shown: { HOUR: [ch] },
      },
    }));
    expect(html({ HOUR: 1764 })).toContain('+19.3 %/yr');
    const old = html(null);
    expect(old).not.toContain('Slope');
    expect(old).toContain('6.00 ATR');
  });
});
