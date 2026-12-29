// An own Min channel width of any timeframe (screener logs/agents/architect_any_timeframe_v1.md §7, §17.1, §17.3;
// designer_any_timeframe_v1.md §2, §3, §6). The timeframes come from the fixture of GET /api/timeframes. The server says
// with `meta.channelMinWidth.ownTimeframes` for which of them it takes an own number.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import timeframes from '../fixtures/timeframes/timeframes.json';
import { setTimeframes } from '../../api/timeframes';
import { fromConstructedDTO, normalizeMeta, toConstructedRequest } from '../../api/constructedApi';
import { axisUsage, definitionSignature, newDraft, validateDraft } from '../../components/strategyConstructor/constructedFormat';
import {
  addableTimeframes, changeMinWidthUnitInDraft, commonTimeframes, minWidthFieldOfPath, minWidthFields, minWidthFor, minWidthParamLabel,
  newMinWidthAxis, removeOwnMinWidth, setMinWidthLink, strategyMinWidthText, takeAsMinWidth, wireSettingText,
} from '../../components/strategyConstructor/channelMinWidth';
import {
  addOwn, addableOwn, changeOnly, commitCondition, commitMinWidth, commitMinWidthRange, commitRange, fieldProblem, isEmptyField, noteHolds, paramsToRun,
  paramsWithFields, placeholderOf, removeOwn, runWidthModel, scopeText, searchWidthInstead, undo, unusedText, useAsMinWidth as takeAsInRun,
  widthLine, withoutEmptyWidths,
} from '../../components/strategyConstructor/runMinWidth';
import ChannelMinWidthField from '../../components/strategyConstructor/ChannelMinWidthField';
import { displayOpts, ruleText } from '../../utils/displayLabels';

const ALL = ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'];
const META = normalizeMeta({ channelMinWidth: { ownTimeframes: ALL } }).channelMinWidth;
const OLD_META = normalizeMeta({ channelMinWidth: { maxGridValues: 40 } }).channelMinWidth;
const M = 'channelMinWidth.pct';
const H = 'channelMinWidth.hour.pct';
const W = 'channelMinWidth.week.pct';
const X = 'R1.C2.min';
const plain = (t) => t?.replace(/\u00a0/g, ' ');
const p = (value, min = value, max = value, step = 1) => ({ value, min, max, step });
const channel = (pct = 0.05) => ({ coveragePct: 0.95, minBars: 5, minWidthPct: pct, minAgeBars: 0 });
const metric = (id, tf, m, bounds, own) => ({ id, links: {}, condition: { type: 'CHANNEL_METRIC', tf, level: 0, metric: m, min: null, max: null, ...bounds, channel: channel(own) } });
const width = (id, tf, min, own) => metric(id, tf, 'WIDTH_PCT', { min }, own);
const rule = (id, signalType, conditions) => ({ id, signalType, note: '', conditions });
const values = (params, ...names) => names.map((n) => params[n]?.value);

beforeEach(() => setTimeframes(timeframes));
afterEach(() => setTimeframes(timeframes));

// R1 reads Hour (the width condition), Day and Week
const THREE = [rule(1, 'LongOpen', [metric(1, 'DAY', 'POSITION', { max: 0.25 }), width(2, 'HOUR', 5), metric(3, 'WEEK', 'POSITION', { max: 0.5 })])];
const paramsOf = (extra = {}) => ({ [M]: p(5), 'R1.C1.max': p(0.25), [X]: p(5), 'R1.C3.max': p(0.5), ...extra });
const run = (params, { rules = THREE, setting = { unit: 'PCT', value: 5 }, tf = 'HOUR', own = ALL, extra = {} } = {}) => runWidthModel(
  fromConstructedDTO({ id: 1, version: 1, rules, channelMinWidth: setting, ...extra }), params, tf, own);

