// The strategy's own indicator numbers in the editor (`indicatorParams`): stored only when set, grey at the conditions,
// the filter's numbers kept at linked ones.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromConstructedDTO, toConstructedRequest, toDefinitionRequest } from '../../api/constructedApi';
import ChannelDetectorBlock from '../../components/strategyConstructor/ChannelDetectorBlock';
import { ChannelMinWidthContext } from '../../components/strategyConstructor/ChannelMinWidthContext';
import StrategyResults from '../../components/StrategyResults';
import { axisUsage, definitionSignature, validateDraft } from '../../components/strategyConstructor/constructedFormat';
import { linkNumber, rememberIndicatorTree, setNumber } from '../../components/strategyConstructor/indicatorParams';
import { rangeContext, rangeProblem } from '../../components/strategyConstructor/runRanges';
import StrategyNumbersField from '../../components/strategyConstructor/StrategyNumbersField';
import {
  decidedNumbers, dropHiddenNumberLinks, linkedNumbersText, newNumberAxis, numberOfPath, numberToLink,
} from '../../components/strategyConstructor/strategyNumbers';
import { displayOpts, ruleText } from '../../utils/displayLabels';

// the stored versions come by an effect, which a static render does not run
const versions = vi.hoisted(() => ({ current: {} }));
vi.mock('../../components/strategyConstructor/useConstructedVersions', () => ({ default: () => versions.current }));

const COVERAGE = 'CHANNEL.coverage';
const AGE = 'CHANNEL.minAge';
const SIZE = 'NEW.part.size'; // an indicator this code does not know
const spec = (path, label, over = {}) => ({ path, label, help: `Help of ${label}.`, unit: 'BARS', whole: true, min: 0, max: 500, step: 5, scope: 'STRATEGY', ...over });
const TREE = [
  { name: 'CHANNEL', params: [
    spec(COVERAGE, 'Coverage, %', { unit: 'PERCENT', whole: false, min: 50, minExclusive: true, max: 100, step: 1, cost: 'WHOLE' }), spec(AGE, 'Min age, bars')] },
  { name: 'NEW', params: [spec(SIZE, 'Size, bars')] },
];
const condition = (id, coveragePct, over = {}) => ({
  id, condition: { type: 'CHANNEL_METRIC', tf: 'RUN', level: 0, metric: 'POSITION', max: 0.2, channel: { coveragePct, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 } }, ...over,
});
const dto = (conditions, over = {}) => fromConstructedDTO({
  id: 7, version: 2, name: 'S', channelMinWidth: { unit: 'PCT', value: 5 }, channelConfirm: { bars: 7, widthAtr: 3 },
  rules: [{ id: 1, signalType: 'LongOpen', conditions }], ...over,
});
const linkedTo = (path, value, axis) => ({
  indicatorParams: { values: { [path]: value }, links: { [path]: { terms: [{ sign: 1, axis }] } } },
  axes: [{ name: axis, kind: 'CONST', value, min: value, max: value, step: 1 }],
});
const fields = (draft) => renderToStaticMarkup(createElement(StrategyNumbersField, { draft, onChange: () => {}, onLink: () => {}, onCreateAxis: () => null }));

beforeEach(() => rememberIndicatorTree({ indicatorTree: TREE }));

