// src/components/strategyConstructor/unpackNumbers.js
//
// Unpack: the indicator numbers (Coverage, …) of the two sides, as the server compared them. One number of a strategy
// is used by all its rules, so where the sides differ the server keeps both: each side's number goes into its own
// conditions. The dialog says so and offers one number for all instead. A number conditions do not have (the level
// zones) cannot be kept twice: the server's `choices` then name only the sides, the target's is the default. Names and units: the server's description. Pure.
import { indicatorParamOf, listText, namedNumber, numberText } from './indicatorParams';

const STATES = Object.freeze(['FROM_SOURCE', 'FROM_TARGET', 'SAME', 'OWN', 'CHOOSE']);
const KEEP_BOTH = 'OWN';
const CHOICES = Object.freeze([KEEP_BOTH, 'TARGET', 'SOURCE']); // the first possible one is the default
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

const sideOf = (x) => (x && typeof x === 'object' ? {
  value: isNum(x.value) ? x.value : null,
  axis: typeof x.axis === 'string' && x.axis ? x.axis : null,
  ownValues: (Array.isArray(x.ownValues) ? x.ownValues : []).filter(isNum),
} : null);

/** UnpackDTO.indicatorParams → `{path: {state, choices, target, source}}`; null on a server without them. */
export const normalizeUnpackNumbers = (d) => {
  const rows = Object.entries(d && typeof d === 'object' ? d : {}).filter(([, x]) => STATES.includes(x?.state));
  // a server without `choices`: all three
  const choicesOf = (x) => (Array.isArray(x.choices) ? CHOICES.filter((c) => x.choices.includes(c)) : CHOICES);
  return rows.length ? Object.fromEntries(rows.map(([path, x]) => [path, { state: x.state, choices: choicesOf(x), target: sideOf(x.target), source: sideOf(x.source) }])) : null;
};

const nameOf = (path) => indicatorParamOf(path)?.name ?? path;

/** The one number a side can give the whole strategy, null when its conditions have different ones. */
const oneNumber = (side) => side?.value ?? (side?.ownValues.length === 1 ? side.ownValues[0] : null);
/** The same of a number conditions do not have: a side that stores none has the default. */
const sideNumber = (path, side) => oneNumber(side) ?? indicatorParamOf(path)?.start ?? null;

/** The question of a number that cannot be kept twice: one side's number, the target's first. */
const oneSideQuestion = (path, { choices, target, source }, targetName, sourceName) => {
  const option = (key, side, sideName, whose) => (choices.includes(key) && sideNumber(path, side) != null ? [{
    key, text: `${numberText(path, sideNumber(path, side))} for all, as in «${sideName}»: ${whose} rules may then trade differently`,
  }] : []);
  return {
    path,
    name: nameOf(path),
    note: `${nameOf(path)} is one setting for the whole strategy, so both cannot be kept.`,
    options: [...option('TARGET', target, targetName, 'the added'), ...option('SOURCE', source, sourceName, 'your existing')],
  };
};

const axisText = (side) => (side.axis ? ` (${side.axis})` : '');
/** "90 % ($Coverage)", "80 % / 95 %" */
const sideText = (path, side) => (side?.value != null
  ? `${numberText(path, side.value)}${axisText(side)}`
  : (side?.ownValues || []).map((x) => numberText(path, x)).join(' / '));

/** The questions of the dialog: `[{path, name, note?, options: [{key, text, hint?}]}]`, the first option is what happens without a choice. */
export const unpackNumberQuestions = (states, targetName, sourceName) => Object.entries(states || {})
  .filter(([, x]) => x.state === 'CHOOSE').map(([path, x]) => {
    if (!x.choices.includes(KEEP_BOTH)) return oneSideQuestion(path, x, targetName, sourceName);
    const { target, source } = x;
    const name = nameOf(path);
    return {
      path,
      name,
      options: [
        {
          key: KEEP_BOTH,
          text: `Keep both: ${sideText(path, target)} for the rules of «${targetName}», ${sideText(path, source)} for the added rules`,
          hint: `Each number is written into its own rules' conditions, so it changes no results. The strategy itself then has no ${name} for all rules.`,
        },
        ...(oneNumber(target) == null ? [] : [{
          key: 'TARGET', text: `${numberText(path, oneNumber(target))} for all, as in «${targetName}»: the results of the added rules can change`,
        }]),
        ...(oneNumber(source) == null ? [] : [{
          key: 'SOURCE', text: `${numberText(path, oneNumber(source))} for all, as in «${sourceName}»: the results of your existing rules can change`,
        }]),
      ],
    };
  }).filter((q) => q.options.length);

/** The request part of the user's choices `{path: key}`, null when nothing but the default was picked. */
export const unpackNumbersRequest = (choices) => {
  const picked = Object.entries(choices || {}).filter(([, c]) => c === 'TARGET' || c === 'SOURCE');
  return picked.length ? Object.fromEntries(picked) : null;
};

/** " · Coverage 80 %, from the source"; '' when the source brings none. Of a folded group only the changed numbers. */
export const unpackNumbersFromSource = (states) => {
  const isDefault = (path, v) => { const s = indicatorParamOf(path); return !!s?.group && s.start === v; };
  const rows = Object.entries(states || {})
    .filter(([path, x]) => x.state === 'FROM_SOURCE' && x.source?.value != null && !isDefault(path, x.source.value));
  return rows.length ? ` · ${listText(rows.map(([path, x]) => `${namedNumber(path, x.source.value)}${axisText(x.source)}`))}, from the source` : '';
};

const keptBoth = (dto) => Object.entries(dto?.indicatorParams || {})
  .filter(([path, x]) => x.state === 'CHOOSE' && x.choices.includes(KEEP_BOTH) && dto.definition?.indicatorParams?.values?.[path] == null);

/** "Coverage 90 %": the numbers the unpack writes into the target's own conditions, '' when none. */
export const numbersIntoTarget = (dto) => listText(keptBoth(dto).filter(([, x]) => x.target?.value != null)
  .map(([path, x]) => `${nameOf(path)} ${numberText(path, x.target.value)}`));

/** The sentence of the status line after an unpack that kept both numbers, '' otherwise. */
export const keptBothText = (dto) => {
  const names = keptBoth(dto).map(([path]) => nameOf(path));
  return names.length ? ` Different ${listText(names)}: each side's numbers are in its own conditions.` : '';
};
