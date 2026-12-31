// Assistant stage 2 (screener architect_assistant_stage2_v1.md §5, designer_assistant_stage2_v1.md):
// the block reducer, the show whitelist, the save-confirm states, the Helper hash routes, the
// "data changed" comparison, the draft in the editor and the `block` SSE event.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activitySummary, appendTextBlock, blockIsReadable, chatRunCount, fallbackRunId, hasAgentBlocks, restoreBlocks,
  stepText, stopRunningSteps, upsertBlock,
} from '../../helper/agentBlocks';
import { actionView, chartRequestOf, normalizeAction, normalizeActions, showErrorText } from '../../helper/showActions';
import { confirmPrimaryLabel, confirmView, localFailure, saveFailureOutcome } from '../../helper/confirmState';
import { formatHash, parseHash } from '../../navigation/route';
import { compareHelperRun, resultFigures } from '../../helper/helperRunCompare';
import { fromConstructedDTO, toConstructedRequest } from '../../api/constructedApi';
import { definitionSignature } from '../../components/strategyConstructor/constructedFormat';
import { helperDraftEditorState, helperDraftStripText } from '../../helper/helperDraftEditor';
import { loadConversation, saveConversation } from '../../helper/helperConversation';
import { askHelper } from '../../api/helperApi';
import { buildHelperContext, registerScreenContext, resetHelperContextStore, setHelperActiveTab } from '../../helper/helperContextStore';

const ev = (blockId, type, data, seq) => ({ requestId: 'r', blockId, type, data, seq });

describe('block reducer', () => {
  it('upserts by blockId in place, keeping the first position', () => {
    let b = [];
    b = upsertBlock(b, ev('activity', 'activity', { steps: [{ stepId: 's1', state: 'RUNNING' }] }, 0));
    b = appendTextBlock(b, 'Running… ');
    b = upsertBlock(b, ev('run-1', 'runCard', { runId: 'AR-20261213-0007', facts: {} }, 1));
    b = upsertBlock(b, ev('activity', 'activity', { steps: [{ stepId: 's1', state: 'DONE' }] }, 2));
    expect(b.map((x) => x.id)).toEqual(['activity', 'text-1', 'run-1']);
    expect(b[0].data.steps[0].state).toBe('DONE');
  });

  it('a delta after a card opens a new text block; consecutive deltas join', () => {
    let b = appendTextBlock([], 'A');
    b = appendTextBlock(b, 'B');
    b = upsertBlock(b, ev('n1', 'notice', { kind: 'STALE_DATA', message: 'x' }, 0));
    b = appendTextBlock(b, 'C');
    expect(b.filter((x) => x.type === 'text').map((x) => x.text)).toEqual(['AB', 'C']);
    expect(b.map((x) => x.type)).toEqual(['text', 'notice', 'text']);
  });

  it('skips unknown types and events without blockId; ignores an older seq', () => {
    const b0 = upsertBlock([], ev('c1', 'confirm', { confirmId: 1, state: 'PENDING' }, 5));
    expect(upsertBlock(b0, ev('z', 'hologram', {}, 6))).toBe(b0);
    expect(upsertBlock(b0, { type: 'notice', data: {} })).toBe(b0);
    expect(upsertBlock(b0, ev('c1', 'confirm', { confirmId: 1, state: 'SAVED' }, 4))).toBe(b0);
    expect(upsertBlock(b0, ev('c1', 'confirm', { confirmId: 1, state: 'SAVED' }, 7))[0].data.state).toBe('SAVED');
  });

  it('readability, fallback run id, agent detection', () => {
    expect(blockIsReadable({ type: 'runCard', data: { runId: 'AR-20261213-0007', facts: {} } })).toBe(true);
    expect(blockIsReadable({ type: 'runCard', data: { runId: 'AR-20261213-0007' } })).toBe(false);
    expect(fallbackRunId({ type: 'runCard', data: { runId: 'AR-20261213-0007' } })).toBe('AR-20261213-0007');
    expect(fallbackRunId({ type: 'runCard', data: { runId: 'javascript:x' } })).toBeNull();
    expect(hasAgentBlocks([{ type: 'text', text: 'a' }])).toBe(false);
  });

  it('running steps: stopped on Stop, interrupted after a reload (stored with the chat)', () => {
    const b = [{ id: 'activity', type: 'activity', data: { steps: [{ stepId: 's1', state: 'RUNNING' }, { stepId: 's0', state: 'DONE' }] } }];
    expect(stopRunningSteps(b)[0].data.steps.map((s) => s.state)).toEqual(['STOPPED', 'DONE']);
    expect(restoreBlocks(b)[0].data.steps[0].state).toBe('INTERRUPTED');
    const m = new Map();
    const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
    saveConversation(storage, { conversationId: 'c', messages: [{ id: 'a', role: 'assistant', text: '', status: 'done', blocks: b }] });
    expect(loadConversation(storage).messages[0].blocks[0].data.steps[0].state).toBe('INTERRUPTED');
  });

  it('step texts are worded by the UI; summary; chat run count', () => {
    expect(stepText({ tool: 'run_backtest', state: 'RUNNING', args: { ticker: 'AAPL', timeframe: 'DAY', from: '2020-01-02', to: '2025-12-31' } }))
      .toBe('Running backtest · AAPL Day · 2020-01-02 – 2025-12-31');
    expect(stepText({ tool: 'run_backtest', state: 'DONE', args: { ticker: 'AAPL', timeframe: 'DAY' }, runId: 'AR-20261213-0007' }))
      .toBe('Backtest AAPL Day · AR-20261213-0007');
    expect(stepText({ tool: 'mystery', state: 'DONE', label: 'Did a thing' })).toBe('Did a thing');
    expect(activitySummary([{ tool: 'list_strategies', state: 'DONE', elapsedMs: 300 }, { tool: 'run_backtest', state: 'DONE', elapsedMs: 4200 }]))
      .toBe('2 steps · 1 run · 5 s');
    expect(chatRunCount([{ agent: { runIds: ['a', 'b'] } }, { agent: { runIds: ['b', 'c'] } }, {}])).toBe(3);
  });
});