describe('run: the common number serves several timeframes', () => {
  it('the move changes it, the note names all timeframes and offers Change only Hour', () => {
    const params = paramsOf();
    const r = commitCondition(run(params), params, X, 1);
    expect(values(r.params, M, H, X)).toEqual([1, undefined, 1]);
    expect(plain(r.note.text)).toBe('Min channel width is now 1 % too (was 5 %), for Hour, Day and Week channels: channels are searched from 1 %. '
      + 'All rules read these channels, also the exits, so entries and exits change.');
    expect(r.note.only.tf).toBe('HOUR');
    expect(values(undo(r.params, r.note), M, X)).toEqual([5, 1]);
  });

  it('Change only Hour: the common number returns, Undo goes back to before the whole move', () => {
    const params = paramsOf();
    const r = commitCondition(run(params), params, X, 1);
    const only = changeOnly(run(r.params), r.params, r.note);
    expect(values(only.params, M, H, X)).toEqual([5, 1, 1]);
    expect(only.params[H]).toMatchObject({ paramName: H, min: 1, max: 1 });
    expect(plain(only.note.text)).toBe('Min channel width for Hour channels is now 1 % (was 5 %). Other timeframes keep 5 %.');
    expect(noteHolds(only.note, only.params)).toBe(true);
    const back = undo(only.params, only.note);
    expect(values(back, M, X)).toEqual([5, 1]);
    expect(back).not.toHaveProperty(H);
    expect(plain(only.note.undone)).toBe('Undone. Min channel width is 5 % for Hour, Day and Week channels.');
  });

  it('after Change only the way back up works on the own number and removes it at the old common one', () => {
    const params = paramsOf();
    const r = commitCondition(run(params), params, X, 1);
    const only = changeOnly(run(r.params), r.params, r.note);
    const up = commitCondition(run(only.params), only.params, X, 3, only.memory);
    expect(values(up.params, M, H, X)).toEqual([5, 3, 3]);
    expect(plain(up.note.text)).toMatch(/^Min channel width for Hour channels is now 3 % too \(was 5 %\): /);
    const top = commitCondition(run(up.params), up.params, X, 8, up.memory);
    expect(values(top.params, M, X)).toEqual([5, 8]);
    expect(top.params).not.toHaveProperty(H);
  });

  it('Change only is not offered: a server without own numbers, one timeframe, another timeframe moved too', () => {
    const params = paramsOf();
    expect(commitCondition(run(params, { own: [] }), params, X, 1).note.only).toBeNull();
    const one = [rule(1, 'LongOpen', [metric(1, 'RUN', 'POSITION', { max: 0.25 }), width(2, 'RUN', 5)])];
    const single = commitCondition(run(params, { rules: one }), params, X, 1);
    expect(single.note.only).toBeNull();
    expect(plain(single.note.text)).toMatch(/^Min channel width is now 1 % too \(was 5 %\): channels/);
    const two = [...THREE, rule(2, 'LongOpen', [width(1, 'DAY', 4)])];
    const more = paramsOf({ 'R2.C1.min': p(4) });
    const both = commitCondition(run(more, { rules: two }), more, X, 1);
    expect(values(both.params, M, X, 'R2.C1.min')).toEqual([1, 1, 1]);
    expect(plain(both.note.text)).toMatch(/\(was 5 %\), for Hour, Day and Week channels, and so is the width condition in R2 \(was 4 %\): /);
    expect(both.note.only).toBeNull();
  });
});

