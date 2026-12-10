// src/helper/guideTranslation.js
//
// On-demand translation of guide sections (screener logs/agents/architect.md guide_translation
// §3.2, §3.4): the per-section state of the guide page and the request queue (max 2 requests in
// flight, the target section first, then the rest of the opened section in order). Pure logic, the
// API call and the timers are injected; GuidePage renders the states.
//
// Section states: idle → queued → translating → translated | fallback | failed | changed | cap |
// busy | unavailable. `failed` and `busy` (after its one automatic retry) offer Retry.

export const BUSY_RETRY_MS = 5000;
export const MAX_IN_FLIGHT = 2;

/** The local time a reset ISO instant is shown as (null when missing / invalid). */
export const fmtResetTime = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

/**
 * The section state of a failed /translate request (httpClient error shape).
 * @returns {{state: string, resetsAt?: string|null, page?: 'unavailable'|'unsupported'}}
 *   `page` = the whole page is affected (bar disabled / hidden)
 */
export const translateErrorState = (err) => {
  if (!err || err.status === undefined || err.status === null) return { state: 'failed' };
  const reason = err.reason || err.body?.reason || null;
  if (err.status === 400 && reason === 'HELPER_LANG_UNSUPPORTED') return { state: 'idle', page: 'unsupported' };
  if (err.status === 503 || err.code === 'HELPER_UNAVAILABLE') return { state: 'unavailable', page: 'unavailable' };
  if (err.code === 'HELPER_DAILY_CAP') return { state: 'cap', resetsAt: err.body?.resetsAt ?? null };
  if (err.status === 429 || err.code === 'HELPER_BUSY') return { state: 'busy' };
  if (err.status === 404) return { state: 'changed' };
  return { state: 'failed' };
};

/**
 * Whether a /translate response is the unit asked for: the server answers with the unit's own
 * `section` / `occurrence` (fields missing → assumed equal).
 */
export const sameUnit = (res, unit) => (res?.section == null || res.section === unit.slug)
  && (res?.occurrence == null || Number(res.occurrence) === unit.occurrence);

/** The English text under a section heading for a state (null = none). */
export const unitStateText = (view) => {
  switch (view?.state) {
    case 'fallback': return 'This section could not be translated reliably; shown in English.';
    case 'cap': {
      const t = fmtResetTime(view.resetsAt);
      return `Today's AI limit is reached; translation is available again${t ? ` after ${t}` : ' tomorrow'}.`;
    }
    case 'unavailable': return 'Translation is not available right now.';
    case 'changed': return 'This section changed; reload the page.';
    case 'failed': return 'Translation failed.';
    case 'busy': return view.retrying ? 'Busy, retrying…' : 'The translator is busy.';
    default: return null;
  }
};

/** States whose note offers Retry. */
export const canRetry = (view) => view?.state === 'failed' || (view?.state === 'busy' && !view.retrying);

/**
 * The request queue of one guide file.
 * @param {Object} deps
 * @param {(req: {file, section, occurrence, lang}) => Promise<Object>} deps.translate
 * @param {() => void} deps.onChange called after every state change
 * @param {(page: 'unavailable'|'unsupported') => void} [deps.onPage] the whole page is affected
 * @param {Function} [deps.setTimer] setTimeout
 * @param {Function} [deps.clearTimer] clearTimeout
 */
export const createTranslationQueue = ({
  file, translate, onChange, onPage = () => {}, setTimer = setTimeout, clearTimer = clearTimeout,
  maxInFlight = MAX_IN_FLIGHT, busyRetryMs = BUSY_RETRY_MS,
}) => {
  const views = new Map(); // `${lang}|${unitKey}` → {state, response?, resetsAt?, retrying?, busyTries}
  let queue = [];          // [{unit, lang}]
  let inFlight = 0;
  const timers = new Set();
  let stopped = false;

  const id = (lang, unit) => `${lang}|${unit.key}`;
  const get = (lang, unit) => views.get(id(lang, unit)) || { state: 'idle' };
  const set = (lang, unit, v) => views.set(id(lang, unit), { ...get(lang, unit), ...v });
  const busyWith = (s) => s === 'queued' || s === 'translating' || s === 'translated' || s === 'fallback';

  const dropQueued = (lang, state, extra = {}) => {
    queue.forEach((q) => { if (q.lang === lang) set(q.lang, q.unit, { state, ...extra }); });
    queue = queue.filter((q) => q.lang !== lang);
  };

  const pump = () => {
    while (!stopped && inFlight < maxInFlight && queue.length) {
      const { unit, lang } = queue.shift();
      if (get(lang, unit).state !== 'queued') continue;
      set(lang, unit, { state: 'translating', retrying: false });
      inFlight += 1;
      Promise.resolve()
        .then(() => translate({ file, section: unit.slug, occurrence: unit.occurrence, lang }))
        .then((res) => {
          if (!sameUnit(res, unit)) {
            // the server resolved the request to another unit: its guide differs from the page's
            set(lang, unit, { state: 'changed', busyTries: 0 });
          } else if (res?.status === 'TRANSLATED' && typeof res.markdown === 'string') {
            set(lang, unit, { state: 'translated', response: res, busyTries: 0 });
          } else {
            set(lang, unit, { state: 'fallback', response: res ?? null, busyTries: 0 });
          }
        }, (err) => {
          const r = translateErrorState(err);
          if (r.state === 'busy') {
            const tries = (get(lang, unit).busyTries || 0) + 1;
            if (tries === 1) {
              set(lang, unit, { state: 'busy', retrying: true, busyTries: tries });
              const t = setTimer(() => {
                timers.delete(t);
                if (stopped || get(lang, unit).state !== 'busy') return;
                set(lang, unit, { state: 'queued' });
                queue.unshift({ unit, lang });
                onChange();
                pump();
              }, busyRetryMs);
              timers.add(t);
            } else {
              set(lang, unit, { state: 'busy', retrying: false, busyTries: 0 });
            }
            return;
          }
          set(lang, unit, { state: r.state, resetsAt: r.resetsAt ?? null });
          if (r.state === 'cap') dropQueued(lang, 'cap', { resetsAt: r.resetsAt ?? null });
          if (r.page) {
            dropQueued(lang, 'idle');
            onPage(r.page);
          }
        })
        .finally(() => {
          inFlight -= 1;
          if (!stopped) {
            onChange();
            pump();
          }
        });
    }
  };

  return {
    /** The view of a section in a language ({state: 'idle'} when never requested). */
    view: (lang, unit) => get(lang, unit),

    /**
     * Queues sections, in order, ahead of what is already queued (the target section first).
     * Translated / in-flight / queued sections are skipped; a failed one is queued again.
     */
    enqueue(units, lang) {
      const add = (units || []).filter((u) => u?.key && !busyWith(get(lang, u).state));
      if (!add.length) return;
      add.forEach((u) => set(lang, u, { state: 'queued' }));
      queue = [...add.map((unit) => ({ unit, lang })), ...queue];
      onChange();
      pump();
    },

    /** Queued sections go back to idle (Show English); in-flight requests finish and are kept. */
    cancelQueued() {
      queue.forEach((q) => set(q.lang, q.unit, { state: 'idle' }));
      queue = [];
      timers.forEach((t) => clearTimer(t));
      timers.clear();
      views.forEach((v, k) => { if (v.state === 'busy') views.set(k, { ...v, state: 'idle', retrying: false }); });
      onChange();
    },

    /** Stops everything (the page unmounts). */
    dispose() {
      stopped = true;
      timers.forEach((t) => clearTimer(t));
      timers.clear();
      queue = [];
    },
  };
};
