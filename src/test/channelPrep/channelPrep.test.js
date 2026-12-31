// The long channel calculation in front of a run: the question, the progress, Cancel, joining, an older server.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FX from '../fixtures/channel_prep/channel_prep.json';
import {
  askChannelPrep, cancelChannelPrep, fetchChannelPrep, normalizePrepAnswer, normalizePrepJob,
} from '../../api/channelPrepApi';
import { CONFIRMED, createChannelPrep, IDLE_STATE, PHASE, startWithQuestion } from '../../components/channelPrep/channelPrepFlow';
import {
  aboutTime, clockTime, findingTitle, optimizeChannelsText, prepPercent, questionTexts, questionTitle,
} from '../../components/channelPrep/channelPrepText';
import ChannelPrepDialog from '../../components/channelPrep/ChannelPrepDialog';
import { ChannelPrepCard, ChannelPrepNotice } from '../../components/channelPrep/ChannelPrepPanel';
import { startOptimization, startScreening } from '../../api/strategyApi';
import OptimizationProgress from '../../components/OptimizationProgress';

const httpErr = (status, message = `HTTP ${status}`) => Object.assign(new Error(message), { status, detail: message });
const answer = (name) => normalizePrepAnswer(FX[name]);
const job = (name, patch = {}) => normalizePrepJob({ ...FX[name], ...patch });
const BODY = { ticker: 'SPY' };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** A flow on a scripted server: `ask` / `jobs` are answers in turn, the last one repeats; an Error is thrown. */
const setup = ({ ask, jobs = [], cancel }) => {
  const turn = (list) => {
    let i = 0;
    return vi.fn(async () => {
      const v = list[Math.min(i, list.length - 1)];
      i += 1;
      if (v instanceof Error) throw v;
      return v;
    });
  };
  const api = { ask: turn(ask), job: turn(jobs), cancel: cancel || vi.fn(async () => {}) };
  const states = [];
  const flow = createChannelPrep({ api, onState: (s) => states.push(s) });
  const begin = (kind = 'backtest') => {
    const out = { value: undefined };
    flow.start({ kind, body: BODY, form: 'F1' }).then((v) => { out.value = v; });
    return out;
  };
  return { api, flow, states, begin, now: () => states[states.length - 1] };
};

describe('start', () => {
  it('READY: the run starts at once, nothing is shown or asked again', async () => {
    const { api, flow, states, begin, now } = setup({ ask: [answer('ready')] });
    const go = begin();
    await tick();
    expect(go.value).toBe(true);
    flow.finish(true);
    await tick(60000);
    expect(api.ask).toHaveBeenCalledTimes(1);
    expect(api.job).not.toHaveBeenCalled();
    expect(states.some((s) => s.shown || s.question || s.said)).toBe(false);
    expect(now()).toEqual(IDLE_STATE);
  });

  it.each([404, 405, 400, 500, undefined])('the question fails (%s): the run goes on as without it', async (status) => {
    for (const kind of ['backtest', 'signals', 'preview', 'optimize']) {
      const { api, states, begin } = setup({ ask: [httpErr(status)] });
      const go = begin(kind);
      await tick(5000);
      expect(go.value).toBe(true);
      expect(api.job).not.toHaveBeenCalled();
      expect(states.some((s) => s.shown || s.question || s.reason)).toBe(false);
    }
  });

  it('short (the server started it): no question, the card only after 1 s, then the run', async () => {
    const { api, flow, begin, now } = setup({ ask: [answer('running')], jobs: [job('early'), job('progress'), job('done')] });
    const go = begin();
    await tick(900);
    expect(now()).toMatchObject({ phase: PHASE.FINDING, shown: false, said: '' });
    await tick(200);
    expect(now().shown).toBe(true);
    expect(now().question).toBe(null);
    await tick(1000);
    expect(go.value).toBe(true);
    expect(now()).toMatchObject({ phase: PHASE.RUNNING, shown: true, said: 'Running the backtest…' });
    const polls = api.job.mock.calls.length;
    flow.finish(true);
    expect(now()).toMatchObject({ phase: PHASE.IDLE, shown: false, said: 'The result is ready.' });
    await tick(30000);
    expect(api.job).toHaveBeenCalledTimes(polls); // no polling when nothing runs
  });

  it('ready before the card would appear: nothing flashes', async () => {
    const { flow, states, begin } = setup({ ask: [answer('running')], jobs: [job('done')] });
    const go = begin();
    await tick(500);
    expect(go.value).toBe(true);
    flow.finish(true);
    await tick(5000);
    expect(states.some((s) => s.shown || s.said)).toBe(false);
  });
});

