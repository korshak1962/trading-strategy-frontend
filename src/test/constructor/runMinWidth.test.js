// Min channel width in Backtest / Optimize moves together with the width conditions (runMinWidth.js): the acceptance
// examples of screener logs/agents/business_analyst_channel_width_backtest_v1.md §10, the rules C1-C8 / O1-O3 and the
// texts of designer_channel_width_backtest_v1.md §5.
import { describe, expect, it } from 'vitest';
import { fromConstructedDTO } from '../../api/constructedApi';
import {
  commitCondition, commitMinWidth, commitMinWidthRange, commitRange, fieldLine, fieldProblem, fieldTooltipPrefix, hasPartialWidthRange, isEmptyField,
  isWidthConditionParam, isWidthLowerLimit, noteHolds, noteTouchedBy, paramsWithFields, refusedParam, runWidthModel, searchWidthInstead, undo,
  useAsMinWidth as takeAsMinWidth, useHere as lowerConditions, widthLine, withoutEmptyWidths,
} from '../../components/strategyConstructor/runMinWidth';
import { parseThresholdName, thresholdTextsOf } from '../../components/strategyConstructor/constructedFormat';
import { formatStrategyConfig } from '../../api/strategyApi';
import { readsFromDefinition } from '../../utils/barChannels';
import { buildChecklistModel, checklistAt } from '../../utils/ruleChecklist';

const M = 'channelMinWidth.pct';
const W = 'channelMinWidth.week.pct';
const A = 'channelMinWidth.atr';
const X = 'R1.C2.min';
const p = (value, min = value, max = value, step = 1) => ({ value, min, max, step, timeframe: 'DAY' });
const channel = (minWidthPct = 0.1) => ({ coveragePct: 0.95, minBars: 5, minWidthPct, minAgeBars: 0 });
const metric = (id, m, bounds, o = {}) => ({
  id, condition: { type: 'CHANNEL_METRIC', tf: o.tf || 'RUN', level: o.level || 0, metric: m, min: null, max: null, ...bounds, channel: channel(o.own) },
  ...(o.links ? { links: o.links } : {}), ...(o.fromFilter ? { fromFilter: o.fromFilter } : {}),
});
const rule = (id, signalType, conditions) => ({ id, signalType, conditions });
const width = (id, min, o) => metric(id, 'WIDTH_PCT', { min }, o);
const plain = (text) => text?.replace(/\u00a0/g, ' ');

const V4 = [
  rule(1, 'LongOpen', [metric(1, 'SLOPE_PCT_YEAR', { min: 12 }), width(2, 10), metric(3, 'POSITION', { max: 0.25 })]),
  rule(2, 'LongClose', [metric(1, 'POSITION', { min: 0.75 })]),
];
const saved = (value, ownValues = [value], week) => ({ unit: 'PCT', ...(value != null ? { value } : {}), ...(week != null ? { week } : {}), ownValues });
const dtoOf = (rules, extra = {}) => fromConstructedDTO({ id: 63, version: 4, name: 'S', rules, ...extra });
const setup = (rules, params, extra, tf = 'DAY') => {
  const dto = dtoOf(rules, extra);
  return { params, model: runWidthModel(dto, params, tf) };
};
const v4 = (m = 10, x = 10) => setup(V4, { [M]: p(m, 10), 'R1.C1.min': p(12), [X]: p(x, 10), 'R1.C3.max': p(0.25), 'R2.C1.min': p(0.75) }, { savedMinWidth: saved(10) });
const values = (params, ...names) => names.map((n) => params[n]?.value);

