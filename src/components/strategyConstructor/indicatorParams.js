// src/components/strategyConstructor/indicatorParams.js
//
// Numbers of an indicator that a strategy (or one run of it) sets for all its rules. Which numbers there are, their
// names, limits and help come from the server's description (`meta.indicatorTree`), so nothing here names one: a new
// indicator needs no code. A server without the description has no such numbers.
import { useSyncExternalStore } from 'react';
import { withParamValue } from '../../utils/paramRange';

const num = (v) => (v === '' || v == null || typeof v === 'boolean' || !Number.isFinite(Number(v)) ? null : Number(v));
const plain = (x) => String(Number(x.toFixed(6)));
const UNIT_TEXT = Object.freeze({ PERCENT: ' %', BARS: ' bars', DAYS: ' days', ATR_MULTIPLE: ' × ATR' });

// ---- the description ----

const specOf = (p) => (typeof p?.path !== 'string' || !p.path || p.scope !== 'STRATEGY' ? null : Object.freeze({
  path: p.path,
  label: p.label || p.path,
  name: (p.label || p.path).split(',')[0], // without the unit, for a message
  help: p.help || '',
  unit: UNIT_TEXT[p.unit] || '',
  whole: p.whole === true,
  min: num(p.min) ?? -Infinity,
  minExclusive: p.minExclusive === true,
  max: num(p.max) ?? Infinity,
  step: num(p.step) > 0 ? num(p.step) : 1,
  cost: p.cost || null,
}));

/** The strategy-wide numbers of the tree, an owner before its parts, in the server's order. */
export const indicatorSpecs = (tree) => (Array.isArray(tree) ? tree : []).flatMap((node) => [
  ...(Array.isArray(node?.params) ? node.params : []).map(specOf).filter(Boolean),
  ...indicatorSpecs(node?.children),
]);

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
/** The described numbers; the component re-renders when they arrive. */
export const useIndicatorSpecs = () => useSyncExternalStore(subscribe, current, current);

/** The description of a run parameter, null when it is not a number of an indicator. */
export const indicatorParamOf = (name) => specs.find((s) => s.path === name) ?? null;
export const isIndicatorParam = (name) => indicatorParamOf(name) != null;
export const indicatorParamLabel = (name) => indicatorParamOf(name)?.label ?? null;
export const indicatorParamTooltip = (name) => {
  const s = indicatorParamOf(name);
  return s && [
    s.help,
    'Used by all rules of this run; the saved strategy does not change.',
    s.cost === 'WHOLE' && 'In Optimize every value needs its own long calculation.',
  ].filter(Boolean).join(' ');
};
/** `[name, param]` entries of indicator numbers in the order of the description. */
export const inSpecOrder = (entries) => {
  const at = (e) => specs.findIndex((s) => s.path === e[0]);
  return [...entries].sort((a, b) => at(a) - at(b));
};

// ---- the fields of a run form ----

const savedParam = (dto, name) => (dto?.params || []).find((p) => p?.paramName === name) ?? null;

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
  specs.forEach((s) => {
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
  const p = withIndicatorFields(params, dto)[name];
  const like = Object.values(params).find((o) => o?.strategyClass);
  const base = { ...(like ? { strategyClass: like.strategyClass } : {}), ...p, timeframe };
  let next;
  if (field === 'step') next = { ...base, step: x };
  else if (isEmptyIndicatorParam(name, p)) next = { ...base, value: x, min: x, max: x };
  else if (field === 'value') next = withParamValue(base, x);
  else {
    next = { ...base, [field]: x };
    if (Number(next.min) === Number(next.max)) next.value = x; // fixed again: one number
  }
  // a step alone does not give an empty field a number
  return num(next.value) == null ? params : { ...params, [name]: next };
};

// ---- messages ----

const numberError = (s, v) => {
  const x = num(v);
  if (x != null && (s.minExclusive ? x > s.min : x >= s.min) && x <= s.max && (!s.whole || Number.isInteger(x))) return null;
  const from = Number.isFinite(s.min) ? `${s.minExclusive ? 'above' : 'from'} ${plain(s.min)}` : '';
  const to = Number.isFinite(s.max) ? `${from ? (s.minExclusive ? 'and at most' : 'to') : 'at most'} ${plain(s.max)}` : '';
  const limits = [from, to].filter(Boolean).join(' ');
  return `${s.name} must be ${[s.whole && 'a whole number', limits && `${limits}${s.unit}`].filter(Boolean).join(' ') || 'a number'}.`;
};

/** The red text of a field, null when fine: the range in Optimize, else the Value. */
export const indicatorParamProblem = (name, p, mode) => {
  const s = indicatorParamOf(name);
  if (!s || isEmptyIndicatorParam(name, p)) return null;
  if (mode !== 'optimize') return numberError(s, p?.value);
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
  const texts = values.map((x) => `${plain(x)}${s.unit}`);
  const list = `${texts.slice(0, -1).join(', ')} and ${texts[texts.length - 1]}`;
  return isEmptyIndicatorParam(name, p) ? `${list}, set in each condition. A number here is used for all of them.`
    : `Used for all conditions. Saved: ${list}; clear the box to return to them.`;
};

/** The grey line under Best Parameters when such numbers were searched (their names), '' otherwise. */
export const searchedText = (names) => {
  const list = names.map((n) => indicatorParamOf(n)?.name).filter(Boolean);
  return list.length ? `${list.join(', ')} ${list.length > 1 ? 'were' : 'was'} searched. Neighbouring values can give quite different trades: `
    + 'look at the neighbours of the best value and check it on another period and on other tickers.' : '';
};
