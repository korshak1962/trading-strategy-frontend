// src/components/strategyConstructor/runMinWidth.js
//
// Min channel width in Backtest / Signals / Optimize (screener logs/agents/architect_channel_width_backtest_v1.md §6,
// designer_channel_width_backtest_v1.md, business_analyst_channel_width_backtest_v1.md §2-§4): the field of a run, also
// for a strategy saved before the setting existed (`savedMinWidth` of the version), and how it moves together with the
// "width at least" conditions of the entry rules. M = Min channel width, X = the lower limit of a width condition.
//
// Backtest / Signals: X typed below M takes M along (C1, C2); M typed below an X that added nothing takes X along (C3).
// One common M serves every timeframe without an own number (architect_any_timeframe_v1.md §17.1): a condition moves the
// number its timeframe uses. An own number may be added in a run (`addOwn`, "Change only Hour"); its parameter is
// `channelMinWidth.<timeframe>.pct|atr`. Added and still empty = it stands in the form without a number and is not sent.
// Optimize: M typed with a Min below a fixed X that added nothing takes X along too (commitMinWidthRange); the other
// direction only has lines with buttons. Exit and block rules, "at most", numbers linked to an
// axis and linked filter conditions never move. Loading numbers from elsewhere moves nothing: only these functions
// move, and their `memory` / `note` hold only while the form still has the numbers they left (`expected`).
//
// Pure logic: no React, no fetch. Input: the version (constructedApi.fromConstructedDTO), the strategy's parameters in
// the form (`{name: {value, min, max, step, ...}}`) and the run timeframe.
import { RUN, timeframeLabel, timeframeRank, timeframesText } from '../../api/timeframes';
import {
  CMW_ATR, CMW_PCT, COMMON, SILENT, cmwUnitOf, inUnitRange, minWidthFields, minWidthLinkOf, minWidthName, minWidthParamName,
  minWidthParamOf, minWidthRangeProblem, ownChannelReads, ownKeysOf, pctListText, runReadTimeframes, shownOwnKeys,
  timeframeOfKey, unitOfSetting, valueText, widthBoundOf,
} from './channelMinWidth';

import { isConfirmParam } from './channelConfirm';

const EPS = 1e-6; // the server keeps min / max / step as floats
const OPTIMIZE = 'optimize';
const ENTRY = ['LongOpen', 'ShortOpen'];

const numOf = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const same = (a, b) => (a == null || b == null ? a == null && b == null : Math.abs(a - b) < EPS);
const le = (a, b) => a <= b + EPS;
const lt = (a, b) => a < b - EPS;
const bareNum = (v) => String(Number(Number(v).toFixed(6)));
/** A non-breaking space between a number and its unit: "10 %" is never torn over two lines. */
const nb = (text) => text.replace(/(\d) %/g, '$1\u00a0%').replace(/(\d) × ATR/g, '$1\u00a0×\u00a0ATR');
/** "R1", "R1 and R5", "R1, R3 and R5" */
const listText = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const uniq = (items) => [...new Set(items)];

// ---- the model ----

/**
 * The Min channel width of a run: `{dto, timeFrame, legacy, different, unit, ownValues, fields, tfs, ownTfs}` or null
 * when the strategy has no such field (no own channel read, an older backend, a stored config without the number).
 * `tfs` = the timeframes of the channels this run reads, `ownTfs` = those the server takes an own number for.
 * A field: `{name, tf, axis, saved, added}` - `tf` null = the common number; `axis` = the axis that carries the number
 * (then the parameter is the axis), `saved` = the number that applies when the form has no parameter (null: the common
 * field: each condition its own width), `added` = an own number the version does not store.
 */
export const runWidthModel = (dto, params, timeFrame, ownTfs = []) => {
  if (!dto || ownChannelReads(dto.rules).length === 0) return null;
  const setting = dto.channelMinWidth;
  const s = dto.savedMinWidth;
  const base = { dto, timeFrame, tfs: runReadTimeframes(dto.rules, timeFrame), ownTfs };
  /** The common field, the own numbers of `source` (setting / savedMinWidth) and those only the form has. */
  const withOwn = (main, unit, source, keys) => {
    const own = keys.filter((k) => numOf(source[k]) != null).map((k) => ({
      name: minWidthParamName(unit, timeframeOfKey(k)), tf: timeframeOfKey(k), axis: minWidthLinkOf(source, k)?.[0]?.axis || null, saved: numOf(source[k]), added: false,
    }));
    const extra = Object.keys(params || {}).map((name) => ({ name, p: minWidthParamOf(name) }))
      .filter(({ name, p }) => p?.tf && p.unit === unit && !own.some((f) => f.name === name))
      .map(({ name, p }) => ({ name, tf: p.tf, axis: null, saved: null, added: true }));
    return [main, ...[...own, ...extra].sort((a, b) => timeframeRank(a.tf) - timeframeRank(b.tf))];
  };
  if (setting) {
    const unit = unitOfSetting(setting);
    const main = {
      name: minWidthParamName(unit), tf: null, axis: minWidthLinkOf(setting, COMMON)?.[0]?.axis || null, saved: numOf(setting.value), added: false,
    };
    if (!params?.[main.axis || main.name]) return null; // a config of an older format: the read-only line stands there
    const fields = withOwn(main, unit, setting, shownOwnKeys(setting, minWidthFields(dto.rules)));
    return { ...base, legacy: false, different: false, unit, ownValues: [], fields };
  }
  if (!s) return null;
  const value = numOf(s.value);
  const main = { name: minWidthParamName(CMW_PCT), tf: null, axis: null, saved: value, added: false };
  const fields = withOwn(main, CMW_PCT, s, value == null ? [] : ownKeysOf(s).filter((k) => k !== 'ownValues'));
  return { ...base, legacy: true, different: value == null, unit: CMW_PCT, ownValues: (s.ownValues || []).map(Number), fields };
};

