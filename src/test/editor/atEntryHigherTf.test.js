// at_entry_higher_tf (screener logs/agents/architect_at_entry_higher_tf_v1.md §3 + owner decisions): a position
// operand's X (bar field / indicator) may read a longer TF than the run with Bars back −1 or earlier -
// the run-TF rule, the X picker's MONTH (kinds that run on MONTH only), the auto −1, client validation, hints.
import { beforeAll, describe, expect, it } from 'vitest';
import { setIndicatorCatalog } from '../../api/indicatorCatalog';
import {
  runTfsOf, runTfsHint, runTfError, positionXRunTfs, withClosedPeriod, validateStagedCondition, REASON_ADVICE,
  constructedErrorHint,
} from '../../components/strategyConstructor/constructedFormat';
import { validateOperand } from '../../components/universeScreener/conditionFormat';
import { pickerTfsOf } from '../../components/strategyConstructor/operandSource';

const SMA = { name: 'SMA', displayName: 'SMA', params: [{ name: 'n', min: 5, max: 200, defaultValue: 50, step: 5 }], unit: 'PRICE',
  lo: 0, hi: null, timeframes: ['DAY', 'WEEK', 'RUN'], runTimeframes: ['MIN5', 'HOUR', 'DAY', 'WEEK', 'MONTH'] };
const CORR = { name: 'CORR', displayName: 'Corr', params: [{ name: 'n', integer: true, min: 20, max: 250, defaultValue: 60, step: 5 }],
  unit: 'RATIO', lo: -1, hi: 1, timeframes: ['DAY', 'WEEK', 'RUN'], runTimeframes: ['DAY', 'WEEK'] };

beforeAll(() => setIndicatorCatalog({ indicators: [SMA, CORR] }));

const x = (tf, offset = 0, kind = 'LOW') => ({ kind, tf, offset, n: kind === 'SMA' ? 50 : null, value: '' });
const atEntry = (xo) => ({ kind: 'AT_ENTRY', tf: 'RUN', offset: 0, n: null, value: '', lag: '', x: xo });
const cond = (xo) => ({ type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0, n: null, value: '' }, op: 'LT', tolerancePct: 0,
  right: atEntry(xo) });
const rules = (...xs) => [{ id: 1, signalType: 'LongClose', conditions: xs.map((xo) => ({ condition: cond(xo) })) }];

describe('run TFs of a position operand X (architect §3)', () => {
  it('per X: DAY → DAY; WEEK 0 → WEEK; WEEK −1 / MONTH −1 → DAY / WEEK; MONTH 0 → none; RUN → DAY / WEEK', () => {
    expect(positionXRunTfs(x('DAY'))).toEqual(['DAY']);
    expect(positionXRunTfs(x('WEEK', 0))).toEqual(['WEEK']);
    expect(positionXRunTfs(x('WEEK', -1))).toEqual(['DAY', 'WEEK']);
    expect(positionXRunTfs(x('MONTH', -2))).toEqual(['DAY', 'WEEK']);
    expect(positionXRunTfs(x('MONTH', 0))).toEqual([]);
    expect(positionXRunTfs(x('RUN'))).toBeNull();
    expect(positionXRunTfs({ kind: 'LEVEL', output: 'OPEN_STOP' })).toBeNull();
    expect(runTfsOf(rules(x('DAY')))).toEqual(['DAY']);
    expect(runTfsOf(rules(x('WEEK', 0)))).toEqual(['WEEK']);
    expect(runTfsOf(rules(x('WEEK', -1)))).toEqual(['DAY', 'WEEK']);
    expect(runTfsOf(rules(x('MONTH', -1)))).toEqual(['DAY', 'WEEK']);
    expect(runTfsOf(rules(x('MONTH', 0)))).toEqual([]);
    expect(runTfsOf(rules(x('RUN', -1)))).toEqual(['DAY', 'WEEK']);
    // intersection: WEEK[0] and a DAY X → none; WEEK[0] and MONTH −1 → WEEK
    expect(runTfsOf(rules(x('WEEK', 0), x('DAY')))).toEqual([]);
    expect(runTfsOf(rules(x('WEEK', 0), x('MONTH', -1)))).toEqual(['WEEK']);
  });

  it('hints and run-TF errors name the cause', () => {
    expect(runTfsHint(['WEEK'], rules(x('WEEK', 0)))).toBe('(a position operand reads a Week value at Bars back 0: WEEK only)');
    expect(runTfsHint(['DAY'], rules(x('DAY')))).toBe('(a position operand reads a Day value: DAY only)');
    expect(runTfsHint([], rules(x('MONTH', 0)))).toMatch(/Month value at Bars back 0/);
    expect(runTfsHint(['DAY', 'WEEK'], rules(x('MONTH', -1)))).toBe('(position operands run on DAY / WEEK)');
    expect(runTfError(rules(x('WEEK', 0)), 'DAY')).toMatch(/Week value at Bars back 0.*Set Bars back −1/);
    expect(runTfError(rules(x('DAY')), 'WEEK')).toMatch(/cannot read a shorter timeframe/);
    expect(runTfError(rules(x('MONTH', -1)), 'WEEK')).toBeNull();
    expect(runTfError(rules(x('WEEK', -1)), 'DAY')).toBeNull();
  });
});

