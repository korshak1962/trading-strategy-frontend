// src/components/universeScreener/FilterEditor.jsx
//
// Filter constructor (architect.md "Universe screener rev 1" §2.3, spec §9.2): name, note, start
// date of the channel detection window, detector params (the Channel Explorer's
// RecursiveParamsPanel; logPrice is hidden and always true), active flag, schedule assignments and
// the AND-ed condition rows with live captions. Client validation mirrors the server's
// FilterValidator; the server's 400 text is shown as is. "Preview" evaluates the unsaved filter
// (optionally as of a past New York date-time) without storing a run.
import { timeframeLabel } from '../../api/timeframes';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { problemReducer, withProblem } from '../common/problemError';
import { filterProblemIndex, filterProblemRest } from '../../utils/problemPath';
import RecursiveParamsPanel from '../channelExplorer/RecursiveParamsPanel';
import { MetricConditionRow, CompareConditionRow } from './ConditionRows';
import StrategyConditionRow from './StrategyConditionRow';
import RunProgress from './RunProgress';
import useSmaPreparation from './useSmaPreparation';
import RunResults from './RunResults';
import DataStatusBanner from './DataStatusBanner';
import { previewInputKey } from './useFilterData';
import {
  createFilter, updateFilter, startPreview, getPreview, toFilterRequest, RUN_TERMINAL, getStrategyMeta, cancelPreview,
  normalizeSmaPreparation, getSmaPreparation,
} from '../../api/screenerApi';
import { describeApiError } from '../../api/httpClient';
import { exchangeToday } from '../../utils/dates';
import {
  evalTfOf, validateFilter, newMetricCondition, newCompareCondition, unitMismatchHint, filterMinWidthOf, filterReadsAnyChannel,
  filterConfirmOf, filterConfirmText, withFilterConfirm, withStartConfirm,
} from './conditionFormat';
import { ChannelMinWidthContext } from '../strategyConstructor/ChannelMinWidthContext';
import { startConfirm } from '../strategyConstructor/channelConfirmUnits';
import { useIndicatorCatalog } from '../../api/indicatorCatalog';
import { listConstructed } from '../../api/constructedApi';
import { warningEntries } from '../../utils/warningItems';
import { marketWideNote } from '../../utils/rates';
import InfoTooltip from '../common/InfoTooltip';
import {
  newStrategyCondition, isStrategyCondition, strategyRuns, strategyRowCount, strategyTimeHint, STRATEGY_TEXTS,
  saveWarningMessages, prepActive,
} from './strategyConditionFormat';
import { pollUntil } from './poll';

const input = 'w-full p-2 border rounded';
const label = 'block text-sm font-medium text-gray-700 mb-1';

/**
 * @param {Object} props
 * @param {Object} props.initialDraft editor draft (fromFilterDTO / a new one)
 * @param {Object} props.detectorDefaults detector params of "Reset to defaults"
 * @param {Array<{id, name, enabled, timeFrame, portfolios}>} props.schedules download schedules
 * @param {(saved: Object, warnings: string[]) => void} props.onSaved
 * @param {() => void} props.onCancel
 * @param {(row, run, draft) => void} props.onOpenTicker → Channel Explorer
 * @param {((row, conditionIndex: number|null, previewId) => void)|null} [props.onBacktest] stage 4d:
 *   Backtest from a preview row of a filter with strategy conditions (D-S5)
 * @param {string|null} [props.busyTicker] the row whose Backtest transition is running
 * @param {React.ReactNode} [props.backtestNotice] the Backtest transition's message
 * @param {boolean} [props.visible] the editor is on screen (the tab is open): a preview may run again by itself
 * @param {(dirty: boolean) => void} [props.onDirtyChange] the draft differs from the one opened (Helper screen context)
 * @param {Object|null} [props.minWidthAtrUnit] the × ATR unit of the filter's Min Width (screener meta `minWidthUnits`,
 *   stage 4); null = an older backend: % only, no unit select
 */
/**
 * Stage 4d: each strategy condition carries the filter's strategyStatus entry of its index
 * (pinStatus), so the badge follows the row when it is moved; it is dropped when the pin changes.
 */
const withPinStatus = (d) => ({
  ...d,
  conditions: (d.conditions || []).map((c, i) => {
    if (!isStrategyCondition(c)) return c;
    const st = (d.strategyStatus || []).find((x) => x.condition === i && (x.key == null || x.key === c.strategy?.key));
    return st ? { ...c, pinStatus: st } : c;
  }),
});

