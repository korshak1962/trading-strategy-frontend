// Helper access P1 S0 (screener architect_assistant_access_p1_v2 §1 A-1 / A-7, owner decisions on v2): the
// trailing ATR stop in the editor - JSON round trip, captions, client checks, the only-exit mirror of the
// backend TrailAtrAxisRule and the automatic `$TrailK` axis / its fold.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import BrickOperandEditor from '../../components/strategyConstructor/BrickOperandEditor';
import {
  toRuleRequest, fromRuleDTO, linkSuffixKind, linkableSuffixes, normalizePositionMeta, TRAIL_ATR_META,
} from '../../api/constructedApi';
import { operandUnitOf, isPositionOperand } from '../../api/indicatorCatalog';
import {
  newPositionOperand, anyOperandCaption, trailAtrErrors, trailOnlyExitProblem, trailAtrOnlyExit, trailAtrDefaultAxis,
  syncTrailAxis, validateDraft, ruleConditionCaption,
} from '../../components/strategyConstructor/constructedFormat';
import { operandText } from '../../utils/displayLabels';

const close = { kind: 'CLOSE', tf: 'RUN', offset: 0, n: null, value: '' };
const stop = (k = 1.2, extra = {}) => ({ ...newPositionOperand('TRAIL_ATR_SINCE_ENTRY'), k, ...extra });
const stopCond = (k = 1.2, links = {}) => ({ id: 1, condition: { type: 'COMPARE', left: close, op: 'LT', right: stop(k), tolerancePct: 0 }, links });
const buy = { id: 1, signalType: 'LongOpen', note: '', conditions: [{ id: 1, condition: { type: 'COMPARE', left: close, op: 'GT', right: { kind: 'SMA', n: 50, tf: 'RUN', offset: 0, value: '' }, tolerancePct: 0 }, links: {} }] };
const sell = (k = 1.2, links = {}) => ({ id: 2, signalType: 'LongClose', note: '', conditions: [stopCond(k, links)] });
const rsiSell = { id: 3, signalType: 'ShortOpen', note: '', conditions: [{ id: 1, condition: { type: 'COMPARE', left: { kind: 'RSI', n: 14, tf: 'RUN', offset: 0, value: '' }, op: 'GT', right: { kind: 'CONST', value: 70, tf: 'RUN', offset: 0, n: null }, tolerancePct: 0 }, links: {} }] };
const draftOf = (rules, axes = []) => ({ id: null, name: 'T', note: '', rules, axes, constraints: [] });