/** The field of a parameter name, null for any other parameter. */
export const widthFieldOf = (model, name) => model?.fields.find((f) => !f.axis && f.name === name) || null;
const fieldLabel = (field) => minWidthName(field.tf);
const commonField = (model) => model.fields[0];
/** The parameter a field stands at in the form. */
const rowOf = (field) => field.axis || field.name;

/** The timeframe of a condition's channel; Run TF = the timeframe of the run. */
const tfInRun = (model, tf) => (!tf || tf === RUN ? model.timeFrame : tf);
/** The field a channel on `tf` uses: the own number of its timeframe when there is one, else the common one. */
const fieldForTf = (model, params, tf, mode) => {
  const own = model.fields.find((f) => f.tf && f.tf === tfInRun(model, tf));
  return own && !minWidthOf(model, params, own, mode).empty ? own : commonField(model);
};
/** The timeframes of this run that use a field. */
const servedBy = (model, params, field, mode) => model.tfs.filter((tf) => fieldForTf(model, params, tf, mode) === field);

/** The numbers of a parameter: Backtest runs `value`, Optimize the range min..max. null when a number is missing. */
const rangeOfParam = (p, mode) => {
  if (mode !== OPTIMIZE) {
    const v = numOf(p?.value);
    return v == null ? null : { lo: v, hi: v, step: numOf(p?.step) ?? 1 };
  }
  const lo = numOf(p?.min);
  const hi = numOf(p?.max);
  return lo == null || hi == null ? null : { lo, hi: Math.max(lo, hi), step: numOf(p?.step) ?? 1 };
};
const isRanged = (r) => !!r && lt(r.lo, r.hi);

/** M of a field: `{lo, hi, step, empty?, invalid?}`; `empty` = each condition uses its own width. */
const minWidthOf = (model, params, field, mode) => {
  const p = params?.[field.axis || field.name];
  const none = !p || ['value', 'min', 'max'].every((k) => numOf(p[k]) == null) || (mode !== OPTIMIZE && numOf(p.value) == null);
  if (none) {
    return field.saved == null ? { empty: true } : { lo: field.saved, hi: field.saved, step: 1 };
  }
  const r = rangeOfParam(p, mode);
  const u = cmwUnitOf(null, model.unit);
  if (!r || !inUnitRange(r.lo, u) || !inUnitRange(r.hi, u)) return { invalid: true };
  return r;
};

// ---- the width conditions with the numbers of the form ----

/** A copy of the rule's condition holding the form's numbers (Optimize: the lowest of each range). */
const withFormNumbers = (rule, rc, params, mode) => {
  const at = (suffix, literal) => rangeOfParam(params?.[`R${rule.id}.C${rc.id}.${suffix}`], mode)?.lo ?? literal;
  const c = { ...rc.condition };
  if (c.type === 'CHANNEL_METRIC') {
    c.min = at('min', c.min);
    c.max = at('max', c.max);
  } else {
    ['left', 'right'].forEach((side) => {
      if (c[side]?.kind === 'CONST') c[side] = { ...c[side], value: at(`${side}.const`, c[side].value) };
    });
    c.tolerancePct = at('tolerancePct', c.tolerancePct);
    if (c.margin) c.margin = { ...c.margin, k: at('margin.k', c.margin.k) };
  }
  return { ...rc, condition: c };
};

/** The axes with the form's numbers; a single number each (the range of a bound is read from its parameter). */
const axesWithFormNumbers = (dto, params, mode) => (dto.axes || []).map((a) => {
  const v = rangeOfParam(params?.[a.name], mode)?.lo ?? numOf(a.value);
  return { ...a, value: v, min: v, max: v };
});

/**
 * The width conditions of the strategy's own rules: `{name, rule, cond, signalType, field, tf, axis, atLeast, unit, xText,
 * own, x: {lo, hi, step}, max, eligible}`. `eligible` = may move together with M (BA §3).
 */
const conditionsOf = (model, params, mode) => {
  const axes = axesWithFormNumbers(model.dto, params, mode);
  const out = [];
  (model.dto.rules || []).forEach((rule) => (rule.conditions || []).forEach((rc) => {
    if (rc.fromFilter != null) return;
    const applied = withFormNumbers(rule, rc, params, mode);
    const b = widthBoundOf(applied, axes);
    if (!b) return;
    const name = `R${rule.id}.C${rc.id}.${b.suffix}`;
    const axis = rc.links?.[b.suffix]?.[0]?.axis || null;
    const x = rangeOfParam(params?.[axis || name], mode) || { lo: b.x, hi: b.x, step: 1 };
    const maxBound = b.hasMax ? widthBoundOf({ ...applied, condition: { ...applied.condition, min: '' } }, axes) : null;
    const field = fieldForTf(model, params, b.tf, mode);
    const entry = ENTRY.includes(rule.signalType);
    out.push({
      name, rule: `R${rule.id}`, cond: rc.id, signalType: rule.signalType, field, tf: tfInRun(model, b.tf), axis, atLeast: b.atLeast, unit: b.unit,
      xText: b.xText, own: b.own, x, max: maxBound?.x ?? null, maxName: maxBound ? `R${rule.id}.C${rc.id}.max` : null, entry,
      eligible: entry && b.atLeast && b.unit === model.unit && !axis && !field.axis,
    });
  }));
  return out;
};

/** Is `name` the number of a width condition (its box commits on leaving, not on every keystroke). */
export const isWidthConditionParam = (model, params, name) => !!model
  && conditionsOf(model, params, 'backtest').some((c) => c.name === name || c.maxName === name);

/** Is `name` the lower limit of a width condition (T3 is added to its tooltip). */
export const isWidthLowerLimit = (model, params, name) => !!model
  && conditionsOf(model, params, 'backtest').some((c) => c.name === name && c.atLeast);

// ---- writing numbers ----

