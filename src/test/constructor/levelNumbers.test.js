// The numbers of the level zones: one set per strategy, no condition has them, folded under a title, a Yes / No switch.
// TREE is the description expected from the server.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromConstructedDTO, normalizeUnpack, toDefinitionRequest } from '../../api/constructedApi';
import StrategyConfig from '../../components/StrategyConfig';
import { ChannelMinWidthContext } from '../../components/strategyConstructor/ChannelMinWidthContext';
import { definitionSignature } from '../../components/strategyConstructor/constructedFormat';
import { commitIndicatorParam, flagText, indicatorParamProblem, rememberIndicatorTree } from '../../components/strategyConstructor/indicatorParams';
import LevelsSpecEditor from '../../components/strategyConstructor/LevelsSpecEditor';
import { newNumberAxis, numberToLink } from '../../components/strategyConstructor/strategyNumbers';
import StrategyNumbersField from '../../components/strategyConstructor/StrategyNumbersField';
import { UnpackNumberChoice } from '../../components/strategyConstructor/UnpackDialog';
import { applyUnpack } from '../../components/strategyConstructor/unpackFormat';
import { numbersIntoTarget, unpackNumberQuestions, unpackNumbersFromSource, unpackNumbersRequest } from '../../components/strategyConstructor/unpackNumbers';

const SWING = 'LEVELS.zones.swingBars';
const WEEK = 'LEVELS.zones.useWeekSwings';
const JOIN = 'LEVELS.zones.joinDistance';
const WIDTH = 'LEVELS.zones.maxWidth';
const spec = (path, label, start, over = {}) => ({
  path, label, help: `Help of ${label}.`, unit: 'BARS', whole: true, min: 0, minExclusive: false, max: 20, step: 1, start,
  optional: false, scope: 'STRATEGY', cost: 'LIGHT', ...over,
});
const atr = { unit: 'ATR_MULTIPLE', whole: false };
const TREE = [{ name: 'LEVELS', params: [], children: [{ name: 'ZONES', role: 'zones', title: 'Level zone settings', children: [], params: [
  spec(SWING, 'Swing bars', 5, { min: 2 }),
  spec(WEEK, 'Use week swings', 1, { kind: 'FLAG', unit: 'RATIO', max: 1 }),
  spec(JOIN, 'Zone join distance, × ATR', 0.5, { ...atr, max: 3, step: 0.1 }),
  spec(WIDTH, 'Max zone width, × ATR', 1.5, { ...atr, min: 0.1, max: 10, step: 0.25, noteBelow: { path: JOIN, text: 'Smaller than Zone join distance.' } }),
] }] }];
const event = { id: 1, condition: { type: 'LEVEL_EVENT', event: 'CONFIRMED_ANY', levels: {} } };
const price = { id: 1, condition: { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'CONST', value: 1 } } };
const dto = (condition, values) => fromConstructedDTO({
  id: 7, version: 2, name: 'S', rules: [{ id: 1, signalType: 'LongOpen', conditions: [condition] }], ...(values ? { indicatorParams: { values } } : {}),
});
const editor = (draft, errors) => renderToStaticMarkup(createElement(StrategyNumbersField, { draft, errors, onChange: () => {}, onLink: () => {}, onCreateAxis: () => null }));

const KEY = 'Constructed:7@2';
const fixed = (paramName, value) => ({ paramName, value, min: value, max: value, step: 1 });
const form = (mode, over = {}) => renderToStaticMarkup(createElement(StrategyConfig, {
  selectedStrategies: { [KEY]: { ...Object.fromEntries([fixed(SWING, 5), fixed(WEEK, 1), fixed(JOIN, 0.5), fixed(WIDTH, 1.5)].map((p) => [p.paramName, p])), ...over } },
  onRemoveStrategy: () => {}, onUpdateParam: () => {}, onReplaceParams: () => {}, mode, timeFrame: 'DAY', ticker: 'SPY',
}));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  rememberIndicatorTree({ indicatorTree: TREE });
});

