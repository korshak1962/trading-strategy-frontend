// Channel width and the right value "k × indicator" (screener architect_channel_width_v1.md §2, §3, §7).
// The descriptors are the contract's (§2.5), added to the stored metadata.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  fromConstructedDTO, fromRuleDTO, linkableSuffixes, normalizeMeta, pruneLinks, toConstructedRequest, toRuleRequest,
} from '../../api/constructedApi';
import { fromConditionDTO, toConditionDTO } from '../../api/screenerApi';
import { operandUnitOf, setIndicatorCatalog, unitHintOf } from '../../api/indicatorCatalog';
import { setEditorHelp } from '../../api/editorTexts';
import {
  channelBlockWarnings, constructedErrorHint, definitionSignature, ruleConditionCaption, runTfsOf, validateDraft,
} from '../../components/strategyConstructor/constructedFormat';
import { kindFor, sourceGroups, sourceOf, transition } from '../../components/strategyConstructor/operandSource';
import RuleEditor from '../../components/strategyConstructor/RuleEditor';
import { CompareConditionRow } from '../../components/universeScreener/ConditionRows';
import { newCompareCondition, validateCondition } from '../../components/universeScreener/conditionFormat';
import { applyChannelToAll } from '../../utils/channelOperand';
import { conditionText, EDITOR_MODE, runMode } from '../../utils/displayLabels';
import { isMultiple, linksAfterChange, marginKinds, MULTIPLE_SOURCE, newMargin, withRight } from '../../utils/margin';

const CONSTRUCTED = JSON.parse(readFileSync(new URL('../fixtures/meta/constructed_meta_master.json', import.meta.url), 'utf8'));
const WIDTH = {
  name: 'CH_WIDTH', displayName: 'Channel width', menuLabel: 'Channel width', unit: 'PRICE_RANGE', params: [],
  choiceParams: [{ name: 'mode', label: 'In', defaultValue: 'PRICE', defaultOmitted: true,
    choices: [{ value: 'PRICE', label: 'Price', unit: 'PRICE_RANGE' }, { value: 'PCT', label: '% of price', unit: 'PERCENT' }] }],
  timeframes: ['RUN', 'DAY', 'WEEK'], runTimeframes: ['DAY', 'WEEK'], readsChannel: true,
};
const LINE = {
  name: 'CH_LINE', displayName: 'Channel line', unit: 'PRICE', params: [], timeframes: ['RUN', 'DAY', 'WEEK'], runTimeframes: ['DAY', 'WEEK'],
  numberParams: [{ name: 'position', label: 'Position', min: -10, max: 10, step: 0.1, defaultValue: 1 }], readsChannel: true,
};
const SPEC = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 };
const ctx = { allowRun: true };

const op = (kind, over = {}) => ({ kind, n: null, tf: 'RUN', offset: 0, value: '', ...over });
const close = op('CLOSE');
const sma = op('SMA', { n: 50 });
const atr = (over = {}) => op('ATR', { n: 14, offset: -1, ...over });
const width = (over = {}) => op('CH_WIDTH', { level: 0, channel: { ...SPEC }, ...over });
const number = (value) => op('CONST', { value });
const cmp = (over = {}) => ({ type: 'COMPARE', left: width(), op: 'GTE', right: number(0), tolerancePct: 0, ...over });
const plus = (over = {}) => ({ sign: 'PLUS', k: 7, of: atr(), ...over });
const rule = (conditions, over = {}) => ({ id: 1, signalType: 'LongOpen', note: '', conditions, ...over });
const rc = (condition, links = {}) => ({ id: 1, condition, links });
const draft = (conditions, axes = []) => ({ id: 7, name: 'T', note: '', rules: [rule(conditions)], axes, constraints: [] });
const errorsOf = (c) => validateDraft(draft([rc(c)])).rules[0].conditions[0];

// "Width at least 7 x ATR 14" (§2.2)
const WIRE_WIDTH = { kind: 'CH_WIDTH', tf: 'RUN', offset: 0, level: 0, channel: SPEC };
const WIRE = {
  type: 'COMPARE', left: WIRE_WIDTH, op: 'GTE', right: { kind: 'CONST', value: 0 }, tolerancePct: 0,
  margin: { sign: 'PLUS', k: 7, of: { kind: 'ATR', n: 14, tf: 'RUN', offset: -1 } },
};
const ATR_WIRE = { ...WIRE, left: { kind: 'ATR', n: 5, tf: 'RUN', offset: 0 }, op: 'GT', margin: { ...WIRE.margin, k: 1.2 } };
const load = (condition, links) => fromRuleDTO({ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition, links }] }).conditions[0];
const link = (axis) => ({ terms: [{ sign: 1, axis }] });
const pick = (c, source) => withRight(c, transition(c.right, source, null, ctx), { runTf: 'DAY' });