describe('Backtest: the condition takes Min channel width along (C1, C2)', () => {
  it('examples 1, 2: 10 / 10, L1; the condition 5 → 5 / 5 and N1', () => {
    const { model, params } = v4();
    expect(widthLine(model, params, X)).toMatchObject({ id: 'L1', action: null });
    expect(plain(widthLine(model, params, X).text)).toBe('Min channel width is 10 %, so this is true almost always.');
    const r = commitCondition(model, params, X, 5);
    expect(values(r.params, M, X)).toEqual([5, 5]);
    expect(r.note).toMatchObject({ id: 'N1', at: X, moved: [M] });
    expect(plain(r.note.text)).toBe('Min channel width is now 5 % too (was 10 %): channels are searched from 5 %. '
      + 'All rules read these channels, also the exits, so entries and exits change.');
    expect(r.note.text).toContain('5\u00a0%');
    expect(r.params['R1.C1.min']).toBe(params['R1.C1.min']);
  });

  it('example 3: Undo gives 10 / 5, L1a with the button, and the button does what C1 does', () => {
    const { model, params } = v4();
    const r = commitCondition(model, params, X, 5);
    const back = undo(r.params, r.note);
    expect(values(back, M, X)).toEqual([10, 5]);
    expect(plain(r.note.undone)).toBe('Undone. Min channel width is 10 %.');
    const line = widthLine(model, back, X);
    expect(line.id).toBe('L1a');
    expect(plain(line.text)).toBe('Channels are searched from 10 %, so a lower value here changes almost nothing.');
    expect(plain(line.action.label)).toBe('Use 5 % as Min channel width');
    const used = takeAsMinWidth(model, back, X);
    expect(values(used.params, M, X)).toEqual([5, 5]);
    expect(used.note.id).toBe('N1');
  });

  it('example 6: 5, 8, 12 give M 5, 8, 10; back to 10 restores 10 / 10', () => {
    const { model, params } = v4();
    let r = commitCondition(model, params, X, 5);
    r = commitCondition(model, r.params, X, 8, r.memory);
    expect(values(r.params, M, X)).toEqual([8, 8]);
    expect(plain(r.note.text)).toContain('is now 8 % too (was 10 %)');
    expect(values(undo(r.params, r.note), M, X)).toEqual([10, 8]);
    const up = commitCondition(model, r.params, X, 12, r.memory);
    expect(values(up.params, M, X)).toEqual([10, 12]);
    expect(up.note).toMatchObject({ id: 'N1b', undo: null });
    expect(plain(up.note.text)).toBe('Min channel width is back to 10 %.');
    expect(widthLine(model, up.params, X).id).toBe('L2');
    expect(commitCondition(model, r.params, X, 10, r.memory).params).toEqual(params);
  });

  it('example 7: 15 over 10 moves nothing; the same number moves nothing (10 / 5 after Undo)', () => {
    const { model, params } = v4();
    const r = commitCondition(model, params, X, 15);
    expect(values(r.params, M, X)).toEqual([10, 15]);
    expect(r.note).toBeNull();
    const s = v4(10, 5);
    expect(commitCondition(s.model, s.params, X, 5).params).toBe(s.params);
  });

  it('C7: outside the limits nothing moves and no line; 0 means every channel', () => {
    const { model, params } = v4();
    [-1, 100, 150].forEach((x) => {
      const r = commitCondition(model, params, X, x);
      expect(values(r.params, M, X)).toEqual([10, x]);
      expect(r.note).toBeNull();
      expect(widthLine(model, r.params, X)).toBeNull();
    });
    expect(values(commitCondition(model, params, X, 0).params, M, X)).toEqual([0, 0]);
  });

  it('a wrong number in between does not end the chain', () => {
    const { model, params } = v4();
    let r = commitCondition(model, params, X, 5);
    r = commitCondition(model, r.params, X, 150, r.memory);
    r = commitCondition(model, r.params, X, 8, r.memory);
    expect(values(r.params, M, X)).toEqual([8, 8]);
  });

  it('C8: the memory and the note are void once other numbers are in the form', () => {
    const { model, params } = v4();
    const r = commitCondition(model, params, X, 5);
    const loaded = { ...r.params, [M]: p(6, 10), [X]: p(6, 10) };
    expect(noteHolds(r.note, r.params)).toBe(true);
    expect(noteHolds(r.note, loaded)).toBe(false);
    expect(values(commitCondition(model, loaded, X, 8, r.memory).params, M, X)).toEqual([6, 8]);
    expect(noteTouchedBy(r.note, M)).toBe(true);
    expect(noteTouchedBy(r.note, 'R1.C1.min')).toBe(false);
  });

  it('edge 9.1: a second covered condition follows (N1c), returns with it, and Undo takes both back', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }), width(2, 10)]), rule(5, 'ShortOpen', [width(1, 8)])];
    const { model, params } = setup(rules, { [M]: p(10), [X]: p(10), 'R5.C1.min': p(8) }, { savedMinWidth: saved(10) });
    const r = commitCondition(model, params, X, 5);
    expect(values(r.params, M, X, 'R5.C1.min')).toEqual([5, 5, 5]);
    expect(r.note.id).toBe('N1c');
    expect(plain(r.note.text)).toMatch(/^Min channel width is now 5 % too \(was 10 %\), and so is the width condition in R5 \(was 8 %\): /);
    expect(values(undo(r.params, r.note), M, X, 'R5.C1.min')).toEqual([10, 5, 8]);
    const up = commitCondition(model, r.params, X, 9, r.memory);
    expect(values(up.params, M, X, 'R5.C1.min')).toEqual([9, 9, 8]);
  });
});

describe('Backtest: Min channel width takes the condition along (C3-C5)', () => {
  it('examples 4, 5: 5 / 5 with N2; then 10 in the condition stays (L2)', () => {
    const { model, params } = v4();
    const r = commitMinWidth(model, params, M, 5);
    expect(values(r.params, M, X)).toEqual([5, 5]);
    expect(r.note).toMatchObject({ id: 'N2', at: M, moved: [X] });
    expect(plain(r.note.text)).toBe('The width condition in R1 is now 5 % too (was 10 %). Otherwise R1 would give no signal while the channel is 5 to 10 % wide.');
    expect(values(undo(r.params, r.note), M, X)).toEqual([5, 10]);
    expect(plain(r.note.undone)).toBe('Undone. The width condition in R1 is 10 %.');
    const f = commitCondition(model, r.params, X, 10, r.memory);
    expect(values(f.params, M, X)).toEqual([5, 10]);
    expect(plain(widthLine(model, f.params, X).text)).toBe('Min channel width is 5 %. While the channel is 5 to 10 % wide, this rule gives no signal.');
  });

  it('several covered conditions (N2a); a filter above M stays', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }), width(2, 10)]), rule(5, 'LongOpen', [width(1, 8)]), rule(6, 'LongOpen', [width(1, 12)])];
    const { model, params } = setup(rules, { [M]: p(10), [X]: p(10), 'R5.C1.min': p(8), 'R6.C1.min': p(12) }, { savedMinWidth: saved(10) });
    const r = commitMinWidth(model, params, M, 5);
    expect(values(r.params, X, 'R5.C1.min', 'R6.C1.min')).toEqual([5, 5, 12]);
    expect(plain(r.note.text)).toBe('The width conditions in R1 (was 10 %) and R5 (was 8 %) are now 5 % too. Otherwise these rules would give no signal in narrower channels.');
  });

  it('C5: raising moves nothing, the line is L1a', () => {
    const { model, params } = v4();
    const r = commitMinWidth(model, params, M, 15);
    expect(values(r.params, M, X)).toEqual([15, 10]);
    expect(r.note).toBeNull();
    expect(widthLine(model, r.params, X).id).toBe('L1a');
  });

  it('a wrong number shows an error, moves nothing, and the last right one counts', () => {
    const { model, params } = v4(10, 15);
    const bad = commitMinWidth(model, params, M, 100);
    expect(plain(fieldProblem(model, bad.params, M, 'backtest'))).toBe('Min channel width must be from 0 to below 100 %.');
    expect(widthLine(model, bad.params, X)).toBeNull();
    expect(values(commitMinWidth(model, bad.params, M, 5, bad.memory).params, M, X)).toEqual([5, 15]);
    const s = v4();
    const b = commitMinWidth(s.model, s.params, M, 100);
    expect(values(commitMinWidth(s.model, b.params, M, 5, b.memory).params, M, X)).toEqual([5, 5]);
  });

  it('an empty box is refused where the strategy has one width', () => {
    const { model, params } = v4();
    expect(commitMinWidth(model, params, M, null).params).toBe(params);
  });
});