describe('show whitelist', () => {
  it('maps known types, accepts the flat run-card shape, drops unknown / malformed', () => {
    expect(normalizeAction({ type: 'OPEN_RUN', runId: 'AR-20261213-0007' }).payload).toEqual({ runId: 'AR-20261213-0007' });
    expect(normalizeAction({ actionId: 'a1', type: 'OPEN_CASE', payload: { caseId: 12 } })).toEqual({ actionId: 'a1', type: 'OPEN_CASE', payload: { caseId: 12 } });
    expect(normalizeAction({ type: 'DELETE_STRATEGY', payload: { strategyId: 1 } })).toBeNull();
    expect(normalizeAction({ type: 'OPEN_RUN', payload: { runId: '../x' } })).toBeNull();
    expect(normalizeAction({ type: 'OPEN_DRAFT', payload: {} })).toBeNull();
    expect(normalizeAction({ type: 'SHOW_CHART', payload: { ticker: 'aapl', timeframe: 'YEAR' } })).toBeNull();
    expect(normalizeAction({ type: 'RUN_ONE_MORE', payload: { grantId: 'g-1' } }).payload).toEqual({ grantId: 'g-1' });
    expect(normalizeActions([{ type: 'X' }, { type: 'OPEN_STRATEGY', payload: { strategyId: 3 } }])).toHaveLength(1);
  });

  it('the model never sets a label', () => {
    const a = normalizeAction({ type: 'OPEN_RUN', label: 'Delete everything', payload: { runId: 'AR-20261213-0007' } });
    expect(actionView(a).label).toBe('Open in Backtest');
    const d = normalizeAction({ type: 'OFFER_DOWNLOAD', label: 'x', payload: { market: 'US', source: 'yahoo', tickers: ['AAPL'], timeFrame: 'HOUR', from: null } });
    expect(actionView(d).label).toBe('Download AAPL Hour');
    expect(actionView({ type: 'OPEN_CASE', payload: { caseId: 12 } }).label).toBe('Open case #12');
  });

  it('chart request and error texts', () => {
    const r = chartRequestOf({ ticker: 'SPY', timeframe: 'DAY', from: '2020-01-01', to: '2021-01-01' });
    expect(r).toMatchObject({ ticker: 'SPY', from: '2020-01-01', to: '2021-01-01T23:59:59', timeframes: ['DAY'] });
    expect(showErrorText({ type: 'OPEN_RUN', payload: {} }, { status: 404 })).toMatch(/older than 90 days/);
    expect(showErrorText({ type: 'OPEN_CASE', payload: { caseId: 4 } }, { status: 404 })).toBe('Case #4 no longer exists.');
  });
});

