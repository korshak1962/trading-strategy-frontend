// One Min channel width per strategy, stage 3 (the number as an optimizer parameter): screener
// logs/agents/architect_channel_min_width_v1.md §2 (links), §6, §8, §9 and designer_channel_min_width_v1.md §2.4-§2.6,
// §8, §10 (marks [3]). The backend is built against the same contract: `channelMinWidth.links.value|week = {terms:
// [{sign: 1, axis}]}`, parameter names `channelMinWidth.pct` / `.week.pct` / `.atr` / `.week.atr`, at most 40 values.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fromConstructedDTO, normalizeMeta, toConstructedRequest } from '../../api/constructedApi';
import {
  axisUsage, definitionSignature, groupThresholds, newDraft, validateDraft,
} from '../../components/strategyConstructor/constructedFormat';
import {
  changeMinWidthUnitInDraft, dropHiddenMinWidthLinks, dropMinWidthLinks, effectiveMinWidth, fromChannelMinWidthDTO, minWidthAxesOf,
  minWidthParamLabel, minWidthParamOf, minWidthRangeProblem, newMinWidthAxis, setMinWidthLink, strategyMinWidthText,
  takeAsMinWidth, toChannelMinWidthDTO, wireSettingText, minWidthFields, minWidthFor,
} from '../../components/strategyConstructor/channelMinWidth';
import ChannelMinWidthField from '../../components/strategyConstructor/ChannelMinWidthField';
import LinkPicker from '../../components/strategyConstructor/LinkPicker';
import { getParamDescription } from '../../utils/paramDescriptions';

const SPEC = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 };
const chCond = (over = {}) => ({ type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', min: '', max: 0.25, channel: SPEC, ...over });
const row = (condition, id = null, links = {}) => ({ id, condition, links });
const rule = (conditions, signalType = 'LongOpen', id = 1) => ({ id, signalType, note: '', conditions });
const META = normalizeMeta(null).channelMinWidth;
const PCT = META.pct;
const ATR = META.atr;
const linkedDraft = (over = {}) => {
  const axis = newMinWidthAxis([], 'value', 10, PCT);
  return {
    ...newDraft(), name: 'S', rules: [rule([row(chCond())])], axes: [axis],
    channelMinWidth: setMinWidthLink({ unit: 'PCT', value: 10 }, 'value', [{ sign: 1, axis: axis.name }]),
    ...over,
  };
};

describe('the new axis (designer §2.4)', () => {
  it('$MinChannelWidth, CONST, fixed at the number, step and bounds of the unit, description filled', () => {
    expect(newMinWidthAxis([], 'value', 10, PCT)).toEqual({
      name: '$MinChannelWidth', kind: 'CONST', value: 10, min: 10, max: 10, step: 1, lo: 0, hi: 99.9, note: 'Min channel width, % of price',
    });
    expect(newMinWidthAxis([], 'week', 7, ATR)).toMatchObject({
      name: '$MinChannelWidthWeek', value: 7, step: 0.5, lo: 1, hi: '', note: 'Min channel width, Week channels, × ATR',
    });
  });
  it('always a new name, never an existing axis', () => {
    expect(newMinWidthAxis([{ name: '$MinChannelWidth' }], 'value', 5, PCT).name).toBe('$MinChannelWidth2');
  });
});

describe('wire', () => {
  it('a link is read from the DTO and sent with the axis value as the literal', () => {
    const s = fromChannelMinWidthDTO({ unit: 'PCT', value: 10, links: { value: { terms: [{ sign: 1, axis: '$MinChannelWidth' }] } } });
    expect(s.links).toEqual({ value: [{ sign: 1, axis: '$MinChannelWidth' }] });
    const d = linkedDraft();
    d.axes[0] = { ...d.axes[0], value: 12, min: 6, max: 14, step: 2 };
    expect(toChannelMinWidthDTO(d.channelMinWidth, d.rules, undefined, d.axes)).toEqual({
      unit: 'PCT', value: 12, links: { value: { terms: [{ sign: 1, axis: '$MinChannelWidth' }] } },
    });
    expect(toConstructedRequest(d).channelMinWidth.value).toBe(12);
  });
  it('a stored version keeps its link through fromConstructedDTO', () => {
    const dto = fromConstructedDTO({
      id: 1, version: 2, name: 'S', rules: [{ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition: chCond({ max: 0.25 }) }] }],
      axes: [{ name: '$MinChannelWidth', kind: 'CONST', value: 10, min: 6, max: 14, step: 2 }],
      channelMinWidth: { unit: 'PCT', value: 10, links: { value: { terms: [{ sign: 1, axis: '$MinChannelWidth' }] } } },
    });
    expect(dto.channelMinWidth.links.value[0].axis).toBe('$MinChannelWidth');
  });
  it('the signature changes with the link', () => {
    const d = linkedDraft();
    const plain = { ...d, channelMinWidth: { unit: 'PCT', value: 10 } };
    expect(definitionSignature(d)).not.toBe(definitionSignature(plain));
  });
});

