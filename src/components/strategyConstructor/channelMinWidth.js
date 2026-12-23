// src/components/strategyConstructor/channelMinWidth.js
//
// One Min channel width per strategy, stages 1 and 2: the setting in % of price or × ATR (screener
// logs/agents/architect_channel_min_width_v1.md §2, §4.1, §8, §9; designer_channel_min_width_v1.md §2-§7, §10).
//
// Wire: `channelMinWidth: {unit: 'PCT' | 'ATR', value: 10, week?: 15}` in the definition, absent in an older strategy.
// `value` is in the unit the user sees (10 = 10 %, 7 = 7 × ATR); one unit for Day and Week. Editor draft: `channelMinWidth: {unit, value, week}` (strings
// while typed, `week: ''` = same as Day), or null = an older strategy that reads a channel ("set in each condition").
// Only the strategy's own conditions count; a linked filter keeps the width of the filter.
//
// Pure logic: no React, nothing from constructedFormat.js (that module imports this one).
import { channelReadsOf } from '../../utils/channelOperand';
import {
  CMW_ATR, CMW_ATR_UNIT, CMW_PCT, CMW_PCT_UNIT, CMW_UNITS, cmwUnitOf,
} from './channelMinWidthUnits';

export { CMW_ATR, CMW_ATR_UNIT, CMW_PCT, CMW_PCT_UNIT, CMW_UNITS, cmwUnitOf };