describe('what never moves', () => {
  it('example 8: v1 opened with 10 over 5: L2, nothing moved', () => {
    const { model, params } = v4(5, 10);
    expect(widthLine(model, params, X).id).toBe('L2');
    expect(commitCondition(model, params, X, 7).params[M].value).toBe(5);
  });

  it('exit, cover and block rules: L1 / L2 with their own words, no button', () => {
    const words = { LongClose: 'does not sell', ShortClose: 'does not cover', LongBlock: 'does not block' };
    Object.entries(words).forEach(([type, text]) => {
      const { model, params } = setup([rule(1, type, [metric(1, 'EXISTS', { min: 1 }), width(2, 10)])], { [M]: p(10), [X]: p(10) }, { savedMinWidth: saved(10) });
      const r = commitCondition(model, params, X, 5);
      expect(values(r.params, M, X)).toEqual([10, 5]);
      expect(widthLine(model, r.params, X)).toMatchObject({ id: 'L1', action: null });
      const down = commitMinWidth(model, params, M, 5);
      expect(values(down.params, M, X)).toEqual([5, 10]);
      expect(widthLine(model, down.params, X).text).toContain(text);
    });
  });

  it('"at most": L3 at or below M, no line above, never moves', () => {
    const max = 'R1.C1.max';
    const s = setup([rule(1, 'LongOpen', [metric(1, 'WIDTH_PCT', { max: 20 })])], { [M]: p(10), [max]: p(20) }, { savedMinWidth: saved(10) });
    expect(widthLine(s.model, s.params, max)).toBeNull();
    const r = commitCondition(s.model, s.params, max, 8);
    expect(values(r.params, M, max)).toEqual([10, 8]);
    expect(plain(widthLine(s.model, r.params, max).text)).toBe('Min channel width is 10 %, so there are almost no channels this narrow. This is almost never true.');
  });

  it('Min and Max: the Min moves, a Max at or below M gives L3', () => {
    const s = setup([rule(1, 'LongOpen', [metric(2, 'WIDTH_PCT', { min: 10, max: 12 })])], { [M]: p(10), [X]: p(10), 'R1.C2.max': p(12) }, { savedMinWidth: saved(10) });
    expect(values(commitCondition(s.model, s.params, X, 5).params, M, X)).toEqual([5, 5]);
    expect(isWidthConditionParam(s.model, s.params, 'R1.C2.max')).toBe(true);
    expect(widthLine(s.model, commitMinWidth(s.model, s.params, M, 15).params, X).id).toBe('L3');
  });

  it('parent channel and linked filter conditions: no line, no move (example 14)', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }), width(2, 5, { own: 0.05, fromFilter: 7 }), width(3, 10, { level: 1 })])];
    const { model, params } = setup(rules, { [M]: p(10), 'R1.C1.min': p(1), 'R1.C3.min': p(10) }, { savedMinWidth: saved(10) });
    const r = commitMinWidth(model, params, M, 8);
    expect(values(r.params, M, 'R1.C3.min')).toEqual([8, 10]);
    expect(r.note).toBeNull();
    expect(widthLine(model, r.params, 'R1.C3.min')).toBeNull();
    expect(isWidthConditionParam(model, params, X)).toBe(false);
  });

  it('a condition linked to an axis: only a line, under the axis', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }), width(2, 5, { links: { min: { terms: [{ sign: 1, axis: '$Gap' }] } } })])];
    const axes = [{ name: '$Gap', kind: 'CONST', value: 5, min: 5, max: 5, step: 1 }];
    const { model, params } = setup(rules, { $Gap: p(12), [M]: p(10) }, { savedMinWidth: saved(10), axes });
    expect(plain(widthLine(model, params, '$Gap').text)).toBe('Width condition in R1: Min channel width is 10 %. While the channel is 10 to 12 % wide, this rule gives no signal.');
    const r = commitMinWidth(model, params, M, 5);
    expect(values(r.params, M, '$Gap')).toEqual([5, 12]);
  });

  it('Min channel width from an axis: a line with its name, no button', () => {
    const extra = {
      channelMinWidth: { unit: 'PCT', value: 10, links: { value: { terms: [{ sign: 1, axis: '$MinChannelWidth' }] } } },
      axes: [{ name: '$MinChannelWidth', kind: 'CONST', value: 10, min: 10, max: 10, step: 1 }],
    };
    const { model, params } = setup(V4, { $MinChannelWidth: p(10), [X]: p(5) }, extra);
    const line = widthLine(model, params, X);
    expect(line).toMatchObject({ id: 'L1a', action: null });
    expect(line.text).toContain('Min channel width comes from $MinChannelWidth.');
    expect(values(commitCondition(model, params, X, 4).params, '$MinChannelWidth', X)).toEqual([10, 4]);
  });
});

