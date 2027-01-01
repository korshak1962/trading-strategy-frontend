// A draft that cannot be saved: a Helper draft without channel settings, the texts of the checks, the place of the
// first error for the "Not saved" line, and what the Helper is told about the errors.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CHANNEL_DEFAULTS, fromConstructedDTO, fromRuleConditionDTO, normalizeFilterConditions, toConstructedRequest,
} from '../../api/constructedApi';
import { fromFilterDTO, toFilterRequest } from '../../api/screenerApi';
import { helperDraftEditorState } from '../../helper/helperDraftEditor';
import { buildHelperContext, describeHelperContext, registerScreenContext, resetHelperContextStore, setHelperActiveTab } from '../../helper/helperContextStore';
import { definitionSignature, newDraft, validateDraft } from '../../components/strategyConstructor/constructedFormat';
import {
  atPart, draftProblems, notSavedText, problemSpot, sharedErrors, SHARED_ERROR_CHARS, SHARED_ERRORS_MAX,
} from '../../components/strategyConstructor/draftProblems';
import RuleEditor from '../../components/strategyConstructor/RuleEditor';

const metric = (name, min, max, over = {}) => ({ type: 'CHANNEL_METRIC', tf: 'RUN', level: 0, metric: name, min, max, ...over });
const HELPER = {
  draftId: 'd1', revision: 1, name: 'Channel dip',
  definition: {
    name: 'Channel dip',
    rules: [{ signalType: 'LongOpen', conditions: [{ condition: metric('POSITION', null, 0.33) }, { condition: metric('SLOPE_PCT_YEAR', 12, null) }] }],
    channelMinWidth: { unit: 'PCT', value: 5 }, channelConfirm: { bars: 7, widthAtr: 3 },
  },
};

describe('channel settings a Helper draft left out', () => {
  it('get the defaults: the draft is valid and the request is full', () => {
    const { draft } = helperDraftEditorState(HELPER);
    expect(validateDraft(draft)).toMatchObject({ ok: true });
    const sent = toConstructedRequest(draft).rules[0].conditions.map((c) => c.condition);
    expect(sent).toEqual([
      metric('POSITION', null, 0.33, { channel: { ...CHANNEL_DEFAULTS } }), metric('SLOPE_PCT_YEAR', 12, null, { channel: { ...CHANNEL_DEFAULTS } }),
    ]);
  });

  it('also inside an event, and one by one', () => {
    const within = { type: 'WITHIN', tf: 'RUN', bars: 3, of: metric('EXISTS', 1, null) };
    expect(fromRuleConditionDTO({ condition: within }).condition.of.channel).toEqual(CHANNEL_DEFAULTS);
    expect(fromRuleConditionDTO({ condition: metric('EXISTS', 1, null, { channel: { coveragePct: 0.8 } }) }).condition.channel)
      .toEqual({ ...CHANNEL_DEFAULTS, coveragePct: 0.8 });
  });

  it('a linked condition too; a complete snapshot and a screener filter stay as they are', () => {
    const c = metric('POSITION', 0, 1, { tf: 'DAY' });
    expect(toFilterRequest(fromFilterDTO({ name: 'F', conditions: [c] }, {})).conditions).toEqual([c]);
    expect(fromRuleConditionDTO({ id: 1, condition: c, fromFilter: 5 }).condition.channel).toEqual(CHANNEL_DEFAULTS);
    const channel = { coveragePct: 0.9, minBars: 8, minWidthPct: 0, minAgeBars: 0, minWidthAtr: 7, confirmBars: 7, confirmWidthAtr: 3 };
    const wire = { id: 1, signalType: 'LongOpen', note: null, filterLinks: [{ filterId: 5, version: 2, name: 'F' }],
      conditions: [{ id: 1, condition: { ...c, channel }, fromFilter: 5 }] };
    const sent = toConstructedRequest(fromConstructedDTO({ ...HELPER.definition, id: 3, version: 1, rules: [wire] })).rules[0].conditions[0];
    expect(JSON.stringify(sent.condition.channel)).toBe(JSON.stringify(channel));
    const answer = { filter: { id: 5, name: 'F', version: 2 }, conditions: [{ condition: c }] };
    ['LINK', 'COPY'].forEach((mode) => (
      expect(normalizeFilterConditions({ ...answer, mode }).conditions[0].condition.channel).toEqual(CHANNEL_DEFAULTS)));
  });

  it('a saved strategy opens unchanged', () => {
    const wire = { ...HELPER.definition, id: 3, version: 1, rules: [{ id: 1, signalType: 'LongOpen', note: null, conditions: [
      { id: 1, condition: metric('POSITION', null, 0.33, { channel: { coveragePct: 0.9, minBars: 8, minWidthPct: 0.1, minAgeBars: 2 } }) }] }] };
    const saved = fromConstructedDTO(wire);
    expect(toConstructedRequest(saved).rules).toEqual(wire.rules);
    expect(definitionSignature({ ...saved })).toBe(definitionSignature(fromConstructedDTO(wire)));
  });
});