describe('TRAIL_ATR_SINCE_ENTRY operand', () => {
  it('new operand: close, editor default k 2.0, n 14, ATR timeframe DAY; a position operand of unit PRICE', () => {
    const o = newPositionOperand('TRAIL_ATR_SINCE_ENTRY');
    expect(o).toMatchObject({ kind: 'TRAIL_ATR_SINCE_ENTRY', tf: 'RUN', offset: 0, k: 2, n: 14, atrTf: 'DAY' });
    expect(o.x.kind).toBe('CLOSE');
    expect(isPositionOperand(o)).toBe(true);
    expect(operandUnitOf(o)).toBe('PRICE');
  });

  it('JSON: written in full (x, k, n, atrTf) and read back; an absent atrTf reads as DAY', () => {
    const req = toRuleRequest(sell(1.2));
    expect(req.conditions[0].condition.right).toEqual({
      kind: 'TRAIL_ATR_SINCE_ENTRY', tf: 'RUN', offset: 0, x: expect.objectContaining({ kind: 'CLOSE', tf: 'RUN', offset: 0 }),
      k: 1.2, n: 14, atrTf: 'DAY',
    });
    const back = fromRuleDTO({ ...req, conditions: [{ ...req.conditions[0], condition: { ...req.conditions[0].condition, right: { ...req.conditions[0].condition.right, atrTf: undefined } } }] });
    expect(back.conditions[0].condition.right).toMatchObject({ kind: 'TRAIL_ATR_SINCE_ENTRY', k: 1.2, n: 14, atrTf: 'DAY' });
    expect(back.conditions[0].condition.right.x.kind).toBe('CLOSE');
  });

  it('captions: the backend code label and the plain sentence', () => {
    expect(anyOperandCaption(stop(1.2), 'DAY')).toBe('TRAIL_ATR_SINCE_ENTRY(close, 1.2 × ATR(14, DAY))');
    expect(operandText(stop(1.2, { atrTf: 'WEEK' }))).toBe('the trailing stop 1.2 × ATR(14, week) below the highest close since entry');
    expect(operandText(stop(1.2, { atrTf: 'MIN5' }))).toBe('the trailing stop 1.2 × ATR(14, 5 min) below the highest close since entry');
  });

  it('client checks: k 0.5..5, n 2..100, any ATR timeframe of the server, X close / high of the run TF', () => {
    expect(trailAtrErrors(stop(1.2))).toEqual([]);
    expect(trailAtrErrors(stop(0.4)).map((e) => e.field)).toEqual(['k']);
    expect(trailAtrErrors(stop(1.2, { n: 1 })).map((e) => e.field)).toEqual(['n']);
    ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'].forEach((atrTf) => expect(trailAtrErrors(stop(1.2, { atrTf }))).toEqual([]));
    expect(trailAtrErrors(stop(1.2, { atrTf: 'FOO' })).map((e) => e.text)).toEqual(['ATR timeframe: FOO is not available. Pick 5 Min, Hour, Day, Week or Month.']);
    expect(trailAtrErrors(stop(1.2, { x: { ...close, kind: 'LOW' } })).map((e) => e.field)).toEqual(['x']);
  });

  it('the editor: every timeframe can be picked for the ATR, a remembered value and the event', () => {
    const html = (value) => renderToStaticMarkup(createElement(BrickOperandEditor, {
      side: 'right', value, onChange: () => {}, picker: null, prefix: 'right.', allowPosition: true, ctx: { evalTf: 'DAY' },
    }));
    const atLast = { kind: 'AT_LAST', tf: 'RUN', offset: 0, x: close, a: { type: 'COMPARE', left: { ...close, tf: 'WEEK' }, op: 'GT', right: { ...close, tf: 'HOUR' }, tolerancePct: 0 } };
    [[stop(1.2, { atrTf: 'MONTH' }), 1], [atLast, 3]].forEach(([value, selects]) => {
      const h = html(value);
      expect(h.match(/<option value="MIN5"/g)).toHaveLength(selects);
      expect(h).not.toContain('not available');
    });
  });

  it('links: P.k is a CONST suffix, P.n is never linkable', () => {
    expect(linkSuffixKind('right.k')).toBe('CONST');
    const s = linkableSuffixes(stopCond().condition);
    expect(s).toContain('right.k');
    expect(s).not.toContain('right.n');
  });

  it('meta.position.trailAtr is merged over the fallback', () => {
    expect(normalizePositionMeta({}).trailAtr).toEqual(TRAIL_ATR_META);
    const m = normalizePositionMeta({ trailAtr: { k: { min: 0.5, max: 5, step: 0.1, defaultValue: 2 }, atrTf: ['DAY', 'WEEK'] } });
    expect(m.trailAtr.atrTf).toEqual(['DAY', 'WEEK']);
    expect(m.trailAtr.axis.name).toBe('$TrailK');
  });
});

describe('only-exit rule (mirror of TrailAtrAxisRule)', () => {
  it('AX1 / AX3: a buy rule + the stop as the one sell rule', () => {
    expect(trailAtrOnlyExit([buy, sell()])).toBe(true);
  });
  it('AX2: another sell rule (ShortOpen closes the long)', () => {
    expect(trailOnlyExitProblem([buy, sell(), rsiSell])).toBe('Fix the multiple, or remove the other sell rule R3.');
  });
  it('AX4: a second condition in the stop rule', () => {
    const r = { ...sell(), conditions: [stopCond(), rsiSell.conditions[0]] };
    expect(trailOnlyExitProblem([buy, r])).toBe('Fix the multiple, or make the trailing stop the only condition of its sell rule.');
  });
  it('a linked (filter) condition is not the stop; the stop elsewhere breaks the rule', () => {
    const linked = { ...sell(), conditions: [{ ...stopCond(), fromFilter: 7 }] };
    expect(trailAtrOnlyExit([buy, linked])).toBe(false);
    const buyWithStop = { ...buy, conditions: [...buy.conditions, stopCond()] };
    expect(trailOnlyExitProblem([buyWithStop, sell()])).toBe('Fix the multiple, or remove the trailing stop from R1.');
  });
});