/** The parameters with `name` at `x`: Backtest its value, Optimize a fixed number. A missing one is created. */
const setNumber = (model, params, name, x, mode) => {
  const p = params?.[name];
  const noRange = p ? numOf(p.min) == null || numOf(p.max) == null : widthFieldOf(model, name)?.saved == null;
  return setParam(model, params, name, mode === OPTIMIZE || noRange ? { value: x, min: x, max: x } : { value: x });
};

const setParam = (model, params, name, numbers) => {
  let base = params?.[name];
  if (!base) {
    const like = Object.values(params || {}).find((p) => p && typeof p === 'object') || {};
    const saved = widthFieldOf(model, name)?.saved ?? null;
    base = { paramName: name, value: saved, min: saved, max: saved, step: 1 };
    ['timeframe', 'strategyClass'].forEach((k) => { if (like[k] != null) base[k] = like[k]; });
  }
  return { ...params, [name]: { ...base, ...numbers } };
};

const removeParam = (params, name) => {
  const next = { ...params };
  delete next[name];
  return next;
};

const NUMBERS = ['value', 'min', 'max', 'step'];
/** The numbers of the named parameters (null = the form has no such parameter). */
const snapshot = (params, names) => Object.fromEntries(uniq(names).map((n) => [n,
  params?.[n] ? Object.fromEntries(NUMBERS.map((k) => [k, numOf(params[n][k])])) : null]));

/** Does the form still hold the numbers of `expected`. */
const holds = (params, expected) => Object.entries(expected || {}).every(([n, e]) => (e == null ? !params?.[n]
  : !!params?.[n] && NUMBERS.every((k) => same(numOf(params[n][k]), e[k]))));

/** Is the note still true for the numbers in the form (a loaded case or result ends it). */
export const noteHolds = (note, params) => !!note && holds(params, note.expected);

/** Does an edit of `name` end the note. */
export const noteTouchedBy = (note, name) => !!note && Object.prototype.hasOwnProperty.call(note.expected, name);

/** Undo: exactly what was moved for the user goes back. */
export const undo = (params, note) => Object.entries(note?.undo || {}).reduce((acc, [n, before]) => (before == null
  ? removeParam(acc, n) : { ...acc, [n]: { ...acc[n], ...before } }), params);

const makeNote = (params, note, touched) => ({ ...note, text: nb(note.text), undone: note.undone ? nb(note.undone) : null, expected: snapshot(params, touched) });

const wasText = (list, unit) => list.map((c) => `${c.rule} (was ${valueText(c.was, unit)})`);
const conditionsUndone = (list, unit) => (list.length === 1
  ? `Undone. The width condition in ${list[0].rule} is ${valueText(list[0].was, unit)}.`
  : `Undone. The width conditions are back: ${listText(list.map((c) => `${c.rule} ${valueText(c.was, unit)}`))}.`);

// ---- Backtest / Signals: the numbers move together ----

/** M goes down to `x` for the condition `source`; the other covered conditions follow (C1, N1 / N1a / N1c). */
const lower = (model, params, source, x, { mode, ceiling, before, others }) => {
  const { field } = source;
  let next = setNumber(model, params, field.name, x, mode);
  others.forEach((o) => { next = setNumber(model, next, o.name, Math.min(o.was, x), mode); });
  const moved = others.filter((o) => lt(x, o.was));
  const X = valueText(x, model.unit);
  const label = fieldLabel(field);
  const rest = `channels are searched from ${X}. All rules read these channels, also the exits, so entries and exits change.`;
  const list = listText(wasText(moved, model.unit));
  const one = moved.length === 1;
  const serves = field.tf ? [] : servedBy(model, params, field, mode);
  const scope = serves.length > 1 ? `, for ${timeframesText(serves)} channels` : '';
  let text;
  if (ceiling == null) {
    text = `${label} is now ${X} for all conditions (was ${pctListText(model.ownValues)}): ${rest}`
      + (moved.length ? ` The width condition${one ? '' : 's'} in ${list} ${one ? 'is' : 'are'} now ${X} too.` : '');
  } else {
    text = `${label} is now ${X} too (was ${valueText(ceiling, model.unit)})${scope}`
      + `${moved.length ? `, and so ${one ? 'is the width condition' : 'are the width conditions'} in ${list}` : ''}: ${rest}`;
  }
  const touched = [source.name, field.name, ...others.map((o) => o.name)];
  return {
    params: next,
    note: makeNote(next, {
      id: ceiling == null ? 'N1a' : moved.length ? 'N1c' : 'N1', at: source.name, field: field.name, moved: [field.name, ...moved.map((o) => o.name)],
      text, undo: before, undoLabel: `Undo the change of ${label}`,
      undone: ceiling == null ? 'Undone. Each condition uses its own width again.' : `Undone. ${label} is ${valueText(ceiling, model.unit)}.`,
      only: ceiling != null && serves.length > 1 && model.ownTfs.includes(source.tf) && moved.every((o) => o.tf === source.tf)
        ? { tf: source.tf, x, ceiling, serves, before, others: others.filter((o) => o.tf === source.tf) } : null,
    }, touched),
    memory: ceiling == null || mode === OPTIMIZE ? null
      : { kind: 'down', source: source.name, ceiling, before, others, expected: snapshot(next, touched) },
  };
};

/**
 * "Change only Hour" of the note of `lower`: the common number goes back and the condition's timeframe gets an own one.
 * Undo then goes back to before the whole move.
 */
export const changeOnly = (model, params, note, mode = 'backtest') => {
  const { tf, x, ceiling, serves, before, others } = note.only;
  const name = minWidthParamName(model.unit, tf);
  const common = commonField(model).name;
  const next = setNumber(model, undo(params, { undo: { [common]: before[common] } }), name, x, mode);
  const back = { ...before, ...snapshot(params, [name]) };
  const M = valueText(ceiling, model.unit);
  const touched = [note.at, common, name, ...others.map((o) => o.name)];
  return {
    params: next,
    note: makeNote(next, {
      id: 'W9', at: note.at, field: name, moved: [name], undo: back, undoLabel: `Undo the change of ${minWidthName(tf)}`,
      text: `${minWidthName(tf)} is now ${valueText(x, model.unit)} (was ${M}). Other timeframes keep ${M}.`,
      undone: `Undone. Min channel width is ${M} for ${timeframesText(serves)} channels.`,
    }, touched),
    memory: mode === OPTIMIZE ? null : { kind: 'down', source: note.at, ceiling, before: back, others, expected: snapshot(next, touched) },
  };
};

