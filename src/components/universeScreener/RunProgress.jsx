// src/components/universeScreener/RunProgress.jsx
//
// Constructor stage 4d (screener logs/agents/designer_constructor_stage4d_v1.md §6): a run that is not
// finished looks alive - "Run #17 · RUNNING · 84 of 206 tickers   about 25 s left", a progress bar and,
// for a filter with strategy conditions, the time hint. QUEUED shows "Queued behind another run…"
// without a bar. A preview offers Cancel (D-S7: POST /preview/{id}/cancel; the rows done so far stay).
// "about N s left" comes from the rate since the server's startedAt (ISO-8601 with an offset since
// backend B11), else - a zone-less stamp - from the rate observed since the first poll.
import { useEffect, useRef, useState } from 'react';
import { secondsLeft, leftText, zonedMs } from './strategyConditionFormat';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {Object} props
 * @param {Object} props.run RunDTO / PreviewDTO `{status, done, total, startedAt}`
 * @param {string} props.title `Run #17` / `Preview`
 * @param {number} [props.strategyRuns] distinct strategy runs of the filter (the hint line)
 * @param {(() => void)|null} [props.onCancel] a preview's Cancel
 * @param {boolean} [props.cancelling]
 */
export default function RunProgress({ run, title, strategyRuns = 0, onCancel = null, cancelling = false, testId = 'screener-run-progress' }) {
  const [now, setNow] = useState(() => Date.now());
  const first = useRef(null); // {t0, done0} of the first observation
  const done = isNum(run?.done) ? run.done : null;
  const total = isNum(run?.total) ? run.total : null;

  useEffect(() => {
    if (first.current == null && done != null) {
      const started = zonedMs(run?.startedAt);
      first.current = started != null ? { t0: started, done0: 0, server: true } : { t0: Date.now(), done0: done, server: false };
    }
  }, [done, run?.startedAt]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const queued = run?.status === 'QUEUED';
  const sec = first.current ? secondsLeft({
    done, total, done0: first.current.done0, t0: first.current.t0, now,
    // B11: startedAt carries an offset - the rate since the server's start is good from the first ticker
    minShare: first.current.server ? 0 : 0.1,
  }) : null;
  const pct = done != null && total ? Math.min(100, Math.round((100 * done) / total)) : 0;

  return (
    <div className="flex flex-col gap-1 text-sm text-gray-600" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {title} · {run?.status || '…'}
          {done != null && total != null ? ` · ${done} of ${total} tickers` : ''}
        </span>
        <span className="flex items-center gap-2">
          {!queued && <span className="text-xs text-gray-500" data-testid="run-time-left">{leftText(sec)}</span>}
          {onCancel && (
            <button type="button" className="py-0.5 px-2 text-xs border rounded text-gray-700 hover:bg-gray-100 disabled:text-gray-400"
              onClick={onCancel} disabled={cancelling} data-testid="preview-cancel"
              title="Stop the preview: the tickers evaluated so far are shown">
              {cancelling ? 'Cancelling…' : 'Cancel'}
            </button>
          )}
        </span>
      </div>
      {queued ? (
        <p className="text-xs text-gray-500">Queued behind another run…</p>
      ) : (
        <div className="h-1.5 rounded bg-gray-200 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="h-full bg-blue-600" style={{ width: `${pct}%` }} />
        </div>
      )}
      {strategyRuns > 0 && (
        <p className="text-xs text-gray-500">
          {strategyRuns} strategy run{strategyRuns === 1 ? '' : 's'} (about {strategyRuns === 1 ? '40 s' : strategyRuns === 2 ? '1½ min' : '2 min'}).
          {onCancel ? '' : ' You can leave this page; the run continues.'}
        </p>
      )}
    </div>
  );
}
