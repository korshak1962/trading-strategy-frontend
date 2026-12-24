// src/components/strategyConstructor/runMinWidth.js
//
// Min channel width in Backtest / Signals / Optimize (screener logs/agents/architect_channel_width_backtest_v1.md §6,
// designer_channel_width_backtest_v1.md, business_analyst_channel_width_backtest_v1.md §2-§4): the field of a run, also
// for a strategy saved before the setting existed (`savedMinWidth` of the version), and how it moves together with the
// "width at least" conditions of the entry rules. M = Min channel width, X = the lower limit of a width condition.
//
// Backtest / Signals: X typed below M takes M along (C1, C2); M typed below an X that added nothing takes X along (C3).
// Optimize: nothing moves by itself, the lines offer buttons. Exit and block rules, "at most", numbers linked to an
// axis and linked filter conditions never move. Loading numbers from elsewhere moves nothing: only these functions
// move, and their `memory` / `note` hold only while the form still has the numbers they left (`expected`).
//
// Pure logic: no React, no fetch. Input: the version (constructedApi.fromConstructedDTO), the strategy's parameters in
// the form (`{name: {value, min, max, step, ...}}`) and the run timeframe.
import {
  CMW_ATR, CMW_PCT, SILENT, cmwUnitOf, inUnitRange, minWidthFields, minWidthLinkOf, minWidthRangeProblem, ownChannelReads,
  pctListText, unitOfSetting, valueText, widthBoundOf,
} from './channelMinWidth';

const RUN = 'RUN';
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

const paramName = (unit, week) => `channelMinWidth.${week ? 'week.' : ''}${unit === CMW_ATR ? 'atr' : 'pct'}`;

/**
 * The Min channel width of a run: `{dto, timeFrame, legacy, different, unit, ownValues, fields}` or null when the
 * strategy has no such field (no own channel read, an older backend, a stored config without the number).
 * A field: `{name, week, axis, saved}` - `axis` = the axis that carries the number (then the parameter is the axis),
 * `saved` = the number that applies when the form has no parameter (null: each condition its own width).
 */
export const runWidthModel = (dto, params, timeFrame) => {
  if (!dto || ownChannelReads(dto.rules).length === 0) return null;
  const setting = dto.channelMinWidth;
  if (setting) {
    const unit = unitOfSetting(setting);
    const field = (key, week) => ({
      name: paramName(unit, week), week, axis: minWidthLinkOf(setting, key)?.[0]?.axis || null, saved: numOf(setting[key]),
    });
    const main = field('value', false);
    if (!params?.[main.axis || main.name]) return null; // a config of an older format: the read-only line stands there
    const fields = [main];
    if (minWidthFields(dto.rules).both && numOf(setting.week) != null) fields.push(field('week', true));
    return { dto, timeFrame, legacy: false, different: false, unit, ownValues: [], fields };
  }
  const s = dto.savedMinWidth;
  if (!s) return null;
  const value = numOf(s.value);
  const fields = [{ name: paramName(CMW_PCT, false), week: false, axis: null, saved: value }];
  if (value != null && numOf(s.week) != null) fields.push({ name: paramName(CMW_PCT, true), week: true, axis: null, saved: numOf(s.week) });
  return {
    dto, timeFrame, legacy: true, different: value == null, unit: CMW_PCT, ownValues: (s.ownValues || []).map(Number), fields,
  };
};

/** The field of a parameter name, null for any other parameter. */
export const widthFieldOf = (model, name) => model?.fields.find((f) => !f.axis && f.name === name) || null;
const fieldLabel = (field) => `Min channel width${field.week ? ', Week' : ''}`;

