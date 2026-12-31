// src/components/helper/HelperBlocks.jsx
//
// The renderer of an agent answer (screener designer_assistant_stage2_v1.md §0-§6, architect
// §5.1): the message's blocks in stream order - text (model markdown), activity (tool steps), run
// card, comparison, saved cases, draft card, save confirmation, notice, buttons. Unknown types never
// reach here (helper/agentBlocks.js skips them); a known block the UI cannot read shows the fallback
// line (§6.4). No block renders a number the model typed: cards render the server's data.
import { timeframesText, timeframeLabel } from '../../api/timeframes';
import { useEffect, useMemo, useRef, useState } from 'react';
import HelperMarkdown from './helperMarkdown';
import HelperRunCard from './HelperRunCard';
import HelperConfirm from './HelperConfirm';
import { HelperActionRow } from './HelperActions';
import { BLOCK_TYPES, activitySummary, blockIsReadable, fallbackRunId, fmtClock, stepText } from '../../helper/agentBlocks';
import { normalizeActions } from '../../helper/showActions';
import {
  COMPARE_COLUMNS, compareCell, compareRowSub, dayOf, fmtSignedPct, signalWord, toneOf,
} from '../../helper/cardFormat';
import { answerHref, guideUrl } from '../../helper/guideIndex';
import { ClearConfirm } from './HelperClearConfirm';
import { wireSettingText } from '../strategyConstructor/channelMinWidth';
import { wireConfirmText } from '../strategyConstructor/channelConfirm';

const LONG_RUN_MS = 3000;

const scrollToRun = (runId) => {
  const el = document.querySelector(`[data-testid="helper-run-card"][data-run-id="${CSS.escape(runId)}"]`);
  el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
};

// ---- activity (§1.2) ----

function StepLine({ step, now, seenAt }) {
  const text = stepText(step);
  const state = step.state;
  const started = Date.parse(step.startedAt);
  const since = Number.isFinite(started) && started <= now + 60_000 ? started : seenAt;
  const elapsed = state === 'RUNNING' ? Math.max(0, now - since) : step.elapsedMs;
  const glyph = { RUNNING: '⟳', DONE: '✓', FAILED: '✕', TIMEOUT: '✕', STOPPED: '■', INTERRUPTED: '■' }[state] || '•';
  return (
    <li className={`helper-step helper-step--${String(state || '').toLowerCase()}`} data-testid="helper-step" data-state={state}>
      <div className="helper-step-line">
        <span className="helper-step-glyph" aria-hidden="true">{glyph}</span>
        <span className="helper-step-text">
          {step.runId && state === 'DONE'
            ? <>{text.replace(` · ${step.runId}`, '')} · <button type="button" className="helper-linkbtn" onClick={() => scrollToRun(step.runId)} title="Show its card">{step.runId}</button></>
            : text}
        </span>
        {state !== 'RUNNING' && Number.isFinite(elapsed) && <span className="helper-step-time">{(elapsed / 1000).toFixed(1)} s</span>}
      </div>
      {state === 'RUNNING' && elapsed >= LONG_RUN_MS && (
        <div className="helper-step-long">
          <span className="helper-bar" aria-hidden="true"><span /></span>
          {fmtClock(elapsed)}
          {Number.isFinite(step.limitMs) && step.limitMs > 0 && (
            <span title="The Helper stops a run that takes longer than this"> · stops at {fmtClock(step.limitMs)}</span>
          )}
        </div>
      )}
      {state === 'FAILED' && step.message && <div className="helper-step-msg">{step.message}</div>}
      {state === 'TIMEOUT' && <div className="helper-step-msg">The run took too long — try a shorter period or Day.</div>}
      {state === 'STOPPED' && <div className="helper-step-msg helper-muted">Stopped by you</div>}
      {state === 'INTERRUPTED' && <div className="helper-step-msg helper-muted">Interrupted (page reloaded)</div>}
    </li>
  );
}

function ActivityBlock({ data, live }) {
  const steps = data.steps;
  const running = steps.some((s) => s?.state === 'RUNNING');
  const failed = steps.some((s) => s?.state === 'FAILED' || s?.state === 'TIMEOUT');
  const seen = useRef(new Map());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running || !live) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running, live]);
  steps.forEach((s) => { if (!seen.current.has(s.stepId)) seen.current.set(s.stepId, Date.now()); });
  const list = (
    <ul className="helper-steps">
      {steps.map((s) => <StepLine key={s.stepId} step={s} now={now} seenAt={seen.current.get(s.stepId)} />)}
    </ul>
  );
  if (live || running || failed) return <div className="helper-activity" data-testid="helper-activity">{list}</div>;
  return (
    <details className="helper-activity" data-testid="helper-activity">
      <summary title="Show what the Helper did for this answer">{activitySummary(steps)}</summary>
      {list}
    </details>
  );
}