describe('save confirmation states', () => {
  const pendingNew = { confirmId: 9, state: 'PENDING', mode: 'NEW_STRATEGY', target: { kind: 'NEW' }, name: 'Level breakout SPY', draftId: 4 };
  const pendingVer = { confirmId: 9, state: 'PENDING', mode: 'NEW_VERSION', target: { kind: 'EXISTING', strategyId: 12, strategyName: 'Price vs MA', currentVersion: 3, nextVersion: 4 }, name: 'Price vs MA' };

  it('labels the exact version', () => {
    expect(confirmPrimaryLabel(pendingNew).full).toBe('Save as v1');
    expect(confirmPrimaryLabel(pendingVer)).toEqual({ full: 'Save as v4 of «Price vs MA»', short: 'Save as v4' });
  });

  it('pending → saving → saved; terminal states', () => {
    expect(confirmView(pendingNew)).toMatchObject({ state: 'pending', canSave: true, canCancel: true });
    expect(confirmView(pendingNew, { saving: true })).toMatchObject({ state: 'saving', canSave: false, canCancel: false });
    expect(confirmView({ ...pendingNew, state: 'SAVED', saved: { strategyId: 77, version: 1 } }))
      .toMatchObject({ state: 'saved', savedStrategyId: 77, text: '✓ Saved as «Level breakout SPY» v1.' });
    expect(confirmView({ ...pendingNew, state: 'CANCELLED' }).state).toBe('cancelled');
    expect(confirmView({ ...pendingNew, state: 'EXPIRED' }).canSave).toBe(false);
    expect(confirmView({ ...pendingNew, state: 'SUPERSEDED' }).text).toMatch(/Replaced/);
  });

  it('failed (validator) vs conflict', () => {
    expect(confirmView({ ...pendingNew, state: 'FAILED', failure: { code: 'VALIDATION', message: 'Bad', locator: 'Rule 2 › condition 1' } }))
      .toMatchObject({ state: 'failed', failure: { message: 'Bad', locator: 'Rule 2 › condition 1' } });
    expect(confirmView({ ...pendingVer, state: 'FAILED', failure: { code: 'AGENT_TARGET_CHANGED', currentVersion: 4 } }).text)
      .toBe('«Price vs MA» has v4 now — saving would create v5. Ask the Helper to prepare the save again.');
  });

  it('save errors: re-read on 4xx, transient otherwise; local fallbacks', () => {
    expect(saveFailureOutcome({ status: 409, code: 'AGENT_TARGET_CHANGED' }).refetch).toBe(true);
    expect(saveFailureOutcome({ status: undefined }).refetch).toBe(false);
    expect(saveFailureOutcome({ status: 503 }).error).toMatch(/Nothing was saved/);
    expect(localFailure(pendingVer, { status: 409, code: 'AGENT_DRAFT_STALE', body: {} }).state).toBe('EXPIRED');
    expect(localFailure(pendingVer, { status: 400, body: { message: 'm', path: 'R2.C1' } }).failure).toMatchObject({ message: 'm', path: 'R2.C1' });
  });
});

describe('Helper hash routes', () => {
  it('parses and formats run / case / version / draft', () => {
    expect(parseHash('#/backtest?run=AR-20261213-0007').backtest).toEqual({ runId: 'AR-20261213-0007', caseId: null });
    expect(parseHash('#/backtest?case=321').backtest).toEqual({ runId: null, caseId: 321 });
    expect(parseHash('#/backtest?run=evil').backtest).toBeNull();
    expect(parseHash('#/backtest').backtest).toBeNull();
    expect(parseHash('#/constructor?id=12&version=3').constructed).toEqual({ id: 12, version: 3, draftId: null });
    expect(parseHash('#/constructor?draft=45').constructed).toEqual({ id: null, version: null, draftId: 45 });
    ['#/backtest?run=AR-20261213-0007', '#/backtest?case=321', '#/constructor?id=12&version=3', '#/constructor?draft=45', '#/constructor?id=12', '#/backtest']
      .forEach((h) => expect(formatHash(parseHash(h))).toBe(h));
  });
});

describe('data changed since the run', () => {
  const results = (closed, pnl, last) => ({
    profitableTradesCount: closed - 1, lostTradesCount: 1, longPnL: pnl, chartDataDTO: { prices: [{ date: '2020-01-02T09:00:00' }, { date: last }] },
  });
  it('keeps the full last-bar timestamp; compares trades, PnL to the cent, last bar', () => {
    expect(resultFigures(results(18, 42.1, '2025-12-31T09:00:00')).lastBar).toBe('2025-12-31T09:00:00');
    const exp = { closedTrades: 18, longPnL: 42.104, lastBar: '2025-12-31T09:00:00' };
    expect(compareHelperRun(exp, results(18, 42.1, '2025-12-31T09:00:00')).differs).toBe(false);
    expect(compareHelperRun(exp, results(18, 42.2, '2025-12-31T09:00:00'))).toMatchObject({ differs: true, barChanged: false });
    expect(compareHelperRun(exp, results(19, 42.1, '2026-12-10T09:00:00'))).toMatchObject({ differs: true, barChanged: true, lastBarTo: '2026-12-10T09:00:00' });
  });
});

