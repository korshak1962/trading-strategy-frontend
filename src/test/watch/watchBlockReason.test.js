// Why a case cannot be watched: the timeframes are the server's WATCH rule, never a list of the app.
import { afterEach, expect, it } from 'vitest';
import { watchBlockReason } from '../../components/watch/format';
import { setTimeframes, timeframeCodes } from '../../api/timeframes';
import timeframes from '../fixtures/timeframes/timeframes.json';

afterEach(() => setTimeframes(timeframes));
const blocked = () => timeframeCodes().filter((timeframe) => watchBlockReason({ timeframe, longOnly: true }));

it('intraday cases are blocked with the reason of the server', () => {
  expect(blocked()).toEqual(['MIN5', 'HOUR']);
  expect(watchBlockReason({ timeframe: 'HOUR', longOnly: true })).toBe('This case runs on Hour and cannot be watched: '
    + 'prices arrive once a day after the close, so an intraday signal would come too late. Watch a Day, Week or Month case.');
});

it('without the rule no timeframe is blocked; a case that is not long-only still is', () => {
  setTimeframes({ ...timeframes, rules: timeframes.rules.filter((r) => r.feature !== 'WATCH') });
  expect(blocked()).toEqual([]);
  expect(watchBlockReason({ timeframe: 'DAY', longOnly: false })).toContain('not long-only');
});
