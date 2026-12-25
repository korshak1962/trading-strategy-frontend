// src/components/helper/HelperActions.jsx
//
// The Helper's buttons (screener designer_assistant_stage2_v1.md §3, §5.4; architect §5.2): a row of
// whitelisted actions (helper/showActions.js). A navigating button shows "Opening…" until the target
// screen is ready, then its label returns; a failure is shown under the button (never as a chat
// message). Download is the user's click: it starts the Downloader job for exactly the ticker and
// timeframe on the label and follows it here. Max 4 per row, more → "More ▾".
import { useEffect, useRef, useState } from 'react';
import { actionView } from '../../helper/showActions';
import { fetchJob, startDownload } from '../../api/downloaderApi';
import { timeframeLabel } from '../../api/timeframes';

const POLL_MS = 3000;
const MAX_PER_ROW = 4;

function DownloadButton({ action, ctx }) {
  const view = actionView(action);
  const [st, setSt] = useState({ phase: 'idle', text: null });
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const what = `${action.payload.tickers.join(', ')} ${timeframeLabel(action.payload.timeFrame)}`;

  const poll = (jobId) => {
    timer.current = setTimeout(async () => {
      try {
        const job = await fetchJob(jobId);
        if (job?.status === 'RUNNING' || job?.status === 'QUEUED') { poll(jobId); return; }
        const failed = (Array.isArray(job?.items) ? job.items : []).find((t) => t?.status === 'FAILED');
        if (job?.status === 'FAILED' || failed) {
          setSt({ phase: 'failed', text: `✕ The download failed: ${failed?.error || job?.error || job?.message || 'see the Downloader'}.` });
        } else if (job?.status === 'CANCELLED') {
          setSt({ phase: 'failed', text: '✕ The download was cancelled.' });
        } else {
          setSt({ phase: 'done', text: `✓ ${what} downloaded. Ask the Helper to run it again.` });
        }
      } catch (e) {
        if (e?.status === 404) setSt({ phase: 'failed', text: '✕ The download is no longer tracked (the server restarted). Check the Downloader.' });
        else poll(jobId);
      }
    }, POLL_MS);
  };

  const click = async () => {
    if (st.phase === 'starting' || st.phase === 'running') return;
    setSt({ phase: 'starting', text: null });
    try {
      const r = await startDownload(action.payload);
      if (r?.conflict) {
        setSt({ phase: 'conflict', text: 'ⓘ A download is already running — try again when it ends.' });
        return;
      }
      setSt({ phase: 'running', text: `⟳ Downloading ${what}… you can keep working.` });
      if (r?.jobId) poll(r.jobId);
    } catch (e) {
      setSt({ phase: 'failed', text: `✕ The download failed: ${e?.message || 'unknown error'}.` });
    }
  };

  const busy = st.phase === 'starting' || st.phase === 'running';
  return (
    <span className="helper-action-wrap">
      <button type="button" className="helper-btn helper-btn--small" onClick={click} disabled={busy || st.phase === 'done'}
        title={view.title} data-testid="helper-action" data-type={action.type}>
        <span aria-hidden="true">{view.glyph}</span> {st.phase === 'starting' ? 'Starting…' : view.label}
      </button>
      {st.text && (
        <span className={`helper-action-msg${st.phase === 'failed' ? ' helper-action-msg--error' : ''}`} role="status" data-testid="helper-download-state" data-phase={st.phase}>
          {st.text}
          {st.phase !== 'done' && st.phase !== 'conflict' && ctx?.onAction && (
            <button type="button" className="helper-linkbtn" onClick={() => ctx.onAction({ actionId: 'dl', type: 'OPEN_DOWNLOADER', payload: {} })}> Open Downloader</button>
          )}
        </span>
      )}
    </span>
  );
}

function ActionButton({ action, ctx }) {
  const view = actionView(action, { name: ctx?.nameOf?.(action) });
  const [st, setSt] = useState({ busy: false, error: null });
  if (!view) return null;
  const click = async () => {
    if (st.busy || !ctx?.onAction) return;
    setSt({ busy: true, error: null });
    let r;
    try {
      r = await ctx.onAction(action);
    } catch (e) {
      r = { ok: false, text: e?.message || 'Could not open it.' };
    }
    setSt({ busy: false, error: r && r.ok === false && r.text ? r.text : null });
  };
  const busyLabel = action.type === 'RUN_ONE_MORE' ? 'Asking…' : 'Opening…';
  return (
    <span className="helper-action-wrap">
      <button type="button" className="helper-btn helper-btn--small" onClick={click}
        disabled={st.busy || (action.type === 'RUN_ONE_MORE' && ctx?.askBusy)}
        title={view.title} data-testid="helper-action" data-type={action.type}>
        {view.glyph && <span aria-hidden="true">{view.glyph} </span>}{st.busy ? busyLabel : view.label}
      </button>
      {st.error && <span className="helper-box helper-box--error helper-action-error" role="alert">{st.error}</span>}
    </span>
  );
}

/** One whitelisted action. */
export function HelperActionButton({ action, ctx }) {
  if (action.type === 'OFFER_DOWNLOAD') return <DownloadButton action={action} ctx={ctx} />;
  return <ActionButton action={action} ctx={ctx} />;
}

/** A row of whitelisted actions (max 4, the rest under "More ▾"). */
export function HelperActionRow({ actions, ctx }) {
  const [more, setMore] = useState(false);
  if (!actions?.length) return null;
  const first = actions.slice(0, MAX_PER_ROW);
  const rest = actions.slice(MAX_PER_ROW);
  return (
    <div className="helper-actions">
      {first.map((a) => <HelperActionButton key={a.actionId} action={a} ctx={ctx} />)}
      {rest.length > 0 && !more && (
        <button type="button" className="helper-btn helper-btn--small helper-btn--ghost" onClick={() => setMore(true)}>More ▾</button>
      )}
      {more && rest.map((a) => <HelperActionButton key={a.actionId} action={a} ctx={ctx} />)}
    </div>
  );
}