describe('axes: usage and validation (architect §6, §8)', () => {
  it('the link counts as a use: no "not used by any threshold" error', () => {
    const d = linkedDraft();
    expect(axisUsage(d.rules, d.channelMinWidth)).toEqual({ $MinChannelWidth: 1 });
    const v = validateDraft(d, { minWidthUnit: META });
    expect(v.axes[0]).toEqual([]);
    expect(v.channelMinWidth.value).toEqual([]);
  });
  it('Min / Max outside the unit and more than 40 values are axis errors', () => {
    const atr = linkedDraft();
    atr.channelMinWidth = { ...atr.channelMinWidth, unit: 'ATR' };
    atr.axes = [{ ...atr.axes[0], value: 7, min: 0.5, max: 10, step: 1, lo: '', hi: '' }];
    expect(validateDraft(atr, { minWidthUnit: META }).axes[0]).toContain('Min and Max must be 1 × ATR or more.');
    // fix round 2: the axes list prefixes "<axis name>: " itself; no message repeats the name
    expect(validateDraft(atr, { minWidthUnit: META }).axes[0].filter((m) => m.includes('$MinChannelWidth'))).toEqual([]);
    const pct = linkedDraft();
    pct.axes = [{ ...pct.axes[0], value: 10, min: 1, max: 50, step: 1 }];
    expect(validateDraft(pct, { minWidthUnit: META }).axes[0])
      .toContain('Min channel width can take at most 40 values in one search. Use a larger step.');
  });
  it('a link to a missing axis is a field error', () => {
    const d = linkedDraft({ axes: [] });
    expect(validateDraft(d, { minWidthUnit: META }).channelMinWidth.value[0]).toMatch(/linked to \$MinChannelWidth, which is not in the axes/);
  });
  it('the number runs at the axis value', () => {
    const d = linkedDraft();
    d.axes[0] = { ...d.axes[0], value: 12 };
    const eff = effectiveMinWidth(d.channelMinWidth, d.axes);
    expect(minWidthFor(eff, minWidthFields(d.rules), 'DAY')).toBe(12);
  });
});

describe('unit change drops the link (designer §2.3, §2.4)', () => {
  it('unlinks, removes the unused axis and says why', () => {
    const d = linkedDraft();
    const res = changeMinWidthUnitInDraft(d, 'ATR', META, axisUsage(d.rules));
    expect(res.draft.channelMinWidth).toEqual({ unit: 'ATR', value: 3 });
    expect(res.draft.axes).toEqual([]);
    expect(res.note.text).toBe('Unit changed to × ATR: the number starts at 3, the Confirm width. The link to $MinChannelWidth was removed, '
      + 'because its range was in % of price.');
  });
  it('keeps an axis a rule threshold still uses', () => {
    const d = linkedDraft();
    d.rules = [rule([row(chCond(), null, { max: [{ sign: 1, axis: '$MinChannelWidth' }] })])];
    const res = dropMinWidthLinks(d, ['value'], axisUsage(d.rules));
    expect(res.removed).toEqual([]);
    expect(res.draft.axes).toHaveLength(1);
    expect(res.draft.channelMinWidth.links).toBeUndefined();
    expect(res.draft.channelMinWidth.value).toBe(10);
  });
  it('without a link: the stage 2 note only', () => {
    const d = { ...newDraft(), rules: [rule([row(chCond())])], channelMinWidth: { unit: 'PCT', value: 10 } };
    expect(changeMinWidthUnitInDraft(d, 'ATR', META, {}).note.text).toBe('Unit changed to × ATR: the number starts at 3, the Confirm width.');
  });
  it('"Use as" on a linked number takes it as a fixed one', () => {
    const width = row({ type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'WIDTH_PCT', min: 15, max: '', channel: SPEC });
    const d = linkedDraft({ rules: [rule([row(chCond()), width])] });
    const res = takeAsMinWidth(d, 0, 1);
    expect(res.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 15 });
    expect(res.draft.axes).toEqual([]);
  });
});

