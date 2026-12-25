// at_entry_higher_tf (screener logs/agents/architect_at_entry_higher_tf_v1.md §3 + owner decisions): a position
// operand's X (bar field / indicator) may read a longer TF than the run with Bars back −1 or earlier -
// the run-TF rule, the X picker's MONTH (from the server's rules), the auto −1, client validation, hints.
import { beforeAll, describe, expect, it } from 'vitest';
import { setIndicatorCatalog } from '../../api/indicatorCatalog';
import {
  runTfsOf, withClosedPeriod, validateStagedCondition,
} from '../../components/strategyConstructor/constructedFormat';
import { validateOperand } from '../../components/universeScreener/conditionFormat';
import { IN_EVENT, IN_POSITION, runProblemText, valueTimeframeCodes, whereCanRun } from '../../utils/whereCanRun';

const SMA = { name: 'SMA', displayName: 'SMA', params: [{ name: 'n', min: 5, max: 200, defaultValue: 50, step: 5 }], unit: 'PRICE',
  lo: 0, hi: null, timeframes: ['DAY', 'WEEK', 'RUN'], runTimeframes: ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'] };
const CORR = { name: 'CORR', displayName: 'Corr', params: [{ name: 'n', integer: true, min: 20, max: 250, defaultValue: 60, step: 5 }],
  unit: 'RATIO', lo: -1, hi: 1, timeframes: ['DAY', 'WEEK', 'RUN'], runTimeframes: ['DAY', 'WEEK'] };

beforeAll(() => setIndicatorCatalog({ indicators: [SMA, CORR] }));

const ALL = ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'];
const x = (tf, offset = 0, kind = 'LOW') => ({ kind, tf, offset, n: kind === 'SMA' ? 50 : null, value: '' });
const atEntry = (xo) => ({ kind: 'AT_ENTRY', tf: 'RUN', offset: 0, n: null, value: '', lag: '', x: xo });
const cond = (xo) => ({ type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0, n: null, value: '' }, op: 'LT', tolerancePct: 0,
  right: atEntry(xo) });
const rules = (...xs) => [{ id: 1, signalType: 'LongClose', conditions: xs.map((xo) => ({ condition: cond(xo) })) }];

describe('run TFs of a position operand X (architect §3)', () => {
  it('per X: its own timeframe at Bars back 0, every shorter run too at −1; RUN → every timeframe', () => {
    expect(runTfsOf(rules(x('DAY')))).toEqual(['DAY']);
    expect(runTfsOf(rules(x('WEEK', 0)))).toEqual(['WEEK']);
    expect(runTfsOf(rules(x('DAY', -1)))).toEqual(['MIN5', 'HOUR', 'DAY']);
    expect(runTfsOf(rules(x('WEEK', -1)))).toEqual(['MIN5', 'HOUR', 'DAY', 'WEEK']);
    expect(runTfsOf(rules(x('MONTH', -1)))).toEqual(ALL);
    expect(runTfsOf(rules(x('MONTH', 0)))).toEqual(['MONTH']);
    expect(runTfsOf(rules(x('RUN', -1)))).toEqual(ALL);
    // intersection: WEEK[0] and a DAY X → none; WEEK[0] and MONTH −1 → WEEK
    expect(runTfsOf(rules(x('WEEK', 0), x('DAY')))).toEqual([]);
    expect(runTfsOf(rules(x('WEEK', 0), x('MONTH', -1)))).toEqual(['WEEK']);
  });

  it('hints and run-TF errors name the cause', () => {
    const text = (xo, tf) => runProblemText([{ name: 'S', rules: rules(xo) }], tf);
    expect(whereCanRun(rules(x('MONTH', 0))).causes.some((c) => /still forming/.test(c.reason || ''))).toBe(true);
    expect(text(x('WEEK', 0), 'DAY')).toBe('S does not run on Day: R1, condition 1 (low): the period is still forming. '
      + 'Set Bars back −1 or earlier. It runs on Week.');
    expect(text(x('DAY'), 'WEEK')).toBe('S does not run on Week: R1, condition 1 reads Day. '
      + 'A strategy can read its own timeframe or a longer one. It runs on Day.');
    expect(text(x('MONTH', -1), 'WEEK')).toBeNull();
    expect(text(x('WEEK', -1), 'DAY')).toBeNull();
  });
});

describe('X picker and validation', () => {
  it('a value of the open long offers every timeframe, as a plain value; a correlation its own', () => {
    expect(valueTimeframeCodes('LOW', { inside: IN_POSITION })).toEqual(['RUN', ...ALL]);
    expect(valueTimeframeCodes('SMA', { inside: IN_POSITION })).toEqual(['RUN', ...ALL]);
    expect(valueTimeframeCodes('CORR', { inside: IN_POSITION })).toEqual(['RUN', 'DAY', 'WEEK', 'MONTH']);
    expect(valueTimeframeCodes('LOW')).toEqual(['RUN', 'MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH']);
  });

  it.each([IN_POSITION, IN_EVENT])('switching X to a longer timeframe at Bars back 0 sets −1 (owner Q-A3); other edits keep the offset: %s', (inside) => {
    expect(withClosedPeriod(x('RUN'), x('DAY', 0), inside).offset).toBe(-1); // an hourly run reads yesterday
    expect(withClosedPeriod(x('DAY', -1), x('RUN', 0), inside).offset).toBe(0);
    expect(withClosedPeriod(x('RUN'), x('WEEK', 0), inside).offset).toBe(-1);
    expect(withClosedPeriod(x('DAY'), x('MONTH', 0), inside).offset).toBe(-1);
    expect(withClosedPeriod(x('MONTH', -1), x('WEEK', -3), inside).offset).toBe(-3);
    expect(withClosedPeriod(x('WEEK', -1), x('WEEK', 0), inside).offset).toBe(0); // Week 0 by hand (a WEEK run)
    expect(withClosedPeriod(x('WEEK', -1), x('DAY', -1), inside).offset).toBe(-1);
  });

  it('a longer X at Bars back 0 is accepted: a run on its own timeframe reads it; the run timeframe decides', () => {
    expect(validateStagedCondition(cond(x('MONTH', -1)))).toEqual([]);
    expect(validateStagedCondition(cond(x('WEEK', 0)))).toEqual([]); // valid on a WEEK run; the run TF decides
    expect(validateStagedCondition(cond(x('MONTH', 0)))).toEqual([]);
    expect(validateStagedCondition(cond(x('HOUR', -1)))).toEqual([]);
    expect(validateOperand(x('MONTH', 0), 'left', true)).toEqual([]); // outside the open long: the month so far
  });
});
