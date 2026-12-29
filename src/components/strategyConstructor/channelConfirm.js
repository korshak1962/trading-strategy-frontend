// src/components/strategyConstructor/channelConfirm.js
//
// Confirm bars and Confirm width of a strategy: how long and how wide a new channel must be before the rules read it
// (screener logs/agents/architect_channel_confirm_thresholds_v1.md §3.1, §7-§9; business_analyst_channel_confirm_thresholds_v1.md).
//
// Wire: `channelConfirm: {bars: 7, widthAtr: 3}` of a definition, absent in a strategy saved before the setting existed.
// Editor draft: the same shape (strings while typed), or null = such an older strategy: the fields show 10 and 5, and
// nothing is sent until the user changes a number. Only the strategy's own conditions count; the conditions of a linked
// filter carry the filter's pair in `channel.confirmBars` / `confirmWidthAtr` (absent = 10 and 5).
//
// Pure logic: no React, nothing from constructedFormat.js (that module imports this one).
import { channelReadsOf } from '../../utils/channelOperand';
import { CMW_ATR, ownChannelReads, shownOwnKeys, unitOfSetting } from './channelMinWidth';
import {
  confirmMeta, confirmPairOf, confirmPairOfParams, effectiveConfirm, legacyConfirm, sameConfirm, startConfirm,
} from './channelConfirmUnits';

export {
  confirmMeta, confirmPairOf, confirmPairOfParams, confirmParams, effectiveConfirm, legacyConfirm, normalizeChannelConfirmMeta,
  rememberConfirmMeta, sameConfirm, startConfirm,
} from './channelConfirmUnits';

const blank = (v) => v == null || String(v).trim() === '';
const numOf = (v) => (blank(v) || !Number.isFinite(Number(v)) ? null : Number(v));
const plain = (v) => String(Number(Number(v).toFixed(6)));

/** The two fields of the pair. */
export const CONFIRM_BARS = 'bars';
export const CONFIRM_WIDTH = 'widthAtr';

export const CONFIRM_TEXTS = Object.freeze({
  barsLabel: 'Confirm bars',
  widthLabel: 'Confirm width',
  barsTooltip: 'How many bars a new channel must have before the rules read it. Until then it is a draft that is drawn again on '
    + 'every bar. Counted in bars of the channel\'s own timeframe. It rarely matters: a channel wide enough is usually much longer.',
  widthTooltip: 'How wide a new channel must be before the rules read it, as a multiple of ATR 14 of the channel\'s timeframe. '
    + 'A lower number confirms channels earlier and gives more, smaller ones. This decides when a channel is final; '
    + 'Min channel width decides which channels are read at all.',
  help: 'Rules read a new channel only when it is this long and this wide.',
});

// ---- texts ----

/** "7 bars, 3 × ATR" */
export const confirmText = (pair) => `${plain(pair.bars)} bars, ${plain(pair.widthAtr)} × ATR`;
/** "Saved before this setting existed: 10 bars, 5 × ATR." */
export const legacyConfirmText = () => `Saved before this setting existed: ${confirmText(legacyConfirm())}.`;
/** "Use 7 bars, 3 × ATR" */
export const startButtonText = () => { const s = startConfirm(); return s ? `Use ${confirmText(s)}` : ''; };
/** "Confirm bars 7, Confirm width 3 × ATR" of a stored definition (wire shape); '' when absent. */
export const wireConfirmText = (w) => {
  const p = confirmPairOf(w);
  return p ? `Confirm bars ${plain(p.bars)}, Confirm width ${plain(p.widthAtr)} × ATR` : '';
};

// ---- checks ----

/** The problem of one number, '' when fine. `field` = bars / widthAtr. */
export const confirmNumberError = (field, v, meta = confirmMeta()) => {
  const n = numOf(v);
  if (field === CONFIRM_BARS) {
    if (blank(v)) return 'Enter Confirm bars.';
    const min = meta?.minBars ?? 1;
    return n == null || !Number.isInteger(n) || n < min ? `Confirm bars must be a whole number, ${min} or more.` : '';
  }
  if (blank(v)) return 'Enter Confirm width.';
  const min = meta?.minWidthAtr ?? 0;
  return n == null || n < min ? `Confirm width must be ${plain(min)} × ATR or more.` : '';
};

/** `{bars: string[], widthAtr: string[]}` of a pair (null = an older item: fine). */
export const confirmErrors = (pair, meta = confirmMeta()) => {
  const of = (f) => { const e = pair && meta ? confirmNumberError(f, pair[f], meta) : ''; return e ? [e] : []; };
  return { bars: of(CONFIRM_BARS), widthAtr: of(CONFIRM_WIDTH) };
};

