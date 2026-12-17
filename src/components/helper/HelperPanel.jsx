// src/components/helper/HelperPanel.jsx
//
// The Helper drawer (screener logs/agents/designer.md §2-§10, architect.md helper §3): a non-modal
// right-side panel. Questions go to POST /api/helper/ask with the screen snapshot
// (helper/helperContextStore.js) and the prior turns; the answer streams in. The chat lives in this
// component (kept mounted while closed) and in sessionStorage (helper/helperConversation.js).
// No provider or model name anywhere in the UI (owner decision 9).
import { useCallback, useEffect, useRef, useState } from 'react';
import './HelperPanel.css';
import HelperMarkdown from './helperMarkdown';
import {
  REFUSAL_TEXT, askHelper, helperErrorState, helperStreamErrorText, helperUnavailableText, sendHelperFeedback,
} from '../../api/helperApi';
import {
  TAB_LABELS, buildHelperContext, describeHelperContext, subscribeHelperContext, summarizeHelperContext,
} from '../../helper/helperContextStore';
import {
  QUESTION_COUNTER_FROM, QUESTION_LIMIT, QUESTION_MAX_CHARS, chatLengthState, clearConversation, emptyConversation,
  historyForRequest, loadConversation, saveConversation,
} from '../../helper/helperConversation';
import { startersFor } from '../../helper/helperStarters';
import { answerHref, findCitations, guideUrl } from '../../helper/guideIndex';
import { guideLangForQuestion, rememberQuestionLanguage } from '../../helper/questionLanguage';
import { loadGuideIndex } from '../../helper/guideFiles';
import HelperBlocks from './HelperBlocks';
import { ClearConfirm, LongChatNote } from './HelperClearConfirm';
import {
  CHAT_RUNS_SHOW_FROM, CHAT_RUN_LIMIT, appendTextBlock, chatRunCount, hasAgentBlocks, stopRunningSteps, upsertBlock,
} from '../../helper/agentBlocks';
import { NAVIGATING } from '../../helper/showActions';
import { deleteChatDrafts } from '../../api/agentApi';

export const HELPER_WIDTH_DEFAULT = 400;
const WIDTH_MIN = 340;
const WIDTH_MAX = 640;
const WIDTH_KEY_STEP = 20;
const CTX_REFRESH_MS = 1000;
const COPIED_MS = 1500;
const PUSH_FROM = 1280;
const BUSY_RETRY_MS = 5000;
const FEEDBACK_ANSWER_MAX = 12000;
const FEEDBACK_COMMENT_MAX = 1000;
const SHEET_BELOW = 640; // the full-screen sheet closes after a show action (owner O-D4)
const RUN_ONE_MORE_QUESTION = 'Run one more variant.';

const storage = () => {
  try { return window.sessionStorage; } catch { return null; }
};

const readWidth = () => {
  try {
    const n = Number(window.localStorage.getItem('helper.width'));
    return Number.isFinite(n) && n >= WIDTH_MIN && n <= WIDTH_MAX ? n : HELPER_WIDTH_DEFAULT;
  } catch {
    return HELPER_WIDTH_DEFAULT;
  }
};

const writeWidth = (w) => {
  try { window.localStorage.setItem('helper.width', String(w)); } catch { /* not remembered */ }
};

let msgSeq = 0;
const msgId = () => `m${Date.now().toString(36)}${(msgSeq += 1)}`;

const fmtLocalTime = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
};

/** The blocking state from /status: unavailable or daily cap (null = may ask). */
const statusBlock = (status) => {
  if (!status) return null;
  if (status.available === false) return { kind: 'unavailable', text: helperUnavailableText(status.reason) };
  const cap = status.dailyCap;
  if (cap && Number.isFinite(cap.limitUsd) && Number.isFinite(cap.spentUsd) && cap.spentUsd >= cap.limitUsd) {
    return { kind: 'cap', text: 'Daily helper limit reached.', resetsAt: cap.resetsAt ?? null };
  }
  return null;
};

function ContextLines({ ctx }) {
  const lines = describeHelperContext(ctx);
  if (!lines.length) return <div className="helper-ctx-line">Nothing about the screen is sent.</div>;
  return lines.map((l) => (
    <div key={l.label} className="helper-ctx-line"><span className="helper-ctx-label">{l.label}:</span> {l.value}</div>
  ));
}

