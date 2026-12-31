// src/components/strategyConstructor/strategyNumbers.js
//
// The strategy's own numbers of an indicator in the editor (`indicatorParams` of the draft, shape: indicatorParams.js).
// Order: the strategy's number, else each condition's own. Conditions keep their numbers; those linked from a filter
// always use the filter's. Which numbers there are and their limits come from the server's description; here is only
// where a condition keeps them (OWNERS): another indicator needs one more entry, and no form code. Pure.
import { CHANNEL_DEFAULTS, levelsOccurrences } from '../../api/constructedApi';
import { channelReadsOf } from '../../utils/channelOperand';
import {
  indicatorParamOf, linkNumber, listText, namedNumber, numberAxis, numberAxisUsage, numbersAtAxes, numbersOfAxis, numberText, setNumber, strategyNumberProblem, strategyNumbersOf,
} from './indicatorParams';

const numOf = (v) => (v == null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (x) => Number(x.toFixed(6));

/** The places of a condition that read levels; no Levels settings hold a number of the zones. */
const levelsOf = (condition) => levelsOccurrences(condition);

/**
 * Per indicator: its settings in a condition, and the key (and scale: a share is shown in %) of each number there. An
 * indicator without `fields`: conditions have no such numbers, an empty one is its default from the description.
 */
const OWNERS = Object.freeze({
  CHANNEL: {
    settingsOf: (condition) => channelReadsOf(condition).map((x) => x.at?.channel || {}),
    defaults: () => CHANNEL_DEFAULTS, // read when used: the API module imports this one
    fields: {
      'CHANNEL.coverage': { key: 'coveragePct', scale: 100 },
      'CHANNEL.minLength': { key: 'minBars', scale: 1 },
      'CHANNEL.minAge': { key: 'minAgeBars', scale: 1 },
    },
  },
  LEVELS: { settingsOf: levelsOf, fields: {} },
});
const ownerOf = (path) => OWNERS[String(path).split('.')[0]] ?? null;

const readsIn = (owner, conditions) => conditions.flatMap((rc) => owner.settingsOf(rc.condition));
const ownConditions = (rules) => (rules || []).flatMap((r) => (r.conditions || []).filter((rc) => rc.fromFilter == null));

/** The different numbers `conditions` have for `path`, ascending; [] when none reads the indicator. */
const numbersIn = (conditions, path) => {
  const owner = ownerOf(path);
  const field = owner?.fields[path];
  if (!field) return [];
  const values = readsIn(owner, conditions).map((s) => round((numOf(s[field.key]) ?? owner.defaults()[field.key]) * field.scale));
  return [...new Set(values)].sort((a, b) => a - b);
};
/** The default of a number that conditions do not have; null when each condition has its own. */
export const startNumberOf = (path) => {
  const owner = ownerOf(path);
  return owner && !owner.fields[path] ? indicatorParamOf(path)?.start ?? null : null;
};
/** The different numbers the strategy's own conditions use when the strategy sets none. */
export const conditionNumbersOf = (rules, path) => {
  const start = startNumberOf(path);
  return start == null ? numbersIn(ownConditions(rules), path) : isRead(rules, path) ? [start] : [];
};

/** Does an own rule read the indicator; one this editor does not know is not judged. */
const isRead = (rules, path) => { const o = ownerOf(path); return !o || readsIn(o, ownConditions(rules)).length > 0; };

/** The id of a number's field in the editor ("Change" at a condition goes there). */
export const numberFieldId = (path) => `strategy-number-${path.replace(/[^A-Za-z0-9]+/g, '-')}`;
/** The id of a folded group's line in the editor. */
export const numberGroupId = (key) => `strategy-numbers-${key.replace(/[^A-Za-z0-9]+/g, '-')}`;
/** Goes to a folded group and opens it. */
export const focusNumberGroup = (key) => {
  const el = document.getElementById(numberGroupId(key));
  if (el?.getAttribute('aria-expanded') === 'false') el.click();
  el?.scrollIntoView?.({ block: 'center' });
  el?.focus();
};

/** The numbers that count: those of an indicator the own rules read. */
const liveNumbers = (numbers, rules) => {
  const live = (o) => Object.fromEntries(Object.entries(o || {}).filter(([p]) => isRead(rules, p)));
  return numbers ? strategyNumbersOf({ values: live(numbers.values), links: live(numbers.links) }) : null;
};

/** The descriptions of the fields the editor shows for a draft. */
export const shownNumbers = (specs, draft) => specs.filter((s) => (ownerOf(s.path)
  ? isRead(draft?.rules, s.path) : numbersAtAxes(draft?.indicatorParams, draft?.axes)[s.path] != null));

/** `{path: number}` the strategy decides for its own conditions. */
export const decidedNumbers = (draft) => numbersAtAxes(liveNumbers(draft?.indicatorParams, draft?.rules), draft?.axes);

/** The decided numbers as a condition of indicator `name` keeps them: `{coveragePct: {path, value: 0.9, text: '90 %'}}`. */
export const decidedFields = (name, decided) => Object.fromEntries(Object.entries(OWNERS[name]?.fields || {})
  .filter(([path]) => decided?.[path] != null)
  .map(([path, f]) => [f.key, { path, value: Number((decided[path] / f.scale).toFixed(10)), text: numberText(path, decided[path]) }]));

/**
 * The numbers one run gives the strategy's own conditions, as decidedFields: the run's (`{name: number}`, a linked one
 * under its axis), else the strategy's. The conditions' own numbers count for the rest.
 */
export const runFields = (name, definition, runParams) => {
  const stored = definition?.indicatorParams;
  const run = Object.fromEntries(Object.keys(OWNERS[name]?.fields || {})
    .map((path) => [path, numOf(runParams?.[numberAxis(stored, path) ?? path]) ?? numOf(stored?.values?.[path])]));
  return decidedFields(name, run);
};

// ---- checks ----

/** `{path: message}`; a linked number is checked at its axis (numberAxisErrors), here only a link to a missing axis. */
export const validateNumbers = (draft) => {
  const live = liveNumbers(draft?.indicatorParams, draft?.rules);
  const out = {};
  new Set([...Object.keys(live?.values || {}), ...Object.keys(live?.links || {})]).forEach((path) => {
    const axis = numberAxis(live, path);
    const missing = axis && !(draft.axes || []).some((a) => a.name === axis);
    const e = missing ? `${indicatorParamOf(path)?.name ?? path} is linked to ${axis}, which is not in the axes.`
      : axis ? null : strategyNumberProblem(path, live.values[path]);
    if (e) out[path] = e;
  });
  return out;
};

/** `{axisName: string[]}`: the axes of the linked numbers: kind constant, Value, Min, Max and Step allowed for the number. */
export const numberAxisErrors = (draft) => {
  const live = liveNumbers(draft?.indicatorParams, draft?.rules);
  const out = {};
  Object.keys(live?.links || {}).forEach((path) => {
    const a = (draft.axes || []).find((x) => x.name === numberAxis(live, path));
    const s = indicatorParamOf(path);
    if (!a || !s) return;
    const e = [];
    if (s.flag) e.push(`${s.name}: choose Yes or No, it is not searched. Unlink it.`);
    if (a.kind !== 'CONST') e.push(`${s.name} takes one axis of kind constant, without a sign.`);
    // an axis with a missing number, Min > Max or no step is reported by the axes list itself
    const bad = [a.value, a.min, a.max].filter((v) => numOf(v) != null).map((v) => strategyNumberProblem(path, v)).find(Boolean);
    if (bad) e.push(bad);
    else if (s.whole && numOf(a.max) > numOf(a.min) && numOf(a.step) > 0 && !Number.isInteger(numOf(a.step))) e.push(`${s.name}: Step must be a whole number.`);
    if (e.length) out[a.name] = [...(out[a.name] || []), ...e];
  });
  return out;
};

/** The number a server error's path names (`indicatorParams.values.<path>` / `.links.<path>`), else null. */
export const numberOfPath = (path) => /^indicatorParams\.(?:values|links)\.(.+)$/.exec(path || '')?.[1] ?? null;

// ---- links to an axis ----

/** A new axis for a number: named after its label (`$MinAge`, a free name), constant, fixed at `value`. */
export const newNumberAxis = (axes, path, value) => {
  const s = indicatorParamOf(path);
  const base = `$${(s.name.match(/[A-Za-z0-9]+/g) || ['Number']).map((w) => w[0].toUpperCase() + w.slice(1)).join('')}`;
  const names = new Set((axes || []).map((a) => a.name));
  let name = base;
  for (let k = 2; names.has(name); k += 1) name = `${base}${k}`;
  return {
    name, kind: 'CONST', value, min: value, max: value, step: s.step,
    lo: Number.isFinite(s.min) && !s.minExclusive ? s.min : '', hi: Number.isFinite(s.max) ? s.max : '', note: s.label,
  };
};

/** The number a new axis starts at: the strategy's, else the one all its conditions have; null when they differ. */
export const numberToLink = (draft, path) => {
  const own = conditionNumbersOf(draft?.rules, path);
  return numbersAtAxes(draft?.indicatorParams, draft?.axes)[path] ?? (own.length === 1 ? own[0] : null);
};

/** The numbers after an axis got another name. */
export const renameNumberAxis = (numbers, from, to) => numbersOfAxis(numbers, from).reduce((n, p) => linkNumber(n, p, to), numbers);

/** The numbers without the links to `axis`; each stays at the value it had through the link. */
export const unlinkNumberAxis = (numbers, axis, axes) => {
  const at = numbersAtAxes(numbers, axes);
  return numbersOfAxis(numbers, axis).reduce((n, p) => setNumber(n, p, at[p]), numbers);
};

/**
 * After a rule edit: the number of an indicator no own rule reads any more is not sent, and the server would refuse its
 * axis as unused. So its link goes, with every axis nothing else uses. `otherUsage`: the uses by the rest of the draft.
 * @returns {{draft, note: string|null}}
 */
export const dropHiddenNumberLinks = (draft, otherUsage = {}) => {
  const numbers = draft?.indicatorParams;
  const hidden = Object.keys(numbers?.links || {}).filter((p) => !isRead(draft.rules, p));
  if (!hidden.length) return { draft, note: null };
  const at = numbersAtAxes(numbers, draft.axes);
  const next = hidden.reduce((n, p) => setNumber(n, p, at[p]), numbers);
  const names = [...new Set(hidden.map((p) => numberAxis(numbers, p)))];
  const still = numberAxisUsage(next);
  const gone = names.filter((n) => !otherUsage[n] && !still[n]);
  const what = hidden.map((p) => indicatorParamOf(p)?.name ?? p).join(' and ');
  return {
    draft: {
      ...draft,
      indicatorParams: next,
      axes: (draft.axes || []).filter((a) => !gone.includes(a.name)),
      constraints: (draft.constraints || []).filter((c) => !gone.includes(c.left) && !gone.includes(c.right)),
    },
    note: `${what} ${hidden.length > 1 ? 'are' : 'is'} no longer used, so the ${names.length > 1 ? 'links' : 'link'} to ${names.join(' and ')} `
      + `${names.length > 1 ? 'were' : 'was'} removed${gone.length ? `, and ${gone.join(' and ')} with ${names.length > 1 ? 'them' : 'it'}` : ''}.`,
  };
};

// ---- wire and comparison ----

/** The wire field of a draft, null when the strategy sets no number (then nothing is sent). */
export const toIndicatorParamsDTO = (numbers, rules, axes) => {
  const live = liveNumbers(numbers, rules);
  return live && { ...live, values: numbersAtAxes(live, axes) };
};

/**
 * The comparable part of a draft, null when there is none; a linked number is its axis. A number the server fills by itself
 * and all own conditions have anyway is left out: writing it out or clearing it is no change there, so Save would drop it.
 */
export const numbersSignature = (numbers, rules) => {
  const live = liveNumbers(numbers, rules);
  if (!live) return null;
  const implied = (p) => {
    const own = conditionNumbersOf(rules, p);
    return !numberAxis(live, p) && indicatorParamOf(p)?.filled && own.length === 1 && own[0] === Number(live.values[p]);
  };
  const paths = [...new Set([...Object.keys(live.values), ...Object.keys(live.links || {})])].sort().filter((p) => !implied(p));
  return paths.length ? paths.map((p) => [p, numberAxis(live, p) ?? Number(live.values[p])]) : null;
};

// ---- linked filters ----

/** The decided numbers `conditions` have differently: `[{path, v, own: number[]}]`. */
const differing = (conditions, decided) => Object.entries(decided || {}).map(([path, v]) => ({ path, v, own: numbersIn(conditions, path) }))
  .filter(({ v, own }) => own.length && !(own.length === 1 && own[0] === Number(v)));

/** The Link mode note of the import dialog; '' when the numbers agree or the strategy sets none. */
export const filterLinkNumbersNote = (draft, conditions) => {
  const rows = differing(conditions, decidedNumbers(draft));
  return rows.length ? `The linked conditions keep the filter's ${listText(rows.map((r) => r.own.map((x) => namedNumber(r.path, x)).join(' / ')))}. `
    + `This strategy's own rules use ${listText(rows.map((r) => namedNumber(r.path, r.v)))}.` : '';
};

/**
 * Filter conditions become the strategy's own ones (Copy, "Turn into editable conditions"): the strategy's numbers are
 * used for them too. A strategy that does not read the indicator yet takes the filter's (`filterNumbers`, the server's);
 * a number left from conditions it no longer has would change them, so it goes.
 * @returns {{note: string, numbers: Object|null}} numbers = the draft's `indicatorParams` afterwards
 */
export const filterCopyNumbers = (draft, conditions, filterNumbers = null) => {
  const paths = Object.values(OWNERS).flatMap((o) => Object.keys(o.fields)).filter((p) => numbersIn(conditions, p).length);
  const fresh = paths.filter((p) => !isRead(draft?.rules, p));
  const taken = fresh.filter((p) => numOf(filterNumbers?.values?.[p]) != null);
  const numbers = fresh.reduce((n, p) => setNumber(n, p, numOf(filterNumbers?.values?.[p])), draft?.indicatorParams ?? null);
  const rows = differing(conditions, decidedNumbers(draft));
  const note = [
    taken.length && `This strategy takes ${listText(taken.map((p) => namedNumber(p, filterNumbers.values[p])))} from the filter.`,
    rows.length && `The filter uses ${listText(rows.map((r) => r.own.map((x) => namedNumber(r.path, x)).join(' / ')))}, `
      + `this strategy ${listText(rows.map((r) => namedNumber(r.path, r.v)))}. The copied conditions will use the strategy's.`,
  ].filter(Boolean).join(' ');
  return { note, numbers };
};

/** The line of a linked filter whose conditions keep other numbers than the strategy sets; '' otherwise. */
export const linkedNumbersText = (rule, filterId, decided) => {
  const theirs = (rule?.conditions || []).filter((rc) => rc.fromFilter === filterId);
  const rows = differing(theirs, decided);
  if (!rows.length) return '';
  const say = (of) => rows.map((r) => `${indicatorParamOf(r.path)?.name ?? r.path} ${of(r)}`).join(', ');
  return `${say((r) => r.own.map((x) => numberText(r.path, x)).join(' / '))}, from the filter: linked conditions keep the filter's numbers. `
    + `This strategy's own rules: ${say((r) => numberText(r.path, r.v))}.`;
};