/** The errors of a draft; none while no own rule reads a channel (the numbers are not shown and not sent). */
export const validateChannelConfirm = (draft, meta = confirmMeta()) => confirmErrors(
  ownChannelReads(draft?.rules).length ? draft?.channelConfirm : null, meta,
);

/** The server path of an error → the field (`bars` / `widthAtr`), else null. */
export const confirmFieldOfPath = (path) => {
  const m = /^channelConfirm(?:\.(?:links\.)?(\w+))?$/.exec(path || '') || /^detectorParams\.confirm(Bars|WidthAtr)$/.exec(path || '');
  if (!m) return null;
  return /^(widthAtr|WidthAtr|atr)$/.test(m[1] || '') ? CONFIRM_WIDTH : CONFIRM_BARS;
};

/**
 * "Channels are confirmed from 3 × ATR, so 3 leaves out none of them." under a Min channel width in × ATR that is not
 * above Confirm width; '' otherwise.
 */
export const widthLeavesNoneText = (minWidthAtr, confirm) => {
  const k = numOf(minWidthAtr);
  const c = effectiveConfirm(confirm).widthAtr;
  return confirmMeta() && k != null && k <= c ? `Channels are confirmed from ${plain(c)} × ATR, so ${plain(k)} leaves out none of them.` : '';
};

/** The same for a strategy's setting: the largest of its numbers decides. */
export const settingLeavesNoneText = (setting, fields, confirm) => {
  if (!setting || unitOfSetting(setting) !== CMW_ATR) return '';
  const all = [setting.value, ...shownOwnKeys(setting, fields).map((k) => setting[k])].map(numOf).filter((v) => v != null);
  return all.length ? widthLeavesNoneText(Math.max(...all), confirm) : '';
};

// ---- draft and wire ----

/** The pair of a new strategy. */
export const newChannelConfirm = () => startConfirm();

/**
 * The editor's pair of an opened strategy: the stored one; absent and own conditions read a channel → null (an older
 * strategy); absent and no own channel → the start pair (the server keeps no pair for a strategy without channels).
 */
export const channelConfirmOnLoad = (w, rules) => confirmPairOf(w) ?? (ownChannelReads(rules).length ? null : newChannelConfirm());

/** The wire field of a draft: only when set and an own rule reads a channel. */
export const toChannelConfirmDTO = (pair, rules) => (confirmMeta() && ownChannelReads(rules).length ? confirmPairOf(pair) : null);

/** Was the strategy saved before the setting existed (the grey line and the button). */
export const isLegacyConfirm = (draft) => !!draft && draft.channelConfirm == null && ownChannelReads(draft.rules).length > 0;

/**
 * The comparable part of a draft: null when no own channel is read and for the pair of older items, stored or not
 * (opening an older strategy is no change, and 10 / 5 typed into it is none either).
 */
export const confirmSignature = (pair, rules) => {
  if (pair == null || !ownChannelReads(rules).length) return null;
  const legacy = legacyConfirm();
  const same = numOf(pair.bars) === legacy.bars && numOf(pair.widthAtr) === legacy.widthAtr;
  return same ? null : ['bars', 'widthAtr'].map((k) => (numOf(pair[k]) == null ? String(pair[k] ?? '').trim() : numOf(pair[k])));
};

/** "Confirm bars is now 7 and Confirm width 3 × ATR. Entries and exits will change." */
export const startConfirmNote = (pair, what = 'Entries and exits will change.') => (
  `Confirm bars is now ${plain(pair.bars)} and Confirm width ${plain(pair.widthAtr)} × ATR. ${what}`);

// ---- linked filters, copy from a filter ----

/** The pair a linked filter's conditions of a rule read with; null when they read no channel. */
export const linkedConfirmOf = (rule, filterId) => {
  const reads = (rule?.conditions || []).filter((rc) => rc.fromFilter === filterId).flatMap((rc) => channelReadsOf(rc.condition));
  return reads.length ? effectiveConfirm(confirmPairOfParams(reads[0].at?.channel)) : null;
};

/** "Confirmed from 10 bars, 5 × ATR, from the filter. This strategy: 7 bars, 3 × ATR."; '' when they agree. */
export const linkedConfirmText = (rule, filterId, strategyPair) => {
  const theirs = linkedConfirmOf(rule, filterId);
  if (!confirmMeta() || !theirs) return '';
  const mine = effectiveConfirm(strategyPair);
  return sameConfirm(theirs, mine) ? ''
    : `Confirmed from ${confirmText(theirs)}, from the filter. This strategy's own rules: ${confirmText(mine)}.`;
};

