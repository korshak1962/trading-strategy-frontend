// src/components/channelPrep/channelPrepFlow.js
//
// The channels of a run first, then the run (Backtest, Signals, Preview, Optimize):
//   const go = await flow.start({kind, body, form});
//   true = run now, then flow.finish(ok); false = do not run; null = replaced by a newer start or reset;
//   CONFIRMED (Optimize) = run now, the user said yes: the start of the job says so to the server.
// The start of an Optimize / Screening job can ask by itself (more pairs of Confirm bars and Confirm width than run
// without a question): startWithQuestion() asks it with flow.ask(), at most one question in a run.
// The server says what is long: READY → run at once; RUNNING → progress (shown after 1 s); CONFIRM → the
// question first. A question the server cannot answer (an older one: 404) never stops a run. One request
// at a time, and only while a calculation is watched. A calculation nobody here waits for any more is stopped
// on the server, where only one works at a time. Pure (no React): useChannelPrep.js holds the state.
import { askChannelPrep, cancelChannelPrep, fetchChannelPrep, PREP_STATUS } from '../../api/channelPrepApi';
import { describeApiError } from '../../api/httpClient';
import { findingTitle, kindText, prepPercent, PREP_KIND } from './channelPrepText';

export const PHASE = Object.freeze({
  IDLE: 'IDLE', CHECKING: 'CHECKING', ASKING: 'ASKING', FINDING: 'FINDING', RUNNING: 'RUNNING',
  CANCELLED: 'CANCELLED', LOST: 'LOST', FAILED: 'FAILED',
});

export const IDLE_STATE = Object.freeze({
  phase: PHASE.IDLE,
  kind: null,
  form: null,        // the caller's signature of the form this run was started with
  question: null,    // ASKING: {estimateSeconds, pairs, maxPairs, items}
  job: null,         // the last progress
  shown: false,      // the progress card is on screen
  confirmed: false,  // the user answered the question (the focus goes to Cancel)
  cancelling: false,
  cancelFailed: false,
  noAnswer: false,   // the last progress request failed
  reason: null,      // FAILED
  said: '',          // for screen readers: start, every 25 %, the run, the end
});

/** What `start` answers when the user agreed to the question of an Optimize. */
export const CONFIRMED = 'CONFIRMED';

const POLL_MS = 1000;
const SHOW_AFTER_MS = 1000;
const LEFT_EVERY_MS = 2000; // the time left changes at most once in 2 s

const API = { ask: askChannelPrep, job: fetchChannelPrep, cancel: cancelChannelPrep };

