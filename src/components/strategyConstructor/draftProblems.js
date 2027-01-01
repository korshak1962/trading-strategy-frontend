// src/components/strategyConstructor/draftProblems.js
//
// The errors of a draft (validateDraft) in the words of the screen: the place inside a condition ("right value, event,
// Max bars in zone after touch"), the place in the draft ("rule 1, condition 2"), the list of all errors from the top of the
// editor down (the "Not saved" line beside Save, the Helper's screen info) and the way to the field. Pure but for
// focusDraftProblem. Imports from constructedFormat's side only what does not read it at load time.
import { isLinkedCondition } from '../../api/constructedApi';
import { LEVELS_PARAM_TEXTS } from '../../api/editorTexts';
import { numberParamByName } from '../../api/indicatorCatalog';
import { CONFIRM_TEXTS } from './channelConfirm';
import { filterLabel, ownConditionIndexes } from './filterLinkFormat';
import { indicatorParamOf } from './indicatorParams';
import { numberFieldId } from './strategyNumbers';

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- inside a condition ----

/** The parts of a condition's path by their names on the screen. */
const PART_WORDS = Object.freeze({
  left: 'left value', right: 'right value', x: 'Value X', a: 'event', of: 'event', margin: 'margin', levels: 'Levels',
  strength: 'Min strength', bars: 'Within the last', tolerancePct: 'Tolerance %', lag: 'Skip last bars', offset: 'Bars back',
  tf: 'Timeframe', atrTf: 'ATR timeframe', output: 'Output', n: 'Length', k: 'Multiple k', const: 'Value', min: 'Min', max: 'Max',
});

/** `right.a.levels.maxDwellBars` → "right value, event, Max bars in zone after touch"; '' for the condition itself. */
export const partText = (path) => {
  const parts = String(path || '').split('.').filter(Boolean);
  return parts.map((p, i) => {
    if (p === 'levels' && i < parts.length - 1) return null; // the field's own name says it
    if (p === 'of' && parts[i - 1] === 'margin') return null; // the margin's indicator
    if (parts[i - 1] === 'levels') return LEVELS_PARAM_TEXTS[p]?.label || p;
    return PART_WORDS[p] || numberParamByName(p)?.label || p;
  }).filter(Boolean).join(', ');
};

/** An error text with its place: "Right value, Skip last bars must be …", "Event: unknown Levels event". */
export const atPart = (path, text) => {
  const part = partText(path);
  if (!part) return capital(text);
  return capital(/^(must|is|takes) /.test(text) ? `${part} ${text}` : `${part}: ${text}`);
};

// ---- in the draft ----

/** "rule 1", with the permanent id when it is another number: "rule 1 (R3)". */
export const rulePlace = (rules, ruleIndex) => {
  const id = rules?.[ruleIndex]?.id;
  return `rule ${ruleIndex + 1}${id != null && id !== ruleIndex + 1 ? ` (R${id})` : ''}`;
};

/** "rule 1, condition 2" as the rows are numbered; a condition of a linked filter: "rule 1, filter «X» v2". */
export const conditionPlace = (rules, ruleIndex, condIndex) => {
  const rule = rules?.[ruleIndex];
  const c = rule?.conditions?.[condIndex];
  const head = rulePlace(rules, ruleIndex);
  if (!isLinkedCondition(c)) return `${head}, condition ${ownConditionIndexes(rule).indexOf(condIndex) + 1}`;
  const link = (rule.filterLinks || []).find((l) => l.filterId === c.fromFilter);
  return `${head}, filter ${filterLabel(link?.name, link?.version)}`;
};

const fieldPlace = (p) => {
  if (p.kind === 'minWidth') return 'Min channel width';
  if (p.kind === 'confirm') return p.field === 'bars' ? CONFIRM_TEXTS.barsLabel : CONFIRM_TEXTS.widthLabel;
  return p.kind === 'number' ? indicatorParamOf(p.field)?.name ?? p.field : null;
};

/** The order of the editor, top to bottom; the rules, axes and constraints themselves follow their counts. */
const GENERAL_ORDER = ['name', 'minWidth', 'confirm', 'number', 'rules', 'axes', 'constraints'];

/**
 * Every error of `validation` (validateDraft of this draft) from the top of the editor down:
 * `[{kind, field? / ruleIndex, condIndex / index, place, text}]`; `place` null = the text says it itself.
 */