beforeEach(() => {
  setIndicatorCatalog({ indicators: [...CONSTRUCTED.indicators, LINE, WIDTH] });
  setEditorHelp({ operandHelp: { help: { margin: 'server text' } } });
});

describe('the operand', () => {
  it('JSON: level and channel always, PRICE left out, no params', () => {
    expect(toConditionDTO(fromConditionDTO(WIRE))).toEqual(WIRE);
    const picked = transition(close, 'CH_WIDTH', null, ctx);
    expect(toConditionDTO(cmp({ left: picked })).left).toEqual(WIRE_WIDTH);
    expect(toConditionDTO(cmp({ left: { ...picked, mode: 'PRICE' } })).left).toEqual(WIRE_WIDTH);
    expect(toConditionDTO(cmp({ left: { ...picked, mode: 'PCT' } })).left).toEqual({ ...WIRE_WIDTH, mode: 'PCT' });
    // a Helper draft with the defaults left out
    expect(toConditionDTO(fromConditionDTO({ ...WIRE, left: { kind: 'CH_WIDTH', tf: 'RUN' } })).left).toEqual(WIRE_WIDTH);
  });

  it('a new one takes the strategy\'s last detector settings; another kind drops them', () => {
    const channelSpec = { ...SPEC, minBars: 20 };
    const o = transition(close, 'CH_WIDTH', null, { ...ctx, channelSpec });
    expect(o.channel).toEqual(channelSpec);
    const back = transition({ ...o, mode: 'PCT' }, 'ATR', null, ctx);
    for (const k of ['level', 'channel', 'mode']) expect(k in back, k).toBe(false);
  });

  it('the unit follows "In"; against a % value it starts in %', () => {
    expect([width(), width({ mode: 'PCT' })].map(operandUnitOf)).toEqual(['PRICE_RANGE', 'PERCENT']);
    expect(transition(close, 'CH_WIDTH', null, { ...ctx, otherUnit: 'PERCENT' }).mode).toBe('PCT');
    expect(unitHintOf(width())).toContain('another channel width');
    expect(unitHintOf(atr())).not.toContain('channel');
  });

  it('what it compares with', () => {
    for (const right of [number(30), atr(), width({ tf: 'DAY' })]) expect(errorsOf(cmp({ right }))).toEqual([]);
    expect(errorsOf(cmp({ left: width({ mode: 'PCT' }), right: op('ATR_PCT', { n: 14 }) }))).toEqual([]);
    expect(errorsOf(cmp({ right: close })).join()).toContain('Compare a channel width in price with ATR, another channel width or a number');
    expect(errorsOf(cmp({ left: atr(), right: close })).join()).toContain('ATR compares only with ATR or a number (for');
    expect(errorsOf(cmp({ left: width({ mode: 'PCT' }), right: number(10), margin: plus() })).join()).toContain('A margin is a distance in price');
    expect(errorsOf(cmp({ margin: plus({ of: width({ mode: 'PCT' }) }) })).join()).toContain('such as ATR or Channel width in price');
    expect(runTfsOf([rule([rc(cmp())])])).toEqual(['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH']);
  });

  it('the server\'s unit message has its advice, so no second hint about ATR', () => {
    const m = 'Rule R1, condition 1: … is a price range … Compare a channel width in price with ATR, another channel width or a number.';
    expect(constructedErrorHint(m, 'UNIT_MISMATCH')).toBeNull();
    expect(constructedErrorHint('“ATR 14” is a price range, “close” is a price', 'UNIT_MISMATCH')).toContain('ATR is a distance in price');
  });

  it('"Apply to all" and the block rule warning see it in a margin too', () => {
    const c = cmp({ left: close, right: sma, margin: plus({ of: width() }) });
    const spec = { ...SPEC, minBars: 30 };
    const { draft: next, count } = applyChannelToAll(draft([rc(c), rc(cmp())]), spec);
    expect(count).toBe(2);
    expect(next.rules[0].conditions[0].condition.margin.of.channel).toEqual(spec);
    expect(channelBlockWarnings([rule([rc(c)], { signalType: 'LongBlock' })])).toHaveLength(1);
  });
});

