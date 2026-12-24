// src/components/channelPrep/ChannelPrepPanel.jsx
//
// What a form shows of the channel calculation in front of its run: the question, the progress card with
// Cancel (then the run itself), and what stays when nothing was run.
import { useLayoutEffect, useRef } from 'react';
import { PHASE } from './channelPrepFlow';
import { clockTime, count, findingTitle, kindText, leftText, prepPercent } from './channelPrepText';
import ChannelPrepDialog from './ChannelPrepDialog';
import '../OptimizationProgress.css';

function CancelButton({ cancelling, onCancel, autoFocus, onGone }) {
  const ref = useRef(null);
  const onGoneRef = useRef(onGone);
  useLayoutEffect(() => {
    const el = ref.current;
    const gone = onGoneRef.current;
    return () => { if (document.activeElement === el) gone(); };
  }, []);
  useLayoutEffect(() => { if (autoFocus) ref.current?.focus({ preventScroll: true }); }, [autoFocus]);
  // aria-disabled, not disabled: the focus stays here while cancelling
  return (
    <button ref={ref} type="button" onClick={onCancel} aria-disabled={cancelling || undefined}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); }}
      className={`py-2 px-4 border rounded ${cancelling ? 'text-gray-500 cursor-not-allowed' : 'text-gray-700 hover:bg-gray-100'}`}
      data-testid="channel-prep-cancel">
      {cancelling ? 'Cancelling…' : 'Cancel'}
    </button>
  );
}

/** The card alone. `onFocusLost`: it goes away while the focus is in it. */
export function ChannelPrepCard({ state, formChanged = false, onCancel, onFocusLost = () => {} }) {
  const { job, kind, phase } = state;
  const cardRef = useRef(null);
  const cancelHadFocus = useRef(false);
  const focusLostRef = useRef(onFocusLost);
  const running = phase === PHASE.RUNNING;
  const queued = job?.status === 'QUEUED';
  const pct = prepPercent(job);
  const moving = running || queued || pct === null;
  const text = kindText(kind);

  useLayoutEffect(() => {
    const el = cardRef.current;
    const lost = focusLostRef.current;
    // below the form in one column, or the focus has just moved here: bring it into view once
    if (state.confirmed || window.matchMedia('(max-width: 1023px)').matches) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
    }
    return () => { if (el.contains(document.activeElement)) lost(); };
    // once, when the card appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (!running || !cancelHadFocus.current) return;
    cancelHadFocus.current = false;
    cardRef.current?.focus({ preventScroll: true });
  }, [running]);

  return (
    <div ref={cardRef} tabIndex={-1} className="bg-white p-6 rounded-lg shadow border border-gray-300 outline-none"
      data-testid="channel-prep-card" data-phase={phase}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-lg font-bold text-gray-900">{running ? text.running : findingTitle(job)}</h2>
          {!running && job?.ticker && <span className="text-sm text-gray-500">{job.ticker}</span>}
        </div>
        {!running && (
          <CancelButton cancelling={state.cancelling} onCancel={onCancel} autoFocus={state.confirmed}
            onGone={() => { cancelHadFocus.current = true; }} />
        )}
      </div>
      <div role="progressbar" aria-label={running ? text.running : findingTitle(job)} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={moving ? undefined : pct} aria-valuetext={moving ? undefined : `${pct} %, ${leftText(job)}`}
        className="relative h-3 w-full overflow-hidden rounded-full bg-gray-200">
        {moving ? <div className="opt-progress-indeterminate" />
          : <div className="opt-progress-fill h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />}
      </div>
      {!running && !moving && (
        <p className="mt-1 text-sm text-gray-700 tabular-nums" data-testid="channel-prep-numbers">
          {count(job.done)} / {count(job.total)} bars ({pct} %) · Elapsed {clockTime(job.elapsedSeconds)} · {leftText(job)}
        </p>
      )}
      {!running && <p className="mt-1 text-sm text-gray-500">{text.then}</p>}
      {formChanged && <p className="mt-1 text-sm text-gray-700">The form has changed. This run uses the earlier numbers.</p>}
      {state.noAnswer && <p className="mt-2 text-sm text-amber-700">No answer from the server. Trying again…</p>}
      {state.cancelFailed && <p className="mt-2 text-sm text-amber-700">Cancel did not reach the server. Try again.</p>}
    </div>
  );
}

/** What stays in the card's place when nothing was run; null otherwise. */
export function ChannelPrepNotice({ state, hasPrevious = false }) {
  if (state.phase === PHASE.CANCELLED) {
    return (
      <div className="p-3 rounded bg-gray-50 border border-gray-300 text-gray-700 text-sm" data-testid="channel-prep-notice">
        {hasPrevious ? 'Cancelled. Nothing was run; the previous result is unchanged.' : 'Cancelled. Nothing was run.'}
      </div>
    );
  }
  if (state.phase !== PHASE.LOST && state.phase !== PHASE.FAILED) return null;
  return (
    <div className="form-error" data-testid="channel-prep-notice">
      {state.phase === PHASE.LOST
        ? `The calculation was lost because the server restarted. Press ${kindText(state.kind).button} again.`
        : `Channels could not be calculated${state.reason ? `: ${state.reason}` : '.'}`}
    </div>
  );
}

/**
 * @param {Object} props
 * @param {Object} props.prep useChannelPrep()
 * @param {string|null} [props.form] the signature of the form now (compared with the run's)
 * @param {boolean} [props.hasPrevious] a previous result is on screen
 * @param {() => void} props.returnFocus gives the focus back to the Run button
 * @param {() => void} [props.onConfirm] the question was answered with yes
 */
export default function ChannelPrepPanel({ prep, form = null, hasPrevious = false, returnFocus, onConfirm }) {
  const { state } = prep;
  const notice = [PHASE.CANCELLED, PHASE.LOST, PHASE.FAILED].includes(state.phase);
  return (
    <>
      <div className="sr-only" role="status" data-testid="channel-prep-status">{state.said}</div>
      {state.phase === PHASE.ASKING && (
        <ChannelPrepDialog question={state.question} kind={state.kind}
          onDecide={(yes) => { if (yes) onConfirm?.(); else returnFocus(); prep.decide(yes); }} />
      )}
      {(state.shown || notice) && (
        <div className="mb-6">
          {state.shown
            ? <ChannelPrepCard state={state} formChanged={form !== state.form} onCancel={prep.cancel} onFocusLost={returnFocus} />
            : <ChannelPrepNotice state={state} hasPrevious={hasPrevious} />}
        </div>
      )}
    </>
  );
}