export default function FilterEditor({
  initialDraft, detectorDefaults, schedules, onSaved, onCancel, onOpenTicker, onBacktest = null, busyTicker = null, backtestNotice = null,
  onDirtyChange = null, visible = true, minWidthAtrUnit = null,
}) {
  const [draft, setDraft] = useState(() => withPinStatus(initialDraft));
  // Helper access P1: tell the panel whether the draft differs from what was opened (the Helper reads the saved version)
  const [initialSig] = useState(() => JSON.stringify(withPinStatus(initialDraft)));
  useEffect(() => { onDirtyChange?.(JSON.stringify(draft) !== initialSig); }, [draft, initialSig, onDirtyChange]);
  // stage 4d: the live constructed strategies (strategy condition rows)
  const [strategies, setStrategies] = useState(null);
  const [strategiesError, setStrategiesError] = useState(null);
  const [strategiesTick, setStrategiesTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setStrategiesError(null);
    listConstructed()
      .then((l) => { if (alive) setStrategies(l); })
      .catch((e) => { if (alive) { setStrategies((prev) => prev ?? []); setStrategiesError(describeApiError(e)); } });
    return () => { alive = false; };
  }, [strategiesTick]);
  const [showParams, setShowParams] = useState(false);
  // "Change" in a value block / a server error on the Min Width: open, scroll, focus, highlight ~2 s
  const [widthFocus, setWidthFocus] = useState(0);
  const [widthFlash, setWidthFlash] = useState(false);
  const minWidthRef = useRef(null);
  const widthFocusDone = useRef(0);
  useEffect(() => {
    if (!widthFocus || widthFocusDone.current === widthFocus) return;
    const el = minWidthRef.current;
    if (!el) return; // the panel renders first; the effect runs again with showParams
    widthFocusDone.current = widthFocus;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    el.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    el.focus?.();
    setWidthFlash(true);
  }, [widthFocus, showParams]);
  useEffect(() => {
    if (!widthFlash) return undefined;
    const t = setTimeout(() => setWidthFlash(false), 2000);
    return () => clearTimeout(t);
  }, [widthFlash]);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  // Stage B3: the errors keep the backend's `{path, reason}` (the hint keys on `reason`)
  const [saveProblem, setSaveError] = useReducer(problemReducer, null);
  const saveError = saveProblem?.text ?? null;

  const [asOf, setAsOf] = useState('');
  const [previewTickers, setPreviewTickers] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewDraft, setPreviewDraft] = useState(null);
  const [previewKey, setPreviewKey] = useState(null); // what the shown preview was made of
  const [previewBusy, setPreviewBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [previewProblem, setPreviewError] = useReducer(problemReducer, null);
  const previewError = previewProblem?.text ?? null;
  const previewSeq = useRef(0);
  useEffect(() => () => { previewSeq.current += 1; }, []);

  const today = exchangeToday();
  const evalTf = evalTfOf(draft.conditions);
  const runs = strategyRuns(draft.conditions, draft.startDate);
  const maxRuns = getStrategyMeta().limits.maxRuns;
  // a row without a strategy yet reserves a run
  const usedRuns = runs.count + draft.conditions.filter((c) => isStrategyCondition(c) && !c.strategy?.key).length;
  const hasStrategy = strategyRowCount(draft.conditions) > 0;
  // A1: the SMA preparation started by a save (polled every 5 s while it runs)
  const { prep: smaPrep, finished: smaPrepFinished } = useSmaPreparation(initialDraft.smaPreparation || null, {
    enabled: hasStrategy, refreshKey: preview?.id ?? preview?.previewId ?? null, // F11: "ready" only for the preview shown then
  });
  // The catalog (meta.indicators) is a dependency: the kinds / ranges / units it validates against
  const catalog = useIndicatorCatalog();
  const validation = useMemo(() => validateFilter(draft, today, minWidthAtrUnit), [draft, today, catalog, minWidthAtrUnit]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setParam = (key, value) => setDraft((d) => ({ ...d, detectorParams: { ...d.detectorParams, [key]: value } }));
  // Confirm bars / Confirm width: null = as saved before the setting existed
  const setConfirm = (pair) => setDraft((d) => ({ ...d, detectorParams: withFilterConfirm(d.detectorParams, pair) }));
  const [savedReads] = useState(() => initialDraft.id != null && filterReadsAnyChannel(initialDraft.conditions));
  const setCondition = (i, c) => setDraft((d) => withStartConfirm({ ...d, conditions: d.conditions.map((x, j) => (j === i ? c : x)) }, savedReads));
  const removeCondition = (i) => setDraft((d) => ({ ...d, conditions: d.conditions.filter((_, j) => j !== i) }));
  const moveCondition = (i, delta) => setDraft((d) => {
    const cs = [...d.conditions];
    const j = i + delta;
    if (j < 0 || j >= cs.length) return d;
    [cs[i], cs[j]] = [cs[j], cs[i]];
    return { ...d, conditions: cs };
  });
  const addCondition = (c) => setDraft((d) => withStartConfirm({ ...d, conditions: [...d.conditions, c] }, savedReads));
  const toggleSchedule = (id) => setDraft((d) => {
    const has = d.scheduleIds.includes(id);
    return { ...d, scheduleIds: has ? d.scheduleIds.filter((x) => x !== id) : [...d.scheduleIds, id] };
  });

  const handleSave = async () => {
    setShowErrors(true);
    setSaveError(null);
    if (validation.minWidthError || validation.confirmError) setShowParams(true);
    if (!validation.ok) return;
    setSaving(true);
    try {
      const req = toFilterRequest(draft);
      const saved = draft.id != null ? await updateFilter(draft.id, req) : await createFilter(req);
      // stage 4d: the plain messages of warningItems (STRATEGY_SMA_NOT_STORED, STRATEGY_CASE_TRADE_START, …);
      // F10: while the SMA preparation is active, its "is being computed" wording replaces the SMA warning
      const entries = warningEntries(saved?.warnings, saved?.warningItems);
      let prep = normalizeSmaPreparation(saved?.smaPreparation);
      if (!prepActive(prep) && entries.some((w) => w.code === 'STRATEGY_SMA_NOT_STORED')) {
        prep = await getSmaPreparation().catch(() => null);
      }
      onSaved(saved, saveWarningMessages(entries, prep), marketWideNote(draft.conditions));
    } catch (err) {
      setSaveError(err.status === 409 && (!err.code || err.code === 'NAME_EXISTS')
        ? `A filter named "${draft.name.trim()}" already exists — choose another name.`
        : withProblem(describeApiError(err), err));
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    setShowErrors(true);
    setPreviewError(null);
    // The name is not needed for a preview; everything else is.
    const v = validateFilter({ ...draft, name: draft.name || 'preview' }, today, minWidthAtrUnit);
    if (v.minWidthError || v.confirmError) setShowParams(true);
    if (!v.ok) return;
    const seq = ++previewSeq.current;
    setPreviewBusy(true);
    setCancelling(false);
    setPreview(null);
    const snapshot = draft;
    const snapshotKey = previewInputKey(draft, asOf, previewTickers);
    try {
      const req = toFilterRequest({ ...draft, name: draft.name || 'preview' });
      const tickers = previewTickers.split(/[\s,;]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
      const started = await startPreview(req, asOf ? `${asOf}:00` : null, tickers);
      const previewId = started?.previewId;
      if (previewId == null) throw new Error('The backend did not return a preview id');
      const final = await pollUntil({
        load: () => getPreview(previewId),
        isDone: (p) => RUN_TERMINAL.has(p?.status),
        onUpdate: (p) => { if (seq === previewSeq.current) setPreview(p); },
        isCancelled: () => seq !== previewSeq.current,
      });
      if (final && seq === previewSeq.current) {
        setPreviewDraft(snapshot);
        setPreviewKey(snapshotKey);
        if (final.status === 'FAILED') setPreviewError(`Preview failed: ${final.message || 'unknown error'}`);
      }
    } catch (err) {
      if (seq === previewSeq.current) {
        setPreviewError(err.status === 409 && (err.code === 'PREVIEW_RUNNING' || (!err.code && !err.reason))
          ? `Another preview is running${runs.count > 0 ? ' (strategy previews take about 40 s)' : ''} — try again in a moment.`
          : withProblem(`Preview failed: ${describeApiError(err)}`, err));
      }
    } finally {
      if (seq === previewSeq.current) { setPreviewBusy(false); setCancelling(false); }
    }
  };

  // D-S7: stop a running preview; the pool stops starting tickers and the preview ends CANCELLED
  const handleCancelPreview = async () => {
    const id = preview?.id ?? preview?.previewId;
    if (id == null) return;
    setCancelling(true);
    try {
      await cancelPreview(id);
    } catch (e) {
      if (e.status !== 404) setPreviewError(withProblem(`Cancel failed: ${describeApiError(e)}`, e));
      setCancelling(false);
    }
  };

  const previewNote = marketWideNote((previewDraft || draft).conditions, preview?.marketConditions);
  const err = (cond) => (showErrors ? cond : []);
  const problemPath = saveProblem?.path || previewProblem?.path || null;
  // a server 400 naming the Min Width: the panel opens and the field gets focus
  useEffect(() => {
    if (/^detectorParams\.minWidth/.test(problemPath || '')) { setShowParams(true); setWidthFocus((n) => n + 1); }
    if (/^detectorParams\.confirm/.test(problemPath || '')) setShowParams(true);
  }, [problemPath]);
  const problemIndex = filterProblemIndex(problemPath);
  // ---- the filter's Min Width (stage 4, designer_channel_min_width_filters_v1 §2, §3) ----
  const minWidthServerText = /^detectorParams\.minWidth/.test(problemPath || '')
    ? (saveProblem?.path === problemPath ? saveProblem?.text : previewProblem?.text) : null;
  const minWidthFieldError = minWidthServerText || validation.minWidthError;
  const filterWidth = useMemo(() => filterMinWidthOf(draft.detectorParams, minWidthAtrUnit), [draft.detectorParams, minWidthAtrUnit]);
  const readsChannel = filterReadsAnyChannel(draft.conditions);
  const widthCtx = useMemo(() => ({
    source: 'filter', decides: true, ...filterWidth, invalid: filterWidth.invalid || !!minWidthServerText,
    focusSetting: () => { setShowParams(true); setWidthFocus((n) => n + 1); },
  }), [filterWidth, minWidthServerText]);
  const progress = preview && !RUN_TERMINAL.has(preview.status)
    ? (Number.isFinite(preview.done) && Number.isFinite(preview.total) ? ` ${preview.done}/${preview.total}` : '')
    : '';

  return (
    <div className="flex flex-col gap-6" data-testid="filter-editor">
      <div className="bg-white p-6 rounded-lg shadow">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <h2 className="text-xl font-bold">
            {draft.id != null ? `Edit filter${draft.version != null ? ` (v${draft.version})` : ''}` : 'New filter'}
          </h2>
          <div className="text-sm text-gray-600">
            Evaluated on <b>{timeframeLabel(evalTf)}</b> closes
            <span className="ml-1 text-xs text-gray-500">(the shortest timeframe of the conditions; a strategy condition always makes it Day)</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label className={label} htmlFor="sf-name">Name</label>
            <input id="sf-name" className={input} value={draft.name} maxLength={128}
              onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Rising channel, near lower line" data-testid="filter-name" />
          </div>
          <div className="md:col-span-3">
            <label className={label} htmlFor="sf-start">Channel window start</label>
            <input id="sf-start" type="date" className={input} value={draft.startDate} max={today}
              onChange={(e) => set({ startDate: e.target.value })} />
            <p className="mt-1 text-xs text-gray-500">
              Detection boundary, as the Explorer's “From”{hasStrategy ? '; also the default run-from date of strategy conditions' : ''}.
            </p>
          </div>
          <div className="md:col-span-5">
            <label className={label} htmlFor="sf-note">Note</label>
            <input id="sf-note" className={input} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
          </div>

          <div className="md:col-span-4">
            <span className={label}>Run after downloads</span>
            <div className="border rounded p-2 max-h-40 overflow-y-auto space-y-1" data-testid="filter-schedules">
              {schedules.length === 0 ? <p className="text-sm text-gray-500">No schedules.</p> : schedules.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={draft.scheduleIds.includes(s.id)} onChange={() => toggleSchedule(s.id)}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600" />
                  <span className="truncate">{s.name}</span>
                  {s.enabled === false && <span className="text-xs text-gray-400">(disabled)</span>}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">No schedule = manual runs only.</p>
          </div>
          <div className="md:col-span-8 flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })}
                className="h-4 w-4 rounded border-gray-300 text-blue-600" />
              Active (runs after the assigned downloads)
            </label>
            <div>
              <button type="button" className={`ta-params-toggle${showParams ? ' ta-params-toggle--open' : ''}`}
                onClick={() => setShowParams((v) => !v)}>
                Detector params {showParams ? '▲' : '▼'}
              </button>
              {readsChannel && (
                <span className={`ml-2 text-xs ${widthCtx.invalid ? 'text-red-600' : 'text-gray-600'}`} data-testid="filter-min-width-summary">
                  {widthCtx.invalid ? 'min width: invalid' : `min width ${filterWidth.text}`}
                  {!validation.confirmError && filterConfirmText(draft.detectorParams) && `, confirmed from ${filterConfirmText(draft.detectorParams)}`}
                </span>
              )}
              <span className="ml-2 text-xs text-gray-500">Same fields and defaults as the Channels overlay of the Indicators Chart; log price always on.</span>
            </div>
          </div>
        </div>

        {showParams && (
          <div className="mt-4">
            <RecursiveParamsPanel
              params={draft.detectorParams}
              setParam={setParam}
              onReset={() => set({ detectorParams: { ...withFilterConfirm(detectorDefaults, startConfirm()), logPrice: true } })}
              setConfirm={setConfirm}
              legacyConfirmLine={readsChannel && !filterConfirmOf(draft.detectorParams)}
              context="filter"
              allowAtr={!!minWidthAtrUnit}
              atrUnit={minWidthAtrUnit}
              minWidthError={minWidthFieldError}
              showErrors={showErrors || !!minWidthServerText}
              minWidthRef={minWidthRef}
              highlight={widthFlash}
              disabled={saving}
            />
          </div>
        )}

        <ChannelMinWidthContext.Provider value={widthCtx}>
        <h3 className="text-lg font-semibold mt-6 mb-2">Conditions <span className="text-sm font-normal text-gray-500">(all must hold)</span></h3>
        <div className="flex flex-col gap-2">
          {draft.conditions.map((c, i) => {
            const shell = {
              index: i, count: draft.conditions.length, disabled: saving,
              errors: err(validation.conditions[i] || []),
              // Stage B3: the last server error's path `conditions[i]…` outlines the row
              serverError: problemIndex === i,
              onRemove: () => removeCondition(i), onMove: (d) => moveCondition(i, d),
            };
            if (isStrategyCondition(c)) {
              return (
                <StrategyConditionRow key={i} condition={c} onChange={(x) => setCondition(i, x)} filterStart={draft.startDate}
                  strategies={strategies} strategiesError={strategiesError} onReloadStrategies={() => setStrategiesTick((n) => n + 1)}
                  today={today} smaPrep={smaPrep} smaPrepFinished={smaPrepFinished} {...shell} />
              );
            }
            return c.type === 'CHANNEL_METRIC'
              ? <MetricConditionRow key={i} condition={c} evalTf={evalTf} onChange={(x) => setCondition(i, x)} {...shell} />
              : <CompareConditionRow key={i} condition={c} evalTf={evalTf} onChange={(x) => setCondition(i, x)}
                  problemRest={problemIndex === i ? filterProblemRest(problemPath) : ''} {...shell} />;
          })}
          {draft.conditions.length === 0 && <p className="text-sm text-gray-500">No conditions yet.</p>}
        </div>
        </ChannelMinWidthContext.Provider>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => addCondition(newMetricCondition())}
            className="py-1 px-3 border rounded text-gray-700 hover:bg-gray-100 text-sm" data-testid="add-metric">
            + Channel metric
          </button>
          <button type="button" onClick={() => addCondition(newCompareCondition())}
            className="py-1 px-3 border rounded text-gray-700 hover:bg-gray-100 text-sm" data-testid="add-compare">
            + Comparison
          </button>
          <button type="button" onClick={() => addCondition(newStrategyCondition())} disabled={saving || usedRuns >= maxRuns}
            className="py-1 px-3 border rounded text-gray-700 hover:bg-gray-100 text-sm disabled:text-gray-400 disabled:hover:bg-white" data-testid="add-strategy"
            title={usedRuns >= maxRuns ? STRATEGY_TEXTS.addDisabled : STRATEGY_TEXTS.addButton}>
            + Strategy
          </button>
          {hasStrategy && (
            <span className="self-center text-xs text-gray-500" data-testid="strategy-runs-counter">
              Strategy runs: {Math.min(usedRuns, 99)} of {maxRuns}
              <InfoTooltip text={STRATEGY_TEXTS.runsInfo} editor align="left" />
            </span>
          )}
        </div>

        {showErrors && validation.general.length > 0 && (
          <ul className="mt-4 text-sm text-red-600 list-disc list-inside" data-testid="filter-errors">
            {validation.general.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        {saveError && (
          <div className="form-error mt-4" role="alert">
            {saveError}
            {unitMismatchHint(saveError, saveProblem.reason) && <div className="mt-1 text-xs font-normal" data-testid="unit-mismatch-hint">{unitMismatchHint(saveError, saveProblem.reason)}</div>}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-end gap-3 border-t pt-4">
          <button type="button" onClick={handleSave} disabled={saving}
            className="py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400" data-testid="filter-save">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={onCancel} disabled={saving} className="py-2 px-4 border rounded text-gray-700 hover:bg-gray-100">
            Cancel
          </button>
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-xs text-gray-600 mb-1" htmlFor="sf-asof" title="Evaluate as of a past moment (New York time): bars up to then, membership then, closedness at that moment">
                Preview as of (ET, optional)
              </label>
              <input id="sf-asof" type="datetime-local" className="p-2 border rounded text-sm" value={asOf}
                onChange={(e) => setAsOf(e.target.value)} data-testid="preview-asof" />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1" htmlFor="sf-ptickers" title="Evaluate only these tickers (members or not); empty = the whole universe">
                Only tickers (optional)
              </label>
              <input id="sf-ptickers" className="p-2 border rounded text-sm w-40" value={previewTickers} placeholder="e.g. SPY, QQQ"
                onChange={(e) => setPreviewTickers(e.target.value)} data-testid="preview-tickers" />
            </div>
            <button type="button" onClick={handlePreview} disabled={previewBusy}
              className="py-2 px-4 border border-blue-600 text-blue-600 rounded hover:bg-blue-50 disabled:border-gray-300 disabled:text-gray-400"
              data-testid="filter-preview">
              {previewBusy ? `Previewing…${progress}` : 'Preview'}
            </button>
          </div>
          {runs.count > 0 && (
            <p className="w-full text-right text-xs text-gray-500" data-testid="strategy-time-hint">{strategyTimeHint(runs.count)}</p>
          )}
        </div>
      </div>

      {(preview || previewError) && (
        <div className="bg-white p-6 rounded-lg shadow" data-testid="filter-preview-results">
          <h3 className="text-lg font-semibold mb-1">Preview <span className="text-sm font-normal text-gray-500">(not stored)</span></h3>
          {previewError && (
            <div className="form-error mb-3" role="alert">
              {previewError}
              {unitMismatchHint(previewError, previewProblem.reason) && <div className="mt-1 text-xs font-normal" data-testid="unit-mismatch-hint">{unitMismatchHint(previewError, previewProblem.reason)}</div>}
            </div>
          )}
          {backtestNotice}
          {preview && previewNote && (
            <div className="mb-3 p-2 rounded text-sm border bg-blue-50 border-blue-200 text-blue-800" role="status" data-testid="market-wide-note">{previewNote}</div>
          )}
          {preview && RUN_TERMINAL.has(preview.status) && preview.status !== 'FAILED' && (
            <RunResults
              run={preview}
              conditions={(previewDraft || draft).conditions}
              labels={preview.conditionLabels}
              displayLabels={preview.conditionDisplayLabels}
              evalTf={preview.evalTf || evalTfOf((previewDraft || draft).conditions)}
              onOpenTicker={(row) => onOpenTicker(row, preview, previewDraft || draft)}
              onBacktest={onBacktest && (previewDraft || draft).conditions.some(isStrategyCondition)
                ? (row, i) => onBacktest(row, i, preview.id ?? preview.previewId) : null}
              busyTicker={busyTicker}
              strategyStatus={(previewDraft || draft).strategyStatus || []}
              filterStart={(previewDraft || draft).startDate}
              detectorParams={(previewDraft || draft).detectorParams}
              smaPrep={smaPrep}
              smaPrepFinished={smaPrepFinished}
              again={{ label: 'Preview again', run: handlePreview, disabled: previewBusy }}
              renderDataStatus={(members, ratesTold) => (
                <DataStatusBanner kind="preview" id={preview.id ?? preview.previewId} members={members} ratesTold={ratesTold}
                  onRerun={handlePreview}
                  canRerun={() => visible && !saving && previewKey === previewInputKey(draft, asOf, previewTickers)} />
              )}
            />
          )}
          {preview && !RUN_TERMINAL.has(preview.status) && (
            <div className="flex flex-col gap-1">
              <p className="text-sm text-gray-500">Evaluating the universe…{progress}</p>
              <RunProgress key={preview.id ?? preview.previewId ?? 'p'} run={preview} title="Preview" testId="preview-progress"
                strategyRuns={runs.count} onCancel={handleCancelPreview} cancelling={cancelling} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
