// Min channel width, stage 4: × ATR in Screener filters (screener logs/agents/architect_channel_min_width_filters_v1.md
// §2, §5, §6, §8 and designer_channel_min_width_filters_v1.md §2-§6). The backend is built against the same contract.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeFilterConditions, toAnyConditionDTO, fromAnyConditionDTO } from '../../api/constructedApi';
import { setIndicatorCatalog } from '../../api/indicatorCatalog';
import {
  fromFilterDTO, toFilterRequest, toConditionDTO, fromConditionDTO, screenerMinWidthAtrUnit,
} from '../../api/screenerApi';
import {
  FILTER_MIN_WIDTH_ERRORS, conditionCaption, filterMinWidthError, filterMinWidthOf, filterReadsAnyChannel, ownWidthNotice,
  runMinWidthText, validateFilter, channelSpecText,
} from '../../components/universeScreener/conditionFormat';
import {
  convertWidthPlan, filterCopyWidth, filterLinkWidthNote, filterWidthChoiceNote, filterWidthChoiceSetting,
  linkedFilterWidthText, linkedFilterWidthsOf, stripLinkedMinWidthAtr,
} from '../../components/strategyConstructor/channelMinWidth';
import { applyFilterImport } from '../../components/strategyConstructor/filterLinkFormat';
import ChannelDetectorBlock from '../../components/strategyConstructor/ChannelDetectorBlock';
import { ChannelMinWidthContext } from '../../components/strategyConstructor/ChannelMinWidthContext';
import RecursiveParamsPanel from '../../components/channelExplorer/RecursiveParamsPanel';
import FilterEditor from '../../components/universeScreener/FilterEditor';
import RunResults from '../../components/universeScreener/RunResults';
import FilterWidthChoice from '../../components/strategyConstructor/FilterWidthChoice';
import { conditionText, EDITOR_MODE, screenerConditionText } from '../../utils/displayLabels';

const TFS = { timeframes: ['RUN', 'DAY', 'WEEK'], runTimeframes: ['DAY', 'WEEK'], params: [], readsChannel: true };
const WIDTH = {
  ...TFS, name: 'CH_WIDTH', displayName: 'Channel width', unit: 'PRICE_RANGE',
  choiceParams: [{ name: 'mode', label: 'In', defaultValue: 'PRICE', defaultOmitted: true,
    choices: [{ value: 'PRICE', label: 'Price', unit: 'PRICE_RANGE' }, { value: 'PCT', label: '% of price', unit: 'PERCENT' }] }],
};
const ATR14 = { name: 'ATR', displayName: 'ATR', unit: 'PRICE_RANGE', timeframes: ['RUN', 'DAY', 'WEEK'], params: [{ name: 'n', min: 1, max: 250, integer: true, defaultValue: 14 }] };
beforeEach(() => setIndicatorCatalog({ indicators: [WIDTH, ATR14], operandKinds: ['CLOSE', 'CONST', 'ATR', 'CH_WIDTH'] }));

