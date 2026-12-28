// src/components/common/rateLoad.js
//
// "Load rates" outside the Downloader (screener designer_yield_2y_v1.md §6.3, architect_yield_2y_v1.md §6.4):
// starts the load of the series a run missed, follows it and says how it ended. No React, for the tests.
import { describeApiError } from '../../api/httpClient';

/** The warning of a run whose conditions met a day without a stored rate. */
export const RATE_MISSING = 'RATE_MISSING';
/** What "Load rates" loads when a warning names no series (architect §6.4). */
const CONDITION_SERIES = ['US2Y'];

const POLL_MS = 2000;
// after the click the server may need a moment before a series says LOADING
const START_MS = 10000;
const MAX_POLL_ERRORS = 3;

export const INITIAL_RATE_LOAD = Object.freeze({ phase: 'IDLE', text: null });

/**
 * What the warnings miss: `{codes, lastMissing}`, or null when none is about a rate. `lastMissing` is null when the
 * server lists only the first of the missing days: the load is then judged by the state of the series.
 */
export const missingRatesOf = (entries) => {
  const items = (entries || []).filter((e) => e?.code === RATE_MISSING);
  if (!items.length) return null;
  const codes = [...new Set(items.map((e) => e.series).filter(Boolean))];
  const dates = items.flatMap((e) => e.missingDates || []).sort();
  const all = items.every((e) => !(e.missingTotal > (e.missingDates || []).length));
  return { codes: codes.length ? codes : CONDITION_SERIES, lastMissing: (all && dates[dates.length - 1]) || null };
};

const trimmed = (s) => String(s).trim().replace(/\.$/, '');

/** `day`: the missing day. With newer values behind it the last value says nothing: the day is named instead. */
const failed = (cause, lastValueDate, day = null) => {
  const hole = !!day && !!lastValueDate && lastValueDate >= day;
  const last = lastValueDate ? ` The last value is of ${lastValueDate}.` : '';
  const missing = trimmed(cause).includes(day) ? '' : ` The value of ${day} is missing.`;
  return { phase: 'FAILED', text: `Could not load the rates: ${trimmed(cause)}.${hole ? missing : last}` };
};

// older values of a series may still be loading: its newest one is there
const LOADED_STATUSES = ['UP_TO_DATE', 'LOADING_HISTORY', 'PAUSED'];

/** How a finished load of one series is told: LOADED, NOT_PUBLISHED or FAILED. */
export const rateLoadOutcome = (s, lastMissing) => {
  const day = s.expectedDate || lastMissing;
  if (s.status === 'FAILED' || s.status === 'REFUSED') {
    return failed(s.error || (s.status === 'REFUSED' ? 'the source sent a value that cannot be right' : 'the source did not answer'), s.lastValueDate, lastMissing || day);
  }
  // a day before the newest value can still be missing: the server then says BEHIND and names the day
  if (s.status === 'BEHIND') {
    return failed(day ? `the source has no value of ${day}` : 'no newer value was found', s.lastValueDate, day);
  }
  const covered = lastMissing ? !!s.lastValueDate && s.lastValueDate >= lastMissing : LOADED_STATUSES.includes(s.status);
  if (covered) return { phase: 'LOADED', text: `Rates are loaded up to ${s.lastValueDate}. These results are from before.` };
  if (s.status === 'NOT_PUBLISHED') {
    return {
      phase: 'NOT_PUBLISHED',
      text: `The yield${day ? ` of ${day}` : ''} is not published yet${s.publicationHint ? ` (${s.publicationHint})` : ''}.`,
    };
  }
  return failed(lastMissing ? `the source has no value of ${lastMissing}` : 'no newer value was found', s.lastValueDate);
};

/**
 * One "Load rates" of a result.
 * @param {{fetchRates: () => Promise<Object|null>, loadRates: (codes: string[]) => Promise<void>}} api
 * @param {(state: {phase: string, text: string|null}) => void} set
 * @returns {{load: (missing: {codes: string[], lastMissing: string|null}) => Promise<void>, stop: () => void}}
 */
export const createRateLoad = (api, set) => {
  let stopped = false;
  let wake = null;
  const pause = () => new Promise((resolve) => {
    const timer = setTimeout(resolve, POLL_MS);
    wake = () => { clearTimeout(timer); resolve(); };
  });

  const seriesOf = async (codes) => {
    const rates = await api.fetchRates();
    const list = codes.map((code) => rates?.series?.find((s) => s.code === code));
    if (list.some((s) => !s)) throw new Error('the server does not know this series');
    return list;
  };

  const follow = async (codes, before) => {
    const deadline = Date.now() + START_MS;
    const seen = new Set();
    let errors = 0;
    while (!stopped) {
      await pause();
      if (stopped) return null;
      try {
        const list = await seriesOf(codes);
        errors = 0;
        list.forEach((s, i) => { if (s.status === 'LOADING' || s.lastCheckAt !== before[i].lastCheckAt) seen.add(s.code); });
        const started = seen.size === codes.length || Date.now() >= deadline;
        if (started && list.every((s) => s.status !== 'LOADING')) return list;
      } catch (err) {
        errors += 1;
        if (errors >= MAX_POLL_ERRORS) throw err;
      }
    }
    return null;
  };

  const load = async ({ codes, lastMissing }) => {
    set({ phase: 'LOADING', text: 'Loading rates…' });
    try {
      const before = await seriesOf(codes);
      try {
        await api.loadRates(codes);
      } catch (err) {
        if (err.status !== 409) throw err; // 409: the same load already runs, follow it
      }
      const list = await follow(codes, before);
      if (stopped || !list) return;
      const outcomes = list.map((s) => rateLoadOutcome(s, lastMissing));
      set(outcomes.find((o) => o.phase !== 'LOADED') || outcomes[0]);
    } catch (err) {
      if (!stopped) set(failed(describeApiError(err)));
    }
  };

  return { load, stop: () => { stopped = true; wake?.(); } };
};