const RUN = 'RUN';
const blank = (v) => v === '' || v == null || (typeof v === 'string' && v.trim() === '');
const numOf = (v) => (blank(v) || !Number.isFinite(Number(v)) ? null : Number(v));
/** A fraction of the detector (0.05) as the user's percent (5), without floating noise. */
export const fractionToPct = (f) => (numOf(f) == null ? null : Number((Number(f) * 100).toFixed(6)));
/** "10 %" */
export const pctText = (v) => `${String(Number(Number(v).toFixed(6)))} %`;
/** "7 × ATR" */
export const atrText = (v) => `${String(Number(Number(v).toFixed(6)))} × ATR`;
/** The unit of a setting (PCT when absent / unknown). */
export const unitOfSetting = (s) => (s?.unit === CMW_ATR ? CMW_ATR : CMW_PCT);
/** A number in a unit: "10 %" / "7 × ATR". */
export const valueText = (v, unit = CMW_PCT) => (unit === CMW_ATR ? atrText(v) : pctText(v));
/** "5 % and 10 %", "5 %, 8 % and 10 %" (or in × ATR) */
export const pctListText = (list, unit = CMW_PCT) => {
  const t = (list || []).map((v) => valueText(v, unit));
  return t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`;
};

// ---- wire ----

/** ChannelMinWidth of a DTO → the editor's setting, or null when absent / not readable. */
export const fromChannelMinWidthDTO = (w) => {
  if (!w || typeof w !== 'object' || numOf(w.value) == null) return null;
  return { unit: typeof w.unit === 'string' && w.unit ? w.unit : CMW_PCT, value: Number(w.value), week: numOf(w.week) ?? '' };
};

/** A new strategy's setting: the start value of % (designer §2.2: "value 5. No message"). */
export const newChannelMinWidth = (unitMeta = CMW_PCT_UNIT) => ({ unit: CMW_PCT, value: unitMeta?.start ?? 5, week: '' });

/**
 * The editor's setting when a strategy is opened: the stored one; absent and the strategy's own conditions read a
 * channel → null (an older strategy: each condition keeps its own width); absent and no own channel → the start
 * value (the server drops the field of a strategy without channels, so it is not an older one).
 */
export const channelMinWidthOnLoad = (w, rules) => fromChannelMinWidthDTO(w)
  ?? (ownChannelReads(rules).length ? null : newChannelMinWidth());

// ---- which channels the strategy's own rules read ----

/** The channel reads of the strategy's own (not linked) conditions: `[{at, path, isCondition, direct, ruleIndex, condIndex}]`. */
export const ownChannelReads = (rules) => (rules || []).flatMap((r, ruleIndex) => (r.conditions || [])
  .flatMap((rc, condIndex) => (rc.fromFilter != null ? [] : channelReadsOf(rc.condition)
    .map((x) => ({ ...x, ruleIndex, condIndex })))));

const tfOfRead = (x) => x.at?.tf || RUN;

// The run TFs of a draft come from constructedFormat.runTfsOf, which registers itself here (that module imports this
// one, so a direct import would be circular). Without it: Day and Week, the TFs of every channel read.
let runTfsResolver = null;
export const setRunTfsResolver = (fn) => { runTfsResolver = typeof fn === 'function' ? fn : null; };
const runTfsFor = (rules, given) => (Array.isArray(given) ? given : (runTfsResolver ? runTfsResolver(rules) : ['DAY', 'WEEK']));

/**
 * Which fields the setting shows (designer §2.2; the server's canonical form, architect §2 item 2):
 * `day` - an own read can be on DAY (a Day channel, or Run TF in a strategy that runs on DAY); `week` likewise;
 * `run` - a Run TF read (note "Run TF uses the number of the timeframe you run on"); `any` - an own channel read.
 * Only Week → one field that holds the Week number in `value`.
 */
export const minWidthFields = (rules, givenRunTfs = null) => {
  const reads = ownChannelReads(rules);
  const runTfs = reads.some((x) => tfOfRead(x) === RUN) ? runTfsFor(rules, givenRunTfs) : [];
  const run = reads.some((x) => tfOfRead(x) === RUN);
  let day = reads.some((x) => tfOfRead(x) === 'DAY') || (run && runTfs.includes('DAY'));
  const week = reads.some((x) => tfOfRead(x) === 'WEEK') || (run && runTfs.includes('WEEK'));
  if (reads.length && !day && !week) day = true; // no run TF fits (an error elsewhere): show the one field
  return { any: reads.length > 0, day, week, run, both: day && week, weekOnly: week && !day };
};

/** The label of the main field: "Min channel width", or "Min channel width, Week channels" when only Week is read. */
export const mainFieldLabel = (fields) => (fields?.weekOnly ? 'Min channel width, Week channels' : 'Min channel width');

/** The strategy's number (%) for a channel on `tf` (RUN = Day, as on the server's DAY run); null without a setting. */
export const minWidthFor = (setting, fields, tf) => {
  if (!setting) return null;
  if (tf === 'WEEK' && fields?.both && numOf(setting.week) != null) return numOf(setting.week);
  return numOf(setting.value);
};

/** The wire field of a draft: only when the setting decides and is visible (a hidden number is never sent). */
export const toChannelMinWidthDTO = (setting, rules, runTfs) => {
  if (!setting) return null;
  const f = minWidthFields(rules, runTfs);
  if (!f.any) return null;
  const out = { unit: setting.unit || CMW_PCT, value: numOf(setting.value) };
  if (f.both && numOf(setting.week) != null) out.week = numOf(setting.week);
  return out;
};

/** The comparable part of a draft (null = nothing visible / an older strategy). */
export const minWidthSignature = (setting, rules, runTfs) => {
  if (!setting) return null;
  const f = minWidthFields(rules, runTfs);
  if (!f.any) return null;
  return [setting.unit || CMW_PCT, String(setting.value ?? '').trim(), f.both ? String(setting.week ?? '').trim() : ''];
};

/** The distinct own detector widths in % (ascending), for an older strategy. */
export const ownMinWidthValues = (rules) => [...new Set(ownChannelReads(rules)
  .map((x) => fractionToPct(x.at?.channel?.minWidthPct ?? 0.05)).filter((v) => v != null))].sort((a, b) => a - b);

/** An older strategy (no setting) whose own conditions read a channel. */
export const isLegacyMinWidth = (draft) => !!draft && draft.channelMinWidth == null && ownChannelReads(draft.rules).length > 0;

// ---- texts ----

/**
 * The strategy's number as the block shows it (designer_channel_min_width_v1 §4): "10 %"; a Run TF read of a strategy
 * that runs on Day and Week with two numbers: "10 % on Day, 15 % on Week".
 */
export const strategyMinWidthText = (ctx, tf) => {
  const unit = ctx.unit || unitOfSetting(ctx.setting);
  const day = ctx.valueFor('DAY');
  const week = ctx.valueFor('WEEK');
  if ((tf || 'RUN') === 'RUN' && ctx.fields?.both && day != null && week != null && day !== week) {
    return `${valueText(day, unit)} on Day, ${valueText(week, unit)} on Week`;
  }
  const v = ctx.valueFor(tf || 'RUN');
  return v == null ? '' : valueText(v, unit);
};


/** "10 %" / "10 %, Week 15 %" / "7 × ATR" (Helper cards, Backtest line); '' when nothing is visible. */
export const settingValueText = (setting, fields) => {
  if (!setting || !fields?.any) return '';
  const v = numOf(setting.value);
  if (v == null) return '';
  const unit = unitOfSetting(setting);
  const w = fields.both ? numOf(setting.week) : null;
  if (fields.weekOnly) return `${valueText(v, unit)} on Week`;
  return w != null ? `${valueText(v, unit)}, Week ${valueText(w, unit)}` : valueText(v, unit);
};

/** The setting of a stored definition (wire shape) as a text: "Min channel width 10 %, Week 15 %"; '' when absent. */
export const wireSettingText = (w) => {
  const s = fromChannelMinWidthDTO(w);
  if (!s) return '';
  const unit = unitOfSetting(s);
  const week = numOf(s.week);
  return `Min channel width ${valueText(s.value, unit)}${week != null ? `, Week ${valueText(week, unit)}` : ''}`;
};

/** "from 0 to below 100 %" / "5 to 20 × ATR. A channel is confirmed only from 5 ATR, ..." (designer §2.6). */
const rangeText = (u) => (u.unit === CMW_ATR
  ? `${u.min} to ${u.max} × ATR. A channel is confirmed only from 5 ATR, so a lower value changes nothing`
  : `from ${u.min} to ${u.maxExclusive ? 'below ' : ''}${u.max} %`);

/** Is `n` inside the limits of a unit. */
export const inUnitRange = (n, u) => n != null && n >= u.min && (u.maxExclusive ? n < u.max : n <= u.max);

/**
 * Client checks of the setting (designer §2.6, architect §8): `{value: string[], week: string[]}`; an older strategy
 * or a hidden setting has none.
 */
export const validateChannelMinWidth = (draft, runTfs, unitMeta = null) => {
  const out = { value: [], week: [] };
  const s = draft?.channelMinWidth;
  if (!s) return out;
  const f = minWidthFields(draft.rules, runTfs);
  if (!f.any) return out;
  if (!blank(s.unit) && s.unit !== CMW_PCT && s.unit !== CMW_ATR) {
    out.value.push('Pick % of price or × ATR.');
    return out;
  }
  const u = cmwUnitOf(unitMeta, unitOfSetting(s));
  const inRange = (n) => inUnitRange(n, u);
  const mainName = f.weekOnly ? 'Week channels' : 'Min channel width';
  const v = numOf(s.value);
  if (v == null) out.value.push(f.weekOnly ? 'Enter Min channel width for Week channels.' : 'Enter Min channel width.');
  else if (!inRange(v)) out.value.push(`${mainName} must be ${rangeText(u)}.`);
  if (f.both && !blank(s.week)) {
    const w = numOf(s.week);
    if (w == null || !inRange(w)) out.week.push(`Week channels must be ${rangeText(u)}.`);
  }
  return out;
};

/** The server path of a setting error → 'value' / 'week' (architect §8), else null. */
export const minWidthFieldOfPath = (path) => {
  const m = /^channelMinWidth(?:\.(value|week|unit))?/.exec(path || '');
  if (!m) return null;
  return m[1] === 'week' ? 'week' : 'value';
};

// ---- the unit select (designer §2.3) ----

/**
 * The unit changes: the number starts at the new unit's start value (5) and Week is emptied.
 * @returns {{setting, note: {text, kind: 'unit'}}|null} null when the unit stays
 */
export const changeMinWidthUnit = (setting, unit, meta = null) => {
  const next = unit === CMW_ATR ? CMW_ATR : CMW_PCT;
  if (!setting || unitOfSetting(setting) === next) return null;
  const u = cmwUnitOf(meta, next);
  return {
    setting: { ...setting, unit: next, value: u.start, week: '' },
    note: { kind: 'unit', text: `Unit changed to ${u.label}: the number starts at ${String(u.start)} again.` },
  };
};

// ---- "Use one for the whole strategy" (designer §3) ----

/**
 * An older strategy gets the setting: all own values equal → that value; else empty (the user types one).
 * @returns {{draft, note: {text, kind}}}
 */
export const oneWidthForStrategy = (draft) => {
  const values = ownMinWidthValues(draft.rules);
  const same = values.length === 1;
  const next = { ...draft, channelMinWidth: { unit: CMW_PCT, value: same ? values[0] : '', week: '' } };
  const saved = draft.id != null ? ' Saving makes this permanent; the earlier version is kept.' : '';
  const text = same
    ? `Min channel width is now ${pctText(values[0])} for the whole strategy. All conditions already used ${pctText(values[0])}, so the results stay the same.${saved}`
    : `The conditions use ${pctListText(values)}. Type one number for all of them. The rules will read other channels, so the trades change.${saved}`;
  return { draft: next, note: { text, kind: 'useOne' } };
};

// ---- the grey line at a width condition and "Use as Min channel width" (designer §5) ----

const SILENT = Object.freeze({
  LongOpen: 'gives no signal', ShortOpen: 'gives no signal', LongClose: 'does not sell', ShortClose: 'does not cover',
  LongBlock: 'does not block',
});

const AT_LEAST = { GT: true, GTE: true, LT: false, LTE: false };
const FLIP = { GT: 'LT', GTE: 'LTE', LT: 'GT', LTE: 'GTE' };

/** Current value of a threshold: the axis value when linked; `ranged` when the axis sweeps (min < max). */
const thresholdOf = (rc, suffix, literal, axes) => {
  const terms = rc.links?.[suffix];
  if (!terms || !terms.length) return { value: numOf(literal), ranged: false };
  if (terms.length !== 1 || terms[0].sign < 0) return { value: null, ranged: true };
  const a = (axes || []).find((x) => x.name === terms[0].axis);
  if (!a) return { value: null, ranged: true };
  const lo = numOf(a.min);
  const hi = numOf(a.max);
  const ranged = lo != null && hi != null && hi > lo;
  return { value: ranged ? lo : numOf(a.value), ranged };
};

/**
 * The width bound of a condition: `{tf, atLeast, x, ranged, unit, xText, own, suffix, hasMax}` or null.
 * + Channel metric "Width, % of price" of the current channel; a Comparison of the current Channel width with a
 * number. `unit` - the unit of the Min channel width the bound is in: PCT (a width in % of price), ATR (a width in
 * price against "0 + k × ATR 14" of the same timeframe, x = k), null for anything else (a width in price, another
 * margin, a tolerance).
 */
export const widthBoundOf = (rc, axes = []) => {
  const c = rc?.condition;
  if (!c || rc.fromFilter != null) return null;
  if (c.type === 'CHANNEL_METRIC') {
    if (Number(c.level ?? 0) !== 0 || !['WIDTH_PCT', 'WIDTH'].includes(c.metric)) return null;
    const lo = thresholdOf(rc, 'min', c.min, axes);
    const hi = thresholdOf(rc, 'max', c.max, axes);
    const pick = lo.value != null ? { ...lo, atLeast: true, suffix: 'min' } : hi.value != null ? { ...hi, atLeast: false, suffix: 'max' } : null;
    if (!pick) return null;
    const unit = c.metric === 'WIDTH_PCT' ? CMW_PCT : null;
    return {
      tf: c.tf || RUN, atLeast: pick.atLeast, x: pick.value, ranged: pick.ranged, unit, suffix: pick.suffix,
      xText: unit ? pctText(pick.value) : String(Number(pick.value.toFixed(6))),
      own: fractionToPct(c.channel?.minWidthPct ?? 0.05), hasMax: lo.value != null && hi.value != null,
    };
  }
  if (c.type !== 'COMPARE' || !(c.op in AT_LEAST)) return null;
  const isWidth = (o) => o?.kind === 'CH_WIDTH' && Number(o.level ?? 0) === 0;
  const widthLeft = isWidth(c.left) && c.right?.kind === 'CONST';
  const widthRight = isWidth(c.right) && c.left?.kind === 'CONST';
  if (!widthLeft && !widthRight) return null;
  const w = widthLeft ? c.left : c.right;
  const constSide = widthLeft ? 'right' : 'left';
  const op = widthLeft ? c.op : FLIP[c.op];
  const t = thresholdOf(rc, `${constSide}.const`, c[constSide]?.value, axes);
  if (t.value == null) return null;
  const margin = c.margin && c.margin.of ? c.margin : null;
  const tol = numOf(c.tolerancePct) ?? 0;
  const wTf = w.tf || RUN;
  // "width ≥ 0 + k × ATR 14" of the channel's own timeframe: a bound in × ATR (screener stores "≥ 7 × ATR" so)
  const atrBound = !!margin && margin.of.kind === 'ATR' && Number(margin.of.n ?? 14) === 14
    && (margin.of.tf == null || margin.of.tf === wTf) && margin.sign !== 'MINUS' && w.mode !== 'PCT' && tol === 0 && t.value === 0 && !t.ranged;
  if (atrBound) {
    const k = thresholdOf(rc, 'margin.k', margin.k, axes);
    if (k.value == null) return null;
    return {
      tf: wTf, atLeast: AT_LEAST[op], x: k.value, ranged: k.ranged, unit: CMW_ATR, suffix: 'margin.k', xText: atrText(k.value),
      own: fractionToPct(w.channel?.minWidthPct ?? 0.05), hasMax: false,
    };
  }
  const unit = w.mode === 'PCT' && !margin && tol === 0 ? CMW_PCT : null;
  let xText;
  if (margin) {
    const k = String(Number(Number(margin.k).toFixed(6)));
    const of = margin.of.kind === 'ATR' ? `ATR ${margin.of.n ?? 14}` : margin.of.kind === 'CH_WIDTH' ? 'the channel width' : margin.of.kind;
    xText = t.value === 0 ? `${k} × ${of}` : `${String(t.value)} ${margin.sign === 'MINUS' ? '−' : '+'} ${k} × ${of}`;
  } else xText = w.mode === 'PCT' ? pctText(t.value) : String(Number(t.value.toFixed(6)));
  return {
    tf: wTf, atLeast: AT_LEAST[op], x: t.value, ranged: t.ranged, unit, suffix: `${constSide}.const`, xText,
    own: fractionToPct(w.channel?.minWidthPct ?? 0.05), hasMax: false,
  };
};

/**
 * The grey note of a width condition (designer §5 table): `{text, offer: {value, tf, unit} | null}` or null.
 * A bound in the setting's unit is compared with the setting; a bound in the other unit (% against × ATR) is "checked
 * on top of it" and may still be offered (stage 2: the click takes the number and its unit).
 * @param {Object} o
 * @param {Object} o.rc the rule's condition `{id, condition, links, fromFilter?}`
 * @param {string} o.signalType the rule's signal type (wording)
 * @param {Object|null} o.setting the strategy's setting (null = an older strategy)
 * @param {Object} o.fields minWidthFields of the draft
 * @param {Array} [o.axes]
 * @param {Object} [o.unitMeta] normalized meta.channelMinWidth (the limits of each unit)
 */
export const widthNoteOf = ({ rc, signalType, setting, fields, axes = [], unitMeta = null }) => {
  const b = widthBoundOf(rc, axes);
  if (!b) return null;
  const silent = SILENT[signalType] || 'gives no signal';
  const entry = signalType === 'LongOpen' || signalType === 'ShortOpen';
  const offerable = entry && b.atLeast && !b.ranged && !!b.unit && inUnitRange(b.x, cmwUnitOf(unitMeta, b.unit));
  if (!setting) { // an older strategy: each condition has its own width (in %)
    if (!offerable || b.unit !== CMW_PCT || b.own == null || b.own > b.x) return null;
    const head = b.own < b.x ? `Channels are searched from ${pctText(b.own)} here.` : `Channels are already searched from ${pctText(b.x)}.`;
    return {
      text: `${head} To search from ${pctText(b.x)} in the whole strategy, use ${pctText(b.x)} as Min channel width.`,
      offer: { value: b.x, tf: b.tf, unit: CMW_PCT },
    };
  }
  const m = minWidthFor(setting, fields, b.tf);
  if (m == null) return null;
  const unit = unitOfSetting(setting);
  const M = valueText(m, unit);
  if (b.unit !== unit) {
    const offer = offerable ? { value: b.x, tf: b.tf, unit: b.unit } : null;
    const X = offer ? valueText(b.x, b.unit) : '';
    return {
      text: `Min channel width is ${M}. This condition is checked on top of it: while the channel is ${b.atLeast ? 'narrower' : 'wider'} than ${b.xText}, the rule ${silent}.`
        + (offer ? ` To search channels from ${X} instead, use ${X} as Min channel width.` : ''),
      offer,
    };
  }
  const X = valueText(b.x, unit);
  const below = b.ranged && b.x <= m ? ` This holds for values below ${M}.` : '';
  if (b.atLeast && b.x <= m) {
    return { text: `Min channel width is already ${M}, so this is true almost always. You can remove it.${below}`, offer: null };
  }
  if (b.atLeast) {
    const offer = offerable ? { value: b.x, tf: b.tf, unit } : null;
    const base = `Min channel width is ${M}. While the channel is ${String(Number(Number(m).toFixed(6)))} to ${X} wide, this rule ${silent}.`;
    return {
      text: offer ? `${base} To read the wider channel instead, use ${X} as Min channel width.` : `${base}${below}`,
      offer,
    };
  }
  if (b.x <= m) {
    return { text: `Min channel width is ${M}, so there are almost no channels this narrow. This is almost never true.${below}`, offer: null };
  }
  return null;
};

const ruleName = (rule, i) => (rule?.id != null ? `R${rule.id}` : `rule #${i + 1}`);

/**
 * "Use as Min channel width" (designer §5 "After the click"): the bound's number becomes the setting (a Week condition
 * → Week channels when both fields are shown), the bound is removed (the condition stays with only its Max, else it
 * disappears). `runTfs` - the draft's run TFs before the click.
 * @returns {{draft, note: {text, kind: 'useAs', field: 'value'|'week'}}|null}
 */
export const takeAsMinWidth = (draft, ri, ci, runTfs) => {
  const rule = draft.rules?.[ri];
  const rc = rule?.conditions?.[ci];
  const b = widthBoundOf(rc, draft.axes);
  if (!b || !b.unit) return null;
  const unit = b.unit;
  const fields = minWidthFields(draft.rules, runTfs);
  const before = draft.channelMinWidth;
  // the other unit: the number and its unit go to the setting, for Day and Week (one unit for both)
  const sameUnit = !!before && unitOfSetting(before) === unit;
  const toWeek = sameUnit && fields.both && b.tf === 'WEEK';
  const field = toWeek ? 'week' : 'value';
  let was = '';
  if (before) {
    const old = toWeek ? (numOf(before.week) ?? numOf(before.value)) : numOf(before.value);
    if (old != null) was = ` (was ${valueText(old, unitOfSetting(before))})`;
  } else {
    const others = ownChannelReads(draft.rules).filter((x) => !(x.ruleIndex === ri && x.condIndex === ci));
    const values = [...new Set(others.map((x) => fractionToPct(x.at?.channel?.minWidthPct ?? 0.05)))].sort((a, c) => a - c);
    if (others.length) was = ` (was ${pctListText(values)} in ${others.length} other condition${others.length === 1 ? '' : 's'})`;
  }
  const setting = sameUnit ? { ...before, [field]: b.x } : { unit, value: b.x, week: '' };
  // the bound goes; a + Channel condition with a Max left keeps it
  const c = rc.condition;
  const links = { ...(rc.links || {}) };
  let conditions;
  let maxStays = false;
  if (c.type === 'CHANNEL_METRIC' && b.suffix === 'min' && numOf(c.max) != null) {
    delete links.min;
    maxStays = true;
    conditions = rule.conditions.map((x, j) => (j === ci ? { ...x, condition: { ...c, min: '' }, links } : x));
  } else {
    conditions = rule.conditions.filter((_, j) => j !== ci);
  }
  const rules = draft.rules.map((r, j) => (j === ri ? { ...r, conditions } : r));
  const name = ruleName(rule, ri);
  const who = toWeek ? 'Min channel width for Week channels' : 'Min channel width';
  const removed = maxStays
    ? `The lower limit of the width condition in ${name} was removed; its upper limit stays.`
    : `The width condition in ${name} was removed.`;
  const empty = conditions.length === 0 ? ` ${name} has no conditions now: add one or remove the rule.` : '';
  return {
    draft: { ...draft, rules, channelMinWidth: setting },
    note: {
      kind: 'useAs',
      field,
      text: `${who} is now ${valueText(b.x, unit)} for the whole strategy${was}. ${removed} Run the Preview again: the rules may read other channels.${empty}`,
    },
  };
};

// ---- linked filters, copy from a filter (designer §6, §7) ----

/** The own detector widths (%) of a linked filter's conditions in a rule. */
export const linkedFilterWidths = (rule, filterId) => [...new Set((rule?.conditions || [])
  .filter((rc) => rc.fromFilter === filterId)
  .flatMap((rc) => channelReadsOf(rc.condition).map((x) => fractionToPct(x.at?.channel?.minWidthPct ?? 0.05))))]
  .sort((a, b) => a - b);

/**
 * The lines of a linked filter group (designer §6): `{line, header}`; `line` '' when the filter reads no channel,
 * `header` (closed group) only when the numbers differ from the strategy's.
 */
export const linkedFilterWidthText = (values, strategyValue, unit = CMW_PCT) => {
  if (!values.length) return { line: '', header: '', differs: false };
  const from = `Min width ${pctListText(values)}, from the filter.`;
  // a filter's width is in % of price; a strategy in × ATR always differs
  const differs = strategyValue != null && (unit === CMW_ATR || values.some((v) => v !== strategyValue));
  if (!differs) return { line: from, header: '', differs: false };
  const S = valueText(strategyValue, unit);
  return {
    line: `${from} This strategy uses ${S}, so these conditions may read another channel than your own rules. Turn them into editable conditions to use ${S} here too.`,
    header: `min width ${pctListText(values)}, from the filter`,
    differs: true,
  };
};

/**
 * Copy from a filter (architect §4 COPY; designer §7): the note of the dialog and the setting the draft gets.
 * `cmw` = FilterConditionsDTO.channelMinWidth `{values: number[], suggested: {unit, value}}` (null when the filter
 * reads no channel). The setting is applied only when the target has none and reads no own channel.
 * @returns {{note: string, setting: Object|null}} setting = the draft's new setting, null = unchanged
 */
export const filterCopyWidth = (draft, cmw) => {
  const values = (cmw?.values || []).filter((v) => numOf(v) != null).map(Number).sort((a, b) => a - b);
  if (!values.length) return { note: '', setting: null };
  const own = ownChannelReads(draft?.rules).length > 0;
  const s = draft?.channelMinWidth;
  if (!s && own) return { note: `The copied conditions keep Min width ${pctListText(values)}, as in the filter.`, setting: null };
  if (!own) {
    const pick = numOf(cmw?.suggested?.value) ?? values[values.length - 1];
    const setting = { unit: cmw?.suggested?.unit || CMW_PCT, value: pick, week: '' };
    if (values.length > 1) {
      return {
        note: `The filter uses ${pctListText(values)}. Min channel width becomes ${pctText(pick)}; change it after copying if needed.`,
        setting,
      };
    }
    return { note: `Min channel width of this strategy becomes ${pctText(pick)}, as in the filter.`, setting };
  }
  const mine = numOf(s.value);
  const unit = unitOfSetting(s);
  if (unit === CMW_PCT && values.length === 1 && values[0] === mine) return { note: '', setting: null };
  const M = valueText(mine, unit);
  return { note: `The filter uses ${pctListText(values)}, this strategy ${M}. The copied conditions will use ${M}.`, setting: null };
};

// ---- unpack (architect §4.1, designer §7) ----

export const UNPACK_CMW_STATES = Object.freeze(['FROM_SOURCE', 'FROM_TARGET', 'LEGACY', 'SAME', 'CHOOSE']);

/** One side of UnpackDTO.channelMinWidth: `{setting: {unit, value, week}|null, ownValues: number[]}`. */
const unpackSideOf = (x) => ({
  setting: fromChannelMinWidthDTO(x?.setting),
  ownValues: (Array.isArray(x?.ownValues) ? x.ownValues : []).filter((v) => numOf(v) != null).map(Number).sort((a, b) => a - b),
});

/** UnpackDTO.channelMinWidth → `{state, target, source}`, or null (older backend / absent). */
export const normalizeUnpackMinWidth = (d) => {
  if (!d || typeof d !== 'object' || !UNPACK_CMW_STATES.includes(d.state)) return null;
  return { state: d.state, target: unpackSideOf(d.target), source: unpackSideOf(d.source) };
};

/** "10 %, Week 15 %" of a side, or "5 % and 10 %, set in each condition"; '' when it has nothing. */
export const unpackSideText = (side) => {
  if (side?.setting) {
    const unit = unitOfSetting(side.setting);
    const w = numOf(side.setting.week);
    return `${valueText(side.setting.value, unit)}${w != null ? `, Week ${valueText(w, unit)}` : ''}`;
  }
  if (side?.ownValues?.length === 1) return pctText(side.ownValues[0]);
  if (side?.ownValues?.length > 1) return `${pctListText(side.ownValues)}, set in each condition`;
  return '';
};

/** Can this side be chosen as one setting (a legacy side with several numbers cannot). */
export const unpackSideChoosable = (side) => !!side?.setting || side?.ownValues?.length === 1;

/**
 * The request part of the user's choice: `{choice: 'TARGET'|'SOURCE'}` or `{choice: 'VALUE', unit, value}`; null
 * while nothing (valid) is chosen.
 */
export const unpackChoiceRequest = (choice, typed) => {
  if (choice === 'TARGET' || choice === 'SOURCE') return { choice };
  if (choice === 'VALUE') {
    const v = numOf(typed);
    return v == null ? null : { choice: 'VALUE', unit: CMW_PCT, value: v };
  }
  return null;
};

/** A typed unpack value out of range → the text; '' when fine or empty. */
export const unpackValueError = (typed, unitMeta = CMW_PCT_UNIT) => {
  if (blank(typed)) return '';
  const v = numOf(typed);
  const u = unitMeta || CMW_PCT_UNIT;
  if (v == null || v < u.min || (u.maxExclusive ? v >= u.max : v > u.max)) return `Min channel width must be ${rangeText(u)}.`;
  return '';
};

// ---- result / preview channel sources (architect §9 item 7) ----

/** Does a source of a result belong to a condition `R<r>.C<c>` (readBy), when the server says so. */
export const sourceReadBy = (source, ruleId, condId) => Array.isArray(source?.readBy)
  && source.readBy.includes(`R${ruleId}.C${condId}`);