// ---- the errors in words ----

const FULL = { ...CHANNEL_DEFAULTS };
const row = (condition, over = {}) => ({ id: null, condition, links: {}, ...over });
const rule = (conditions, over = {}) => ({ id: null, signalType: 'LongOpen', note: '', conditions, ...over });
const good = row(metric('POSITION', 0, '', { channel: FULL }));
const bad = (over) => row(metric('POSITION', 0, '', { channel: { ...FULL, ...over } }));
const axis = (name, over = {}) => ({ name, kind: 'CONST', value: 1, min: 1, max: 1, step: 1, lo: '', hi: '', note: '', ...over });
const draftOf = (rules, over = {}) => ({ ...newDraft(), name: 'T', channelMinWidth: { unit: 'PCT', value: 5 }, channelConfirm: null, rules, ...over });
const problemsOf = (d) => draftProblems(d, validateDraft(d));

describe('texts of the checks', () => {
  it('channel settings: the box names and units', () => {
    const d = draftOf([rule([bad({ coveragePct: '', minBars: 1, minWidthPct: 1, minAgeBars: 501 })])]);
    expect(validateDraft(d).rules[0].conditions[0]).toEqual([
      'Coverage, % of bars inside must be above 50 and at most 100',
      'Min channel length, bars must be a whole number from 2 to 1000',
      'Min width, % of price must be from 0 to below 100',
      'Min age, bars must be a whole number from 0 to 500',
    ]);
  });

  it('a place inside a condition, never a path', () => {
    expect(atPart('right.a.levels.maxDwellBars', 'must be 1')).toBe('Right value, event, Max bars in zone after touch must be 1');
    expect(atPart('margin.of', 'x')).toBe('Margin: x');
    expect(atPart('', 'unknown operator')).toBe('Unknown operator');
    const d = draftOf([rule([row({ type: 'WITHIN', tf: 'RUN', bars: 0, of: bad({ coveragePct: 2 }).condition })])]);
    const texts = validateDraft(d).rules[0].conditions[0];
    expect(texts).toEqual(['Within the last must be a whole number from 1 to 250', 'Event: Coverage, % of bars inside must be above 50 and at most 100']);
    const linked = draftOf([rule([{ ...good, links: { min: [{ sign: 1, axis: '$Len' }] } }])], { axes: [axis('$Len', { kind: 'LENGTH' })] });
    expect(validateDraft(linked).rules[0].conditions[0]).toEqual(['Min takes an axis of kind constant; $Len is a length']);
  });

  it('a wrong setting still opens its block in the rule', () => {
    const r = rule([good, bad({ coveragePct: '' })]);
    const errors = validateDraft(draftOf([r])).rules[0];
    expect(errors.paths).toEqual([[], ['channel.coveragePct']]);
    const html = (e) => renderToStaticMarkup(createElement(RuleEditor, {
      rule: r, index: 0, count: 1, onChange: () => {}, onRemove: () => {}, onMove: () => {}, stats: null, errors: e, disabled: false,
      signalTypes: ['LongOpen'], maxConditions: 10, evalTf: 'DAY',
    }));
    expect(html(errors).match(/data-testid="channel-coveragePct"/g)).toHaveLength(1);
    expect(html(null)).not.toContain('channel-coveragePct');
    expect(html(errors)).toContain('data-condition-row="1"');
  });

  it('wrong bounds mark Min and Max, only while the errors are shown', () => {
    const marked = (min, max, shown = true, axes = [], links = {}) => {
      const r = rule([row(metric('POSITION', min, max, { channel: FULL }), { links })]);
      return (renderToStaticMarkup(createElement(RuleEditor, {
        rule: r, index: 0, count: 1, onChange: () => {}, onRemove: () => {}, onMove: () => {}, stats: null, disabled: false, axes,
        errors: shown ? validateDraft(draftOf([r], { axes })).rules[0] : null, signalTypes: ['LongOpen'], maxConditions: 10, evalTf: 'DAY',
      })).match(/<input[^>]*data-testid="channel-(min|max)"[^>]*>/g) || []).filter((x) => x.includes('aria-invalid="true"')).length;
    };
    expect([marked('', ''), marked(2, 1), marked('', '', false), marked(0, ''), marked(0, 1)]).toEqual([2, 2, 0, 0, 0]);
    expect(marked(0, 0, true, [axis('$A')], { min: [{ sign: 1, axis: '$A' }] })).toBe(1); // the linked Min is a chip
  });
});