/** The other eligible conditions of the field that add nothing: `[{name, rule, tf, was}]`. `top(c)` = the width that covers c. */
const coveredOthers = (conditions, source, top) => conditions
  .filter((c) => c.eligible && c.field === source.field && c.name !== source.name && !isRanged(c.x) && le(c.x.lo, top(c)))
  .map((c) => ({ name: c.name, rule: c.rule, tf: c.tf, was: c.x.lo }));

/**
 * The user typed `x` in the box `name` of a width condition (C1, C2, C7).
 * @param {Object|null} memory of the last result, kept while the user goes on
 * @returns {{params, note, memory}} note null = nothing to say
 */
export const commitCondition = (model, params, name, x, memory = null) => {
  if (same(numOf(params?.[name]?.value), x)) return { params, note: null, memory };
  const typed = setNumber(model, params, name, x, 'backtest');
  const conditions = conditionsOf(model, typed, 'backtest');
  const c = conditions.find((k) => k.name === name);
  if (!c?.eligible) return { params: typed, note: null, memory };
  const m = minWidthOf(model, params, c.field, 'backtest');
  if (m.empty || m.invalid) return { params: typed, note: null, memory };
  const going = memory?.kind === 'down' && memory.source === name && holds(params, memory.expected) ? memory : null;
  if (!inUnitRange(x, cmwUnitOf(null, model.unit))) {
    return { params: typed, note: null, memory: going && { ...going, expected: snapshot(typed, Object.keys(going.expected)) } };
  }
  if (!going && le(m.lo, x)) return { params: typed, note: null, memory: null };
  const ceiling = going ? going.ceiling : m.lo;
  const others = going ? going.others : coveredOthers(conditions, c, () => ceiling);
  const before = going ? going.before : snapshot(params, [c.field.name, ...others.map((o) => o.name)]);
  if (lt(x, ceiling)) return lower(model, typed, c, x, { mode: 'backtest', ceiling, before, others });
  // back at (or above) the number before the first move: everything moved returns
  const back = undo(typed, { undo: before });
  const label = fieldLabel(c.field);
  return {
    params: back,
    note: same(m.lo, ceiling) ? null : makeNote(back, {
      id: 'N1b', at: name, field: c.field.name, moved: [c.field.name], undo: null, text: `${label} is back to ${valueText(ceiling, model.unit)}.`,
    }, [name, c.field.name]),
    memory: null,
  };
};

/**
 * The user typed `m` in the box of a field (C3, C5, W5); null = the box was cleared (clearField), which moves nothing.
 * @returns {{params, note, memory}}
 */
export const commitMinWidth = (model, params, name, m, memory = null) => {
  const field = widthFieldOf(model, name);
  if (!field) return { params, note: null, memory };
  if (m == null) return { params: clearField(model, params, field, 'backtest'), note: null, memory: null };
  const next = setNumber(model, params, name, m, 'backtest');
  // after a wrong number the last right one counts: 10 → 100 → 5 is 10 → 5
  const last = lastRight(model, params, field, 'backtest', memory);
  if (!inUnitRange(m, cmwUnitOf(null, model.unit))) return { params: next, note: null, memory: invalidMemory(next, name, last) };
  return { ...takeCoveredAlong(model, params, next, field, { lo: m, hi: m }, last, 'backtest'), memory: null };
};

/** M of a field as typed; a range with Min above Max (half of an edit) counts as wrong too. */
const typedWidthOf = (model, params, field, mode) => {
  const p = params?.[rowOf(field)];
  const reversed = mode === OPTIMIZE && numOf(p?.min) != null && numOf(p?.max) != null && lt(numOf(p.max), numOf(p.min));
  return reversed ? { invalid: true } : minWidthOf(model, params, field, mode);
};

/** The M that applied before an edit of the field: the numbers of the form, or the last right ones; null = not known. */
const lastRight = (model, params, field, mode, memory) => {
  const own = typedWidthOf(model, params, field, mode);
  // an own field without a number: its timeframe has used the common one so far
  const now = own.empty && field.tf ? typedWidthOf(model, params, commonField(model), mode) : own;
  if (!now.invalid) return now;
  return memory?.kind === 'invalid' && memory.field === field.name && holds(params, memory.expected) ? memory.last : null;
};
const invalidMemory = (params, name, last) => (last ? { kind: 'invalid', field: name, last, expected: snapshot(params, [name]) } : null);

/** The conditions above the lower number of `m` that added nothing at `last` go down to it (C3): `{params, note}`. */
const takeCoveredAlong = (model, before, next, field, m, last, mode) => {
  if (!last) return { params: next, note: null };
  const reads = (c) => (field.tf ? c.tf === field.tf : c.field === field);
  const moved = conditionsOf(model, before, mode)
    .filter((c) => c.eligible && reads(c) && !isRanged(c.x) && lt(m.lo, c.x.lo) && le(c.x.lo, last.empty ? c.own : last.lo))
    .map((c) => ({ name: c.name, rule: c.rule, was: c.x.lo }));
  return moved.length ? conditionsDown(model, next, field, m, moved, mode) : { params: next, note: null };
};

/** The conditions `moved` (`[{name, rule, was}]`) set to the lower number of M, with the note at M. */
const conditionsDown = (model, params, field, m, moved, mode) => {
  const next = moved.reduce((acc, c) => setNumber(model, acc, c.name, m.lo, mode), params);
  return { params: next, note: conditionsDownNote(model, next, field, m, moved, snapshot(params, moved.map((c) => c.name))) };
};

