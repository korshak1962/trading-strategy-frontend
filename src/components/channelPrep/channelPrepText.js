// src/components/channelPrep/channelPrepText.js
//
// Words of the long channel calculation: the question, the progress card, what is shown after it.
import { timeframeLabel } from '../../api/timeframes';
import { confirmMeta } from '../strategyConstructor/channelConfirmUnits';

export const PREP_KIND = Object.freeze({ BACKTEST: 'backtest', SIGNALS: 'signals', PREVIEW: 'preview', OPTIMIZE: 'optimize', SCREENING: 'screening' });

const KIND_TEXT = {
  backtest: { button: 'Run Backtest', then: 'Then the backtest runs by itself.', running: 'Running the backtest…' },
  signals: { button: 'Show Signals', then: 'Then the signals are found by themselves.', running: 'Finding the signals…' },
  preview: { button: 'Preview', then: 'Then the preview runs by itself.', running: 'Running the preview…' },
  optimize: { button: 'Run Optimization', then: '', running: '' },
  screening: { button: 'Screen parameters', then: '', running: '' },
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

/** The search needs more channel calculations (`pairs`: one per set of channel numbers) than run without a question. */
export const manyPairs = (question) => question?.pairs != null && question.pairs > maxPairsOf(question);
/** The number of calculations up to which nobody asks: the answer's, else the server's meta. */
const maxPairsOf = (question) => question.maxPairs ?? confirmMeta()?.maxPairs ?? Infinity;

/** The paragraphs about the calculations, above the list; [] when they need no question. */
export const pairsTexts = (question) => {
  if (!manyPairs(question)) return [];
  const time = aboutTime(question.estimateSeconds);
  return [
    `Every different set of the numbers that decide what a channel is, such as Confirm bars or Coverage, needs its own channel calculation${time ? `: ${time} together` : ''}. `
      + `Up to ${count(maxPairsOf(question))} calculations start without this question.`,
    'To make it shorter, go back and use a larger Step or a narrower range for these numbers. The more combinations you try, the easier the best one fits only this history.',
  ];
};

export const questionTitle = (question) => {
  if (manyPairs(question)) return `This search needs ${count(question.pairs)} different channel calculations`;
  const time = aboutTime(question?.estimateSeconds);
  return time ? `Finding channels will take ${time}` : 'Finding channels will take a while';
};

/** The paragraphs under the list of the question. */
export const questionTexts = (kind, question = null) => {
  const out = [];
  if (kind === PREP_KIND.SCREENING) out.push('Testing the samples takes extra time.');
  if (kind === PREP_KIND.OPTIMIZE) out.push('Testing the combinations takes extra time.');
  // very many calculations can push each other out: nothing is promised about the next run
  if (!manyPairs(question)) out.push('The channels are then remembered: runs with other entry and exit numbers, an earlier end date or a larger Min channel width are fast. '
    + 'A smaller Min channel width, or one in the other unit (% or × ATR), needs a new calculation, and so do other numbers that decide what a channel is, such as Confirm bars, Confirm width or Coverage.');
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