describe('the parameter (architect §6, designer §8)', () => {
  it('names and labels carry the unit', () => {
    expect(minWidthParamOf('channelMinWidth.week.atr')).toEqual({ unit: 'ATR', tf: 'WEEK' });
    expect(minWidthParamOf('channelMinWidth.min5.pct')).toEqual({ unit: 'PCT', tf: 'MIN5' });
    expect(minWidthParamLabel('channelMinWidth.hour.pct')).toBe('Min channel width, Hour, %');
    expect(minWidthParamOf('R1.C1.min')).toBeNull();
    expect(minWidthParamLabel('channelMinWidth.pct')).toBe('Min channel width, %');
    expect(minWidthParamLabel('channelMinWidth.atr')).toBe('Min channel width, × ATR');
    expect(minWidthParamLabel('channelMinWidth.week.pct')).toBe('Min channel width, Week, %');
    expect(getParamDescription('Constructed:1@2', 'channelMinWidth.pct')).toMatch(/^The narrowest channel the strategy may read/);
  });
  it('grouped as Strategy settings after the axes, before the rules', () => {
    const g = groupThresholds({ 'R1.C1.max': {}, 'channelMinWidth.pct': {}, $Gap: {} });
    expect(g.map((x) => x.rule)).toEqual(['axes', 'settings', 1]);
  });
  it('range problems before the run', () => {
    expect(minWidthRangeProblem({ min: 0.5, max: 10, step: 1 }, 'ATR', { name: '$MinChannelWidth' }))
      .toBe('$MinChannelWidth: Min and Max must be 1 × ATR or more.');
    expect(minWidthRangeProblem({ min: 0, max: 100, step: 5 }, 'PCT', {}))
      .toBe('Min channel width: Min and Max must be from 0 to below 100 %.');
    expect(minWidthRangeProblem({ min: 5, max: 20, step: 0.5 }, 'ATR', {})).toBeNull(); // 31 values
    expect(minWidthRangeProblem({ min: 0, max: 41, step: 1 }, 'PCT', {})).toMatch(/at most 40 values/);
    // fix round 1: a step that does not divide the range counts as the server does, round((max-min)/step)+1
    expect(minWidthRangeProblem({ min: 0, max: 39.5, step: 1 }, 'PCT', {})).toMatch(/at most 40 values/); // 41
    expect(minWidthRangeProblem({ min: 0, max: 39.4, step: 1 }, 'PCT', {})).toBeNull(); // 40
    expect(minWidthRangeProblem({ min: 5, max: 19.8, step: 0.5 }, 'ATR', {})).toBeNull(); // round(29.6)+1 = 31
    expect(minWidthRangeProblem({ value: 0.5 }, 'ATR', { mode: 'backtest' })).toMatch(/^Min channel width must be 1 × ATR or more/);
    expect(minWidthRangeProblem({ value: 10 }, 'PCT', { mode: 'backtest' })).toBeNull();
  });
  it('the axes of a setting', () => {
    expect(minWidthAxesOf(linkedDraft().channelMinWidth)).toEqual({ $MinChannelWidth: { unit: 'PCT', tf: null } });
  });
});

describe('texts', () => {
  it('Helper card: the search range (designer §10)', () => {
    const w = { unit: 'PCT', value: 10, links: { value: { terms: [{ sign: 1, axis: '$MinChannelWidth' }] } } };
    expect(wireSettingText(w, [{ name: '$MinChannelWidth', value: 10, min: 6, max: 14, step: 2 }]))
      .toBe('Min channel width 10 %, search 6 to 14, step 2');
    expect(wireSettingText(w, [{ name: '$MinChannelWidth', value: 10, min: 10, max: 10, step: 1 }])).toBe('Min channel width 10 %');
  });
  it('detector block: the axis name (designer §4)', () => {
    const d = linkedDraft();
    const fields = minWidthFields(d.rules);
    const ctx = { setting: d.channelMinWidth, fields, unit: 'PCT', valueFor: (tf) => minWidthFor(d.channelMinWidth, fields, tf) };
    expect(strategyMinWidthText(ctx, 'DAY')).toBe('$MinChannelWidth = 10 %');
  });
});

