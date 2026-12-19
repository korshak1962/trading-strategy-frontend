// The margin of a comparison (screener architect_channel_line_margin_v1.md §5, §6, §9, §10): the JSON,
// the prefill, the units, links / axes, the texts, and that no path of the editor loses it.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyLinks, fromConstructedDTO, linkableSuffixes, linkSuffixKind, normalizeFilterConditions, normalizeMeta, pruneLinks,
  setThreshold, thresholdLiteral, toConstructedRequest, toRuleRequest, fromRuleDTO,
} from '../../api/constructedApi';
import { fromConditionDTO, fromFilterDTO, normalizeRun, toConditionDTO, toFilterRequest } from '../../api/screenerApi';
import { setIndicatorCatalog } from '../../api/indicatorCatalog';
import { MARGIN_HELP, setEditorHelp } from '../../api/editorTexts';
import {
  axisHintFor, constructedErrorHint, definitionSignature, groupThresholds, parseThresholdName, ruleConditionCaption,
  runTfError, runTfsOf, validateDraft,
} from '../../components/strategyConstructor/constructedFormat';
import { transition } from '../../components/strategyConstructor/operandSource';
import { applyFilterImport, applyLinkUpdate, convertLinkToCopy } from '../../components/strategyConstructor/filterLinkFormat';
import { conditionCaption, conditionShort, evalTfOf, newCompareCondition, validateCondition } from '../../components/universeScreener/conditionFormat';
import RunResults from '../../components/universeScreener/RunResults';
import { CompareConditionRow } from '../../components/universeScreener/ConditionRows';
import { conditionText, EDITOR_MODE, isLongFlag, ruleText, runMode, screenerConditionText } from '../../utils/displayLabels';
import { marginDisabledReason, marginKinds, marginProblems, MARGIN_UNIT_TEXT, newMargin } from '../../utils/margin';
import { getParamDescription } from '../../utils/paramDescriptions';
import { filterProblemIndex, locateRuleProblem } from '../../utils/problemPath';
import { buildChecklistModel, checklistAt, conditionLine, valuesText } from '../../utils/ruleChecklist';

const readMeta = (n) => JSON.parse(readFileSync(new URL(`../fixtures/meta/${n}`, import.meta.url), 'utf8'));
const CONSTRUCTED = readMeta('constructed_meta_master.json');

const op = (kind, over = {}) => ({ kind, n: null, tf: 'RUN', offset: 0, value: '', ...over });
const close = op('CLOSE');
const sma = op('SMA', { n: 50 });
const atr = (over = {}) => op('ATR', { n: 14, offset: -1, ...over });
const margin = (over = {}) => ({ sign: 'PLUS', k: 2, of: atr(), ...over });
const cmp = (over = {}) => ({ type: 'COMPARE', left: close, op: 'GT', right: sma, tolerancePct: 0, ...over });
const WIRE = { sign: 'PLUS', k: 2, of: { kind: 'ATR', n: 14, tf: 'RUN', offset: -1 } };
const rc = (condition, links = {}) => ({ id: 1, condition, links });
const rule = (conditions) => ({ id: 1, signalType: 'LongOpen', note: '', conditions });
const draft = (conditions, axes = []) => ({ id: 7, name: 'T', note: '', rules: [rule(conditions)], axes, constraints: [] });
const axis = (name, kind, value, over = {}) => ({ name, kind, value, min: value, max: value, step: 1, lo: '', hi: '', note: '', ...over });
const errorsOf = (d) => validateDraft(d).rules[0].conditions[0];

beforeEach(() => {
  setIndicatorCatalog({ indicators: CONSTRUCTED.indicators });
  setEditorHelp({ operandHelp: { help: { margin: 'server text' } } });
});

