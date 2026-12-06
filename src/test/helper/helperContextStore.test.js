// Helper F2 (screener architect.md helper §3.2, designer.md §4 / §5): the screen-context snapshot.
import { afterEach, describe, expect, it } from 'vitest';
import {
  CONTEXT_MAX_CHARS, askQuestionFor, buildHelperContext, capHelperContext, clearProblem, describeHelperContext,
  openHelper, recordProblem, recordWarnings, registerScreenContext, resetHelperContextStore, setHelperActiveTab,
  subscribeHelperContext, subscribeHelperOpen, summarizeHelperContext,
} from '../../helper/helperContextStore';

afterEach(() => resetHelperContextStore());

describe('buildHelperContext', () => {
  it('canonical key order, the active tab view, strategyDraft lifted', () => {
    setHelperActiveTab('constructor');
    registerScreenContext('backtest', () => ({ ticker: 'SPY' }));
    registerScreenContext('constructor', () => ({ strategyName: 'My SMA', version: 3, dirty: true, strategyDraft: 'R1 BUY when …', gone: undefined }));
    const ctx = buildHelperContext({ route: '#/constructor?id=12', now: 1000 });
    expect(Object.keys(ctx)).toEqual(['route', 'tab', 'view', 'strategyDraft']);
    expect(ctx.view).toEqual({ constructor: { strategyName: 'My SMA', version: 3, dirty: true } });
    expect(ctx.strategyDraft).toBe('R1 BUY when …');
  });

  it('share off → null', () => {
    setHelperActiveTab('backtest');
    expect(buildHelperContext({ share: false })).toBeNull();
  });

  it('lastProblem: same tab only, with its age, dropped after 15 min; clearProblem', () => {
    setHelperActiveTab('backtest');
    const t = recordProblem({ source: 'Optimize', status: 400, message: 'Unit mismatch', path: 'R1.C1.left.tf', reason: 'UNIT_MISMATCH' }, 0);
    expect(buildHelperContext({ route: '', now: 12_000 }).lastProblem).toEqual({
      ageSeconds: 12, source: 'Optimize', status: 400, code: null, message: 'Unit mismatch',
      path: 'R1.C1.left.tf', reason: 'UNIT_MISMATCH', jobErrorReason: null,
    });
    expect(buildHelperContext({ route: '', now: 16 * 60_000 }).lastProblem).toBeUndefined();
    setHelperActiveTab('screener');
    expect(buildHelperContext({ route: '', now: 1000 }).lastProblem).toBeUndefined();
    setHelperActiveTab('backtest');
    const newer = recordProblem({ message: 'newer' }, 0);
    clearProblem(t);
    expect(buildHelperContext({ route: '', now: 0 }).lastProblem.message).toBe('newer');
    clearProblem(newer);
    expect(buildHelperContext({ route: '', now: 0 }).lastProblem).toBeUndefined();
  });

  it('warnings: max 5, strings or warningItems', () => {
    setHelperActiveTab('backtest');
    recordWarnings(['a', { code: 'X', message: 'b' }, 'c', 'd', 'e', 'f']);
    expect(buildHelperContext({ route: '' }).warnings).toHaveLength(5);
    expect(buildHelperContext({ route: '' }).warnings[1]).toEqual({ code: 'X', message: 'b' });
    recordWarnings([]);
    expect(buildHelperContext({ route: '' }).warnings).toBeUndefined();
  });

  it('a throwing getter does not break the snapshot', () => {
    setHelperActiveTab('channels');
    registerScreenContext('channels', () => { throw new Error('x'); });
    expect(buildHelperContext({ route: '' }).view).toEqual({ channels: {} });
  });

  it('unregister removes only its own getter', () => {
    setHelperActiveTab('screener');
    const g1 = () => ({ view: 'a' });
    const off1 = registerScreenContext('screener', g1);
    registerScreenContext('screener', () => ({ view: 'b' }));
    off1();
    expect(buildHelperContext({ route: '' }).view.screener.view).toBe('b');
  });
});

describe('capHelperContext', () => {
  it('cuts the strategy draft first, then warnings, then strings; result fits', () => {
    const big = {
      route: '#/constructor', tab: 'constructor', view: { constructor: { strategyName: 'x'.repeat(3000) } },
      warnings: Array.from({ length: 5 }, () => ({ code: 'W', message: 'w'.repeat(290) })),
      strategyDraft: 'd'.repeat(4000),
    };
    const c = capHelperContext(big);
    expect(JSON.stringify(c).length).toBeLessThanOrEqual(CONTEXT_MAX_CHARS);
    expect(c.warnings).toHaveLength(5);
    expect(c.strategyDraft.length).toBeLessThan(4000);
    const bigger = { ...big, view: { constructor: { a: 'x'.repeat(5000), b: 'y'.repeat(3000) } } };
    const c2 = capHelperContext(bigger);
    expect(JSON.stringify(c2).length).toBeLessThanOrEqual(CONTEXT_MAX_CHARS);
    expect(c2.strategyDraft).toBeUndefined();
  });
});

describe('describe / summarize', () => {
  it('lists exactly what is sent, in plain words', () => {
    setHelperActiveTab('backtest');
    registerScreenContext('backtest', () => ({ mode: 'backtest', ticker: 'XYZ', timeframe: 'DAY', longOnly: true, tradeStart: null }));
    recordProblem({ message: 'No price data for XYZ DAY', reason: 'NO_DATA' }, Date.now());
    const ctx = buildHelperContext({ route: '#/backtest' });
    const lines = describeHelperContext(ctx);
    expect(lines[0]).toEqual({ label: 'Tab', value: 'Strategy Backtester' });
    expect(lines).toContainEqual({ label: 'Ticker', value: 'XYZ' });
    expect(lines).toContainEqual({ label: 'Long only', value: 'on' });
    expect(lines.find((l) => l.label === 'Trade start')).toBeUndefined();
    expect(lines).toContainEqual({ label: 'Last error code', value: 'NO_DATA' });
    expect(summarizeHelperContext(ctx)).toBe('Strategy Backtester · backtest · XYZ · DAY · last error: "No price data for XYZ DAY"');
    expect(summarizeHelperContext(null)).toBe('not shared');
  });
});

describe('open requests', () => {
  it('openHelper reaches subscribers; askQuestionFor builds the pre-fill', () => {
    const got = [];
    const off = subscribeHelperOpen((r) => got.push(r));
    openHelper({ prefill: askQuestionFor('  No   data ') });
    off();
    openHelper();
    expect(got).toEqual([{ prefill: 'Why did I get this error: "No data"?' }]);
    expect(askQuestionFor('w', 'warning')).toBe('What does this warning mean: "w"?');
    expect(askQuestionFor('x'.repeat(400)).length).toBeLessThan(340);
  });
});

describe('subscribeHelperContext', () => {
  it('notifies once (deferred, coalesced) on tab / problem / warnings changes; not for the same tab', async () => {
    let n = 0;
    const off = subscribeHelperContext(() => { n += 1; });
    setHelperActiveTab('backtest');
    recordProblem({ message: 'boom' });
    recordWarnings(['w']);
    expect(n).toBe(0);
    await Promise.resolve();
    expect(n).toBe(1);
    setHelperActiveTab('backtest');
    await Promise.resolve();
    expect(n).toBe(1);
    off();
    setHelperActiveTab('screener');
    await Promise.resolve();
    expect(n).toBe(1);
  });
});