describe('run: common and own numbers', () => {
  it('a condition moves the own number of its timeframe only; Run TF is the timeframe of the run', () => {
    [THREE, [rule(1, 'LongOpen', [metric(1, 'DAY', 'POSITION', { max: 0.25 }), width(2, 'RUN', 5), metric(3, 'WEEK', 'POSITION', { max: 1 })])]].forEach((rules) => {
      const params = paramsOf({ [H]: p(3), [X]: p(3) });
      const r = commitCondition(run(params, { rules }), params, X, 1);
      expect(values(r.params, M, H, X)).toEqual([5, 1, 1]);
      expect(plain(r.note.text)).toMatch(/^Min channel width for Hour channels is now 1 % too \(was 3 %\): /);
      expect(r.note.only).toBeNull();
    });
  });

  it('a typed number moves only the covered conditions of its timeframes', () => {
    const rules = [...THREE, rule(2, 'LongOpen', [width(1, 'DAY', 5)])];
    const params = addOwn(run(paramsOf(), { rules }), paramsOf({ 'R2.C1.min': p(5) }), 'HOUR');
    const own = commitMinWidth(run(params, { rules }), params, H, 2);
    expect(values(own.params, M, H, X, 'R2.C1.min')).toEqual([5, 2, 2, 5]);
    expect(own.note.id).toBe('N2');
    const common = commitMinWidth(run(own.params, { rules }), own.params, M, 1);
    expect(values(common.params, M, H, X, 'R2.C1.min')).toEqual([1, 2, 2, 1]);
  });

  it('the lines and the button name the own number', () => {
    const params = paramsOf({ [H]: p(5), [X]: p(1) });
    const model = run(params);
    const line = widthLine(model, params, X);
    expect(plain(line.action.label)).toBe('Use 1 % as Min channel width for Hour channels');
    expect(values(takeAsInRun(model, params, X).params, M, H)).toEqual([5, 1]);
  });

  it('added: empty = the common number, not sent; clearing keeps it empty; Remove deletes it; nothing moves', () => {
    const before = paramsOf();
    const params = addOwn(run(before), before, 'HOUR');
    const model = run(params);
    expect(params[H]).toMatchObject({ value: null, min: null, max: null });
    expect(withoutEmptyWidths({ s: params }).s).toEqual(before);
    expect(paramsToRun({ s: params }, { s: model.dto }, 'HOUR', 'optimize').s).toEqual(before);
    expect(placeholderOf(model, params, H)).toBe('5');
    expect(scopeText(model, params, M)).toBe('For Hour, Day and Week channels.');
    expect(isEmptyField(model, params, H)).toBe(false);
    const typed = commitMinWidth(model, params, H, 7).params;
    expect(scopeText(run(typed), typed, M)).toBe('For Day and Week channels.');
    const cleared = commitMinWidth(run(typed), typed, H, null);
    expect(cleared.params[H]).toMatchObject({ value: null, min: null, max: null });
    expect(cleared.note).toBeNull();
    expect(values(cleared.params, M, X)).toEqual([5, 5]);
    expect(removeOwn(run(typed), typed, H)).toEqual(before);
  });

  it('stored: clearing puts the common number there as an ordinary one', () => {
    const setting = { unit: 'PCT', value: 5, hour: 1 };
    const params = paramsOf({ [H]: p(1), [X]: p(1) });
    const model = run(params, { setting });
    const r = commitMinWidth(model, params, H, null);
    expect(values(r.params, M, H, X)).toEqual([5, 5, 1]);
    expect(r.note).toBeNull();
    const later = commitMinWidth(run(r.params, { setting }), r.params, M, 8).params;
    expect(values(later, M, H)).toEqual([8, 5]);
    expect(removeOwn(model, params, H)).toBe(params);
    const ranged = { ...params, [M]: p(5, 4, 8, 2) };
    expect(commitRange(run(ranged, { setting }), ranged, H, 'min', null)[H]).toMatchObject({ min: 4, max: 8, step: 2 });
  });

  it('Optimize: a full own range takes only the conditions of its timeframe along, the common one the others', () => {
    const rules = [...THREE, rule(2, 'LongOpen', [width(1, 'DAY', 5)])];
    const before = paramsOf({ 'R2.C1.min': p(5) });
    const params = addOwn(run(before, { rules }), before, 'HOUR');
    const half = commitMinWidthRange(run(params, { rules }), params, H, 'min', 2);
    expect(half.note).toBeNull();
    expect(values(half.params, X, 'R2.C1.min')).toEqual([5, 5]);
    // the common range is edited while the own one is half typed: both keep their previous numbers
    const common = commitMinWidthRange(run(half.params, { rules }), half.params, M, 'min', 4, half.memory);
    expect(values(common.params, X, 'R2.C1.min')).toEqual([5, 4]);
    const own = commitMinWidthRange(run(common.params, { rules }), common.params, H, 'max', 6, common.memory);
    expect(own.params[H]).toMatchObject({ min: 2, max: 6 });
    expect(values(own.params, X, 'R2.C1.min')).toEqual([2, 4]);
    expect(plain(own.note.text)).toBe('The width condition in R1 is now 2 % (was 5 %), so only Min channel width for Hour channels is searched.');
    expect(own.note.at).toBe(H);
  });

  describe('Optimize: clearing a box never moves a condition', () => {
    /** Commits `[name, key, number]` one after another, with a fresh model each time as the form has. */
    const type = (start, edits, opts) => edits.reduce((r, [name, key, x]) => commitMinWidthRange(
      run(r.params, opts), r.params, name, key, x, r.memory, r.note), { params: start, note: null, memory: null });
    const stored = { setting: { unit: 'PCT', value: 5, hour: 10 } };

    it('stored: the common range is written, the condition stays; a new Min starts from the common number', () => {
      const params = paramsOf({ [H]: p(10), [X]: p(10) });
      ['min', 'max', 'step'].forEach((key) => {
        const r = type(params, [[H, key, null]], stored);
        expect(r.params[H]).toMatchObject({ value: 5, min: 5, max: 5 });
        expect(r.params[X]).toBe(params[X]);
        expect(r.note).toBeNull();
        // as in Backtest: 10 is above the common 5 now, a filter of its own
        const again = type(params, [[H, key, null], [H, 'min', 3]], stored);
        expect(again.params[H]).toMatchObject({ min: 3, max: 5 });
        expect(again.params[X]).toBe(params[X]);
      });
      const backtest = commitMinWidth(run(params, stored), params, H, null);
      expect(values(commitMinWidth(run(backtest.params, stored), backtest.params, H, 3, backtest.memory).params, H, X)).toEqual([3, 10]);
    });

    it('stored: the note of an earlier move ends when clearing puts another Min there', () => {
      const params = paramsOf({ [H]: p(10), [X]: p(10) });
      const r = type(params, [[H, 'min', 3], [H, 'max', null]], stored);
      expect(values(r.params, H, X)).toEqual([5, 3]);
      expect(r.note).toBeNull();
    });

    it('added: half cleared keeps the last right range, both cleared means the common number', () => {
      const params = paramsOf({ [H]: p(10), [X]: p(10) });
      const half = type(params, [[H, 'min', null]]);
      expect(half.params[X]).toBe(params[X]);
      const again = type(params, [[H, 'min', null], [H, 'min', 8]]);
      expect(values(again.params, H, X)).toEqual([8, 8]);
      expect(again.note.id).toBe('N4');
      const both = type(params, [[H, 'min', null], [H, 'max', null]]);
      expect(both.params[H]).toMatchObject({ value: null, min: null, max: null });
      expect(both.params[X]).toBe(params[X]);
      expect(type(both.params, [[H, 'min', 3], [H, 'max', 6]]).params[X]).toBe(params[X]);
    });
  });

  it('errors name the timeframe', () => {
    const params = paramsOf({ [H]: p(100) });
    expect(plain(fieldProblem(run(params), params, H, 'backtest'))).toBe('Min channel width, Hour, must be from 0 to below 100 %.');
    const half = commitRange(run(paramsOf({ [H]: { value: null, min: null, max: null, step: 1 } })), paramsOf({ [H]: { value: null, min: null, max: null, step: 1 } }), H, 'min', 1);
    expect(fieldProblem(run(half), half, H, 'optimize')).toBe('Enter both Min and Max, or clear both.');
    expect(commitRange(run(half), half, H, 'max', 3)[H]).toMatchObject({ value: 1, min: 1, max: 3 });
  });
});