describe('units and Channel width comparisons', () => {
  const atrRule = (k) => rule(1, 'LongOpen', [{
    id: 1, condition: {
      type: 'COMPARE', op: 'GTE', tolerancePct: 0, left: { kind: 'CH_WIDTH', tf: 'RUN', offset: 0, level: 0, channel: channel() },
      right: { kind: 'CONST', value: 0 }, margin: { sign: 'PLUS', k, of: { kind: 'ATR', n: 14, tf: 'RUN', offset: 0 } },
    },
  }, width(2, 10)]);
  const K = 'R1.C1.margin.k';
  const atr = (k) => setup([atrRule(k)], { [A]: p(7), 'R1.C1.right.const': p(0), 'R1.C1.tolerancePct': p(0), [K]: p(k), [X]: p(10) }, { channelMinWidth: { unit: 'ATR', value: 7 } });

  it('example 15: % under a setting in × ATR is L4 and moves nothing', () => {
    const { model, params } = atr(7);
    expect(plain(widthLine(model, params, X).text)).toBe('Min channel width is 7 × ATR. This condition is checked on top of it: '
      + 'while the channel is narrower than 10 %, the rule gives no signal.');
    expect(commitCondition(model, params, X, 5).params[A].value).toBe(7);
  });

  it('"at least k × ATR 14" moves in × ATR; below 1 nothing moves (L1, no button)', () => {
    const { model, params } = atr(7);
    const r = commitCondition(model, params, K, 6);
    expect(values(r.params, A, K, X)).toEqual([6, 6, 10]);
    expect(plain(r.note.text)).toContain('is now 6 × ATR too (was 7 × ATR)');
    const low = commitCondition(model, params, K, 0.5);
    expect(values(low.params, A, K)).toEqual([7, 0.5]);
    expect(widthLine(model, low.params, K)).toMatchObject({ id: 'L1', action: null });
  });

  it('Optimize in × ATR: a Min below takes "at least k × ATR 14" along, the condition in % stays', () => {
    const { model, params } = atr(7);
    const type = (...edits) => edits.reduce((r, [key, x]) => commitMinWidthRange(model, r.params, A, key, x, r.memory, r.note), { params, note: null, memory: null });
    const r = type(['min', 5]);
    expect(r.params[A]).toMatchObject({ min: 5, max: 7 });
    expect(r.params[K]).toMatchObject({ value: 5, min: 5, max: 5 });
    expect(r.params[X]).toBe(params[X]);
    expect(plain(r.note.text)).toBe('The width condition in R1 is now 5 × ATR (was 7 × ATR), so only Min channel width is searched.');
    expect(undo(r.params, r.note)[K]).toEqual(params[K]);
    // 0.5 is below the limit of × ATR (1): nothing moves until the number is right
    const wrong = type(['min', 0.5]);
    expect(wrong.note).toBeNull();
    expect(wrong.params[K]).toBe(params[K]);
    const right = type(['min', 0.5], ['min', 6]).params;
    expect([right[A].min, right[K].min, right[K].max]).toEqual([6, 6, 6]);
  });

  it('Channel width in % against a number is the same as Width, % of price', () => {
    const c = { id: 1, condition: { type: 'COMPARE', op: 'GT', tolerancePct: 0, left: { kind: 'CH_WIDTH', mode: 'PCT', tf: 'RUN', offset: 0, level: 0, channel: channel() }, right: { kind: 'CONST', value: 10 } } };
    const N = 'R1.C1.right.const';
    const { model, params } = setup([rule(1, 'LongOpen', [c])], { [M]: p(10), [N]: p(10), 'R1.C1.tolerancePct': p(0) }, { savedMinWidth: saved(10) });
    expect(values(commitCondition(model, params, N, 5).params, M, N)).toEqual([5, 5]);
    expect(isWidthLowerLimit(model, params, N)).toBe(true);
  });
});

