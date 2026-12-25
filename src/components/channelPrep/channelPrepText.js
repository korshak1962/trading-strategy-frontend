// src/components/channelPrep/channelPrepText.js
//
// Words of the long channel calculation: the question, the progress card, what is shown after it.
import { timeframeLabel } from '../../api/timeframes';

export const PREP_KIND = Object.freeze({ BACKTEST: 'backtest', SIGNALS: 'signals', PREVIEW: 'preview', OPTIMIZE: 'optimize' });

const KIND_TEXT = {
  backtest: { button: 'Run Backtest', then: 'Then the backtest runs by itself.', running: 'Running the backtest…' },
  signals: { button: 'Show Signals', then: 'Then the signals are found by themselves.', running: 'Finding the signals…' },
  preview: { button: 'Preview', then: 'Then the preview runs by itself.', running: 'Running the preview…' },
  optimize: { button: 'Run Optimization', then: '', running: '' },
};
export const kindText = (kind) => KIND_TEXT[kind] || KIND_TEXT.backtest;

/** "a few seconds", "about 40 s", "about 4 min", "about 1 h 20 min"; '' when not known. */
export const aboutTime = (seconds) => {
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 10) return 'a few seconds';
  if (seconds <= 90) return `about ${Math.round(seconds / 10) * 10} s`;
  const min = Math.round(seconds / 60);
  if (min < 60) return `about ${min} min`;
  const tens = Math.round(min / 10) * 10;
  return `about ${Math.floor(tens / 60)} h${tens % 60 ? ` ${tens % 60} min` : ''}`;
};

/** m:ss, from one hour on h:mm:ss */
export const clockTime = (seconds) => {
  const t = Math.max(0, Math.floor(seconds || 0));
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`;
};

export const count = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US') : '—');

/** Whole percent over all timeframes together (100 only at the end), null while the total is not known. */
export const prepPercent = (job) => {
  if (!job || !(job.total > 0) || !Number.isFinite(job.done)) return null;
  return job.done >= job.total ? 100 : Math.min(99, Math.max(0, Math.round((job.done / job.total) * 100)));
};

export const questionTitle = (question) => {
  const time = aboutTime(question?.estimateSeconds);
  return time ? `Finding channels will take ${time}` : 'Finding channels will take a while';
};

/** The paragraphs under the list of the question. */
export const questionTexts = (question, kind) => {
  const optimize = kind === PREP_KIND.OPTIMIZE;
  const widths = optimize ? [...new Set((question?.items || []).map((i) => i.widths).filter((w) => w > 1))] : [];
  const out = [];
  if (widths.length === 1) out.push(`Min channel width takes ${widths[0]} values, so channels are found ${widths[0]} times.`);
  else if (widths.length > 1) out.push('Min channel width takes several values, so channels are found again for each of them.');
  if (optimize) out.push('Testing the combinations takes extra time.');
  // the channels of a searched Min channel width are not kept
  if (!widths.length) {
    out.push('The channels are then remembered: runs with other entry and exit numbers are fast. '
      + 'Another end date or Min channel width needs a new calculation.');
  }
  out.push('A later start date does not make it shorter: channels always use the whole price history.');
  return out;
};

export const findingTitle = (job) => {
  if (job?.status === 'QUEUED') return 'Waiting for another calculation to finish…';
  return job?.timeframe ? `Finding channels on ${timeframeLabel(job.timeframe)} bars` : 'Finding channels…';
};

export const leftText = (job) => {
  const time = aboutTime(job?.secondsLeft);
  return time ? `${time} left` : 'time left: not known yet';
};

/** The channel phase in the Optimize card: "Finding channels on … bars (3 of 10)…"; null outside it. */
export const optimizeChannelsText = (channels) => {
  if (!channels?.timeframe) return null;
  const nth = channels.count > 1 && channels.index > 0 ? ` (${channels.index} of ${channels.count})` : '';
  return `Finding channels on ${timeframeLabel(channels.timeframe)} bars${nth}…`;
};
