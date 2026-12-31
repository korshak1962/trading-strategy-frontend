// src/components/strategyConstructor/channelMinWidth.js
//
// One Min channel width per strategy, stages 1-3: the setting in % of price or × ATR, and (stage 3) the number as an
// optimizer parameter (screener logs/agents/architect_channel_min_width_v1.md §2, §4.1, §6, §8, §9;
// designer_channel_min_width_v1.md §2-§8, §10).
//
// Wire: `channelMinWidth: {unit: 'PCT' | 'ATR', value: 10, <timeframe>?: 15, links?: {value?: {terms}, <timeframe>?:
// {terms}}}` in the definition, absent in an older strategy. `value` is the common number; the key of an own number is
// the timeframe's code in lower case (`hour`, `week`), and it wins for the channels of that timeframe. A link
// (stage 3) has one term, sign +1, an axis of kind CONST; the literal sent is the axis value, as for a linked threshold.
// `value` is in the unit the user sees (10 = 10 %, 7 = 7 × ATR); one unit for all numbers. Editor draft: the same flat
// shape (strings while typed; an own key with '' = its box is open and empty = the common number; `links: {<field>: terms}`
// with terms `[{sign: 1, axis}]`), or null = an older strategy that reads a channel ("set in each condition").
// Only the strategy's own conditions count; a linked filter keeps the width of the filter.
//
// Pure logic: no React, nothing from constructedFormat.js (that module imports this one).
import {
  RUN, featureTimeframes, isTimeframe, timeframeLabel, timeframeRank, timeframesText,
} from '../../api/timeframes';
import { channelReadsOf } from '../../utils/channelOperand';
import {
  CMW_ATR, CMW_ATR_UNIT, CMW_PCT, CMW_PCT_UNIT, CMW_UNITS, cmwUnitOf,
} from './channelMinWidthUnits';
import { confirmAtAxes, confirmAxisUsage, confirmMeta, effectiveConfirm } from './channelConfirmUnits';
import { numberAxisUsage } from './indicatorParams';

export { CMW_ATR, CMW_ATR_UNIT, CMW_PCT, CMW_PCT_UNIT, CMW_UNITS, cmwUnitOf };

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

// ---- the common number and the own numbers of timeframes ----

/** The field of the common number; every other field of a setting is the key of an own number. */
export const COMMON = 'value';
const NOT_OWN = ['unit', COMMON, 'links'];
/** The key of a timeframe's own number, and the timeframe of a key (null for the common number). */
export const ownKeyOf = (tf) => String(tf).toLowerCase();
export const timeframeOfKey = (key) => (!key || key === COMMON ? null : key.toUpperCase());

/** The keys of the own numbers of a setting (also of empty boxes), from the shortest timeframe to the longest. */
export const ownKeysOf = (setting) => Object.keys(setting || {}).filter((k) => !NOT_OWN.includes(k))
  .sort((a, b) => timeframeRank(timeframeOfKey(a)) - timeframeRank(timeframeOfKey(b)));

/** "Min channel width" / "Min channel width for Hour channels" */
export const minWidthName = (tf = null) => (tf ? `Min channel width for ${timeframeLabel(tf)} channels` : 'Min channel width');

/** The timeframes the server takes an own number for: `ownTimeframes` of `meta.channelMinWidth` ([] before it is loaded). */
export const ownTimeframesOf = (meta) => meta?.ownTimeframes ?? [];

// ---- wire ----

/** ChannelMinWidth of a DTO → the editor's setting, or null when absent / not readable. */
export const fromChannelMinWidthDTO = (w) => {
  if (!w || typeof w !== 'object' || numOf(w.value) == null) return null;
  const out = { unit: typeof w.unit === 'string' && w.unit ? w.unit : CMW_PCT, value: Number(w.value) };
  ownKeysOf(w).forEach((k) => { if (numOf(w[k]) != null) out[k] = Number(w[k]); });
  const links = linksOf(w.links);
  if (links) out.links = links;
  return out;
};

// ---- links (stage 3, architect §6): the number linked to an axis ----

/** Wire / editor link (`{terms}` or a terms array) → editor terms `[{sign, axis}]`, null when empty. */
const termsOf = (x) => {
  const terms = Array.isArray(x) ? x : Array.isArray(x?.terms) ? x.terms : [];
  const out = terms.filter((t) => t && typeof t.axis === 'string' && t.axis)
    .map((t) => ({ sign: Number(t.sign) < 0 ? -1 : 1, axis: t.axis }));
  return out.length ? out : null;
};

/** `links` of a DTO or a draft → `{<field>: terms}`, null when none. */
const linksOf = (links) => {
  if (!links || typeof links !== 'object') return null;
  const out = {};
  Object.keys(links).forEach((f) => { const t = termsOf(links[f]); if (t) out[f] = t; });
  return Object.keys(out).length ? out : null;
};

/** The linked fields of a setting: the common one first, then by timeframe. */
export const linkedFieldsOf = (setting) => [COMMON, ...ownKeysOf(setting?.links)].filter((f) => termsOf(setting?.links?.[f]));

/** The terms of a field of a setting, null when not linked. */
export const minWidthLinkOf = (setting, field) => termsOf(setting?.links?.[field]);

/** The axis of a linked field (`{name, kind, value, min, max, step}`), null when not linked / missing. */
export const minWidthAxisOf = (setting, field, axes) => {
  const t = minWidthLinkOf(setting, field);
  return t ? (axes || []).find((a) => a.name === t[0].axis) || null : null;
};

/**
 * The setting with every linked field at its axis value (the number the strategy runs with at the axes' defaults);
 * a missing axis keeps the literal. Unchanged when nothing is linked.
 */
export const effectiveMinWidth = (setting, axes) => {
  if (!setting?.links) return setting;
  let out = setting;
  linkedFieldsOf(setting).forEach((f) => {
    const a = minWidthAxisOf(setting, f, axes);
    if (a && numOf(a.value) != null) out = { ...out, [f]: Number(a.value) };
  });
  return out;
};

