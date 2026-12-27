// src/components/downloader/ratesState.js
//
// Texts of the "Rates" block (screener logs/agents/designer_yield_2y_v1.md §6.1, §6.2) and its
// polling, without React, so both are testable. Contract: architect_yield_2y_v1.md §6.4.

const TONE = {
  green: 'bg-green-100 text-green-800',
  amber: 'bg-amber-100 text-amber-800',
  blue: 'bg-blue-100 text-blue-800',
  red: 'bg-red-100 text-red-800',
  grey: 'bg-gray-100 text-gray-600',
};

const STATUS = {
  UP_TO_DATE: { label: 'up to date', tone: TONE.green },
  NOT_PUBLISHED: { label: 'not published yet', tone: TONE.grey },
  BEHIND: { label: 'behind', tone: TONE.amber },
  LOADING: { label: 'loading', tone: TONE.blue },
  LOADING_HISTORY: { label: 'loading history', tone: TONE.blue },
  PAUSED: { label: 'paused', tone: TONE.grey },
  FAILED: { label: 'failed', tone: TONE.red },
  REFUSED: { label: 'value refused', tone: TONE.red },
  NEVER_LOADED: { label: 'not loaded yet', tone: TONE.grey },
  OFF: { label: 'off', tone: TONE.grey },
};

const ZONE_SHORT = { 'America/New_York': 'ET', 'Europe/Moscow': 'MSK' };
const zoneShort = (zone) => ZONE_SHORT[zone] || zone || '';

const num = (n) => Number(n).toLocaleString('en-US');

// "2026-12-27T10:02:31" → "2026-12-27 10:02"; never converted to another time zone
const wallClock = (v) => String(v).replace('T', ' ').slice(0, 16);

/** "2026-12-27 10:02 ET", null without a time. */
export const zonedTime = (v, zone) => (v ? `${wallClock(v)} ${zoneShort(zone)}`.trim() : null);