describe('default axis (owner Q-v2-3: the grid includes k)', () => {
  it('k 2.0 → 0.5..2.0 step 0.5; k 1.2 → 0.7..1.7; k 1.0 → 0.5..1.5; name $TrailK2 when taken', () => {
    expect(trailAtrDefaultAxis(2)).toMatchObject({ name: '$TrailK', kind: 'CONST', value: 2, min: 0.5, max: 2, step: 0.5, lo: 0.5, hi: 5, note: 'trailing stop multiple' });
    expect(trailAtrDefaultAxis(1.2)).toMatchObject({ min: 0.7, max: 1.7 });
    expect(trailAtrDefaultAxis(1)).toMatchObject({ min: 0.5, max: 1.5 });
    expect(trailAtrDefaultAxis(1.2, [{ name: '$TrailK' }]).name).toBe('$TrailK2');
  });
});

describe('automatic $TrailK axis and its fold (A-7, Q-v2-1)', () => {
  it('picking the stop in the only sell rule creates $TrailK (value = k) and links P.k', () => {
    const prev = draftOf([buy, { ...sell(), conditions: [{ ...stopCond(), condition: { ...stopCond().condition, right: { kind: 'SMA', n: 20, tf: 'RUN', offset: 0, value: '' } } }] }]);
    const { draft, note } = syncTrailAxis(prev, draftOf([buy, sell(2)]));
    expect(draft.axes).toEqual([expect.objectContaining({ name: '$TrailK', value: 2, min: 0.5, max: 2 })]);
    expect(draft.rules[1].conditions[0].links['right.k']).toEqual([{ sign: 1, axis: '$TrailK' }]);
    expect(note).toMatch(/^\$TrailK added/);
    expect(validateDraft(draft, { requireName: true }).ok).toBe(true);
    expect(ruleConditionCaption(draft.rules[1].conditions[0], 'DAY', draft.axes))
      .toBe('RUN close[0] < TRAIL_ATR_SINCE_ENTRY(close, 2 × ATR(14, DAY)) ($TrailK = 2)');
  });

  it('a hand unlink while the rule holds is kept (nothing re-created)', () => {
    const prev = draftOf([buy, sell(1.2)]);
    const next = draftOf([buy, sell(1.5)]);
    expect(syncTrailAxis(prev, next)).toEqual({ draft: next, note: null });
  });

  it('AX2: adding a second sell rule folds the axis: k = the axis value, link and axis removed, note', () => {
    const axis = { ...trailAtrDefaultAxis(1.2), value: 1.2 };
    const prev = draftOf([buy, sell(1.2, { 'right.k': [{ sign: 1, axis: '$TrailK' }] })], [axis]);
    const next = { ...prev, rules: [...prev.rules, rsiSell] };
    const { draft, note } = syncTrailAxis(prev, next);
    expect(draft.axes).toEqual([]);
    expect(draft.rules[1].conditions[0].links).toEqual({});
    expect(draft.rules[1].conditions[0].condition.right.k).toBe(1.2);
    expect(note).toBe('Multiple fixed at 1.2: the trailing stop is no longer the only exit.');
  });

  it('validateDraft: a P.k link when the stop is not the only exit is an error (TRAIL_ATR_AXIS)', () => {
    const axis = trailAtrDefaultAxis(1.2);
    const d = draftOf([buy, sell(1.2, { 'right.k': [{ sign: 1, axis: '$TrailK' }] }), rsiSell], [axis]);
    const v = validateDraft(d);
    expect(v.ok).toBe(false);
    expect(v.rules[1].conditions[0].join(' ')).toMatch(/only exit\. Fix the multiple, or remove the other sell rule R3\./);
  });

  it('the axis cap: no axis, a note', () => {
    const axes = Array.from({ length: 16 }, (_, i) => ({ name: `$A${i}`, kind: 'CONST', value: 1, min: 1, max: 1, step: 0.5, lo: '', hi: '', note: '' }));
    const prev = draftOf([buy]);
    const { draft, note } = syncTrailAxis(prev, draftOf([buy, sell(2)], axes), { maxAxes: 16 });
    expect(draft.axes).toHaveLength(16);
    expect(note).toMatch(/stays fixed/);
  });
});
