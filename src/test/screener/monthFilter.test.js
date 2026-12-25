// Month in the screener: the basis month, reasons and flags of a Month filter (nothing of it names Month in the code).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import RunResults from '../../components/universeScreener/RunResults';
import { evalTfOf, flagTitle, reasonText, validateFilter } from '../../components/universeScreener/conditionFormat';
import { normalizeRun } from '../../api/screenerApi';

const metric = { type: 'CHANNEL_METRIC', tf: 'MONTH', level: 1, metric: 'POSITION', min: '', max: 0.25 };
const row = {
  ticker: 'SPY', status: 'PASS', flags: ['MONTH_STORED_MISMATCH', 'BLOWN'],
  conditions: [{ index: 0, status: 'NOT_EVALUATED', reason: 'NO_PARENT_LEVEL_1' }],
};
const html = (run) => renderToStaticMarkup(createElement(RunResults, {
  run: normalizeRun({ id: 1, status: 'DONE', basisDay: '2026-12-23', basisWeek: '2026-12-14', results: [row], ...run }), conditions: [metric], evalTf: 'MONTH', onOpenTicker: () => {},
}));

describe('a Month filter', () => {
  it('is valid and works on months', () => {
    const { conditions } = validateFilter({ name: 'M', startDate: '2010-01-01', conditions: [metric] }, '2026-12-25');
    expect(conditions[0]).toEqual([]);
    expect(evalTfOf([metric])).toBe('MONTH');
  });

  it('shows the basis month instead of the week', () => {
    const month = html({ evalTf: 'MONTH', basisPeriod: '2026-11-01' });
    expect(month).toContain('Basis month');
    expect(month).toContain('2026-11-01');
    expect(month).not.toContain('Basis week');
    expect(html({ evalTf: 'DAY' })).toContain('Basis week');
  });

  it('a missing parent is no answer; the flag of a rebuilt month explains itself', () => {
    expect(reasonText('NO_PARENT_LEVEL_1')).toBe('no visible parent (level 1)');
    expect(reasonText('NO_PARENT_LEVEL_1', 'NOT_EVALUATED')).toContain('too few bars');
    expect(flagTitle('MONTH_STORED_MISMATCH')).toContain('The stored month differs from the month built from its days');
    expect(flagTitle('WEEK_STORED_MISMATCH')).toContain('The stored week differs');
    expect(flagTitle('BLOWN')).toBeNull();
    // the table opens on the passed rows
    expect(html({ evalTf: 'MONTH' })).toContain('title="The stored month differs');
  });
});
