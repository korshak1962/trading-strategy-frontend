// src/helper/cardFormat.js
//
// Number and text formatting of the Helper's cards (designer_assistant_stage2_v1.md §2, §7). Every
// number a card shows comes from the server's block data (architect §6); these only format it.

import { formatSigned } from '../utils/formatters';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** "+42.10" / "−12.40"; '—' when absent. */
export const fmtSignedNum = (v, dp = 2) => (fin(v) ? formatSigned(v, dp).replace('-', '−') : '—');

/** "+31.20 %" */
export const fmtSignedPct = (v, dp = 2) => (fin(v) ? `${fmtSignedNum(v, dp)} %` : '—');

/** "+38.90 pp" */
export const fmtPp = (v, dp = 2) => (fin(v) ? `${fmtSignedNum(v, dp)} pp` : '—');

/** "61 %" */
export const fmtSharePct = (v) => (fin(v) ? `${Math.round(v)} %` : '—');

/** The tone class of a signed value: colour is only a second cue (the sign is always shown). */
export const toneOf = (v) => (fin(v) ? (v > 0 ? 'helper-pos' : v < 0 ? 'helper-neg' : '') : '');

/** "2025-12-31" of an ISO date-time; null when absent. */
export const dayOf = (v) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : null);

/** "14:02" of an ISO date-time; null when absent. */
export const timeOf = (v) => (typeof v === 'string' && /T\d{2}:\d{2}/.test(v) ? v.slice(11, 16) : null);

/** "1 508" (thin-space thousands, as the design shows). */
export const fmtCount = (v) => (fin(v) ? Math.round(v).toLocaleString('en-US').replace(/,/g, ' ') : '—');

/** "US $" / "MOEX ₽" */
export const marketLabel = (market, currency) => {
  if (market === 'MOEX' || currency === 'RUB') return 'MOEX ₽';
  if (market === 'US' || currency === 'USD') return 'US $';
  return null;
};

/** BUY / SELL words of a rule's signal type (the editor's rule kinds, short). */
export const signalWord = (t) => ({
  LongOpen: 'BUY', LongClose: 'SELL', LongBlock: 'BLOCK', ShortOpen: 'SHORT', ShortClose: 'COVER', ShortBlock: 'BLOCK',
}[t] || t || '');

/** The card footnote (BA §5): a fixed text, never from the server or the model. */
export const RUN_FOOTNOTE = 'Historical simulation of one share, filled at the bar\'s close, no commissions or slippage. Past results do not predict future results. Not investment advice.';

/** The Buy & Hold benchmark of a run's facts (the ticker's own buy & hold). */
export const buyAndHoldOf = (facts) => (Array.isArray(facts?.benchmarks)
  ? facts.benchmarks.find((b) => b?.kind === 'OWN_BUY_AND_HOLD') || null : null);

/** The kind strip of a run card. */
export const runKindView = (kind) => {
  if (kind === 'REPLAY') return { text: 'REPLAY OF YOUR BACKTEST', title: 'Your on-screen backtest, re-run by the Helper to explain it', draft: false };
  if (kind === 'DRAFT_PREVIEW') return { text: 'DRAFT PREVIEW', title: 'A test run of the Helper\'s unsaved draft', draft: true };
  return { text: 'HELPER RUN', title: 'A backtest the Helper ran', draft: false };
};