/** The Link mode note of the import dialog; '' when the pairs agree or the strategy reads no channel itself. */
export const filterLinkConfirmNote = (draft, filterPair) => {
  const theirs = confirmPairOf(filterPair);
  if (!confirmMeta() || !theirs || !ownChannelReads(draft?.rules).length) return '';
  const mine = effectiveConfirm(draft.channelConfirm);
  return sameConfirm(theirs, mine) ? ''
    : `The linked conditions keep the filter's channels, confirmed from ${confirmText(theirs)}. This strategy's own rules read them from ${confirmText(mine)}.`;
};

/**
 * Filter conditions become the strategy's own ones (Copy, "Turn into editable conditions"): they take the strategy's
 * pair; a strategy that reads no channel yet takes the filter's.
 * @returns {{note: string, setting: {bars, widthAtr}|null}} setting = what the draft gets (null = stays)
 */
export const filterCopyConfirm = (draft, filterPair) => {
  const theirs = confirmPairOf(filterPair);
  if (!confirmMeta() || !theirs) return { note: '', setting: null };
  if (!ownChannelReads(draft?.rules).length) {
    const note = sameConfirm(theirs, draft?.channelConfirm) ? ''
      : `Confirm bars and Confirm width of this strategy become ${confirmText(theirs)}, as in the filter.`;
    return { note, setting: theirs };
  }
  const mine = effectiveConfirm(draft.channelConfirm);
  return {
    note: sameConfirm(theirs, mine) ? ''
      : `The filter confirms channels from ${confirmText(theirs)}, this strategy from ${confirmText(mine)}. The copied conditions will use ${confirmText(mine)}.`,
    setting: null,
  };
};

/** "Turn into editable conditions": the filter's pair leaves the conditions (the strategy's own one decides). A copy. */
export const stripLinkedConfirm = (rule, filterId) => ({
  ...rule,
  conditions: (rule?.conditions || []).map((rc) => {
    if (rc.fromFilter !== filterId || !channelReadsOf(rc.condition).some((x) => confirmPairOfParams(x.at?.channel))) return rc;
    const condition = structuredClone(rc.condition);
    channelReadsOf(condition).forEach((x) => {
      if (!x.at?.channel) return;
      delete x.at.channel.confirmBars;
      delete x.at.channel.confirmWidthAtr;
    });
    return { ...rc, condition };
  }),
});

// ---- unpack ----

const UNPACK_STATES = Object.freeze(['FROM_SOURCE', 'FROM_TARGET', 'LEGACY', 'SAME', 'CHOOSE']);

/** UnpackDTO.channelConfirm → `{state, target, source}` (a side without numbers = the pair of older strategies), or null. */
export const normalizeUnpackConfirm = (d) => {
  if (!d || typeof d !== 'object' || !UNPACK_STATES.includes(d.state)) return null;
  return { state: d.state, target: effectiveConfirm(d.target), source: effectiveConfirm(d.source) };
};

/** The request part of the user's choice `{choice}`, null while nothing is chosen. */
export const unpackConfirmRequest = (choice) => (choice === 'TARGET' || choice === 'SOURCE' ? { choice } : null);

// ---- the numbers of a run ----

const PARAM_FIELDS = Object.freeze({ 'channelConfirm.bars': CONFIRM_BARS, 'channelConfirm.atr': CONFIRM_WIDTH });

/** The field of a run parameter (`channelConfirm.bars` → bars, `channelConfirm.atr` → widthAtr), else null. */
export const confirmParamOf = (name) => (Object.hasOwn(PARAM_FIELDS, String(name)) ? PARAM_FIELDS[name] : null);
export const isConfirmParam = (name) => confirmParamOf(name) != null;
/** "Confirm bars" / "Confirm width (× ATR)", null for another parameter. */
export const confirmParamLabel = (name) => {
  const f = confirmParamOf(name);
  return f == null ? null : f === CONFIRM_BARS ? CONFIRM_TEXTS.barsLabel : `${CONFIRM_TEXTS.widthLabel} (× ATR)`;
};
export const confirmParamTooltip = (name) => {
  const f = confirmParamOf(name);
  return f == null ? null : f === CONFIRM_BARS ? CONFIRM_TEXTS.barsTooltip : CONFIRM_TEXTS.widthTooltip;
};