/** The field a channel on `tf` uses; Run TF = the timeframe of the run. */
const fieldForTf = (model, tf) => {
  const t = !tf || tf === RUN ? model.timeFrame : tf;
  return (t === 'WEEK' && model.fields.find((f) => f.week)) || model.fields[0];
};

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
 * The width conditions of the strategy's own rules: `{name, rule, cond, signalType, field, axis, atLeast, unit, xText,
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
    const field = fieldForTf(model, b.tf);
    const entry = ENTRY.includes(rule.signalType);
    out.push({
      name, rule: `R${rule.id}`, cond: rc.id, signalType: rule.signalType, field, axis, atLeast: b.atLeast, unit: b.unit,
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
  let text;
  if (ceiling == null) {
    text = `${label} is now ${X} for all conditions (was ${pctListText(model.ownValues)}): ${rest}`
      + (moved.length ? ` The width condition${one ? '' : 's'} in ${list} ${one ? 'is' : 'are'} now ${X} too.` : '');
  } else {
    text = `${label} is now ${X} too (was ${valueText(ceiling, model.unit)})`
      + `${moved.length ? `, and so ${one ? 'is the width condition' : 'are the width conditions'} in ${list}` : ''}: ${rest}`;
  }
  const touched = [source.name, field.name, ...others.map((o) => o.name)];
  return {
    params: next,
    note: makeNote(next, {
      id: ceiling == null ? 'N1a' : moved.length ? 'N1c' : 'N1', at: source.name, field: field.name, moved: [field.name, ...moved.map((o) => o.name)],
      text, undo: before, undoLabel: `Undo the change of ${label}`,
      undone: ceiling == null ? 'Undone. Each condition uses its own width again.' : `Undone. ${label} is ${valueText(ceiling, model.unit)}.`,
    }, touched),
    memory: ceiling == null || mode === OPTIMIZE ? null
      : { kind: 'down', source: source.name, ceiling, before, others, expected: snapshot(next, touched) },
  };
};

/** The other eligible conditions of the field that add nothing: `[{name, rule, was}]`. `top(c)` = the width that covers c. */
const coveredOthers = (conditions, source, top) => conditions
  .filter((c) => c.eligible && c.field === source.field && c.name !== source.name && !isRanged(c.x) && le(c.x.lo, top(c)))
  .map((c) => ({ name: c.name, rule: c.rule, was: c.x.lo }));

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
 * The user typed `m` in the box of a field (C3, C5, W5); null = the box was cleared: each condition its own width.
 * @returns {{params, note, memory}}
 */
export const commitMinWidth = (model, params, name, m, memory = null) => {
  const field = widthFieldOf(model, name);
  if (!field) return { params, note: null, memory };
  if (m == null) return { params: model.different ? removeParam(params, name) : params, note: null, memory: null };
  const now = minWidthOf(model, params, field, 'backtest');
  const next = setNumber(model, params, name, m, 'backtest');
  // after a wrong number the last right one counts: 10 → 100 → 5 is 10 → 5
  const recall = memory?.kind === 'invalid' && memory.field === name && holds(params, memory.expected) ? memory.last : null;
  const last = now.invalid ? recall : now;
  if (!inUnitRange(m, cmwUnitOf(null, model.unit))) {
    return { params: next, note: null, memory: last ? { kind: 'invalid', field: name, last, expected: snapshot(next, [name]) } : null };
  }
  if (!last) return { params: next, note: null, memory: null };
  const top = (c) => (last.empty ? c.own : last.lo);
  const moved = conditionsOf(model, params, 'backtest')
    .filter((c) => c.eligible && c.field === field && lt(m, c.x.lo) && le(c.x.lo, top(c)))
    .map((c) => ({ name: c.name, rule: c.rule, was: c.x.lo }));
  if (!moved.length) return { params: next, note: null, memory: null };
  const names = moved.map((c) => c.name);
  const out = names.reduce((acc, n) => setNumber(model, acc, n, m, 'backtest'), next);
  const M = valueText(m, model.unit);
  const one = moved[0];
  const text = moved.length === 1
    ? `The width condition in ${one.rule} is now ${M} too (was ${valueText(one.was, model.unit)}). Otherwise ${one.rule} would give no signal `
      + `while the channel is ${bareNum(m)} to ${valueText(one.was, model.unit)} wide.`
    : `The width conditions in ${listText(wasText(moved, model.unit))} are now ${M} too. Otherwise these rules would give no signal in narrower channels.`;
  return {
    params: out,
    note: makeNote(out, {
      id: moved.length === 1 ? 'N2' : 'N2a', at: name, field: name, moved: names, text, undo: snapshot(params, names),
      undoLabel: `Undo the change of the width condition${moved.length === 1 ? '' : 's'}`, undone: conditionsUndone(moved, model.unit),
    }, [name, ...names]),
    memory: null,
  };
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
  let next = setParam(model, params, c.field.name, { value: lo, min: lo, max: hi, step });
  next = setNumber(model, next, name, lo, OPTIMIZE);
  const text = `${fieldLabel(c.field)} is now searched from ${bareNum(lo)} to ${valueText(hi, model.unit)}, step ${bareNum(step)}. `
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
  const names = list.map((c) => c.name);
  const next = names.reduce((acc, n) => setNumber(model, acc, n, m.lo, OPTIMIZE), params);
  const X = valueText(m.lo, model.unit);
  const text = list.length === 1
    ? `The width condition in ${list[0].rule} is now ${X} (was ${valueText(list[0].was, model.unit)}), so only ${fieldLabel(field)} is searched.`
    : `The width conditions in ${listText(wasText(list, model.unit))} are now ${X}, so only ${fieldLabel(field)} is searched.`;
  return {
    params: next,
    note: makeNote(next, {
      id: 'N4', at: name, field: name, moved: names, text, undo: snapshot(params, names),
      undoLabel: `Undo the change of the width condition${list.length === 1 ? '' : 's'}`, undone: conditionsUndone(list, model.unit),
    }, [name, ...names]),
    memory: null,
  };
};

// ---- Optimize: typing a range ----

/** One of Min / Max / Step typed in Optimize (null = cleared). A field without numbers leaves the config. */
export const commitRange = (model, params, name, key, x) => {
  const field = widthFieldOf(model, name);
  if (!field) return x == null ? params : { ...params, [name]: { ...params[name], [key]: x } };
  if (x == null && !model.different) return params;
  const next = setParam(model, params, name, { [key]: x });
  const p = next[name];
  if (!model.different) return next;
  const lo = numOf(p.min);
  const hi = numOf(p.max);
  if (lo == null && hi == null) return removeParam(next, name);
  return setParam(model, next, name, { value: lo != null && hi != null ? lo : null });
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

/** The red text of a field, null when fine. */
export const fieldProblem = (model, params, name, mode) => {
  const field = widthFieldOf(model, name);
  const p = params?.[name];
  if (!field || !p) return null;
  if (mode === OPTIMIZE && isPartial(p)) return PARTIAL_RANGE_TEXT;
  const text = minWidthRangeProblem(p, model.unit, { week: field.week, mode: mode === OPTIMIZE ? OPTIMIZE : 'backtest' });
  return text && nb(text);
};
export const EMPTY_FIELD_TEXT = (field) => `Enter ${fieldLabel(field)}.`;

// ---- what the form shows ----

/**
 * The parameters with the fields first: a field without a parameter is shown too (with the saved number, or empty).
 * Such an entry enters the config only when a number is typed.
 */
export const paramsWithFields = (model, params) => {
  if (!model) return params;
  const shown = {};
  model.fields.forEach((f) => {
    if (!f.axis) shown[f.name] = params[f.name] || { paramName: f.name, value: f.saved, min: f.saved, max: f.saved, step: 1 };
  });
  return { ...shown, ...Object.fromEntries(Object.entries(params).filter(([n]) => !(n in shown))) };
};

/** An empty field (each condition its own width) stands among the fixed parameters in Optimize. */
export const isEmptyField = (model, params, name) => {
  const f = widthFieldOf(model, name);
  return !!f && !!minWidthOf(model, params, f, OPTIMIZE).empty;
};

/** The first sentences of the field's tooltip for an older strategy (T1 / T1a), '' with the setting. */
export const fieldTooltipPrefix = (model, name) => {
  const field = widthFieldOf(model, name);
  if (!model?.legacy || !field) return '';
  const end = 'for all its rules in this run; the saved strategy stays as it is. ';
  if (model.different) {
    return nb(`The conditions of this strategy were saved with ${pctListText(model.ownValues)}. Type a number to use one width ${end}`);
  }
  const each = model.fields.length > 1 ? `each ${field.week ? 'Week' : 'Day'} condition` : 'each condition';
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
