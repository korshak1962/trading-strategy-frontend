// src/api/helperApi.js
//
// In-app Helper (screener logs/agents/architect.md, helper §2.1 contract, §3.1). Relative URLs
// through the Vite '/api' proxy, like every api module.
//
//   GET  /api/helper/status   → {available, reason, model, guideVersion, ..., dailyCap}
//   POST /api/helper/ask      → text/event-stream: start / delta / done / error (one JSON per data:);
//                               agent mode (assistant stage 2): + block {requestId, blockId, seq, type, data}
//                               (upsert by blockId, helper/agentBlocks.js), done.agent; body + agentGrant
//                               (the grant id of a clicked "Run one more")
//                               400 HELPER_EMPTY | HELPER_TOO_LONG | HELPER_HISTORY_ORDER (reason),
//                               503 HELPER_UNAVAILABLE, 429 HELPER_DAILY_CAP (resetsAt) | HELPER_BUSY
//   POST /api/helper/feedback → 204
//   POST /api/helper/translate → {status: TRANSLATED | FALLBACK, markdown, headingIds, sourceHash, ...}
//                               (guide_translation §2.1) 400 HELPER_LANG_UNSUPPORTED | HELPER_EMPTY |
//                               HELPER_TOO_LONG (reason), 404 HELPER_SECTION_NOT_FOUND,
//                               429 HELPER_DAILY_CAP (resetsAt) | HELPER_BUSY, 502 HELPER_TRANSLATE_FAILED,
//                               503 HELPER_UNAVAILABLE
//
// Failures before the stream throw the api/httpClient.js error shape (status, code, detail, path,
// reason, body). Helper failures are never recorded as the screen's "last problem".

import { apiRequest, jsonBody, readJson } from './httpClient';
import { createSseParser } from '../utils/sseParser';

const API_BASE_URL = '/api/helper';
const NO_RECORD = { record: false };

/** GET /status. */
export const fetchHelperStatus = async ({ signal } = {}) => {
  const res = await apiRequest(`${API_BASE_URL}/status`, { signal }, 'Helper status', NO_RECORD);
  return readJson(res);
};

const parseData = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * POST /ask, streamed. Resolves when the stream ends:
 *   {outcome: 'done', done}            - a `done` event (stopReason END_TURN | MAX_TOKENS | REFUSAL)
 *   {outcome: 'error', error}          - an `error` event {code, message}
 *   {outcome: 'aborted'}               - `signal` aborted (Stop / New chat)
 *   {outcome: 'interrupted', cause}    - the connection broke, or the stream ended without done / error
 * with `text` = every delta received. Throws (httpClient error shape) when the request is refused
 * before the stream (400 / 429 / 503) or the backend cannot be reached.
 *
 * @param {{question: string, history: Array<{role: string, text: string}>, context: Object|null,
 *   conversationId: string, agentGrant?: string|null, signal?: AbortSignal, onStart?: Function,
 *   onDelta?: (text: string) => void, onBlock?: (ev: Object) => void, onDone?: Function,
 *   onError?: Function}} args
 */
export const askHelper = async ({
  question, history = [], context = null, conversationId, agentGrant = null, signal,
  onStart, onDelta, onBlock, onDone, onError,
}) => {
  const body = { conversationId, question, history, context };
  if (agentGrant) body.agentGrant = agentGrant;
  let res;
  const request = { method: 'POST', ...jsonBody(body), signal };
  request.headers = { ...request.headers, Accept: 'text/event-stream' };
  try {
    res = await apiRequest(`${API_BASE_URL}/ask`, request, 'Helper', NO_RECORD);
  } catch (e) {
    if (signal?.aborted) return { outcome: 'aborted', text: '' };
    throw e;
  }

  const reader = res.body?.getReader?.();
  if (!reader) return { outcome: 'interrupted', text: '', cause: 'no body' };
  const decoder = new TextDecoder();
  const parser = createSseParser();
  let text = '';
  let result = null;

  const handle = (ev) => {
    const data = parseData(ev.data);
    if (ev.event === 'start') onStart?.(data || {});
    else if (ev.event === 'delta') {
      const t = typeof data?.text === 'string' ? data.text : '';
      if (t) {
        text += t;
        onDelta?.(t, text);
      }
    } else if (ev.event === 'block') {
      if (data && typeof data === 'object') onBlock?.(data);
    } else if (ev.event === 'done') {
      result = { outcome: 'done', done: data || {} };
      onDone?.(data || {});
    } else if (ev.event === 'error') {
      result = { outcome: 'error', error: data || { code: 'UPSTREAM_ERROR', message: null } };
      onError?.(result.error);
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true })).forEach(handle);
      if (result) break;
    }
    if (!result) parser.push(decoder.decode()).concat(parser.flush()).forEach(handle);
  } catch (e) {
    if (signal?.aborted) return { outcome: 'aborted', text };
    return { outcome: 'interrupted', text, cause: e?.message || String(e) };
  } finally {
    if (result) reader.cancel?.().catch?.(() => {});
  }
  if (signal?.aborted && !result) return { outcome: 'aborted', text };
  return result ? { ...result, text } : { outcome: 'interrupted', text, cause: 'stream ended' };
};