describe('older strategies: which fields', () => {
  it('no savedMinWidth (an older backend) or no own channel read: no model', () => {
    expect(runWidthModel(dtoOf(V4), {}, 'DAY')).toBeNull();
    expect(runWidthModel(dtoOf([rule(1, 'LongOpen', [width(1, 10, { fromFilter: 7 })])]), {}, 'DAY')).toBeNull();
    expect(runWidthModel(dtoOf(V4, { channelMinWidth: { unit: 'PCT', value: 10 } }), {}, 'DAY')).toBeNull();
    expect(runWidthModel(undefined, {}, 'DAY')).toBeNull();
    const params = { [X]: p(10) };
    expect(paramsWithFields(null, params)).toBe(params);
  });

  it('a stored config without the parameter shows the saved number and takes it only when typed', () => {
    const { model, params } = setup(V4, { [X]: p(10) }, { savedMinWidth: saved(10) });
    expect(Object.keys(paramsWithFields(model, params))).toEqual([M, X]);
    expect(paramsWithFields(model, params)[M]).toMatchObject({ value: 10, min: 10, max: 10 });
    const r = commitCondition(model, params, X, 5);
    expect(r.params[M]).toMatchObject({ paramName: M, value: 5, timeframe: 'DAY' });
    expect(undo(r.params, r.note)).not.toHaveProperty(M);
  });

  const TWO = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }, { own: 0.05 }), width(2, 7, { own: 0.1 })])];
  const two = () => setup(TWO, { 'R1.C1.min': p(1), [X]: p(7) }, { savedMinWidth: saved(null, [5, 10]) });

  it('example 13: different widths - an empty field with T2, a number for all, cleared again', () => {
    const { model, params } = two();
    expect(paramsWithFields(model, params)[M].value).toBeNull();
    expect(plain(fieldLine(model, params, M).text)).toBe('5 % and 10 %, set in each condition. A number here is used for all of them.');
    expect(plain(fieldLine(model, params, M, 'optimize').text)).toContain('A number or range here');
    const r = commitMinWidth(model, params, M, 8);
    expect(values(r.params, M, X)).toEqual([8, 7]);
    expect(plain(fieldLine(model, r.params, M).text)).toBe('Used for all conditions. Saved: 5 % and 10 %; clear the box to return to them.');
    expect(commitMinWidth(model, r.params, M, null).params).toEqual(params);
  });

  it('the empty field: a condition below its own width gives L1a; the button fills the box (N1a), Undo empties it', () => {
    const { model, params } = two();
    expect(commitCondition(model, params, X, 6).params).not.toHaveProperty(M);
    const line = widthLine(model, params, X);
    expect(line.id).toBe('L1a');
    expect(plain(line.text)).toContain('Channels are searched from 10 %');
    const r = takeAsMinWidth(model, params, X);
    expect(values(r.params, M, X)).toEqual([7, 7]);
    expect(plain(r.note.text)).toMatch(/^Min channel width is now 7 % for all conditions \(was 5 % and 10 %\): channels are searched from 7 %\./);
    expect(undo(r.params, r.note)).toEqual(params);
  });

  it('tooltips T1 / T1a name the saved numbers', () => {
    expect(plain(fieldTooltipPrefix(v4().model, M))).toBe('This strategy was saved with 10 % in the Channel detector of each condition. '
      + 'Change it here to use another width for all its rules in this run; the saved strategy stays as it is. ');
    expect(plain(fieldTooltipPrefix(two().model, M))).toMatch(/^The conditions of this strategy were saved with 5 % and 10 %\. Type a number/);
  });

  it('W6: a WEEK condition moves only the Week number, a DAY one only the Day number; Run TF follows the run', () => {
    const rules = [rule(1, 'LongOpen', [width(1, 10, { tf: 'DAY' }), width(2, 15, { tf: 'WEEK', own: 0.15 })])];
    const params = { [M]: p(10), [W]: p(15), 'R1.C1.min': p(10), [X]: p(15) };
    const { model } = setup(rules, params, { savedMinWidth: saved(10, [10, 15], 15) });
    const week = commitCondition(model, params, X, 12);
    expect(values(week.params, M, W)).toEqual([10, 12]);
    expect(plain(week.note.text)).toMatch(/^Min channel width for Week channels is now 12 % too \(was 15 %\)/);
    expect(values(commitCondition(model, params, 'R1.C1.min', 6).params, M, W)).toEqual([6, 15]);
    const s = { channelMinWidth: { unit: 'PCT', value: 10, week: 15 } };
    const run = [rule(1, 'LongOpen', [width(1, 9), metric(2, 'EXISTS', { min: 1 }, { tf: 'WEEK' })])];
    const pr = { [M]: p(10), [W]: p(15), 'R1.C1.min': p(9), 'R1.C2.min': p(1) };
    expect(values(commitCondition(setup(run, pr, s, 'DAY').model, pr, 'R1.C1.min', 6).params, M, W)).toEqual([6, 15]);
    expect(values(commitCondition(setup(run, pr, s, 'WEEK').model, pr, 'R1.C1.min', 6).params, M, W)).toEqual([10, 6]);
  });
});