describe('JSON', () => {
  it('writes the margin as the contract shows it, and reads it back', () => {
    const dto = toConditionDTO(cmp({ margin: margin({ k: '1', of: atr({ tf: 'DAY' }) }) }));
    expect(dto.margin).toEqual({ sign: 'PLUS', k: 1, of: { kind: 'ATR', n: 14, tf: 'DAY', offset: -1 } });
    expect(toConditionDTO(fromConditionDTO(dto))).toEqual(dto);
  });

  it('a condition without a margin is byte-identical to before', () => {
    const plain = toConditionDTO(cmp());
    expect(JSON.stringify(plain)).toBe('{"type":"COMPARE","left":{"kind":"CLOSE","tf":"RUN","offset":0},"op":"GT",'
      + '"right":{"kind":"SMA","tf":"RUN","offset":0,"n":50},"tolerancePct":0}');
    for (const m of [null, undefined]) expect(JSON.stringify(toConditionDTO(fromConditionDTO({ ...plain, margin: m })))).toBe(JSON.stringify(plain));
    expect('margin' in fromConditionDTO(plain)).toBe(false);
  });
});

describe('prefill', () => {
  it.each([['GT', 'PLUS'], ['GTE', 'PLUS'], ['LT', 'MINUS'], ['LTE', 'MINUS']])('%s → %s', (o, sign) => {
    expect(newMargin(cmp({ op: o }), { allowRun: true, runTf: 'DAY' })).toEqual({ sign, k: 1, of: atr() });
  });

  it('the timeframe is the right side\'s, the left side\'s for a number, Run TF for a value of the trade', () => {
    const tf = (c) => newMargin(c, { allowRun: true, runTf: 'DAY' }).of.tf;
    expect(tf(cmp({ right: op('SMA', { n: 50, tf: 'WEEK' }) }))).toBe('WEEK');
    expect(tf(cmp({ left: op('CLOSE', { tf: 'WEEK' }), right: op('CONST', { value: 5, tf: 'DAY' }) }))).toBe('WEEK');
    expect(tf(cmp({ right: op('AT_ENTRY', { x: close }) }))).toBe('RUN');
    expect(newMargin(newCompareCondition()).of.tf).toBe('DAY');
  });

  it('Bars back is −1, but 0 on HOUR / MONTH runs, where only 0 is allowed', () => {
    expect(['DAY', 'WEEK', 'HOUR', 'MONTH'].map((runTf) => newMargin(cmp(), { allowRun: true, runTf }).of.offset)).toEqual([-1, -1, 0, 0]);
  });
});

