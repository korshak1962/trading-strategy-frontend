// src/components/downloader/RatesPanel.jsx
//
// "Rates" block of the Downloader tab: the state of the interest-rate series, Load now, the
// history load of the Russian 2Y yield (Pause / Continue) and the switch of the Russian series.
// Design: screener logs/agents/designer_yield_2y_v1.md §6; contract: architect_yield_2y_v1.md §6.4.
// The block is independent of price downloads and is not shown on a backend without rates.
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  fetchRates, loadRates, pauseRateHistory, resumeRateHistory, setRussianRates,
} from '../../api/ratesApi';
import AskHelperLink from '../helper/AskHelperLink';
import {
  createRatesFlow, INITIAL_RATES_STATE, isRateOff, rateHistory, rateStatus, rateValue, usedInText, zonedTime,
} from './ratesState';

const RUSSIAN_TOOLTIP =
  'Off: both Russian series are neither loaded nor offered on the chart. Stored values are kept.';

const SMALL_BUTTON =
  'px-2 py-0.5 rounded border border-blue-600 bg-white text-blue-600 hover:bg-blue-50 text-xs whitespace-nowrap disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-white';

function SeriesRow({ series, busy, onLoad, onPause, onResume }) {
  const status = rateStatus(series);
  const history = rateHistory(series);
  const value = rateValue(series.lastValue);
  // The stored value and check of a switched-off series are old: the whole cell is muted
  const muted = isRateOff(series) ? ' text-gray-500' : '';
  return (
    <Fragment>
      <tr className="border-t border-gray-200 align-top" data-testid={`rate-${series.code}`}>
        <td className="px-3 py-2 font-medium">{series.name}</td>
        <td className="px-3 py-2 text-gray-600">{usedInText(series.usedIn)}</td>
        <td className={`px-3 py-2 whitespace-nowrap tabular-nums${muted}`}>
          {value ? <>{value} <span className="text-gray-500">{series.lastValueDate}</span></> : '—'}
        </td>
        <td className={`px-3 py-2 whitespace-nowrap tabular-nums${muted}`}>{zonedTime(series.lastCheckAt, series.zone) || '—'}</td>
        <td className="px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${status.tone}`}>
              {status.label}
            </span>
            {status.canRetry && (
              <button
                type="button"
                className={SMALL_BUTTON}
                disabled={busy}
                aria-label={`Try again: ${series.name}`}
                onClick={() => onLoad([series.code])}
              >
                Try again
              </button>
            )}
          </div>
          {status.detail && <span className="mt-1 block text-xs text-gray-600 break-words max-w-md">{status.detail}</span>}
        </td>
      </tr>
      {history && (
        <tr>
          <td colSpan={5} className="px-3 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="h-2 w-40 rounded bg-gray-200 overflow-hidden"
                role="progressbar"
                aria-label={`History of ${series.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(history.pct)}
                aria-valuetext={history.text}
              >
                <div className={`h-full ${history.paused ? 'bg-gray-400' : 'bg-blue-600'}`} style={{ width: `${history.pct}%` }} />
              </div>
              <span className="text-xs text-gray-600 tabular-nums">{history.text}</span>
              <button
                type="button"
                className={SMALL_BUTTON}
                disabled={busy}
                aria-label={`${history.paused ? 'Continue' : 'Pause'} the history of ${series.name}`}
                onClick={() => (history.paused ? onResume : onPause)(series.code)}
              >
                {history.paused ? 'Continue' : 'Pause'}
              </button>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/** The block for a state of `createRatesFlow`, without requests of its own. */
export function RatesView({ state, onLoad, onPause, onResume, onRussian }) {
  const { phase, rates, pollError, busy, actionError, notice } = state;
  if (phase === 'UNAVAILABLE') return null;
  const sources = rates?.sources ?? [];
  const notices = [...new Set(sources.map((s) => s.notice).filter(Boolean))];

  return (
    <div className="bg-white p-6 rounded-lg shadow mt-8" data-testid="rates-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h2 className="text-xl font-bold">Rates</h2>
        <button
          type="button"
          onClick={() => onLoad(null)}
          disabled={!rates || busy}
          title="Check all series for new values"
          className="bg-blue-600 text-white py-2 px-4 rounded hover:bg-blue-700 disabled:bg-gray-400"
        >
          Load now
        </button>
      </div>
      <p className="mb-4 text-sm text-gray-600">
        One value a day, loaded automatically. Used by conditions and the Indicators Chart.
      </p>

      {actionError && <div className="form-error" role="alert">{actionError} <AskHelperLink text={actionError} source="Rates" /></div>}
      {notice && (
        <div className="mb-3 p-2 rounded bg-blue-50 border border-blue-200 text-blue-800 text-sm" role="status">{notice}</div>
      )}
      {pollError && (
        <div className="mb-3 p-2 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="status">
          Cannot read the state of the rates, retrying… ({pollError})
        </div>
      )}

      {!rates && !pollError && <p className="text-sm text-gray-500">Loading…</p>}
      {rates && (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm border border-gray-200">
              <thead className="bg-gray-100 text-gray-700">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Series</th>
                  <th className="text-left px-3 py-2 font-semibold">Used in</th>
                  <th className="text-left px-3 py-2 font-semibold">Last value</th>
                  <th className="text-left px-3 py-2 font-semibold">Last check</th>
                  <th className="text-left px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {rates.series.map((s) => (
                  <SeriesRow key={s.code} series={s} busy={busy} onLoad={onLoad} onPause={onPause} onResume={onResume} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center gap-1 text-sm text-gray-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!rates.russianEnabled}
                disabled={busy}
                onChange={(e) => onRussian(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              Load Russian rates
            </label>
            <span className="text-gray-400 cursor-help" title={RUSSIAN_TOOLTIP}>ⓘ</span>
          </div>
          {sources.length > 0 && (
            <p className="mt-2 text-xs text-gray-500">Sources: {sources.map((s) => s.name).join(' · ')}</p>
          )}
          {notices.map((n) => <p key={n} className="mt-1 text-xs text-gray-500">{n}</p>)}
        </>
      )}
    </div>
  );
}

export default function RatesPanel() {
  const [state, setState] = useState(INITIAL_RATES_STATE);
  const flow = useRef(null);

  useEffect(() => {
    const f = createRatesFlow({ fetchRates }, (patch) => setState((prev) => ({ ...prev, ...patch })));
    flow.current = f;
    f.start();
    return () => f.stop();
  }, []);

  const run = (action) => flow.current.run(action);
  return (
    <RatesView
      state={state}
      onLoad={(codes) => run(() => loadRates(codes))}
      onPause={(code) => run(() => pauseRateHistory(code))}
      onResume={(code) => run(() => resumeRateHistory(code))}
      onRussian={(enabled) => run(() => setRussianRates(enabled))}
    />
  );
}