describe('Optimize: lines and buttons', () => {
  it('example 10: the condition 4 to 12 step 2 gives L5; the click moves the range (N3), Undo takes all back', () => {
    const { model, params: q } = v4();
    const params = commitRange(model, commitRange(model, commitRange(model, q, X, 'min', 4), X, 'max', 12), X, 'step', 2);
    expect(params[M]).toBe(q[M]);
    const line = widthLine(model, params, X, 'optimize');
    expect(plain(line.text)).toBe('Channels are searched from 10 %, so values below 10 % give almost the same result. '
      + 'To search the width itself, give Min channel width the range.');
    expect(line.action.label).toBe('Search Min channel width instead');
    const r = searchWidthInstead(model, params, X);
    expect(r.params[M]).toMatchObject({ min: 4, max: 12, step: 2 });
    expect(r.params[X]).toMatchObject({ value: 4, min: 4, max: 4 });
    expect(plain(r.note.text)).toBe('Min channel width is now searched from 4 to 12 %, step 2. The width condition in R1 is fixed at 4 %, so it adds nothing.');
    expect(widthLine(model, r.params, X, 'optimize').id).toBe('L1');
    expect(undo(r.params, r.note)).toEqual(params);
  });

  it('more than 40 values: the red line', () => {
    const { model, params } = v4();
    const r = searchWidthInstead(model, { ...params, [X]: p(1, 1, 50, 1) }, X);
    expect(fieldProblem(model, r.params, M, 'optimize')).toBe('Min channel width can take at most 40 values in one search. Use a larger step.');
  });

  it('example 11: Min channel width 4 to 12 over the condition 10 gives L6; the click fixes it at 4 (N4)', () => {
    const { model, params: q } = v4();
    const params = { ...q, [M]: p(10, 4, 12, 2) };
    expect(widthLine(model, params, X, 'optimize')).toBeNull();
    const line = fieldLine(model, params, M, 'optimize');
    expect(plain(line.text)).toBe('While Min channel width is below 10 %, R1 gives no signal for channels narrower than 10 %. '
      + 'Use 4 % in R1 so that only Min channel width is searched.');
    expect(plain(line.action.label)).toBe('Use 4 % in R1');
    const r = lowerConditions(model, params, M);
    expect(r.params[X]).toMatchObject({ min: 4, max: 4 });
    expect(plain(r.note.text)).toBe('The width condition in R1 is now 4 % (was 10 %), so only Min channel width is searched.');
    expect(fieldLine(model, r.params, M, 'optimize')).toBeNull();
  });

  it('both fixed: L1a with the button, it sets Min = Max', () => {
    const { model, params: q } = v4();
    const params = { ...q, [X]: p(5) };
    expect(widthLine(model, params, X, 'optimize').id).toBe('L1a');
    expect(takeAsMinWidth(model, params, X, 'optimize').params[M]).toMatchObject({ value: 5, min: 5, max: 5 });
  });

  it('an exit rule: L5 without its second sentence and without a button', () => {
    const { model, params } = setup([rule(1, 'LongClose', [metric(1, 'EXISTS', { min: 1 }), width(2, 10)])], { [M]: p(10), [X]: p(10, 4, 12, 2) }, { savedMinWidth: saved(10) });
    const line = widthLine(model, params, X, 'optimize');
    expect(line.action).toBeNull();
    expect(plain(line.text)).toBe('Channels are searched from 10 %, so values below 10 % give almost the same result.');
  });

  it('different widths: a range needs both ends, half of it never reaches the request', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }, { own: 0.05 }), width(2, 10, { own: 0.1 })])];
    const { model, params } = setup(rules, { 'R1.C1.min': p(1), [X]: p(10) }, { savedMinWidth: saved(null, [5, 10]) });
    expect(isEmptyField(model, params, M)).toBe(true);
    const half = commitRange(model, params, M, 'min', 4);
    expect(fieldProblem(model, half, M, 'optimize')).toBe('Enter both Min and Max, or clear both.');
    expect(hasPartialWidthRange({ k: half })).toBe(true);
    expect(withoutEmptyWidths({ k: half }).k).not.toHaveProperty(M);
    const day = new Date(2026, 0, 2);
    expect(formatStrategyConfig('SPY', 'DAY', day, day, { k: half }).strategyNameToParams.k).toEqual(params);
    expect(commitMinWidth(model, half, M, 8).params[M]).toMatchObject({ value: 8, min: 8, max: 8 });
    const full = commitRange(model, half, M, 'max', 12);
    expect(full[M]).toMatchObject({ value: 4, min: 4, max: 12, step: 1 });
    expect(withoutEmptyWidths({ k: full }).k[M]).toBe(full[M]);
    expect(commitRange(model, commitRange(model, full, M, 'min', null), M, 'max', null)).toEqual(params);
  });
});

