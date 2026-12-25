// src/helper/agentBlocks.js
//
// The Helper's agent answers (screener logs/agents/architect_assistant_stage2_v1.md §5.1, designer
// designer_assistant_stage2_v1.md §0 / §1): an answer is an ordered list of blocks. The stream adds
// one SSE event `block {requestId, blockId, seq, type, data}` - an upsert: a later event with the
// same blockId replaces that block's data in place (it keeps its first position). Model text stays
// `delta` events; a delta after a non-text block opens a new text block, so a card comes before the
// text that explains it (owner O-D1). Pure functions: the panel keeps `message.blocks`.
//
// Unknown block types are skipped (as unknown SSE events always were). A known type whose body the
// UI cannot read renders the fallback line (designer §6.4): see blockIsReadable.

import { timeframeLabel } from '../api/timeframes';

export const BLOCK_TYPES = Object.freeze([
  'activity', 'runCard', 'compareCard', 'caseList', 'draftCard', 'confirm', 'notice', 'actions',
]);

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

/**
 * Upserts one `block` event into the ordered list. Unknown type / missing blockId → the list as it
 * was. An event older (lower seq) than the stored one of the same id is ignored.
 * @param {Array} blocks
 * @param {{blockId: string, seq?: number, type: string, data: any}} ev
 */
export const upsertBlock = (blocks, ev) => {
  const list = Array.isArray(blocks) ? blocks : [];
  if (!isObj(ev) || typeof ev.blockId !== 'string' || !ev.blockId || !BLOCK_TYPES.includes(ev.type)) return list;
  const next = { id: ev.blockId, type: ev.type, data: ev.data ?? null, seq: Number.isFinite(ev.seq) ? ev.seq : null };
  const i = list.findIndex((b) => b.type !== 'text' && b.id === ev.blockId);
  if (i < 0) return [...list, next];
  const old = list[i];
  if (Number.isFinite(old.seq) && Number.isFinite(next.seq) && next.seq < old.seq) return list;
  const copy = [...list];
  copy[i] = next;
  return copy;
};

/** Appends streamed model text: to the last block when it is text, else as a new text block. */
export const appendTextBlock = (blocks, delta) => {
  const list = Array.isArray(blocks) ? blocks : [];
  if (!delta) return list;
  const last = list[list.length - 1];
  if (last && last.type === 'text') {
    const copy = [...list];
    copy[copy.length - 1] = { ...last, text: `${last.text}${delta}` };
    return copy;
  }
  const n = list.filter((b) => b.type === 'text').length + 1;
  return [...list, { id: `text-${n}`, type: 'text', text: delta }];
};

/** True when the answer carries any agent block (not only text). */
export const hasAgentBlocks = (blocks) => Array.isArray(blocks) && blocks.some((b) => b.type !== 'text');

/**
 * Whether the UI can read a known block's body (version skew → the fallback line, designer §6.4).
 */
export const blockIsReadable = (block) => {
  const d = block?.data;
  if (!isObj(d)) return false;
  switch (block.type) {
    case 'activity': return Array.isArray(d.steps);
    case 'runCard': return typeof d.runId === 'string' && isObj(d.facts);
    case 'compareCard': return Array.isArray(d.rows);
    case 'caseList': return Array.isArray(d.rows);
    case 'draftCard': return d.draftId != null && typeof d.name === 'string';
    case 'confirm': return d.confirmId != null;
    case 'notice': return typeof d.kind === 'string' && typeof d.message === 'string';
    case 'actions': return Array.isArray(d.items);
    default: return false;
  }
};

/** The run id a fallback line can still offer (designer §6.4), or null. */
export const fallbackRunId = (block) => {
  const id = block?.data?.runId;
  return typeof id === 'string' && /^AR-\d{8}-\d+$/.test(id) ? id : null;
};

/**
 * After a reload: a step that was running shows "Interrupted (page reloaded)" (designer §6.5).
 * Returns the blocks with RUNNING steps marked INTERRUPTED.
 */
export const restoreBlocks = (blocks) => {
  if (!Array.isArray(blocks)) return undefined;
  return blocks.map((b) => {
    if (b?.type !== 'activity' || !Array.isArray(b.data?.steps)) return b;
    if (!b.data.steps.some((s) => s?.state === 'RUNNING')) return b;
    return { ...b, data: { ...b.data, steps: b.data.steps.map((s) => (s?.state === 'RUNNING' ? { ...s, state: 'INTERRUPTED' } : s)) } };
  });
};