describe('"k × indicator": opening and saving', () => {
  it('a stored 0 + k × ATR opens in the form and is saved as it was', () => {
    for (const w of [WIRE, ATR_WIRE]) {
      const row = load(w);
      expect(isMultiple(row.condition)).toBe(true);
      expect(sourceOf(row.condition.right)).toEqual({ source: MULTIPLE_SOURCE });
      expect(JSON.stringify(toRuleRequest(rule([row])).conditions[0].condition)).toBe(JSON.stringify(toConditionDTO(fromConditionDTO(w))));
      expect(toRuleRequest(rule([row])).conditions[0].condition).toEqual(w);
    }
    const dto = { id: 7, name: 'T', version: 1, rules: [{ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition: ATR_WIRE }] }] };
    expect(toConstructedRequest(fromConstructedDTO(dto)).rules[0].conditions[0].condition).toEqual(ATR_WIRE);
  });

  it('stays a number: another value, a minus, a tolerance, no margin, a linked 0 or tolerance', () => {
    const forms = [
      [{ ...WIRE, right: { kind: 'CONST', value: 1 } }], [{ ...WIRE, margin: { ...WIRE.margin, sign: 'MINUS' } }],
      [{ ...WIRE, tolerancePct: 1 }], [{ ...WIRE, margin: undefined }],
      [WIRE, { 'right.const': link('$X') }], [WIRE, { tolerancePct: link('$X') }],
    ].map(([c, links]) => isMultiple(load(c, links).condition));
    expect(forms).toEqual(Array(6).fill(false));
    expect(isMultiple(load(WIRE, { 'margin.k': link('$K') }).condition)).toBe(true);
  });

  it('opens in the form inside Within and inside an event, and is saved as it was', () => {
    const within = { type: 'WITHIN', tf: 'RUN', bars: 3, of: WIRE };
    const brick = { ...WIRE, margin: undefined, right: { kind: 'AT_LAST', tf: 'RUN', offset: 0, x: { kind: 'ATR', n: 14, tf: 'RUN', offset: 0 }, a: WIRE } };
    const a = load(within);
    const b = load(brick);
    expect([a.condition.of, b.condition.right.a].map(isMultiple)).toEqual([true, true]);
    expect(toRuleRequest(rule([a])).conditions[0].condition).toEqual(within);
    expect(toRuleRequest(rule([b])).conditions[0].condition.right.a).toEqual(WIRE);
  });

  it('the form is no change of the definition', () => {
    const row = load(WIRE);
    const { asMultiple, ...plain } = row.condition.right;
    expect(asMultiple).toBe(true);
    const sig = (condition) => definitionSignature(draft([{ ...row, condition }]));
    expect(sig({ ...row.condition, right: plain })).toBe(sig(row.condition));
    expect(sig({ ...row.condition, margin: { ...row.condition.margin, k: 8 } })).not.toBe(sig(row.condition));
  });

  it('a definition without Channel width is sent unchanged', () => {
    const plain = { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'SMA', tf: 'RUN', offset: 0, n: 50 }, tolerancePct: 0 };
    expect(JSON.stringify(toRuleRequest(rule([load(plain)])).conditions[0].condition)).toBe(JSON.stringify(plain));
  });
});