/** The setting with `field` linked to `axis` (null = unlinked). */
export const setMinWidthLink = (setting, field, terms) => {
  const links = { ...(setting?.links || {}) };
  const t = termsOf(terms);
  if (t) links[field] = [{ sign: 1, axis: t[0].axis }];
  else delete links[field];
  const next = { ...setting, links };
  if (!Object.keys(links).length) delete next.links;
  return next;
};

/** How many links of the setting use each axis: `{$MinChannelWidth: 1}`. */
export const minWidthAxisUsage = (setting) => {
  const n = {};
  linkedFieldsOf(setting).forEach((f) => (minWidthLinkOf(setting, f) || []).forEach((t) => { n[t.axis] = (n[t.axis] || 0) + 1; }));
  return n;
};

/** `{axisName: {unit, tf}}` (tf null = the common number) of a setting's links (Backtester rows, Best Parameters). */
export const minWidthAxesOf = (setting) => {
  const out = {};
  if (!setting) return out;
  const unit = unitOfSetting(setting);
  linkedFieldsOf(setting).forEach((f) => { out[minWidthLinkOf(setting, f)[0].axis] = { unit, tf: timeframeOfKey(f) }; });
  return out;
};

/**
 * A new axis for a field (designer §2.4): `$MinChannelWidth` / `$MinChannelWidth<Timeframe>` (a free name), kind CONST,
 * fixed at the current number (value = min = max), step and bounds of the unit, the description filled.
 */
export const newMinWidthAxis = (axes, field, value, unitMeta) => {
  const u = unitMeta || CMW_PCT_UNIT;
  const tf = timeframeOfKey(field);
  const base = `MinChannelWidth${tf ? field.charAt(0).toUpperCase() + field.slice(1) : ''}`;
  const names = new Set((axes || []).map((a) => a.name));
  let name = `$${base}`;
  for (let k = 2; names.has(name); k += 1) name = `$${base}${k}`;
  const v = numOf(value) ?? u.start;
  const hi = u.max == null ? '' : u.maxExclusive ? Number((u.max - 0.1).toFixed(6)) : u.max;
  return {
    name, kind: 'CONST', value: v, min: v, max: v, step: u.step, lo: u.min, hi,
    note: `Min channel width${tf ? `, ${timeframeLabel(tf)} channels` : ''}, ${u.label}`,
  };
};

/**
 * The draft with the links of `fields` dropped (each keeps the number it had through the link) and every axis that
 * nothing else uses any more removed (with its constraints). `ruleUsage` = axisUsage of the rules.
 * @returns {{draft, removed: string[], unlinked: string[]}} unlinked = the axis names that were linked
 */
export const dropMinWidthLinks = (draft, fields, ruleUsage = {}) => {
  const s = draft?.channelMinWidth;
  if (!s?.links) return { draft, removed: [], unlinked: [] };
  const eff = effectiveMinWidth(s, draft.axes);
  let next = s;
  const unlinked = [];
  fields.forEach((f) => {
    const t = minWidthLinkOf(next, f);
    if (!t) return;
    unlinked.push(t[0].axis);
    next = { ...setMinWidthLink(next, f, null), [f]: eff[f] };
  });
  if (!unlinked.length) return { draft, removed: [], unlinked };
  const still = minWidthAxisUsage(next);
  const removed = [...new Set(unlinked)].filter((n) => !ruleUsage[n] && !still[n]);
  const gone = new Set(removed);
  return {
    draft: {
      ...draft,
      channelMinWidth: next,
      axes: (draft.axes || []).filter((a) => !gone.has(a.name)),
      constraints: (draft.constraints || []).filter((c) => !gone.has(c.left) && !gone.has(c.right)),
    },
    removed,
    unlinked: [...new Set(unlinked)],
  };
};

// ---- the number as a parameter (stage 3, architect §6) ----

/** `channelMinWidth.pct` / `.atr` (the common number), `channelMinWidth.<timeframe>.pct` / `.atr` (an own one). */
const CMW_PARAM_RE = /^channelMinWidth\.(?:([a-z][a-z0-9]*)\.)?(pct|atr)$/;

/** The parameter name of a number: `tf` null = the common one. */
export const minWidthParamName = (unit, tf = null) => `channelMinWidth.${tf ? `${ownKeyOf(tf)}.` : ''}${unit === CMW_ATR ? 'atr' : 'pct'}`;

/** What a parameter name holds: `{unit, tf}` (tf null = the common number) or null. */
export const minWidthParamOf = (name) => {
  const m = typeof name === 'string' ? CMW_PARAM_RE.exec(name) : null;
  return m ? { unit: m[2] === 'atr' ? CMW_ATR : CMW_PCT, tf: timeframeOfKey(m[1]) } : null;
};

/** Is `name` a Min channel width parameter. */
export const isMinWidthParam = (name) => minWidthParamOf(name) != null;

/** "Min channel width, %" / "Min channel width, × ATR" / "Min channel width, Week, %" (designer §8). */
export const minWidthParamLabel = (name) => {
  const p = minWidthParamOf(name);
  if (!p) return null;
  return `Min channel width, ${p.tf ? `${timeframeLabel(p.tf)}, ` : ''}${p.unit === CMW_ATR ? '× ATR' : '%'}`;
};

/** Tooltip of the parameter in Backtest / Optimize (designer §8). */
export const MIN_WIDTH_PARAM_TOOLTIP = 'The narrowest channel the strategy may read, for all its rules. In Optimize every value may '
  + 'read other channels. Neighbouring values can give very different results: then the best one '
  + 'is not reliable.';

/** Tooltip of an own number: added to the common tooltip in a run. */
export const ownWidthTooltip = (tf) => `The number for channels built from ${timeframeLabel(tf)} bars. Empty = the common number.`;
/** Added to the tooltip of the common number where an own one is possible. */
export const COMMON_WIDTH_TOOLTIP = 'One number for all timeframes; + Own number sets another one for a single timeframe.';

/** The grey line under Best Parameters when the number was searched (designer §8). */
export const MIN_WIDTH_SEARCHED_TEXT = 'Min channel width was searched. Before you trust the best value, run Backtest with the '
  + 'values next to it. If the results are very different, the best value is not reliable.';

/** How many values a grid min..max by step has (1 when fixed); Infinity for a bad step. */
const gridCount = (min, max, step) => {
  if (!(max > min)) return 1;
  if (!(step > 0)) return Infinity;
  return Math.round((max - min) / step) + 1; // the server / optimizer count
};