describe('which margins, where', () => {
  it('the indicators come from the unit in the metadata, not from a name', () => {
    expect(marginKinds()).toEqual(['ATR']);
    const base = CONSTRUCTED.indicators.find((d) => d.name === 'ATR');
    setIndicatorCatalog({ indicators: [...CONSTRUCTED.indicators, { ...base, name: 'BAND', displayName: 'Band' }] });
    expect(marginKinds()).toEqual(['ATR', 'BAND']);
    setIndicatorCatalog({ indicators: CONSTRUCTED.indicators.map((d) => (d.name === 'ATR' ? { ...d, unit: 'PERCENT' } : d)) });
    expect(marginKinds()).toEqual([]);
  });

  it('fits prices and price ranges; refuses other units with the reason', () => {
    const num = op('CONST', { value: 3 });
    for (const c of [cmp(), cmp({ right: num }), cmp({ left: atr(), right: num }), cmp({ left: atr(), right: atr() }),
      cmp({ right: op('AT_ENTRY', { x: close }) })]) expect(marginDisabledReason(c, 'DAY')).toBeNull();
    for (const kind of ['RSI', 'VOLUME', 'IBS', 'ATR_PCT']) {
      expect(marginDisabledReason(cmp({ left: op(kind, { n: 14 }), right: num }), 'DAY')).toBe(MARGIN_UNIT_TEXT);
    }
    expect(marginDisabledReason(cmp(), 'MIN5')).toMatch(/not supported on MIN5/);
  });

  it('the client checks: units, k, the indicator', () => {
    expect(errorsOf(draft([rc(cmp({ margin: margin() }))]))).toEqual([]);
    expect(errorsOf(draft([rc(cmp({ margin: margin({ k: 51 }) }))]))[0]).toMatch(/from 0 to 50/);
    expect(errorsOf(draft([rc(cmp({ margin: margin({ k: '' }) }))]))[0]).toMatch(/from 0 to 50/);
    expect(errorsOf(draft([rc(cmp({ margin: margin({ of: sma }) }))]))[0]).toMatch(/distance in price/);
    expect(errorsOf(draft([rc(cmp({ margin: margin({ of: atr({ n: 1 }) }) }))]))[0]).toMatch(/length must be/);
    const rsi = cmp({ left: op('RSI', { n: 14 }), right: op('CONST', { value: 30 }), margin: margin() });
    expect(errorsOf(draft([rc(rsi)]))[0]).toContain(MARGIN_UNIT_TEXT);
    expect(marginProblems(cmp(), () => [])).toEqual([]);
    // a screener filter has no Run TF
    expect(validateCondition({ ...newCompareCondition(), margin: margin() })[0]).toMatch(/RUN is for constructed strategies/);
  });

  it('staged conditions name the place: From my open long and Within', () => {
    const stop = cmp({ op: 'LT', right: op('AT_ENTRY', { x: close }), margin: margin({ sign: 'MINUS', k: 99 }) });
    expect(errorsOf(draft([rc(stop)]))[0]).toMatch(/^R1\.C1\.margin\.k: /);
    const within = { type: 'WITHIN', tf: 'RUN', bars: 3, of: cmp({ margin: margin({ k: -1 }) }) };
    expect(errorsOf(draft([rc(within)]))[0]).toMatch(/^R1\.C1\.of\.margin\.k: /);
  });

  it('the margin counts for the run timeframes', () => {
    expect(runTfsOf([rule([rc(cmp())])])).toContain('HOUR');
    expect(runTfsOf([rule([rc(cmp({ margin: margin() }))])])).toEqual(['DAY', 'WEEK']);
    expect(runTfsOf([rule([rc(cmp({ margin: margin({ of: atr({ offset: 0 }) }) }))])])).toEqual(['HOUR', 'DAY', 'WEEK', 'MONTH']);
    expect(runTfsOf([rule([rc(cmp({ margin: margin({ of: atr({ tf: 'DAY' }) }) }))])])).toEqual(['DAY']);
    expect(runTfError([rule([rc(cmp({ margin: margin({ of: atr({ offset: 0 }) }) }))])], 'MIN5')).toMatch(/ATR is not supported on MIN5/);
    const week = { ...newCompareCondition(), left: op('CLOSE', { tf: 'WEEK' }), right: op('SMA', { n: 50, tf: 'WEEK' }) };
    expect(evalTfOf([week])).toBe('WEEK');
    expect(evalTfOf([{ ...week, margin: margin({ of: atr({ tf: 'DAY' }) }) }])).toBe('DAY');
  });
});