describe('"k × indicator": editing', () => {
  it('picking it: 0, no tolerance, + 7 × ATR 14 of the bar before, on the width\'s timeframe', () => {
    const c = pick(cmp({ left: width({ tf: 'WEEK' }), op: 'LTE', right: atr(), tolerancePct: 3 }), MULTIPLE_SOURCE);
    expect(c.right).toMatchObject({ kind: 'CONST', value: 0 });
    expect(c.tolerancePct).toBe(0);
    expect(c.margin).toEqual(plus({ of: atr({ tf: 'WEEK' }) }));
    expect(pick(cmp({ left: atr() }), MULTIPLE_SOURCE).margin.k).toBe(1);
    expect(kindFor(MULTIPLE_SOURCE)).toBe('CONST');
  });

  it('picking it drops the links of the old right side, tolerance and margin, and later keeps its own', () => {
    const terms = [{ sign: 1, axis: '$A' }];
    const before = cmp({ right: number(5), margin: plus({ k: 2 }) });
    const links = { 'right.const': terms, tolerancePct: terms, 'margin.k': terms, 'margin.n': terms };
    const after = pick(before, MULTIPLE_SOURCE);
    expect(pruneLinks(after, linksAfterChange(before, after, links))).toEqual({});
    const edited = { ...after, op: 'GT' };
    expect(pruneLinks(edited, linksAfterChange(after, edited, { 'margin.k': terms }))).toEqual({ 'margin.k': terms });
    expect(linkableSuffixes(after)).toEqual(['margin.k', 'margin.n']);
  });

  it('typing 0.5 keeps the form at every step', () => {
    let { condition: c } = load(WIRE);
    for (const k of ['', '0', '0.', '0.5']) {
      c = { ...c, margin: { ...c.margin, k } };
      expect(isMultiple(c), k).toBe(true);
    }
    expect(toConditionDTO(c)).toEqual({ ...WIRE, margin: { ...WIRE.margin, k: 0.5 } });
    // and a number typed next to a margin does not turn into the form on its "0"
    let n = load({ ...WIRE, right: { kind: 'CONST', value: 3 } }).condition;
    for (const value of ['', '0', '0.5']) {
      n = withRight(n, { ...n.right, value });
      expect([isMultiple(n), !!n.margin], value).toEqual([false, true]);
    }
  });

  it('leaving it takes the margin away', () => {
    const { condition: c } = load(WIRE);
    for (const source of ['CONST', 'ATR', 'CH_WIDTH', 'AT_ENTRY', 'LEVEL']) {
      const out = pick(c, source);
      expect(out.right.kind, source).toBe(source);
      expect('margin' in out, source).toBe(false);
      expect('asMultiple' in out.right, source).toBe(false);
      expect(pruneLinks(out, { 'margin.k': [{ sign: 1, axis: '$K' }] }), source).toEqual({});
    }
  });

  it('a left value of another unit keeps the form and shows the error', () => {
    const c = { ...load(WIRE).condition, left: op('RSI', { n: 14 }) };
    expect(isMultiple(c)).toBe(true);
    expect(errorsOf(c).join()).toContain('A margin is a distance in price');
    expect(errorsOf(c).join()).not.toContain('Remove the margin');
  });

  it('offered for a distance in price, disabled with a reason otherwise', () => {
    const item = (over) => sourceGroups({ side: 'right', runTf: 'DAY', multiple: true, current: 'CONST', ...over })
      .flatMap((g) => g.items).find((i) => i.source === MULTIPLE_SOURCE);
    expect(item({ otherUnit: 'PRICE_RANGE' })).toMatchObject({ label: 'k × indicator', disabledReason: null });
    expect(item({ otherUnit: 'PRICE' }).disabledReason).toContain('distance in price');
    expect(item({ otherUnit: 'PRICE', multiple: false, current: MULTIPLE_SOURCE }).disabledReason).toBeNull(); // a stored one
    expect(item({ otherUnit: 'PRICE_RANGE', multiple: false })).toBeUndefined();
  });
});

describe('screener filters have no Channel width while their metadata does not list it', () => {
  it('not as a source, not as a margin', () => {
    expect([marginKinds(), marginKinds(false)]).toEqual([['ATR', 'CH_WIDTH'], ['ATR']]);
    const sources = sourceGroups({ side: 'left', filter: true, current: 'CLOSE' }).flatMap((g) => g.items).map((i) => i.source);
    expect(sources).not.toContain('CH_WIDTH');
    const c = { ...newCompareCondition(), margin: plus({ of: width({ tf: 'DAY' }) }) };
    expect(validateCondition(c).join()).toContain('a filter cannot use it yet');
    expect(newMargin(newCompareCondition()).of.kind).toBe('ATR');
  });

  it('the filter row: no "k × indicator", "+ Margin (ATR)" only', () => {
    const html = (condition) => renderToStaticMarkup(createElement(CompareConditionRow, {
      condition, onChange: () => {}, evalTf: 'DAY', index: 0, count: 1, errors: [],
    }));
    const filter = html({ ...newCompareCondition(), left: atr({ tf: 'DAY' }), right: number(1) });
    expect(filter).toContain('+ Margin (ATR)');
    for (const t of ['k × indicator', 'Channel width']) expect(filter).not.toContain(t);
    expect(html({ ...newCompareCondition(), margin: plus({ of: atr({ tf: 'DAY' }) }) })).not.toContain('Channel width');
  });
});