/** The context snapshot without its clock (the problem's age), to tell a real change. */
const ctxKey = (ctx) => JSON.stringify(ctx, (k, v) => (k === 'ageSeconds' ? undefined : v));

function InfoBox({ box, onRetry, onNewChat, retryDisabled = false, guideLang = null }) {
  if (!box) return null;
  const info = box.kind === 'unavailable' || box.kind === 'cap';
  const resets = box.kind === 'cap' ? fmtLocalTime(box.resetsAt) : null;
  return (
    <div className={`helper-box ${info ? 'helper-box--info' : 'helper-box--error'}`} role={info ? 'status' : 'alert'} data-testid="helper-box" data-kind={box.kind}>
      <span aria-hidden="true">{info ? 'ⓘ' : '⚠'}</span>{' '}
      {box.text}{resets ? ` It resets at ${resets}.` : ''}
      {box.kind === 'cap' && (
        <> <a href={guideUrl('README', null, guideLang)} target="_blank" rel="noopener noreferrer" className="helper-link">Open the user guide ↗</a></>
      )}
      {box.retry && onRetry && (
        <button type="button" className="helper-btn helper-btn--small" onClick={onRetry} title="Ask the last question again" disabled={retryDisabled} data-testid="helper-retry">Retry</button>
      )}
      {box.kind === 'invalid' && onNewChat && (
        <button type="button" className="helper-btn helper-btn--small" onClick={onNewChat}>↺ New chat</button>
      )}
    </div>
  );
}

function Feedback({ msg, onRate, onComment }) {
  const [comment, setComment] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = () => {
    try {
      const p = navigator.clipboard?.writeText(msg.text);
      if (p && typeof p.then === 'function') p.then(() => setCopied(true), () => { /* not copied */ });
    } catch { /* no clipboard */ }
  };
  return (
    <div className="helper-feedback">
      <div className="helper-feedback-row">
        <button type="button" className={`helper-icon-btn${msg.rating === 'UP' ? ' helper-icon-btn--on' : ''}`}
          onClick={() => onRate(msg, 'UP')} title="Helpful answer" aria-label="Helpful answer" aria-pressed={msg.rating === 'UP'}
          data-testid="helper-thumb-up">👍</button>
        <button type="button" className={`helper-icon-btn${msg.rating === 'DOWN' ? ' helper-icon-btn--on' : ''}`}
          onClick={() => onRate(msg, 'DOWN')} title="Not helpful — tell us what was wrong (optional)" aria-label="Not helpful"
          aria-pressed={msg.rating === 'DOWN'} data-testid="helper-thumb-down">👎</button>
        <button type="button" className="helper-icon-btn helper-copy" title="Copy the answer"
          onClick={copy} data-testid="helper-copy">⧉ Copy</button>
        {copied && <span className="helper-muted" role="status" data-testid="helper-copied">Copied</span>}
        {msg.feedbackSent && <span className="helper-muted">Thanks!</span>}
      </div>
      {msg.commentOpen && (
        <div className="helper-feedback-comment">
          <input type="text" className="helper-input-line" placeholder="What was wrong?" value={comment} maxLength={FEEDBACK_COMMENT_MAX}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onComment(msg, comment); } }}
            data-testid="helper-feedback-comment" />
          <button type="button" className="helper-btn helper-btn--small" onClick={() => onComment(msg, comment)}>Send</button>
          <button type="button" className="helper-btn helper-btn--small helper-btn--ghost" onClick={() => onComment(msg, '')}>Skip</button>
        </div>
      )}
    </div>
  );
}

/**
 * @param {Object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {string} props.activeTab
 * @param {Object|null} props.status GET /api/helper/status (null while loading / unknown)
 * @param {() => void} props.onStatusRefresh
 * @param {{text: string, seq: number}|null} props.prefill an "Ask helper" pre-fill
 * @param {(action: Object) => Promise<{ok: boolean, text?: string, mark?: string}>} [props.onShowAction]
 *   applies a whitelisted show action (helper/showActions.js NAVIGATING) on the app's screens
 */