/** N4 while M is searched, else N2 / N2a. */
const conditionsDownNote = (model, params, field, m, moved, before) => {
  const names = moved.map((c) => c.name);
  const M = valueText(m.lo, model.unit);
  const [one] = moved;
  const single = moved.length === 1;
  const was = valueText(one.was, model.unit);
  const searched = isRanged(m);
  let text;
  if (searched) {
    text = `${single ? `The width condition in ${one.rule} is now ${M} (was ${was})` : `The width conditions in ${listText(wasText(moved, model.unit))} are now ${M}`}`
      + `, so only ${fieldLabel(field)} is searched.`;
  } else {
    text = single
      ? `The width condition in ${one.rule} is now ${M} too (was ${was}). Otherwise ${one.rule} would give no signal while the channel is ${bareNum(m.lo)} to ${was} wide.`
      : `The width conditions in ${listText(wasText(moved, model.unit))} are now ${M} too. Otherwise these rules would give no signal in narrower channels.`;
  }
  return makeNote(params, {
    id: searched ? 'N4' : single ? 'N2' : 'N2a', at: field.name, field: field.name, moved: names, text, undo: before, down: moved,
    undoLabel: `Undo the change of the width condition${single ? '' : 's'}`, undone: conditionsUndone(moved, model.unit),
  }, [field.name, ...names]);
};

// ---- own numbers: add, clear, remove (nothing moves, the grey lines follow) ----

const NO_NUMBER = Object.freeze({ value: null, min: null, max: null });
const addedFields = (model) => model.fields.filter((f) => f.added);

/** "+ Own number": an empty field, which means the common number until one is typed. */
export const addOwn = (model, params, tf) => setParam(model, params, minWidthParamName(model.unit, tf), { ...NO_NUMBER, step: 1 });

/** "Remove" at a number added in this run. */
export const removeOwn = (model, params, name) => (widthFieldOf(model, name)?.added ? removeParam(params, name) : params);

/** May the box of a field be left empty. */
export const mayBeEmpty = (model, name) => {
  const field = widthFieldOf(model, name);
  return !!field && (!!field.tf || model.different);
};

/**
 * A cleared box. The common one of different widths: each condition its own width, so the added own numbers go too (they
 * need a common one). Added in this run: empty = the common number, also when that changes later. Stored in the strategy:
 * without a parameter the stored number would run, so the common number is written into it.
 */
const clearField = (model, params, field, mode) => {
  if (!field.tf) return model.different ? [field, ...addedFields(model)].reduce((acc, f) => removeParam(acc, f.name), params) : params;
  if (field.added) return setParam(model, params, field.name, NO_NUMBER);
  const common = minWidthOf(model, params, commonField(model), mode);
  if (common.empty || common.invalid) return params;
  const { lo, hi, step } = common;
  return setParam(model, params, field.name, mode === OPTIMIZE ? { value: lo, min: lo, max: hi, step } : { value: lo });
};

// ---- the buttons ----

/** "Use 5 % as Min channel width" (L1a): what C1 does, also from the empty field and in Optimize. */
export const useAsMinWidth = (model, params, name, mode = 'backtest') => {
  const conditions = conditionsOf(model, params, mode);
  const c = conditions.find((k) => k.name === name);
  if (!c?.eligible) return { params, note: null, memory: null };
  const m = minWidthOf(model, params, c.field, mode);
  if (m.invalid || !lt(c.x.lo, m.empty ? c.own : m.lo)) return { params, note: null, memory: null };
  const others = coveredOthers(conditions, c, (k) => (m.empty ? k.own : m.lo));
  return lower(model, params, c, c.x.lo, {
    mode, ceiling: m.empty ? null : m.lo, others, before: snapshot(params, [c.field.name, ...others.map((o) => o.name)]),
  });
};

/** "Search Min channel width instead" (L5): M takes the condition's range, the condition is fixed at its Min (N3). */
export const searchWidthInstead = (model, params, name) => {
  const c = conditionsOf(model, params, OPTIMIZE).find((k) => k.name === name);
  if (!c?.eligible || !isRanged(c.x)) return { params, note: null, memory: null };
  const { lo, hi, step } = c.x;
  const serves = c.field.tf ? [] : servedBy(model, params, c.field, OPTIMIZE);
  const scope = serves.length > 1 ? `, for ${timeframesText(serves)} channels` : '';
  let next = setParam(model, params, c.field.name, { value: lo, min: lo, max: hi, step });
  next = setNumber(model, next, name, lo, OPTIMIZE);
  const text = `${fieldLabel(c.field)} is now searched from ${bareNum(lo)} to ${valueText(hi, model.unit)}, step ${bareNum(step)}${scope}. `
    + `The width condition in ${c.rule} is fixed at ${valueText(lo, model.unit)}, so it adds nothing.`;
  const names = [c.field.name, name];
  return {
    params: next,
    note: makeNote(next, {
      id: 'N3', at: c.field.name, field: c.field.name, moved: [c.field.name], text, undo: snapshot(params, names),
      undoLabel: `Undo the change of ${fieldLabel(c.field)}`, undone: `Undone. The width condition in ${c.rule} is searched again.`,
    }, names),
    memory: null,
  };
};

/** The covered conditions above the Min of a searched M (L6). */
const blockingConditions = (model, params, field, m) => conditionsOf(model, params, OPTIMIZE)
  .filter((c) => c.field === field && c.entry && c.atLeast && c.unit === model.unit && !c.axis && !isRanged(c.x)
    && lt(m.lo, c.x.lo) && le(c.x.lo, m.hi));

/** "Use 4 % in R1" (L6): the covered conditions go down to the Min of the searched M (N4). */
export const useHere = (model, params, name) => {
  const field = widthFieldOf(model, name);
  const m = field && minWidthOf(model, params, field, OPTIMIZE);
  if (!m || !isRanged(m)) return { params, note: null, memory: null };
  const list = blockingConditions(model, params, field, m).map((c) => ({ name: c.name, rule: c.rule, was: c.x.lo }));
  if (!list.length) return { params, note: null, memory: null };
  return { ...conditionsDown(model, params, field, m, list, OPTIMIZE), memory: null };
};

