// One Min channel width per strategy, stage 1 (% of price): screener logs/agents/architect_channel_min_width_v1.md
// §2, §4.1, §8, §9 and designer_channel_min_width_v1.md §2-§7, §10. The backend is built against the same contract.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  fromConstructedDTO, normalizeMeta, normalizeUnpack, normalizeFilterConditions, toConstructedRequest, unpackRequestOf,
} from '../../api/constructedApi';
import {
  definitionSignature, newDraft, validateDraft,
} from '../../components/strategyConstructor/constructedFormat';
import {
  channelMinWidthOnLoad, filterCopyWidth, linkedFilterWidthText, minWidthFieldOfPath, minWidthFields, minWidthFor,
  oneWidthForStrategy, ownMinWidthValues, settingValueText, takeAsMinWidth, unpackChoiceRequest, unpackSideChoosable,
  unpackSideText, unpackValueError, widthNoteOf, wireSettingText,
} from '../../components/strategyConstructor/channelMinWidth';
import { applyFilterImport } from '../../components/strategyConstructor/filterLinkFormat';
import { applyUnpack } from '../../components/strategyConstructor/unpackFormat';
import ChannelDetectorBlock from '../../components/strategyConstructor/ChannelDetectorBlock';
import ChannelMinWidthField from '../../components/strategyConstructor/ChannelMinWidthField';
import { ChannelMinWidthContext } from '../../components/strategyConstructor/ChannelMinWidthContext';
import { displayOpts, EDITOR_MODE, ruleText } from '../../utils/displayLabels';
import { readsFromDefinition } from '../../utils/barChannels';

const SPEC = (minWidthPct = 0.05) => ({ coveragePct: 0.95, minBars: 5, minWidthPct, minAgeBars: 0 });
const chCond = (over = {}) => ({
  type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', min: '', max: 0.25, channel: SPEC(), ...over,
});
const row = (condition, id = null, extra = {}) => ({ id, condition, links: {}, ...extra });
const rule = (conditions, signalType = 'LongOpen', id = 1) => ({ id, signalType, note: '', conditions });
const wireCond = (c) => ({ id: 1, condition: { ...c } });
const chWidth = (over = {}) => ({ kind: 'CH_WIDTH', n: null, tf: 'DAY', offset: 0, value: '', level: 0, channel: SPEC(), mode: 'PCT', ...over });
const konst = (value) => ({ kind: 'CONST', n: null, tf: 'RUN', offset: 0, value });

describe('wire: definition field', () => {
  it('reads the stored setting; absent + own channel = older strategy (null); absent without channel = start value 5', () => {
    const rules = [{ id: 1, signalType: 'LongOpen', conditions: [wireCond(chCond())] }];
    expect(fromConstructedDTO({ id: 1, rules, channelMinWidth: { unit: 'PCT', value: 10, week: 15 } }).channelMinWidth)
      .toEqual({ unit: 'PCT', value: 10, week: 15 });
    expect(fromConstructedDTO({ id: 1, rules }).channelMinWidth).toBeNull();
    expect(fromConstructedDTO({ id: 1, rules: [] }).channelMinWidth).toEqual({ unit: 'PCT', value: 5 });
    expect(channelMinWidthOnLoad(null, [])).toEqual({ unit: 'PCT', value: 5 });
    expect(newDraft().channelMinWidth).toEqual({ unit: 'PCT', value: 5 });
  });

  it('sends {unit, value} only while own rules read a channel; week only when both fields show; never for an older one', () => {
    const day = { ...newDraft(), name: 'x', rules: [rule([row(chCond())])], channelMinWidth: { unit: 'PCT', value: '10', week: '15' } };
    expect(toConstructedRequest(day).channelMinWidth).toEqual({ unit: 'PCT', value: 10 }); // DAY only: Week hidden
    const both = { ...day, rules: [rule([row(chCond()), row(chCond({ tf: 'WEEK' }))])] };
    expect(toConstructedRequest(both).channelMinWidth).toEqual({ unit: 'PCT', value: 10, week: 15 });
    expect(toConstructedRequest({ ...both, channelMinWidth: { unit: 'PCT', value: 10 } }).channelMinWidth)
      .toEqual({ unit: 'PCT', value: 10 });
    expect(toConstructedRequest({ ...day, channelMinWidth: null })).not.toHaveProperty('channelMinWidth');
    const noChannel = { ...day, rules: [rule([row({ type: 'COMPARE', left: konst(1), op: 'GT', right: konst(0) })])] };
    expect(toConstructedRequest(noChannel)).not.toHaveProperty('channelMinWidth');
    // a linked filter's channel does not count (the filter keeps its own width)
    const linkedOnly = { ...day, rules: [rule([row(chCond(), null, { fromFilter: 7 })])] };
    expect(toConstructedRequest(linkedOnly)).not.toHaveProperty('channelMinWidth');
  });

  it('meta: the % unit from /meta, else the fallback', () => {
    expect(normalizeMeta(null).channelMinWidth.pct).toMatchObject({ unit: 'PCT', min: 0, max: 100, maxExclusive: true, start: 5 });
    const m = normalizeMeta({ channelMinWidth: { units: [{ unit: 'PCT', label: '% of price', min: 0, max: 100, maxExclusive: true, step: 1, start: 5 }], maxGridValues: 40 } });
    expect(m.channelMinWidth.units).toHaveLength(1);
    expect(m.channelMinWidth.maxGridValues).toBe(40);
  });
});