describe('links, axes, parameters', () => {
  const axes = [axis('$K', 'CONST', 3, { min: 1, max: 5 }), axis('$Len', 'LENGTH', 20)];
  const links = { 'margin.k': [{ sign: 1, axis: '$K' }], 'margin.n': [{ sign: 1, axis: '$Len' }] };
  const c = cmp({ margin: margin() });

  it('k is a constant, the length a length; only a condition with a margin has them', () => {
    expect([linkSuffixKind('margin.k'), linkSuffixKind('margin.n')]).toEqual(['CONST', 'LENGTH']);
    expect(linkableSuffixes(c)).toEqual(['right.n', 'tolerancePct', 'margin.k', 'margin.n']);
    expect(linkableSuffixes(cmp())).toEqual(['right.n', 'tolerancePct']);
    expect(pruneLinks(cmp(), links)).toEqual({}); // removing the margin drops its links
  });

  it('link writes the axes\' values, unlink keeps them', () => {
    const applied = applyLinks(c, links, axes);
    expect(applied.margin).toEqual(margin({ k: 3, of: atr({ n: 20 }) }));
    expect([thresholdLiteral(c, 'margin.k'), thresholdLiteral(c, 'margin.n')]).toEqual([2, 14]);
    const staged = cmp({ op: 'LT', right: op('AT_ENTRY', { x: close }), margin: margin() });
    expect(setThreshold(staged, 'margin.n', 21).margin.of.n).toBe(21);
    expect(setThreshold(staged, 'margin.k', 4).margin.k).toBe(4);
    const req = toRuleRequest(rule([rc(c, links)]), axes);
    expect(Object.keys(req.conditions[0].links)).toEqual(['margin.k', 'margin.n']);
    expect(req.conditions[0].condition.margin).toEqual({ sign: 'PLUS', k: 3, of: { kind: 'ATR', n: 20, tf: 'RUN', offset: -1 } });
    expect(fromRuleDTO(req).conditions[0].links).toEqual(links);
  });

  it('every grid point is checked', () => {
    expect(validateDraft(draft([rc(c, links)], axes)).ok).toBe(true);
    const wide = [axis('$K', 'CONST', 3, { min: 1, max: 60 }), axes[1]];
    expect(errorsOf(draft([rc(c, links)], wide))[0]).toMatch(/margin\.k: \$K=51 = 51: .*0 to 50/);
    const long = [axes[0], axis('$Len', 'LENGTH', 101)];
    expect(errorsOf(draft([rc(c, links)], long)).join()).toMatch(/margin\.n: \$Len=101/);
  });

  it('parameter names have a label, an order and a description in Backtest, cases and Optimize', () => {
    expect(parseThresholdName('R1.C2.margin.k').label).toBe('R1 · condition 2 · margin multiple');
    expect(parseThresholdName('R1.C2.margin.n').label).toBe('R1 · condition 2 · margin length');
    const p = Object.fromEntries(['R1.C1.margin.n', 'R1.C1.margin.k', 'R1.C1.tolerancePct'].map((n) => [n, {}]));
    expect(groupThresholds(p)).toHaveLength(1);
    expect(groupThresholds(p)[0].entries.map(([n]) => n)).toEqual(['R1.C1.tolerancePct', 'R1.C1.margin.k', 'R1.C1.margin.n']);
    expect(getParamDescription('Constructed:1@1', 'R1.C1.margin.k')).toMatch(/Multiple of the margin/);
    expect(axisHintFor('margin.k')).toEqual({ base: 'Margin', step: 0.1 });
  });

  it('server reasons: the message says it all, a linked value gets the grid advice', () => {
    expect(constructedErrorHint('x', 'MARGIN_UNIT')).toBeNull();
    expect(constructedErrorHint('x', 'MARGIN_RANGE')).toBeNull();
    expect(constructedErrorHint('$K=60: too large', 'MARGIN_RANGE')).toMatch(/linked threshold/);
  });
});