// ---- Optimize: typing a range ----

/** One of Min / Max / Step typed in Optimize (null = cleared). A field that may be empty keeps a half range as typed. */
export const commitRange = (model, params, name, key, x) => {
  const field = widthFieldOf(model, name);
  if (!field) return x == null ? params : { ...params, [name]: { ...params[name], [key]: x } };
  const optional = field.added || (!field.tf && model.different);
  if (!optional) return x == null ? clearField(model, params, field, OPTIMIZE) : setParam(model, params, name, { [key]: x });
  const next = setParam(model, params, name, { [key]: x });
  const lo = numOf(next[name].min);
  const hi = numOf(next[name].max);
  if (lo == null && hi == null) return clearField(model, next, field, OPTIMIZE);
  return setParam(model, next, name, { value: lo != null && hi != null ? lo : null });
};

/**
 * One of Min / Max / Step of a Min channel width typed in Optimize: `commitRange`, and the fixed conditions that added
 * nothing before go down with the Min (C3) as soon as the range is right (both ends, in the limits, Min not above Max).
 * Until then `memory` keeps the last right range. A cleared box moves nothing, also where another right range takes its
 * place (a stored own number gets the common one).
 * @param {Object|null} shown the note in the form. An edit of Max / Step moves nothing back, so the note of a move stays
 *   with its Undo (`kept`): Min first, then Max is the usual order of typing.
 * @returns {{params, note, memory, kept?}}
 */
export const commitMinWidthRange = (model, params, name, key, x, memory = null, shown = null) => {
  const next = commitRange(model, params, name, key, x);
  const field = widthFieldOf(model, name);
  if (!field) return { params: next, note: null, memory };
  const last = lastRight(model, params, field, OPTIMIZE, memory);
  const m = typedWidthOf(model, next, field, OPTIMIZE);
  const right = !m.empty && !m.invalid;
  const res = right && x != null ? takeCoveredAlong(model, params, next, field, m, last, OPTIMIZE) : { params: next, note: null };
  const later = m.invalid ? invalidMemory(next, name, last)
    : memory?.kind === 'invalid' && memory.field !== name ? memory : null; // another field is still half typed
  // the Min of the note was replaced: typed, or a stored own number was cleared
  const newMin = key === 'min' || (right && !same(numOf(next[name].min), numOf(params[name]?.min)));
  if (!res.note && !newMin && shown?.down && shown.at === name && noteHolds(shown, params)) {
    const note = right ? conditionsDownNote(model, next, field, m, shown.down, shown.undo)
      : { ...shown, expected: snapshot(next, Object.keys(shown.expected)) };
    return { params: next, note, memory: later, kept: true };
  }
  return { ...res, memory: later };
};

export const PARTIAL_RANGE_TEXT = 'Enter both Min and Max, or clear both.';

/** Is a Min channel width parameter half filled (only one of Min / Max): Optimize must not run with it. */
const isPartial = (p) => (numOf(p?.min) == null) !== (numOf(p?.max) == null);
export const hasPartialWidthRange = (strategyNameToParams) => Object.values(strategyNameToParams || {})
  .some((params) => Object.entries(params || {}).some(([n, p]) => n.startsWith('channelMinWidth.') && isPartial(p)));

/** A request never carries a Min channel width without a number (an untouched or half filled empty field). */
export const withoutEmptyWidths = (strategyNameToParams) => Object.fromEntries(Object.entries(strategyNameToParams || {})
  .map(([key, params]) => {
    const empty = Object.keys(params || {}).filter((n) => n.startsWith('channelMinWidth.') && (numOf(params[n]?.value) == null || isPartial(params[n])));
    return [key, empty.length ? empty.reduce(removeParam, params) : params];
  }));

/** Confirm bars / Confirm width are never searched: their range is the number itself (an older saved form may differ). */
const withFixedConfirm = (params) => {
  const loose = Object.keys(params || {}).filter((n) => {
    const p = isConfirmParam(n) ? params[n] : null;
    return p && numOf(p.value) != null && (numOf(p.min) !== numOf(p.value) || numOf(p.max) !== numOf(p.value));
  });
  if (!loose.length) return params;
  return { ...params, ...Object.fromEntries(loose.map((n) => [n, { ...params[n], min: params[n].value, max: params[n].value }])) };
};

/**
 * What a run sends: no width without a number, and in Optimize a number this run does not use goes fixed (its range would
 * repeat equal results). `versions` = `{key: version}`; a strategy whose version is not loaded stays as it is.
 */
export const paramsToRun = (strategyNameToParams, versions, timeFrame, mode) => Object.fromEntries(
  Object.entries(withoutEmptyWidths(strategyNameToParams)).map(([key, given]) => {
    const params = withFixedConfirm(given);
    const model = mode === OPTIMIZE ? runWidthModel(versions?.[key], params, timeFrame) : null;
    const idle = (model?.fields || []).filter((f) => !f.axis && params[f.name] && isRanged(rangeOfParam(params[f.name], OPTIMIZE))
      && servedBy(model, params, f, OPTIMIZE).length === 0);
    return [key, idle.reduce((acc, f) => {
      const v = numOf(acc[f.name].value) ?? numOf(acc[f.name].min);
      return { ...acc, [f.name]: { ...acc[f.name], value: v, min: v, max: v } };
    }, params)];
  }));

/** The red text of a field, null when fine. */
export const fieldProblem = (model, params, name, mode) => {
  const field = widthFieldOf(model, name);
  const p = params?.[name];
  if (!field || !p) return null;
  if (mode === OPTIMIZE && isPartial(p)) return PARTIAL_RANGE_TEXT;
  const text = minWidthRangeProblem(p, model.unit, { tf: field.tf, mode: mode === OPTIMIZE ? OPTIMIZE : 'backtest' });
  return text && nb(text);
};
export const EMPTY_FIELD_TEXT = (field) => `Enter ${fieldLabel(field)}.`;

