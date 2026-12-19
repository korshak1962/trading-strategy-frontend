// Constructed chart layers, Part 2 (screener architect_constructed_chart_layers_v2 §P2.8): rule series
// as picker / chart entries (groups, defaults, legacy line superseded, alignment by bar), the
// sub-pane split, reference placement (never rescales, edge labels) and the rule checklist
// (run-length lookup, value resolution: series / threshold / candle + overrides / const).
import { describe, expect, it } from 'vitest';
import { buildSeriesList, defaultSelectedIds } from '../../utils/indicatorSeries';
import {
  buildRuleSeriesEntries, buildSubPanes, isPricePaneSeries, paneValueRange, referencePlacement, ruleValueAtMs,
  isProvisionalAtMs, ruleGroupId, MAX_SUB_PANES,
} from '../../utils/ruleSeries';
import {
  runAt, buildChecklistModel, checklistAt, sideValue, conditionLine, ruleHead, ruleSummary, ruleChecklistMissing, formatRuleValue,
} from '../../utils/ruleChecklist';
import { parseExchangeTs } from '../../utils/dates';

const day = (d) => `2023-01-${String(d).padStart(2, '0')}T00:00:00`;
const prices = [9, 10, 11, 12, 13, 17].map((d, i) => ({ date: day(d), open: 100 + i, high: 102 + i, low: 98 + i, close: 101 + i, volume: 1000 }));
const ms = (d) => parseExchangeTs(day(d)).getTime();

const KEY = 'Constructed:63@1';
const chart = {
  prices,
  priceIndicators: { 'R2 AT_ENTRY(DAY LOWEST(10)[-1])': [{ date: day(9), value: 1 }], SMA_50: [{ date: day(9), value: 2 }] },
  indicators: {},
  ruleSeries: [
    { id: `${KEY}|s1`, strategyKey: KEY, strategyName: 'ChannelDayBuyWeek', uses: [{ rule: 'R1', signalType: 'LongOpen', condition: 0, side: 'METRIC' }],
      label: 'Slope of the current day channel (%/yr)', codeLabel: 'CHANNEL DAY L0 SLOPE_PCT_YEAR', pane: 'PERCENT:CHANNEL_SLOPE_PCT_YEAR',
      step: true, defaultOn: true, values: [32, 32, 30, null, 28, 27], references: [{ value: 12, label: '≥ 12', rule: 'R1', op: '>=' }] },
    { id: `${KEY}|s3`, strategyKey: KEY, strategyName: 'ChannelDayBuyWeek',
      uses: [{ rule: 'R1', condition: 2, side: 'METRIC' }, { rule: 'R3', condition: 0, side: 'METRIC' }],
      label: 'Position in the current day channel', codeLabel: 'CHANNEL DAY L0 POSITION', pane: 'RATIO:CHANNEL_POSITION',
      step: true, defaultOn: true, values: [0.43, 0.4, 0.22, 0.13, 0.31, 0.42] },
    { id: `${KEY}|s4`, strategyKey: KEY, strategyName: 'ChannelDayBuyWeek', uses: [{ rule: 'R1', condition: 3, side: 'LEFT' }],
      label: 'Close of the last closed week', codeLabel: 'WEEK close[-1]', pane: 'PRICE', step: true, defaultOn: true,
      values: [388.04, 388.04, 388.04, 388.04, 388.04, 398.47], provisionalFrom: 5 },
    { id: `${KEY}|s6`, strategyKey: KEY, strategyName: 'ChannelDayBuyWeek', uses: [{ rule: 'R2', condition: 0, side: 'RIGHT' }],
      label: 'Lowest low of the 10 bars before entry', pane: 'PRICE', step: true, defaultOn: true,
      priceIndicatorKey: 'R2 AT_ENTRY(DAY LOWEST(10)[-1])', values: [null, null, 95, 95, 96, null], segmentStarts: [2, 4] },
    { id: `${KEY}|s7`, strategyKey: KEY, strategyName: 'ChannelDayBuyWeek', uses: [{ rule: 'R2', condition: 1, side: 'LEFT' }],
      label: 'SMA 100', pane: 'PRICE', step: false, defaultOn: false, values: [1, 2, 3, 4, 5, 6] },
    { id: `${KEY}|s8`, strategyKey: KEY, strategyName: 'ChannelDayBuyWeek', uses: [{ rule: 'R2', condition: 1, side: 'THRESHOLD' }],
      label: 'SMA 100 + 2 %', pane: 'PRICE', step: false, defaultOn: true, values: [1.02, 2.04, 3.06, 4.08, 5.1, 6.12] },
  ],
  ruleChecklist: [{
    strategyKey: KEY, strategyName: 'ChannelDayBuyWeek',
    reasonTexts: { NOT_LONG: 'not in a position', WARMUP: 'warming up' },
    rules: [
      { rule: 'R1', signalType: 'LongOpen', label: 'R1 Buy', runs: [[0, 'N', 'WARMUP'], [2, 'F'], [4, 'P']],
        conditions: [
          { index: 0, text: 'Current channel: slope (% per year) is at least 12', runs: [[0, 'P']], left: { series: `${KEY}|s1` }, min: 12 },
          { index: 3, text: 'The previous week\'s close is above the high 2 weeks ago', runs: [[0, 'F'], [4, 'P']],
            left: { series: `${KEY}|s4` }, right: { const: 380 }, tolerancePct: 2 },
          { index: 4, text: 'Breakout confirmed (any way)', runs: [[0, 'F', 'WARMUP'], [4, 'P']], details: [[4, 'level confirmed: retest, zone 344.90–351.95']] },
        ] },
      { rule: 'R2', signalType: 'LongClose', label: 'R2 Sell', runs: [[0, 'F']],
        conditions: [
          { index: 0, text: 'Close is below the lowest low of the 10 bars before entry', runs: [[0, 'F', 'NOT_LONG'], [2, 'F']],
            left: { barField: 'CLOSE', overrides: [[3, 99.5], [4, null]] }, right: { series: `${KEY}|s6` } },
          { index: 1, text: 'SMA 100 is above SMA 100 + 2 %', runs: [[0, 'F']],
            left: { series: `${KEY}|s7` }, right: { series: `${KEY}|s8`, base: `${KEY}|s7` } },
          { index: 2, text: 'Hidden one', runs: [[0, 'F']], left: { series: 'x', hidden: true } },
        ] },
    ],
  }],
};

