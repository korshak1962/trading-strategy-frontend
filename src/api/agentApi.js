// src/api/agentApi.js
//
// The browser's side of screener's /api/agent (screener architect_assistant_stage2_v1.md §2.3, §4,
// §5.2; contract in screener's `screener-api` skill "/api/agent"). Relative URLs through the Vite
// '/api' proxy. The browser never sends the agent token: the save of a confirmation is the user's
// click, and screener refuses it with the token (403 AGENT_SAVE_FORBIDDEN).
//
//   GET    /api/agent/runs/{runId}/backtest-config → {runId, kind, createdAt, config, expected
//          {closedTrades, longPnL, longPnLPercent, lastBar, barCount}, currentStoredLastBar};
//          404 AGENT_RUN_NOT_FOUND, 409 STRATEGY_DELETED {strategyId}, 409 AGENT_RUN_IS_DRAFT_PREVIEW
//   GET    /api/agent/drafts/{id}               → AgentDraftDTO (latest revision); 404 expired
//   GET    /api/agent/confirms/{id}             → ConfirmDTO (state derived on read)
//   POST   /api/agent/confirms/{id}/save        → 201 ConfirmDTO SAVED; 400 / 409 (see confirmState.js)
//   POST   /api/agent/confirms/{id}/cancel      → 204
//   DELETE /api/agent/drafts?conversationId=    → 204 (New chat / Clear, best effort)
//
// Errors throw the api/httpClient.js shape. The Helper's own calls are not the screen's "last
// problem" (record: false).

import { apiRequest, readJson } from './httpClient';

const BASE = '/api/agent';
const NO_RECORD = { record: false };
const enc = encodeURIComponent;

export const getRunBacktestConfig = async (runId) => {
  const res = await apiRequest(`${BASE}/runs/${enc(runId)}/backtest-config`, undefined, 'Opening the Helper run', NO_RECORD);
  return readJson(res);
};

export const getAgentDraft = async (draftId) => {
  const res = await apiRequest(`${BASE}/drafts/${enc(draftId)}`, undefined, 'Opening the Helper draft', NO_RECORD);
  return readJson(res);
};

export const getConfirm = async (confirmId, { signal } = {}) => {
  const res = await apiRequest(`${BASE}/confirms/${enc(confirmId)}`, { signal }, 'Reading the save confirmation', NO_RECORD);
  return readJson(res);
};

export const saveConfirm = async (confirmId) => {
  const res = await apiRequest(`${BASE}/confirms/${enc(confirmId)}/save`, { method: 'POST' }, 'Saving the Helper draft', NO_RECORD);
  return readJson(res);
};

export const cancelConfirm = async (confirmId) => {
  await apiRequest(`${BASE}/confirms/${enc(confirmId)}/cancel`, { method: 'POST' }, 'Cancelling the save', NO_RECORD);
};

/** Best effort: never throws. */
export const deleteChatDrafts = async (conversationId) => {
  if (!conversationId) return;
  try {
    await apiRequest(`${BASE}/drafts?conversationId=${enc(conversationId)}`, { method: 'DELETE' }, 'Clearing the Helper drafts', NO_RECORD);
  } catch { /* drafts expire by themselves (7 days) */ }
};
