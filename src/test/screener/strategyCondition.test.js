// Constructor stage 4d (screener logs/agents/architect_constructor_stage4d_v2.md, designer_constructor_stage4d_v1.md):
// the STRATEGY screener condition - wire adapters, code / display captions, client validation and the
// run limit, the result cell texts, the context columns, the run notes and the progress estimate.
// Fixtures are hand-written from the Architect contract (re-check against the backend's B3 / B4 answers).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  toConditionDTO, fromConditionDTO, toFilterRequest, fromFilterDTO, normalizeRun, normalizeStrategyDraft,
  strategyDraftRequestOf, normalizeFilter, setStrategyMeta, getStrategyMeta, parseStrategyKey,
} from '../../api/screenerApi';
import {
  evalTfOf, conditionCaption, conditionShort, validateFilter, reasonText,
} from '../../components/universeScreener/conditionFormat';
import {
  newStrategyCondition, strategyRuns, strategyRunKey, runLimitErrors, strategyCellLines, strategyCellTitle,
  contextCell, periodsUsed, strategyRunNotes, secondsLeft, leftText, zonedMs, strategyTimeHint, pinnedStatusOf,
  smaCoverageText, strategyStateOptions, strategySortValue, backtestBlocked, strategyValuesLine,
} from '../../components/universeScreener/strategyConditionFormat';
import { screenerConditionText, strategyConditionText } from '../../utils/displayLabels';

const read = (name) => JSON.parse(readFileSync(new URL(`../fixtures/strategy_condition/${name}`, import.meta.url), 'utf8'));
const DRAFT = read('draft_case_321.json');
const RUN = read('run_with_strategy.json');
const DETECTOR = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAnnualYieldPct: -2, maxAnnualYieldPct: 100, logPrice: true };

const strat = (over = {}, tf = 'DAY') => ({
  type: 'STRATEGY',
  tf,
  strategy: {
    key: 'Constructed:54@1', name: 'Level breakout (bricks) · base', values: { $MinStrength: 3 }, state: 'ENTRY',
    bars: 3, rule: null, anchor: null, source: null, ...over,
  },
});

const filterDraft = (conditions, startDate = '2020-01-01') => ({
  name: 'F', startDate, detectorParams: DETECTOR, conditions, scheduleIds: [], active: true,
});

afterEach(() => setStrategyMeta({}));

