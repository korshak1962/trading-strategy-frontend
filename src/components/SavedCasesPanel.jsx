// src/components/SavedCasesPanel.jsx
//
// Collapsible "Saved cases" list at the top of the form column (screener
// TASK_saved_optimization_cases.md §3.4). Starts collapsed (owner 2026-12-10); the header count is
// fetched while collapsed. Lists the cases of the form's ticker AND timeframe by default ("Only
// <TICKER> <TF>"), loads one into the form through `onLoad`, deletes one after a confirm.
// Refresh: on mount, on a ticker / timeframe / filter change (ticker changes debounced) and whenever App's
// `casesVersion` changes (after a save in SaveCaseControl, or a delete here via `onChanged`),
// and on the header's ↻ button (cases added outside the UI).

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { deleteCase, getCase, listCases } from '../api/strategyApi';
import { fmtExchangeIntl } from '../utils/dates';
import { objectiveLabel } from '../utils/objectives';
import CreateWatchDialog from './watch/CreateWatchDialog';
import { watchBlockReason } from './watch/format';
import { casesCountSuffix, listDelayMs, savedCasesFilter } from './savedCasesFilter';
import { timeframeLabel } from '../api/timeframes';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const fmt2 = (v) => (isNum(v) && Math.abs(v) < 1e12 ? v.toFixed(2) : 'n/a');
const fmtPct = (v) => (isNum(v) ? `${v.toFixed(2)} %` : '—');
// API LocalDateTime → the calendar day as sent (no zone conversion).
const dayOf = (v) => (typeof v === 'string' ? v.substring(0, 10) : fmtExchangeIntl(v, { dateStyle: 'short' }));
// saved_at is the server's wall clock: shown as received.
const fmtSavedAt = (v) => fmtExchangeIntl(v, {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}, 'en-CA');

/**
 * @param {Object} props
 * @param {string} props.ticker the form's ticker
 * @param {string} props.timeframe the form's timeframe
 * @param {number} props.casesVersion bumped by App after every save / delete → refetch
 * @param {() => void} props.onChanged called after a delete (App bumps casesVersion)
 * @param {(caseDto: Object) => void} props.onLoad receives the StrategyCaseDTO of a loaded case
 * @param {boolean} props.disabled a run is in progress: Load / Delete are disabled
 * @param {number} props.runStarts bumped by App on every run start; a Load response that arrives
 *   after a run started while it was pending is ignored, even if that run has already finished
 * @param {() => void} [props.onOpenWatchlist] "Open Watchlist" after a watch was created
 */