describe('the first error beside Save', () => {
  const first = (d) => notSavedText(problemsOf(d)[0]);

  it('names the rule and the condition, top to bottom', () => {
    expect(problemsOf(draftOf([rule([good])]))).toEqual([]);
    expect(first(draftOf([rule([bad({ minBars: 1 })])]))).toBe('Not saved: fix rule 1, condition 1');
    expect(first(draftOf([rule([good]), rule([], { id: 7 })]))).toBe('Not saved: fix rule 2 (R7)');
    const linked = rule([row(bad({ minBars: 1 }).condition, { fromFilter: 5 }), bad({ minBars: 1 })], { filterLinks: [{ filterId: 5, version: 2, name: 'X' }] });
    const list = problemsOf(draftOf([linked]));
    expect(list.map(notSavedText)).toEqual(['Not saved: fix rule 1, filter «X» v2', 'Not saved: fix rule 1, condition 1']);
    expect(list.map((p) => problemSpot(p, draftOf([linked])).inner)).toEqual(['[data-filter-id="5"]', '[data-condition-row="0"]']);
  });

  it('general errors, axes and constraints', () => {
    expect(first(draftOf([], { name: '' }))).toBe('Not saved: Name is required');
    expect(first(draftOf([]))).toBe('Not saved: Add at least one rule');
    expect(first(draftOf([rule([bad({ minBars: 1 })])], { channelMinWidth: { unit: 'PCT', value: '' } }))).toBe('Not saved: fix Min channel width');
    expect(first(draftOf([rule([good])], { axes: [axis('$Gap')] }))).toBe('Not saved: fix axis $Gap');
    const links = { min: [{ sign: 1, axis: '$A' }], max: [{ sign: 1, axis: '$B' }] };
    const d = draftOf([rule([row(metric('POSITION', 1, 1, { channel: FULL }), { links })])],
      { axes: [axis('$A'), axis('$B')], constraints: [{ left: '$A', op: 'LT', right: '$B' }] });
    expect(first(d)).toBe('Not saved: fix axis constraint 1');
    expect(problemSpot(problemsOf(d)[0], d)).toEqual({ all: '[data-testid="constraint-row"]', index: 0 });
  });
});

describe('what the Helper is told', () => {
  it('a few errors with their places, capped, under a readable label', () => {
    expect(sharedErrors([])).toBeNull();
    const problems = problemsOf(draftOf([rule([bad({ coveragePct: '', minBars: 1, minAgeBars: -1 }), bad({ coveragePct: '', minBars: 1, minAgeBars: -1 })])]));
    const shared = sharedErrors(problems);
    expect(shared).toHaveLength(SHARED_ERRORS_MAX + 1);
    expect(shared[0]).toBe('Rule 1, condition 1: Coverage, % of bars inside must be above 50 and at most 100');
    expect(shared.at(-1)).toBe('and 1 more');
    expect(sharedErrors([{ kind: 'name', place: null, text: 'x'.repeat(500) }])[0]).toHaveLength(SHARED_ERROR_CHARS);
    resetHelperContextStore();
    setHelperActiveTab('constructor');
    registerScreenContext('constructor', () => ({ view: 'editor', validationErrors: shared.slice(0, 2) }));
    const ctx = buildHelperContext({ route: '#/constructor' });
    expect(ctx.view.constructor.validationErrors).toEqual(shared.slice(0, 2));
    expect(describeHelperContext(ctx)).toContainEqual({ label: 'Errors shown', value: shared.slice(0, 2).join(' | ') });
    resetHelperContextStore();
  });
});