/**
 * The range problem of a Min channel width parameter or axis (designer §2.6, architect §8): the value (Backtest) or
 * Min / Max (Optimize) outside the unit's limits, or more than `maxGridValues` values. null when fine or not numbers.
 * @param {{value?, min?, max?, step?}} p
 * @param {string} unit PCT / ATR
 * @param {Object} o
 * @param {string} [o.name] the axis name ("$MinChannelWidth: Min and Max must be ..."); absent = a fixed number
 * @param {string|null} [o.tf] the timeframe of an own number
 * @param {'backtest'|'optimize'} [o.mode]
 * @param {Object} [o.meta] normalized meta.channelMinWidth
 * @param {boolean} [o.bare] no subject ("Min and Max must be ..."): the axes list already prefixes each line with the axis name
 */
export const minWidthRangeProblem = (p, unit, { name = null, tf = null, mode = 'optimize', meta = null, bare = false } = {}) => {
  const u = cmwUnitOf(meta, unit);
  const maxGrid = numOf(meta?.maxGridValues) ?? 40;
  const range = rangeText(u);
  if (mode === 'backtest') {
    const v = numOf(p?.value);
    if (v == null || inUnitRange(v, u)) return null;
    if (bare) return `Value must be ${range}.`;
    return name ? `${name} must be ${range}.` : `Min channel width${tf ? `, ${timeframeLabel(tf)},` : ''} must be ${range}.`;
  }
  const lo = numOf(p?.min);
  const hi = numOf(p?.max);
  if (lo == null || hi == null) return null;
  if (!inUnitRange(lo, u) || !inUnitRange(hi, u)) {
    if (bare) return `Min and Max must be ${range}.`;
    return `${name || `Min channel width${tf ? `, ${timeframeLabel(tf)}` : ''}`}: Min and Max must be ${range}.`;
  }
  if (gridCount(lo, hi, numOf(p?.step)) > maxGrid) {
    return `Min channel width can take at most ${maxGrid} values in one search. Use a larger step.`;
  }
  return null;
};

/**
 * Axis errors of the setting's links in the editor (architect §8): `{axisName: string[]}` - the axis kind (CONST),
 * Value / Min / Max in the unit's limits, at most `maxGridValues` values; a link to a missing axis is a field error.
 */
export const minWidthAxisErrors = (setting, axes, meta = null) => {
  const out = {};
  if (!setting?.links) return out;
  const unit = unitOfSetting(setting);
  linkedFieldsOf(setting).forEach((f) => {
    const a = minWidthAxisOf(setting, f, axes);
    if (!a) return;
    const e = [];
    if (a.kind !== 'CONST') e.push('Min channel width takes one axis of kind constant, without a sign.');
    // bare: the axes list prints "<axis name>: <message>" itself (fix round 2: the name was repeated)
    const v = minWidthRangeProblem({ value: a.value }, unit, { mode: 'backtest', meta, bare: true });
    const r = minWidthRangeProblem(a, unit, { mode: 'optimize', meta, bare: true });
    if (r) e.push(r);
    else if (v) e.push(v);
    if (e.length) out[a.name] = [...(out[a.name] || []), ...e];
  });
  return out;
};

/** A new strategy's setting: the start value of % (designer §2.2: "value 5. No message"). */
export const newChannelMinWidth = (unitMeta = CMW_PCT_UNIT) => ({ unit: CMW_PCT, value: unitMeta?.start ?? 5 });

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

// The run timeframes of a draft come from constructedFormat.runTfsOf, which registers itself here (that module imports
// this one, so a direct import would be circular). Without it: every timeframe a channel can be read on.
let runTfsResolver = null;
export const setRunTfsResolver = (fn) => { runTfsResolver = typeof fn === 'function' ? fn : null; };
const runTfsFor = (rules, given) => (Array.isArray(given) ? given : (runTfsResolver ? runTfsResolver(rules) : featureTimeframes('CHANNEL')));

/** Known timeframes from short to long, each once. */
const sortedTfs = (tfs) => [...new Set(tfs)].filter(isTimeframe).sort((a, b) => timeframeRank(a) - timeframeRank(b));

/**
 * What the strategy's own rules can read (the server's canonical form): `any` - an own channel read; `tfs` - the
 * timeframes of the channels, from short to long (a Run TF read adds every timeframe the strategy can run on; empty
 * when none fits, an error elsewhere); `several` - more than one, so an own number has a meaning; `run` - a Run TF read.
 */
export const minWidthFields = (rules, givenRunTfs = null) => {
  const reads = ownChannelReads(rules).map(tfOfRead);
  const run = reads.includes(RUN);
  const tfs = sortedTfs([...reads, ...(run ? runTfsFor(rules, givenRunTfs) : [])]);
  return { any: reads.length > 0, run, tfs, several: tfs.length > 1 };
};

/** The timeframes of the channels one run reads (Run TF = the run's own), from short to long. */
export const runReadTimeframes = (rules, runTf) => sortedTfs(ownChannelReads(rules).map(tfOfRead).map((tf) => (tf === RUN ? runTf : tf)));

/** The keys of the own numbers that count: their timeframe can be read, next to another one. */
export const shownOwnKeys = (setting, fields) => (fields?.several
  ? ownKeysOf(setting).filter((k) => fields.tfs.includes(timeframeOfKey(k))) : []);

/** The keys of the shown own fields that hold a number (or a link); an empty one is the common number. */
const filledOwnKeys = (setting, fields) => shownOwnKeys(setting, fields).filter((k) => numOf(setting[k]) != null || minWidthLinkOf(setting, k));

/** The field of a setting that a channel on `tf` uses; Run TF = the common one. */
export const minWidthFieldFor = (setting, fields, tf) => (tf && tf !== RUN && filledOwnKeys(setting, fields).includes(ownKeyOf(tf)) ? ownKeyOf(tf) : COMMON);

/** The timeframes that use the common number. */
export const commonTimeframes = (setting, fields) => {
  const own = filledOwnKeys(setting, fields).map(timeframeOfKey);
  return (fields?.tfs || []).filter((tf) => !own.includes(tf));
};