describe('the strategy\'s indicator numbers', () => {
  it('a strategy without them: opened and saved, nothing is added; different numbers stay', () => {
    const saved = dto([condition(1, 0.8), condition(2, 0.95)]);
    const body = toConstructedRequest({ ...saved }, saved);
    expect(body).not.toHaveProperty('indicatorParams');
    expect(body.rules[0].conditions.map((c) => c.condition.channel.coveragePct)).toEqual([0.8, 0.95]);
    const h = fields(saved);
    expect(h).toContain('80 % and 95 %, set in each condition.');
    expect(h).toContain('0 bars, from the conditions.');
    expect(numberToLink(saved, COVERAGE)).toBeNull();
  });

  it('set: sent, a change; cleared: `{}` for a stored one, back to no change for a new one', () => {
    const saved = dto([condition(1, 0.95)]);
    const set = { ...saved, indicatorParams: setNumber(null, COVERAGE, 90) };
    expect(toDefinitionRequest(set).indicatorParams).toEqual({ values: { [COVERAGE]: 90 } });
    expect(definitionSignature(set)).not.toBe(definitionSignature(saved));
    const cleared = { ...set, indicatorParams: setNumber(set.indicatorParams, COVERAGE, null) };
    expect(definitionSignature(cleared)).toBe(definitionSignature(saved));
    const stored = dto([condition(1, 0.95)], { indicatorParams: { values: { [COVERAGE]: 90 } } });
    expect(toConstructedRequest({ ...cleared }, stored).indicatorParams).toEqual({});
  });

  it('a number all conditions have anyway is no change, set or cleared, as on the server; Min age, a link and another number are', () => {
    rememberIndicatorTree({ indicatorTree: [{ name: 'CHANNEL', params: TREE[0].params.map((p) => ({ ...p, optional: p.path === AGE })) }] });
    const sig = (conditions, over) => definitionSignature(dto(conditions, over));
    const same = [condition(1, 0.95), condition(2, 0.95), condition(3, 0.8, { fromFilter: 4 })];
    const at = (path, x) => ({ indicatorParams: { values: { [path]: x } } });
    expect(sig(same, at(COVERAGE, 95))).toBe(sig(same));
    expect(sig(same, at(COVERAGE, 90))).not.toBe(sig(same));
    expect(sig(same, at(AGE, 0))).not.toBe(sig(same));
    const mixed = [condition(1, 0.95), condition(2, 0.8)];
    expect(sig(mixed, at(COVERAGE, 95))).not.toBe(sig(mixed));
    const linked = linkedTo(COVERAGE, 95, '$Coverage');
    expect(sig(same, linked)).not.toBe(sig(same, { axes: linked.axes }));
  });

  it('wrong numbers: at the field and before Save; a server error finds its field', () => {
    const v = validateDraft({ ...dto([condition(1, 0.95)]), indicatorParams: { values: { [COVERAGE]: 40 } } });
    expect(v.ok).toBe(false);
    expect(v.indicatorParams[COVERAGE]).toBe('Coverage must be above 50 and at most 100 %.');
    expect([numberOfPath(`indicatorParams.values.${COVERAGE}`), numberOfPath(`indicatorParams.links.${AGE}`), numberOfPath('R1.C1')]).toEqual([COVERAGE, AGE, null]);
  });

  it('linked: the axis gives the number, is used, checked and removed with the last channel condition', () => {
    const base = dto([condition(1, 0.9)]);
    const axis = newNumberAxis([], AGE, 30);
    expect(axis).toMatchObject({ name: '$MinAge', kind: 'CONST', value: 30, min: 30, max: 30, step: 5, lo: 0, hi: 500 });
    const d = { ...base, axes: [{ ...axis, value: 40 }], indicatorParams: linkNumber(null, AGE, axis.name) };
    expect(toDefinitionRequest(d).indicatorParams).toEqual({ values: { [AGE]: 40 }, links: { [AGE]: { terms: [{ sign: 1, axis: '$MinAge' }] } } });
    expect(axisUsage(d.rules, null, null, d.indicatorParams)).toEqual({ $MinAge: 1 });
    expect(validateDraft({ ...d, axes: [{ ...axis, max: 900 }] }).axes[0].join()).toContain('Min age must be a whole number from 0 to 500 bars.');
    const gone = dropHiddenNumberLinks({ ...d, rules: [] });
    expect([gone.draft.axes, gone.draft.indicatorParams]).toEqual([[], { values: { [AGE]: 40 } }]);
  });

  it('Optimize checks the limits of an axis that sets such a number', () => {
    const d = dto([condition(1, 0.95)], linkedTo(COVERAGE, 90, '$Coverage'));
    expect(rangeProblem(rangeContext(d, null), {}, '$Coverage', { value: 90, min: 40, max: 90, step: 1 })).toContain('Coverage must be above 50');
  });

  it('a condition shows the strategy\'s number grey, its text does not name its own; a filter value does not', () => {
    const d = { ...dto([condition(1, 0.8)]), indicatorParams: { values: { [COVERAGE]: 90 } } };
    const numbers = decidedNumbers(d);
    const block = (inFilter) => renderToStaticMarkup(createElement(ChannelMinWidthContext.Provider, { value: { numbers } },
      createElement(ChannelDetectorBlock, { channel: d.rules[0].conditions[0].condition.channel, onChange: () => {}, errorOpen: true, inFilter })));
    expect(block(false)).toContain('Coverage 90 % (strategy)');
    expect(block(false)).toContain('set by the strategy');
    expect(block(true)).not.toContain('set by the strategy');
    expect(ruleText(d.rules[0], [], displayOpts(d.rules))).toContain('coverage 80 %');
    expect(ruleText(d.rules[0], [], displayOpts(d.rules, [], undefined, { strategyKeys: ['coveragePct'] }))).not.toContain('coverage');
  });

  it('linked filter conditions keep the filter\'s numbers and say so', () => {
    const rules = [{ id: 1, signalType: 'LongOpen', filterLinks: [{ filterId: 3, version: 1, name: 'F' }], conditions: [condition(1, 0.8, { fromFilter: 3 })] }];
    expect(linkedNumbersText(rules[0], 3, { [COVERAGE]: 90 }))
      .toBe('Coverage 80 %, from the filter: linked conditions keep the filter\'s numbers. This strategy\'s own rules: Coverage 90 %.');
    expect(linkedNumbersText(rules[0], 3, { [COVERAGE]: 80 })).toBe('');
    expect(ruleText(rules[0], [], displayOpts(rules, [], undefined, { strategyKeys: ['coveragePct'] }))).toContain('coverage 80 %');
    // only linked reads: the strategy's number changes nothing, so it is neither shown nor sent
    const d = { rules, axes: [], indicatorParams: { values: { [COVERAGE]: 90 } } };
    expect([fields(d), decidedNumbers(d), toDefinitionRequest(d).indicatorParams]).toEqual(['', {}, undefined]);
  });

  it('a new indicator of the description needs no form code', () => {
    const d = { ...dto([condition(1, 0.95)]), indicatorParams: { values: { [SIZE]: 3 } } };
    expect(fields(d)).toContain('aria-label="Size, bars"');
    expect(toDefinitionRequest(d).indicatorParams).toEqual({ values: { [SIZE]: 3 } });
  });
});

describe('Best Parameters: the note about a searched number', () => {
  const KEY = 'Constructed:7@2';
  const html = (paramName, param) => renderToStaticMarkup(createElement(StrategyResults, {
    mode: 'optimize', fileContext: {}, results: { paramsDTO: [{ strategy: KEY, paramName, value: 90 }] },
    constructed: { config: { strategyNameToParams: { [KEY]: { [paramName]: param } } } },
  }));
  it('names the number of a linked axis; not a fixed or another axis', () => {
    versions.current = { [KEY]: dto([condition(1, 0.95)], linkedTo(COVERAGE, 90, '$Coverage')) };
    const range = { value: 90, min: 80, max: 95, step: 5, optimize: true };
    expect(html('$Coverage', range)).toMatch(/indicator-searched-note">Coverage was searched\./);
    expect(html('$Coverage', { ...range, min: 90, max: 90 })).not.toContain('indicator-searched-note');
    expect(html('$Other', range)).not.toContain('indicator-searched-note');
  });
});
