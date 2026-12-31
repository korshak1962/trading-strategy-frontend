// src/components/strategyConstructor/unpackNumbers.js
//
// Unpack: the indicator numbers (Coverage, …) of the two sides, as the server compared them. One number of a strategy
// is used by all its rules, so where the sides differ the server keeps both: each side's number goes into its own
// conditions. The dialog says so and offers one number for all instead. Names and units: the server's description. Pure.
import { indicatorParamOf, listText, numberText } from './indicatorParams';

const STATES = Object.freeze(['FROM_SOURCE', 'FROM_TARGET', 'SAME', 'OWN', 'CHOOSE']);
export const KEEP_BOTH = 'OWN';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

const sideOf = (x) => (x && typeof x === 'object' ? {
  value: isNum(x.value) ? x.value : null,
  axis: typeof x.axis === 'string' && x.axis ? x.axis : null,
  ownValues: (Array.isArray(x.ownValues) ? x.ownValues : []).filter(isNum),
} : null);

/** UnpackDTO.indicatorParams → `{path: {state, target, source}}`; null on a server without them. */
export const normalizeUnpackNumbers = (d) => {
  const rows = Object.entries(d && typeof d === 'object' ? d : {}).filter(([, x]) => STATES.includes(x?.state));
  return rows.length ? Object.fromEntries(rows.map(([path, x]) => [path, { state: x.state, target: sideOf(x.target), source: sideOf(x.source) }])) : null;
};

const nameOf = (path) => indicatorParamOf(path)?.name ?? path;

/** The one number a side can give the whole strategy, null when its conditions have different ones. */
const oneNumber = (side) => side?.value ?? (side?.ownValues.length === 1 ? side.ownValues[0] : null);

/** "90 % ($Coverage)", "80 % / 95 %" */
const sideText = (path, side) => (side?.value != null
  ? `${numberText(path, side.value)}${side.axis ? ` (${side.axis})` : ''}`
  : (side?.ownValues || []).map((x) => numberText(path, x)).join(' / '));

/** The questions of the dialog: `[{path, name, options: [{key, text, hint?}]}]`, the first option is what happens without a choice. */
export const unpackNumberQuestions = (states, targetName, sourceName) => Object.entries(states || {})
  .filter(([, x]) => x.state === 'CHOOSE').map(([path, { target, source }]) => {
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
  });

/** The request part of the user's choices `{path: key}`, null when both numbers are kept everywhere. */
export const unpackNumbersRequest = (choices) => {
  const picked = Object.entries(choices || {}).filter(([, c]) => c === 'TARGET' || c === 'SOURCE');
  return picked.length ? Object.fromEntries(picked) : null;
};

/** " · Coverage 80 %, from the source"; '' when the source brings none. */
export const unpackNumbersFromSource = (states) => {
  const rows = Object.entries(states || {}).filter(([, x]) => x.state === 'FROM_SOURCE' && x.source?.value != null);
  return rows.length ? ` · ${listText(rows.map(([path, x]) => `${nameOf(path)} ${sideText(path, x.source)}`))}, from the source` : '';
};

const keptBoth = (dto) => Object.entries(dto?.indicatorParams || {})
  .filter(([path, x]) => x.state === 'CHOOSE' && dto.definition?.indicatorParams?.values?.[path] == null);

/** "Coverage 90 %": the numbers the unpack writes into the target's own conditions, '' when none. */
export const numbersIntoTarget = (dto) => listText(keptBoth(dto).filter(([, x]) => x.target?.value != null)
  .map(([path, x]) => `${nameOf(path)} ${numberText(path, x.target.value)}`));

/** The sentence of the status line after an unpack that kept both numbers, '' otherwise. */
export const keptBothText = (dto) => {
  const names = keptBoth(dto).map(([path]) => nameOf(path));
  return names.length ? ` Different ${listText(names)}: each side's numbers are in its own conditions.` : '';
};