/** The timeframes an own number can be added for: readable, without a field, and known to the server. */
export const addableTimeframes = (setting, fields, meta) => (fields?.several
  ? fields.tfs.filter((tf) => !(ownKeyOf(tf) in (setting || {})) && ownTimeframesOf(meta).includes(tf)) : []);

/** The strategy's number for a channel on `tf` (RUN = the common one); null without a setting. */
export const minWidthFor = (setting, fields, tf) => {
  if (!setting) return null;
  return numOf(setting[minWidthFieldFor(setting, fields, tf)]);
};

/** The own numbers that are set: `[{key, tf, value}]`, from short to long; `keys` = all, or only the shown ones. */
const ownNumbers = (setting, keys = ownKeysOf(setting)) => keys.filter((k) => numOf(setting[k]) != null)
  .map((key) => ({ key, tf: timeframeOfKey(key), value: numOf(setting[key]) }));

/** ", Hour 1 %, Week 10 %" */
const ownNumbersText = (list, unit) => list.map((o) => `, ${timeframeLabel(o.tf)} ${valueText(o.value, unit)}`).join('');

/** The wire field of a draft: only when the setting decides and is visible (a hidden number is never sent). */
export const toChannelMinWidthDTO = (setting, rules, runTfs, axes = null) => {
  if (!setting) return null;
  const f = minWidthFields(rules, runTfs);
  if (!f.any) return null;
  const eff = effectiveMinWidth(setting, axes);
  const out = { unit: setting.unit || CMW_PCT, value: numOf(eff.value) };
  const own = ownNumbers(eff, shownOwnKeys(eff, f));
  own.forEach((o) => { out[o.key] = o.value; });
  // stage 3: a link is sent with the axis value as the literal; an own link only while its field is shown and set
  const links = {};
  [COMMON, ...own.map((o) => o.key)].forEach((k) => {
    const t = minWidthLinkOf(setting, k);
    if (t) links[k] = { terms: [{ sign: 1, axis: t[0].axis }] };
  });
  if (Object.keys(links).length) out.links = links;
  return out;
};

/**
 * After a rule edit (fix round 1): a link whose field is no longer shown would not be sent (toChannelMinWidthDTO), and
 * the server would then refuse its axis as unused (AXIS_UNUSED). So the link is dropped with that axis when nothing
 * else uses it - the same rule as on a unit change. The common link goes when no own channel read is left, an own one
 * when its timeframe can no longer be read next to another. `ruleUsage` = axisUsage of the rules.
 * @returns {{draft, note: string|null}}
 */
export const dropHiddenMinWidthLinks = (draft, ruleUsage = {}, runTfs = null) => {
  const s = draft?.channelMinWidth;
  if (!s?.links) return { draft, note: null };
  const f = minWidthFields(draft.rules, runTfs);
  const shown = shownOwnKeys(s, f);
  const hidden = linkedFieldsOf(s).filter((k) => (k === COMMON ? !f.any : !shown.includes(k)));
  if (!hidden.length) return { draft, note: null };
  const res = dropMinWidthLinks(draft, hidden, ruleUsage);
  if (!res.unlinked.length) return { draft, note: null };
  const what = hidden.includes(COMMON) ? 'Min channel width'
    : `Min channel width for ${timeframesText(hidden.map(timeframeOfKey))} channels`;
  const names = res.unlinked.join(' and ');
  const text = res.removed.length
    ? `${what} is no longer used, so its link to ${names} was removed, and ${res.removed.join(' and ')} with it.`
    : `${what} is no longer used, so its link to ${names} was removed.`;
  return { draft: res.draft, note: text };
};

/** The comparable part of a draft (null = nothing visible / an older strategy). */
export const minWidthSignature = (setting, rules, runTfs) => {
  if (!setting) return null;
  const f = minWidthFields(rules, runTfs);
  if (!f.any) return null;
  const link = (fl) => (minWidthLinkOf(setting, fl) || []).map((t) => t.axis).join('');
  return [setting.unit || CMW_PCT, String(setting.value ?? '').trim(), link(COMMON),
    ...filledOwnKeys(setting, f).map((k) => `${k}=${String(setting[k] ?? '').trim()}${link(k)}`)];
};

/** The distinct own detector widths in % (ascending), for an older strategy. */
export const ownMinWidthValues = (rules) => [...new Set(ownChannelReads(rules)
  .map((x) => fractionToPct(x.at?.channel?.minWidthPct ?? 0.05)).filter((v) => v != null))].sort((a, b) => a - b);

/** An older strategy (no setting) whose own conditions read a channel. */
export const isLegacyMinWidth = (draft) => !!draft && draft.channelMinWidth == null && ownChannelReads(draft.rules).length > 0;

// ---- texts ----

/**
 * The strategy's number as the block shows it (designer_channel_min_width_v1 §4): "10 %"; a Run TF read of a strategy
 * with own numbers: the common number first, "5 %, Hour 1 %"; a linked number names its axis, "$MinChannelWidth = 10 %".
 */
export const strategyMinWidthText = (ctx, tf) => {
  const unit = ctx.unit || unitOfSetting(ctx.setting);
  const v = ctx.valueFor(tf || RUN);
  if (v == null) return '';
  const own = (tf || RUN) === RUN ? ownNumbers(ctx.setting, shownOwnKeys(ctx.setting, ctx.fields)).filter((o) => o.value !== v) : [];
  if (own.length) return `${valueText(v, unit)}${ownNumbersText(own, unit)}`;
  const t = minWidthLinkOf(ctx.setting, minWidthFieldFor(ctx.setting, ctx.fields, tf));
  return t ? `${t[0].axis} = ${valueText(v, unit)}` : valueText(v, unit);
};

/** "10 %" / "10 %, Week 15 %" / "7 × ATR" (Backtest line); '' when nothing is visible. */
export const settingValueText = (setting, fields) => {
  if (!setting || !fields?.any) return '';
  const v = numOf(setting.value);
  if (v == null) return '';
  const unit = unitOfSetting(setting);
  return `${valueText(v, unit)}${ownNumbersText(ownNumbers(setting, shownOwnKeys(setting, fields)), unit)}`;
};