describe('wire adapters', () => {
  it('round-trips a STRATEGY condition; bars only with ENTRY_WITHIN, rule only with RULE', () => {
    const dto = DRAFT.condition;
    const ed = fromConditionDTO(dto);
    expect(ed.type).toBe('STRATEGY');
    expect(ed.strategy.anchor).toBe('2020-01-01');
    expect(ed.strategy.source).toEqual({ caseId: 321, caseName: 'QQQ levels best', ticker: 'QQQ', startDate: '2020-01-01', endDate: '2026-11-02' });
    // values: key-sorted canonical map
    expect(Object.keys(ed.strategy.values)).toEqual(['$MinStrength', '$TakeProfitStrength', 'R2.C1.right']);
    const back = toConditionDTO(ed);
    expect(back).toEqual({
      type: 'STRATEGY', tf: 'DAY',
      strategy: {
        key: 'Constructed:54@1', name: 'Level breakout (bricks) · base',
        values: { $MinStrength: 3, $TakeProfitStrength: 4, 'R2.C1.right': 0 },
        state: 'ENTRY_WITHIN', bars: 3, anchor: '2020-01-01', source: dto.strategy.source,
      },
    });
    expect(toConditionDTO(strat({ state: 'ENTRY', bars: 3, rule: 'R1' })).strategy).toEqual({
      key: 'Constructed:54@1', name: 'Level breakout (bricks) · base', values: { $MinStrength: 3 }, state: 'ENTRY',
    });
    expect(toConditionDTO(strat({ state: 'RULE', rule: 'R2' })).strategy.rule).toBe('R2');
  });

  it('a case source keeps its trade start (backend CaseSourceDTO.tradeStart, NON_NULL)', () => {
    const src = { caseId: 313, caseName: 'FIVN', ticker: 'FIVN', startDate: '2020-01-01', endDate: '2026-11-02', tradeStart: '2026-01-01' };
    const ed = fromConditionDTO({ type: 'STRATEGY', tf: 'DAY', strategy: { key: 'Constructed:54@1', name: 'L', values: {}, state: 'ENTRY', anchor: '2020-01-01', source: src } });
    expect(ed.strategy.source.tradeStart).toBe('2026-01-01');
    expect(toConditionDTO(ed).strategy.source).toEqual(src);
  });

  it('an absent anchor stays absent (follows the filter start, D-S2)', () => {
    const req = toFilterRequest(filterDraft([strat()]));
    expect(req.conditions[0].strategy).not.toHaveProperty('anchor');
    expect(req.conditions[0].strategy).not.toHaveProperty('source');
  });

  it('normalizes the draft endpoint answer', () => {
    const d = normalizeStrategyDraft(DRAFT);
    expect(d.condition.strategy.state).toBe('ENTRY_WITHIN');
    expect(d.strategy.id).toBe(54);
    expect(d.strategy.version).toBe(1);
    expect(d.strategy.currentVersion).toBe(2);
    expect(d.strategy.rules.map((r) => r.label)).toEqual(['R1', 'R2', 'R3']);
    expect(d.strategy.params[2]).toMatchObject({ name: 'R2.C1.right', axis: false, fromCase: false });
    expect(d.strategy.runTimeFrames).toEqual(['DAY', 'WEEK']);
    expect(d.source).toMatchObject({ caseId: 321, trades: 24, inUniverse: true, tradeStart: null }); // absent on the wire → null
    expect(d.strategy.params[2]).toMatchObject({ min: null, max: null, step: null });
    expect(d.strategy.rules[0].displayLabel).toBe('R1 Buy');
    expect(d.warningItems.map((w) => w.code)).toEqual(['STRATEGY_CASE_RECONCILED', 'STRATEGY_SMA_NOT_STORED']);
    expect(d.warningItems[0].message).toBe(d.warnings[0]);
  });

  it('builds the draft request: caseId wins over key, carryValues canonical', () => {
    expect(strategyDraftRequestOf({ key: 'Constructed:54@2', tf: 'WEEK', state: 'RULE' })).toEqual({ key: 'Constructed:54@2', tf: 'WEEK', state: 'RULE' });
    expect(strategyDraftRequestOf({ key: 'Constructed:54@2', caseId: '321' })).toEqual({ caseId: 321 });
    expect(strategyDraftRequestOf({ key: 'K', carryValues: { b: '2', a: 1, c: '' } })).toEqual({ key: 'K', carryValues: { a: 1, b: 2 } });
  });

  it('normalizes the strategy cells of a run', () => {
    const run = normalizeRun(RUN);
    expect(run.id).toBe('7');
    expect(run.startedAt).toBe('2026-11-29T18:00:00+03:00');
    expect(zonedMs(run.startedAt)).toBe(Date.UTC(2026, 10, 29, 15));
    const amgn = run.results.find((r) => r.ticker === 'AMGN');
    expect(amgn.conditions[0].strategy.lastEntry).toEqual({ date: '2026-11-25', price: 469.24 });
    expect(amgn.conditions[1].strategy.week).toEqual({ key: '2026-11-23', lastDay: '2026-11-25', forming: true });
    // the backend's state label ENTRY_WITHIN 2 → state ENTRY_WITHIN
    expect(amgn.conditions[1].strategy).toMatchObject({ state: 'ENTRY_WITHIN', stateLabel: 'ENTRY_WITHIN 2' });
    const vnq = run.results.find((r) => r.ticker === 'VNQ');
    expect(vnq.conditions[0].strategy.sma).toEqual([{ tf: 'DAY', n: 50, kind: 'NOT_STORED', storedTo: null }]);
    expect(vnq.conditions[0].strategy.position).toBeNull();
  });

  it('keeps strategyStatus of a filter (list and editor)', () => {
    const f = { id: 3, name: 'X', conditions: [DRAFT.condition], strategyStatus: [{ condition: 0, key: 'Constructed:54@1', name: 'L', currentVersion: 2, readable: true, deleted: false, status: 'NEWER' }, { key: 'no index' }] };
    expect(normalizeFilter(f).strategyStatus).toHaveLength(1);
    expect(fromFilterDTO(f, DETECTOR).strategyStatus[0]).toMatchObject({ condition: 0, status: 'NEWER', currentVersion: 2 });
  });

  it('parses keys', () => {
    expect(parseStrategyKey('Constructed:54@3')).toEqual({ id: 54, version: 3 });
    expect(parseStrategyKey('SmaStrategy')).toBeNull();
  });
});