const DEFAULTS = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAnnualYieldPct: -2, maxAnnualYieldPct: 2 };
const SPEC = (minWidthPct = 0.05, extra = {}) => ({ coveragePct: 0.95, minBars: 5, minWidthPct, minAgeBars: 0, ...extra });
const WIDE = (spec = SPEC()) => ({
  type: 'COMPARE', left: { kind: 'CH_WIDTH', tf: 'DAY', offset: 0, level: 0, channel: spec }, op: 'GTE',
  right: { kind: 'CONST', value: 0 }, tolerancePct: 0, margin: { sign: 'PLUS', k: 7, of: { kind: 'ATR', n: 14, tf: 'DAY', offset: -1 } },
});
const METRIC = { type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', min: null, max: 0.25 };
const filter = (detectorParams, conditions) => ({
  id: 4, version: 2, name: 'F', startDate: '2020-01-01', detectorParams, active: true, scheduleIds: [], conditions,
});
const ATR_UNIT = screenerMinWidthAtrUnit({ minWidthUnits: [
  { unit: 'PCT', label: '% of price', min: 0, max: 100, maxExclusive: true, step: 1, start: 5 },
  { unit: 'ATR', label: '× ATR', min: 5, max: 20, maxExclusive: false, step: 0.5, start: 5 },
] });

describe('wire: detectorParams.minWidthAtr', () => {
  it('round trip: × ATR kept as a number, a % filter sends no key', () => {
    const d = fromFilterDTO(filter({ ...DEFAULTS, minWidthPct: 0, minWidthAtr: 7 }, [METRIC]), DEFAULTS);
    expect(d.detectorParams.minWidthAtr).toBe(7);
    expect(toFilterRequest(d).detectorParams).toEqual({ ...DEFAULTS, minWidthPct: 0, minWidthAtr: 7, logPrice: true });
    const pct = fromFilterDTO(filter(DEFAULTS, [METRIC]), DEFAULTS);
    expect(pct.detectorParams).not.toHaveProperty('minWidthAtr');
    expect(toFilterRequest(pct).detectorParams).not.toHaveProperty('minWidthAtr');
    expect(toFilterRequest({ ...pct, detectorParams: { ...pct.detectorParams, minWidthAtr: null } }).detectorParams)
      .not.toHaveProperty('minWidthAtr');
    // defaults never carry a unit
    expect(fromFilterDTO(filter({}, []), { ...DEFAULTS, minWidthAtr: 9 }).detectorParams).not.toHaveProperty('minWidthAtr');
  });

  it('the screener meta: the × ATR unit, or null on an older backend', () => {
    expect(ATR_UNIT).toEqual({ unit: 'ATR', label: '× ATR', min: 5, max: 20, maxExclusive: false, step: 0.5, start: 5 });
    expect(screenerMinWidthAtrUnit({})).toBeNull();
    expect(screenerMinWidthAtrUnit({ minWidthUnits: [{ unit: 'PCT' }] })).toBeNull();
    expect(screenerMinWidthAtrUnit({ minWidthUnits: [{ unit: 'ATR', max: 15 }] }).max).toBe(15);
  });

  it('a linked condition keeps channel.minWidthAtr (a dropped key would fail the snapshot check)', () => {
    const linked = { ...METRIC, channel: SPEC(0, { minWidthAtr: 7 }) };
    expect(toConditionDTO(fromConditionDTO(linked)).channel).toEqual({ ...SPEC(0), minWidthAtr: 7 });
    const wide = WIDE(SPEC(0.05, { minWidthAtr: 7 }));
    expect(toAnyConditionDTO(fromAnyConditionDTO(wide)).left.channel.minWidthAtr).toBe(7);
    // an own spec keeps its JSON
    expect(toConditionDTO(fromConditionDTO({ ...METRIC, channel: SPEC() })).channel).toEqual(SPEC());
  });
});

describe('the filter\'s Min Width: checks and texts', () => {
  it('errors by unit (designer §2.4)', () => {
    expect(filterMinWidthError({ minWidthAtr: 7 })).toBeNull();
    expect(filterMinWidthError({ minWidthAtr: 5 })).toBeNull();
    expect(filterMinWidthError({ minWidthAtr: 20 })).toBeNull();
    expect(filterMinWidthError({ minWidthAtr: 7.3 })).toBeNull(); // the step is the server's call
    expect(filterMinWidthError({ minWidthAtr: 4.5 })).toBe(FILTER_MIN_WIDTH_ERRORS.atrRange());
    expect(filterMinWidthError({ minWidthAtr: '20.5' })).toContain('from 5 to 20 × ATR');
    expect(filterMinWidthError({ minWidthAtr: '' })).toBe('Enter Min width.');
    expect(filterMinWidthError({ minWidthPct: '' })).toBe('Enter Min width.');
    expect(filterMinWidthError({ minWidthPct: 1 })).toBe('Min width must be in [0, 100) %');
    expect(filterMinWidthError({ minWidthPct: 0.1 })).toBeNull();
    expect(FILTER_MIN_WIDTH_ERRORS.atrRange()).toBe(
      'Min width must be from 5 to 20 × ATR. A channel is confirmed only from 5 ATR, so a lower value changes nothing.');
    const v = validateFilter({ ...fromFilterDTO(filter({ ...DEFAULTS, minWidthAtr: 4 }, [METRIC]), DEFAULTS) }, '2026-12-24', ATR_UNIT);
    expect(v.ok).toBe(false);
    expect(v.minWidthError).toContain('5 to 20 × ATR');
    expect(v.general).toContain(v.minWidthError);
  });

  it('width of the value blocks, run header, does the filter read a channel', () => {
    expect(filterMinWidthOf({ minWidthAtr: 7 })).toEqual({ unit: 'ATR', value: 7, text: '7 × ATR', invalid: false });
    expect(filterMinWidthOf({ minWidthPct: 0.1 })).toEqual({ unit: 'PCT', value: 10, text: '10 %', invalid: false });
    expect(filterMinWidthOf({ minWidthAtr: 3 }).invalid).toBe(true);
    expect(runMinWidthText({ minWidthPct: 0.05 })).toBe('');
    expect(runMinWidthText({ minWidthPct: 0.1 })).toBe('10 %');
    expect(runMinWidthText({ minWidthPct: 0, minWidthAtr: 7 })).toBe('7 × ATR');
    expect(filterReadsAnyChannel([METRIC])).toBe(true);
    expect(filterReadsAnyChannel([WIDE()])).toBe(true);
    expect(filterReadsAnyChannel([{ type: 'COMPARE', left: { kind: 'CLOSE' }, right: { kind: 'CONST', value: 1 } }])).toBe(false);
  });

  it('the caption of a filter leaves the operand\'s own min width out (designer §3)', () => {
    const spec = SPEC(0.1, { coveragePct: 0.9, minAgeBars: 30 });
    expect(channelSpecText(spec)).toBe('0.9/5/0.1, age ≥ 30');
    expect(channelSpecText(spec, undefined, { withWidth: false })).toBe('0.9/5, age ≥ 30');
    const c = fromFilterDTO(filter(DEFAULTS, [WIDE(spec)]), DEFAULTS).conditions[0];
    expect(conditionCaption(c, 'DAY', { filter: true })).toContain('{0.9/5, age ≥ 30}');
    expect(conditionCaption(c, 'DAY')).toContain('{0.9/5/0.1, age ≥ 30}');
    // only the width differs: nothing printed in a filter
    const w = fromFilterDTO(filter(DEFAULTS, [WIDE(SPEC(0.1))]), DEFAULTS).conditions[0];
    expect(conditionCaption(w, 'DAY', { filter: true })).not.toContain('{');
    expect(screenerConditionText(w)).not.toContain('min width');
  });

  it('F5: an older version\'s own operand width is named until the next save; never sent', () => {
    const d = fromFilterDTO(filter(DEFAULTS, [WIDE(SPEC(0.1))]), DEFAULTS);
    const w = filterMinWidthOf(d.detectorParams);
    expect(ownWidthNotice(d.conditions[0], w)).toBe(
      "Saved with its own Min width 10 % for this value. It now uses the filter's Min Width (5 %); Save stores that as a new version.");
    expect(toFilterRequest(d).conditions[0].left.channel).toEqual(SPEC(0.1));
    // equal to the filter's number, a new operand, an × ATR filter: no notice
    expect(ownWidthNotice(fromFilterDTO(filter(DEFAULTS, [WIDE()]), DEFAULTS).conditions[0], w)).toBe('');
    expect(ownWidthNotice(d.conditions[0], filterMinWidthOf({ minWidthPct: 0.1 }))).toBe('');
    const atr = fromFilterDTO(filter({ ...DEFAULTS, minWidthPct: 0, minWidthAtr: 7 }, [WIDE(SPEC(0.1))]), DEFAULTS);
    expect(ownWidthNotice(atr.conditions[0], filterMinWidthOf(atr.detectorParams))).toBe('');
    // two values in one row
    const two = { ...WIDE(SPEC(0.1)), margin: { sign: 'PLUS', k: 1, of: { kind: 'CH_WIDTH', tf: 'DAY', offset: 0, level: 0, channel: SPEC(0.08) } } };
    const t = fromFilterDTO(filter(DEFAULTS, [two]), DEFAULTS);
    expect(ownWidthNotice(t.conditions[0], w)).toContain('own Min width 10 % (left) and 8 % (margin)');
  });
});

describe('the editor', () => {
  const editor = (detectorParams, conditions, extra = {}) => renderToStaticMarkup(createElement(FilterEditor, {
    initialDraft: fromFilterDTO(filter(detectorParams, conditions), DEFAULTS), detectorDefaults: DEFAULTS, schedules: [],
    onSaved: () => {}, onCancel: () => {}, onOpenTicker: () => {}, minWidthAtrUnit: ATR_UNIT, ...extra,
  }));

  it('the closed Detector params show the width when the filter reads a channel', () => {
    expect(editor({ ...DEFAULTS, minWidthPct: 0, minWidthAtr: 7 }, [METRIC])).toContain('min width 7 × ATR');
    expect(editor(DEFAULTS, [METRIC])).toContain('min width 5 %');
    expect(editor(DEFAULTS, [{ type: 'COMPARE', left: { kind: 'CLOSE', tf: 'DAY', offset: 0 }, op: 'GT', right: { kind: 'CONST', value: 1 }, tolerancePct: 0 }]))
      .not.toContain('filter-min-width-summary');
    expect(editor({ ...DEFAULTS, minWidthAtr: 3 }, [METRIC])).toContain('min width: invalid');
  });

  it('a value block shows the filter\'s width read-only with Change', () => {
    const html = editor({ ...DEFAULTS, minWidthPct: 0, minWidthAtr: 7 }, [WIDE()]);
    expect(html).toContain('min width 7 × ATR (filter)');
    expect(html).not.toContain('channel min width %');
  });

  it('the panel in a filter: unit select, filter texts, error under the field', () => {
    const panel = (params, extra = {}) => renderToStaticMarkup(createElement(RecursiveParamsPanel, {
      params: { ...DEFAULTS, ...params }, setParam: () => {}, onReset: () => {}, context: 'filter', allowAtr: true, atrUnit: ATR_UNIT, ...extra,
    }));
    const atr = panel({ minWidthAtr: 7 });
    expect(atr).toContain('Min Width (× ATR)');
    expect(atr).toContain('value="7"');
    expect(atr).toContain('One unit for the whole filter.');
    expect(atr).toContain('Min Width applies to every channel this filter reads');
    expect(panel({})).toContain('>Min Width<');
    const bad = panel({ minWidthAtr: '4.5' }, { minWidthError: FILTER_MIN_WIDTH_ERRORS.atrRange(), showErrors: true });
    expect(bad).toContain('value="4.5"');
    expect(bad).toContain('aria-invalid="true"');
    expect(bad).toContain('A channel is confirmed only from 5 ATR');
    // an older backend: no unit select; the chart keeps its texts
    expect(panel({}, { allowAtr: false })).not.toContain('ce-min-width-unit');
    expect(renderToStaticMarkup(createElement(RecursiveParamsPanel, { params: DEFAULTS, setParam: () => {}, onReset: () => {} })))
      .not.toContain('applies to every channel');
  });

  it('a block outside a filter context keeps its own min width field', () => {
    const html = renderToStaticMarkup(createElement(ChannelDetectorBlock, { channel: SPEC(0.1), onChange: () => {}, inFilter: true }));
    expect(html).not.toContain('(filter)');
    const ctx = renderToStaticMarkup(createElement(ChannelMinWidthContext.Provider, {
      value: { source: 'filter', unit: 'ATR', value: null, text: '', invalid: true, focusSetting: () => {} },
    }, createElement(ChannelDetectorBlock, { channel: SPEC(), onChange: () => {}, inFilter: true })));
    expect(ctx).toContain('min width: fix it in Detector params');
  });

  it('the run header and the ticker title name a non-default width', () => {
    const html = (detectorParams) => renderToStaticMarkup(createElement(RunResults, {
      run: { id: 1, status: 'DONE', results: [{ ticker: 'SPY', status: 'PASS', flags: [], conditions: [{ status: 'PASS' }] }] },
      conditions: [METRIC], onOpenTicker: () => {}, detectorParams,
    }));
    const atr = html({ ...DEFAULTS, minWidthAtr: 7 });
    expect(atr).toContain('Min width</span> <b>7 × ATR</b>');
    expect(atr).toContain('detector params (min width 7 × ATR)');
    expect(html(DEFAULTS)).not.toContain('run-min-width');
  });
});

describe('in a strategy: LINK and COPY of an × ATR filter', () => {
  const cond = (over = {}) => ({ ...METRIC, channel: SPEC(), ...over });
  const row = (condition, extra = {}) => ({ id: null, condition, links: {}, ...extra });
  const rule = (conditions) => ({ id: 1, signalType: 'LongOpen', note: '', conditions });
  const ATR_CMW = { unit: 'ATR', values: [7], suggested: { unit: 'ATR', value: 7 } };

  it('the linked group names the filter\'s × ATR', () => {
    const r = rule([row(cond({ channel: SPEC(0, { minWidthAtr: 7 }) }), { fromFilter: 3 })]);
    const w = linkedFilterWidthsOf(r, 3);
    expect(w).toEqual({ unit: 'ATR', values: [7] });
    expect(linkedFilterWidthText(w.values, 10, 'PCT', w.unit).line).toBe(
      'Min width 7 × ATR, from the filter. This strategy uses 10 %, so these conditions may read another channel than your own rules. '
      + 'Turn them into editable conditions to use 10 % here too.');
    expect(linkedFilterWidthText(w.values, 7, 'ATR', w.unit)).toEqual({ line: 'Min width 7 × ATR, from the filter.', header: '', differs: false });
    expect(linkedFilterWidthText([5], 5, 'ATR', 'PCT').differs).toBe(true);
    expect(conditionText(r.conditions[0].condition, { mode: EDITOR_MODE })).toContain('min width 7 × ATR');
  });

  it('Link note (designer §6.1)', () => {
    const mine = { rules: [rule([row(cond())])], channelMinWidth: { unit: 'PCT', value: 10, week: '' } };
    expect(filterLinkWidthNote(mine, ATR_CMW)).toBe("The linked conditions keep the filter's Min width 7 × ATR. This strategy's own rules read 10 %.");
    expect(filterLinkWidthNote({ ...mine, channelMinWidth: { unit: 'ATR', value: 7 } }, ATR_CMW)).toBe('');
    expect(filterLinkWidthNote({ ...mine, channelMinWidth: null }, ATR_CMW)).toContain('keep their own Min width');
  });

  it('Copy: the four targets (designer §6.2, §6.3)', () => {
    const empty = { rules: [], channelMinWidth: { unit: 'PCT', value: 5, week: '' } };
    expect(filterCopyWidth(empty, ATR_CMW)).toEqual({
      note: 'Min channel width of this strategy becomes 7 × ATR, as in the filter.', setting: { unit: 'ATR', value: 7, week: '' }, choose: null,
    });
    const mine = { rules: [rule([row(cond())])], channelMinWidth: { unit: 'PCT', value: 10, week: '' } };
    expect(filterCopyWidth(mine, ATR_CMW).note).toBe('The filter uses 7 × ATR, this strategy 10 %. The copied conditions will use 10 %.');
    expect(filterCopyWidth({ ...mine, channelMinWidth: { unit: 'ATR', value: 7 } }, ATR_CMW).note).toBe('');
    const older = { rules: [rule([row(cond({ channel: SPEC(0.1) }))])], channelMinWidth: null };
    expect(filterCopyWidth(older, ATR_CMW)).toEqual({
      note: '', setting: null, choose: { filter: { unit: 'ATR', value: 7 }, strategy: { unit: 'PCT', value: 10 }, ownValues: [10] },
    });
    expect(filterCopyWidth(older, { values: [5], suggested: { unit: 'PCT', value: 5 }, unit: 'PCT' }).note)
      .toBe('The copied conditions keep Min width 5 %, as in the filter.');
    const two = { rules: [rule([row(cond({ channel: SPEC(0.1) })), row(cond())])], channelMinWidth: null };
    expect(filterCopyWidth(two, ATR_CMW).choose.strategy).toBeNull();
  });

  it('the choice: setting, note, applied by Copy; nothing chosen = nothing applied', () => {
    const choose = { filter: { unit: 'ATR', value: 7 }, strategy: null, ownValues: [5, 10] };
    expect(filterWidthChoiceSetting(choose, null)).toBeNull();
    expect(filterWidthChoiceSetting(choose, 'FILTER')).toEqual({ unit: 'ATR', value: 7, week: '' });
    expect(filterWidthChoiceSetting(choose, 'VALUE', '')).toBeNull();
    expect(filterWidthChoiceSetting(choose, 'VALUE', '100')).toBeNull();
    expect(filterWidthChoiceSetting(choose, 'VALUE', '8')).toEqual({ unit: 'PCT', value: 8, week: '' });
    expect(filterWidthChoiceSetting({ ...choose, strategy: { unit: 'PCT', value: 10 } }, 'STRATEGY')).toEqual({ unit: 'PCT', value: 10, week: '' });
    expect(filterWidthChoiceNote({ unit: 'ATR', value: 7 }, [10], true)).toBe('Min channel width is now 7 × ATR for the whole strategy '
      + '(the conditions used 10 %). Run the Preview again: the rules may read other channels. Saving makes this permanent; the earlier version is kept.');
    const html = renderToStaticMarkup(createElement(FilterWidthChoice, {
      choose, strategyName: 'ChannelDayBuyWeek', choice: null, typed: '', onChoice: () => {}, onTyped: () => {},
    }));
    expect(html).toContain('«ChannelDayBuyWeek» sets Min width in each condition (5 % and 10 %)');
    expect(html).toContain('7 × ATR, as in the filter: your existing rules will read other channels');
    expect(html).toContain('one number for all');

    const dto = normalizeFilterConditions({
      mode: 'COPY', filter: { id: 3, name: 'F', version: 2 }, conditions: [{ condition: cond() }], channelMinWidth: ATR_CMW,
    });
    expect(dto.channelMinWidth).toEqual(ATR_CMW);
    const older = { name: 'S', rules: [rule([row(cond({ channel: SPEC(0.1) }))])], channelMinWidth: null };
    expect(applyFilterImport(older, { signalType: 'LongOpen' }, dto).draft.channelMinWidth).toBeNull();
    expect(applyFilterImport(older, { signalType: 'LongOpen' }, dto, { minWidth: { setting: { unit: 'ATR', value: 7, week: '' } } })
      .draft.channelMinWidth).toEqual({ unit: 'ATR', value: 7, week: '' });
  });

  it('Turn into editable conditions: strip × ATR; the plan by target', () => {
    const linked = row(cond({ channel: SPEC(0, { minWidthAtr: 7 }) }), { fromFilter: 3 });
    const r = { ...rule([linked]), filterLinks: [{ filterId: 3, version: 2, name: 'F' }] };
    const stripped = stripLinkedMinWidthAtr(r, 3);
    expect(stripped.conditions[0].condition.channel).toEqual(SPEC(0.05));
    expect(linked.condition.channel.minWidthAtr).toBe(7); // pure
    expect(convertWidthPlan({ rules: [r], channelMinWidth: null }, 0, 3)).toEqual({ kind: 'auto', setting: { unit: 'ATR', value: 7, week: '' } });
    const older = { rules: [{ ...r, conditions: [linked, row(cond({ channel: SPEC(0.1) }))] }], channelMinWidth: null };
    expect(convertWidthPlan(older, 0, 3)).toEqual({
      kind: 'choose', choose: { filter: { unit: 'ATR', value: 7 }, strategy: { unit: 'PCT', value: 10 }, ownValues: [10] },
    });
    expect(convertWidthPlan({ ...older, channelMinWidth: { unit: 'PCT', value: 10 } }, 0, 3)).toEqual({ kind: 'none' });
    const pct = { ...rule([row(cond(), { fromFilter: 3 })]), filterLinks: r.filterLinks };
    expect(convertWidthPlan({ rules: [pct], channelMinWidth: null }, 0, 3)).toEqual({ kind: 'none' });
  });
});
