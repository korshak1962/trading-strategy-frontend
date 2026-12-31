// One Min channel width per strategy, stage 2 (× ATR): screener logs/agents/architect_channel_min_width_v1.md §2, §5,
// §8, §9 and designer_channel_min_width_v1.md §2.3, §2.5, §2.6, §5, §9 (marks [2]). The backend is built against the
// same contract (unit ATR, value 5..20 in the user's unit; /api/channels/detect params.minWidthAtr).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeMeta, toConstructedRequest } from '../../api/constructedApi';
import { newDraft, validateDraft } from '../../components/strategyConstructor/constructedFormat';
import {
  changeMinWidthUnit, filterCopyWidth, linkedFilterWidthText, minWidthFields, settingValueText, strategyMinWidthText,
  takeAsMinWidth, unpackSideText, validateChannelMinWidth, widthNoteOf, wireSettingText,
} from '../../components/strategyConstructor/channelMinWidth';
import ChannelDetectorBlock from '../../components/strategyConstructor/ChannelDetectorBlock';
import ChannelMinWidthField from '../../components/strategyConstructor/ChannelMinWidthField';
import { ChannelMinWidthContext } from '../../components/strategyConstructor/ChannelMinWidthContext';
import RecursiveParamsPanel, { RECURSIVE_DEFAULT_PARAMS } from '../../components/channelExplorer/RecursiveParamsPanel';
import { detectorApiParams, sanitizeChannelParams } from '../../components/indicatorsChart/indicatorSet';
import { normalizeChannelsRequest } from '../../navigation/route';
import { channelSourceKey, detectParamsFromSource } from '../../utils/channelLayer';

const SPEC = (minWidthPct = 0.05) => ({ coveragePct: 0.95, minBars: 5, minWidthPct, minAgeBars: 0 });
const chCond = (over = {}) => ({
  type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', min: '', max: 0.25, channel: SPEC(), ...over,
});
const row = (condition, id = null, extra = {}) => ({ id, condition, links: {}, ...extra });
const rule = (conditions, signalType = 'LongOpen', id = 1) => ({ id, signalType, note: '', conditions });
const chWidth = (over = {}) => ({ kind: 'CH_WIDTH', n: null, tf: 'DAY', offset: 0, value: '', level: 0, channel: SPEC(), ...over });
const konst = (value) => ({ kind: 'CONST', n: null, tf: 'RUN', offset: 0, value });
const atrWidth = (k, op = 'GTE', over = {}) => row({
  type: 'COMPARE', left: chWidth(), op, right: konst(0), tolerancePct: 0,
  margin: { sign: 'PLUS', k, of: { kind: 'ATR', n: 14, tf: 'DAY', offset: -1, value: '' } }, ...over,
});
const A7 = { unit: 'ATR', value: 7 };
const dayFields = minWidthFields([rule([row(chCond())])]);
const META = normalizeMeta(null).channelMinWidth;

describe('meta and wire', () => {
  it('meta: both units without a meta; % only when the server lists only %', () => {
    expect(META.units.map((u) => u.unit)).toEqual(['PCT', 'ATR']);
    expect(META.atr).toMatchObject({ unit: 'ATR', label: '× ATR', min: 1, max: null, maxExclusive: false, step: 0.5, start: 5 });
    const old = normalizeMeta({ channelMinWidth: { units: [{ unit: 'PCT' }] } }).channelMinWidth;
    expect(old.units.map((u) => u.unit)).toEqual(['PCT']);
    expect(old.atr).toBeNull();
    const fromServer = normalizeMeta({ channelMinWidth: { units: [{ unit: 'PCT' }, { unit: 'ATR', min: 5, max: 20, step: 0.5, start: 5 }] } }).channelMinWidth;
    expect(fromServer.atr).toMatchObject({ unit: 'ATR', label: '× ATR', max: 20 }); // an older server keeps its limit
    const noMax = normalizeMeta({ channelMinWidth: { units: [{ unit: 'PCT' }, { unit: 'ATR', min: 1, max: null, step: 0.5, start: 5 }] } }).channelMinWidth;
    expect(noMax.atr).toMatchObject({ min: 1, max: null });
    expect(noMax.pct.max).toBe(100);
  });

  it('sends unit ATR with the number in × ATR', () => {
    const d = { ...newDraft(), name: 'x', rules: [rule([row(chCond()), row(chCond({ tf: 'WEEK' }))])], channelMinWidth: { unit: 'ATR', value: '7', week: '5.5' } };
    expect(toConstructedRequest(d).channelMinWidth).toEqual({ unit: 'ATR', value: 7, week: 5.5 });
  });
});