// ---- what the form shows ----

/**
 * The parameters with the fields first: only the numbers this run uses (and own ones just added, still empty), by the
 * numbers of `seen`. A field without a parameter is shown too (with the saved number, or empty); such an entry enters
 * the config only when a number is typed.
 */
export const paramsWithFields = (model, params, mode = 'backtest', seen = params) => {
  if (!model) return params;
  const shown = {};
  const hidden = new Set();
  model.fields.filter((f) => !f.axis).forEach((f) => {
    const empty = !!f.tf && minWidthOf(model, seen, f, mode).empty && model.tfs.includes(f.tf);
    if (!model.tfs.length || empty || servedBy(model, seen, f, mode).length) {
      shown[f.name] = params[f.name] || { paramName: f.name, value: f.saved, min: f.saved, max: f.saved, step: 1 };
    } else hidden.add(f.name);
  });
  return { ...shown, ...Object.fromEntries(Object.entries(params).filter(([n]) => !(n in shown) && !hidden.has(n))) };
};

/** The rows of the shown fields, in their order (`shownParams` = paramsWithFields). */
export const fieldRows = (model, shownParams) => (model?.fields || []).map(rowOf).filter((n) => n in shownParams);

/** An empty common field (each condition its own width) stands among the fixed parameters in Optimize. */
export const isEmptyField = (model, params, name) => {
  const f = widthFieldOf(model, name);
  return !!f && !f.tf && !!minWidthOf(model, params, f, OPTIMIZE).empty;
};

/** The common number as the placeholder of an empty own box, '' for any other field. */
export const placeholderOf = (model, params, name, mode, key = 'value') => {
  if (!widthFieldOf(model, name)?.tf) return '';
  const m = minWidthOf(model, params, commonField(model), mode);
  return m.empty || m.invalid ? '' : bareNum(key === 'max' ? m.hi : m.lo);
};

/** "For Day and Week channels." under the common number of a run that reads several timeframes; '' otherwise. */
export const scopeText = (model, params, row, mode) => {
  const field = model?.fields.find((f) => rowOf(f) === row);
  if (!field) return '';
  const serves = servedBy(model, params, field, mode);
  if (field.axis && !serves.length && model.tfs.length && !axisInRules(model.dto, field.axis)) {
    return `${field.axis} is not used in a run on ${timeframeLabel(model.timeFrame)}: every value gives the same result.`;
  }
  if (field.tf || model.tfs.length < 2 || !serves.length || minWidthOf(model, params, field, mode).empty) return '';
  return `For ${timeframesText(serves)} channels.`;
};
const axisInRules = (dto, axis) => (dto.rules || []).some((r) => (r.conditions || [])
  .some((rc) => Object.values(rc.links || {}).some((terms) => (terms || []).some((t) => t.axis === axis))));

/** "Not used in this run: 5 % for other timeframes, Week 10 %." under the last shown field; '' when all are used. */
export const unusedText = (model, params, mode) => {
  if (!model?.tfs.length) return '';
  const list = model.fields.filter((f) => servedBy(model, params, f, mode).length === 0).map((f) => {
    const p = params?.[rowOf(f)];
    const v = p ? numOf(p.value) ?? numOf(p.min) : f.saved;
    if (v == null) return null;
    return f.tf ? `${timeframeLabel(f.tf)} ${valueText(v, model.unit)}` : `${valueText(v, model.unit)} for other timeframes`;
  }).filter(Boolean);
  return list.length ? nb(`Not used in this run: ${list.join(', ')}.`) : '';
};

/** The timeframes "+ Own number" offers: read by this run next to another one, without a field, known to the server. */
export const addableOwn = (model, params, mode) => {
  if (!model || model.tfs.length < 2 || minWidthOf(model, params, commonField(model), mode).empty) return [];
  return model.tfs.filter((tf) => model.ownTfs.includes(tf) && !model.fields.some((f) => f.tf === tf));
};

/** Does the form of this strategy deal with own numbers (the tooltip of the common one then says so). */
export const hasOwnNumbers = (model) => !!model && (model.fields.length > 1 || (model.tfs.length > 1 && model.tfs.some((tf) => model.ownTfs.includes(tf))));

/** The first sentences of the field's tooltip for an older strategy (T1 / T1a), '' with the setting. */
export const fieldTooltipPrefix = (model, name) => {
  const field = widthFieldOf(model, name);
  if (!model?.legacy || !field || field.added) return '';
  const end = 'for all its rules in this run; the saved strategy stays as it is. ';
  if (model.different) {
    return nb(`The conditions of this strategy were saved with ${pctListText(model.ownValues)}. Type a number to use one width ${end}`);
  }
  const stored = model.fields.filter((f) => f.tf && !f.added).map((f) => f.tf);
  const tfs = field.tf ? [field.tf] : minWidthFields(model.dto.rules).tfs.filter((tf) => !stored.includes(tf));
  const each = stored.length ? `each ${timeframesText(tfs, 'or')} condition` : 'each condition';
  return nb(`This strategy was saved with ${valueText(field.saved, model.unit)} in the Channel detector of ${each}. Change it here to use another width ${end}`);
};
/** Added to the tooltip of a width condition's lower limit (T3). */
export const WIDTH_LIMIT_TOOLTIP = 'Channels narrower than Min channel width are never read, so a value below it adds nothing.';

/**
 * The grey line of a width condition, by the numbers alone (designer §5 "Which line").
 * @returns {{id, text, action: null|{kind, label, title}}|null}
 */