describe('texts', () => {
  const t = (m, mode = EDITOR_MODE, over = {}) => conditionText(cmp({ ...over, margin: m }), { mode });
  it('the sentence', () => {
    expect(t(margin())).toBe('close is above SMA 50 + 2 × ATR 14 of the previous bar');
    expect(t(margin({ sign: 'MINUS', of: atr({ offset: 0 }) }))).toBe('close is above SMA 50 − 2 × ATR 14');
    expect(t(margin({ of: atr({ offset: -3 }) }))).toBe('close is above SMA 50 + 2 × ATR 14, 3 bars ago');
    expect(t(margin({ of: atr({ tf: 'WEEK' }) }))).toBe('close is above SMA 50 + 2 × ATR 14 of the previous week');
    expect(t(margin({ of: atr({ tf: 'WEEK', offset: 0 }) }), runMode('DAY'))).toBe('close is above SMA 50 + 2 × ATR 14 of the current week (so far)');
    expect(t(margin(), EDITOR_MODE, { tolerancePct: 2 })).toBe('close is above 102 % of SMA 50 + 2 × ATR 14 of the previous bar');
    expect(screenerConditionText({ ...newCompareCondition(), margin: margin({ of: atr({ tf: 'DAY' }) }) }))
      .toBe("the current day's close is above the current day's SMA 50 + 2 × ATR 14 of the previous day");
  });

  it('"a long is open" is said only without a margin', () => {
    const c = cmp({ left: op('AT_ENTRY', { x: close }), right: op('CONST', { value: 0 }) });
    expect(isLongFlag(c)).toBe(true);
    expect(conditionText({ ...c, margin: margin() }, { mode: EDITOR_MODE })).toBe('close at entry is above 0 + 2 × ATR 14 of the previous bar');
  });

  it('the code caption, plain and staged, with link notes; the results column', () => {
    expect(conditionCaption(cmp({ tolerancePct: 1, margin: margin() }), 'DAY')).toBe('RUN close[0] > RUN SMA(50)[0] × 1.01 + 2 × RUN ATR(14)[−1]');
    const stop = cmp({ op: 'LT', right: op('AT_ENTRY', { x: close }), margin: margin({ sign: 'MINUS' }) });
    expect(ruleConditionCaption(rc(stop, { 'margin.k': [{ sign: 1, axis: '$K' }] }), 'DAY', [axis('$K', 'CONST', 3)]))
      .toBe('RUN close[0] < AT_ENTRY(RUN close[0]) − 3 × RUN ATR(14)[−1] ($K = 3)');
    expect(conditionShort(cmp({ margin: margin() }), 0)).toBe('close[0] > SMA(50)[0] + 2 × ATR(14)[−1]');
    expect(ruleText(rule([rc(cmp({ margin: margin() }), { 'margin.k': [{ sign: 1, axis: '$K' }] })]), [axis('$K', 'CONST', 3)], { mode: EDITOR_MODE }))
      .toBe('R1 Buy: close is above SMA 50 + 3 × ATR 14 of the previous bar (K = 3)');
  });

  it('the rule checklist says what the threshold was before the margin', () => {
    expect(valuesText({ value: 10 }, { value: 12, base: 11 })).toBe('10 vs 12 (before tolerance 11)');
    expect(valuesText({ value: 10 }, { value: 12, base: 11 }, 'margin')).toBe('10 vs 12 (before margin 11)');
  });

  it('a checklist row as the backend sends it: a moved series has a base, a moved number has none', () => {
    const date = '2026-01-05T00:00:00';
    const row = (index, text, right, over = {}) => ({
      index, text, runs: [[0, 'P']], left: { barField: 'CLOSE' }, right, margin: '+ 2 × ATR 14 of the previous bar', ...over,
    });
    const chart = {
      prices: [{ date, id: { date }, open: 110, high: 111, low: 109, close: 110 }],
      ruleSeries: [{ id: 't', values: [104] }, { id: 'sma', values: [100] }, { id: 'n', values: [104.2] }],
      ruleChecklist: [{ strategyKey: 'Constructed:1@1', rules: [{
        rule: 'R1', signalType: 'LongOpen', runs: [[0, 'P']],
        conditions: [
          row(0, 'Close is above SMA 50 + 2 × ATR 14 of the previous bar', { series: 't', base: 'sma' }),
          row(1, 'Close is above 100 + 2 × ATR 14 of the previous bar', { series: 'n' }),
          row(2, 'Close is above 101 % of 100 + 2 × ATR 14 of the previous bar', { series: 'n' }, { tolerancePct: 1 }),
        ],
      }] }],
    };
    const model = buildChecklistModel(chart);
    const lines = checklistAt(model, [...model.barIndexByMs.keys()][0])[0].rules[0].conditions.map(conditionLine);
    expect(lines).toEqual([
      '✓ Close is above SMA 50 + 2 × ATR 14 of the previous bar: 110 vs 104 (before margin 100)',
      '✓ Close is above 100 + 2 × ATR 14 of the previous bar: 110 vs 104.20',
      '✓ Close is above 101 % of 100 + 2 × ATR 14 of the previous bar: 110 vs 104.20',
    ]);
  });

  it('the backend\'s error paths find the condition', () => {
    const rules = [rule([rc(cmp({ margin: margin() }))])];
    expect(locateRuleProblem('R1.C1.margin.k', rules)).toEqual({ ruleIndex: 0, condIndex: 0, rest: 'margin.k' });
    for (const p of ['margin', 'margin.sign', 'margin.k', 'margin.of', 'margin.of.tf']) expect(filterProblemIndex(`conditions[0].${p}`), p).toBe(0);
  });
});