/** The setting of a stored definition (wire shape) as a text: "Min channel width 10 %, Week 15 %"; '' when absent. */
export const wireSettingText = (w, axes = null) => {
  const s = fromChannelMinWidthDTO(w);
  if (!s) return '';
  const unit = unitOfSetting(s);
  // stage 3 (designer §10): a linked number with a range → ", search 6 to 14, step 2"
  const search = (f) => {
    const a = minWidthAxisOf(s, f, axes);
    const lo = numOf(a?.min);
    const hi = numOf(a?.max);
    if (lo == null || hi == null || !(hi > lo)) return '';
    const n = (x) => String(Number(Number(x).toFixed(6)));
    return `, search ${n(lo)} to ${n(hi)}${numOf(a.step) != null ? `, step ${n(a.step)}` : ''}`;
  };
  return `Min channel width ${valueText(s.value, unit)}${search(COMMON)}`
    + ownNumbers(s).map((o) => `${ownNumbersText([o], unit)}${search(o.key)}`).join('');
};

/** "from 0 to below 100 %" / "1 × ATR or more" (designer §2.6); an older server with a largest number: "5 to 20 × ATR". */
const rangeText = (u) => {
  if (u.unit !== CMW_ATR) return `from ${u.min} to ${u.maxExclusive ? 'below ' : ''}${u.max} %`;
  return u.max == null ? `${u.min} × ATR or more` : `${u.min} to ${u.max} × ATR`;
};

/** Is `n` inside the limits of a unit (`max` null = no upper limit). */
export const inUnitRange = (n, u) => n != null && n >= u.min && (u.max == null || (u.maxExclusive ? n < u.max : n <= u.max));

/**
 * Client checks of the setting (designer §2.6, architect §8): `{value: string[], <own key>: string[]}`; an older
 * strategy or a hidden setting has none.
 */
export const validateChannelMinWidth = (draft, runTfs, unitMeta = null) => {
  const out = { value: [] };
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
  // stage 3: a linked field is checked at its axis (minWidthAxisErrors); here only a link to a missing axis
  const linked = (fl, name) => {
    const t = minWidthLinkOf(s, fl);
    if (!t) return false;
    if (!(draft.axes || []).some((a) => a.name === t[0].axis)) out[fl].push(`${name} is linked to ${t[0].axis}, which is not in the axes.`);
    return true;
  };
  if (!linked(COMMON, 'Min channel width')) {
    const v = numOf(s.value);
    if (v == null) out.value.push('Enter Min channel width.');
    else if (!inRange(v)) out.value.push(`Min channel width must be ${rangeText(u)}.`);
  }
  shownOwnKeys(s, f).forEach((k) => {
    out[k] = [];
    const name = `${timeframeLabel(timeframeOfKey(k))} channels`;
    if (linked(k, name) || blank(s[k])) return;
    if (!inRange(numOf(s[k]))) out[k].push(`${name} must be ${rangeText(u)}.`);
  });
  return out;
};

/** The server path of a setting error → the field: 'value' or the key of an own number; else null. */
export const minWidthFieldOfPath = (path) => {
  const m = /^channelMinWidth(?:\.links)?(?:\.([a-z][a-z0-9]*))?/.exec(path || '');
  if (!m) return null;
  return !m[1] || [...NOT_OWN, 'pct', 'atr'].includes(m[1]) ? COMMON : m[1];
};

// ---- the unit select (designer §2.3) ----

/**
 * The start of a × ATR width: the item's own Confirm width, so that it leaves out no channel at first; the unit's
 * start value on a server without the setting or while the number is not usable.
 */
export const startAtrWidth = (confirm, unitMeta = null) => {
  const u = cmwUnitOf(unitMeta, CMW_ATR);
  const own = confirmMeta() ? effectiveConfirm(confirm).widthAtr : null;
  return inUnitRange(own, u) ? own : u.start;
};

/**
 * The unit changes: % starts at 5 again, × ATR at the item's own Confirm width; the own numbers go (one unit for all).
 * `confirm` - the item's `{bars, widthAtr}` (null = an older item).
 * @returns {{setting, note: {text, kind: 'unit'}}|null} null when the unit stays
 */
export const changeMinWidthUnit = (setting, unit, meta = null, confirm = null) => {
  const next = unit === CMW_ATR ? CMW_ATR : CMW_PCT;
  if (!setting || unitOfSetting(setting) === next) return null;
  const u = cmwUnitOf(meta, next);
  const start = next === CMW_ATR ? startAtrWidth(confirm, meta) : u.start;
  const from = next === CMW_ATR && confirmMeta() ? `${String(start)}, the Confirm width` : `${String(start)} again`;
  return {
    setting: { unit: next, value: start },
    note: { kind: 'unit', text: `Unit changed to ${u.label}: the number starts at ${from}.${ownRemovedText(setting)}` },
  };
};

/** " The own numbers for Hour and Week channels were removed: they were in % of price." of a unit change, else ''. */
const ownRemovedText = (setting) => {
  const own = ownNumbers(setting);
  if (!own.length) return '';
  const was = unitOfSetting(setting) === CMW_ATR ? '× ATR' : '% of price';
  return own.length === 1 ? ` The own number for ${timeframeLabel(own[0].tf)} channels was removed: it was in ${was}.`
    : ` The own numbers for ${timeframesText(own.map((o) => o.tf))} channels were removed: they were in ${was}.`;
};

/**
 * The unit select on a draft (designer §2.3, §2.4): as changeMinWidthUnit, and every linked field is unlinked with its
 * axis removed when nothing else uses it: a range in % means nothing in × ATR (one unit per sweep).
 * `ruleUsage` = axisUsage of the rules.
 * @returns {{draft, note: {text, kind: 'unit'}}|null}
 */
export const changeMinWidthUnitInDraft = (draft, unit, meta = null, ruleUsage = {}) => {
  const res = changeMinWidthUnit(draft?.channelMinWidth, unit, meta, confirmAtAxes(draft?.channelConfirm, draft?.axes));
  if (!res) return null;
  const dropped = dropMinWidthLinks(draft, linkedFieldsOf(draft.channelMinWidth), ruleUsage);
  const next = { ...dropped.draft, channelMinWidth: res.setting };
  if (!dropped.unlinked.length) return { draft: next, note: res.note };
  const was = unitOfSetting(draft.channelMinWidth) === CMW_ATR ? '× ATR' : '% of price';
  const names = dropped.unlinked.join(' and ');
  return {
    draft: next,
    note: { ...res.note, text: `${res.note.text} The link to ${names} was removed, because its range was in ${was}.` },
  };
};