describe('unit select and validation', () => {
  it('changing the unit starts at the Confirm width of the item (an older item: 5) and removes the own numbers; same unit = nothing', () => {
    const res = changeMinWidthUnit({ unit: 'PCT', value: 10, week: 15 }, 'ATR', META);
    expect(res.setting).toEqual({ unit: 'ATR', value: 5 });
    expect(res.note.text).toBe('Unit changed to × ATR: the number starts at 5, the Confirm width. '
      + 'The own number for Week channels was removed: it was in % of price.');
    expect(changeMinWidthUnit({ unit: 'PCT', value: 10 }, 'ATR', META, { bars: 7, widthAtr: 3 }).setting).toEqual({ unit: 'ATR', value: 3 });
    expect(changeMinWidthUnit(A7, 'PCT', META).note.text).toBe('Unit changed to % of price: the number starts at 5 again.');
    expect(changeMinWidthUnit(A7, 'PCT', META).setting).toEqual({ unit: 'PCT', value: 5 });
    expect(changeMinWidthUnit(A7, 'ATR', META)).toBeNull();
  });

  it('ATR errors: below 1, no upper limit, Week the same; % keeps its texts', () => {
    const rules = [rule([row(chCond()), row(chCond({ tf: 'WEEK' }))])];
    const v = validateChannelMinWidth({ rules, channelMinWidth: { unit: 'ATR', value: 0.5, week: 0 } }, undefined, META);
    expect(v.value).toEqual(['Min channel width must be 1 × ATR or more.']);
    expect(v.week).toEqual(['Week channels must be 1 × ATR or more.']);
    expect(validateChannelMinWidth({ rules, channelMinWidth: { unit: 'ATR', value: 200, week: 1 } }, undefined, META))
      .toEqual({ value: [], week: [] });
    expect(validateChannelMinWidth({ rules, channelMinWidth: { unit: 'PCT', value: 100 } }, undefined, META).value)
      .toEqual(['Min channel width must be from 0 to below 100 %.']);
    // the whole draft: the error joins the list above Save, also with the old single-unit argument
    const d = { ...newDraft(), name: 'x', rules, channelMinWidth: { unit: 'ATR', value: 0.5 } };
    expect(validateDraft(d, { minWidthUnit: META }).ok).toBe(false);
    expect(validateDraft(d, { minWidthUnit: META.pct }).ok).toBe(false);
  });

  it('the field: a unit select when the meta offers two units, Week in × ATR, the ATR tooltip', () => {
    const both = minWidthFields([rule([row(chCond({ tf: 'RUN' }))])]);
    const html = renderToStaticMarkup(createElement(ChannelMinWidthField, {
      setting: { ...A7, week: '' }, fields: both, units: META.units, onUnitChange: () => {}, onChange: () => {},
    }));
    expect(html).toContain('aria-label="Min channel width unit"');
    expect(html).toContain('<option value="ATR" selected="">× ATR</option>');
    expect(html).toMatch(/data-testid="cmw-week-unit">× ATR</);
    expect(html).toContain('last bar; the newest channel until it is confirmed');
    const old = renderToStaticMarkup(createElement(ChannelMinWidthField, {
      setting: { unit: 'PCT', value: 10 }, fields: dayFields, units: [META.pct], onUnitChange: () => {}, onChange: () => {},
    }));
    expect(old).not.toContain('<select');
    expect(old).toContain('% of price');
  });
});

