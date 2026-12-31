// src/components/strategyConstructor/indicatorParams.js
//
// Numbers of an indicator that a strategy (or one run of it) sets for all its rules. Which numbers there are, their
// names, limits and help come from the server's description (`meta.indicatorTree`), so nothing here names one: a new
// indicator needs no code. A server without the description has no such numbers. The run form also has numbers that stand
// deep inside one condition: each strategy version brings their description (`conditionNumbers` of the version).
import { useSyncExternalStore } from 'react';
import { withParamValue } from '../../utils/paramRange';

const num = (v) => (v === '' || v == null || typeof v === 'boolean' || !Number.isFinite(Number(v)) ? null : Number(v));
const plain = (x) => String(Number(x.toFixed(6)));
const UNIT_TEXT = Object.freeze({ PERCENT: ' %', BARS: ' bars', DAYS: ' days', ATR_MULTIPLE: ' × ATR' });

// ---- the description ----

const specOf = (p, group) => (typeof p?.path !== 'string' || !p.path || p.scope !== 'STRATEGY' ? null : Object.freeze({
  path: p.path,
  label: p.label || p.path,
  name: (p.label || p.path).split(',')[0], // without the unit, for a message
  help: p.help || '',
  unit: UNIT_TEXT[p.unit] || '',
  flag: p.kind === 'FLAG', // 1 = Yes, 0 = No: a list instead of a box, never searched
  whole: p.whole === true,
  min: num(p.min) ?? -Infinity,
  minExclusive: p.minExclusive === true,
  max: num(p.max) ?? Infinity,
  step: num(p.step) > 0 ? num(p.step) : 1,
  start: num(p.start),
  filled: p.optional === false, // a new version stores the number all own conditions have
  cost: p.cost || null,
  group, // {key, title}: the folded group its field stands in, null = none
  // {path, text}: the grey note while this number is below that one
  noteBelow: typeof p.noteBelow?.path === 'string' && p.noteBelow.text ? { path: p.noteBelow.path, text: p.noteBelow.text } : null,
}));

const parentPath = (path) => path.slice(0, path.lastIndexOf('.'));

/** The strategy-wide numbers of the tree, an owner before its parts, in the server's order. A node with a `title` is a folded group. */
export const indicatorSpecs = (tree) => (Array.isArray(tree) ? tree : []).flatMap((node) => {
  const params = Array.isArray(node?.params) ? node.params : [];
  const group = node?.title && typeof params[0]?.path === 'string' ? { key: parentPath(params[0].path), title: node.title } : null;
  return [...params.map((p) => specOf(p, group)).filter(Boolean), ...indicatorSpecs(node?.children)];
});

let specs = Object.freeze([]);
const listeners = new Set();

/** Remembers the description of a `/meta` answer. */
export const rememberIndicatorTree = (raw) => {
  const next = indicatorSpecs(raw?.indicatorTree);
  if (JSON.stringify(next) === JSON.stringify(specs)) return;
  specs = Object.freeze(next);
  listeners.forEach((l) => l());
};
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const current = () => specs;
/** The described numbers of an indicator (`LEVELS`). */
export const specsOfIndicator = (owner) => specs.filter((s) => s.path.startsWith(`${owner}.`));
/** The described numbers; the component re-renders when they arrive. */
export const useIndicatorSpecs = () => useSyncExternalStore(subscribe, current, current);

// ---- the numbers inside the conditions of one version ----

/**
 * The descriptions in a version answer (`conditionNumbers`, contract: conditionNumbers.test.js), [] on a server without them.
 * The condition's own number and the step come from `params`. `name` says whose number it is, `label` is short: it stands
 * under the title of the rule or of its folded group.
 */