export default function HelperPanel({ open, onClose, activeTab, status, onStatusRefresh, prefill, onShowAction }) {
  const [conv, setConv] = useState(() => loadConversation(storage()));
  const [input, setInput] = useState('');
  const [share, setShare] = useState(true);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState(null);           // a failure of the last question / a short block
  const [busyUntil, setBusyUntil] = useState(0);
  // which trigger asked "Clear this chat?": null | 'head' | 'long' | 'block:<message id>'; only that spot shows it
  const [confirmClear, setConfirmClear] = useState(null);
  const headNewChatRef = useRef(null);
  const longNewChatRef = useRef(null);
  const [width, setWidth] = useState(readWidth);
  const [atBottom, setAtBottom] = useState(true);
  const [announce, setAnnounce] = useState('');
  const abortRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const messages = conv.messages;

  // ---- an answer still streaming when the panel goes away is stopped ----
  useEffect(() => () => abortRef.current?.abort(), []);

  // ---- persistence (debounced: not on every streamed token) ----
  useEffect(() => {
    const id = setTimeout(() => saveConversation(storage(), conv), 400);
    return () => clearTimeout(id);
  }, [conv]);

  // ---- push mode: the page shrinks by the drawer width on wide screens ----
  useEffect(() => {
    if (!open) return undefined;
    const apply = () => {
      document.body.style.paddingRight = window.innerWidth >= PUSH_FROM ? `${width}px` : '';
      // charts listen to window resize; their containers just changed width
    };
    apply();
    window.dispatchEvent(new Event('resize'));
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      document.body.style.paddingRight = '';
      window.dispatchEvent(new Event('resize'));
    };
  }, [open, width]);

  // ---- focus: the input on open ----
  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  // ---- an "Ask helper" pre-fill (never sent by itself) ----
  useEffect(() => {
    if (!prefill?.text) return;
    setInput(prefill.text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [prefill]);

  // ---- a short "busy" block re-enables by itself ----
  useEffect(() => {
    if (!busyUntil) return undefined;
    const id = setTimeout(() => setBusyUntil(0), Math.max(0, busyUntil - Date.now()));
    return () => clearTimeout(id);
  }, [busyUntil]);

  // ---- auto-scroll only when the user is at the bottom ----
  useEffect(() => {
    const el = listRef.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  }, [messages, box, atBottom]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };

  const update = useCallback((id, patch) => {
    setConv((c) => ({ ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)) }));
  }, []);

  const sBlock = statusBlock(status);
  const lengthState = chatLengthState(messages);
  const blocked = !!sBlock || lengthState === 'full' || Date.now() < busyUntil;

  const send = useCallback(async (raw, { baseMessages = null, agentGrant = null } = {}) => {
    const question = String(raw ?? '').trim();
    if (!question || abortRef.current) return;
    const base = baseMessages ?? conv.messages;
    if (chatLengthState(base) === 'full') return;
    const ctx = buildHelperContext({ share });
    const history = historyForRequest(base);
    const user = { id: msgId(), role: 'user', text: question.slice(0, QUESTION_MAX_CHARS), context: ctx, at: Date.now() };
    rememberQuestionLanguage(user.text);
    const answer = { id: msgId(), role: 'assistant', text: '', status: 'pending', requestId: null, blocks: [] };
    const { conversationId } = conv;
    setConv((c) => ({ ...c, messages: [...base, user, answer] }));
    setInput('');
    setBox(null);
    setAtBottom(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    try {
      const r = await askHelper({
        question: user.text, history, context: ctx, conversationId, agentGrant, signal: ctrl.signal,
        onStart: (d) => update(answer.id, { requestId: d.requestId ?? null }),
        onDelta: (t, all) => update(answer.id, (m) => ({ text: all, status: 'streaming', blocks: appendTextBlock(m.blocks, t) })),
        // agent blocks (assistant stage 2): upsert by blockId, kept in stream order
        onBlock: (ev) => update(answer.id, (m) => ({ blocks: upsertBlock(m.blocks, ev), status: 'streaming' })),
      });
      if (r.outcome === 'done') {
        const stop = r.done?.stopReason;
        const refusal = stop === 'REFUSAL';
        const text = refusal ? REFUSAL_TEXT : r.text;
        update(answer.id, {
          text, status: refusal ? 'refusal' : 'done', truncated: stop === 'MAX_TOKENS',
          requestId: r.done?.requestId ?? undefined,
          agent: r.done?.agent && typeof r.done.agent === 'object' ? r.done.agent : undefined,
        });
        setAnnounce(text);
        if (!refusal && text) {
          loadGuideIndex()
            .then((idx) => update(answer.id, { citations: findCitations(text, idx) }))
            .catch(() => { /* no citations */ });
        }
        if (status?.dailyCap) onStatusRefresh?.();
      } else if (r.outcome === 'error') {
        update(answer.id, (m) => ({ text: r.text, status: 'error', errorText: helperStreamErrorText(r.error), blocks: stopRunningSteps(m.blocks) }));
      } else if (r.outcome === 'aborted') {
        update(answer.id, (m) => ({ text: r.text, status: 'stopped', blocks: stopRunningSteps(m.blocks) }));
      } else {
        update(answer.id, (m) => ({ text: r.text, status: 'interrupted', blocks: stopRunningSteps(m.blocks, 'INTERRUPTED') }));
      }
    } catch (err) {
      const st = helperErrorState(err);
      // nothing was answered: no empty answer stays in the chat, the box below the question says why
      // (an answer that already shows cards stays: its buttons keep working)
      setConv((c) => ({ ...c, messages: c.messages.filter((m) => m.id !== answer.id || hasAgentBlocks(m.blocks)) }));
      setBox(st);
      if (st?.kind === 'busy') setBusyUntil(Date.now() + BUSY_RETRY_MS);
      if (st?.kind === 'cap' || st?.kind === 'unavailable') onStatusRefresh?.();
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }, [conv, share, update, status, onStatusRefresh]);

  const stop = () => abortRef.current?.abort();

  /** Retry: drop the failed question and its answer, ask it again. */
  const retry = () => {
    const list = conv.messages;
    let i = list.length - 1;
    while (i >= 0 && list[i].role !== 'user') i--;
    if (i < 0) return;
    const q = list[i].text;
    send(q, { baseMessages: list.slice(0, i) });
  };

  const newChat = () => {
    abortRef.current?.abort();
    deleteChatDrafts(conv.conversationId); // the chat's unsaved drafts go with it (best effort)
    clearConversation(storage());
    setConv(emptyConversation());
    setBox(null);
    setConfirmClear(null);
    setShare(true);
    setInput('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const askNewChat = (where) => {
    if (messages.length <= 2) newChat();
    else setConfirmClear(where);
  };

  const cancelClear = () => {
    const where = confirmClear;
    setConfirmClear(null);
    // focus goes back to the trigger that asked (a message's button: the input)
    const back = where === 'head' ? headNewChatRef : where === 'long' ? longNewChatRef : inputRef;
    requestAnimationFrame(() => back.current?.focus());
  };

  const rate = (msg, rating) => {
    if (msg.rating === rating) {
      update(msg.id, { rating: null, commentOpen: false, feedbackSent: false });
      return;
    }
    if (rating === 'DOWN') {
      update(msg.id, { rating, commentOpen: true, feedbackSent: false });
      return;
    }
    update(msg.id, { rating, commentOpen: false });
    submitFeedback(msg, rating, '');
  };

  const questionOf = (msg) => {
    const i = conv.messages.findIndex((m) => m.id === msg.id);
    for (let j = i - 1; j >= 0; j--) if (conv.messages[j].role === 'user') return conv.messages[j].text;
    return '';
  };

  // the guide link of a limit box opens in the language of the last question (guide_translation T1)
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const lastGuideLang = lastUser ? guideLangForQuestion(lastUser.text, status) : null;

  const submitFeedback =(msg, rating, comment) => {
    sendHelperFeedback({
      requestId: msg.requestId ?? null,
      conversationId: conv.conversationId,
      rating,
      question: questionOf(msg),
      answer: String(msg.text || '').slice(0, FEEDBACK_ANSWER_MAX),
      comment: comment ? comment.slice(0, FEEDBACK_COMMENT_MAX) : null,
    })
      .then(() => update(msg.id, { feedbackSent: true }))
      .catch(() => { /* feedback is best effort */ });
  };

  const sendComment = (msg, comment) => {
    update(msg.id, { commentOpen: false });
    submitFeedback(msg, 'DOWN', comment.trim());
  };

  // ---- agent blocks (assistant stage 2): the buttons' handlers, per answer ----
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });
  /** A whitelisted action's click. → {ok, text?} (a failure shows under the button). */
  const runAction = async (msg, action) => {
    if (action.type === 'RUN_ONE_MORE') {
      // owner Q4: a 4th variant only by this click - a new question carrying the one-use grant
      if (abortRef.current) return { ok: false, text: 'Wait until the current answer ends.' };
      sendRef.current(RUN_ONE_MORE_QUESTION, { agentGrant: action.payload.grantId });
      return { ok: true };
    }
    if (!NAVIGATING.includes(action.type) || !onShowAction) return { ok: false, text: 'This button does not work on this screen.' };
    const r = await onShowAction(action);
    if (r?.ok && r.mark && action.type === 'OPEN_RUN') {
      update(msg.id, (m) => ({ marks: { ...(m.marks || {}), [action.payload.runId]: r.mark } }));
    }
    if (r?.ok && window.innerWidth < SHEET_BELOW) onClose(); // the sheet covers the screen it opened
    return r || { ok: true };
  };
  const ctxFor = (msg) => ({
    onAction: (action) => runAction(msg, action),
    onNewChat: () => askNewChat(`block:${msg.id}`),
    newChatConfirm: confirmClear === `block:${msg.id}` ? { onClear: newChat, onCancel: cancelClear } : null,
    askBusy: busy,
    guideLang: guideLangForQuestion(questionOf(msg), status),
    onBlockData: (id, blockId, data) => update(id, (m) => ({
      blocks: (m.blocks || []).map((b) => (b.id === blockId && b.type !== 'text' ? { ...b, data } : b)),
    })),
  });
  const runsInChat = chatRunCount(messages);
  const toolsRunning = busy && (() => {
    const last = messages[messages.length - 1];
    return hasAgentBlocks(last?.blocks);
  })();

  // ---- resize by dragging the left edge ----
  const startResize = (e) => {
    e.preventDefault();
    const move = (ev) => {
      const w = Math.round(Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, window.innerWidth - ev.clientX)));
      setWidth(w);
    };
    const up = (ev) => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      writeWidth(Math.round(Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, window.innerWidth - ev.clientX))));
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const onResizeKey = (e) => {
    const step = e.shiftKey ? WIDTH_KEY_STEP * 3 : WIDTH_KEY_STEP;
    let w = null;
    if (e.key === 'ArrowLeft') w = width + step;      // the handle is on the left edge: left = wider
    else if (e.key === 'ArrowRight') w = width - step;
    else if (e.key === 'Home') w = WIDTH_MIN;
    else if (e.key === 'End') w = WIDTH_MAX;
    if (w == null) return;
    e.preventDefault();
    const next = Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, w));
    setWidth(next);
    writeWidth(next);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault(); // the app's escape stack ignores a handled Escape
      if (confirmClear) cancelClear();
      else onClose();
    }
  };

  const onInputKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      if (!busy && !blocked) send(input);
    }
  };

  // auto-grow 1..6 lines
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.style.height = `${Math.min(el.scrollHeight, line * 6 + 12)}px`;
  }, [input, open]);

  // The snapshot shown under "Screen info shared" is the one the next question will carry. While the
  // panel is open it follows the screen: store changes (tab, last problem, warnings) at once, the
  // form fields (read by the tabs' getters on demand) every CTX_REFRESH_MS.
  const [ctxNow, setCtxNow] = useState(() => buildHelperContext({ share }));
  const ctxKeyRef = useRef(ctxKey(ctxNow));
  const refreshCtx = useCallback(() => {
    const c = buildHelperContext({ share });
    const k = ctxKey(c);
    if (k === ctxKeyRef.current) return;
    ctxKeyRef.current = k;
    setCtxNow(c);
  }, [share]);
  useEffect(() => {
    if (!open) return undefined;
    refreshCtx();
    const unsubscribe = subscribeHelperContext(refreshCtx);
    const id = setInterval(refreshCtx, CTX_REFRESH_MS);
    return () => { unsubscribe(); clearInterval(id); };
  }, [open, refreshCtx, activeTab, messages.length]);
  const starters = startersFor(activeTab);
  const empty = messages.length === 0;
  const inputDisabled = busy || blocked;
  const tooLong = input.length > QUESTION_MAX_CHARS;
  const lastId = messages.length ? messages[messages.length - 1].id : null;
  const showNewTextPill = !atBottom && busy;

  return (
    <aside
      ref={panelRef}
      className={`helper-panel${open ? ' helper-panel--open' : ''}`}
      style={{ '--helper-width': `${width}px` }}
      role="complementary"
      aria-label="Helper"
      hidden={!open}
      onKeyDown={onKeyDown}
      data-testid="helper-panel"
    >
      <div
        className="helper-resize"
        onMouseDown={startResize}
        onKeyDown={onResizeKey}
        title="Drag to make the helper wider or narrower (or focus it and use the arrow keys)"
        role="separator"
        aria-orientation="vertical"
        aria-label="Helper width"
        aria-valuenow={width}
        aria-valuemin={WIDTH_MIN}
        aria-valuemax={WIDTH_MAX}
        tabIndex={0}
        data-testid="helper-resize"
      />
      <div className="helper-head">
        <h2 className="helper-title">Helper</h2>
        <div className="helper-head-actions">
          {confirmClear === 'head' ? (
            <ClearConfirm onClear={newChat} onCancel={cancelClear} where="head" />
          ) : (
            <button ref={headNewChatRef} type="button" className={`helper-btn helper-btn--ghost${lengthState === 'full' ? ' helper-btn--highlight' : ''}`}
              onClick={() => askNewChat('head')} title="Start a new chat. The current one is cleared." data-testid="helper-new-chat">↺ New chat</button>
          )}
          <button type="button" className="helper-btn helper-btn--ghost helper-close" onClick={onClose}
            title="Close the helper (Esc). The chat is kept." aria-label="Close the helper" data-testid="helper-close">✕</button>
        </div>
      </div>
      <p className="helper-notice">AI answers from the user guide and from runs it makes — they can be wrong. Not investment advice.</p>

      <div className="helper-list" ref={listRef} onScroll={onScroll} data-testid="helper-list">
        {empty && (
          <div className="helper-empty">
            <p>Ask how to do something, what a word means, or let the Helper run a backtest or sketch a strategy for you.</p>
            {!sBlock && (
              <>
                <p className="helper-muted">Try on {TAB_LABELS[activeTab] || 'this screen'}:</p>
                <div className="helper-starters">
                  {starters.map((q) => (
                    <button key={q} type="button" className="helper-chip" title="Ask this question"
                      onClick={() => send(q)} disabled={inputDisabled} data-testid="helper-starter">{q}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {messages.filter((m) => !(m.role === 'assistant' && m.status === 'failed' && !m.text)).map((m) => (m.role === 'user' ? (
          <div key={m.id} className="helper-msg helper-msg--user" data-testid="helper-msg-user">
            <div className="helper-bubble">{m.text}</div>
            <details className="helper-msg-ctx">
              <summary title="What the helper saw about the screen when you asked this">ⓘ context</summary>
              <div className="helper-ctx-body">{m.context ? <ContextLines ctx={m.context} /> : 'Screen info was not shared.'}</div>
            </details>
          </div>
        ) : (
          <div key={m.id} className="helper-msg helper-msg--assistant" data-testid="helper-msg-assistant" data-status={m.status}>
            <div className="helper-who">Helper</div>
            {m.status === 'pending' && <div className="helper-thinking" data-testid="helper-thinking"><span className="helper-dots" aria-hidden="true">● ● ●</span> thinking…</div>}
            {hasAgentBlocks(m.blocks) && <HelperBlocks msg={m} ctx={ctxFor(m)} />}
            {m.text && !hasAgentBlocks(m.blocks) && (
              <div className={m.status === 'streaming' ? 'helper-streaming' : ''}>
                <HelperMarkdown text={m.text} compact linkHref={answerHref} linksInNewTab />
              </div>
            )}
            {m.status === 'streaming' && !(hasAgentBlocks(m.blocks) && !m.text) && (
              <>
                <span className="helper-caret" aria-hidden="true">▌</span>
                <div className="helper-thinking" data-testid="helper-writing"><span className="helper-dots" aria-hidden="true">● ● ●</span> writing…</div>
              </>
            )}
            {m.status === 'stopped' && <div className="helper-muted">(stopped)</div>}
            {m.truncated && <div className="helper-muted">(the answer reached its length limit — ask a narrower question for the rest)</div>}
            {m.status === 'interrupted' && (
              <div className="helper-box helper-box--error" role="alert">
                ⚠ The answer was cut off.
                {m.id === lastId && <button type="button" className="helper-btn helper-btn--small" onClick={retry} title={m.agent?.runIds?.length || hasAgentBlocks(m.blocks) ? 'Ask the last question again. Runs it makes are counted again.' : 'Ask the last question again'} disabled={busy || blocked}>Retry</button>}
              </div>
            )}
            {m.status === 'error' && (
              <div className="helper-box helper-box--error" role="alert">
                ⚠ {m.errorText}
                {m.id === lastId && <button type="button" className="helper-btn helper-btn--small" onClick={retry} title={m.agent?.runIds?.length || hasAgentBlocks(m.blocks) ? 'Ask the last question again. Runs it makes are counted again.' : 'Ask the last question again'} disabled={busy || blocked}>Retry</button>}
              </div>
            )}
            {(m.status === 'done' || m.status === 'refusal') && (
              <>
                {m.citations?.length > 0 && (
                  <div className="helper-citations">
                    {m.citations.map((c) => (
                      <a key={`${c.file}#${c.anchor}`} className="helper-link helper-citation"
                        href={guideUrl(c.file, c.anchor, guideLangForQuestion(questionOf(m), status))}
                        target="_blank" rel="noopener noreferrer" title="Open this section of the user guide in a new tab"
                        data-testid="helper-citation">
                        📖 Guide: {c.fileTitle} › {c.heading} ↗
                      </a>
                    ))}
                  </div>
                )}
                <Feedback msg={m} onRate={rate} onComment={sendComment} />
              </>
            )}
          </div>
        )))}
        {sBlock && <InfoBox box={sBlock} guideLang={lastGuideLang} />}
        {box && !(sBlock && sBlock.kind === box.kind) && (
          <InfoBox box={box} onRetry={retry} onNewChat={newChat} retryDisabled={busy || blocked} guideLang={lastGuideLang} />
        )}
      </div>
      {showNewTextPill && (
        <button type="button" className="helper-pill" title="Scroll to the end of the answer"
          onClick={() => { setAtBottom(true); }}>↓ New text</button>
      )}
      <div className="sr-only" aria-live="polite">{announce}</div>

      <div className="helper-foot">
        {lengthState !== 'ok' && (
          <LongChatNote lengthState={lengthState} questionLimit={QUESTION_LIMIT} confirming={confirmClear === 'long'}
            onAsk={() => askNewChat('long')} onClear={newChat} onCancel={cancelClear} buttonRef={longNewChatRef} />
        )}
        {runsInChat >= CHAT_RUNS_SHOW_FROM && (
          <div className="helper-muted helper-long" title={`The Helper runs at most ${CHAT_RUN_LIMIT} backtests per chat`} data-testid="helper-chat-runs">
            Runs in this chat: {runsInChat} of {CHAT_RUN_LIMIT}
          </div>
        )}
        <details className="helper-ctx" open={ctxOpen} onToggle={(e) => setCtxOpen(e.currentTarget.open)}>
          <summary title="What the helper sees about this screen. It is sent with your question." data-testid="helper-ctx-summary">
            Screen info shared: {summarizeHelperContext(ctxNow)}
            {' '}<span className="helper-ctx-i" title="Only these fields are sent — no trade lists or saved cases.">ⓘ</span>
          </summary>
          <div className="helper-ctx-body" data-testid="helper-ctx-body">
            {share ? <ContextLines ctx={ctxNow} /> : <div className="helper-ctx-line">Only your question is sent.</div>}
            <div className="helper-ctx-line helper-muted" data-testid="helper-disclosure">
              Your question and this info go to an external AI service to write the answer; the server keeps questions in its log for 90 days.
            </div>
            <label className="helper-ctx-optout" title="Send only your question, without the screen details. Answers may be less precise.">
              <input type="checkbox" checked={!share} onChange={(e) => setShare(!e.target.checked)} data-testid="helper-no-share" />
              {' '}Don&apos;t share screen info
            </label>
          </div>
        </details>
        <div className="helper-input-row">
          <textarea
            ref={inputRef}
            className="helper-input"
            rows={1}
            placeholder={sBlock ? '' : 'Ask a question…'}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onInputKey}
            disabled={inputDisabled}
            aria-label="Your question"
            data-testid="helper-input"
          />
          {busy ? (
            <button type="button" className="helper-btn helper-btn--primary" onClick={stop}
              title={toolsRunning ? 'Stop the Helper. Finished runs keep their cards.' : 'Stop the answer. The text so far is kept.'} data-testid="helper-stop">■ Stop</button>
          ) : (
            <button type="button" className="helper-btn helper-btn--primary" onClick={() => send(input)}
              disabled={!input.trim() || blocked || tooLong} title="Send (Enter). Shift+Enter for a new line." data-testid="helper-send">Send ➤</button>
          )}
        </div>
        {input.length >= QUESTION_COUNTER_FROM && (
          <div className={`helper-counter${tooLong ? ' helper-counter--over' : ''}`}>{input.length} / {QUESTION_MAX_CHARS}</div>
        )}
      </div>
    </aside>
  );
}
