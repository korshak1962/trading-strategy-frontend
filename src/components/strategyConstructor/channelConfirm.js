// src/components/strategyConstructor/channelConfirm.js
//
// Confirm bars and Confirm width of a strategy: how long and how wide a new channel must be before the rules read it
// (screener logs/agents/architect_channel_confirm_thresholds_v1.md §3.1, §7-§9; business_analyst_channel_confirm_thresholds_v1.md).
//
// Wire: `channelConfirm: {bars: 7, widthAtr: 3}` of a definition, absent in a strategy saved before the setting existed.
// Editor draft: the same shape (strings while typed), or null = such an older strategy: the fields show 10 and 5, and
// nothing is sent until the user changes a number. A number can be linked to an axis (`links`, one term, kind CONST);
// the number sent is then the axis' value. Only the strategy's own conditions count; the conditions of a linked
// filter carry the filter's pair in `channel.confirmBars` / `confirmWidthAtr` (absent = 10 and 5).
//
// Pure logic: no React, nothing from constructedFormat.js (that module imports this one).
import { channelReadsOf } from '../../utils/channelOperand';
import { CMW_ATR, ownChannelReads, shownOwnKeys, unitOfSetting } from './channelMinWidth';
import {
  CONFIRM_FIELDS, confirmAtAxes, confirmAxisName, confirmAxisUsage, confirmMeta, confirmPairOf, confirmPairOfParams, effectiveConfirm, legacyConfirm, sameConfirm,
  setConfirmLink, startConfirm,
} from './channelConfirmUnits';