/** POST /feedback {requestId, conversationId, rating: UP | DOWN, question, answer, comment?} → 204. */
export const sendHelperFeedback = async ({ requestId, conversationId, rating, question, answer, comment = null }) => {
  const body = { requestId, conversationId, rating, question, answer };
  if (comment) body.comment = comment;
  await apiRequest(`${API_BASE_URL}/feedback`, { method: 'POST', ...jsonBody(body) }, 'Helper feedback', NO_RECORD);
};

/**
 * POST /translate: one section (unit) of a guide file in `lang`. The server translates only its
 * own guide text, cached per section; a FALLBACK (200) means "show English". Throws the
 * httpClient error shape on 4xx / 5xx / network (see guideTranslateState).
 * @param {{file: string, section: string, occurrence?: number, lang: string, signal?: AbortSignal}} args
 */
export const translateGuideSection = async ({ file, section, occurrence = 1, lang, signal }) => {
  const res = await apiRequest(`${API_BASE_URL}/translate`, {
    method: 'POST', ...jsonBody({ file, section, occurrence, lang }), signal,
  }, 'Guide translation', NO_RECORD);
  return readJson(res);
};

/** Why the helper cannot answer on this server, by the 503 / status `reason` (NO_API_KEY | GUIDE_MISSING | DISABLED). */
export const helperUnavailableText = (reason) => {
  if (reason === 'GUIDE_MISSING') return 'The helper is not available: the help content is missing on the server. Ask the administrator to check the setup.';
  if (reason === 'DISABLED') return 'The helper is turned off on this server.';
  return 'The helper is not set up on this server: it needs an API key. Ask the administrator to add one.';
};

/** The user-facing text of a failure (designer §6 states), by the contract's codes. */
export const helperErrorState = (err) => {
  if (!err) return null;
  if (err.status === undefined || err.status === null) {
    return { kind: 'offline', text: 'The helper is unavailable: the server did not answer. Is the backend running?', retry: true };
  }
  if (err.status === 503 || err.code === 'HELPER_UNAVAILABLE') {
    const reason = err.body?.reason ?? err.reason ?? null;
    return { kind: 'unavailable', text: helperUnavailableText(reason), retry: false, reason };
  }
  if (err.code === 'HELPER_DAILY_CAP') {
    return { kind: 'cap', text: 'Daily helper limit reached.', resetsAt: err.body?.resetsAt ?? null, retry: false };
  }
  if (err.status === 429 || err.code === 'HELPER_BUSY') {
    return { kind: 'busy', text: 'Too many questions in a row. Try again in a few seconds.', retry: true };
  }
  if (err.status === 400) {
    const reason = err.reason || err.body?.reason;
    const text = reason === 'HELPER_TOO_LONG'
      ? `The question or the screen info is too long. Shorten the question, tick "Don't share screen info", or start a new chat.`
      : reason === 'HELPER_EMPTY'
        ? 'Type a question first.'
        : (err.detail || err.message || 'The helper could not read this question.');
    return { kind: 'invalid', text, retry: false };
  }
  return { kind: 'error', text: `The helper is unavailable: ${err.detail || err.message || `error ${err.status}`}`, retry: true };
};

/** The text of an `error` event of the stream (code UPSTREAM_ERROR | RATE_LIMITED | OVERLOADED | TIMEOUT | CANCELLED). */
export const helperStreamErrorText = (e) => {
  switch (e?.code) {
    case 'RATE_LIMITED': return 'Too many questions right now. Try again in a few seconds.';
    case 'OVERLOADED': return 'The helper is busy right now. Try again in a minute.';
    case 'TIMEOUT': return 'The answer took too long and was stopped.';
    case 'CANCELLED': return 'The answer was cancelled.';
    case 'DAILY_CAP': return 'Daily helper limit reached. Cards made before keep their buttons.';
    default: return 'The helper could not finish this answer.';
  }
};

/** The fixed text shown for a refusal (architect §2.1). */
export const REFUSAL_TEXT = "I can't answer that one. Try rephrasing it as a question about the app.";