describe('captions', () => {
  it('a strategy condition makes the filter a DAY filter (Q-A3)', () => {
    expect(evalTfOf([strat({}, 'WEEK')])).toBe('DAY');
    expect(evalTfOf([{ type: 'CHANNEL_METRIC', tf: 'WEEK' }, strat({}, 'WEEK')])).toBe('DAY');
  });

  it('code caption = backend ConditionDef.label', () => {
    expect(conditionCaption(strat(), 'DAY')).toBe('STRATEGY Constructed:54@1 DAY ENTRY');
    expect(conditionCaption(strat({ state: 'ENTRY_WITHIN', bars: 3, anchor: '2020-01-01' }, 'WEEK'), 'DAY'))
      .toBe('STRATEGY Constructed:54@1 WEEK ENTRY_WITHIN 3 FROM 2020-01-01');
    expect(conditionCaption(strat({ state: 'RULE', rule: 'R1' }), 'DAY')).toBe('STRATEGY Constructed:54@1 DAY RULE R1');
  });

  it('display text (architect §5.4)', () => {
    expect(screenerConditionText(strat())).toBe('“Level breakout (bricks) · base” v1 (day) bought on the basis bar');
    expect(screenerConditionText(strat({ state: 'EXIT' }))).toBe('“Level breakout (bricks) · base” v1 (day) sold on the basis bar');
    expect(screenerConditionText(strat({ state: 'IN_LONG' }))).toBe('“Level breakout (bricks) · base” v1 (day) is in a long after the basis bar');
    expect(screenerConditionText(strat({ state: 'FLAT' }, 'WEEK'))).toBe('“Level breakout (bricks) · base” v1 (week) has no long after the basis bar');
    expect(screenerConditionText(strat({ state: 'ENTRY_WITHIN', bars: 3 })))
      .toBe('“Level breakout (bricks) · base” v1 (day) bought within the last 3 bars and is still long');
    expect(screenerConditionText(strat({ state: 'RULE', rule: 'R1' }), { ruleSignalType: () => 'LongOpen' }))
      .toBe('“Level breakout (bricks) · base” v1 (day) rule R1 (Buy) holds on the basis bar');
    expect(screenerConditionText(strat({ state: 'RULE', rule: 'R1' }))).toBe('“Level breakout (bricks) · base” v1 (day) rule R1 holds on the basis bar');
    const ed = fromConditionDTO(DRAFT.condition);
    expect(strategyConditionText(ed)).toBe('“Level breakout (bricks) · base” v1 (day) bought within the last 3 bars and is still long'
      + ' · from 2020-01-01 · values from case #321 (QQQ)');
  });

  it('equals the backend twins (DisplayLabelsStrategyTest wording, run fixture conditionDisplayLabels)', () => {
    const cs = [strat(), strat({ state: 'ENTRY_WITHIN', bars: 2, anchor: '2020-01-01', source: { caseId: 321, ticker: 'QQQ' } }, 'WEEK')];
    expect(cs.map((c) => screenerConditionText(c))).toEqual(RUN.conditionDisplayLabels);
    expect(cs.map((c) => conditionCaption(c, 'DAY'))).toEqual(RUN.conditionLabels);
  });

  it('column header S1 / S2 and the values line', () => {
    const cs = [{ type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'WIDTH_PCT' }, strat(), strat({ state: 'ENTRY_WITHIN', bars: 3 })];
    expect(conditionShort(cs[1], 1, cs)).toBe('S1 bought today');
    expect(conditionShort(cs[2], 2, cs)).toBe('S2 bought ≤3 bars');
    expect(conditionShort(strat({ state: 'RULE', rule: 'R1' }), 0, [strat({ state: 'RULE', rule: 'R1' })])).toBe('S1 R1 passes');
    expect(strategyValuesLine(strat())).toBe('defaults');
    expect(strategyValuesLine(fromConditionDTO(DRAFT.condition))).toBe('fitted on QQQ');
  });
});