export const conditionSpecs = (d) => (Array.isArray(d?.conditionNumbers) ? d.conditionNumbers : [])
  .filter((n) => typeof n?.name === 'string' && n.name && num(n.rule) != null && num(n.condition) != null).map((n) => {
    const saved = savedParam(d, n.name);
    const label = n.label || n.name;
    const group = n.group?.key && n.group.title ? { key: n.group.key, title: n.group.title } : null;
    const head = `R${n.rule} · `;
    return Object.freeze({
      path: n.name,
      label: label.startsWith(head) ? label.slice(head.length) : label,
      name: group ? `${head}${n.condition} · ${label}` : label,
      help: n.help || '',
      unit: UNIT_TEXT[n.unit] || '',
      whole: n.whole === true,
      min: num(n.min) ?? -Infinity,
      minExclusive: n.minOpen === true,
      max: num(n.max) ?? Infinity,
      step: num(saved?.step) > 0 ? num(saved.step) : 1,
      start: num(saved?.value),
      group,
      rule: Number(n.rule),
      condition: Number(n.condition),
    });
  });
/** The description of a number inside a condition of the version `dto`, null for any other parameter. */
export const conditionSpecOf = (name, dto) => (dto?.conditionNumbers || []).find((s) => s.path === name) ?? null;
/** The description of a run parameter of the version `dto`, null when the server does not describe it. */
export const numberSpecOf = (name, dto) => conditionSpecOf(name, dto) ?? indicatorParamOf(name);
/** The full label of a described number, for a list without rule titles; null for another parameter. */
export const numberLabel = (name, dto) => conditionSpecOf(name, dto)?.name ?? indicatorParamLabel(name);

/** The parameters a profile does not have, without the fixed numbers of conditions: those are the rule's own, nothing to tell. */
export const withoutFixedConditionNumbers = (missing, strategies, versions) => missing.filter((m) => {
  const [, key, name] = /^([^.]*)\.(.+)$/.exec(m) || [];
  const p = strategies?.[key]?.[name];
  return !conditionSpecOf(name, versions?.[key]) || Number(p?.min) !== Number(p?.max);
});

/** The description of a run parameter, null when it is not a number of an indicator. */
export const indicatorParamOf = (name) => specs.find((s) => s.path === name) ?? null;
/** Does the server know numbers of a strategy at all. */
export const hasIndicatorNumbers = () => specs.length > 0;
export const isIndicatorParam = (name) => indicatorParamOf(name) != null;
export const indicatorParamLabel = (name) => indicatorParamOf(name)?.label ?? null;
const searchNote = (s) => (s.flag ? 'In Optimize it is Yes or No and is not searched.'
  : s.cost === 'WHOLE' && 'In Optimize every value needs its own long calculation.');
export const indicatorParamTooltip = (name, dto = null) => {
  const own = conditionSpecOf(name, dto);
  if (own) {
    return [own.help, own.group && 'Used in every condition the group names.',
      'For this run only; the saved strategy does not change. Clear the box to return to the number in the rule.'].filter(Boolean).join(' ');
  }
  const s = indicatorParamOf(name);
  return s && [
    s.help,
    'Used by all rules of this run; the saved strategy does not change.',
    searchNote(s),
  ].filter(Boolean).join(' ');
};
/** `[name, param]` entries of indicator numbers in the order of the description. */
export const inSpecOrder = (entries) => {
  const at = (e) => specs.findIndex((s) => s.path === e[0]);
  return [...entries].sort((a, b) => at(a) - at(b));
};
/** `items` in blocks `[{group, items}]`: neighbours of one folded group together, the others with `group` null. */
export const inGroups = (items, pathOf, dto = null) => items.reduce((out, item) => {
  const group = numberSpecOf(pathOf(item), dto)?.group ?? null;
  const last = out[out.length - 1];
  if (last && (last.group?.key ?? null) === (group?.key ?? null)) last.items.push(item);
  else out.push({ group, items: [item] });
  return out;
}, []);