describe('texts (§2.6)', () => {
  const t = (over, mode = EDITOR_MODE) => conditionText(cmp(over), { mode });
  it('the operand', () => {
    const right = number(30);
    expect(t({ right })).toBe('the width of the current channel is at or above 30');
    expect(t({ right, left: width({ mode: 'PCT', level: 1 }) })).toBe('the width (%) of the parent channel is at or above 30');
    expect(t({ right, left: width({ tf: 'WEEK' }) }, runMode('DAY'))).toBe('the width of the current week channel is at or above 30');
    expect(t({ right, left: width({ offset: -1 }) })).toBe('the width of the current channel on the previous bar is at or above 30');
    expect(t({ right, left: width({ mode: 'NEW' }) })).toContain('(not in this version)');
  });

  it('k × indicator without the zero, by value; a minus, a tolerance or another number keep the right side', () => {
    expect(t({ margin: plus() })).toBe('the width of the current channel is at or above 7 × ATR 14 of the previous bar');
    expect(t({ right: number(-0), margin: plus() })).toContain('above 7 × ATR 14');
    expect(t({ margin: plus({ sign: 'MINUS', k: 2 }) })).toContain('above 0 − 2 × ATR 14');
    expect(t({ margin: plus(), tolerancePct: 1 })).toContain('101 % of 0 + 7 × ATR 14');
    expect(t({ right: number(''), margin: plus() })).toContain('? + 7 × ATR 14');
  });

  it('as a margin', () => {
    expect(t({ left: close, op: 'GT', right: sma, margin: plus({ k: 0.25, of: width() }) }))
      .toBe('close is above SMA 50 + 0.25 × the width of the current channel');
    expect(t({ left: width({ tf: 'DAY' }), op: 'LTE', margin: plus({ k: 0.5, of: width({ tf: 'WEEK' }) }) }, runMode('DAY')))
      .toBe('the width of the current channel is at or below 0.5 × the width of the current week channel');
  });

  it('the code caption keeps the zero', () => {
    const { condition } = load(WIRE);
    expect(ruleConditionCaption(rc(condition), 'DAY', [])).toBe('RUN CH_WIDTH(L0)[0] ≥ 0 + 7 × RUN ATR(14)[−1]');
    expect(ruleConditionCaption(rc(cmp({ left: width({ mode: 'PCT' }), right: number(10) })), 'DAY', [])).toBe('RUN CH_WIDTH(PCT, L0)[0] ≥ 10');
  });
});

describe('the editor', () => {
  const meta = normalizeMeta(CONSTRUCTED);
  const editor = (conditions, props = {}) => renderToStaticMarkup(createElement(RuleEditor, {
    rule: rule(conditions), index: 0, count: 1, axes: [], onChange: () => {}, onRemove: () => {}, onMove: () => {}, stats: null, errors: null,
    disabled: false, signalTypes: ['LongOpen', 'LongClose'], maxConditions: 10, evalTf: 'DAY', channelMeta: meta.channel, levelsMeta: meta.levels,
    bricksMeta: meta.bricks, positionMeta: meta.position, onApplyChannelToAll: () => {}, ...props,
  }));

  it('the form: the margin\'s fields in the right value, no sign, tolerance or margin buttons', () => {
    const out = editor([load(WIRE)]);
    for (const id of ['margin-k', 'margin-kind', 'margin-tf', 'margin-n', 'margin-offset', 'operand-left-mode', 'operand-left-level',
      'left-channel-detector', 'link-margin.k']) expect(out, id).toContain(`data-testid="${id}"`);
    for (const text of ['margin-sign', 'margin-add', 'margin-remove', 'Tolerance %', 'aria-label="constant"']) expect(out, text).not.toContain(text);
    expect(out).toMatch(/<option value="MULTIPLE"[^>]*selected=""[^>]*>k × indicator/);
  });

  it('a Channel width as the indicator of a form or a margin: depth and detector block, no "In", no length', () => {
    const of = { ...WIRE_WIDTH, tf: 'WEEK', channel: { ...SPEC, minBars: 9 } };
    for (const c of [{ ...WIRE, margin: { ...WIRE.margin, of } }, { ...WIRE, right: { kind: 'ATR', n: 14, tf: 'RUN', offset: 0 }, margin: { ...WIRE.margin, of } }]) {
      const out = editor([load(c)], { problem: { condIndex: 0, rest: 'margin.of.channel.minBars' } });
      for (const id of ['margin-level', 'margin-channel-detector', 'margin-channel-minBars']) expect(out, id).toContain(`data-testid="${id}"`);
      for (const id of ['margin-mode', 'margin-n']) expect(out, id).not.toContain(`data-testid="${id}"`);
      expect(out).toContain('Apply to all channel conditions');
    }
    expect(editor([load({ ...WIRE, right: { kind: 'CONST', value: 30 }, margin: undefined })])).toContain('+ Margin (ATR / Channel width)');
  });

  it('the form inside Within', () => {
    const out = editor([load({ type: 'WITHIN', tf: 'RUN', bars: 3, of: WIRE })]);
    expect(out).toContain('data-testid="margin-k"');
    expect(out).not.toContain('margin-sign');
  });
});
