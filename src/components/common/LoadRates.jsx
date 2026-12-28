import { useEffect, useRef, useState } from 'react';
import { fetchRates, loadRates } from '../../api/ratesApi';
import { createRateLoad, INITIAL_RATE_LOAD, missingRatesOf } from './rateLoad';

const button = 'py-1 px-3 bg-amber-600 text-white rounded hover:bg-amber-700 disabled:bg-gray-400';

/**
 * "Load rates" under the warnings of a run that missed a rate: loads the series, stays on the page and offers
 * to run again; nothing runs again without a click. Nothing is shown when no warning is about a rate.
 * Give it a `key` per result, so that a new result starts anew.
 * @param {Object} props
 * @param {Array} props.warnings the shown warning entries (utils/warningItems.js)
 * @param {string} props.againLabel "Run again" / "Preview again"
 * @param {() => void} props.onAgain
 * @param {boolean} [props.disabled] a run is going on
 * @param {string|null} [props.note] what went wrong with the last "again"
 */
export default function LoadRates({ warnings, againLabel, onAgain, disabled = false, note = null }) {
  const [state, setState] = useState(INITIAL_RATE_LOAD);
  const flow = useRef(null);
  useEffect(() => {
    flow.current = createRateLoad({ fetchRates, loadRates }, setState);
    return () => flow.current.stop();
  }, []);
  const missing = missingRatesOf(warnings);
  if (!missing) return null;
  return <LoadRatesView state={state} againLabel={againLabel} disabled={disabled} note={note}
    onLoad={() => flow.current.load(missing)} onAgain={onAgain} />;
}

/** The states of the button: idle, loading, loaded, not published yet, failed. */
export function LoadRatesView({ state, againLabel, disabled = false, note = null, onLoad, onAgain }) {
  const { phase, text } = state;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="load-rates" data-phase={phase}>
      {text && <span className={phase === 'FAILED' ? 'text-red-700' : ''} role={phase === 'FAILED' ? 'alert' : 'status'}>{text}</span>}
      {phase === 'LOADED' && note && <span className="text-red-700" role="alert" data-testid="load-rates-note">{note}</span>}
      {(phase === 'IDLE' || phase === 'FAILED') && (
        <button type="button" className={button} onClick={onLoad} data-testid="load-rates-start">
          {phase === 'IDLE' ? 'Load rates' : 'Try again'}
        </button>
      )}
      {phase === 'LOADED' && (
        <button type="button" className={button} onClick={onAgain} disabled={disabled} data-testid="load-rates-again">{againLabel}</button>
      )}
    </div>
  );
}