describe('run: which numbers are shown', () => {
  const RUN_WEEK = [rule(1, 'LongOpen', [metric(1, 'RUN', 'POSITION', { max: 0.25 }), metric(2, 'WEEK', 'POSITION', { max: 0.5 })])];
  const params = { [M]: p(5), [H]: p(1), [W]: p(10), 'R1.C1.max': p(0.25), 'R1.C2.max': p(0.5) };
  const setting = { unit: 'PCT', value: 5, hour: 1, week: 10 };
  const seen = (tf, ps = params) => {
    const model = run(ps, { rules: RUN_WEEK, setting, tf });
    return { rows: Object.keys(paramsWithFields(model, ps)).filter((n) => n.startsWith('channelMinWidth')), unused: plain(unusedText(model, ps)), add: addableOwn(model, ps) };
  };

  it('only the numbers this run uses, the others in one line; they keep their values', () => {
    expect(seen('HOUR')).toEqual({ rows: [H, W], unused: 'Not used in this run: 5 % for other timeframes.', add: [] });
    expect(seen('DAY')).toEqual({ rows: [M, W], unused: 'Not used in this run: Hour 1 %.', add: ['DAY'] });
    expect(seen('WEEK')).toEqual({ rows: [W], unused: 'Not used in this run: 5 % for other timeframes, Hour 1 %.', add: [] });
  });

  it('one timeframe: one row, no line, no button', () => {
    const one = [rule(1, 'LongOpen', [metric(1, 'RUN', 'POSITION', { max: 0.25 })])];
    const ps = { [M]: p(5), 'R1.C1.max': p(0.25) };
    const model = run(ps, { rules: one });
    expect(Object.keys(paramsWithFields(model, ps))).toEqual([M, 'R1.C1.max']);
    expect([scopeText(model, ps, M), unusedText(model, ps), addableOwn(model, ps)]).toEqual(['', '', []]);
  });

  it('a server that does not say it takes own numbers: no button', () => {
    expect(OLD_META.ownTimeframes).toEqual([]);
    const ps = paramsOf();
    expect(addableOwn(run(ps, { own: OLD_META.ownTimeframes }), ps)).toEqual([]);
  });

  it('Optimize: a range on an unused number goes fixed, on a used one it stays; an untouched run is not changed', () => {
    const dto = run(params, { rules: RUN_WEEK, setting }).dto;
    const swept = { ...params, [H]: p(1, 1, 4), [W]: p(10, 8, 12) };
    const sent = paramsToRun({ s: swept }, { s: dto }, 'DAY', 'optimize').s;
    expect(sent[H]).toMatchObject({ value: 1, min: 1, max: 1 });
    expect(sent[W]).toBe(swept[W]);
    expect(paramsToRun({ s: params }, { s: dto }, 'DAY', 'optimize').s).toBe(params);
    expect(paramsToRun({ s: swept }, { s: dto }, 'DAY', 'backtest').s).toBe(swept);
    expect(paramsToRun({ s: swept }, {}, 'DAY', 'optimize').s).toBe(swept);
  });

  it('Search ... instead names the timeframes of the common number', () => {
    const ps = paramsOf({ [X]: p(1, 1, 5) });
    expect(plain(searchWidthInstead(run(ps), ps, X).note.text)).toMatch(/^Min channel width is now searched from 1 to 5 %, step 1, for Hour, Day and Week channels\. /);
  });

  it('a number on an axis the run does not use says so', () => {
    const linked = { ...setting, links: { hour: { terms: [{ sign: 1, axis: '$MinChannelWidthHour' }] } } };
    const axes = [{ name: '$MinChannelWidthHour', kind: 'CONST', value: 1, min: 1, max: 4, step: 1 }];
    const ps = { ...params, $MinChannelWidthHour: p(1, 1, 4) };
    delete ps[H];
    const model = run(ps, { rules: RUN_WEEK, setting: linked, tf: 'DAY', extra: { axes } });
    expect(scopeText(model, ps, '$MinChannelWidthHour', 'optimize')).toBe('$MinChannelWidthHour is not used in a run on Day: every value gives the same result.');
  });
});