// ---- the numbers of a strategy: `indicatorParams` of a definition ----
// `{values: {path: number}, links: {path: {terms: [{sign: 1, axis}]}}}`, null = the strategy sets none. The editor keeps
// the same shape; a linked number is the value of its axis.

/** The stored numbers of a definition, null when it sets none. */
export const strategyNumbersOf = (w) => {
  const values = Object.fromEntries(Object.entries(w?.values || {}).filter(([, v]) => num(v) != null));
  const links = Object.fromEntries(Object.entries(w?.links || {}).filter(([, l]) => l?.terms?.[0]?.axis));
  if (!Object.keys(values).length && !Object.keys(links).length) return null;
  return Object.keys(links).length ? { values, links } : { values };
};

/** The axis a number is linked to, null when it is a plain one. */
export const numberAxis = (numbers, path) => numbers?.links?.[path]?.terms?.[0]?.axis ?? null;
/** The numbers an axis sets (their paths). */
export const numbersOfAxis = (numbers, axis) => Object.keys(numbers?.links || {}).filter((p) => numberAxis(numbers, p) === axis);
/** How many numbers use each axis: `{$Coverage: 1}`. */
export const numberAxisUsage = (numbers) => {
  const n = {};
  Object.keys(numbers?.links || {}).forEach((p) => { const a = numberAxis(numbers, p); n[a] = (n[a] || 0) + 1; });
  return n;
};

/** The numbers after `path` got the plain number `x` (null = not set any more). A copy, null when none is left. */
export const setNumber = (numbers, path, x) => {
  const { [path]: _l, ...links } = numbers?.links || {};
  const { [path]: _v, ...values } = numbers?.values || {};
  return strategyNumbersOf({ values: x == null ? values : { ...values, [path]: x }, links });
};
/** The numbers with `path` set by `axis`. A copy. */
export const linkNumber = (numbers, path, axis) => ({
  values: { ...(numbers?.values || {}) }, links: { ...(numbers?.links || {}), [path]: { terms: [{ sign: 1, axis }] } },
});

/** `{path: number}`: what the strategy decides, a linked number at its axis' value (a missing axis keeps the number). */
export const numbersAtAxes = (numbers, axes) => {
  const out = { ...(numbers?.values || {}) };
  Object.keys(numbers?.links || {}).forEach((p) => {
    const v = num((axes || []).find((a) => a.name === numberAxis(numbers, p))?.value);
    if (v != null) out[p] = v;
  });
  return out;
};

/** The problem of a strategy's number, null when fine. */
export const strategyNumberProblem = (path, v) => { const s = indicatorParamOf(path); return s ? numberError(s, v) : null; };

// `...Of(spec, …)`: by a description at hand (the Indicators Chart has its own); the others look the path up.
const flagTextOf = (s, v) => (s?.flag && [0, 1].includes(num(v)) ? (num(v) === 1 ? 'Yes' : 'No') : null);
const numberTextOf = (s, v) => flagTextOf(s, v) ?? `${plain(Number(v))}${s?.unit ?? ''}`;
/** namedNumber by a description. */
export const namedNumberOf = (s, v, to = v) => {
  const from = Number(to) === Number(v) ? '' : `${plain(Number(v))}–`;
  const text = s.unit && !s.flag && s.name.toLowerCase().endsWith(s.unit) ? plain(Number(to)) : numberTextOf(s, to);
  return `${s.name} ${from}${text}`;
};
/** "Yes" / "No" of a switch, null for a number. */
export const flagText = (path, v) => flagTextOf(indicatorParamOf(path), v);
/** "95 %", "Yes" */
export const numberText = (path, v) => numberTextOf(indicatorParamOf(path), v);
/** "Coverage 95 %"; a name that ends with the unit does not repeat it: "Swing bars 4", "Swing bars 4–6". */
export const namedNumber = (path, v, to = v) => namedNumberOf(indicatorParamOf(path) ?? { name: path }, v, to);
/** The numbers `[{path, from, to}]` that are not the defaults (of a condition: not its own), for the closed line of a group; '' when none. */
export const changedNumbersText = (rows, dto = null) => rows.filter(({ path, from, to }) => num(from) != null && num(to) != null
  && !(num(from) === num(to) && num(from) === numberSpecOf(path, dto)?.start)).map(({ path, from, to }) => {
  const own = conditionSpecOf(path, dto);
  return own ? namedNumberOf({ ...own, name: own.label }, from, to) : namedNumber(path, from, to);
}).join(', ');
/** The grey note of a number that is below another one (`noteBelow` of the description), '' otherwise; `valueOf(path)`: no number = not judged. */
export const belowNote = (path, valueOf) => belowNoteOf(indicatorParamOf(path), valueOf);
/** belowNote by a description. */
export const belowNoteOf = (s, valueOf) => {
  const [own, other] = s?.noteBelow ? [num(valueOf(s.path)), num(valueOf(s.noteBelow.path))] : [null, null];
  return own != null && other != null && own < other ? s.noteBelow.text : '';
};
/** "a, b and c" */
export const listText = (texts) => (texts.length < 2 ? texts.join('') : `${texts.slice(0, -1).join(', ')} and ${texts[texts.length - 1]}`);

