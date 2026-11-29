// Constructor stage 4d (screener logs/agents/architect_constructor_stage4d_v2.md §7.1 / §7.2, designer §7.3):
// a filter with a STRATEGY condition can't be linked into a strategy (400 FILTER_LINK_STRATEGY → "Switch to
// Copy"); COPY skips the strategy condition; references list the screener filters.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  normalizeFilterConditions, normalizeReferences, referenceCount, allReferenceCount, isStrategySkip,
} from '../../api/constructedApi';
import {
  dialogRows, isLinkBlocked, linkBlockedText, applyFilterImport, filterOptionText,
} from '../../components/strategyConstructor/filterLinkFormat';
import { REASON_ADVICE } from '../../components/strategyConstructor/constructedFormat';

const COPY = normalizeFilterConditions(JSON.parse(readFileSync(new URL('../fixtures/filter_link/copy_strategy.json', import.meta.url), 'utf8')));

describe('LINK refused, COPY skips the strategy condition', () => {
  it('FILTER_LINK_STRATEGY is a refused LINK that COPY can do', () => {
    const err = { status: 400, reason: 'FILTER_LINK_STRATEGY', message: '' };
    expect(isLinkBlocked(err)).toBe(true);
    expect(linkBlockedText(err)).toMatch(/^This filter uses a strategy's signals, so it can't be linked/);
    expect(linkBlockedText({ ...err, message: 'The filter «X» uses a strategy (condition 2).' })).toBe('The filter «X» uses a strategy (condition 2).');
    expect(REASON_ADVICE).toHaveProperty('FILTER_LINK_STRATEGY', null);
  });

  it('the skipped strategy row sits at its place, worded as a strategy skip', () => {
    expect(isStrategySkip(COPY.skipped[0])).toBe(true);
    expect(isStrategySkip({ reason: 'CHANNEL_METRIC_B' })).toBe(false);
    const rows = dialogRows(COPY);
    expect(rows.map((r) => r.kind)).toEqual(['used', 'skipped']);
    expect(rows[1]).toMatchObject({ note: "skipped: a strategy can't be used inside a strategy", strategy: true });
    const blocked = dialogRows(COPY, { blocked: true });
    expect(blocked[1]).toMatchObject({ kind: 'blocked', strategy: true });
    expect(blocked[1].note).toMatch(/inside a strategy/);
  });

  it('the copy message names the skipped strategy condition', () => {
    const { message, tone } = applyFilterImport({ rules: [] }, { ruleIndex: null, signalType: 'LongOpen' }, COPY);
    expect(tone).toBe('warn');
    expect(message).toMatch(/1 strategy condition skipped: a strategy can't be used inside a strategy\.$/);
    expect(message).not.toMatch(/touch condition/);
  });

  it('the filter option says Copy only', () => {
    expect(filterOptionText({ id: 9, name: 'B', version: 1, conditions: [{ type: 'CHANNEL_METRIC' }, { type: 'STRATEGY' }] }))
      .toBe('B · v1 · 2 conditions · uses a strategy: Copy only');
  });
});

describe('references list screener filters (§7.2)', () => {
  it('filters are listed and counted for delete, not for the unpack "where to save" rule', () => {
    const r = normalizeReferences({ cases: [{ id: 1 }], watches: [], profiles: [], filters: [{ id: 4, name: 'Breakouts', version: 2, active: true }, null] });
    expect(r.filters).toEqual([{ id: 4, name: 'Breakouts', version: 2, active: true }]);
    expect(referenceCount(r)).toBe(1);
    expect(allReferenceCount(r)).toBe(2);
    expect(normalizeReferences({}).filters).toEqual([]);
  });
});