describe('fields, validation, signature', () => {
  it('the readable timeframes: fixed ones, and every run timeframe of a Run TF read', () => {
    expect(minWidthFields([rule([row(chCond())])])).toEqual({ any: true, tfs: ['DAY'], several: false, run: false });
    expect(minWidthFields([rule([row(chCond({ tf: 'WEEK' }))])])).toMatchObject({ tfs: ['WEEK'], several: false });
    expect(minWidthFields([rule([row(chCond({ tf: 'RUN' }))])])).toMatchObject({ tfs: ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'], several: true, run: true });
    expect(minWidthFields([rule([row(chCond({ tf: 'RUN' }))])], ['DAY'])).toMatchObject({ tfs: ['DAY'], several: false, run: true });
    expect(minWidthFields([])).toMatchObject({ any: false });
  });

  it('the strategy number per TF (an empty own number = the common one)', () => {
    const f = { any: true, tfs: ['DAY', 'WEEK'], several: true };
    expect(minWidthFor({ value: 10 }, f, 'WEEK')).toBe(10);
    expect(minWidthFor({ value: 10, week: 15 }, f, 'WEEK')).toBe(15);
    expect(minWidthFor({ value: 10, week: 15 }, f, 'RUN')).toBe(10);
  });

  it('errors: empty, out of range, Week; nothing for an older or a hidden setting', () => {
    const base = { ...newDraft(), name: 'x', rules: [rule([row(chCond()), row(chCond({ tf: 'WEEK' }))])] };
    const v = (s) => validateDraft({ ...base, channelMinWidth: s });
    expect(v({ unit: 'PCT', value: '' }).channelMinWidth.value).toEqual(['Enter Min channel width.']);
    expect(v({ unit: 'PCT', value: 100 }).channelMinWidth.value).toEqual(['Min channel width must be from 0 to below 100 %.']);
    expect(v({ unit: 'PCT', value: 10, week: -1 }).channelMinWidth.week).toEqual(['Week channels must be from 0 to below 100 %.']);
    expect(v({ unit: 'PCT', value: 10, week: -1 }).ok).toBe(false);
    expect(v({ unit: 'PCT', value: 10, week: -1 }).general).toContain('Week channels must be from 0 to below 100 %.');
    expect(v({ unit: 'PCT', value: 0 }).ok).toBe(true);
    expect(v(null).channelMinWidth).toEqual({ value: [] });
    expect(validateDraft({ ...newDraft(), name: 'x', rules: [rule([row({ type: 'COMPARE', left: konst(1), op: 'GT', right: konst(0) })])], channelMinWidth: { value: '' } }).channelMinWidth.value).toEqual([]);
  });

  it('server path → field', () => {
    expect(minWidthFieldOfPath('channelMinWidth.value')).toBe('value');
    expect(minWidthFieldOfPath('channelMinWidth.week')).toBe('week');
    expect(minWidthFieldOfPath('R1.C1.min')).toBeNull();
  });

  it('signature: a visible change is a change; a hidden one is not', () => {
    const d = { ...newDraft(), rules: [rule([row(chCond())])] };
    expect(definitionSignature({ ...d, channelMinWidth: { unit: 'PCT', value: 10 } }))
      .not.toBe(definitionSignature({ ...d, channelMinWidth: { unit: 'PCT', value: 12 } }));
    expect(definitionSignature({ ...d, channelMinWidth: { unit: 'PCT', value: 10 } }))
      .toBe(definitionSignature({ ...d, channelMinWidth: { unit: 'PCT', value: '10', week: 15 } })); // Week hidden
    const empty = { ...newDraft() };
    expect(definitionSignature({ ...empty, channelMinWidth: { unit: 'PCT', value: 7 } })).toBe(definitionSignature(newDraft()));
  });

  it('texts of the setting', () => {
    const both = minWidthFields([rule([row(chCond({ tf: 'RUN' }))])]);
    expect(settingValueText({ value: 10, week: 15 }, both)).toBe('10 %, Week 15 %');
    expect(wireSettingText({ unit: 'PCT', value: 10 })).toBe('Min channel width 10 %');
    expect(wireSettingText(null)).toBe('');
  });
});

describe('the grey line at a width condition (designer §5)', () => {
  const fields = minWidthFields([rule([row(chCond())])]);
  const S8 = { unit: 'PCT', value: 8 };
  const S10 = { unit: 'PCT', value: 10 };
  const width = (min, max = '', over = {}) => row(chCond({ metric: 'WIDTH_PCT', min, max, ...over }));

  it('at least X > M in an entry rule: the button', () => {
    const n = widthNoteOf({ rc: width(10), signalType: 'LongOpen', setting: S8, fields });
    expect(n.text).toBe('Min channel width is 8 %. While the channel is 8 to 10 % wide, this rule gives no signal. '
      + 'To read the wider channel instead, use 10 % as Min channel width.');
    expect(n.offer).toEqual({ value: 10, tf: 'DAY', unit: 'PCT' });
  });

  it('exit / block wording, no button outside entry rules', () => {
    const n = widthNoteOf({ rc: width(10), signalType: 'LongClose', setting: S8, fields });
    expect(n.text).toBe('Min channel width is 8 %. While the channel is 8 to 10 % wide, this rule does not sell.');
    expect(n.offer).toBeNull();
    expect(widthNoteOf({ rc: width(10), signalType: 'LongBlock', setting: S8, fields }).text).toMatch(/does not block\.$/);
  });

  it('at least X <= M, at most X <= M, at most X > M', () => {
    expect(widthNoteOf({ rc: width(5), signalType: 'LongOpen', setting: S10, fields }).text)
      .toBe('Min channel width is already 10 %, so this is true almost always. You can remove it.');
    expect(widthNoteOf({ rc: width('', 6), signalType: 'LongOpen', setting: S10, fields }).text)
      .toBe('Min channel width is 10 %, so there are almost no channels this narrow. This is almost never true.');
    expect(widthNoteOf({ rc: width('', 20), signalType: 'LongOpen', setting: S10, fields })).toBeNull();
  });

  it('a width in price: the other-unit text, no button; parent channel: nothing', () => {
    const n = widthNoteOf({ rc: row(chCond({ metric: 'WIDTH', min: 2.5 })), signalType: 'LongOpen', setting: S10, fields });
    expect(n.text).toBe('Min channel width is 10 %. This condition is checked on top of it: while the channel is narrower than 2.5, the rule gives no signal.');
    expect(n.offer).toBeNull();
    expect(widthNoteOf({ rc: width(20, '', { level: 1 }), signalType: 'LongOpen', setting: S10, fields })).toBeNull();
  });

  it('a Comparison with Channel width in % (either side), a margin k × ATR is another unit', () => {
    const cmp = (left, op, right, extra = {}) => row({ type: 'COMPARE', left, op, right, tolerancePct: 0, ...extra });
    expect(widthNoteOf({ rc: cmp(chWidth(), 'GTE', konst(12)), signalType: 'LongOpen', setting: S10, fields }).offer)
      .toEqual({ value: 12, tf: 'DAY', unit: 'PCT' });
    expect(widthNoteOf({ rc: cmp(konst(12), 'LTE', chWidth()), signalType: 'LongOpen', setting: S10, fields }).offer)
      .toEqual({ value: 12, tf: 'DAY', unit: 'PCT' });
    const atr = cmp(chWidth({ mode: undefined }), 'GTE', konst(0), { margin: { sign: 'PLUS', k: 7, of: { kind: 'ATR', n: 14 } } });
    expect(widthNoteOf({ rc: atr, signalType: 'LongOpen', setting: S10, fields }).text)
      .toBe('Min channel width is 10 %. This condition is checked on top of it: while the channel is narrower than 7 × ATR, the rule gives no signal. '
        + 'To search channels from 7 × ATR instead, use 7 × ATR as Min channel width.');
    // a margin of another length / timeframe stays another unit, without a button
    const atr20 = cmp(chWidth({ mode: undefined }), 'GTE', konst(0), { margin: { sign: 'PLUS', k: 7, of: { kind: 'ATR', n: 20, tf: 'DAY' } } });
    const n20 = widthNoteOf({ rc: atr20, signalType: 'LongOpen', setting: S10, fields });
    expect(n20.text).toBe('Min channel width is 10 %. This condition is checked on top of it: while the channel is narrower than 7 × ATR 20, the rule gives no signal.');
    expect(n20.offer).toBeNull();
  });

  it('a linked search range: the lowest value, no button', () => {
    const rc = { ...width(4), links: { min: [{ sign: 1, axis: '$W' }] } };
    const axes = [{ name: '$W', kind: 'CONST', value: 6, min: 4, max: 12, step: 2 }];
    const n = widthNoteOf({ rc, signalType: 'LongOpen', setting: S10, fields, axes });
    expect(n.text).toBe('Min channel width is already 10 %, so this is true almost always. You can remove it. This holds for values below 10 %.');
    expect(n.offer).toBeNull();
  });

  it('an older strategy: from its own detector width', () => {
    expect(widthNoteOf({ rc: width(10), signalType: 'LongOpen', setting: null, fields }))
      .toEqual({ text: 'Channels are searched from 5 % here. To search from 10 % in the whole strategy, use 10 % as Min channel width.', offer: { value: 10, tf: 'DAY', unit: 'PCT' } });
    expect(widthNoteOf({ rc: width(10, '', { channel: SPEC(0.1) }), signalType: 'LongOpen', setting: null, fields }).text)
      .toBe('Channels are already searched from 10 %. To search from 10 % in the whole strategy, use 10 % as Min channel width.');
  });

  it('the condition shows the line in the editor (RowShell footer) only through the context', () => {
    const html = renderToStaticMarkup(createElement(ChannelMinWidthContext.Provider, {
      value: { setting: S8, fields, decides: true, axes: [], unit: 'PCT', valueFor: () => 8, focusSetting: () => {}, useAs: () => {} },
    }, createElement(ChannelDetectorBlock, { channel: SPEC(), onChange: () => {}, tf: 'DAY' })));
    expect(html).toContain('min width 8 % (strategy)');
    const plain = renderToStaticMarkup(createElement(ChannelDetectorBlock, { channel: SPEC(0.1), onChange: () => {}, tf: 'DAY' }));
    expect(plain).not.toContain('(strategy)');
    expect(plain).toContain('Min width 10 %');
  });
});

describe('"Use as Min channel width" and "Use one for the whole strategy"', () => {
  it('moves the number, removes the condition, says what changed', () => {
    const d = {
      ...newDraft(), id: 3, channelMinWidth: { unit: 'PCT', value: 8 },
      rules: [rule([row(chCond(), 11), row(chCond({ metric: 'WIDTH_PCT', min: 10, max: '' }), 12)])],
    };
    const res = takeAsMinWidth(d, 0, 1);
    expect(res.draft.channelMinWidth.value).toBe(10);
    expect(res.draft.rules[0].conditions).toHaveLength(1);
    expect(res.note.text).toBe('Min channel width is now 10 % for the whole strategy (was 8 %). The width condition in R1 was removed. '
      + 'Run the Preview again: the rules may read other channels.');
  });

  it('with a Max left the condition stays; an older strategy names the other conditions; an empty rule is said', () => {
    const d = {
      ...newDraft(), channelMinWidth: null,
      rules: [rule([row(chCond(), 11), row(chCond({ channel: SPEC(0.08) }), 13), row(chCond({ metric: 'WIDTH_PCT', min: 10, max: 30 }), 12)])],
    };
    const res = takeAsMinWidth(d, 0, 2);
    expect(res.draft.rules[0].conditions[2].condition).toMatchObject({ min: '', max: 30 });
    expect(res.note.text).toBe('Min channel width is now 10 % for the whole strategy (was 5 % and 8 % in 2 other conditions). '
      + 'The lower limit of the width condition in R1 was removed; its upper limit stays. Run the Preview again: the rules may read other channels.');
    const lone = { ...newDraft(), rules: [rule([row(chCond({ metric: 'WIDTH_PCT', min: 10, max: '' }), 12)])] };
    expect(takeAsMinWidth(lone, 0, 0).note.text).toMatch(/R1 has no conditions now: add one or remove the rule\.$/);
  });

  it('Use one: equal values keep the results; different values ask for a number', () => {
    const same = { ...newDraft(), id: 4, channelMinWidth: null, rules: [rule([row(chCond({ channel: SPEC(0.1) })), row(chCond({ tf: 'WEEK', channel: SPEC(0.1) }))])] };
    expect(ownMinWidthValues(same.rules)).toEqual([10]);
    const a = oneWidthForStrategy(same);
    expect(a.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 10 });
    expect(a.note.text).toBe('Min channel width is now 10 % for the whole strategy. All conditions already used 10 %, so the results stay the same. '
      + 'Saving makes this permanent; the earlier version is kept.');
    const diff = { ...same, id: null, rules: [rule([row(chCond()), row(chCond({ channel: SPEC(0.1) }))])] };
    const b = oneWidthForStrategy(diff);
    expect(b.draft.channelMinWidth.value).toBe('');
    expect(b.note.text).toBe('The conditions use 5 % and 10 %. Type one number for all of them. The rules will read other channels, so the trades change.');
  });
});

describe('linked filters, copy, unpack', () => {
  it('linked filter lines', () => {
    expect(linkedFilterWidthText([5], 5)).toEqual({ line: 'Min width 5 %, from the filter.', header: '', differs: false });
    expect(linkedFilterWidthText([5], null).line).toBe('Min width 5 %, from the filter.');
    const t = linkedFilterWidthText([5], 10);
    expect(t.line).toBe('Min width 5 %, from the filter. This strategy uses 10 %, so these conditions may read another channel than '
      + 'your own rules. Turn them into editable conditions to use 10 % here too.');
    expect(t.header).toBe('min width 5 %, from the filter');
    expect(linkedFilterWidthText([], 10).line).toBe('');
  });

  it('copy from a filter: the note and the setting a strategy without channels takes', () => {
    const empty = newDraft();
    expect(filterCopyWidth(empty, { values: [5], suggested: { unit: 'PCT', value: 5 } }))
      .toEqual({ note: 'Min channel width of this strategy becomes 5 %, as in the filter.', setting: { unit: 'PCT', value: 5 }, choose: null });
    expect(filterCopyWidth(empty, { values: [5, 8], suggested: { unit: 'PCT', value: 8 } }).note)
      .toBe('The filter uses 5 % and 8 %. Min channel width becomes 8 %; change it after copying if needed.');
    const mine = { ...newDraft(), channelMinWidth: { unit: 'PCT', value: 10 }, rules: [rule([row(chCond())])] };
    expect(filterCopyWidth(mine, { values: [5] })).toEqual({ note: 'The filter uses 5 %, this strategy 10 %. The copied conditions will use 10 %.', setting: null, choose: null });
    expect(filterCopyWidth({ ...mine, channelMinWidth: { value: 5 } }, { values: [5] }).note).toBe('');
    expect(filterCopyWidth({ ...mine, channelMinWidth: null }, { values: [5] }).note).toBe('The copied conditions keep Min width 5 %, as in the filter.');
    expect(filterCopyWidth(mine, null)).toEqual({ note: '', setting: null, choose: null });
  });

  it('COPY puts the filter width into a strategy without channels; LINK never changes the setting', () => {
    const dto = normalizeFilterConditions({
      mode: 'COPY', filter: { id: 7, name: 'F', version: 2 },
      conditions: [{ condition: chCond({ channel: SPEC(0.08) }) }],
      channelMinWidth: { values: [8], suggested: { unit: 'PCT', value: 8 } },
    });
    expect(dto.channelMinWidth).toEqual({ values: [8], suggested: { unit: 'PCT', value: 8 } });
    const out = applyFilterImport(newDraft(), { signalType: 'LongOpen' }, dto);
    expect(out.draft.channelMinWidth).toEqual({ unit: 'PCT', value: 8 });
    const mine = { ...newDraft(), channelMinWidth: { unit: 'PCT', value: 10 }, rules: [rule([row(chCond())])] };
    expect(applyFilterImport(mine, { signalType: 'LongOpen' }, dto).draft.channelMinWidth.value).toBe(10);
  });

  it('unpack: sides, choice request, provisional until chosen, merged setting into the draft', () => {
    const dto = normalizeUnpack({
      definition: { rules: [{ id: 1, signalType: 'LongOpen', conditions: [wireCond(chCond())] }], channelMinWidth: { unit: 'PCT', value: 5 } },
      source: { kind: 'STRATEGY', key: 'Constructed:9@1', name: 'Src', version: 1 },
      channelMinWidth: { state: 'CHOOSE', target: { setting: { unit: 'PCT', value: 10, week: 15 } }, source: { ownValues: [5, 10] } },
    });
    expect(dto.channelMinWidth.state).toBe('CHOOSE');
    expect(unpackSideText(dto.channelMinWidth.target)).toBe('10 %, Week 15 %');
    expect(unpackSideText(dto.channelMinWidth.source)).toBe('5 % and 10 %, set in each condition');
    expect(unpackSideChoosable(dto.channelMinWidth.source)).toBe(false);
    expect(unpackChoiceRequest('TARGET')).toEqual({ choice: 'TARGET' });
    expect(unpackChoiceRequest('VALUE', '7')).toEqual({ choice: 'VALUE', unit: 'PCT', value: 7 });
    expect(unpackChoiceRequest('VALUE', '')).toBeNull();
    expect(unpackChoiceRequest(null)).toBeNull();
    expect(unpackValueError('100')).toBe('Min channel width must be from 0 to below 100 %.');
    const req = unpackRequestOf({ draft: newDraft(), source: { key: 'Constructed:9@1' }, channelMinWidth: { choice: 'SOURCE' } });
    expect(req.channelMinWidth).toEqual({ choice: 'SOURCE' });
    expect(unpackRequestOf({ draft: newDraft(), source: { key: 'Constructed:9@1' } })).not.toHaveProperty('channelMinWidth');
    expect(dto.definition.channelMinWidth).toEqual({ unit: 'PCT', value: 5 });
    expect(applyUnpack({ draft: newDraft(), saved: null, dto, mode: 'NEW_STRATEGY' }).draft.channelMinWidth.value).toBe(5);
    expect(normalizeUnpack({ definition: {}, source: {} }).channelMinWidth).toBeNull();
  });
});

describe('texts and charts', () => {
  it('condition texts leave the own min width out when the strategy decides', () => {
    const r = rule([row(chCond({ channel: SPEC(0.1) }))]);
    expect(ruleText(r, [], displayOpts([r], [], EDITOR_MODE))).toContain('min width 10 %');
    expect(ruleText(r, [], displayOpts([r], [], EDITOR_MODE, { minWidthDecides: true }))).not.toContain('min width');
  });

  it('bar channels: readBy names the conditions of a source, whatever their own min width', () => {
    const def = { rules: [{ id: 1, conditions: [{ id: 2, condition: chCond({ level: 1, channel: SPEC(0.05) }) }, { id: 3, condition: chCond({ level: 2 }) }] }] };
    const source = { timeFrame: 'DAY', structure: { coveragePct: 0.95, minBars: 5, minWidthPct: 0.1 }, readBy: ['R1.C2'] };
    expect(readsFromDefinition(def, source)).toEqual([{ level: 1, minAge: 0 }]);
  });

  it('the setting renders: the common field with its timeframes, an own field only when added, the older strategy sentence', () => {
    const day = minWidthFields([rule([row(chCond())])]);
    const html = renderToStaticMarkup(createElement(ChannelMinWidthField, { setting: { unit: 'PCT', value: 10 }, fields: day, onChange: () => {} }));
    expect(html).toContain('Min channel width');
    expect(html).toContain('% of price');
    expect(html).not.toContain('Week channels');
    const both = minWidthFields([rule([row(chCond({ tf: 'RUN' }))])]);
    const html2 = renderToStaticMarkup(createElement(ChannelMinWidthField, { setting: { unit: 'PCT', value: 10 }, fields: both, onChange: () => {} }));
    expect(html2).toContain('Used for 5 Min, Hour, Day, Week and Month channels. Narrower channels are skipped;');
    expect(html2).not.toContain('Run TF uses the number');
    const own = renderToStaticMarkup(createElement(ChannelMinWidthField, { setting: { unit: 'PCT', value: 10, week: 15 }, fields: both, onChange: () => {} }));
    expect(own).toContain('Week channels');
    expect(own).toContain('Used for 5 Min, Hour, Day and Month channels.');
    expect(own).toContain('Run TF uses the number of the timeframe you run on.');
    const legacy = renderToStaticMarkup(createElement(ChannelMinWidthField, { setting: null, fields: day, ownValues: [5, 10], onChange: () => {} }));
    expect(legacy).toContain('set in each condition (5 % and 10 % of price)');
    expect(legacy).toContain('Use one for the whole strategy');
    expect(renderToStaticMarkup(createElement(ChannelMinWidthField, { setting: null, fields: { any: false }, onChange: () => {} }))).toBe('');
  });
});