/** ✕ at an own number: the field goes, with its link and the axis nothing else uses. */
export const removeOwnMinWidth = (draft, key, ruleUsage = {}) => {
  const next = dropMinWidthLinks(draft, [key], ruleUsage).draft;
  const setting = { ...next.channelMinWidth };
  delete setting[key];
  return { ...next, channelMinWidth: setting };
};

// ---- "Use one for the whole strategy" (designer §3) ----

/**
 * An older strategy gets the setting: all own values equal → that value; else empty (the user types one).
 * @returns {{draft, note: {text, kind}}}
 */
export const oneWidthForStrategy = (draft) => {
  const values = ownMinWidthValues(draft.rules);
  const same = values.length === 1;
  const next = { ...draft, channelMinWidth: { unit: CMW_PCT, value: same ? values[0] : '' } };
  const saved = draft.id != null ? ' Saving makes this permanent; the earlier version is kept.' : '';
  const text = same
    ? `Min channel width is now ${pctText(values[0])} for the whole strategy. All conditions already used ${pctText(values[0])}, so the results stay the same.${saved}`
    : `The conditions use ${pctListText(values)}. Type one number for all of them. The rules will read other channels, so the trades change.${saved}`;
  return { draft: next, note: { text, kind: 'useOne' } };
};

// ---- the grey line at a width condition and "Use as Min channel width" (designer §5) ----