describe('the field (designer §2.4)', () => {
  const fields = minWidthFields([rule([row(chCond())])]);
  const render = (setting, axes = []) => renderToStaticMarkup(createElement(ChannelMinWidthField, {
    setting, fields, axes, onChange: () => {}, onLink: () => {}, onCreateLinkAxis: () => null, units: META.units, onUnitChange: () => {},
  }));
  it('fixed: the input and a link button with its tooltip', () => {
    const html = render({ unit: 'PCT', value: 10 });
    expect(html).toContain('data-testid="cmw-value"');
    expect(html).toContain('data-testid="link-cmw-value"');
    expect(html).toContain('title="Give this number a search range for Optimize."');
  });
  it('linked: the indigo box at the axis value and the chip', () => {
    const d = linkedDraft();
    const html = render(d.channelMinWidth, [{ ...d.axes[0], value: 12 }]);
    expect(html).not.toContain('data-testid="cmw-value"');
    expect(html).toMatch(/data-testid="cmw-value-linked"[^>]*>12</);
    expect(html).toContain('= $MinChannelWidth');
  });
  it('no link editor without onLink (an older caller)', () => {
    const html = renderToStaticMarkup(createElement(ChannelMinWidthField, { setting: { unit: 'PCT', value: 10 }, fields, onChange: () => {} }));
    expect(html).not.toContain('link-cmw-value');
  });
  it('LinkPicker single: no sign select, no "+ axis"', () => {
    // open editor is internal state; the closed chip of a linked number is what renders statically
    const html = renderToStaticMarkup(createElement(LinkPicker, {
      suffix: 'channelMinWidth.value', kind: 'CONST', single: true, createNewFirst: true, testId: 'cmw-value',
      terms: [{ sign: 1, axis: '$MinChannelWidth' }], axes: [{ name: '$MinChannelWidth', kind: 'CONST' }], onChange: () => {},
    }));
    expect(html).toContain('data-testid="link-chip-cmw-value"');
    expect(html).not.toContain('aria-label="sign"');
  });
});

describe('the last channel condition removed drops the link (fix round 1)', () => {
  it('the value link goes with its unused axis, and says why', () => {
    const d = { ...linkedDraft(), rules: [rule([])] };
    const res = dropHiddenMinWidthLinks(d, axisUsage(d.rules));
    expect(res.draft.axes).toEqual([]);
    expect(res.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 10 });
    expect(res.note).toBe('Min channel width is no longer used, so its link to $MinChannelWidth was removed, and $MinChannelWidth with it.');
    expect(validateDraft(res.draft).axes).toEqual([]);
  });
  it('keeps the axis a rule threshold still uses', () => {
    const d = linkedDraft();
    d.rules = [rule([row({ type: 'PRICE', tf: 'DAY', min: '', max: 10 }, null, { max: [{ sign: 1, axis: '$MinChannelWidth' }] })])];
    const res = dropHiddenMinWidthLinks(d, axisUsage(d.rules));
    expect(res.draft.axes).toHaveLength(1);
    expect(res.draft.channelMinWidth.links).toBeUndefined();
    expect(res.note).toBe('Min channel width is no longer used, so its link to $MinChannelWidth was removed.');
  });
  it('the Week link goes when the Week field is gone; the Day link stays', () => {
    const day = newMinWidthAxis([], 'value', 10, PCT);
    const week = newMinWidthAxis([day], 'week', 20, PCT);
    let s = setMinWidthLink({ unit: 'PCT', value: 10, week: 20 }, 'value', [{ sign: 1, axis: day.name }]);
    s = setMinWidthLink(s, 'week', [{ sign: 1, axis: week.name }]);
    const both = { ...newDraft(), name: 'S', axes: [day, week], channelMinWidth: s,
      rules: [rule([row(chCond()), row(chCond({ tf: 'WEEK' }))])] };
    expect(dropHiddenMinWidthLinks(both, axisUsage(both.rules)).note).toBeNull();
    const d = { ...both, rules: [rule([row(chCond())])] };
    const res = dropHiddenMinWidthLinks(d, axisUsage(d.rules));
    expect(res.draft.axes.map((a) => a.name)).toEqual(['$MinChannelWidth']);
    expect(res.draft.channelMinWidth.links).toEqual({ value: [{ sign: 1, axis: '$MinChannelWidth' }] });
    expect(res.draft.channelMinWidth.week).toBe(20);
    expect(res.note).toMatch(/^Min channel width for Week channels is no longer used, so its link to \$MinChannelWidthWeek was removed/);
  });
  it('nothing to do while the field is shown, or without a link', () => {
    const d = linkedDraft();
    expect(dropHiddenMinWidthLinks(d, axisUsage(d.rules))).toEqual({ draft: d, note: null });
    const plain = { ...newDraft(), rules: [], channelMinWidth: { unit: 'PCT', value: 10 } };
    expect(dropHiddenMinWidthLinks(plain, {}).draft).toBe(plain);
  });
});