/** The streamed answer ended (stop / error): steps still running become STOPPED. */
export const stopRunningSteps = (blocks, state = 'STOPPED') => {
  if (!Array.isArray(blocks)) return blocks;
  return blocks.map((b) => {
    if (b?.type !== 'activity' || !Array.isArray(b.data?.steps) || !b.data.steps.some((s) => s?.state === 'RUNNING')) return b;
    return { ...b, data: { ...b.data, steps: b.data.steps.map((s) => (s?.state === 'RUNNING' ? { ...s, state } : s)) } };
  });
};

// ---- activity steps (designer §1.2: the UI words the step, never the model) ----

const tfWord = (a) => [a?.ticker, timeframeLabel(a?.timeframe)].filter(Boolean).join(' ');
const day = (v) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : v || null);
const period = (a) => {
  const f = day(a?.from);
  const t = day(a?.to);
  if (f && t) return `${f} – ${t}`;
  if (f) return `from ${f}`;
  return null;
};
const quoted = (name) => (name ? `«${name}»` : 'the strategy');
const join = (...parts) => parts.filter(Boolean).join(' · ');

/**
 * The text of an activity step by its tool, state and arguments; an unknown tool falls back to the
 * server's plain label. → string
 */
export const stepText = (step) => {
  const a = isObj(step?.args) ? step.args : {};
  const running = step?.state === 'RUNNING';
  const run = step?.runId ? ` · ${step.runId}` : '';
  switch (step?.tool) {
    case 'find_tickers': return running ? 'Looking up tickers…' : 'Looked up tickers';
    case 'list_strategies': return running ? 'Looking up strategies…' : 'Looked up strategies';
    case 'get_strategy': return running ? `Reading ${quoted(a.strategyName)}…` : `Read ${quoted(a.strategyName)}`;
    case 'list_saved_cases':
    case 'get_saved_case': return running ? 'Reading saved cases…' : 'Read saved cases';
    case 'list_watches': return running ? 'Reading watches…' : 'Read watches';
    case 'get_constructor_catalog': return running ? 'Reading the Constructor catalog…' : 'Read the Constructor catalog';
    case 'get_run': return running ? 'Reading a Helper run…' : `Read a Helper run${run}`;
    case 'run_backtest':
    case 'rerun_cases':
      return running
        ? join(`Running backtest${a.strategyName ? ` of ${quoted(a.strategyName)}` : ''}`, tfWord(a), period(a))
        : `Backtest ${tfWord(a)}${run}`.trim();
    case 'replay_screen_backtest':
      return running ? join('Re-running your on-screen backtest', tfWord(a)) : `Re-ran your backtest${run}`;
    case 'create_draft':
    case 'update_draft':
      return running ? `Drafting ${quoted(a.draftName || a.strategyName)}…` : `Drafted ${quoted(a.draftName || a.strategyName)}`;
    case 'preview_draft':
      return running
        ? join(`Previewing draft ${quoted(a.draftName)}`, tfWord(a), period(a))
        : `Draft preview ${tfWord(a)}${run}`.trim();
    case 'propose_save': return running ? 'Preparing the save…' : 'Prepared the save for your click';
    case 'compare_runs': return running ? 'Comparing runs…' : 'Compared runs';
    case 'show': return running ? 'Preparing a button…' : 'Added a button';
    case 'offer_download': return running ? 'Checking the data…' : 'Offered a download';
    default:
      return typeof step?.label === 'string' && step.label ? step.label : 'The Helper can\'t do that yet.';
  }
};

const RUN_TOOLS = new Set(['run_backtest', 'replay_screen_backtest', 'rerun_cases', 'preview_draft']);

/** "N steps · M runs · T s" of an activity block (designer §1.2). */
export const activitySummary = (steps) => {
  const list = Array.isArray(steps) ? steps : [];
  const runs = list.filter((s) => RUN_TOOLS.has(s?.tool) && s?.state === 'DONE').length;
  const ms = list.reduce((sum, s) => sum + (Number.isFinite(s?.elapsedMs) ? s.elapsedMs : 0), 0);
  const secs = Math.max(0, Math.round(ms / 1000));
  const parts = [`${list.length} step${list.length === 1 ? '' : 's'}`];
  if (runs) parts.push(`${runs} run${runs === 1 ? '' : 's'}`);
  parts.push(`${secs} s`);
  return parts.join(' · ');
};

/** m:ss of a millisecond count. */
export const fmtClock = (ms) => {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Runs the Helper made in this chat: the run ids of the finished answers' `done.agent`. */
export const chatRunCount = (messages) => {
  const ids = new Set();
  (Array.isArray(messages) ? messages : []).forEach((m) => {
    (Array.isArray(m?.agent?.runIds) ? m.agent.runIds : []).forEach((id) => ids.add(id));
  });
  return ids.size;
};

export const CHAT_RUN_LIMIT = 30;
export const CHAT_RUNS_SHOW_FROM = 20;