// ---- comparison (§2.6) ----

function CompareCard({ data }) {
  const [sort, setSort] = useState(null);
  const rows = useMemo(() => {
    const list = data.rows.map((r, i) => ({ ...r, i }));
    if (!sort) return list;
    return [...list].sort((a, b) => ((a[sort] ?? -Infinity) - (b[sort] ?? -Infinity)) * -1);
  }, [data.rows, sort]);
  const d = data.data || {};
  return (
    <div className="helper-card" data-testid="helper-compare-card">
      <div className="helper-card-strip">
        <span>COMPARISON{d.ticker ? ` · ${d.ticker} ${timeframeLabel(d.timeframe)}` : ''}{d.start ? ` · ${d.start} → ${d.end || 'now'}` : ''}</span>
      </div>
      <div className="helper-card-body">
        <div className="helper-card-sub">
          {data.sameData !== false ? `All ${data.rows.length} runs of this chat on this data (in-sample)` : (data.note || 'The runs use different data; compare with care.')}
        </div>
        <div className="helper-md-table-wrap helper-compare-wrap">
          <table className="helper-md-table helper-compare">
            <thead>
              <tr>
                <th className="helper-compare-run" title="Rows in run order">Run</th>
                {COMPARE_COLUMNS.map((c) => (
                  <th key={c.key} title={c.title}>
                    <button type="button" className="helper-linkbtn" title={`${c.title}. Click to sort for reading (the order resets with the chat)`}
                      onClick={() => setSort((s) => (s === c.key ? null : c.key))}>{c.label}{sort === c.key ? ' ▼' : ''}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.runId}-${r.i}`}>
                  <td className="helper-compare-run">
                    <button type="button" className="helper-linkbtn" title={r.runId} onClick={() => scrollToRun(r.runId)}>
                      {r.runId ? `AR-…${String(r.runId).slice(-4)}` : '—'}
                    </button>
                    {r.descriptiveOnly && (
                      <span className="helper-muted" title="Fewer than 30 closed trades: describes this period only, does not prove the strategy"> · descriptive only</span>
                    )}
                    <div className="helper-muted">{compareRowSub(r)}</div>
                  </td>
                  {COMPARE_COLUMNS.map((c) => {
                    const cell = compareCell(r, c);
                    return <td key={c.key} className={cell.tone} data-col={c.key}>{cell.text}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---- saved cases (§2.7) ----

const CASES_SHOWN = 5;

function CaseList({ data, ctx }) {
  const [all, setAll] = useState(false);
  const rows = all ? data.rows : data.rows.slice(0, CASES_SHOWN);
  const more = data.rows.length - rows.length;
  return (
    <div className="helper-card" data-testid="helper-case-list">
      <div className="helper-card-strip"><span>SAVED CASES{data.ticker ? ` · ${data.ticker}` : ''}{data.timeframe ? ` ${timeframeLabel(data.timeframe)}` : ''}</span></div>
      <div className="helper-card-body">
        <div className="helper-card-sub">Stored summaries, as saved (not re-run){data.orderedBy ? ` · ordered by ${data.orderedBy}, as saved` : ''}</div>
        <div className="helper-md-table-wrap">
          <table className="helper-md-table">
            <thead><tr><th>Case</th><th>Long PnL %</th><th>Max DD %</th><th>Saved</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.caseId}>
                  <td>#{r.caseId} {r.name || r.strategyName} {timeframeLabel(r.timeframe)}</td>
                  <td className={toneOf(r.longPnlPct)}>{fmtSignedPct(r.longPnlPct)}</td>
                  <td>{fmtSignedPct(r.maxDdPct)}</td>
                  <td>{dayOf(r.savedAt) || '—'}</td>
                  <td>
                    <HelperActionRow ctx={ctx} actions={normalizeActions([{ type: 'OPEN_CASE', payload: { caseId: r.caseId } }], `case-${r.caseId}`)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {more > 0 && <button type="button" className="helper-linkbtn" onClick={() => setAll(true)}>… {more} more ▾</button>}
      </div>
    </div>
  );
}

// ---- draft card (§4.1) ----

const DRAFT_RULES_SHOWN = 4;

/**
 * Helper access P1 S3: how the buy rule came from a screener filter (`filterImport {requestedMode, mode,
 * refusedReason?, skipped?: [{condition, reason}], converted?: [{from, condition}]}`, plain texts from the server).
 */
export function FilterImportLine({ fi, filterName = null }) {
  if (!fi || typeof fi !== 'object') return null;
  const of = filterName ? ` «${filterName}»` : '';
  const copied = fi.mode === 'COPY';
  const head = copied
    ? (fi.requestedMode === 'LINK' ? `Link refused${fi.refusedReason ? `: ${fi.refusedReason}` : ''}. Buy rule copied from the filter${of}.`
      : `Buy rule copied from the filter${of}.`)
    : `Buy rule linked to the filter${of}: it follows the saved filter version.`;
  const skipped = Array.isArray(fi.skipped) ? fi.skipped : [];
  const converted = Array.isArray(fi.converted) ? fi.converted : [];
  return (
    <div className={copied && fi.requestedMode === 'LINK' ? 'helper-card-warn' : 'helper-card-sub'} data-testid="helper-draft-filter-import">
      <div>{head}</div>
      {skipped.map((s, i) => (
        <div key={`s${i}`} data-testid="helper-draft-filter-skipped">Left out: {s?.condition || '?'}{s?.reason ? ` (${s.reason})` : ''}</div>
      ))}
      {converted.map((c, i) => (
        <div key={`c${i}`} data-testid="helper-draft-filter-converted">Converted: {c?.from || '?'} → {c?.condition || '?'}</div>
      ))}
    </div>
  );
}

function DraftCard({ data, ctx }) {
  const [all, setAll] = useState(false);
  const rules = Array.isArray(data.rules) ? data.rules : [];
  const shown = all ? rules : rules.slice(0, DRAFT_RULES_SHOWN);
  const o = data.origin || {};
  const superseded = data.superseded === true;
  const latest = data.latestRevision ?? data.revision;
  const action = { actionId: `draft-${data.draftId}-r${data.revision}`, type: 'OPEN_DRAFT', payload: { draftId: data.draftId } };
  return (
    <div className={`helper-card${superseded ? ' helper-card--superseded' : ''}`} data-testid="helper-draft-card" data-draft-id={data.draftId}>
      <div className="helper-card-strip helper-card-strip--draft">
        <span title="A strategy sketched by the Helper. It is yours only when you save it.">HELPER DRAFT · not saved</span>
        <span className="helper-card-strip-right">rev {data.revision}</span>
      </div>
      <div className="helper-card-body">
        {superseded && <div className="helper-card-sub">Replaced by rev {latest} below</div>}
        <div className="helper-card-title">{data.name}</div>
        {o.templateName && <div className="helper-card-sub">From the template «{o.templateName}»</div>}
        {o.strategyName && <div className="helper-card-sub">Changes «{o.strategyName}»{o.version != null ? ` v${o.version}` : ''}</div>}
        <FilterImportLine fi={data.filterImport} filterName={o.filterName || null} />
        {data.base?.newerExists && (
          <div className="helper-card-warn">Based on v{data.base.version}; the strategy has v{data.base.currentVersion} now.</div>
        )}
        {shown.map((r, i) => <div key={i} className="helper-draft-rule">{signalWord(r.signalType)} {r.displayLabel || ''}</div>)}
        {rules.length > shown.length && (
          <button type="button" className="helper-linkbtn" onClick={() => setAll(true)}>+{rules.length - shown.length} more ▾</button>
        )}
        {/* the strategy's Min channel width, after the rules (designer_channel_min_width_v1 §10) */}
        {wireSettingText(data.channelMinWidth ?? data.definition?.channelMinWidth, data.axes ?? data.definition?.axes) && (
          <div className="helper-card-sub" data-testid="helper-draft-min-width">
            {wireSettingText(data.channelMinWidth ?? data.definition?.channelMinWidth, data.axes ?? data.definition?.axes)}
          </div>
        )}
        {wireConfirmText(data.channelConfirm ?? data.definition?.channelConfirm, data.axes ?? data.definition?.axes) && (
          <div className="helper-card-sub" data-testid="helper-draft-confirm">{wireConfirmText(data.channelConfirm ?? data.definition?.channelConfirm, data.axes ?? data.definition?.axes)}</div>
        )}
        {(data.longOnly || (Array.isArray(data.runTimeframes) && data.runTimeframes.length > 0)) && (
          <div className="helper-card-sub">
            {[data.longOnly ? 'Long only' : null, data.runTimeframes?.length ? `Runs on ${timeframesText(data.runTimeframes)}` : null].filter(Boolean).join(' · ')}
          </div>
        )}
        {data.expiresAt && <div className="helper-card-sub">Kept with this chat until {dayOf(data.expiresAt)}.</div>}
        <HelperActionRow ctx={{ ...ctx, nameOf: () => data.name }} actions={[action]} />
        {superseded && <div className="helper-muted">The button opens the latest revision (rev {latest}).</div>}
      </div>
    </div>
  );
}

// ---- notice (§5) ----

const ERROR_NOTICES = ['DRAFT_INVALID', 'TOOL_FAILED'];
const OVERFIT_ANCHOR = '35-overfitting-read-this-before-trusting-an-optimum';

function NoticeBlock({ data, ctx }) {
  const error = ERROR_NOTICES.includes(data.kind);
  const actions = normalizeActions(data.actions, `n-${data.kind}`);
  if ((data.kind === 'NO_TF_DATA' || data.kind === 'STALE_DATA') && !actions.some((a) => a.type === 'OPEN_DOWNLOADER')) {
    actions.push({ actionId: `n-${data.kind}-dl`, type: 'OPEN_DOWNLOADER', payload: {} });
  }
  return (
    <div className={`helper-box ${error ? 'helper-box--error' : 'helper-box--info'}`} role={error ? 'alert' : 'status'}
      data-testid="helper-notice" data-kind={data.kind}>
      <span aria-hidden="true">{error ? '⚠' : 'ⓘ'}</span> {data.message}
      {data.kind === 'VARIANT_BUDGET' && (
        <>
          <div>More tries on the same period fit its noise. To search parameters, use Optimize with an out-of-sample check.</div>
          <div>
            <a className="helper-link" href={guideUrl('backtest', OVERFIT_ANCHOR, ctx?.guideLang)} target="_blank" rel="noopener noreferrer">Guide: Overfitting ↗</a>
          </div>
          {actions.some((a) => a.type === 'RUN_ONE_MORE') && <div>To run another variant anyway, click <b>Run one more</b> — it is counted like the others.</div>}
        </>
      )}
      {data.kind === 'CHAT_RUN_LIMIT' && ctx?.onNewChat && (
        <div>
          {ctx.newChatConfirm ? (
            <ClearConfirm onClear={ctx.newChatConfirm.onClear} onCancel={ctx.newChatConfirm.onCancel} where="block" />
          ) : (
            <button type="button" className="helper-btn helper-btn--small" onClick={ctx.onNewChat}>↺ New chat</button>
          )}
        </div>
      )}
      <HelperActionRow actions={actions} ctx={ctx} />
    </div>
  );
}

// ---- dispatcher ----

function Fallback({ block, ctx }) {
  const runId = fallbackRunId(block);
  return (
    <div className="helper-muted" data-testid="helper-card-fallback">
      This card can&apos;t be shown in this version{runId ? ` (run ${runId})` : ''}.
      {runId && <HelperActionRow ctx={ctx} actions={normalizeActions([{ type: 'OPEN_RUN', runId }], `fb-${runId}`)} />}
    </div>
  );
}

/**
 * @param {{msg: Object, ctx: Object}} props  ctx: {onAction, onNewChat, newChatConfirm, guideLang, askBusy,
 *   onBlockData(msgId, blockId, data)}
 */
export default function HelperBlocks({ msg, ctx }) {
  const live = msg.status === 'streaming' || msg.status === 'pending';
  const marks = msg.marks || {};
  return msg.blocks.map((b) => {
    if (b.type === 'text') {
      return (
        <div key={b.id} className={live ? 'helper-streaming' : ''}>
          <HelperMarkdown text={b.text} compact linkHref={answerHref} linksInNewTab />
        </div>
      );
    }
    if (!BLOCK_TYPES.includes(b.type)) return null; // unknown: skipped (also when stored by a newer app)
    if (!blockIsReadable(b)) return <Fallback key={b.id} block={b} ctx={ctx} />;
    switch (b.type) {
      case 'activity': return <ActivityBlock key={b.id} data={b.data} live={live} />;
      case 'runCard': return <HelperRunCard key={b.id} data={b.data} mark={marks[b.data.runId] || null} ctx={ctx} />;
      case 'compareCard': return <CompareCard key={b.id} data={b.data} />;
      case 'caseList': return <CaseList key={b.id} data={b.data} ctx={ctx} />;
      case 'draftCard': return <DraftCard key={`${b.id}-${b.data.superseded ? 's' : 'c'}`} data={b.data} ctx={ctx} />;
      case 'confirm':
        return <HelperConfirm key={b.id} data={b.data} ctx={ctx} onData={(d) => ctx.onBlockData?.(msg.id, b.id, d)} />;
      case 'notice': return <NoticeBlock key={b.id} data={b.data} ctx={ctx} />;
      case 'actions': {
        const actions = normalizeActions(b.data.items, b.id);
        return actions.length ? <HelperActionRow key={b.id} actions={actions} ctx={ctx} /> : null;
      }
      default: return null;
    }
  });
}