describe('validation and the run limit', () => {
  const today = '2026-11-29';

  it('row checks', () => {
    const v = validateFilter(filterDraft([
      newStrategyCondition(),
      strat({ state: 'ENTRY_WITHIN', bars: 21 }),
      strat({ state: 'RULE', rule: null }),
      strat({ anchor: '2027-01-01' }),
      strat({}, 'HOUR'),
      strat({}, 'MONTH'),
    ]), today);
    expect(v.conditions[0]).toContain('choose a strategy');
    expect(v.conditions[1]).toContain('the number of bars must be a whole number from 1 to 20');
    expect(v.conditions[2][0]).toMatch(/^pick a rule of «Level breakout \(bricks\) · base» v1/);
    expect(v.conditions[3][0]).toMatch(/run-from date/);
    expect(v.conditions[4].join()).toContain('Hour is not available here');
    expect(v.conditions[5].join()).not.toContain('not available here');
    expect(v.ok).toBe(false);
  });

  it('same setup, other state = one run; anchor absent follows the filter start', () => {
    const cs = [strat(), strat({ state: 'IN_LONG' }), strat({ anchor: '2020-01-01' })];
    expect(strategyRuns(cs, '2020-01-01').count).toBe(1);
    expect(strategyRuns(cs, '2021-01-01').count).toBe(2);
    expect(strategyRunKey(cs[0], '2020-01-01')).toBe('Constructed:54@1|$MinStrength=3|DAY|2020-01-01');
  });

  it('the 4th distinct run is an error on its rows only', () => {
    const cs = [strat(), strat({}, 'WEEK'), strat({ anchor: '2021-01-01' }), strat({ values: { $MinStrength: 4 } }), strat({ state: 'FLAT' })];
    const errs = runLimitErrors(cs, '2020-01-01');
    expect(errs.slice(0, 3)).toEqual([null, null, null]);
    expect(errs[3]).toMatch(/^this would be strategy run 4; at most 3 in a filter/);
    expect(errs[4]).toBeNull();
    expect(validateFilter(filterDraft(cs), today).conditions[3].some((e) => /strategy run 4/.test(e))).toBe(true);
  });

  it('meta limits override the fallbacks', () => {
    setStrategyMeta({ strategyLimits: { maxRuns: 2, withinBarsMax: 10 }, strategyStates: [{ value: 'ENTRY', label: 'Entry today', tooltip: 't' }] });
    expect(getStrategyMeta().limits).toMatchObject({ maxRuns: 2, withinBarsMax: 10 });
    expect(strategyStateOptions()[0]).toMatchObject({ value: 'ENTRY', label: 'Entry today' });
    expect(strategyStateOptions()[1].label).toBe('Sold on the basis bar (exit)');
    const errs = runLimitErrors([strat(), strat({}, 'WEEK'), strat({ anchor: '2021-01-01' })], '2020-01-01');
    expect(errs[2]).toMatch(/at most 2/);
    expect(validateFilter(filterDraft([strat({ state: 'ENTRY_WITHIN', bars: 11 })]), today).conditions[0][0]).toMatch(/1 to 10/);
  });

  it('a strategy condition in a constructed rule is refused client-side too', async () => {
    const { validateCondition } = await import('../../components/universeScreener/conditionFormat');
    expect(validateCondition(strat(), { allowRun: true })).toEqual(['a strategy condition cannot be used inside a strategy']);
  });
});