/** What a rule does not do while its condition fails. */
export const SILENT = Object.freeze({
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
  const own = timeframeOfKey(minWidthFieldFor(setting, fields, b.tf));
  const name = minWidthName(own);
  if (b.unit !== unit) {
    const offer = offerable ? { value: b.x, tf: b.tf, unit: b.unit } : null;
    const X = offer ? valueText(b.x, b.unit) : '';
    return {
      text: `${name} is ${M}. This condition is checked on top of it: while the channel is ${b.atLeast ? 'narrower' : 'wider'} than ${b.xText}, the rule ${silent}.`
        + (offer ? ` To search channels from ${X} instead, use ${X} as Min channel width.` : ''),
      offer,
    };
  }
  const X = valueText(b.x, unit);
  const below = b.ranged && b.x <= m ? ` This holds for values below ${M}.` : '';
  if (b.atLeast && b.x <= m) {
    return { text: `${name} is already ${M}, so this is true almost always. You can remove it.${below}`, offer: null };
  }
  if (b.atLeast) {
    const offer = offerable ? { value: b.x, tf: b.tf, unit } : null;
    const base = `${name} is ${M}. While the channel is ${String(Number(Number(m).toFixed(6)))} to ${X} wide, this rule ${silent}.`;
    return {
      text: offer ? `${base} To read the wider channel instead, use ${X} as ${name}.` : `${base}${below}`,
      offer,
    };
  }
  if (b.x <= m) {
    return { text: `${name} is ${M}, so there are almost no channels this narrow. This is almost never true.${below}`, offer: null };
  }
  return null;
};

const ruleName = (rule, i) => (rule?.id != null ? `R${rule.id}` : `rule #${i + 1}`);

/**
 * "Use as Min channel width" (designer §5 "After the click", architect_any_timeframe_v1 §17.3): the bound's number
 * becomes the number the condition's timeframe uses (an own one when it has one, else the common one; Run TF = the
 * common one), the bound is removed (the condition stays with only its Max, else it disappears). `runTfs` - the draft's
 * run TFs before the click, `meta` - meta.channelMinWidth.
 *
 * `only` = **Change only {tf}**, when the common number also serves other timeframes: the same click with the common
 * number as before and an own number for the condition's timeframe.
 * @returns {{draft, note: {text, kind: 'useAs', field}, only: {tf, draft, note}|null}|null}
 */
export const takeAsMinWidth = (draft, ri, ci, runTfs, meta = null) => {
  const rule = draft.rules?.[ri];
  const rc = rule?.conditions?.[ci];
  const b = widthBoundOf(rc, draft.axes);
  if (!b || !b.unit) return null;
  const unit = b.unit;
  const fields = minWidthFields(draft.rules, runTfs);
  const before = draft.channelMinWidth;
  const now = effectiveMinWidth(before, draft.axes);
  // the other unit: the number and its unit go to the setting, and the own numbers go (one unit for all)
  const sameUnit = !!before && unitOfSetting(before) === unit;
  const field = sameUnit ? minWidthFieldFor(before, fields, b.tf) : COMMON;
  let was = '';
  if (before) {
    if (numOf(now[field]) != null) was = ` (was ${valueText(now[field], unitOfSetting(before))})`;
  } else {
    const others = ownChannelReads(draft.rules).filter((x) => !(x.ruleIndex === ri && x.condIndex === ci));
    const values = [...new Set(others.map((x) => fractionToPct(x.at?.channel?.minWidthPct ?? 0.05)))].sort((a, c) => a - c);
    if (others.length) was = ` (was ${pctListText(values)} in ${others.length} other condition${others.length === 1 ? '' : 's'})`;
  }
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
  const removed = maxStays
    ? `The lower limit of the width condition in ${name} was removed; its upper limit stays.`
    : `The width condition in ${name} was removed.`;
  const empty = conditions.length === 0 ? ` ${name} has no conditions now: add one or remove the rule.` : '';
  const result = (to, setting, base, text) => ({
    draft: { ...draft, rules, axes: base.axes, constraints: base.constraints, channelMinWidth: setting },
    note: { kind: 'useAs', field: to, text: `${text} ${removed} Run the Preview again: the rules may read other channels.${empty}` },
  });
  // a linked field takes the number as a fixed one: its link goes (the axis too when nothing else uses it)
  let base = draft;
  if (before?.links) {
    const ruleUsage = { ...numberAxisUsage(draft.indicatorParams), ...confirmAxisUsage(draft.channelConfirm) };
    (draft.rules || []).forEach((r, j) => (r.conditions || []).forEach((x, k) => {
      if (j === ri && k === ci) return;
      Object.values(x.links || {}).forEach((terms) => (terms || []).forEach((t) => { ruleUsage[t.axis] = (ruleUsage[t.axis] || 0) + 1; }));
    }));
    base = dropMinWidthLinks(draft, sameUnit ? [field] : linkedFieldsOf(before), ruleUsage).draft;
  }
  const X = valueText(b.x, unit);
  const common = commonTimeframes(before, fields);
  const shared = sameUnit && field === COMMON && common.length > 1;
  const head = field !== COMMON ? `${minWidthName(b.tf)} is now ${X}`
    : shared ? `Min channel width is now ${X} for ${timeframesText(common)} channels` : `Min channel width is now ${X} for the whole strategy`;
  const out = result(field, sameUnit ? { ...base.channelMinWidth, [field]: b.x } : { unit, value: b.x }, base,
    `${head}${was}.${before && !sameUnit ? ownRemovedText(before) : ''}`);
  const canOnly = shared && b.tf !== RUN && common.includes(b.tf) && ownTimeframesOf(meta).includes(b.tf) && numOf(now[COMMON]) != null;
  if (!canOnly) return { ...out, only: null };
  const M = valueText(now[COMMON], unit);
  const key = ownKeyOf(b.tf);
  return {
    ...out,
    only: {
      tf: b.tf,
      ...result(key, { ...before, [key]: b.x }, draft, `${minWidthName(b.tf)} is now ${X} (was ${M}). Other timeframes keep ${M}.`),
    },
  };
};

// ---- linked filters, copy from a filter (designer §6, §7) ----

/**
 * The widths of a linked filter's conditions in a rule, in their unit (stage 4): `{unit, values}`. A condition linked
 * from an × ATR filter carries `channel.minWidthAtr` (its `minWidthPct` is then a placeholder and says nothing).
 */
export const linkedFilterWidthsOf = (rule, filterId) => {
  const reads = (rule?.conditions || []).filter((rc) => rc.fromFilter === filterId).flatMap((rc) => channelReadsOf(rc.condition));
  const atr = reads.filter((x) => numOf(x.at?.channel?.minWidthAtr) != null);
  if (atr.length) {
    return { unit: CMW_ATR, values: [...new Set(atr.map((x) => Number(x.at.channel.minWidthAtr)))].sort((a, b) => a - b) };
  }
  return {
    unit: CMW_PCT,
    values: [...new Set(reads.map((x) => fractionToPct(x.at?.channel?.minWidthPct ?? 0.05)))].sort((a, b) => a - b),
  };
};

/** The own detector widths of a linked filter's conditions in a rule (in the filter's unit, see linkedFilterWidthsOf). */
export const linkedFilterWidths = (rule, filterId) => linkedFilterWidthsOf(rule, filterId).values;

/**
 * The lines of a linked filter group (designer §6): `{line, header}`; `line` '' when the filter reads no channel,
 * `header` (closed group) only when the numbers differ from the strategy's. `filterUnit` (stage 4): the unit of the
 * filter's numbers; a different unit always differs.
 */
export const linkedFilterWidthText = (values, strategyValue, unit = CMW_PCT, filterUnit = CMW_PCT) => {
  if (!values.length) return { line: '', header: '', differs: false };
  const from = `Min width ${pctListText(values, filterUnit)}, from the filter.`;
  const differs = strategyValue != null && (unit !== filterUnit || values.some((v) => v !== strategyValue));
  if (!differs) return { line: from, header: '', differs: false };
  const S = valueText(strategyValue, unit);
  return {
    line: `${from} This strategy uses ${S}, so these conditions may read another channel than your own rules. Turn them into editable conditions to use ${S} here too.`,
    header: `min width ${pctListText(values, filterUnit)}, from the filter`,
    differs: true,
  };
};

/**
 * The Link mode note of the dialog (designer_channel_min_width_filters_v1 §6.1), '' when the widths agree.
 * `cmw` = FilterConditionsDTO.channelMinWidth (normalized), `draft` = {rules, channelMinWidth}.
 */
export const filterLinkWidthNote = (draft, cmw) => {
  const values = (cmw?.values || []).filter((v) => numOf(v) != null).map(Number);
  if (!values.length) return '';
  const fu = filterUnitOf(cmw);
  const F = `Min width ${pctListText([...new Set(values)].sort((a, b) => a - b), fu)}`;
  const s = draft?.channelMinWidth;
  if (!s) {
    return ownChannelReads(draft?.rules).length > 0
      ? `The linked conditions keep the filter's ${F}. The strategy's own conditions keep their own Min width.` : '';
  }
  const mine = numOf(s.value);
  const unit = unitOfSetting(s);
  if (mine == null || (unit === fu && values.every((v) => v === mine))) return '';
  return `The linked conditions keep the filter's ${F}. This strategy's own rules read ${valueText(mine, unit)}.`;
};

/** The unit of FilterConditionsDTO.channelMinWidth (`unit`, else the suggestion's, else %). */
const filterUnitOf = (cmw) => (cmw?.unit === CMW_ATR || (!cmw?.unit && cmw?.suggested?.unit === CMW_ATR) ? CMW_ATR : CMW_PCT);

/**
 * Copy from a filter (architect §4 COPY; designer §7; stage 4 §6.2 / §6.3): the note of the dialog, the setting the
 * draft gets and, for an × ATR filter copied into an older strategy (no setting, own % reads), the choice of one width
 * for the whole strategy. `cmw` = FilterConditionsDTO.channelMinWidth `{unit, values, suggested: {unit, value}}`
 * (null when the filter reads no channel). The setting is applied only when the target has none and reads no own channel.
 * @returns {{note: string, setting: Object|null, choose: Object|null}} choose = `{filter: {unit, value},
 *   strategy: {unit, value}|null (own values differ → a typed number), ownValues: number[]}`
 */
export const filterCopyWidth = (draft, cmw) => {
  const values = (cmw?.values || []).filter((v) => numOf(v) != null).map(Number).sort((a, b) => a - b);
  if (!values.length) return { note: '', setting: null, choose: null };
  const fu = filterUnitOf(cmw);
  const own = ownChannelReads(draft?.rules).length > 0;
  const s = draft?.channelMinWidth;
  if (!s && own) {
    if (fu === CMW_ATR) {
      const ownValues = ownMinWidthValues(draft.rules);
      return {
        note: '',
        setting: null,
        choose: {
          filter: { unit: CMW_ATR, value: numOf(cmw?.suggested?.value) ?? values[values.length - 1] },
          strategy: ownValues.length === 1 ? { unit: CMW_PCT, value: ownValues[0] } : null,
          ownValues,
        },
      };
    }
    return { note: `The copied conditions keep Min width ${pctListText(values)}, as in the filter.`, setting: null, choose: null };
  }
  if (!own) {
    const pick = numOf(cmw?.suggested?.value) ?? values[values.length - 1];
    const unit = cmw?.suggested?.unit || fu;
    const setting = { unit, value: pick };
    if (values.length > 1) {
      return {
        note: `The filter uses ${pctListText(values, fu)}. Min channel width becomes ${valueText(pick, unit)}; change it after copying if needed.`,
        setting,
        choose: null,
      };
    }
    return { note: `Min channel width of this strategy becomes ${valueText(pick, unit)}, as in the filter.`, setting, choose: null };
  }
  const mine = numOf(s.value);
  const unit = unitOfSetting(s);
  if (unit === fu && values.length === 1 && values[0] === mine) return { note: '', setting: null, choose: null };
  const M = valueText(mine, unit);
  return { note: `The filter uses ${pctListText(values, fu)}, this strategy ${M}. The copied conditions will use ${M}.`, setting: null, choose: null };
};

// ---- stage 4: one width for the whole strategy when an × ATR filter's conditions become own conditions ----

/** The radios of the choice (designer §6.3): 'FILTER', 'STRATEGY' (one own value) or 'VALUE' (a typed %). */
export const FILTER_WIDTH_CHOICES = Object.freeze(['FILTER', 'STRATEGY', 'VALUE']);

/** The setting the user chose, or null while nothing (valid) is chosen. */
export const filterWidthChoiceSetting = (choose, choice, typed = '') => {
  if (!choose) return null;
  if (choice === 'FILTER') return { unit: choose.filter.unit, value: choose.filter.value };
  if (choice === 'STRATEGY' && choose.strategy) return { unit: CMW_PCT, value: choose.strategy.value };
  if (choice === 'VALUE' && !choose.strategy) {
    const v = numOf(typed);
    return v == null || unpackValueError(typed, CMW_PCT_UNIT) ? null : { unit: CMW_PCT, value: v };
  }
  return null;
};

/**
 * The green note after the choice (designer §6.3): "Min channel width is now 7 × ATR for the whole strategy (the
 * conditions used 10 %). Run the Preview again: ...". `saved`: the strategy is stored (Save makes a new version).
 */
export const filterWidthChoiceNote = (setting, ownValues, saved) => `Min channel width is now ${valueText(setting.value, setting.unit)} `
  + `for the whole strategy${ownValues?.length ? ` (the conditions used ${pctListText(ownValues)})` : ''}. `
  + 'Run the Preview again: the rules may read other channels.'
  + `${saved ? ' Saving makes this permanent; the earlier version is kept.' : ''}`;

/**
 * "Turn into editable conditions" of a linked group (stage 4): the conditions become own conditions, which never hold
 * × ATR, so `channel.minWidthAtr` goes (the % placeholder 0.05 stays; the strategy's setting decides). Pure: a copy.
 */
export const stripLinkedMinWidthAtr = (rule, filterId) => ({
  ...rule,
  conditions: (rule?.conditions || []).map((rc) => {
    if (rc.fromFilter !== filterId || !channelReadsOf(rc.condition).some((x) => numOf(x.at?.channel?.minWidthAtr) != null)) return rc;
    const condition = structuredClone(rc.condition);
    channelReadsOf(condition).forEach((x) => {
      if (x.at?.channel && 'minWidthAtr' in x.at.channel) {
        delete x.at.channel.minWidthAtr;
        x.at.channel.minWidthPct = 0.05;
      }
    });
    return { ...rc, condition };
  }),
});

/**
 * What "Turn into editable conditions" of the group of `filterId` in rule `ri` does to the Min channel width:
 * `{kind: 'none'}` (a % group, or the strategy has a setting: it decides), `{kind: 'auto', setting}` (no setting and no
 * other own channel read: the strategy takes the filter's × ATR) or `{kind: 'choose', choose}` (an older strategy).
 */
export const convertWidthPlan = (draft, ri, filterId) => {
  const rule = draft?.rules?.[ri];
  const w = linkedFilterWidthsOf(rule, filterId);
  if (w.unit !== CMW_ATR || !w.values.length || draft?.channelMinWidth) return { kind: 'none' };
  const ownValues = ownMinWidthValues(draft.rules);
  const filter = { unit: CMW_ATR, value: w.values[w.values.length - 1] };
  if (!ownValues.length) return { kind: 'auto', setting: { ...filter } };
  return { kind: 'choose', choose: { filter, strategy: ownValues.length === 1 ? { unit: CMW_PCT, value: ownValues[0] } : null, ownValues } };
};

// ---- unpack (architect §4.1, designer §7) ----

export const UNPACK_CMW_STATES = Object.freeze(['FROM_SOURCE', 'FROM_TARGET', 'LEGACY', 'SAME', 'CHOOSE']);

/** One side of UnpackDTO.channelMinWidth: `{setting: {unit, value, <own key>?}|null, ownValues: number[]}`. */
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
    return `${valueText(side.setting.value, unit)}${ownNumbersText(ownNumbers(side.setting), unit)}`;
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
  if (!inUnitRange(v, u)) return `Min channel width must be ${rangeText(u)}.`;
  return '';
};

// ---- result / preview channel sources (architect §9 item 7) ----

/** Does a source of a result belong to a condition `R<r>.C<c>` (readBy), when the server says so. */
export const sourceReadBy = (source, ruleId, condId) => Array.isArray(source?.readBy)
  && source.readBy.includes(`R${ruleId}.C${condId}`);
