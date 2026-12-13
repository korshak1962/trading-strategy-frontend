// src/helper/helperConversation.js
//
// The Helper chat (screener logs/agents/architect.md helper §3.1 "Conversation", designer.md §6 /
// §7): messages kept in sessionStorage (survive a reload in the same browser tab, gone with it), the
// history sent with a question (text of prior turns only, max 10 pairs - the server trims the same
// way) and the chat length limit (30 questions; a warning from 25). Pure functions; the storage is
// passed in (tests) and every access is guarded.

import { restoreBlocks } from './agentBlocks';

export const STORAGE_KEY = 'helper.conversation.v1';
export const STORAGE_MAX_CHARS = 200_000;
export const HISTORY_MAX_PAIRS = 10;
export const QUESTION_LIMIT = 30;
export const QUESTION_WARN_FROM = 25;
export const QUESTION_MAX_CHARS = 2000;
export const QUESTION_COUNTER_FROM = 1800;
/** The server's limit of one history turn; a longer answer is sent cut, ending in "…". */
export const HISTORY_TURN_MAX_CHARS = 8000;

const cutTurn = (t) => (t.length > HISTORY_TURN_MAX_CHARS ? `${t.slice(0, HISTORY_TURN_MAX_CHARS - 1)}…` : t);

/** A new conversation id (a client uuid). */
export const newConversationId = () => {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch { /* fall through */ }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

export const emptyConversation = () => ({ conversationId: newConversationId(), messages: [] });

const isMessage = (m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string';

/**
 * The stored chat, or a new empty one. An answer that was streaming when the page went away is
 * restored as stopped.
 */
export const loadConversation = (storage) => {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return emptyConversation();
    const c = JSON.parse(raw);
    if (!c || typeof c.conversationId !== 'string' || !Array.isArray(c.messages)) return emptyConversation();
    return {
      conversationId: c.conversationId,
      // agent blocks (assistant stage 2) are stored with their message; a step still running at
      // the reload reads "Interrupted (page reloaded)" (designer_assistant_stage2_v1.md §6.5)
      messages: c.messages.filter(isMessage).map((m) => {
        const r = m.status === 'streaming' || m.status === 'pending' ? { ...m, status: 'stopped' } : m;
        return Array.isArray(r.blocks) ? { ...r, blocks: restoreBlocks(r.blocks) } : r;
      }),
    };
  } catch {
    return emptyConversation();
  }
};

/**
 * Stores the chat; above STORAGE_MAX_CHARS the oldest messages are dropped (in user/assistant
 * pairs) until it fits. Never throws (private mode, quota).
 */
export const saveConversation = (storage, conversation) => {
  if (!storage || !conversation) return;
  try {
    let messages = conversation.messages.map((m) => (m.status === 'streaming' || m.status === 'pending'
      ? { ...m, status: 'stopped' } : m));
    let json = JSON.stringify({ conversationId: conversation.conversationId, messages });
    while (json.length > STORAGE_MAX_CHARS && messages.length > 1) {
      messages = messages.slice(messages[0].role === 'user' && messages[1]?.role === 'assistant' ? 2 : 1);
      json = JSON.stringify({ conversationId: conversation.conversationId, messages });
    }
    storage.setItem(STORAGE_KEY, json);
  } catch { /* storage unavailable: the chat lives in memory only */ }
};

export const clearConversation = (storage) => {
  try { storage?.removeItem(STORAGE_KEY); } catch { /* ignore */ }
};

/**
 * The history sent with the next question: completed user → assistant pairs (an answer with text,
 * whatever its end: done, stopped, cut off), strictly alternating from a user turn, the last
 * HISTORY_MAX_PAIRS pairs. A question whose answer failed without text is left out. A turn over
 * HISTORY_TURN_MAX_CHARS is cut to that length (the last char "…").
 */
export const historyForRequest = (messages, maxPairs = HISTORY_MAX_PAIRS) => {
  const pairs = [];
  const list = Array.isArray(messages) ? messages : [];
  for (let i = 0; i < list.length - 1; i++) {
    const u = list[i];
    const a = list[i + 1];
    if (u.role !== 'user' || a.role !== 'assistant') continue;
    const answer = (a.text || '').trim();
    if (!u.text.trim() || !answer) continue;
    pairs.push([{ role: 'user', text: cutTurn(u.text) }, { role: 'assistant', text: cutTurn(a.text) }]);
    i++;
  }
  return pairs.slice(-maxPairs).flat();
};

/** Questions asked in this chat. */
export const questionCount = (messages) => (Array.isArray(messages) ? messages.filter((m) => m.role === 'user').length : 0);

/** 'ok' | 'warn' (from 25) | 'full' (30: input disabled) */
export const chatLengthState = (messages) => {
  const n = questionCount(messages);
  if (n >= QUESTION_LIMIT) return 'full';
  if (n >= QUESTION_WARN_FROM) return 'warn';
  return 'ok';
};

/** The last question of the chat (Retry re-sends it). */
export const lastQuestion = (messages) => {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i--) if (list[i].role === 'user') return list[i];
  return null;
};
