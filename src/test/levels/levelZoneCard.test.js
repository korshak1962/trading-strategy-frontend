// The touches of the selected level zone: named by the chart's bars or by whole weeks, on every chart timeframe.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import LevelZoneCard from '../../components/indicatorsChart/LevelZoneCard';

const touch = (sourceTf, touchDate) => ({ sourceTf, touchDate, side: 'FROM_BELOW', kind: 'PIVOT', price: 100, bounceAtr: 1 });
const rows = (timeframe, ...touches) => {
  const html = renderToStaticMarkup(createElement(LevelZoneCard, { zone: { id: 1, low: 99, high: 101, touches }, timeframe, onClose: () => {} }));
  return [...html.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td>/g)].map((m) => [m[1], m[2]]);
};

it('a bar of an intraday chart has its time, a week only its date', () => {
  expect(rows('HOUR', touch('HOUR', '2026-12-21T09:30:00'), touch('WEEK', '2026-10-09T15:30:00')))
    .toEqual([['2026-12-21 09:30', 'Hour'], ['2026-10-09', 'Week']]);
  expect(rows('MIN5', touch('MIN5', '2026-12-21T09:35:00'))).toEqual([['2026-12-21 09:35', '5 Min']]);
});

it('Day, Week and Month charts: the date; on Month every touch is a month', () => {
  expect(rows('DAY', touch('DAY', '2026-12-21T09:00:00'), touch('WEEK', '2026-10-09T09:00:00'))).toEqual([['2026-12-21', 'Day'], ['2026-10-09', 'Week']]);
  expect(rows('WEEK', touch('WEEK', '2026-10-05T09:00:00'))).toEqual([['2026-10-05', 'Week']]);
  expect(rows('MONTH', touch('MONTH', '2026-10-01T09:00:00'), touch('WEEK', '2026-07-01T09:00:00'))).toEqual([['2026-10-01', 'Month'], ['2026-07-01', 'Month']]);
});

it('status, side and kind in words, no codes', () => {
  const zone = {
    id: 1, low: 99, high: 101, status: 'ACTIVE',
    touches: [touch('DAY', '2026-12-21T09:00:00'), { ...touch('DAY', '2026-12-22T09:00:00'), side: 'FROM_ABOVE', kind: 'FLIP_SUPPORT' },
      { ...touch('DAY', '2026-12-23T09:00:00'), side: null, kind: 'SOME_NEW_KIND' }],
  };
  const html = renderToStaticMarkup(createElement(LevelZoneCard, { zone, timeframe: 'DAY', onClose: () => {} }));
  ['Active', 'From below', 'Swing', 'From above', 'Held as support', 'some new kind', '<td>–</td>'].forEach((text) => expect(html).toContain(text));
  expect(html).not.toMatch(/ACTIVE|FROM_|PIVOT|FLIP_|_KIND/);
});