describe('no path loses the margin', () => {
  const c = cmp({ margin: margin() });
  const DEF = { id: 7, name: 'T', version: 2, rules: [{ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition: toConditionDTO(c) }] }] };

  it('opening a strategy, an older version, an unpack result or a Helper draft, and saving it', () => {
    const d = fromConstructedDTO(DEF);
    expect(d.rules[0].conditions[0].condition.margin).toEqual(margin());
    expect(toConstructedRequest(d).rules[0].conditions[0].condition.margin).toEqual(WIRE);
  });

  it('a filter: open, save, reopen', () => {
    const dto = { name: 'F', startDate: '2019-01-01', conditions: [toConditionDTO({ ...newCompareCondition(), margin: margin({ of: atr({ tf: 'DAY' }) }) })] };
    const req = toFilterRequest(fromFilterDTO(dto, {}));
    expect(req.conditions).toEqual(dto.conditions);
    expect(req.conditions[0].margin.of.tf).toBe('DAY');
  });

  it('Link and Copy from a filter, Update of a link, "Turn into editable conditions"', () => {
    const answer = (mode) => normalizeFilterConditions({
      mode, filter: { id: 3, name: 'F', version: 1, currentVersion: 1 }, conditions: [{ condition: toConditionDTO(c) }],
    });
    const find = (d) => d.rules.flatMap((r) => r.conditions).map((x) => x.condition.margin).filter(Boolean);
    const empty = { ...draft([]), rules: [] };
    for (const mode of ['LINK', 'COPY']) {
      const out = applyFilterImport(empty, { ruleIndex: null, signalType: 'LongOpen' }, answer(mode));
      expect(find(out.draft), mode).toEqual([margin()]);
    }
    const linked = { ...rule([{ ...rc(c), fromFilter: 3 }]), filterLinks: [{ filterId: 3, version: 1, name: 'F' }] };
    const first = (r) => (r.rule || r).conditions[0].condition.margin;
    expect(first(applyLinkUpdate(linked, 3, answer('LINK')))).toEqual(margin());
    expect(first(convertLinkToCopy(linked, 3))).toEqual(margin());
  });

  it('the comparison inside Within and inside an event function', () => {
    const within = { type: 'WITHIN', tf: 'RUN', bars: 3, of: c };
    const brick = cmp({ right: op('AT_LAST', { x: close, a: c, lag: '' }) });
    const req = toRuleRequest(rule([rc(within), { ...rc(brick), id: 2 }]));
    expect(req.conditions[0].condition.of.margin).toEqual(WIRE);
    expect(req.conditions[1].condition.right.a.margin).toEqual(WIRE);
    const back = fromRuleDTO(req);
    expect(back.conditions[0].condition.of.margin).toEqual(margin());
    expect(back.conditions[1].condition.right.a.margin).toEqual(margin());
    expect(conditionText(within, { mode: EDITOR_MODE })).toBe('close is above SMA 50 + 2 × ATR 14 of the previous bar within the last 3 bars');
  });

  it('changing the operator or a side keeps it, sign included; a side of another unit is an error, not a loss', () => {
    const changed = { ...c, op: 'LT', right: transition(c.right, 'ATR', null, { allowRun: true }), left: transition(c.left, 'RSI', null, { allowRun: true }) };
    expect(toConditionDTO(changed).margin).toEqual(WIRE);
    expect(errorsOf(draft([rc(changed)])).join()).toContain(MARGIN_UNIT_TEXT);
  });

  it('a margin edit is a change of the definition', () => {
    const sig = (m) => definitionSignature(draft([rc(cmp(m ? { margin: m } : {}))]));
    expect(new Set([sig(null), sig(margin()), sig(margin({ k: 3 })), sig(margin({ sign: 'MINUS' }))]).size).toBe(4);
  });
});