/** The grey line under a strategy's number; `own` = the different numbers of its conditions. */
export const strategyNumberLine = (path, v, own) => {
  if (!own.length) return '';
  const list = listText(own.map((x) => numberText(path, x)));
  if (v == null) {
    return own.length > 1 ? `${list}, set in each condition. A number here is used for all of them.` : `${list}, from the conditions.`;
  }
  return own.length === 1 && own[0] === Number(v) ? '' : `Used for all conditions instead of ${list}.`;
};
/** `start`: the default of a number no condition has (strategyNumbers.startNumberOf), null = the conditions have it. */
export const strategyNumberTooltip = (path, start = null) => {
  const s = indicatorParamOf(path);
  return s ? [
    s.help,
    start == null
      ? 'Used by all rules of this strategy. Conditions of a linked filter keep the filter\'s numbers. Empty = each condition uses its own number.'
      : `Used by all rules of this strategy. ${s.flag ? 'Default:' : 'Empty = the default,'} ${numberText(path, start)}.`,
    searchNote(s),
  ].filter(Boolean).join(' ') : '';
};

// ---- the fields of a run form ----

/** The parameter as the version has it, null when it has none. */
export function savedParam(dto, name) {
  return (dto?.params || []).find((p) => p?.paramName === name) ?? null;
}

/** The different numbers of the strategy's conditions, [] when the strategy has one number. */
export const conditionNumbers = (dto, name) => {
  const values = (dto?.conditionIndicatorParams?.[name] || []).map(num).filter((x) => x != null);
  return values.length > 1 ? values : [];
};

/** A field without a number: every condition uses its own. */
export const isEmptyIndicatorParam = (name, p) => isIndicatorParam(name) && num(p?.value) == null && num(p?.min) == null && num(p?.max) == null;

/**
 * The parameters with a field for every number this strategy has: one that is missing from the form (an older case) with
 * the strategy's number, one the conditions disagree about empty. Such a field enters the run only when a number is
 * typed. `dto` = the strategy version, not loaded yet = only what the form has.
 */
export const withIndicatorFields = (params, dto) => {
  const out = { ...params };
  [...specs, ...(dto?.conditionNumbers || [])].forEach((s) => {
    if (s.path in out) return;
    const saved = savedParam(dto, s.path);
    if (saved) out[s.path] = saved;
    else if (conditionNumbers(dto, s.path).length) out[s.path] = { paramName: s.path, value: null, min: null, max: null, step: s.step };
  });
  return out;
};

/**
 * The parameters of the form after `field` (value / min / max / step) of `name` got `x`. The first number of an empty field
 * fixes it there. `x` null = the box was cleared: back to the strategy's number, or to those of its conditions.
 */