const SavedCasesPanel = ({ ticker, timeframe, casesVersion, onChanged, onLoad, disabled, runStarts = 0, onOpenWatchlist }) => {
  const [expanded, setExpanded] = useState(false);
  const [onlyCurrent, setOnlyCurrent] = useState(true); // "Only <TICKER> <TF>"
  const [cases, setCases] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false); // a list response arrived → the header shows (n), (0) too
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);       // row being loaded / deleted
  const [watchCase, setWatchCase] = useState(null); // case summary the Create watch dialog is open for
  const [loaded, setLoaded] = useState(null);       // {id, name} of the case last loaded into the form (owner: show its #id)
  const requestSeq = useRef(0);                     // newest list request; older responses are dropped
  const lastTickerFilter = useRef(undefined);       // ticker of the last request (debounce only ticker edits)
  const [refreshTick, setRefreshTick] = useState(0); // bumped by the ↻ button → immediate refetch
  // Current `disabled` / `runStarts` for async code: a Load response is ignored if a run is in
  // progress when it arrives, or if a run started (and maybe already finished) while it was pending.
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const runStartsRef = useRef(runStarts);
  runStartsRef.current = runStarts;

  const filter = savedCasesFilter(onlyCurrent, ticker, timeframe);
  const tickerFilter = filter.ticker;
  const tfFilter = filter.timeframe;

  useEffect(() => {
    // Every filter / version change makes any request still in flight stale right away.
    const seq = ++requestSeq.current;
    const { request } = savedCasesFilter(onlyCurrent, tickerFilter, tfFilter);
    if (!request) {
      // "Only <TICKER> <TF>" with an empty ticker: nothing to list.
      lastTickerFilter.current = tickerFilter;
      setCases([]);
      setListLoading(false);
      return undefined;
    }
    const timer = setTimeout(async () => {
      if (seq !== requestSeq.current) return;
      lastTickerFilter.current = tickerFilter;
      setListLoading(true);
      try {
        const list = await listCases(request);
        if (seq !== requestSeq.current) return;
        setCases(Array.isArray(list) ? list : []);
        setLoadedOnce(true);
        setError(null);
      } catch (err) {
        if (seq !== requestSeq.current) return;
        setError(`Could not load saved cases: ${err.message}`);
      } finally {
        if (seq === requestSeq.current) setListLoading(false);
      }
    }, listDelayMs(lastTickerFilter.current, tickerFilter));
    return () => clearTimeout(timer);
  }, [onlyCurrent, tickerFilter, tfFilter, casesVersion, refreshTick]);

  const handleLoad = async (c) => {
    setBusyId(c.id);
    setError(null);
    const runStartsAtRequest = runStartsRef.current;
    try {
      const dto = await getCase(c.id);
      if (disabledRef.current || runStartsRef.current !== runStartsAtRequest) {
        // A run started while the case was loading: the form now holds that run's config.
        setError(`Load of "${c.name}" was ignored because a run started`);
        return;
      }
      onLoad(dto);
      setLoaded({ id: c.id, name: c.name });
    } catch (err) {
      if (err.status === 404) {
        setError(`Case "${c.name}" no longer exists`);
        onChanged();
      } else {
        setError(`Load failed: ${err.message}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete case "${c.name}"?`)) return;
    setBusyId(c.id);
    setError(null);
    try {
      await deleteCase(c.id);
    } catch (err) {
      // 404: already gone — the refresh below shows that.
      if (err.status !== 404) setError(`Delete failed: ${err.message}`);
    } finally {
      setBusyId(null);
      onChanged();
    }
  };

  return (
    <div className="mb-6 border border-gray-200 rounded">
      {/* Header: expand toggle + ↻ refresh as sibling buttons (a button may not contain a button). */}
      <div className="flex items-stretch bg-gray-50 rounded-t">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex-1 flex items-center justify-between px-3 py-2 hover:bg-gray-100 rounded-tl text-left"
          aria-expanded={expanded}
        >
          <span className="text-sm font-semibold text-gray-800">
            Saved cases{casesCountSuffix({
              listLoading, canList: !!filter.request, loadedOnce, count: cases.length,
            })}
          </span>
          <span className="text-xs text-gray-500">{expanded ? '▼' : '►'}</span>
        </button>
        <button
          type="button"
          title="Refresh"
          aria-label="Refresh saved cases"
          onClick={(e) => {
            e.stopPropagation();
            setRefreshTick((t) => t + 1);
          }}
          disabled={listLoading}
          className="px-3 text-sm text-gray-500 hover:text-blue-600 hover:bg-gray-100 rounded-tr disabled:text-gray-300 disabled:hover:bg-gray-50"
        >
          ↻
        </button>
      </div>

      {expanded && (
        <div className="p-3">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer mb-2">
            <input
              type="checkbox"
              checked={onlyCurrent}
              onChange={(e) => setOnlyCurrent(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            Only {ticker.trim() || 'this ticker'}{timeframe ? ` ${timeframeLabel(timeframe)}` : ''}
          </label>

          {loaded && (
            <p className="mb-2 text-xs text-gray-600" data-testid="loaded-case">
              Loaded: <span className="font-mono text-gray-500">#{loaded.id}</span> {loaded.name}
            </p>
          )}

          {error && (
            <div className="mb-2 p-2 rounded bg-red-50 border border-red-200 text-red-700 text-xs" role="alert">
              {error}
            </div>
          )}

          {listLoading && cases.length === 0 ? (
            <p className="text-xs text-gray-500">Loading…</p>
          ) : !filter.request ? (
            <p className="text-xs text-gray-500">Enter a ticker to list its saved cases.</p>
          ) : cases.length === 0 ? (
            <p className="text-xs text-gray-500">No saved cases{filter.label ? ` for ${filter.label}` : ''}.</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-gray-100">
              {cases.map((c) => (
                <li key={c.id} className={`py-2${loaded?.id === c.id ? ' bg-blue-50' : ''}`} title={c.note || undefined}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-gray-900 break-words">
                        {/* owner (2026-11-13): the case id, as used in reports and diagnostics */}
                        <span className="mr-1 font-mono font-normal text-xs text-gray-500" data-testid="case-id">#{c.id}</span>
                        {c.name}
                        {/* A case of a deleted strategy (a deleted constructed one, Q8, or a removed strategy
                            class replaced by a constructed template, stage 3a #2): loads with a warning, does not run */}
                        {c.runBlocked === true && (
                          <span className="ml-1 px-1 rounded bg-red-100 text-red-800 text-xs font-normal"
                            title={c.blockedReason || 'References a strategy that no longer exists: loads, does not run'}
                            data-testid="case-run-blocked-badge">
                            cannot run
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        {c.ticker} {timeframeLabel(c.timeframe)} · {dayOf(c.startDate)}..{dayOf(c.endDate)}
                        {/* null = traded from the start date (older cases, or saved without one) */}
                        {c.tradeStart ? ` · trade from ${dayOf(c.tradeStart)}` : ''}
                        {c.longOnly ? ' · long only' : ''}
                      </div>
                      <div className="text-xs text-gray-500">Saved {fmtSavedAt(c.savedAt)}</div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoad(c)}
                        disabled={disabled || busyId !== null}
                        className="py-0.5 px-2 text-xs border border-blue-600 text-blue-600 rounded hover:bg-blue-50 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-white"
                      >
                        {busyId === c.id ? '…' : 'Load'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        disabled={disabled || busyId !== null}
                        className="py-0.5 px-2 text-xs border border-red-500 text-red-600 rounded hover:bg-red-50 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-white"
                      >
                        Delete
                      </button>
                      {(() => {
                        // Signal watch (the server's timeframe rule, long-only). A hint only - the backend decides.
                        const reason = watchBlockReason(c);
                        return (
                          <button
                            type="button"
                            onClick={() => setWatchCase(c)}
                            disabled={!!reason || busyId !== null}
                            title={reason || 'Watch this case: get notified about its new signals'}
                            className="py-0.5 px-2 text-xs border border-green-600 text-green-700 rounded hover:bg-green-50 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-white"
                            data-testid="case-watch"
                          >
                            Watch
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-700 tabular-nums">
                    {c.objective && isNum(c.objectiveValue) && (
                      <span>{objectiveLabel(c.objective)} = {fmt2(c.objectiveValue)}</span>
                    )}
                    {isNum(c.longPnlPercent) && <span>Long PnL {fmtPct(c.longPnlPercent)}</span>}
                    {isNum(c.maxDrawdownPercent) && <span>Max DD {fmtPct(c.maxDrawdownPercent)}</span>}
                    {isNum(c.trades) && <span>{c.trades} trades</span>}
                    {c.hasChannelStability && (
                      <span
                        className="px-1.5 rounded bg-blue-50 text-blue-800 border border-blue-300"
                        title="Saved with a channel-stability snapshot: Load shows it in Optimize mode (no re-detection)"
                        data-testid="case-channels-badge"
                      >
                        channels
                      </span>
                    )}
                    {c.stoppedEarly && (
                      <span className="px-1.5 rounded bg-amber-100 text-amber-800 border border-amber-300">stopped early</span>
                    )}
                    {c.source === 'MANUAL' && (
                      <span className="text-gray-500">manual</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {/* The panel sits inside the Backtest <form> (under Ticker / Time Frame): the dialog, which has
          its own <form>, goes to document.body (no nested form in the DOM), and its submit event is
          stopped so it does not bubble through the React tree to the Backtest form's onSubmit (a run). */}
      {watchCase && createPortal(
        <div onSubmit={(e) => e.stopPropagation()}>
          <CreateWatchDialog
            caseInfo={watchCase}
            onClose={() => setWatchCase(null)}
            onOpenWatchlist={onOpenWatchlist}
          />
        </div>,
        document.body,
      )}
    </div>
  );
};

export default SavedCasesPanel;