describe('rule series entries', () => {
  it('builds rule entries after the legacy ones, drops the legacy line the backend claims, groups by strategy', () => {
    const list = buildSeriesList(chart);
    const legacy = list.filter((s) => s.kind === 'price');
    expect(legacy.map((s) => s.name)).toEqual(['SMA_50']); // R2 AT_ENTRY line superseded by s6
    const rules = list.filter((s) => s.kind === 'rule');
    expect(rules).toHaveLength(6);
    expect(rules.every((s) => s.group === ruleGroupId(KEY))).toBe(true);
    const pos = rules.find((s) => s.name === `${KEY}|s3`);
    expect(pos.ruleLabel).toBe('R1 Buy');
    expect(pos.alsoRules).toEqual(['R3']);
    expect(rules[0].color).not.toBe(legacy[0].color);
  });

  it('defaults: defaultOn false -> off (bare operand behind a tolerance), the rest on', () => {
    const ids = defaultSelectedIds(buildSeriesList(chart));
    expect(ids.has(`rule:${KEY}|s7`)).toBe(false);
    expect(ids.has(`rule:${KEY}|s8`)).toBe(true);
    expect(ids.has(`rule:${KEY}|s1`)).toBe(true);
  });

  it('aligns values on the bars of the given price list (preview) and keeps null gaps', () => {
    const shifted = prices.map((p, i) => ({ ...p, date: day(20 + i) }));
    const [slope] = buildRuleSeriesEntries(chart, shifted);
    expect(slope.points[0].ms).toBe(parseExchangeTs(day(20)).getTime());
    expect(slope.points[3].value).toBeNull();
    const [own] = buildRuleSeriesEntries(chart);
    expect(ruleValueAtMs(own, ms(11))).toBe(30);
    expect(ruleValueAtMs(own, ms(12))).toBeNull();
    expect(ruleValueAtMs(own, ms(30))).toBeNull();
  });

  it('provisional tail and segment starts', () => {
    const entries = buildRuleSeriesEntries(chart);
    const week = entries.find((s) => s.name === `${KEY}|s4`);
    expect(isProvisionalAtMs(week, ms(13))).toBe(false);
    expect(isProvisionalAtMs(week, ms(17))).toBe(true);
    const stop = entries.find((s) => s.name === `${KEY}|s6`);
    expect([...stop.segmentStarts]).toEqual([2, 4]);
  });

  it('price pane vs sub-panes; at most MAX_SUB_PANES, the rest hidden; legacy pane first', () => {
    const list = buildSeriesList(chart);
    expect(list.filter(isPricePaneSeries).map((s) => s.name)).toContain(`${KEY}|s4`);
    const many = [
      { kind: 'sub', name: 'long PnL' },
      ...['A', 'B', 'C', 'D', 'E'].map((k) => ({ kind: 'rule', pane: `PERCENT:${k}`, label: k })),
    ];
    const { shown, hidden } = buildSubPanes(many);
    expect(shown).toHaveLength(MAX_SUB_PANES);
    expect(shown[0].key).toBe('legacy');
    expect(shown[0].title).toBe('Indicator Chart');
    expect(hidden.map((p) => p.key)).toEqual(['PERCENT:D', 'PERCENT:E']);
    expect(shown[1].title).toBe('A (%)');
  });

  it('no legacy pane when no legacy sub series has data', () => {
    const series = [{ kind: 'sub', name: 'long PnL' }, { kind: 'rule', pane: 'PERCENT:A', label: 'A' }];
    const none = buildSubPanes(series, MAX_SUB_PANES, () => false);
    expect(none.shown.map((p) => p.key)).toEqual(['PERCENT:A']);
    const some = buildSubPanes(series, MAX_SUB_PANES, (s) => s.name === 'long PnL');
    expect(some.shown.map((p) => p.key)).toEqual(['legacy', 'PERCENT:A']);
  });
});