describe('Helper draft in the editor', () => {
  const definition = { name: 'Level breakout SPY', rules: [{ id: 1, signalType: 'LongOpen', conditions: [] }], axes: [], constraints: [] };
  it('a new strategy from the draft, preview settings from the last preview', () => {
    const s = helperDraftEditorState({ draftId: 45, revision: 3, name: 'Level breakout SPY', definition, templateId: 'levels',
      lastPreview: { ticker: 'SPY', timeframe: 'DAY', startDate: '2021-12-10T00:00:00', endDate: '2026-12-10T23:59:59', longOnly: true } });
    expect(s.draft).toMatchObject({ id: null, name: 'Level breakout SPY' });
    expect(s.draft.rules).toHaveLength(1);
    expect(s.saved).toBeNull();
    expect(s.helperDraft).toMatchObject({ draftId: 45, revision: 3 });
    expect(s.previewForm).toEqual({ ticker: 'SPY', timeFrame: 'DAY', startDay: '2021-12-10', endDay: '2026-12-10', longOnly: true });
    expect(helperDraftStripText(s.helperDraft)).toMatch(/in-sample/);
  });
  it('a draft of a saved strategy keeps it open with the new rules', () => {
    const baseSaved = { id: 12, version: 3, name: 'Price vs MA', note: '', rules: [], axes: [], constraints: [] };
    const s = helperDraftEditorState({ draftId: 5, revision: 1, definition, base: { strategyId: 12, version: 3 } }, baseSaved);
    expect(s.draft).toMatchObject({ id: 12, version: 3, name: 'Price vs MA' });
    expect(s.draft.rules).toHaveLength(1);
    expect(s.saved).toBe(baseSaved);
    expect(toConstructedRequest(s.draft, s.saved)).not.toHaveProperty('indicatorParams'); // neither has numbers, or an older server
  });
  it('a draft without the saved strategy\'s numbers removes them on Save; its own ones replace them', () => {
    const channel = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 };
    const rules = [{ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition: { type: 'CHANNEL_METRIC', tf: 'RUN', level: 0, metric: 'POSITION', max: 0.2, channel } }] }];
    const numbers = (n) => ({ values: { 'CHANNEL.minAge': n } });
    const baseSaved = fromConstructedDTO({ id: 12, version: 3, name: 'S', rules, indicatorParams: numbers(30) });
    const save = (over) => {
      const s = helperDraftEditorState({ draftId: 5, revision: 2, definition: { ...definition, rules, ...over }, base: { strategyId: 12, version: 3 } }, baseSaved);
      expect(definitionSignature(s.draft)).not.toBe(definitionSignature(s.saved));
      return toConstructedRequest(s.draft, s.saved).indicatorParams;
    };
    expect(save({})).toEqual({});
    expect(save({ indicatorParams: numbers(10) })).toEqual(numbers(10));
  });
});

describe('agent stream and screen context', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetHelperContextStore(); });

  it('askHelper passes block events and agentGrant', async () => {
    const enc = new TextEncoder();
    const text = `event: block\ndata: ${JSON.stringify({ blockId: 'activity', seq: 0, type: 'activity', data: { steps: [] } })}\n\n`
      + `event: done\ndata: ${JSON.stringify({ stopReason: 'END_TURN', agent: { runIds: ['AR-20261213-0007'] } })}\n\n`;
    const fetchMock = vi.fn(async () => new Response(new ReadableStream({
      start(c) { c.enqueue(enc.encode(text)); c.close(); },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const blocks = [];
    const r = await askHelper({ question: 'Run one more variant.', conversationId: 'c', agentGrant: 'g-1', onBlock: (b) => blocks.push(b) });
    expect(blocks[0].blockId).toBe('activity');
    expect(r.done.agent.runIds).toEqual(['AR-20261213-0007']);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).agentGrant).toBe('g-1');
  });

  it('lifts backtestConfig / backtestSummary to the top level', () => {
    setHelperActiveTab('backtest');
    registerScreenContext('backtest', () => ({
      ticker: 'SPY',
      backtestConfig: { ticker: 'SPY', timeFrame: 'DAY', strategyNameToParams: { 'Constructed:1@1': {} } },
      backtestSummary: { closedTrades: 3, longPnL: 1.5, lastBar: '2025-12-31T09:00:00' },
    }));
    const ctx = buildHelperContext({ route: '#/backtest' });
    expect(ctx.view.backtest).toEqual({ ticker: 'SPY' });
    expect(ctx.backtestConfig.timeFrame).toBe('DAY');
    expect(ctx.backtestSummary.lastBar).toBe('2025-12-31T09:00:00');
  });
});