/** "4.85 %", null without a value. */
export const rateValue = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(2)} %` : null);

const usedInText = (usedIn) => (Array.isArray(usedIn) ? usedIn.join(', ') : usedIn || '');
const isDisplayOnly = (s) => !/condition/i.test(usedInText(s.usedIn));
// TODO step F3: the chart does not draw the series that say only "chart" yet; then the cell is `usedInText` again
export const NOT_DRAWN_YET = 'shown here only';
/** The "Used in" cell. */
export const usedInCell = (s) => (isDisplayOnly(s) ? NOT_DRAWN_YET : usedInText(s.usedIn));

/** A switched-off series: its stored value is no longer kept current. */
export const isRateOff = (s) => s.enabled === false || s.status === 'OFF';

const sentence = (text) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

// "20:05", with the date when the next try is on another day than the check
const nextTry = (s) => {
  const next = wallClock(s.nextTryAt);
  return s.lastCheckAt && next.slice(0, 10) === wallClock(s.lastCheckAt).slice(0, 10) ? next.slice(11) : next;
};

const failedText = (s) => {
  const cause = (s.error || `${s.source || 'The source'} did not answer`).trim().replace(/\.$/, '');
  const checked = zonedTime(s.lastCheckAt, s.zone);
  return [
    `${cause}${checked ? ` (${checked})` : ''}.`,
    `Stored values are kept${s.nextTryAt ? `; next try at ${nextTry(s)}` : ''}.`,
    isDisplayOnly(s) ? 'Runs are not affected.' : null,
  ].filter(Boolean).join(' ');
};

const detailOf = (s, status) => {
  switch (status) {
    case 'NOT_PUBLISHED':
      return `${s.expectedDate ? `${s.expectedDate} is` : 'The next value is'} not published yet${s.publicationHint ? ` (${s.publicationHint})` : ''}`;
    case 'BEHIND':
      if (s.expectedDate) return `value of ${s.expectedDate} is missing`;
      return s.lastValueDate ? `no value after ${s.lastValueDate}` : 'no value yet';
    case 'FAILED':
      return failedText(s);
    case 'REFUSED':
      return [
        sentence(s.error || 'The source sent a value that cannot be right'),
        'It was not stored.',
        isDisplayOnly(s) ? 'Runs are not affected.' : null,
      ].filter(Boolean).join(' ');
    case 'OFF':
      return s.lastValueDate ? 'Stored values are kept.' : null;
    default:
      return null;
  }
};

/** The Status cell of a series: { label, tone, detail, canRetry }. */
export const rateStatus = (s) => {
  const status = isRateOff(s) ? 'OFF' : s.status;
  const known = STATUS[status] || { label: status ? String(status).toLowerCase().replaceAll('_', ' ') : '—', tone: TONE.grey };
  return { ...known, detail: detailOf(s, status), canRetry: status === 'FAILED' || status === 'REFUSED' };
};

const timeLeft = (h) => {
  if (!(h.perMinute > 0) || !(h.totalEstimate > h.done)) return null;
  const minutes = Math.max(1, Math.round((h.totalEstimate - h.done) / h.perMinute));
  return minutes < 60 ? `about ${minutes} min left` : `about ${Math.round(minutes / 60)} h left`;
};

/** The history line of a series: { pct, text, paused }; null when no history load is open. */
export const rateHistory = (s) => {
  const h = s.history;
  if (!h || isRateOff(s) || !['RUNNING', 'PAUSED'].includes(h.state)) return null;
  const paused = h.state === 'PAUSED';
  const done = h.done ?? 0;
  const days = h.totalEstimate > 0 ? `${num(done)} of about ${num(h.totalEstimate)} days` : `${num(done)} days`;
  const pct = h.totalEstimate > 0 ? Math.min(100, (100 * done) / h.totalEstimate) : 0;
  const text = [
    `${paused ? 'paused at ' : ''}${days}${h.oldestDate ? `, back to ${h.oldestDate}` : ''}`,
    h.skipped > 0 ? `${num(h.skipped)} ${h.skipped === 1 ? 'day' : 'days'} skipped` : null,
    paused ? null : 'runs in the background',
    paused ? null : timeLeft(h),
  ].filter(Boolean).join(' · ');
  return { pct, text, paused };
};

export const LOADING_POLL_MS = 2000;
export const HISTORY_POLL_MS = 5000;
export const IDLE_POLL_MS = 60000;
export const RETRY_MS = 5000;
// After a click the server may need a moment before a series says LOADING
const AFTER_CLICK_MS = 10000;

const pollDelay = (rates, sinceClickMs) => {
  const series = rates?.series ?? [];
  if (sinceClickMs < AFTER_CLICK_MS || series.some((s) => s.status === 'LOADING')) return LOADING_POLL_MS;
  return series.some((s) => s.history?.state === 'RUNNING') ? HISTORY_POLL_MS : IDLE_POLL_MS;
};

export const INITIAL_RATES_STATE = {
  phase: 'LOADING', // LOADING | READY | UNAVAILABLE (a backend without rates: the block is not shown)
  rates: null,
  pollError: null,
  busy: false,
  actionError: null,
  notice: null,
};

/**
 * Reads the state of the rates now and then again and again, faster while something loads.
 * @param {{fetchRates: () => Promise<object|null>}} api
 * @param {(patch: object) => void} patch changes of INITIAL_RATES_STATE
 * @returns {{start: Function, stop: Function, run: (action: () => Promise<void>) => Promise<void>}}
 */
export const createRatesFlow = (api, patch) => {
  let timer = null;
  let stopped = false;
  let latest = 0; // an answer older than the last request is dropped
  let rates = null;
  let clickedAt = -Infinity;
  let failed = false;

  const schedule = () => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, failed ? RETRY_MS : pollDelay(rates, Date.now() - clickedAt));
  };

  const refresh = async () => {
    clearTimeout(timer);
    latest += 1;
    const mine = latest;
    try {
      const answer = await api.fetchRates();
      if (stopped || mine !== latest) return;
      if (!answer) {
        patch({ phase: 'UNAVAILABLE' });
        return;
      }
      rates = answer;
      failed = false;
      patch({ phase: 'READY', rates, pollError: null });
    } catch (err) {
      if (stopped || mine !== latest) return;
      if (err.status === 404) {
        patch({ phase: 'UNAVAILABLE' });
        return;
      }
      failed = true;
      patch({ pollError: err.message });
    }
    schedule();
  };

  function tick() {
    if (typeof document !== 'undefined' && document.hidden) schedule();
    else refresh();
  }

  const run = async (action) => {
    patch({ busy: true, actionError: null, notice: null });
    try {
      await action();
    } catch (err) {
      if (err.status === 409) patch({ notice: err.detail || 'These rates are being loaded already.' });
      else patch({ actionError: err.message });
    }
    if (stopped) return;
    clickedAt = Date.now();
    await refresh();
    if (!stopped) patch({ busy: false });
  };

  return {
    start: refresh,
    stop: () => { stopped = true; clearTimeout(timer); },
    run,
  };
};