export const draftProblems = (draft, validation) => {
  if (!validation || validation.ok) return [];
  const rules = draft?.rules || [];
  const rank = (p) => GENERAL_ORDER.indexOf(p.kind);
  const general = (validation.generalProblems || []).map((p) => ({ ...p, place: fieldPlace(p) })).sort((a, b) => rank(a) - rank(b));
  const ruleItems = (validation.rules || []).flatMap((r, ruleIndex) => [
    ...r.conditions.flatMap((errs, condIndex) => errs.map((text) => (
      { kind: 'rule', ruleIndex, condIndex, place: conditionPlace(rules, ruleIndex, condIndex), text }))),
    ...r.general.map((text) => ({ kind: 'rule', ruleIndex, condIndex: null, place: rulePlace(rules, ruleIndex), text })),
  ]);
  const axisItems = (validation.axes || []).flatMap((errs, index) => errs.map((text) => (
    { kind: 'axis', index, place: `axis ${draft.axes?.[index]?.name || index + 1}`, text })));
  const constraintItems = (validation.constraints || []).flatMap((errs, index) => errs.map((text) => (
    { kind: 'constraint', index, place: `axis constraint ${index + 1}`, text })));
  const isBefore = (kind) => (p) => rank(p) <= GENERAL_ORDER.indexOf(kind);
  const isOf = (kind) => (p) => p.kind === kind;
  return [
    ...general.filter(isBefore('rules')), ...ruleItems, ...general.filter(isOf('axes')), ...axisItems,
    ...general.filter(isOf('constraints')), ...constraintItems,
  ];
};

/** The line beside Save: "Not saved: fix rule 1, condition 1" / "Not saved: Name is required". */
export const notSavedText = (problem) => `Not saved: ${problem.place ? `fix ${problem.place}` : problem.text}`;

/** How many errors the Helper is told about, and how long each may be. */
export const SHARED_ERRORS_MAX = 5;
export const SHARED_ERROR_CHARS = 200;

/** The errors as the Helper reads them: "Rule 1, condition 1: Coverage, % of bars inside must be …"; null without errors. */
export const sharedErrors = (problems) => {
  if (!problems.length) return null;
  const line = ({ kind, place, text }) => {
    const s = place && !['minWidth', 'confirm', 'number'].includes(kind) ? `${capital(place)}: ${text}` : text;
    return s.length > SHARED_ERROR_CHARS ? `${s.slice(0, SHARED_ERROR_CHARS - 1)}…` : s;
  };
  const rest = problems.length - SHARED_ERRORS_MAX;
  return [...problems.slice(0, SHARED_ERRORS_MAX).map(line), ...(rest > 0 ? [`and ${rest} more`] : [])];
};

// ---- the way to the place ----

const byTestId = (id) => `[data-testid="${id}"]`;

/** Where an error is in the editor: `{all, index, inner?}` = the index-th element of a selector, then a part of it. */
export const problemSpot = (p, draft) => {
  const one = (all) => ({ all, index: 0 });
  if (p.kind === 'name') return one('#cs-name');
  // a linked number has no input: its chip, else the whole setting
  if (p.kind === 'minWidth') return one([`cmw-${p.field}`, `cmw-${p.field}-linked`].map(byTestId).join(', '));
  if (p.kind === 'confirm') return one([`confirm-${p.field}`, `confirm-${p.field}-linked`].map(byTestId).join(', '));
  if (p.kind === 'number') return one(`#${numberFieldId(p.field)}`);
  if (p.kind === 'rules') return one(byTestId('constructed-rule-actions'));
  if (p.kind === 'axes') return one(byTestId('constructed-axes'));
  if (p.kind === 'constraints') return one(byTestId('axis-constraints'));
  if (p.kind === 'axis') return { all: byTestId('axis-row'), index: p.index };
  if (p.kind === 'constraint') return { all: byTestId('constraint-row'), index: p.index };
  const spot = { all: byTestId('constructor-rule'), index: p.ruleIndex };
  if (p.condIndex == null) return spot;
  const rule = draft.rules[p.ruleIndex];
  const c = rule.conditions[p.condIndex];
  return { ...spot, inner: isLinkedCondition(c)
    ? `[data-filter-id="${c.fromFilter}"]` : `[data-condition-row="${ownConditionIndexes(rule).indexOf(p.condIndex)}"]` };
};

/** Scrolls an element to the middle of the screen, smoothly unless the user asked for less motion. */
export const scrollToCenter = (el) => {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  el?.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
};

const FIELDS = 'input:not([disabled]), select:not([disabled])';

/** Goes to the place of an error inside the editor `root` and focuses its wrong field, else its first one. */
export const focusDraftProblem = (root, problem, draft) => {
  const { all, index, inner } = problemSpot(problem, draft);
  const outer = root?.querySelectorAll(all)[index];
  const el = (inner && outer?.querySelector(inner)) || outer;
  if (!el) return;
  const field = el.matches(FIELDS) ? el
    : el.querySelector('[data-server-error="true"] input:not([disabled]), input[aria-invalid="true"]') || el.querySelector(FIELDS) || el.querySelector('button:not([disabled])');
  scrollToCenter(field && inner ? field : el);
  field?.focus({ preventScroll: true });
};