export {
  confirmAtAxes, confirmAxisName, confirmAxisUsage, confirmMeta, confirmPairOf, confirmPairOfParams, confirmParams, effectiveConfirm, legacyConfirm,
  normalizeChannelConfirmMeta, rememberConfirmMeta, sameConfirm, setConfirmLink, startConfirm,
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

/** The axis of a linked field, null when not linked / missing. */
const confirmAxisOf = (setting, field, axes) => {
  const name = confirmAxisName(setting, field);
  return name ? (axes || []).find((a) => a.name === name) || null : null;
};

// ---- texts ----

/** "7 bars, 3 × ATR" */
export const confirmText = (pair) => `${plain(pair.bars)} bars, ${plain(pair.widthAtr)} × ATR`;
/** "Saved before this setting existed: 10 bars, 5 × ATR." */
export const legacyConfirmText = () => `Saved before this setting existed: ${confirmText(legacyConfirm())}.`;
/** "Use 7 bars, 3 × ATR" */
export const startButtonText = () => { const s = startConfirm(); return s ? `Use ${confirmText(s)}` : ''; };
/** "Confirm bars 7, search 5 to 15, step 1, Confirm width 3 × ATR" of a stored definition (wire shape); '' when absent. */
export const wireConfirmText = (w, axes = null) => {
  const p = confirmPairOf(w);
  if (!p) return '';
  const search = (f) => {
    const a = confirmAxisOf(w, f, axes);
    if (!(numOf(a?.max) > numOf(a?.min))) return '';
    return `, search ${plain(a.min)} to ${plain(a.max)}${numOf(a.step) != null ? `, step ${plain(a.step)}` : ''}`;
  };
  return `Confirm bars ${plain(p.bars)}${search(CONFIRM_BARS)}, Confirm width ${plain(p.widthAtr)} × ATR${search(CONFIRM_WIDTH)}`;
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

/**
 * The errors of a draft; none while no own rule reads a channel (the numbers are not shown and not sent). A linked
 * number is checked at its axis (confirmAxisErrors); here only a link to a missing axis.
 */
export const validateChannelConfirm = (draft, meta = confirmMeta()) => {
  const setting = ownChannelReads(draft?.rules).length ? draft?.channelConfirm : null;
  const out = confirmErrors(setting, meta);
  CONFIRM_FIELDS.forEach((f) => {
    const name = confirmAxisName(setting, f);
    if (!name) return;
    out[f] = confirmAxisOf(setting, f, draft.axes) ? [] : [`${labelOf(f)} is linked to ${name}, which is not in the axes.`];
  });
  return out;
};

const labelOf = (field) => (field === CONFIRM_BARS ? CONFIRM_TEXTS.barsLabel : CONFIRM_TEXTS.widthLabel);
const isWhole = (v) => v == null || Number.isInteger(v);

/**
 * The problem of a searched range (a run parameter or an axis) of one number, '' when fine or not complete.
 * @param {{min?, max?, step?}} p
 */
export const confirmRangeProblem = (field, p, meta = confirmMeta()) => {
  const [lo, hi, step] = [numOf(p?.min), numOf(p?.max), numOf(p?.step)];
  if (lo == null || hi == null) return '';
  const label = labelOf(field);
  if (hi < lo) return `${label}: Max must not be below Min.`;
  const ranged = hi > lo;
  if (ranged && !(step > 0)) return `${label}: Step must be above 0.`;
  if (field === CONFIRM_BARS) {
    const min = meta?.minBars ?? 1;
    if (!isWhole(lo) || !isWhole(hi) || lo < min) return `${label}: Min and Max must be whole numbers, ${min} or more.`;
    return ranged && !isWhole(step) ? `${label}: Step must be a whole number.` : '';
  }
  const min = meta?.minWidthAtr ?? 0;
  return lo < min ? `${label}: Min must be ${plain(min)} × ATR or more.` : '';
};

/** `{axisName: string[]}`: the axes of the linked numbers - kind constant, Value and range allowed for the number. */
export const confirmAxisErrors = (setting, axes, meta = confirmMeta()) => {
  const out = {};
  CONFIRM_FIELDS.forEach((f) => {
    const a = confirmAxisOf(setting, f, axes);
    if (!a) return;
    const e = [];
    if (a.kind !== 'CONST') e.push(`${labelOf(f)} takes one axis of kind constant, without a sign.`);
    // an axis with Min > Max or without a step is reported by the axes list itself
    const text = (numOf(a.value) != null && confirmNumberError(f, a.value, meta))
      || (numOf(a.max) >= numOf(a.min) && (numOf(a.max) === numOf(a.min) || numOf(a.step) > 0) && confirmRangeProblem(f, a, meta));
    if (text) e.push(text);
    if (e.length) out[a.name] = [...(out[a.name] || []), ...e];
  });
  return out;
};

// ---- links to an axis ----

const AXIS_BASE = Object.freeze({ bars: 'ConfirmBars', widthAtr: 'ConfirmWidth' });

/** A new axis for a number: `$ConfirmBars` / `$ConfirmWidth` (a free name), constant, fixed at the current number. */
export const newConfirmAxis = (axes, field, value, meta = confirmMeta()) => {
  const names = new Set((axes || []).map((a) => a.name));
  let name = `$${AXIS_BASE[field]}`;
  for (let k = 2; names.has(name); k += 1) name = `$${AXIS_BASE[field]}${k}`;
  const bars = field === CONFIRM_BARS;
  const v = numOf(value) ?? effectiveConfirm(null)[field];
  return {
    name, kind: 'CONST', value: v, min: v, max: v, step: (bars ? meta?.barsStep : meta?.widthStep) ?? 1,
    lo: (bars ? meta?.minBars : meta?.minWidthAtr) ?? '', hi: '', note: bars ? 'Confirm bars' : 'Confirm width, × ATR',
  };
};

/** `{axisName: field}` of the linked numbers (rows of the run form, Best Parameters); one axis for both: bars, the stricter one. */
export const confirmAxesOf = (setting) => Object.fromEntries([...CONFIRM_FIELDS].reverse().map((f) => [confirmAxisName(setting, f), f]).filter(([a]) => a));

/** The setting after an axis got another name. */
export const renameConfirmAxis = (setting, from, to) => CONFIRM_FIELDS
  .reduce((s, f) => (confirmAxisName(s, f) === from ? setConfirmLink(s, f, to) : s), setting);

/** The setting without the links to `axis` (null = all links); each number stays at the value it had through the link. */
export const unlinkConfirm = (setting, axis, axes) => {
  const eff = confirmAtAxes(setting, axes);
  return CONFIRM_FIELDS.reduce((s, f) => {
    const name = confirmAxisName(s, f);
    return name && (axis == null || name === axis) ? { ...setConfirmLink(s, f, null), [f]: eff[f] } : s;
  }, setting);
};

/**
 * After a rule edit: while no own rule reads a channel the numbers are not sent, and the server would refuse their axes as
 * unused. So the links go, with every axis nothing else uses. `otherUsage`: the uses by the rules and Min channel width.
 * @returns {{draft, note: string|null}}
 */
export const dropHiddenConfirmLinks = (draft, otherUsage = {}) => {
  const s = draft?.channelConfirm;
  const names = Object.keys(confirmAxisUsage(s));
  if (!names.length || ownChannelReads(draft.rules).length) return { draft, note: null };
  const gone = names.filter((n) => !otherUsage[n]);
  const what = names.length > 1 ? 'links' : 'link';
  return {
    draft: {
      ...draft,
      channelConfirm: unlinkConfirm(s, null, draft.axes),
      axes: (draft.axes || []).filter((a) => !gone.includes(a.name)),
      constraints: (draft.constraints || []).filter((c) => !gone.includes(c.left) && !gone.includes(c.right)),
    },
    note: `Confirm bars and Confirm width are no longer used, so the ${what} to ${names.join(' and ')} ${names.length > 1 ? 'were' : 'was'} removed`
      + `${gone.length ? `, and ${gone.join(' and ')} with ${names.length > 1 ? 'them' : 'it'}` : ''}.`,
  };
};

/** The pair the "leaves out none" line compares with: of a searched Confirm width its smallest value counts. */
export const lowestConfirm = (setting, axes) => {
  const at = confirmAtAxes(setting, axes);
  const min = numOf(confirmAxisOf(setting, CONFIRM_WIDTH, axes)?.min);
  return at && min != null && min < numOf(at.widthAtr) ? { ...at, widthAtr: min } : at;
};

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

/** `pair` with the links of `w` (wire or editor shape) in the editor's shape; null stays null. */
const withLinksOf = (pair, w) => pair && CONFIRM_FIELDS.reduce((s, f) => {
  const name = confirmAxisName(w, f);
  return name ? setConfirmLink(s, f, name) : s;
}, pair);

/**
 * The editor's pair of an opened strategy: the stored one; absent and own conditions read a channel → null (an older
 * strategy); absent and no own channel → the start pair (the server keeps no pair for a strategy without channels).
 */
export const channelConfirmOnLoad = (w, rules) => withLinksOf(confirmPairOf(w), w) ?? (ownChannelReads(rules).length ? null : newChannelConfirm());

/** The wire field of a draft: only when set and an own rule reads a channel. */
export const toChannelConfirmDTO = (pair, rules, axes = null) => {
  if (!confirmMeta() || !ownChannelReads(rules).length) return null;
  const out = confirmPairOf(confirmAtAxes(pair, axes));
  if (!out) return null;
  const links = {};
  CONFIRM_FIELDS.forEach((f) => { const axis = confirmAxisName(pair, f); if (axis) links[f] = { terms: [{ sign: 1, axis }] }; });
  return Object.keys(links).length ? { ...out, links } : out;
};

/** Was the strategy saved before the setting existed (the grey line and the button). */
export const isLegacyConfirm = (draft) => !!draft && draft.channelConfirm == null && ownChannelReads(draft.rules).length > 0;

/**
 * The comparable part of a draft: null when no own channel is read and for the pair of older items, stored or not
 * (opening an older strategy is no change, and 10 / 5 typed into it is none either).
 */
export const confirmSignature = (pair, rules) => {
  if (pair == null || !ownChannelReads(rules).length) return null;
  const legacy = legacyConfirm();
  const same = !pair.links && numOf(pair.bars) === legacy.bars && numOf(pair.widthAtr) === legacy.widthAtr;
  // a linked number is its axis (the axes have a signature of their own)
  return same ? null : CONFIRM_FIELDS.map((k) => confirmAxisName(pair, k)
    || (numOf(pair[k]) == null ? String(pair[k] ?? '').trim() : numOf(pair[k])));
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
  const mine = effectiveConfirm(confirmAtAxes(draft.channelConfirm, draft.axes));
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
  const mine = effectiveConfirm(confirmAtAxes(draft.channelConfirm, draft.axes));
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

/** Added to the tooltips in a run. */
export const CONFIRM_SEARCH_TOOLTIP = 'In Optimize a range is searched; every pair of Confirm bars and Confirm width needs its own channel calculation.';

/** The grey line under Best Parameters when a number was searched. */
export const CONFIRM_SEARCHED_TEXT = 'Confirm bars or Confirm width was searched. The best pair fits this one history. Before you trust it, run Backtest '
  + 'with the pairs next to it, on another period and on other tickers. If the results are very different, the best pair is not reliable.';

/** The field of a run parameter (`channelConfirm.bars` → bars, `channelConfirm.atr` → widthAtr), else null. */
export const confirmParamOf = (name) => (Object.hasOwn(PARAM_FIELDS, String(name)) ? PARAM_FIELDS[name] : null);
export const isConfirmParam = (name) => confirmParamOf(name) != null;
/** A Confirm bars / Confirm width parameter after `field` (value / min / max / step) got the number `x`. */
export const confirmParamAfter = (p, field, x) => {
  const fixed = !(numOf(p?.max) > numOf(p?.min));
  const next = { ...p, [field]: x };
  if (field === 'value' && fixed) return { ...next, min: x, max: x };
  if ((field === 'min' || field === 'max') && Number(next.min) === Number(next.max)) next.value = x;
  return next;
};

/** "Confirm bars" / "Confirm width (× ATR)", null for another parameter. */
export const confirmParamLabel = (name) => {
  const f = confirmParamOf(name);
  return f == null ? null : f === CONFIRM_BARS ? CONFIRM_TEXTS.barsLabel : `${CONFIRM_TEXTS.widthLabel} (× ATR)`;
};
export const confirmParamTooltip = (name) => {
  const f = confirmParamOf(name);
  return f == null ? null : f === CONFIRM_BARS ? CONFIRM_TEXTS.barsTooltip : CONFIRM_TEXTS.widthTooltip;
};