describe('the question', () => {
  it('Not now: nothing is started, nothing stays on screen', async () => {
    const { api, flow, begin, now } = setup({ ask: [answer('confirm')] });
    const go = begin();
    await tick();
    expect(now()).toMatchObject({ phase: PHASE.ASKING, shown: false });
    expect(go.value).toBe(undefined);
    flow.decide(false);
    await tick(30000);
    expect(go.value).toBe(false);
    expect(now().phase).toBe(PHASE.IDLE);
    expect(api.ask).toHaveBeenCalledTimes(1);
    expect(api.job).not.toHaveBeenCalled();
    expect(api.cancel).not.toHaveBeenCalled();
  });

  it('Calculate and run: confirmed, the card at once, then the run', async () => {
    const { api, flow, states, begin } = setup({ ask: [answer('confirm'), answer('running')], jobs: [job('progress'), job('done')] });
    const go = begin();
    await tick();
    flow.decide(true);
    await tick();
    expect(states.find((s) => s.phase === PHASE.FINDING)).toMatchObject({ confirmed: true, question: null });
    expect(states.some((s) => s.shown && !s.job)).toBe(true);
    expect(api.ask.mock.calls.map((c) => c[1].confirm)).toEqual([false, true]);
    await tick(1000);
    expect(go.value).toBe(true);
  });

  it('Optimize: yes starts the ordinary job, no calculation is started or watched here', async () => {
    const { api, flow, begin, now } = setup({ ask: [answer('confirmOptimize')] });
    const go = begin('optimize');
    await tick();
    expect(api.ask).toHaveBeenCalledWith(BODY, { confirm: false, optimize: true });
    flow.decide(true);
    await tick(5000);
    expect(go.value).toBe(CONFIRMED);
    expect(api.ask).toHaveBeenCalledTimes(1);
    expect(api.job).not.toHaveBeenCalled();
    expect(now().shown).toBe(false);
  });

  it('the confirmed start fails: its reason, and no run', async () => {
    const { flow, begin, now } = setup({ ask: [answer('confirm'), httpErr(500, 'no prices')] });
    const go = begin();
    await tick();
    flow.decide(true);
    await tick();
    expect(go.value).toBe(false);
    expect(now()).toMatchObject({ phase: PHASE.FAILED, reason: 'no prices', shown: false });
  });
});