describe('references never rescale the axis', () => {
  it('inside the range -> a line; outside -> pinned to the edge', () => {
    const mm = { min: 300, max: 400 };
    expect(referencePlacement(350, mm, 100)).toEqual({ y: 50, edge: null });
    expect(referencePlacement(0, mm, 100)).toEqual({ y: 100, edge: 'bottom' });
    expect(referencePlacement(1000, mm, 100)).toEqual({ y: 0, edge: 'top' });
    expect(referencePlacement(NaN, mm, 100)).toBeNull();
  });

  it('pane range from the values only; a flat series gets a band', () => {
    expect(paneValueRange([0.4, 0.4])).toEqual({ min: 0.38, max: 0.42000000000000004 });
    expect(paneValueRange([0, 0])).toEqual({ min: -1, max: 1 });
    expect(paneValueRange([null])).toBeNull();
    const r = paneValueRange([10, 20]);
    expect(r.min).toBe(9);
    expect(r.max).toBe(21);
  });
});

describe('rule checklist', () => {
  it('run-length lookup', () => {
    const runs = [[0, 'N', 'WARMUP'], [2, 'F'], [4, 'P']];
    expect(runAt(runs, 0)).toEqual({ code: 'N', reason: 'WARMUP' });
    expect(runAt(runs, 3)).toEqual({ code: 'F', reason: null });
    expect(runAt(runs, 4)).toEqual({ code: 'P', reason: null });
    expect(runAt(runs, 999)).toEqual({ code: 'P', reason: null });
    expect(runAt([[5, 'P']], 2)).toBeNull();
    expect(runAt([], 2)).toBeNull();
  });

  it('side values: series, threshold with base, candle with overrides, const with tolerance, hidden', () => {
    const model = buildChecklistModel(chart);
    expect(sideValue({ series: `${KEY}|s1` }, 2, model)).toEqual({ value: 30 });
    expect(sideValue({ series: `${KEY}|s8`, base: `${KEY}|s7` }, 1, model)).toEqual({ value: 2.04, base: 2 });
    expect(sideValue({ barField: 'CLOSE' }, 2, model)).toEqual({ value: 103 });
    const overridden = { barField: 'CLOSE', overrides: [[3, 99.5], [4, null]] };
    expect(sideValue(overridden, 3, model)).toEqual({ value: 99.5 });
    expect(sideValue(overridden, 4, model)).toEqual({ value: null });
    expect(sideValue({ const: 380 }, 0, model, 2).value).toBeCloseTo(387.6, 9);
    expect(sideValue({ const: 380 }, 0, model).value).toBe(380);
    expect(sideValue({ series: 'x', hidden: true }, 0, model)).toEqual({ value: null, hidden: true });
  });

  it('checklist of a bar: statuses, reasons in words, values, details on PASS, fired rule', () => {
    const model = buildChecklistModel(chart);
    const signals = [{ type: 'LongOpen', comment: 'R1 LongOpen: ...' }];
    const [s] = checklistAt(model, ms(13), signals);
    const [r1, r2] = s.rules;
    expect(r1.code).toBe('P');
    expect(r1.fired).toBe(true);
    expect(ruleHead(r1)).toBe('R1 Buy: pass · fired');
    expect(conditionLine(r1.conditions[0])).toBe('✓ Current channel: slope (% per year) is at least 12: 28');
    expect(conditionLine(r1.conditions[1])).toBe('✓ The previous week\'s close is above the high 2 weeks ago: 388.04 vs 387.60 (before tolerance 380)');
    expect(conditionLine(r1.conditions[2])).toBe('✓ Breakout confirmed (any way): level confirmed: retest, zone 344.90–351.95');
    expect(r2.fired).toBe(false);
    // one line per rule in a tooltip without room for the conditions
    expect(ruleSummary(r1)).toBe('R1 Buy: pass · fired');
    expect(ruleSummary(r2)).toBe(`${ruleHead(r2)} · ${r2.conditions.filter((c) => c.code === 'P').length} of ${r2.conditions.length} ✓`);
    expect(conditionLine(r2.conditions[0])).toBe('✗ Close is below the lowest low of the 10 bars before entry: – vs 96');
    expect(conditionLine(r2.conditions[2])).toBe('✗ Hidden one: value hidden (chart limit)');

    const [early] = checklistAt(model, ms(9), []);
    expect(ruleHead(early.rules[0])).toBe('R1 Buy: not evaluated (warming up)');
    expect(conditionLine(early.rules[1].conditions[0])).toBe('✗ Close is below the lowest low of the 10 bars before entry: not in a position');
    expect(early.rules[0].conditions[2].detail).toBeNull();
    expect(checklistAt(model, ms(30), [])).toEqual([]);
  });

  it('two constructed strategies with the same rule label: only the one that passed is marked fired', () => {
    const rule = (runs) => ({ rule: 'R1', signalType: 'LongOpen', label: 'R1 Buy', runs, conditions: [] });
    const two = {
      prices,
      ruleChecklist: [
        { strategyKey: 'Constructed:63@1', strategyName: 'A', rules: [rule([[0, 'F']])] },
        { strategyKey: 'Constructed:70@2', strategyName: 'B', rules: [rule([[0, 'F'], [4, 'P']])] },
      ],
    };
    const model = buildChecklistModel(two);
    // B's R1 emitted on bar 4 ("R1 " prefix, no strategy key on the signal): A's R1 failed there
    const [a, b] = checklistAt(model, ms(13), [{ type: 'LongOpen', comment: 'R1 LongOpen: ...' }]);
    expect(a.rules[0].fired).toBe(false);
    expect(ruleHead(a.rules[0])).toBe('R1 Buy: fail');
    expect(b.rules[0].fired).toBe(true);
    // both passed: both read as fired (the signal cannot tell them apart)
    const both = { ...two, ruleChecklist: two.ruleChecklist.map((s) => ({ ...s, rules: [rule([[0, 'P']])] })) };
    const marks = checklistAt(buildChecklistModel(both), ms(13), [{ type: 'LongOpen', comment: 'R1 LongOpen: ...' }]);
    expect(marks.map((s) => s.rules[0].fired)).toEqual([true, true]);
    // a passing rule of the other signal type is not fired
    expect(checklistAt(model, ms(13), [{ type: 'LongClose', comment: 'R1 LongClose: ...' }])[1].rules[0].fired).toBe(false);
  });

  it('formats values', () => {
    expect(formatRuleValue(412.3)).toBe('412.30');
    expect(formatRuleValue(0.2197)).toBe('0.220');
    expect(formatRuleValue(12)).toBe('12');
    expect(formatRuleValue(1234567.8)).toBe('1,234,568');
    expect(formatRuleValue(null)).toBe('–');
  });

  it('"Re-run" only for a constructed config without a checklist', () => {
    const cfg = { strategyNameToParams: { [KEY]: {} } };
    expect(ruleChecklistMissing({ chartDataDTO: chart }, cfg)).toBe(false);
    expect(ruleChecklistMissing({ chartDataDTO: { prices } }, cfg)).toBe(true);
    expect(ruleChecklistMissing({ chartDataDTO: { prices } }, { strategyNameToParams: { SmaStrategy: {} } })).toBe(false);
    expect(ruleChecklistMissing({ chartDataDTO: { prices: [] } }, cfg)).toBe(false);
  });
});