describe('result cells (designer §5.1)', () => {
  const run = normalizeRun(RUN);
  const row = (t) => run.results.find((r) => r.ticker === t);

  it('PASS ENTRY / ENTRY_WITHIN', () => {
    expect(strategyCellLines(row('AMGN').conditions[0], strat(), reasonText)).toEqual({ line1: 'bought 11-25 · 469.24', line2: 'long', line2Class: 'text-green-700' });
    expect(strategyCellLines(row('AMGN').conditions[1], strat({ state: 'ENTRY_WITHIN' }), reasonText).line2).toBe('long, 2nd bar');
    expect(strategyCellLines(row('QQQ').conditions[1], strat({ state: 'ENTRY_WITHIN' }), reasonText).line2).toBe('long, 1st bar');
  });

  it('FAIL shows the position, NOT_EVALUATED the SMA', () => {
    expect(strategyCellLines(row('QQQ').conditions[0], strat(), reasonText).line1).toBe('long since 11-24');
    expect(strategyCellLines(row('VNQ').conditions[0], strat(), reasonText)).toMatchObject({ line1: 'not evaluated', line2: 'SMA 50 not stored' });
    expect(strategyCellLines(row('SPCX').conditions[0], strat(), reasonText)).toMatchObject({ line1: 'flat', line2: 'not enough history' });
  });

  it('other states', () => {
    const cell = (over) => ({ status: 'PASS', reason: null, strategy: { position: 'FLAT', lastExit: { date: '2026-11-16', price: 740.05 }, sma: [], context: {}, ...over } });
    expect(strategyCellLines(cell({ state: 'FLAT' }), null, reasonText).line1).toBe('flat since 11-16');
    expect(strategyCellLines(cell({ state: 'EXIT', lastExit: { date: '2026-11-25', price: 1086.81 } }), null, reasonText))
      .toMatchObject({ line1: 'sold 11-25 · 1,086.81', line2: 'flat' });
    expect(strategyCellLines(cell({ state: 'RULE', rule: { label: 'R1', status: 'PASS' } }), null, reasonText)).toMatchObject({ line1: 'R1 passes', line2: 'flat' });
    expect(strategyCellLines({ ...cell({ state: 'RULE', rule: { label: 'R1' } }), status: 'FAIL', reason: 'NOT_MET' }, null, reasonText).line1).toBe("R1 doesn't pass");
    expect(strategyCellLines({ status: 'NOT_EVALUATED', reason: 'BENCHMARK_MISSING', strategy: { state: 'RULE', rule: { label: 'R1', reason: 'BENCHMARK_MISSING' }, sma: [], context: {} } }, null, reasonText).line2)
      .toMatch(/^R1: benchmark bar missing/);
  });

  it('tooltip: signal, entries, run from, week used, reason detail', () => {
    const t = strategyCellTitle(row('AMGN').conditions[0], reasonText);
    expect(t.split('\n')).toEqual([
      'R1 Buy: Breakout confirmed by a runaway (zone 445.82–447.04)',
      'last entry 2026-11-25 at 469.24',
      'last exit 2026-10-02 at 431.10',
      'run from 2020-01-01 (ticker from 2020-01-02)',
    ]);
    expect(strategyCellTitle(row('AMGN').conditions[1], reasonText, 'WEEK')).toMatch(/week used: forming week of 2026-11-23 \(bars to 2026-11-25\)/);
    expect(strategyCellTitle(row('SPCX').conditions[0], reasonText)).toMatch(/needs 250 bars before it can trade; this ticker has 116/);
    expect(strategyCellTitle(row('VNQ').conditions[0], reasonText)).toMatch(/needs SMA 50, which is not stored/);
  });

  it('sort value = last entry date', () => {
    expect(strategySortValue(row('AMGN').conditions[0])).toBe('2026-11-25');
    expect(strategySortValue(row('VNQ').conditions[0])).toBeNull();
  });
});