describe('while the channels are found', () => {
  const started = async (over = {}) => {
    const s = setup({ ask: [answer('confirm'), answer('running')], jobs: [job('progress')], ...over });
    const go = s.begin();
    await tick();
    s.flow.decide(true);
    await tick();
    return { ...s, go };
  };

  it('Cancel: asked once, no run, no more requests', async () => {
    const { api, flow, go, now } = await started({ jobs: [job('progress'), job('progress'), job('cancelled')] });
    flow.cancel();
    flow.cancel();
    expect(now().cancelling).toBe(true);
    await tick(3000);
    expect(api.cancel).toHaveBeenCalledTimes(1);
    expect(api.cancel).toHaveBeenCalledWith('cp-1');
    expect(go.value).toBe(false);
    expect(now()).toMatchObject({ phase: PHASE.CANCELLED, shown: false });
    const polls = api.job.mock.calls.length;
    await tick(30000);
    expect(api.job).toHaveBeenCalledTimes(polls);
  });

  it('Cancel just before the end: still no run', async () => {
    const { flow, go, now } = await started({ jobs: [job('progress'), job('done')] });
    flow.cancel();
    await tick(2000);
    expect(go.value).toBe(false);
    expect(now().phase).toBe(PHASE.CANCELLED);
  });

  it('Cancel before the job is known: sent as soon as it is', async () => {
    let release;
    const s = setup({ ask: [answer('confirm')], jobs: [job('cancelled')] });
    const go = s.begin();
    await tick();
    s.api.ask.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    s.flow.decide(true);
    await tick();
    s.flow.cancel();
    expect(s.api.cancel).not.toHaveBeenCalled();
    release(answer('running'));
    await tick();
    expect(s.api.cancel).toHaveBeenCalledWith('cp-1');
    expect(go.value).toBe(false);
  });

  it('Cancel does not reach the server: said, and it can be pressed again', async () => {
    const cancel = vi.fn(async () => {}).mockRejectedValueOnce(httpErr(502));
    const { flow, now } = await started({ cancel });
    flow.cancel();
    await tick(1500);
    expect(now()).toMatchObject({ cancelling: false, cancelFailed: true, phase: PHASE.FINDING });
    flow.cancel();
    expect(now()).toMatchObject({ cancelling: true, cancelFailed: false });
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('cancelled by another page: the same end', async () => {
    const { go, now } = await started({ jobs: [job('progress'), job('cancelled')] });
    await tick(1000);
    expect(go.value).toBe(false);
    expect(now().phase).toBe(PHASE.CANCELLED);
  });

  it('the job fails: its reason, no run', async () => {
    const { go, now } = await started({ jobs: [job('progress'), job('failed')] });
    await tick(1000);
    expect(go.value).toBe(false);
    expect(now()).toMatchObject({ phase: PHASE.FAILED, reason: 'prices are being updated' });
  });

  it('no answer: tries again and goes on; 404: the job is lost', async () => {
    const { go, now } = await started({ jobs: [job('progress'), httpErr(502), httpErr(undefined), job('progress'), httpErr(404)] });
    await tick(1000);
    expect(now()).toMatchObject({ noAnswer: true, phase: PHASE.FINDING });
    expect(now().job.done).toBe(9862); // the bar stays
    await tick(2000);
    expect(now().noAnswer).toBe(false);
    await tick(1000);
    expect(go.value).toBe(false);
    expect(now().phase).toBe(PHASE.LOST);
  });

  it('joins a running calculation without a question; two watchers of one job both run after it', async () => {
    const jobs = [job('progress'), job('done')];
    const a = setup({ ask: [answer('running')], jobs });
    const b = setup({ ask: [answer('running')], jobs });
    const [goA, goB] = [a.begin(), b.begin('preview')];
    await tick(1000);
    expect([goA.value, goB.value]).toEqual([true, true]);
    expect(a.states.concat(b.states).some((s) => s.question)).toBe(false);
    expect(b.api.job).toHaveBeenCalledWith('cp-1');
  });

  it('two timeframes: one percent over both, the heading follows', async () => {
    const { now } = await started({
      jobs: [job('progress', { timeframe: 'MIN5', done: 100, total: 400 }), job('progress', { timeframe: 'HOUR', done: 300, total: 400 })],
    });
    expect([findingTitle(now().job), prepPercent(now().job)]).toEqual(['Finding channels on 5 Min bars', 25]);
    expect(now().said).toBe('Finding channels, 25 %.');
    await tick(1000);
    expect([findingTitle(now().job), prepPercent(now().job)]).toEqual(['Finding channels on Hour bars', 75]);
    expect(now().said).toBe('Finding channels, 75 %.');
  });

  it('the time left changes at most once in 2 s', async () => {
    const { now } = await started({ jobs: [50, 40, 30, 20].map((secondsLeft) => job('progress', { secondsLeft })) });
    const seen = [now().job.secondsLeft];
    for (let i = 0; i < 3; i += 1) { await tick(1000); seen.push(now().job.secondsLeft); }
    expect(seen).toEqual([50, 50, 30, 30]);
  });

  it('the screen is left: the calculation is stopped, no more requests, no more state, no run', async () => {
    const { api, flow, states, go } = await started();
    const [polls, n] = [api.job.mock.calls.length, states.length];
    flow.dispose();
    await tick(30000);
    expect(api.job).toHaveBeenCalledTimes(polls);
    expect(states).toHaveLength(n);
    expect(go.value).toBe(null);
    expect(api.cancel.mock.calls).toEqual([['cp-1']]); // it would hold up the next one
  });

  it('another ticker is started: the first is let go, the second runs; reset lets go too', async () => {
    const { flow, begin, go, now } = await started({ ask: [answer('confirm'), answer('running'), answer('confirm')] });
    const second = begin();
    await tick();
    expect(go.value).toBe(null);
    expect(now().phase).toBe(PHASE.ASKING);
    flow.reset();
    await tick();
    expect(second.value).toBe(null);
    expect(now()).toEqual(IDLE_STATE);
  });

  it('a newer run: the old calculation is stopped once the new one is known, not when it is the same', async () => {
    const other = { ...answer('running'), jobId: 'cp-2' };
    const s = await started({ ask: [answer('confirm'), answer('running'), answer('running'), other] });
    const second = s.begin(); // other entry numbers, the same channels
    await tick();
    expect(s.api.cancel).not.toHaveBeenCalled();
    s.begin(); // other channels
    await tick();
    expect(second.value).toBe(null);
    expect(s.api.cancel.mock.calls).toEqual([['cp-1']]);
    s.flow.reset();
    expect(s.api.cancel.mock.calls).toEqual([['cp-1'], ['cp-2']]);
    await tick(30000);
    expect(s.now()).toEqual(IDLE_STATE);
  });

  it('left before the calculation is known: stopped as soon as it is; a finished one never', async () => {
    let release;
    const s = setup({ ask: [answer('ready')], jobs: [job('done')], cancel: vi.fn(async () => { throw httpErr(404); }) });
    s.api.ask.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    s.begin();
    s.flow.reset();
    expect(s.api.cancel).not.toHaveBeenCalled();
    release(answer('running'));
    await tick();
    expect(s.api.cancel.mock.calls).toEqual([['cp-1']]);
    s.api.ask.mockResolvedValueOnce(answer('running'));
    const go = s.begin();
    await tick();
    expect(go.value).toBe(true);
    s.flow.reset();
    s.flow.dispose();
    expect(s.api.cancel).toHaveBeenCalledTimes(1);
  });
});

describe('requests', () => {
  const server = (status, body) => {
    const fetch = vi.fn(async () => new Response(body == null ? null : JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetch);
    return { fetch, sent: () => JSON.parse(fetch.mock.calls[0][1].body) };
  };

  it('sends the run\'s own body with confirm; Optimize also its mode', async () => {
    let s = server(200, FX.confirm);
    expect((await askChannelPrep({ ticker: 'SPY', longOnly: true })).items).toHaveLength(2);
    expect(s.fetch.mock.calls[0][0]).toBe('/api/strategy/channel-prep');
    expect(s.sent()).toEqual({ ticker: 'SPY', longOnly: true, confirm: false });
    s = server(200, FX.ready);
    await askChannelPrep({ ticker: 'SPY' }, { optimize: true });
    expect(s.sent()).toEqual({ ticker: 'SPY', mode: 'OPTIMIZE', confirm: false });
  });

  it('progress and cancel', async () => {
    let s = server(200, FX.progress);
    expect(await fetchChannelPrep('cp-1')).toMatchObject({ status: 'RUNNING', done: 9862, secondsLeft: 17 });
    expect(s.fetch.mock.calls[0][0]).toBe('/api/strategy/channel-prep/cp-1');
    s = server(202, null);
    await cancelChannelPrep('cp-1');
    expect(s.fetch.mock.calls[0]).toEqual(['/api/strategy/channel-prep/cp-1/cancel', { method: 'POST' }]);
  });

  it('an unknown answer reads as READY', () => {
    for (const raw of [null, {}, { status: 'RUNNING' }, { status: 'X' }]) expect(normalizePrepAnswer(raw).status).toBe('READY');
  });
});

describe('texts', () => {
  it('time', () => {
    expect([3, 9.9, 10, 44, 90, 95, 245, 3580, 3700, 4800, 7200].map(aboutTime)).toEqual([
      'a few seconds', 'a few seconds', 'about 10 s', 'about 40 s', 'about 90 s', 'about 2 min', 'about 4 min',
      'about 1 h', 'about 1 h', 'about 1 h 20 min', 'about 2 h']);
    expect([aboutTime(null), clockTime(12), clockTime(3725)]).toEqual(['', '0:12', '1:02:05']);
  });

  it('the question; never "done once"', () => {
    expect(questionTitle(answer('confirm'))).toBe('Finding channels will take about 4 min');
    const run = questionTexts('backtest').join(' ');
    expect(run).toContain('The channels are then remembered: runs with other entry and exit numbers, an earlier end date or a larger Min channel width are fast.');
    expect(run).toContain('A smaller Min channel width, or one in the other unit (% or × ATR), needs a new calculation, and so do other numbers that decide what a channel is, such as Confirm bars, Confirm width or Coverage.');
    expect(run).not.toMatch(/once|Testing the combinations/);
    const opt = questionTexts('optimize').join(' ');
    expect(opt).toContain('Testing the combinations takes extra time.');
    expect(opt).toContain('remembered');
    expect(opt).not.toMatch(/once|times|again/);
  });

  const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
  it('dialog: the list, the buttons, a scroll above five lines', () => {
    const d = (question, kind = 'backtest') => html(createElement(ChannelPrepDialog, { question, kind, onDecide: () => {} }));
    const t = d(answer('confirm'));
    expect(t).toContain('role="alertdialog"');
    expect(t).toContain('SPY · 5 Min');
    expect(t).toContain('128,620 bars');
    expect(t).toContain('Calculate and run');
    expect(t).not.toContain('overflow-y-auto');
    const [item] = answer('confirm').items;
    expect(d({ estimateSeconds: 70, items: Array(6).fill(item) })).toContain('overflow-y-auto');
    expect(d(answer('confirmOptimize'), 'optimize')).toContain('Calculate and optimize');
  });

  const card = (patch, formChanged) => html(createElement(ChannelPrepCard, {
    state: { ...IDLE_STATE, kind: 'backtest', phase: PHASE.FINDING, shown: true, ...patch }, formChanged, onCancel: () => {},
  }));
  it('card: numbers, waiting, unknown time, cancelling, no answer, the run', () => {
    const t = card({ job: job('progress') });
    expect(t).toContain('Finding channels on Hour bars');
    expect(t).toContain('9,862 / 23,482 bars (42 %) · Elapsed 0:12 · about 20 s left');
    expect(t).toContain('aria-valuetext="42 %, about 20 s left"');
    expect(t).toContain('Then the backtest runs by itself.');
    expect(card({ job: job('early') })).toContain('time left: not known yet');
    expect(card({ job: job('queued') })).toContain('Waiting for another calculation to finish…');
    expect(card({ job: job('progress'), cancelling: true })).toContain('Cancelling…');
    expect(card({ job: job('progress'), noAnswer: true })).toContain('No answer from the server. Trying again…');
    expect(card({ job: job('progress') }, true)).toContain('The form has changed. This run uses the earlier numbers.');
    const run = card({ phase: PHASE.RUNNING, job: job('progress') });
    expect(run).toContain('Running the backtest…');
    expect(run).not.toContain('channel-prep-cancel');
  });

  it('after it', () => {
    const n = (patch, hasPrevious) => html(createElement(ChannelPrepNotice, { state: { ...IDLE_STATE, kind: 'signals', ...patch }, hasPrevious }));
    expect(n({ phase: PHASE.CANCELLED }, true)).toContain('Cancelled. Nothing was run; the previous result is unchanged.');
    expect(n({ phase: PHASE.CANCELLED })).toContain('Cancelled. Nothing was run.');
    expect(n({ phase: PHASE.LOST })).toContain('The calculation was lost because the server restarted. Press Show Signals again.');
    expect(n({ phase: PHASE.FAILED, reason: 'no prices' })).toContain('Channels could not be calculated: no prices');
    expect(n({})).toBe('');
  });

  it('Optimize card: the channel phase only while channels are found', () => {
    const o = (j) => html(createElement(OptimizationProgress, { job: j, logLines: [], onStop: () => {} }));
    expect(o(FX.optimizeJob)).toContain('Finding channels on Hour bars (2 of 2)…');
    // nothing is tested yet: a stop leaves no result
    expect(o(FX.optimizeJob)).toContain('there will be no result');
    expect(o(FX.optimizeJob)).not.toContain('keep best so far');
    expect(o({ ...FX.optimizeJob, channels: undefined, phase: 'GRID', done: 5 })).toContain('Stop — keep best so far');
    expect(o({ ...FX.optimizeJob, channels: undefined })).toContain('Loading prices and preparing the grid…');
    expect(optimizeChannelsText({ ...FX.optimizeJob.channels, index: 1, count: 1 })).toBe('Finding channels on Hour bars…');
  });
});

describe('more than 100 channel calculations', () => {
  const RAW = { status: 'CONFIRM', estimateSeconds: 420, pairs: 1231, maxPairs: 100, items: [{ ticker: 'SPY', timeframe: 'HOUR', bars: 12043, widths: 1231 }] };
  const REFUSED = { error: 'CHANNEL_CONFIRM_PAIRS', message: 'This search has 1231 pairs', ...RAW };
  const dialog = (raw, kind = 'optimize') => renderToStaticMarkup(createElement(ChannelPrepDialog, { question: normalizePrepAnswer(raw), kind, onDecide: () => {} }));

  it('one dialog: the calculations, the time, run them all or go back', () => {
    const h = dialog(RAW);
    expect(h).toContain('This search needs 1,231 different channel calculations');
    expect(h).toContain('about 7 min together');
    expect(h).toContain('Up to 100 calculations start without this question.');
    expect(h).toContain('12,043 bars · 1,231 calculations');
    expect(h).toContain('Run all 1,231 calculations');
    expect(h).toContain('Change the ranges');
    expect(h).toContain('Testing the combinations takes extra time.');
  });
  it('the limit is the server\'s; up to it the dialog is the one about the time', () => {
    for (const raw of [{ ...RAW, pairs: 100 }, { ...RAW, maxPairs: 2000 }, { ...RAW, pairs: 100, maxPairs: undefined }, { ...RAW, pairs: undefined, maxPairs: undefined }]) {
      const h = dialog(raw);
      expect(h).toContain('Finding channels will take about 7 min');
      expect(h).toContain('Calculate and optimize');
      expect(h).not.toContain('Run all');
    }
  });

  const server = (...answers) => {
    const f = vi.fn(async () => {
      const [status, body] = answers[Math.min(f.mock.calls.length, answers.length) - 1];
      return { status, ok: status < 300, json: async () => body };
    });
    vi.stubGlobal('fetch', f);
    return f;
  };
  const urls = (f) => f.mock.calls.map((c) => c[0]);

  it('agreed before the start: one start with confirm, no second question, the body does not carry it', async () => {
    const f = server([202, { jobId: 'o1', total: 5 }]);
    const ask = vi.fn();
    expect(await startWithQuestion((o) => startOptimization(BODY, o), ask, true)).toEqual({ jobId: 'o1', total: 5 });
    expect(urls(f)).toEqual(['/api/strategy/optimize-jobs?confirm=true']);
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual(BODY);
    expect(ask).not.toHaveBeenCalled();
  });
  it('the start asks by itself (428): asked once, then started with confirm', async () => {
    const f = server([428, REFUSED], [202, { jobId: 's1', total: 5 }]);
    const ask = vi.fn(async () => true);
    expect(await startWithQuestion((o) => startScreening(BODY, o), ask)).toEqual({ jobId: 's1', total: 5 });
    expect(urls(f)).toEqual(['/api/strategy/screening-jobs', '/api/strategy/screening-jobs?confirm=true']);
    expect(ask.mock.calls).toEqual([[normalizePrepAnswer(RAW)]]);
  });
  it('go back: nothing is started; the next start asks again', async () => {
    const f = server([428, REFUSED]);
    const ask = vi.fn(async () => false);
    expect(await startWithQuestion((o) => startOptimization(BODY, o), ask)).toBeNull();
    expect(await startWithQuestion((o) => startOptimization(BODY, o), ask)).toBeNull();
    expect(urls(f)).toEqual(['/api/strategy/optimize-jobs', '/api/strategy/optimize-jobs']);
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it('a server that keeps asking ends in an error, not in a loop', async () => {
    server([428, REFUSED]);
    await expect(startWithQuestion((o) => startOptimization(BODY, o), async () => true)).rejects.toThrow('did not accept');
  });

  it('the flow shows a question of the start and gives the answer back', async () => {
    const { api, flow, now } = setup({ ask: [answer('ready')] });
    const answers = [];
    flow.ask({ kind: 'screening', question: normalizePrepAnswer(RAW) }).then((v) => answers.push(v));
    await tick();
    expect(now()).toMatchObject({ phase: PHASE.ASKING, kind: 'screening', question: { pairs: 1231 } });
    flow.decide(true);
    await tick();
    expect(now()).toEqual({ ...IDLE_STATE, kind: 'screening' });
    flow.ask({ kind: 'screening', question: normalizePrepAnswer(RAW) }).then((v) => answers.push(v));
    await tick();
    flow.decide(false);
    await tick();
    flow.ask({ kind: 'screening', question: normalizePrepAnswer(RAW) }).then((v) => answers.push(v));
    await tick();
    flow.reset();
    await tick();
    expect(answers).toEqual([true, false, null]);
    expect(api.ask).not.toHaveBeenCalled();
  });
});