describe('texts in × ATR', () => {
  it('detector block, Backtest line, Helper cards, unpack side', () => {
    const ctx = { setting: A7, fields: dayFields, decides: true, axes: [], unit: 'ATR', valueFor: () => 7, focusSetting: () => {}, useAs: () => {} };
    expect(strategyMinWidthText(ctx, 'DAY')).toBe('7 × ATR');
    const html = renderToStaticMarkup(createElement(ChannelMinWidthContext.Provider, { value: ctx },
      createElement(ChannelDetectorBlock, { channel: SPEC(), onChange: () => {}, tf: 'DAY' })));
    expect(html).toContain('min width 7 × ATR (strategy)');
    const both = minWidthFields([rule([row(chCond()), row(chCond({ tf: 'WEEK' }))])]);
    expect(settingValueText({ unit: 'ATR', value: 7, week: 5.5 }, both)).toBe('7 × ATR, Week 5.5 × ATR');
    expect(wireSettingText({ unit: 'ATR', value: 7 })).toBe('Min channel width 7 × ATR');
    expect(unpackSideText({ setting: { unit: 'ATR', value: 7 }, ownValues: [] })).toBe('7 × ATR');
  });

  it('linked filter and copy: a filter in % always differs from a strategy in × ATR', () => {
    expect(linkedFilterWidthText([5], 7, 'ATR')).toMatchObject({
      differs: true,
      line: 'Min width 5 %, from the filter. This strategy uses 7 × ATR, so these conditions may read another channel than your own rules. '
        + 'Turn them into editable conditions to use 7 × ATR here too.',
    });
    const d = { rules: [rule([row(chCond())])], channelMinWidth: A7 };
    expect(filterCopyWidth(d, { values: [7] }).note).toBe('The filter uses 7 %, this strategy 7 × ATR. The copied conditions will use 7 × ATR.');
  });
});

describe('width conditions and "Use as Min channel width" in × ATR', () => {
  it('"width ≥ 0 + k × ATR 14" of the same TF compares with an ATR setting', () => {
    const n = widthNoteOf({ rc: atrWidth(10), signalType: 'LongOpen', setting: A7, fields: dayFields, unitMeta: META });
    expect(n.text).toBe('Min channel width is 7 × ATR. While the channel is 7 to 10 × ATR wide, this rule gives no signal. '
      + 'To read the wider channel instead, use 10 × ATR as Min channel width.');
    expect(n.offer).toEqual({ value: 10, tf: 'DAY', unit: 'ATR' });
    expect(widthNoteOf({ rc: atrWidth(6), signalType: 'LongOpen', setting: A7, fields: dayFields }).text)
      .toBe('Min channel width is already 7 × ATR, so this is true almost always. You can remove it.');
    // no upper limit: a wide bound is offered too
    const big = widthNoteOf({ rc: atrWidth(25), signalType: 'LongOpen', setting: A7, fields: dayFields, unitMeta: META });
    expect(big.offer).toEqual({ value: 25, tf: 'DAY', unit: 'ATR' });
    expect(big.text).toContain('Min channel width is 7 × ATR. While the channel is 7 to 25 × ATR wide, this rule gives no signal.');
  });

  it('a % condition under an ATR setting: checked on top, the button takes its unit', () => {
    const pct = row(chCond({ metric: 'WIDTH_PCT', min: 10, max: '' }));
    const n = widthNoteOf({ rc: pct, signalType: 'LongOpen', setting: A7, fields: dayFields });
    expect(n.text).toBe('Min channel width is 7 × ATR. This condition is checked on top of it: while the channel is narrower than 10 %, '
      + 'the rule gives no signal. To search channels from 10 % instead, use 10 % as Min channel width.');
    expect(n.offer).toEqual({ value: 10, tf: 'DAY', unit: 'PCT' });
    expect(widthNoteOf({ rc: pct, signalType: 'LongClose', setting: A7, fields: dayFields }))
      .toEqual({ text: 'Min channel width is 7 × ATR. This condition is checked on top of it: while the channel is narrower than 10 %, the rule does not sell.', offer: null });
  });

  it('the click: same unit keeps Week; the other unit sets unit and number for Day and Week', () => {
    const d = { ...newDraft(), id: 2, channelMinWidth: A7, rules: [rule([row(chCond(), 11), atrWidth(10)])] };
    const res = takeAsMinWidth(d, 0, 1);
    expect(res.draft.channelMinWidth).toEqual({ unit: 'ATR', value: 10 });
    expect(res.draft.rules[0].conditions).toHaveLength(1);
    expect(res.note.text).toBe('Min channel width is now 10 × ATR for the whole strategy (was 7 × ATR). The width condition in R1 was removed. '
      + 'Run the Preview again: the rules may read other channels.');
    const p = { ...d, channelMinWidth: { unit: 'PCT', value: 8, week: 12 }, rules: [rule([row(chCond(), 11), row(chCond({ tf: 'WEEK' }), 13), atrWidth(9, 'GTE', {})])] };
    const res2 = takeAsMinWidth(p, 0, 2);
    expect(res2.draft.channelMinWidth).toEqual({ unit: 'ATR', value: 9 });
    expect(res2.note.text).toMatch(/^Min channel width is now 9 × ATR for the whole strategy \(was 8 %\)\./);
  });
});