describe('X picker and validation', () => {
  it('Month is offered only with extraTfs and only for kinds that run on MONTH', () => {
    expect(pickerTfsOf('LOW', true, ['MONTH'])).toEqual(['RUN', 'DAY', 'WEEK', 'MONTH']);
    expect(pickerTfsOf('SMA', true, ['MONTH'])).toEqual(['RUN', 'DAY', 'WEEK', 'MONTH']);
    expect(pickerTfsOf('CORR', true, ['MONTH'])).toEqual(['RUN', 'DAY', 'WEEK']);
    expect(pickerTfsOf('LOW', true)).toEqual(['RUN', 'DAY', 'WEEK']);
  });

  it('switching X to Week or Month at Bars back 0 sets −1 (owner Q-A3); other edits keep the offset', () => {
    expect(withClosedPeriod(x('RUN'), x('WEEK', 0)).offset).toBe(-1);
    expect(withClosedPeriod(x('DAY'), x('MONTH', 0)).offset).toBe(-1);
    expect(withClosedPeriod(x('MONTH', -1), x('WEEK', -3)).offset).toBe(-3);
    expect(withClosedPeriod(x('WEEK', -1), x('WEEK', 0)).offset).toBe(0); // Week 0 by hand (a WEEK run)
    expect(withClosedPeriod(x('WEEK', -1), x('DAY', -1)).offset).toBe(-1);
  });

  it('MONTH is accepted only in a position X, at Bars back −1 or earlier, for a kind that runs on MONTH', () => {
    expect(validateStagedCondition(cond(x('MONTH', -1)))).toEqual([]);
    expect(validateStagedCondition(cond(x('WEEK', 0)))).toEqual([]); // valid on a WEEK run; the run TF decides
    expect(validateStagedCondition(cond(x('MONTH', 0))).join(' | ')).toMatch(/x\.offset.*month still forming/);
    expect(validateStagedCondition(cond({ ...x('MONTH', -1, 'CORR'), n: 60 })).join(' | ')).toMatch(/does not take the TF MONTH/);
    expect(validateOperand(x('MONTH', -1), 'left', true).join(' | ')).toMatch(/TF must be RUN, DAY or WEEK/);
  });

  it('POSITION_PERIOD_FORMING has its advice', () => {
    expect(REASON_ADVICE.POSITION_PERIOD_FORMING).toMatch(/Bars back −1 or earlier/);
    expect(constructedErrorHint('Rule R1, condition 1: a week value of your open long must be a closed week: set Bars back to −1 or earlier.',
      'POSITION_PERIOD_FORMING')).toMatch(/closed week \/ month/);
  });
});