describe('Optimize: Min channel width takes the fixed condition along (C3)', () => {
  /** Types `[key, number]` one after another, keeping memory and note as the form does. */
  const type = (model, params, edits, name = M) => edits.reduce(
    (r, [key, x]) => commitMinWidthRange(model, r.params, name, key, x, r.memory, r.note), { params, note: null, memory: null });
  const range = (params, name) => [params[name].min, params[name].max];

  it('10 / 10, Min 8: the condition is 8 / 8 with N4; Undo gives 10 / 10 and L6, the typed 8 stays', () => {
    const { model, params } = v4();
    const r = type(model, params, [['min', 8]]);
    expect([range(r.params, M), range(r.params, X)]).toEqual([[8, 10], [8, 8]]);
    expect(r.note).toMatchObject({ id: 'N4', at: M, moved: [X] });
    expect(plain(r.note.text)).toBe('The width condition in R1 is now 8 % (was 10 %), so only Min channel width is searched.');
    expect(noteHolds(r.note, r.params)).toBe(true);
    const back = undo(r.params, r.note);
    expect(back[X]).toEqual(params[X]);
    expect(range(back, M)).toEqual([8, 10]);
    expect(plain(fieldLine(model, back, M, 'optimize').action.label)).toBe('Use 8 % in R1');
  });

  it('Min first, then Max and Step: the note and its Undo stay', () => {
    const { model, params } = v4();
    const r = type(model, params, [['min', 4], ['max', 12], ['step', 2]]);
    expect(r.params[M]).toMatchObject({ min: 4, max: 12, step: 2 });
    expect(r).toMatchObject({ kept: true, note: { id: 'N4' } });
    expect(noteHolds(r.note, r.params)).toBe(true);
    expect(undo(r.params, r.note)[X]).toEqual(params[X]);
    // a wrong Max in between, and a Max that ends the search
    expect(noteHolds(type(model, params, [['min', 4], ['max', 150], ['max', 12]]).note, { ...r.params, [M]: { ...r.params[M], step: 1 } })).toBe(true);
    const fixed = type(model, params, [['min', 8], ['max', 8]]);
    expect(plain(fixed.note.text)).toBe('The width condition in R1 is now 8 % too (was 10 %). Otherwise R1 would give no signal while the channel is 8 to 10 % wide.');
    // the next Min ends it
    expect(type(model, params, [['min', 8], ['min', 9]]).note).toBeNull();
  });

  it('Max first, also below Min: the condition moves once the range is right', () => {
    const { model, params } = v4();
    const up = type(model, params, [['max', 12]]);
    expect(up.note).toBeNull();
    expect(range(type(model, up.params, [['min', 4]]).params, X)).toEqual([4, 4]);
    const half = type(model, params, [['max', 8]]);
    expect(half.note).toBeNull();
    expect(half.params[X]).toBe(params[X]);
    const r = commitMinWidthRange(model, half.params, M, 'min', 4, half.memory);
    expect([range(r.params, M), range(r.params, X)]).toEqual([[4, 8], [4, 4]]);
    expect(r.note.id).toBe('N4');
  });

  it('a Min above Max or outside the limits in between does not count as the previous number', () => {
    [12, 150, -1].forEach((wrong) => {
      const filter = v4(10, 11);
      const f = type(filter.model, filter.params, [['min', wrong], ['min', 8]]);
      expect(f.params[X]).toBe(filter.params[X]);
      const covered = v4();
      const bad = type(covered.model, covered.params, [['min', wrong]]);
      expect(bad.params[X]).toBe(covered.params[X]);
      expect(range(commitMinWidthRange(covered.model, bad.params, M, 'min', 8, bad.memory).params, X)).toEqual([8, 8]);
      // other numbers were loaded meanwhile: nothing is remembered
      const loaded = { ...bad.params, [M]: p(10, 20, 15) };
      expect(range(commitMinWidthRange(covered.model, loaded, M, 'min', 8, bad.memory).params, X)).toEqual([10, 10]);
    });
  });

  it('a condition above M is a filter: it stays, also raised after a move and M edited again', () => {
    const s = v4(5, 10);
    expect(type(s.model, s.params, [['min', 4]]).params[X]).toBe(s.params[X]);
    const { model, params } = v4();
    const r = type(model, params, [['min', 8]]);
    const raised = ['max', 'min'].reduce((acc, key) => commitMinWidthRange(model, acc, X, key, 10).params, r.params);
    const again = type(model, raised, [['min', 6]]);
    expect(range(again.params, X)).toEqual([10, 10]);
    expect(again.note).toBeNull();
    expect(fieldLine(model, again.params, M, 'optimize').id).toBe('L6');
  });

  it('a condition with its own range, and raising M, move nothing', () => {
    const { model, params: q } = v4();
    const params = { ...q, [X]: p(6, 6, 10) };
    expect(type(model, params, [['min', 4]]).params[X]).toBe(params[X]);
    expect(type(model, q, [['max', 14], ['min', 12]]).params[X]).toBe(q[X]);
  });

  it('several conditions: both named; exit, "at most", parent, filter and linked ones stay', () => {
    const rules = [
      rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }), width(2, 10), width(3, 10, { level: 1 }), width(4, 10, { fromFilter: 7 })]),
      rule(2, 'LongClose', [width(1, 10)]), rule(3, 'LongOpen', [metric(1, 'WIDTH_PCT', { max: 10 })]),
      rule(4, 'LongOpen', [width(1, 9, { links: { min: { terms: [{ sign: 1, axis: '$Gap' }] } } })]), rule(5, 'ShortOpen', [width(1, 9)]),
    ];
    const params = { [M]: p(10), [X]: p(10), 'R1.C3.min': p(10), 'R2.C1.min': p(10), 'R3.C1.max': p(10), $Gap: p(9), 'R5.C1.min': p(9) };
    const { model } = setup(rules, params, { savedMinWidth: saved(10), axes: [{ name: '$Gap', kind: 'CONST', value: 9, min: 9, max: 9, step: 1 }] });
    const r = type(model, params, [['min', 8]]);
    expect(values(r.params, X, 'R1.C3.min', 'R2.C1.min', 'R3.C1.max', '$Gap', 'R5.C1.min')).toEqual([8, 10, 10, 10, 9, 8]);
    expect(plain(r.note.text)).toBe('The width conditions in R1 (was 10 %) and R5 (was 9 %) are now 8 %, so only Min channel width is searched.');
  });

  it('typing the condition below M moves nothing (L5)', () => {
    const { model, params } = v4();
    const r = commitMinWidthRange(model, params, X, 'min', 4);
    expect(r.note).toBeNull();
    expect(r.params[M]).toBe(params[M]);
    expect(widthLine(model, r.params, X, 'optimize').id).toBe('L5');
  });

  it('different widths: nothing with half a range; the full one takes what each condition had covered', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }, { own: 0.05 }), width(2, 10, { own: 0.1 })]), rule(2, 'LongOpen', [width(1, 7, { own: 0.05 })])];
    const { model, params } = setup(rules, { 'R1.C1.min': p(1), [X]: p(10), 'R2.C1.min': p(7) }, { savedMinWidth: saved(null, [5, 10]) });
    [[['min', 4], ['max', 12]], [['max', 12], ['min', 4]]].forEach((edits) => {
      const half = type(model, params, edits.slice(0, 1));
      expect(half.params[X]).toBe(params[X]);
      const r = type(model, params, edits);
      expect(values(r.params, M, X, 'R2.C1.min')).toEqual([4, 4, 7]);
      expect(r.note.id).toBe('N4');
      expect(undo(r.params, r.note)[X]).toEqual(params[X]);
    });
  });

  it('different widths: clearing moves nothing; one end retyped starts from the last range, both ends from nothing', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }, { own: 0.05 }), width(2, 10, { own: 0.1 })])];
    const { model, params } = setup(rules, { 'R1.C1.min': p(1), [X]: p(10), [M]: p(10) }, { savedMinWidth: saved(null, [5, 10]) });
    [[['min', null]], [['max', null]], [['min', null], ['max', null]]].forEach((edits) => {
      const r = type(model, params, edits);
      expect(r.params[X]).toBe(params[X]);
      expect(r.note).toBeNull();
    });
    expect(range(type(model, params, [['min', null], ['min', 8]]).params, X)).toEqual([8, 8]);
    expect(range(type(model, params, [['min', null], ['max', null], ['min', 8], ['max', 12]]).params, X)).toEqual([8, 8]);
  });

  it('a common number that must not be empty: clearing changes nothing and keeps the note', () => {
    const { model, params } = v4();
    const r = type(model, params, [['min', 8], ['max', null]]);
    expect([range(r.params, M), range(r.params, X)]).toEqual([[8, 10], [8, 8]]);
    expect(r.note.id).toBe('N4');
  });
});