describe('the editor row', () => {
  const html = (condition, props = {}) => renderToStaticMarkup(createElement(CompareConditionRow, {
    condition, onChange: () => {}, evalTf: 'DAY', allowRun: true, runTf: 'DAY', index: 0, count: 1, errors: [], ...props,
  }));

  it('offers "+ Margin (ATR)" when the metadata knows margins, all fields when there is one', () => {
    expect(html(cmp())).toContain('+ Margin (ATR)');
    const out = html(cmp({ margin: margin() }));
    for (const id of ['sign', 'k', 'kind', 'tf', 'n', 'offset', 'remove']) expect(out, id).toContain(`data-testid="margin-${id}"`);
    expect(out).not.toContain('margin-add');
    const linked = html(cmp({ margin: margin() }), { linkedValue: (s) => ({ 'margin.k': 3, 'margin.n': 20 })[s] ?? null });
    expect(linked).toContain('linked-margin-k');
    expect(linked).toContain('linked-margin-n');
  });

  it('an older backend: no button, but a stored margin is still shown', () => {
    setEditorHelp({ operandHelp: { help: { tolerancePct: 'x' } } });
    expect(html(cmp())).not.toContain('margin');
    expect(html(cmp({ margin: margin() }))).toContain('margin-k');
    expect(normalizeMeta(CONSTRUCTED).operandHelp.margins).toBe(false);
    expect(normalizeMeta({ operandHelp: { help: { margin: 'live' } } }).operandHelp).toMatchObject({ margins: true, marginHelp: { ...MARGIN_HELP, margin: 'live' } });
  });

  it('another unit: the button is disabled with the reason', () => {
    expect(html(cmp({ left: op('RSI', { n: 14 }), right: op('CONST', { value: 30 }) }))).toContain(MARGIN_UNIT_TEXT);
  });
});

describe('screener results row', () => {
  const day = (v) => ({ v, date: '2026-12-18', provisional: false });
  const row = (over, cond) => {
    const run = normalizeRun({
      id: 1, status: 'DONE', results: [{ ticker: 'SPY', status: 'PASS', conditions: [{
        label: 'x', status: 'PASS', reason: null, value: null, left: day(750), right: day(741.94), provisional: false, ...over,
      }] }],
    });
    const html = renderToStaticMarkup(createElement(RunResults, { run, conditions: [cond], evalTf: 'DAY', onOpenTicker: () => {} }));
    const cell = html.match(/<td[^>]*title="left[^"]*"[^>]*>.*?<\/td>/s)[0];
    return { text: cell.replace(/<[^>]+>/g, ''), title: cell.match(/title="([^"]*)"/)[1] };
  };

  it('shows the moved threshold, and the plain value after it', () => {
    const r = row({ threshold: 762.44 }, cmp({ margin: margin() }));
    expect(r.text).toBe('✓750.00 vs 762.44 (before margin 741.94)');
    expect(r.title).toContain('right 762.44 (before margin 741.94) @ ');
    expect(row({ threshold: 762.44 }, cmp({ tolerancePct: 1, margin: margin() })).text)
      .toBe('✓750.00 vs 762.44 (before tolerance and margin 741.94)');
  });

  it('a margin without a value: no threshold, the plain value is named as such', () => {
    expect(row({}, cmp({ margin: margin() })).text).toBe('✓750.00 vs — (before margin 741.94)');
    expect(row({ right: null }, cmp({ margin: margin() })).text).toBe('✓750.00 vs —');
  });

  it('a condition without a margin reads as before, a tolerance included', () => {
    for (const tolerancePct of [0, 1]) {
      const r = row({}, cmp({ tolerancePct }));
      expect(r.text).toBe('✓750.00 vs 741.94');
      expect(r.title).toMatch(/right 741\.94 @ /);
    }
  });
});