export const createChannelPrep = ({ onState = () => {}, api = API } = {}) => {
  let state = IDLE_STATE;
  let run = null; // the start being served; a newer one or reset() replaces it

  const put = (next) => { state = next; onState(state); };
  const patch = (r, p) => { if (run === r) put({ ...state, ...p }); };
  // Calculations let go of. The next start may need the same one: they are stopped once it knows its own
  const left = new Set();
  const stopLeft = () => {
    if (run && !run.known) return;
    left.forEach((id) => { if (id !== run?.jobId) Promise.resolve(api.cancel(id)).catch(() => {}); });
    left.clear();
  };
  const drop = () => {
    const r = run;
    run = null;
    if (!r) return;
    if (r.jobId) left.add(r.jobId);
    clearTimeout(r.showTimer);
    clearTimeout(r.pollTimer);
    r.wake?.();
    r.decide?.(false);
  };
  const end = (r, phase, extra) => {
    clearTimeout(r.showTimer);
    run = null;
    put({ ...IDLE_STATE, kind: state.kind, phase, ...extra });
    return false;
  };
  const cancelled = (r) => end(r, PHASE.CANCELLED, { said: 'Cancelled.' });
  const go = (r) => {
    if (r.cancel) return cancelled(r);
    r.jobId = null; // done, nothing to stop
    clearTimeout(r.showTimer);
    patch(r, state.shown
      ? { phase: PHASE.RUNNING, said: kindText(state.kind).running, noAnswer: false }
      : { ...IDLE_STATE, kind: state.kind });
    return true;
  };

  const show = (r) => {
    if (run === r && !state.shown) patch(r, { shown: true, said: findingTitle(state.job) });
  };

  const sendCancel = async (r) => {
    try {
      await api.cancel(r.jobId);
    } catch (err) {
      // 404: the job is gone, the next progress request ends it
      if (run !== r || err?.status === 404) return;
      r.cancel = false;
      patch(r, { cancelling: false, cancelFailed: true });
    }
  };

  // The progress for the card: the time left jumps at most once in 2 s; 25 / 50 / 75 % are said
  const progress = (r, job) => {
    let secondsLeft = job.secondsLeft;
    const before = state.job?.secondsLeft ?? null;
    if (secondsLeft !== null && before !== null && Date.now() - r.leftAt < LEFT_EVERY_MS) secondsLeft = before;
    else r.leftAt = Date.now();
    const quarter = Math.min(3, Math.floor((prepPercent(job) ?? 0) / 25));
    const milestone = quarter > r.quarter;
    if (milestone) r.quarter = quarter;
    patch(r, {
      job: { ...job, secondsLeft }, noAnswer: false,
      ...(milestone && state.shown ? { said: `Finding channels, ${quarter * 25} %.` } : {}),
    });
  };

  const watch = async (r) => {
    for (;;) {
      let job = null;
      try {
        job = await api.job(r.jobId);
      } catch (err) {
        if (run !== r) return null;
        if (err?.status === 404) {
          return r.cancel ? cancelled(r) : end(r, PHASE.LOST, { said: 'The calculation was lost.' });
        }
        patch(r, { noAnswer: true });
      }
      if (run !== r) return null;
      if (job) {
        if (job.status === 'DONE') return go(r);
        if (job.status === 'CANCELLED') return cancelled(r);
        if (job.status === 'FAILED') {
          return r.cancel ? cancelled(r) : end(r, PHASE.FAILED, { reason: job.reason, said: 'Channels could not be calculated.' });
        }
        progress(r, job);
      }
      await new Promise((res) => { r.wake = res; r.pollTimer = setTimeout(res, POLL_MS); });
      if (run !== r) return null;
    }
  };

  /** One question to the server: its answer; a calculation started for a run dropped meanwhile is let go of. */
  const question = async (r, body, opts) => {
    r.known = false;
    let answer = null;
    try {
      answer = await api.ask(body, opts);
    } finally {
      r.known = true;
      if (answer?.status === PREP_STATUS.RUNNING) {
        if (run === r) r.jobId = answer.jobId;
        else left.add(answer.jobId);
      }
      stopLeft();
    }
    return answer;
  };

  const newRun = () => ({ cancel: false, jobId: null, known: false, leftAt: 0, quarter: 0, decide: null, wake: null, showTimer: null, pollTimer: null });

  /** Shows the question → the user's yes / no. */
  const decision = async (r, asked) => {
    const yes = await new Promise((res) => {
      r.decide = res;
      patch(r, { phase: PHASE.ASKING, question: asked });
    });
    r.decide = null;
    return yes;
  };

  /**
   * A question the start of a job answered with (428).
   * @param {{kind: string, question: Object}} req
   * @returns {Promise<boolean|null>} null = replaced by a newer start or reset
   */
  const ask = async ({ kind, question: asked }) => {
    drop();
    const r = newRun();
    r.known = true;
    run = r;
    put({ ...IDLE_STATE, kind });
    const yes = await decision(r, asked);
    if (run !== r) return null;
    end(r, PHASE.IDLE);
    return yes;
  };

  /**
   * @param {{kind: string, body: Object, form?: string}} req `body` the run's own request body
   * @returns {Promise<boolean|null>}
   */
  const start = async ({ kind, body, form = null }) => {
    drop();
    const r = newRun();
    run = r;
    const optimize = kind === PREP_KIND.OPTIMIZE;
    put({ ...IDLE_STATE, phase: PHASE.CHECKING, kind, form });
    let answer = null;
    try {
      answer = await question(r, body, { confirm: false, optimize });
    } catch {
      // no such endpoint, or a request the run itself is refused for with its own words
    }
    if (run !== r) return null;

    if (answer?.status === PREP_STATUS.CONFIRM) {
      const yes = await decision(r, answer);
      if (run !== r) return null;
      if (!yes) return end(r, PHASE.IDLE);
      if (optimize) return go(r) && CONFIRMED; // the ordinary job finds the channels itself
      patch(r, { phase: PHASE.FINDING, question: null, confirmed: true });
      show(r);
      try {
        answer = await question(r, body, { confirm: true, optimize });
      } catch (err) {
        if (run !== r) return null;
        if (r.cancel) return cancelled(r);
        return end(r, PHASE.FAILED, { reason: describeApiError(err), said: 'Channels could not be calculated.' });
      }
      if (run !== r) return null;
    }

    if (optimize || answer?.status !== PREP_STATUS.RUNNING) return go(r);
    patch(r, { phase: PHASE.FINDING });
    if (!state.shown) r.showTimer = setTimeout(() => show(r), SHOW_AFTER_MS);
    if (r.cancel) sendCancel(r);
    return watch(r);
  };

  return {
    start,
    ask,
    /** The answer to the question. */
    decide: (yes) => { run?.decide?.(yes); },
    cancel: () => {
      const r = run;
      if (!r || r.cancel || state.phase !== PHASE.FINDING) return;
      r.cancel = true;
      patch(r, { cancelling: true, cancelFailed: false });
      if (r.jobId) sendCancel(r); // else as soon as the job is known
    },
    /** The run itself ended. */
    finish: (ok = true) => {
      if (state.phase !== PHASE.RUNNING && state.phase !== PHASE.IDLE) return;
      const shown = state.shown;
      run = null;
      put({ ...IDLE_STATE, said: shown && ok ? 'The result is ready.' : '' });
    },
    /** Forget the run and what is shown of it; its calculation is stopped. */
    reset: () => { drop(); stopLeft(); put(IDLE_STATE); },
    /** The screen is left: its calculation is stopped, no more state. (Closing the page does not come here.) */
    dispose: () => { onState = () => {}; drop(); stopLeft(); },
  };
};

/**
 * Starts a job; when the server wants the user's yes first, asks once and starts again with it. The yes is for this start only.
 * @param {(opts: {confirm: boolean}) => Promise<Object>} start the API call; `{question}` = the server asks
 * @param {(question: Object) => Promise<boolean|null>} ask shows the question
 * @param {boolean} [confirmed] the user has already agreed: no second question
 * @returns {Promise<Object|null>} the answer of the start; null = not started
 */
export const startWithQuestion = async (start, ask, confirmed = false) => {
  let res = await start({ confirm: confirmed });
  if (res?.question && !confirmed) {
    if (!(await ask(res.question))) return null;
    res = await start({ confirm: true });
  }
  if (res?.question) throw new Error('The server did not accept the confirmation');
  return res;
};