export const commitIndicatorParam = (params, dto, name, field, x, timeframe) => {
  const saved = savedParam(dto, name);
  if (x == null) {
    const { [name]: _, ...rest } = params;
    return saved ? { ...params, [name]: { ...saved, timeframe } } : rest;
  }
  if (indicatorParamOf(name)?.flag && field !== 'value') return params;
  const p = withIndicatorFields(params, dto)[name];
  const like = Object.values(params).find((o) => o?.strategyClass);
  const base = { ...(like ? { strategyClass: like.strategyClass } : {}), ...p, timeframe };
  let next;
  if (field === 'step') next = { ...base, step: x };
  else if (isEmptyIndicatorParam(name, p) || indicatorParamOf(name)?.flag) next = { ...base, value: x, min: x, max: x };
  else if (field === 'value') next = withParamValue(base, x);
  else {
    next = { ...base, [field]: x };
    if (Number(next.min) === Number(next.max)) next.value = x; // fixed again: one number
  }
  // a step alone does not give an empty field a number
  return num(next.value) == null ? params : { ...params, [name]: next };
};

// ---- messages ----

/** The problem of a number by its description, null when fine. */
export const numberError = (s, v) => {
  const x = num(v);
  if (s.flag) return x === 0 || x === 1 ? null : `${s.name} must be Yes or No.`;
  if (x != null && (s.minExclusive ? x > s.min : x >= s.min) && x <= s.max && (!s.whole || Number.isInteger(x))) return null;
  const from = Number.isFinite(s.min) ? `${s.minExclusive ? 'above' : 'from'} ${plain(s.min)}` : '';
  const to = Number.isFinite(s.max) ? `${from ? (s.minExclusive ? 'and at most' : 'to') : 'at most'} ${plain(s.max)}` : '';
  const limits = [from, to].filter(Boolean).join(' ');
  return `${s.name} must be ${[s.whole && 'a whole number', limits && `${limits}${s.unit}`].filter(Boolean).join(' ') || 'a number'}.`;
};

/** The red text of a field, null when fine: the range in Optimize, else the Value. */
export const indicatorParamProblem = (name, p, mode, dto = null) => {
  const s = numberSpecOf(name, dto);
  if (!s || isEmptyIndicatorParam(name, p)) return null;
  if (mode !== 'optimize') return numberError(s, p?.value);
  if (s.flag && num(p.min) !== num(p.max)) return `${s.name}: choose Yes or No, it is not searched.`;
  const ends = numberError(s, p?.min) || numberError(s, p?.max);
  if (ends) return ends;
  if (Number(p.min) > Number(p.max)) return `${s.name}: Min must not be above Max.`;
  if (Number(p.min) === Number(p.max)) return null;
  if (!(num(p.step) > 0)) return `${s.name}: Step must be above 0.`;
  return s.whole && !Number.isInteger(num(p.step)) ? `${s.name}: Step must be a whole number.` : null;
};

/** The grey line under a field whose number the conditions disagree about, '' otherwise. */
export const conditionNumbersText = (name, p, dto) => {
  const s = indicatorParamOf(name);
  const values = conditionNumbers(dto, name);
  if (!s || !values.length) return '';
  const list = listText(values.map((x) => numberText(name, x)));
  return isEmptyIndicatorParam(name, p) ? `${list}, set in each condition. A number here is used for all of them.`
    : `Used for all conditions. Saved: ${list}; clear the box to return to them.`;
};

/** The grey line under Best Parameters when such numbers were searched (their names), '' otherwise. */
export const searchedText = (names) => {
  const list = names.map((n) => indicatorParamOf(n)?.name).filter(Boolean);
  return list.length ? `${list.join(', ')} ${list.length > 1 ? 'were' : 'was'} searched. Neighbouring values can give quite different trades: `
    + 'look at the neighbours of the best value and check it on another period and on other tickers.' : '';
};