describe('run: older strategies and × ATR', () => {
  it('different widths: own numbers only after a common one, and they go with it', () => {
    const extra = { savedMinWidth: { unit: 'PCT', value: null, ownValues: [5, 10] } };
    const ps = paramsOf();
    delete ps[M];
    expect(addableOwn(run(ps, { setting: null, extra }), ps)).toEqual([]);
    const typed = commitMinWidth(run(ps, { setting: null, extra }), ps, M, 6).params;
    expect(addableOwn(run(typed, { setting: null, extra }), typed)).toEqual(['HOUR', 'DAY', 'WEEK']);
    const own = commitMinWidth(run(addOwn(run(typed, { setting: null, extra }), typed, 'HOUR'), { setting: null, extra }), addOwn(run(typed, { setting: null, extra }), typed, 'HOUR'), H, 2).params;
    expect(commitMinWidth(run(own, { setting: null, extra }), own, M, null).params).not.toHaveProperty(M);
    expect(commitMinWidth(run(own, { setting: null, extra }), own, M, null).params).not.toHaveProperty(H);
  });

  it('an old case with .week.pct: its number is shown and moved as before', () => {
    const rules = [rule(1, 'LongOpen', [metric(1, 'DAY', 'POSITION', { max: 1 }), width(2, 'WEEK', 15, 0.15)])];
    const extra = { savedMinWidth: { unit: 'PCT', value: 10, week: 15, ownValues: [10, 15] } };
    const ps = { [M]: p(10), [W]: p(15), 'R1.C1.max': p(1), [X]: p(15) };
    const model = run(ps, { rules, setting: null, tf: 'DAY', own: [], extra });
    expect(Object.keys(paramsWithFields(model, ps)).slice(0, 2)).toEqual([M, W]);
    expect(model.fields.map((f) => f.added)).toEqual([false, false]);
    expect(values(commitCondition(model, ps, X, 12).params, M, W)).toEqual([10, 12]);
    expect(paramsToRun({ s: ps }, { s: model.dto }, 'DAY', 'optimize').s).toBe(ps);
  });

  it('× ATR: the own parameter carries the unit', () => {
    const A = 'channelMinWidth.atr';
    const ps = { [A]: p(7), 'R1.C1.max': p(0.25), [X]: p(5), 'R1.C3.max': p(0.5) };
    const setting = { unit: 'ATR', value: 7 };
    const added = addOwn(run(ps, { setting }), ps, 'WEEK');
    expect(Object.keys(added)).toContain('channelMinWidth.week.atr');
    const r = commitMinWidth(run(added, { setting }), added, 'channelMinWidth.week.atr', 5.5).params;
    expect(plain(fieldProblem(run(r, { setting }), { ...r, 'channelMinWidth.week.atr': p(0.5) }, 'channelMinWidth.week.atr', 'backtest')))
      .toMatch(/^Min channel width, Week, must be 1 × ATR or more\./);
    expect(scopeText(run(r, { setting }), r, A)).toBe('For Hour and Day channels.');
  });
});