describe('fix round 2 (stage 3)', () => {
  it('an axis range error names the axis once in the axes list', () => {
    const atr = linkedDraft();
    atr.channelMinWidth = { ...atr.channelMinWidth, unit: 'ATR' };
    atr.axes = [{ ...atr.axes[0], value: 7, min: 0.5, max: 21, step: 1, lo: '', hi: '' }];
    const errs = validateDraft(atr, { minWidthUnit: META }).axes[0];
    expect(errs).toContain('Min and Max must be 1 × ATR or more.');
    // AxesEditor renders "<axis name>: <message>"; the message itself must not repeat the name
    const lines = errs.map((m) => `$MinChannelWidth: ${m}`);
    lines.forEach((l) => expect(l.split('$MinChannelWidth').length - 1).toBe(1));
    const bad = { ...atr, axes: [{ ...atr.axes[0], value: 0.5, min: 0.5, max: 0.5 }] };
    expect(validateDraft(bad, { minWidthUnit: META }).axes[0]).toContain('Min and Max must be 1 × ATR or more.');
  });
  it('a named range problem outside the axes list keeps its subject (Backtest / Optimize panels)', () => {
    expect(minWidthRangeProblem({ value: 0.5 }, 'ATR', { name: '$MinChannelWidth', mode: 'backtest' }))
      .toBe('$MinChannelWidth must be 1 × ATR or more.');
    expect(minWidthRangeProblem({ value: 0.5 }, 'ATR', { mode: 'backtest', bare: true })).toBe('Value must be 1 × ATR or more.');
  });
  it('the linked chip ellipsizes on a narrow screen; its title has the full link', () => {
    const html = renderToStaticMarkup(createElement(LinkPicker, {
      suffix: 'channelMinWidth.value', kind: 'CONST', single: true, createNewFirst: true, testId: 'cmw-value',
      terms: [{ sign: 1, axis: '$MinChannelWidth' }], axes: [{ name: '$MinChannelWidth', kind: 'CONST' }], onChange: () => {},
    }));
    expect(html).toMatch(/class="[^"]*\btruncate\b[^"]*\bmax-w-full\b|class="[^"]*\bmax-w-full\b[^"]*\btruncate\b/);
    expect(html).toContain('title="= $MinChannelWidth. Linked threshold:');
    const d = linkedDraft();
    const field = renderToStaticMarkup(createElement(ChannelMinWidthField, {
      setting: d.channelMinWidth, axes: d.axes, fields: minWidthFields(d.rules), onChange: () => {}, onLink: () => {},
    }));
    // the row of number, unit and chip wraps (the label above it stays one line)
    expect(field).toMatch(/<span class="inline-flex flex-wrap items-center gap-1 max-w-full min-w-0 text-sm[^"]*">/);
    expect(field).toContain('<div class="inline-flex flex-col max-w-full min-w-0">');
  });
  it('a PUT of a draft without own channel reads omits channelMinWidth', () => {
    const saved = { id: 7, name: 'S', rules: [] };
    const plain = { ...newDraft(), id: 7, name: 'S', rules: [rule([row({ type: 'PRICE', tf: 'DAY', min: '', max: 10 })])],
      channelMinWidth: { unit: 'PCT', value: 10 } };
    expect(toConstructedRequest(plain, saved)).not.toHaveProperty('channelMinWidth');
    // the last channel condition removed from a linked draft: before and after the hidden link is dropped
    const linked = { ...linkedDraft(), id: 7, rules: [rule([row({ type: 'PRICE', tf: 'DAY', min: '', max: 10 })])] };
    expect(toConstructedRequest(linked, saved)).not.toHaveProperty('channelMinWidth');
    const dropped = dropHiddenMinWidthLinks(linked, axisUsage(linked.rules)).draft;
    const req = toConstructedRequest(dropped, saved);
    expect(req).not.toHaveProperty('channelMinWidth');
    expect(req.axes).toBeUndefined();
    // control: with a channel condition the setting is sent
    expect(toConstructedRequest({ ...plain, rules: [rule([row(chCond())])] }, saved)).toHaveProperty('channelMinWidth');
  });
});