const lineOf = (model, params, c, mode) => {
  const m = minWidthOf(model, params, c.field, mode);
  if (m.invalid) return null;
  const { unit } = model;
  const label = fieldLabel(c.field);
  const lo = m.empty ? c.own : m.lo;
  const hi = m.empty ? c.own : m.hi;
  if (lo == null) return null;
  const M = valueText(lo, m.empty ? CMW_PCT : unit);
  const searchedM = lt(lo, hi);
  const isM = m.empty ? `Channels are searched from ${M} here` : searchedM ? `${label} is searched from ${M}` : `${label} is ${M}`;
  const silent = SILENT[c.signalType] || 'gives no signal';
  const line = (id, text, action = null) => ({
    id, action, text: nb(text) + (c.field.axis ? ` ${label} comes from ${c.field.axis}.` : ''),
  });
  if (c.unit !== unit) {
    return line('L4', `${isM}. This condition is checked on top of it: while the channel is ${c.atLeast ? 'narrower' : 'wider'} than `
      + `${isRanged(c.x) ? 'the value tried' : c.xText}, the rule ${silent}.`);
  }
  const u = cmwUnitOf(null, unit);
  if (c.x.lo < 0 || (unit === CMW_PCT && c.x.hi >= u.max)) return null;
  const never = `${isM}, so there are almost no channels this narrow. This is almost never true.`;
  if (!c.atLeast) return le(c.x.hi, lo) ? line('L3', never) : null;
  if (c.max != null && le(c.max, lo)) return line('L3', never);
  if (isRanged(c.x)) {
    if (searchedM || !lt(c.x.lo, lo)) return null;
    const first = `Channels are searched from ${M}, so values below ${M} give almost the same result.`;
    if (!c.eligible) return line('L5', first);
    return line('L5', `${first} To search the width itself, give ${label} the range.`, {
      kind: 'search', label: `Search ${label} instead`,
      title: nb(`Moves this range to ${label} and fixes this condition at ${valueText(c.x.lo, unit)}.`),
    });
  }
  const x = c.x.lo;
  if (lt(lo, x)) {
    return searchedM ? null // the line stands at Min channel width (L6)
      : line('L2', `${isM}. While the channel is ${bareNum(lo)} to ${valueText(x, unit)} wide, this rule ${silent}.`);
  }
  if (lt(x, lo) && !searchedM && c.entry && inUnitRange(x, u)) {
    return line('L1a', `Channels are searched from ${M}, so a lower value here changes almost nothing.`, c.eligible ? {
      kind: 'useAs', label: nb(`Use ${valueText(x, unit)} as ${label}`),
      title: nb(`All rules of this run read channels from ${valueText(x, unit)}. The saved strategy stays as it is.`),
    } : null);
  }
  return line('L1', `${isM}, so this is true almost always.`);
};

/** The grey line under the box `name`; under an axis: of the width conditions linked to it, named by their rule. */
export const widthLine = (model, params, name, mode = 'backtest') => {
  if (!model) return null;
  const conditions = conditionsOf(model, params, mode);
  const c = conditions.find((k) => k.name === name && !k.axis);
  if (c) return lineOf(model, params, c, mode);
  const linked = conditions.filter((k) => k.axis === name)
    .map((k) => ({ k, line: lineOf(model, params, k, mode) })).filter((x) => x.line);
  if (!linked.length) return null;
  return { id: linked[0].line.id, action: null, text: uniq(linked.map(({ k, line }) => `Width condition in ${k.rule}: ${line.text}`)).join(' ') };
};

/** The grey line under a field (T2, T2a, L6) or under the axis that carries it (L6 without the button). */
export const fieldLine = (model, params, name, mode = 'backtest') => {
  const field = model?.fields.find((f) => (f.axis || f.name) === name);
  if (!field) return null;
  const m = minWidthOf(model, params, field, mode);
  if (m.invalid) return null;
  const { unit } = model;
  const own = pctListText(model.ownValues);
  if (m.empty) {
    return { id: 'T2', action: null, text: nb(`${own}, set in each condition. A number ${mode === OPTIMIZE ? 'or range ' : ''}here is used for all of them.`) };
  }
  if (mode === OPTIMIZE && isRanged(m)) {
    const list = blockingConditions(model, params, field, m);
    if (list.length) {
      const rules = listText(uniq(list.map((c) => c.rule)));
      const several = uniq(list.map((c) => c.rule)).length > 1;
      const label = fieldLabel(field);
      const xs = uniq(list.map((c) => c.x.lo));
      const give = several ? 'give' : 'gives';
      const X = valueText(xs[0], unit);
      const first = xs.length === 1
        ? `While ${label} is below ${X}, ${rules} ${give} no signal for channels narrower than ${X}.`
        : `While ${label} is below the width conditions in ${listText(list.map((c) => `${c.rule} (${valueText(c.x.lo, unit)})`))}, `
          + `${several ? 'these rules give' : 'this rule gives'} no signal for narrower channels.`;
      if (field.axis) return { id: 'L6', action: null, text: nb(first) };
      const use = `Use ${valueText(m.lo, unit)} in ${rules}`;
      return { id: 'L6', text: nb(`${first} ${use} so that only ${label} is searched.`), action: { kind: 'useHere', label: nb(use), title: undefined } };
    }
  }
  if (model.different) return { id: 'T2a', action: null, text: nb(`Used for all conditions. Saved: ${own}; clear the box to return to them.`) };
  return null;
};

/**
 * The number of the run form a server error is about: `{strategyName, paramName, text}`, or null. The error names the
 * parameter in `path` (`channelMinWidth.hour.pct`), not the strategy: with several candidates no row is marked.
 */
export const refusedParam = (problem, selected) => {
  if (!minWidthParamOf(problem?.path) && !isConfirmParam(problem?.path)) return null;
  const names = Object.keys(selected || {}).filter((name) => selected[name]?.[problem.path]);
  if (names.length !== 1) return null;
  return { strategyName: names[0], paramName: problem.path, text: problem.text.replace(/^(Backtest|Signals|Optimization|Screening) failed: /, '') };
};