describe('labels, chart', () => {
  it('readable names of the thresholds, one form everywhere', () => {
    const texts = thresholdTextsOf(dtoOf([rule(1, 'LongOpen', [
      metric(1, 'SLOPE_PCT_YEAR', { min: 1 }), width(2, 10), metric(3, 'EXISTS', { min: 1 }, { level: 1 }), metric(4, 'POSITION', { max: 1 }, { level: 2 }),
      { id: 5, condition: { type: 'COMPARE', op: 'LT', left: { kind: 'CH_WIDTH', mode: 'PCT', tf: 'RUN', level: 1, channel: channel() }, right: { kind: 'CONST', value: 3 } } },
    ])]).rules);
    const label = (n) => parseThresholdName(n, texts).label;
    expect(label('R1.C1.min')).toBe('R1 · 1 · Slope, % per year, min');
    expect(label(X)).toBe('R1 · 2 · Width, % of price, min');
    expect(label('R1.C3.min')).toBe('R1 · 3 · Channel exists, min (parent)');
    expect(label('R1.C4.max')).toBe('R1 · 4 · Position in channel, max (grandparent)');
    expect(label('R1.C5.right.const')).toBe('R1 · 5 · Channel width, % of price, max (parent)');
    expect(label('R1.C5.tolerancePct')).toBe('R1 · 5 · tolerance %');
  });

  it('barChannels: a run at 5 % finds the conditions saved with 10 % through readBy', () => {
    const structure = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05 };
    const source = { strategy: 'Constructed:63@4', strategyKey: 'Constructed:63@4', timeFrame: 'DAY', channelTimeFrame: 'DAY', depths: [0], structure };
    const rules = [rule(1, 'LongOpen', [metric(1, 'EXISTS', { min: 1 }, { level: 1 }), width(2, 5)])];
    expect(readsFromDefinition(dtoOf(rules), { ...source, readBy: ['R1.C1', 'R1.C2'] }).map((r) => r.level)).toEqual([0, 1]);
  });

  it('the checklist carries the width line of the run', () => {
    const chart = {
      prices: [{ date: '2026-01-02T09:00:00', open: 1, high: 1, low: 1, close: 1 }],
      ruleChecklist: [
        { strategyKey: 'a', channelWidthText: 'Min channel width 5 %: narrower channels are skipped.', rules: [] }, { strategyKey: 'b', rules: [] },
      ],
    };
    const model = buildChecklistModel(chart);
    const ms = [...model.barIndexByMs.keys()][0];
    expect(checklistAt(model, ms).map((s) => s.channelWidthText)).toEqual(['Min channel width 5 %: narrower channels are skipped.', null]);
  });
});

describe('a number the server refused', () => {
  const problem = { path: 'channelMinWidth.hour.pct', text: 'Backtest failed: “A” v1: Hour is not read.', reason: 'CHANNEL_MIN_WIDTH_TF' };
  const own = { 'channelMinWidth.pct': { value: 5 }, 'channelMinWidth.hour.pct': { value: 1 } };

  it('stands at its row, without the name of the failed action', () => {
    expect(refusedParam(problem, { A: own, B: {} })).toEqual({ strategyName: 'A', paramName: problem.path, text: '“A” v1: Hour is not read.' });
  });

  it('marks nothing when it is about something else or when two strategies have the number', () => {
    expect(refusedParam({ ...problem, path: 'R1.C1.left' }, { A: own })).toBeNull();
    expect(refusedParam(problem, { A: own, B: own })).toBeNull();
    expect(refusedParam(null, { A: own })).toBeNull();
  });
});