describe('the editor', () => {
  it('one closed group with the changed numbers, only while an own rule reads levels', () => {
    const h = editor(dto(event));
    expect(h).toContain('Level zone settings</span>: default settings');
    expect(h).toContain('aria-expanded="false"');
    expect(h).not.toContain('Swing bars');
    expect(editor(dto(event, { [SWING]: 4, [WEEK]: 0, [JOIN]: 0.5 }))).toContain('</span>: Swing bars 4, Use week swings No</button>');
    expect(editor(dto(price, { [SWING]: 4 }))).toBe('');
    rememberIndicatorTree({}); // a server that does not describe them
    expect(editor(dto(event))).toBe('');
  });

  it('a wrong number opens it: defaults named, a Yes / No list without a link, the grey note', () => {
    const h = editor(dto(event, { [SWING]: 1, [WIDTH]: 0.2 }), { [SWING]: 'Swing bars must be a whole number from 2 to 20 bars.' });
    expect(h).toContain('Swing bars must be a whole number');
    expect(h).toContain('0.5 × ATR by default.');
    expect(h).toContain('Smaller than Zone join distance.');
    expect(h).toMatch(/<select[^>]*useWeekSwings[^>]*><option value="1" selected="">Yes<\/option><option value="0">No/);
    expect(h).toContain('Empty = the default, 5 bars.');
    expect(h).not.toContain('each condition uses its own number');
    expect(h.match(/Give this number a search range/g)).toHaveLength(3);
  });

  it('an old strategy: nothing is sent, a default is no change, a new axis starts at the default', () => {
    const old = dto(event);
    expect(toDefinitionRequest(old)).not.toHaveProperty('indicatorParams');
    expect(definitionSignature(dto(event, { [SWING]: 5, [WEEK]: 1 }))).toBe(definitionSignature(old));
    expect(definitionSignature(dto(event, { [SWING]: 4 }))).not.toBe(definitionSignature(old));
    expect(newNumberAxis([], SWING, numberToLink(old, SWING))).toMatchObject({ name: '$SwingBars', value: 5, min: 5, max: 5, step: 1, lo: 2, hi: 20 });
  });

  it('the Levels block of a condition only leads to the group, not outside the editor', () => {
    const block = (value) => renderToStaticMarkup(createElement(ChannelMinWidthContext.Provider, { value },
      createElement(LevelsSpecEditor, { spec: {}, onChange: () => {}, errorOpen: true })));
    expect(block({})).toMatch(/Which zones exist is set for the whole strategy<\/span><button[^>]*>Level zone settings</);
    expect(block({})).not.toContain('Swing bars');
    expect(block(null)).not.toContain('Which zones exist');
  });
});

it('the run form: folded, a search opens it, the switch is never searched', () => {
  expect(form('backtest', { [SWING]: fixed(SWING, 4) })).toContain('Level zone settings</span>: Swing bars 4</button>');
  expect(form('optimize')).toContain('fixed thresholds (4)');
  const h = form('optimize', { [SWING]: { ...fixed(SWING, 5), min: 4, max: 6 } });
  expect(h).toContain('Level zone settings</span>: Swing bars 4–6</button>');
  expect(h).toContain('aria-label="Swing bars, Min"');
  const ranged = { ...fixed(WEEK, 1), min: 0 };
  expect(form('optimize', { [WEEK]: ranged })).toContain('Use week swings: choose Yes or No, it is not searched.');
  expect(commitIndicatorParam({ [WEEK]: ranged }, null, WEEK, 'value', 0, 'DAY')[WEEK]).toMatchObject({ value: 0, min: 0, max: 0 });
  expect(commitIndicatorParam({ [WEEK]: ranged }, null, WEEK, 'min', 1, 'DAY')[WEEK]).toBe(ranged);
  expect(indicatorParamProblem(WEEK, { value: 0.5 }, 'backtest')).toBe('Use week swings must be Yes or No.');
  expect([flagText(WEEK, 0), flagText(SWING, 1)]).toEqual(['No', null]);
});

describe('unpack', () => {
  const answer = (indicatorParams, definition = {}) => normalizeUnpack({ definition: { rules: [], ...definition }, source: { name: 'S', version: 1 }, indicatorParams });
  const choose = (target, source) => ({ state: 'CHOOSE', choices: ['TARGET', 'SOURCE'], target, source });

  it('different numbers: the target\'s unless the source\'s are taken, with a warning, never both', () => {
    const states = answer({ [SWING]: choose({ value: 6 }, { value: 4 }), [WEEK]: choose({}, { value: 0 }) }).indicatorParams;
    const [swing, week] = unpackNumberQuestions(states, 'T', 'S');
    expect(swing.options).toEqual([
      { key: 'TARGET', text: '6 bars for all, as in «T»: the added rules may then trade differently' },
      { key: 'SOURCE', text: '4 bars for all, as in «S»: your existing rules may then trade differently' },
    ]);
    expect(week.options.map((o) => o.text.split(' ')[0])).toEqual(['Yes', 'No']); // a side without a number: the default
    const h = renderToStaticMarkup(createElement(UnpackNumberChoice, { question: swing, choice: swing.options[0].key, onChoice: () => {} }));
    expect(h).toContain('Swing bars is one setting for the whole strategy, so both cannot be kept.');
    expect(h).toMatch(/swingBars-target"[^>]*checked=""/);
    expect(unpackNumbersRequest({ [SWING]: 'SOURCE' })).toEqual({ [SWING]: 'SOURCE' });
  });

  it('nothing is said to be kept twice; only changed numbers of the source are named', () => {
    const dtoOf = answer({ [SWING]: choose({}, { value: 4 }) });
    expect(numbersIntoTarget(dtoOf)).toBe('');
    expect(applyUnpack({ draft: { ...dto(event) }, saved: null, dto: dtoOf, mode: 'NEW_STRATEGY' }).notice).not.toContain('Different');
    expect(unpackNumbersFromSource(answer({ [SWING]: { state: 'FROM_SOURCE', source: { value: 4 } }, [JOIN]: { state: 'FROM_SOURCE', source: { value: 0.5 } } })
      .indicatorParams)).toBe(' · Swing bars 4, from the source');
  });
});