describe('context columns, week used, notes', () => {
  const run = normalizeRun(RUN);
  const cs = [strat(), strat({ state: 'ENTRY_WITHIN', bars: 2, anchor: '2020-01-01', source: { caseId: 321, ticker: 'QQQ' } }, 'WEEK')];

  it('context cells', () => {
    const amgn = run.results[0].conditions[0];
    expect(contextCell(amgn, 'entry').text).toBe('2026-11-25 469.24');
    expect(contextCell(amgn, 'trades').text).toBe('35');
    expect(contextCell(amgn, 'won')).toMatchObject({ text: '46 %', title: '16 of 35 closed trades made money' });
    expect(contextCell(amgn, 'pnl').text).toBe('0.0 %');
    expect(contextCell(run.results[1].conditions[0], 'pnl')).toMatchObject({ text: '+0.4 %', className: 'text-green-700' });
    expect(contextCell(run.results[2].conditions[0], 'entry').text).toBe('—');
    expect(contextCell(run.results[3].conditions[0], 'won').text).toBe('—');
  });

  it('the week or month used by a strategy condition longer than a day', () => {
    expect(periodsUsed(cs, run.results)).toMatchObject([{ index: 1, ordinal: 2, name: 'week', text: 'forming week of 2026-11-23 (bars to 2026-11-25)', forming: true }]);
    const [month] = periodsUsed([cs[0], { ...cs[1], tf: 'MONTH' }], run.results);
    expect(month).toMatchObject({ name: 'month', text: 'forming month of 2026-11-23 (bars to 2026-11-25)' });
    expect(month.title).toContain('can change when the month closes');
  });

  it('run notes: SMA not stored, newer version, deleted', () => {
    const notes = strategyRunNotes(cs, run.results, [
      { condition: 0, status: 'NEWER', currentVersion: 2 },
      { condition: 1, status: 'DELETED', deleted: true },
    ]);
    expect(notes[0]).toMatchObject({ tone: 'amber' });
    expect(notes[0].text).toMatch(/^1 of 4 tickers not evaluated by S1: the strategy needs SMA 50/);
    expect(notes[1].text).toBe('S1 uses «Level breakout (bricks) · base» v1; v2 is available. Edit the filter to switch.');
    expect(notes[3].text).toBe("S2's strategy was deleted; its stored v1 still runs.");
    expect(backtestBlocked(1, [{ condition: 1, status: 'DELETED' }])).toBe(true);
    expect(backtestBlocked(0, [{ condition: 1, status: 'DELETED' }])).toBe(false);
  });

  it('pinned status: from the filter, else from the version info', () => {
    expect(pinnedStatusOf(strat(), 0, [{ condition: 0, key: 'Constructed:54@1', status: 'NEWER', currentVersion: 2 }])).toEqual({ status: 'NEWER', currentVersion: 2 });
    expect(pinnedStatusOf(strat(), 0, [{ condition: 0, key: 'Constructed:54@1', status: 'CURRENT' }], { currentVersion: 5 })).toBeNull();
    expect(pinnedStatusOf(strat(), 0, [], { currentVersion: 2 })).toEqual({ status: 'NEWER', currentVersion: 2 });
    expect(pinnedStatusOf(strat(), 0, [], { deleted: true })).toMatchObject({ status: 'DELETED' });
    expect(pinnedStatusOf(newStrategyCondition(), 0, [], { currentVersion: 2 })).toBeNull();
  });

  it('SMA coverage text', () => {
    const d = normalizeStrategyDraft(DRAFT);
    expect(smaCoverageText(d.strategy)).toMatch(/^DAY SMA 50 is stored for 24 of 206 universe members/);
    expect(smaCoverageText({ smaCoverage: [{ tf: 'DAY', n: 50, stored: 206, total: 206 }] })).toBeNull();
  });
});

describe('case options of a strategy (designer §2.3)', () => {
  it('OPTIMIZATION cases of this strategy only; 2+ strategies disabled', async () => {
    const { strategyCaseOptions } = await import('../../components/universeScreener/strategyConditionFormat');
    const cases = [
      { id: 321, ticker: 'QQQ', timeframe: 'DAY', startDate: '2020-01-01T00:00:00', endDate: '2026-11-02T23:59:59', trades: 24, longPnlPercent: 81.25, strategyKeys: ['Constructed:54@1'], source: 'OPTIMIZATION', name: 'QQQ levels best' },
      { id: 400, ticker: 'SPY', timeframe: 'DAY', startDate: '2021-01-01', endDate: '2026-01-01', trades: 3, strategyKeys: ['Constructed:54@1', 'Constructed:38@1'] },
      { id: 401, ticker: 'SPY', strategyKeys: ['Constructed:38@1'] },
      { id: 402, ticker: 'SPY', strategyKeys: ['Constructed:54@1'], source: 'WATCH' },
      { id: 403, ticker: 'XOM', strategyKeys: ['SmaStrategy'] },
    ];
    const opts = strategyCaseOptions(cases, 54);
    expect(opts.map((o) => o.caseId)).toEqual([321, 400]);
    expect(opts[0]).toMatchObject({ label: '#321 QQQ DAY 2020-01-01…2026-11-02 · 24 trades · +81.3 % · v1', disabled: false, version: 1, title: 'QQQ levels best' });
    expect(opts[1].disabled).toBe(true);
    expect(opts[1].label).toMatch(/2 strategies in the case \(not supported\)$/);
  });
});