describe('constructor: own numbers', () => {
  const draft = (setting, over = {}) => ({ ...newDraft(), id: 3, name: 'S', rules: THREE, channelMinWidth: setting, ...over });
  const field = (setting, rules = THREE, meta = META) => renderToStaticMarkup(createElement(ChannelMinWidthField, {
    setting, fields: minWidthFields(rules), meta, onChange: () => {}, onAddOwn: () => {}, onRemoveOwn: () => {}, onLink: () => {},
  }));

  it('Run TF: every timeframe the strategy can run on', () => {
    const f = minWidthFields([rule(1, 'LongOpen', [metric(1, 'RUN', 'POSITION', { max: 1 })])]);
    expect(f.tfs).toEqual(ALL);
    expect(addableTimeframes({ unit: 'PCT', value: 5, hour: '' }, f, META)).toEqual(['MIN5', 'DAY', 'WEEK', 'MONTH']);
    expect(addableTimeframes({ unit: 'PCT', value: 5 }, f, OLD_META)).toEqual([]); // a server that does not say
    expect(commonTimeframes({ unit: 'PCT', value: 5, hour: 1, week: '' }, f)).toEqual(['MIN5', 'DAY', 'WEEK', 'MONTH']);
    const ctx = { setting: { unit: 'PCT', value: 5, hour: 1 }, fields: f, unit: 'PCT' };
    ctx.valueFor = (tf) => minWidthFor(ctx.setting, f, tf);
    expect(strategyMinWidthText(ctx, 'RUN')).toBe('5 %, Hour 1 %');
    expect(strategyMinWidthText(ctx, 'HOUR')).toBe('1 %');
  });

  it('the states of the field', () => {
    expect(field({ unit: 'PCT', value: 5 })).toContain('Used for Hour, Day and Week channels. Narrower channels are skipped;');
    const own = field({ unit: 'PCT', value: 5, week: '', hour: 1 });
    expect(own.indexOf('Hour channels')).toBeLessThan(own.indexOf('Week channels'));
    expect(own).toMatch(/placeholder="5"[^>]*aria-label="Min channel width for Week channels"/);
    expect(own).toContain('+ Own number for Day');
    expect(field({ unit: 'PCT', value: 5, week: 3, hour: 1, day: 2 })).toContain('Not used now: every timeframe has its own number.');
    const one = field({ unit: 'PCT', value: 5 }, [rule(1, 'LongOpen', [metric(1, 'WEEK', 'POSITION', { max: 1 })])]);
    expect(one).toContain('Used for Week channels.');
    expect(one).not.toContain('Own number');
  });

  it('wire: set own numbers of readable timeframes, with their links; an empty one is no change', () => {
    const s = { unit: 'PCT', value: '5', hour: '1', week: '', month: 9 };
    expect(toConstructedRequest(draft(s)).channelMinWidth).toEqual({ unit: 'PCT', value: 5, hour: 1 });
    expect(definitionSignature(draft({ unit: 'PCT', value: 5, week: '' }))).toBe(definitionSignature(draft({ unit: 'PCT', value: 5 })));
    const wire = { unit: 'PCT', value: 5, hour: 1, links: { hour: { terms: [{ sign: 1, axis: '$MinChannelWidthHour' }] } } };
    const dto = fromConstructedDTO({ id: 3, rules: THREE, channelMinWidth: wire, axes: [{ name: '$MinChannelWidthHour', kind: 'CONST', value: 1, min: 1, max: 3, step: 1 }] });
    expect(toConstructedRequest(dto).channelMinWidth).toEqual(wire);
    expect(wireSettingText(wire, dto.axes)).toBe('Min channel width 5 %, Hour 1 %, search 1 to 3, step 1');
    expect(validateDraft(draft({ unit: 'PCT', value: 5, hour: 100 })).general).toContain('Hour channels must be from 0 to below 100 %.');
    expect(['channelMinWidth.hour', 'channelMinWidth.hour.pct', 'channelMinWidth.links.hour', 'channelMinWidth.pct'].map(minWidthFieldOfPath))
      .toEqual(['hour', 'hour', 'hour', 'value']);
    expect(minWidthParamLabel('channelMinWidth.min5.pct')).toBe('Min channel width, 5 Min, %');
  });

  it('✕ takes the link and its axis; a unit change removes every own number', () => {
    const axis = newMinWidthAxis([], 'hour', 1, META.pct);
    expect(axis).toMatchObject({ name: '$MinChannelWidthHour', note: 'Min channel width, Hour channels, % of price' });
    const d = draft(setMinWidthLink({ unit: 'PCT', value: 5, hour: 1, week: 9 }, 'hour', [{ sign: 1, axis: axis.name }]), { axes: [axis] });
    const removed = removeOwnMinWidth(d, 'hour', axisUsage(d.rules));
    expect([removed.channelMinWidth, removed.axes]).toEqual([{ unit: 'PCT', value: 5, week: 9 }, []]);
    const unit = changeMinWidthUnitInDraft(d, 'ATR', META, axisUsage(d.rules));
    expect([unit.draft.channelMinWidth, unit.draft.axes]).toEqual([{ unit: 'ATR', value: 3 }, []]);
    expect(unit.note.text).toContain('The own numbers for Hour and Week channels were removed: they were in % of price.');
  });

  it('Use as: the common number for all, Change only Hour, an own number when there is one', () => {
    const wide = [rule(1, 'LongOpen', [metric(1, 'DAY', 'POSITION', { max: 1 }), width(2, 'HOUR', 8), metric(3, 'WEEK', 'POSITION', { max: 1 })])];
    const d = draft({ unit: 'PCT', value: 5 }, { rules: wide });
    const r = takeAsMinWidth(d, 0, 1, undefined, META);
    expect(r.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 8 });
    expect(r.note.text).toMatch(/^Min channel width is now 8 % for Hour, Day and Week channels \(was 5 %\)\. The width condition in R1 was removed\./);
    expect(r.only.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 5, hour: 8 });
    expect(r.only.draft.rules).toEqual(r.draft.rules);
    expect(r.only.note).toMatchObject({ field: 'hour' });
    expect(r.only.note.text).toMatch(/^Min channel width for Hour channels is now 8 % \(was 5 %\)\. Other timeframes keep 5 %\. /);
    expect(takeAsMinWidth(d, 0, 1, undefined, OLD_META).only).toBeNull();
    const own = takeAsMinWidth({ ...d, channelMinWidth: { unit: 'PCT', value: 5, hour: 2 } }, 0, 1, undefined, META);
    expect(own.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 5, hour: 8 });
    expect(own.only).toBeNull();
    const atr = takeAsMinWidth({ ...d, channelMinWidth: { unit: 'ATR', value: 7, week: 6 } }, 0, 1, undefined, META);
    expect(atr.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 8 });
    expect(atr.only).toBeNull();
    expect(atr.note.text).toContain('The own number for Week channels was removed: it was in × ATR.');
  });

  it('texts of a run compare a condition with the number of its timeframe', () => {
    const opts = displayOpts(THREE, [], { kind: 'run', runTf: 'HOUR' }, { setting: { unit: 'PCT', value: 10, hour: 5 } });
    const text = ruleText(THREE[0], [], opts);
    expect(text.match(/channels from 5 % wide/g)).toHaveLength(2); // Day and Week, not Hour
  });
});