describe('Indicators Chart: Min Width in × ATR', () => {
  it('the request sends minWidthAtr instead of minWidthPct; the saved set and the route keep it; older sets open in %', () => {
    const det = { ...RECURSIVE_DEFAULT_PARAMS, minWidthAtr: 7.5 };
    const api = detectorApiParams(det);
    expect(api.minWidthAtr).toBe(7.5);
    expect(api).not.toHaveProperty('minWidthPct');
    expect(detectorApiParams(RECURSIVE_DEFAULT_PARAMS)).toMatchObject({ minWidthPct: 0.05 });
    expect(detectorApiParams(RECURSIVE_DEFAULT_PARAMS)).not.toHaveProperty('minWidthAtr');
    expect(sanitizeChannelParams({ detector: det }).detector.minWidthAtr).toBe(7.5);
    expect(sanitizeChannelParams({ detector: { ...RECURSIVE_DEFAULT_PARAMS, minWidthAtr: 3 } }).detector.minWidthAtr).toBe(3);
    expect(sanitizeChannelParams({ detector: { ...RECURSIVE_DEFAULT_PARAMS, minWidthAtr: 0.5 } }).detector).not.toHaveProperty('minWidthAtr');
    expect(sanitizeChannelParams({ detector: RECURSIVE_DEFAULT_PARAMS }).detector).not.toHaveProperty('minWidthAtr');
    const req = normalizeChannelsRequest({ ticker: 'SPY', from: '2024-01-01', to: '2024-06-01', params: api });
    expect(req.params.minWidthAtr).toBe(7.5);
  });

  it('the panel: a unit select only with allowAtr (Screener stays %)', () => {
    const atr = renderToStaticMarkup(createElement(RecursiveParamsPanel, {
      params: { ...RECURSIVE_DEFAULT_PARAMS, minWidthAtr: 7 }, setParam: () => {}, onReset: () => {}, allowAtr: true, context: 'indicators',
    }));
    expect(atr).toContain('Min Width (× ATR)');
    expect(atr).toContain('data-testid="ce-min-width-unit"');
    expect(atr).toMatch(/type="text"[^>]*aria-label="Min width"[^>]*value="7"/); // keeps what is typed, no maximum
    expect(atr).toMatch(/type="range"[^>]*min="1" max="20" step="0.5"/);
    expect(atr).toContain('To compare with a strategy, use the Channels layer of its Backtest chart, view B');
    expect(atr).toContain('A number up to Confirm width keeps every confirmed channel, but not the same picture as 0 %');
    const screener = renderToStaticMarkup(createElement(RecursiveParamsPanel, {
      params: { ...RECURSIVE_DEFAULT_PARAMS, minWidthAtr: 7 }, setParam: () => {}, onReset: () => {},
    }));
    expect(screener).toContain('Min Width (%)');
    expect(screener).not.toContain('ce-min-width-unit');
  });

  it('a result source in × ATR: its own detect params and its own key', () => {
    const src = { ticker: 'SPY', timeFrame: 'DAY', startDate: '2024-01-01', endDate: '2024-06-01', structure: { coveragePct: 0.95, minBars: 5, minWidthPct: 0, minWidthAtr: 7 } };
    expect(detectParamsFromSource(src)).toMatchObject({ minWidthAtr: 7, minWidthPct: 0 });
    const other = { ...src, structure: { ...src.structure, minWidthAtr: 8 } };
    expect(channelSourceKey(src)).not.toBe(channelSourceKey(other));
  });
});