describe('context columns once per run (F8)', () => {
  it('two states of one run share one set, labelled S1 = S2', async () => {
    const { contextGroups } = await import('../../components/universeScreener/strategyConditionFormat');
    const cs = [
      { type: 'CHANNEL_METRIC', tf: 'DAY' },
      strat({ state: 'RULE', rule: 'R1' }),
      strat({ state: 'IN_LONG' }),
      strat({}, 'WEEK'),
      strat({ anchor: '2020-01-01', state: 'FLAT' }),
    ];
    // filter start 2020-01-01: S1, S2 and S4 (explicit anchor = the start) are one run
    expect(contextGroups(cs, '2020-01-01')).toEqual([
      null,
      { ordinals: [1, 2, 4], label: 'S1 = S2 = S4', shared: true },
      null,
      { ordinals: [3], label: 'S3', shared: false },
      null,
    ]);
    // another start: S4 is its own run
    expect(contextGroups(cs, '2021-01-01')[4]).toEqual({ ordinals: [4], label: 'S4', shared: false });
    // a row without a strategy yet keeps its own (empty) set
    expect(contextGroups([newStrategyCondition()], '2020-01-01')).toEqual([{ ordinals: [1], label: 'S1', shared: false }]);
  });
});

describe('tooltip side (F8: bubbles stay in the viewport)', () => {
  it('flips near the edges', async () => {
    const { tooltipSide } = await import('../../utils/tooltipSide');
    expect(tooltipSide('left', 100, 114, 1800, 320)).toBe('left');
    expect(tooltipSide('left', 1700, 1714, 1785, 320)).toBe('right');
    expect(tooltipSide('right', 20, 34, 900, 320)).toBe('left');
    expect(tooltipSide('right', 800, 814, 900, 320)).toBe('right');
    expect(tooltipSide('center', 600, 614, 900, 260)).toBe('center');
    expect(tooltipSide('center', 870, 884, 900, 260)).toBe('right');
    // a 400 px phone: the bubble is clamped to the viewport and keeps its wish when neither side fits
    expect(tooltipSide('left', 200, 214, 385, 320)).toBe('left');
    const { tooltipClamp } = await import('../../utils/tooltipSide');
    // …and is then placed inside [8, 377]: bubble left 57 (= 377 - 320), i.e. -143 from the icon, width 320
    expect(tooltipClamp(200, 214, 385, 320)).toEqual({ left: -143, width: 320 });
    expect(tooltipClamp(100, 114, 1800, 320)).toBeNull();
  });
});

describe('progress', () => {
  it('seconds left from the observed rate, only after 10 %', () => {
    expect(secondsLeft({ done: 10, total: 206, done0: 0, t0: 0, now: 10000 })).toBeNull();
    expect(secondsLeft({ done: 84, total: 206, done0: 0, t0: 0, now: 16800 })).toBe(24);
    // B11: from the server's start (an offset stamp) the estimate starts with the first ticker
    expect(secondsLeft({ done: 5, total: 206, done0: 0, t0: 0, now: 1000, minShare: 0 })).toBe(40);
    expect(leftText(24)).toBe('about 24 s left');
    expect(leftText(150)).toBe('about 3 min left');
    expect(leftText(null)).toBe('starting…');
  });

  it('only a zoned timestamp is comparable with the clock', () => {
    expect(zonedMs('2026-11-29T15:00:00Z')).toBe(Date.UTC(2026, 10, 29, 15));
    expect(zonedMs('2026-11-29T10:00:00')).toBeNull();
  });

  it('time hint', () => {
    expect(strategyTimeHint(0)).toBe('');
    expect(strategyTimeHint(1)).toBe('1 strategy run: about 40 s for the universe. Try a few tickers in “Only tickers” first.');
    expect(strategyTimeHint(3)).toMatch(/^3 strategy runs: about 2 min/);
  });
});
