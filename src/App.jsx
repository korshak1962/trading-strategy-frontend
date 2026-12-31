import { timeframeCodes, timeframeLabel, useTimeframes } from './api/timeframes';
import { runProblemText, runTimeframesOf } from './utils/whereCanRun';
import useConstructedVersions from './components/strategyConstructor/useConstructedVersions';
import { useState, useEffect, useMemo, useRef, useCallback, useReducer } from 'react';
import { useFullscreen } from './hooks/useFullscreen';
import { useElementSize } from './hooks/useElementSize';
import { useHashRoute } from './hooks/useHashRoute';
import { useIndicatorSelection } from './hooks/useIndicatorSelection';
import { useRunLevels } from './hooks/useRunLevels';
import './ChartFullscreen.css';
import './ResultsTabs.css';
import Header from './components/Header';
import TabPane from './components/TabPane';
import { channelsRequestFromScreener, channelsRequestFromStrategy, levelsRequestFromStrategy, tabClickRoute } from './navigation/route';
import StrategySelector from './components/StrategySelector';
import StrategyConfig from './components/StrategyConfig';
import { withParamValue } from './utils/paramRange';
import { firstRangeProblem } from './components/strategyConstructor/runRanges';
import { withoutFixedConditionNumbers } from './components/strategyConstructor/indicatorParams';
import { PARTIAL_RANGE_TEXT, hasPartialWidthRange, paramsToRun, refusedParam } from './components/strategyConstructor/runMinWidth';
import DateRangePicker from './components/DateRangePicker';
import ReporterStyleChart from './components/ReporterStyleChart';
import StrategyResults from './components/StrategyResults';
import IndicatorPicker from './components/IndicatorPicker';
import TradesTable from './components/TradesTable';
import PerformanceMetricsTable from './components/PerformanceMetricsTable';
import TradeStatisticsTable from './components/TradeStatisticsTable';
import {
  getAvailableStrategies, getAvailableTickers, submitStrategies, formatStrategyConfig,
  startOptimization, fetchOptimizationJob, fetchCurrentOptimizationJob, fetchOptimizationResult,
  stopOptimization, fetchSignalCharts, startScreening, fetchScreeningResult, getProfileByKey, deleteProfile,
  getCase,
} from './api/strategyApi';
import SignalChartsView from './components/signals/SignalChartsView';
import { adaptSignalCharts } from './components/signals/signalPanes';
import { adaptNextTriggers, chartTriggers } from './components/nextTriggers/nextTriggersAdapter';
import OptimizationProgress from './components/OptimizationProgress';
import ChannelPrepPanel from './components/channelPrep/ChannelPrepPanel';
import { useChannelPrep, useReturnFocus } from './components/channelPrep/useChannelPrep';
import { CONFIRMED, startWithQuestion } from './components/channelPrep/channelPrepFlow';
import SaveCaseControl from './components/SaveCaseControl';
import SavedCasesPanel from './components/SavedCasesPanel';
import TickerCombobox from './components/TickerCombobox';
import IndicatorsChartTab from './components/indicatorsChart/IndicatorsChartTab';
import DownloaderPanel from './components/downloader/DownloaderPanel';
import WatchlistPanel from './components/watch/WatchlistPanel';
import WatchToasts from './components/watch/WatchToasts';
import ScreenerPanel from './components/universeScreener/ScreenerPanel';
import StrategyConstructorPanel from './components/strategyConstructor/StrategyConstructorPanel';
import { problemReducer, withProblem } from './components/common/problemError';
import { constructedErrorHint, currentVersionOf, isConstructedKey, strategyDisplayName } from './components/strategyConstructor/constructedFormat';
import useConstructedNames from './components/strategyConstructor/useConstructedNames';
import PrepareStrategiesHint from './components/universeScreener/PrepareStrategiesHint';
import { isMinimalIndicatorsError } from './components/universeScreener/prepareFlow';
import { useScreenerLatest } from './hooks/useScreenerLatest';
import { useWatchNotifications } from './hooks/useWatchNotifications';
import { getWatchBacktestConfig, markNotificationRead } from './api/watchApi';
import { describeError, fmtDay, fmtPrice, modeLabel, watchLinkNotice } from './components/watch/format';
import {
  calendarDayKey, exchangeTodayLocalDate, exchangeZoneForTicker, localDateFromIso, toLocalIsoDate, fmtBarTimestamp,
} from './utils/dates';
import { DEFAULT_OBJECTIVE, OBJECTIVES, normalizeObjective } from './utils/objectives';
import ChannelLayerControl from './components/charts/ChannelLayerControl';
import IntervalLayerControl from './components/intervals/IntervalLayerControl';
import { ruleChecklistMissing } from './utils/ruleChecklist';
import { useStrategyChannelLayer } from './hooks/useStrategyChannelLayer';
import { useOptimizeRerun } from './hooks/useOptimizeRerun';
import { useYieldIntervals } from './hooks/useYieldIntervals';
import {
  resolveChannelSources, isChannelSemanticsWarning, defaultChannelView, channelSourceKey, resultTradeChannels,
  tradeChannelsMissing,
} from './utils/channelLayer';
import { barChannelSources } from './utils/barChannels';
import { CHANNEL_VIEW } from './api/channelApi';
import StabilitySettings from './components/stability/StabilitySettings';
import ChannelStabilityView from './components/stability/ChannelStabilityView';
import {
  defaultStabilitySettings, isCoarserTimeFrame, settingsFromRequest, stabilityRequest, stabilityValidationError,
  withParamValues,
} from './components/stability/stabilityFormat';
import ScreeningSettings from './components/screening/ScreeningSettings';
import SensitivityView from './components/screening/SensitivityView';
import ProfileBanner from './components/screening/ProfileBanner';
import WarningLine from './components/common/WarningLine';
import LoadRates from './components/common/LoadRates';
import AskHelperLink from './components/helper/AskHelperLink';
import HelperPanel from './components/helper/HelperPanel';
import { useHelper } from './hooks/useHelper';
import { useHelperScreenContext } from './hooks/useHelperScreenContext';
import { recordWarnings, setHelperActiveTab } from './helper/helperContextStore';
import { getAgentDraft, getRunBacktestConfig } from './api/agentApi';
import { getConstructed } from './api/constructedApi';
import { markHelperOpen } from './helper/helperDraftEditor';
import { chartRequestOf, showErrorText } from './helper/showActions';
import { cardMarkText, compareHelperRun, differsText, resultFigures } from './helper/helperRunCompare';
import { warningEntries } from './utils/warningItems';
import {
  batchInfo, defaultScreeningSettings, effectivePlan, formGridSize, formMatchesSearchSpace, profileChips, profileKey,
  profileProvenance, provisionalClean, screeningRequest, screeningSettingsFromRequest, screeningValidationError, searchSpaceToForm,
  tunableCount, withDefaultRanges,
} from './components/screening/screeningFormat';

// .chart-toolbar bottom margin (see fullscreenChartHeight).
const CHART_TOOLBAR_MARGIN_PX = 16;

// Async optimization job (TASK_optimization_progress.md §3.3).
const POLL_MS = 1000;
const OPT_ACTIVE_STATUSES = new Set(['QUEUED', 'RUNNING']);
const OPT_TERMINAL_STATUSES = new Set(['DONE', 'FAILED', 'CANCELLED']);
const OPT_CLIENT_LOG_MAX = 2000; // client-side cap, oldest lines dropped first
const OPT_JOB_LOST_MESSAGE = 'The optimization job was lost (backend restarted?)';
const OPT_CONFLICT_NOTICE = 'An optimization is already running — showing its progress';
// Parameter screening job (screener BA-021 §3a): same slot / registry / polling as an optimize job.
const SCREENING_JOB_LOST_MESSAGE = 'The screening job was lost (the server restarted). Nothing was saved — start it again.';
const PROFILE_LOOKUP_DEBOUNCE_MS = 300;

// Appends polled log lines, de-duplicated by seq (lines arrive oldest first), capped.
const mergeLogLines = (prev, incoming) => {
  if (!incoming || incoming.length === 0) return prev;
  const lastSeq = prev.length ? prev[prev.length - 1].seq : 0;
  const fresh = incoming.filter((l) => l.seq > lastSeq);
  if (fresh.length === 0) return prev;
  const merged = prev.concat(fresh);
  return merged.length > OPT_CLIENT_LOG_MAX ? merged.slice(merged.length - OPT_CLIENT_LOG_MAX) : merged;
};

// Rewrites every param's timeframe in a selectedStrategies map to `tf`.
// The backend runs all sub-strategies on the global timeFrame (Reporter.configureMerger passes
// config.getTimeFrame() into addStrategyToMerger), so the per-param timeframe must mirror it
// rather than drift. Per-param timeframes are a future feature; until then these stay in sync.
const withTimeframe = (strategies, tf) =>
  Object.fromEntries(
    Object.entries(strategies).map(([name, params]) => [
      name,
      Object.fromEntries(
        Object.entries(params).map(([paramName, param]) => [
          paramName,
          { ...param, timeframe: tf },
        ])
      ),
    ])
  );

const App = () => {
  // Top-level tab: 'backtest' (strategy configure/run/results flow), 'channels' (channel
  // explorer), 'screener' (universe screener: filters, results, universe), 'downloader' (price
  // download + indicator recalc jobs) or 'watchlist' (signal watches). The tabs are functionally
  // independent; the Watchlist only opens a watch's run in Backtest (deep link,
  // openWatchInBacktest), the Screener opens a ticker in Channels or Backtest.
  //
  // Browser navigation (screener architect.md "Browser navigation" phase 1): the tab, the Screener
  // sub-view and the Channels request live in the URL hash / history entry (useHashRoute), so Back
  // and Forward move between them. A deliberate move pushes an entry (navigate); form typing, sort
  // and zoom never do. Backtest, Channels and Screener stay mounted once opened (TabPane), so
  // Back / Forward return to the same results without new requests.
  const { route, navigate } = useHashRoute();
  const activeTab = route.tab;
  const activeTabRef = useRef(activeTab);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  // Helper drawer (screener designer.md helper): open state, status, Ctrl+/; the tab on screen
  // stamps the problems the Helper is told about.
  const helper = useHelper();
  setHelperActiveTab(activeTab);
  // Last Screener sub-route and Channels request shown: a tab click returns to them (the URL then
  // names what is on screen instead of resetting the panel).
  const lastScreenerRoute = useRef(null);
  const lastChannelsRequest = useRef(null);
  const lastConstructorRoute = useRef(null);
  useEffect(() => {
    if (route.tab === 'screener') lastScreenerRoute.current = route.screener;
    // only the open strategy: a Helper link (?draft= / &version=) is applied once, never by a tab click
    if (route.tab === 'constructor') lastConstructorRoute.current = route.constructed ? { id: route.constructed.id ?? null } : null;
    if (route.tab === 'channels' && route.channels) lastChannelsRequest.current = route.channels;
  }, [route]);
  const changeTab = useCallback((tab) => {
    // A click on the tab already open too: the same route is no move, a filter's chart becomes the user's own
    navigate(tabClickRoute(tab, {
      screener: lastScreenerRoute.current, channels: lastChannelsRequest.current, constructed: lastConstructorRoute.current,
    }));
  }, [navigate]);
  const openWatchlistTab = useCallback(() => navigate({ tab: 'watchlist' }), [navigate]);

  // ---- Universe screener (screener architect.md "Universe screener rev 1" §2.3) ----
  // Badge "new results", polled from any tab; seen once the Screener tab is open.
  const screenerLatest = useScreenerLatest();
  const markScreenerSeen = screenerLatest.markSeen;
  useEffect(() => {
    if (activeTab === 'screener') markScreenerSeen();
  }, [activeTab, markScreenerSeen, screenerLatest.latestRunId]);
  // The kept-alive Screener reloads its list in the background: that clears the badge only while
  // the Screener is the visible tab.
  const markScreenerRunsSeen = useCallback((runs) => {
    if (activeTabRef.current === 'screener') markScreenerSeen(runs);
  }, [markScreenerSeen]);
  // Screener sub-view changes: a push, or a replace of the current entry (auto-chosen run,
  // corrected id) - the latter only while the Screener entry is still the current one.
  const changeScreenerRoute = useCallback((screener, { replace = false } = {}) => {
    if (replace && activeTabRef.current !== 'screener') return;
    navigate({ tab: 'screener', screener }, { replace });
  }, [navigate]);
  // Screener → Channels: a new history entry carrying the request; the Explorer fills its form
  // with it and detects (Back returns to the Screener as it was, Forward to the same chart).
  const openInChannels = useCallback((req) => {
    navigate({ tab: 'channels', channels: channelsRequestFromScreener(req) });
  }, [navigate]);
  // Strategy result → Indicators Chart: the channels the strategy read, with the numbers of the run.
  const openStrategyChannels = useCallback((source) => {
    navigate({ tab: 'channels', channels: channelsRequestFromStrategy(source) });
  }, [navigate]);
  // Strategy constructor: the strategy open in its editor (#/constructor?id=12).
  const changeConstructorRoute = useCallback((id, { replace = false } = {}) => {
    if (activeTabRef.current !== 'constructor') return;
    navigate({ tab: 'constructor', constructed: { id } }, { replace });
  }, [navigate]);
  // A detection started in the Explorer itself (form / A-B toggle) rewrites the current entry.
  const changeChannelsRequest = useCallback((request) => {
    if (activeTabRef.current !== 'channels') return;
    navigate({ tab: 'channels', channels: request }, { replace: true });
  }, [navigate]);

  // ---- Signal watch (screener architect.md "Signal watch — design rev 1" §6.2) ----
  // Badge + toasts: polled from any tab.
  const watchNotifications = useWatchNotifications();
  // The watch whose run the Backtest form holds (deep link): {watchId, watchName, mode,
  // initialPosition, focusBarDate, tradeStart, edited}. Its initialPosition is sent with Backtest /
  // Signals runs only (never Optimize). A ticker / timeframe change or a loaded case drops it; any
  // other form edit sets `edited` (the run may then differ from the watch: E1 holds only unedited).
  const [watchContext, setWatchContext] = useState(null);
  const [watchLinkError, setWatchLinkError] = useState(null);
  const [watchLinkBusy, setWatchLinkBusy] = useState(false);
  // Deep link to a signal of a removed strategy (watch/format.js watchLinkNotice): its message and
  // the case to open instead; null = none.
  const [watchLinkRemoved, setWatchLinkRemoved] = useState(null);
  // Deep link auto-run: set together with the form; the effect below submits once the form state
  // has rendered, through the same handleSubmit as a manual run.
  const pendingAutoRun = useRef(false);
  const [autoRunTick, setAutoRunTick] = useState(0);
  // Helper link banner above the Backtest form (designer_assistant_stage2_v1.md §3.3): {kind: 'run',
  // runId, createdAt, differs, text, atRunStarts} | {kind: 'case' | 'error', text}; null = none.
  const [helperBanner, setHelperBanner] = useState(null);
  // The Helper run being re-opened: {runId, createdAt, expected, resolve, started} until its auto-run ends.
  const helperRunPending = useRef(null);
  useTimeframes(); // known before the app opens (TimeframesGate)
  const markWatchEdited = () => setWatchContext((c) => (c && !c.edited ? { ...c, edited: true } : c));

  // State for available strategies
  const [availableStrategies, setAvailableStrategies] = useState([]);
  const [availableTickers, setAvailableTickers] = useState([]);
  
  // State for selected strategies
  const [selectedStrategies, setSelectedStrategies] = useState({});
  
  // State for ticker and timeframe
  const [ticker, setTicker] = useState('SPY');
  const [timeFrame, setTimeFrame] = useState('DAY');
  // Long-only evaluation: backend skips the short leg entirely. Sent with both
  // backtest and optimize requests via formatStrategyConfig.
  const [longOnly, setLongOnly] = useState(false);
  // Optimization objective (OptimizationObjective name), sent as objectiveFunction with Optimize
  // requests only. Restored from a loaded case and from a reattached job.
  const [objective, setObjective] = useState(DEFAULT_OBJECTIVE);
  const selectedObjective = OBJECTIVES.find((o) => o.value === objective);

  // ---- Parameter stability by channel (screener TASK_channel_param_stability.md, architect.md §6) ----
  // Optimize-form section {enabled, channelTimeFrame, params}; sent as channelStability with Optimize
  // requests only, and only when enabled. Restored from a reattached job and from a loaded case.
  const [stabilitySettings, setStabilitySettings] = useState(() => defaultStabilitySettings('DAY'));
  // A loaded case's stored stability block {stability, config, name, savedAt}: shown in Optimize mode
  // while no live result is on screen (the detector is not called). Cleared on a ticker / timeframe
  // change, another case and any new optimization run.
  const [storedStability, setStoredStability] = useState(null);
  // The request of the optimization job whose result is on screen (for the per-level Backtests and
  // Apply params of the Channels tab). null after a reattach (the job DTO does not echo the request).
  const optConfigRef = useRef(null);

  // State for date range
  const [startDate, setStartDate] = useState(new Date(2023, 0, 1));
  // Decision 0.18: default end = the exchange's today (US default ticker), not the browser's.
  const [endDate, setEndDate] = useState(() => exchangeTodayLocalDate());

  // Trade start (screener tradeStart): positions open only from this day, the bars before it are
  // warm-up. Until the user sets it (tradeStartTouched) it follows startDate and is not sent at
  // all; once set, a date-range change that leaves it outside [startDate, endDate] clamps it to
  // the nearest bound, with tradeStartHint saying so.
  const [tradeStart, setTradeStart] = useState(null);
  const [tradeStartTouched, setTradeStartTouched] = useState(false);
  const [tradeStartHint, setTradeStartHint] = useState(null);
  // Latest dates for the clamp, written by the handlers as they run: the quick-range buttons call
  // the start and the end handler in one event, so state read there would still be stale.
  const datesRef = useRef(null);
  if (datesRef.current === null) {
    datesRef.current = { start: startDate, end: endDate, tradeStart: null, touched: false };
  }
  const effectiveTradeStart = tradeStartTouched && tradeStart ? tradeStart : startDate;
  
  // State for mode, loading and results
  const [mode, setMode] = useState('backtest'); // 'backtest' | 'optimize' | 'signals'
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  // The form's error: its text and (editor UX Stage B3) the backend's ProblemReason of a 400 body /
  // a failed job (`err.reason` / `job.errorReason`; null on an older backend): the constructed-error
  // hint keys on it first (components/common/problemError.js: setError(text | withProblem(text, err) | null)).
  const [errorState, setError] = useReducer(problemReducer, null);
  const error = errorState?.text ?? null;
  const errorReason = errorState?.reason ?? null;
  // The form as it was when the error came: a refused number is marked in its row until the form changes
  const errorForm = useMemo(() => (errorState ? selectedStrategies : null), [errorState]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Signals mode (screener TASK_position_dependable_and_signals_tab.md §2.5) ----
  // Its own result (adaptSignalCharts of POST /signal-charts), never mixed with `results`. Cleared
  // whenever the form changes (ticker, timeframe, dates, strategies, params, long-only, a loaded
  // case) and on a mode switch. signalSeq numbers the requests: a response is dropped if the form
  // was changed (or another request started) while it was in flight, and it keys the view, so a
  // new response starts at the full date range.
  const [signalCharts, setSignalCharts] = useState(null);
  const signalSeq = useRef(0);
  const clearSignalCharts = () => {
    signalSeq.current += 1;
    setSignalCharts(null);
  };

  // ---- Long channel calculation in front of a run (components/channelPrep) ----
  const channelPrep = useChannelPrep();
  const runButtonRef = useRef(null);
  const returnFocusToRun = useReturnFocus(runButtonRef, loading);
  const stopFocus = useRef(false); // "Calculate and optimize": the focus goes to Stop of the job

  // ---- Async optimization job (Optimize mode only; Backtest stays synchronous) ----
  const [optJobId, setOptJobId] = useState(null);
  const [optJob, setOptJob] = useState(null);           // last polled job JSON
  const [optPolling, setOptPolling] = useState(false);  // poll loop running
  const [optLog, setOptLog] = useState([]);             // accumulated log lines
  const [optLogTruncated, setOptLogTruncated] = useState(false);
  const [optWarning, setOptWarning] = useState(null);   // transient poll failure
  const [optNotice, setOptNotice] = useState(null);     // e.g. attached to an already running job
  const [optBanner, setOptBanner] = useState(null);     // "Stopped at x % — …" above a partial result
  const [optLost, setOptLost] = useState(false);        // job 404 (backend restarted)
  const [stopRequested, setStopRequested] = useState(false);
  const optLastSeq = useRef(0);                         // highest log seq received
  const pollInFlight = useRef(false);
  const optAttached = useRef(false);                    // guards the on-mount reattach
  const optSyncForm = useRef(false);                    // reattach: copy ticker/timeFrame from the first job poll
  const optActive = optPolling && !optLost;
  // Kind of the attached job ('OPTIMIZE' | 'SCREENING'; null until the first poll of a 409 attach).
  // The ref mirrors it for the poll loop's closures.
  const [jobKind, setJobKindState] = useState(null);
  const jobKindRef = useRef(null);
  const setJobKind = (k) => { jobKindRef.current = k; setJobKindState(k); };
  const jobLostMessage = () => (jobKindRef.current === 'SCREENING' ? SCREENING_JOB_LOST_MESSAGE : OPT_JOB_LOST_MESSAGE);

  // ---- Parameter screening + profiles (screener BA-021, architect.md rev 3 §1.2 / §5) ----
  // Screening settings of the Optimize form (own objective, default CALMAR). Restored on reattach.
  const [screeningSettings, setScreeningSettings] = useState(defaultScreeningSettings);
  // The Sensitivity view on screen: {result, jobId, profile, lookupKey}; jobId null = a stored profile.
  // Shown in Optimize mode instead of the optimize result.
  const [screeningView, setScreeningView] = useState(null);
  // Where each strategy's min / max / step came from: 'default' (added from available-strategies),
  // 'edited', 'case' (a saved case / watch / job config), 'profile' (applied), 'screening' (Apply of a
  // live screening). Auto-apply of a profile happens only when every strategy is 'default'.
  const [rangeOrigin, setRangeOrigin] = useState({});
  // Bumped when a config from elsewhere fills the form (case, watch, Helper run, result): StrategyConfig then forgets
  // which numbers it moved together (Min channel width and the width conditions)
  const [loadSeq, setLoadSeq] = useState(0);
  // Last profile lookup {lookupKey, profile|null}; profileVersion re-runs the lookup (save / delete).
  const [profileState, setProfileState] = useState(null);
  const [profileVersion, setProfileVersion] = useState(0);
  // The profile applied to the form {lookupKey, profile, missing}.
  const [appliedProfile, setAppliedProfile] = useState(null);
  // lookupKey whose auto-apply was declined by "Revert to defaults".
  const suppressAutoApply = useRef(null);

  // ---- Saved cases (screener TASK_saved_optimization_cases.md §3.3-3.5) ----
  // Bumped after every save / delete; SavedCasesPanel refetches when it changes.
  const [casesVersion, setCasesVersion] = useState(0);
  const bumpCasesVersion = () => setCasesVersion((v) => v + 1);
  const [caseWarnings, setCaseWarnings] = useState(null); // reconcile warnings of the last loaded case
  // A loaded case that references a deleted constructed strategy (StrategyCaseDTO.runBlocked, Q8):
  // {reason, keys} - it loads with its warning, and Run / Optimize / Signals stay off while any of
  // those strategies is still in the form.
  const [caseBlock, setCaseBlock] = useState(null);
  // The backend's reason may already end in "; the case cannot run" (stage 3b-0, unreadable version):
  // dropped so the banner does not say it twice, and closed with a full stop before the hint.
  const blockedReasonText = caseBlock
    ? caseBlock.reason.replace(/;\s*the case cannot run\.?\s*$/i, '').replace(/([^.!?])$/, '$1.') : '';
  const runBlocked = caseBlock && (caseBlock.keys.length === 0 || caseBlock.keys.some((k) => k in selectedStrategies))
    ? `This case cannot run: ${blockedReasonText}` : null;
  // Bumped on every run start (backtest and optimize). SavedCasesPanel ignores a Load response if
  // a run started while it was pending, even when that run has already finished.
  const [runStarts, setRunStarts] = useState(0);
  // Config of the backtest whose results are on screen (the form can drift from it: the date
  // pickers do not clear results). Recorded at submit; read by SaveCaseControl at save time.
  const backtestConfigRef = useRef(null);
  const backtestRunSeq = useRef(0); // remount key of SaveCaseControl per backtest run

  // Unified indicator selection (master toggle + per-series checkboxes) for the result chart,
  // reset to the per-series defaults (indicatorSeries.js SERIES_STYLE) whenever a new result arrives.
  const {
    seriesList: indicatorSeriesList,
    showIndicators,
    setShowIndicators,
    selectedIds: selectedIndicatorIds,
    toggleSeries: toggleIndicatorSeries,
    toggleGroup: toggleIndicatorGroup,
    visibleSeries: visibleIndicatorSeries,
  } = useIndicatorSelection(results?.chartDataDTO);

  // Channel tree layer of the result chart (screener TASK_incremental_channels rev 2): only for a
  // result whose config contains a channel strategy, built from the first one; A by default, B by
  // the toggle. The source is the backend's channelSource, else the request of the result (the
  // recorded backtest config / optimize job request with the best values).
  // Constructed chart layers (Part 1): every channel source of the run is listed (backend
  // channelSources, else the single source of an older result); the selected one is drawn. A
  // constructed source opens in B (owner Q2), a class strategy in A; a view the user picked holds
  // for that source of that result only (a new run opens in the default view again). Trade channels (chartDataDTO.tradeChannels) have their own checkbox.
  // Both start off: a click on a signal or a candle draws only the channels of that bar.
  const [channelLayerOn, setChannelLayerOn] = useState(false);
  const [channelViewChoice, setChannelViewChoice] = useState({ results: null, key: null, view: null });
  const [channelSourcePick, setChannelSourcePick] = useState({ results: null, index: 0 });
  const [tradeChannelsOn, setTradeChannelsOn] = useState(false);
  const channelSources = useMemo(() => {
    if (!results || mode === 'signals') return [];
    const cfg = mode === 'optimize' ? optConfigRef.current : backtestConfigRef.current;
    return resolveChannelSources(results, cfg);
    // The refs are set together with `results` (they are not render state)
  }, [results, mode]);
  // A new result starts from its first source (the first channel condition in rule order)
  const channelSourceIndex = channelSourcePick.results === results
    && channelSourcePick.index < channelSources.length ? channelSourcePick.index : 0;
  const channelSource = channelSources[channelSourceIndex] || null;
  const channelSourceId = channelSourceKey(channelSource);
  const channelLayerView = channelSource && channelViewChoice.results === results && channelViewChoice.key === channelSourceId
    ? channelViewChoice.view : (channelSource ? defaultChannelView(channelSource) : CHANNEL_VIEW.FULL);
  const setChannelLayerView = useCallback(
    (view) => setChannelViewChoice({ results, key: channelSourceId, view }), [results, channelSourceId]);
  const selectChannelSource = useCallback(
    (index) => setChannelSourcePick({ results, index }), [results]);
  const channelLayer = useStrategyChannelLayer(channelSource, { enabled: channelLayerOn, view: channelLayerView });
  const tradeChannels = useMemo(
    () => (mode === 'signals' ? [] : resultTradeChannels(results)), [results, mode]);
  // What a click on a candle reads: every channel source of the strategy picked in the source list
  const barSources = useMemo(() => barChannelSources(channelSources, channelSourceIndex,
    mode === 'optimize' ? optConfigRef.current : backtestConfigRef.current, results?.paramsDTO),
  [channelSources, channelSourceIndex, mode, results]);
  // The timeframe of the result on screen (the form may already show another one)
  const resultTimeFrame = useMemo(
    () => (mode === 'optimize' ? optConfigRef.current : backtestConfigRef.current)?.timeFrame ?? null,
    // The refs are set together with `results` (they are not render state)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results, mode]);
  // The level zones on the result's chart, for "Open in Indicators Chart"
  const resultConfig = useMemo(() => (mode === 'optimize' ? optConfigRef.current : backtestConfigRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results, mode]);
  const runLevels = useRunLevels(mode === 'signals' ? null : results, resultConfig, results?.ticker ?? ticker, resultTimeFrame ?? timeFrame);
  // Yield intervals of the result: the toolbar row, the shading and what the Intervals tab shows
  const yieldIntervals = useYieldIntervals(results, results?.ticker ?? ticker, resultTimeFrame ?? timeFrame);
  const tradeChannelsAbsent = useMemo(
    () => tradeChannelsMissing(results, channelSources), [results, channelSources]);
  // Constructed chart layers Part 2: a stored result without the rule values (computed before they
  // existed) -> "Re-run to see the values the rules read"; the backend's cap notes as sent.
  const ruleValuesNotes = useMemo(() => {
    if (!results || mode === 'signals') return [];
    const cfg = mode === 'optimize' ? optConfigRef.current : backtestConfigRef.current;
    const notes = [];
    if (ruleChecklistMissing(results, cfg)) notes.push({ key: 'missing', text: 'Re-run to see the values the rules read', warn: true });
    const chart = results.chartDataDTO;
    if (chart?.ruleSeriesNote?.message) notes.push({ key: 'capped', text: chart.ruleSeriesNote.message });
    if (chart?.ruleChecklistNote?.message) notes.push({ key: 'reduced', text: chart.ruleChecklistNote.message });
    return notes;
    // The refs are set together with `results` (they are not render state)
  }, [results, mode]);

  // One object per selection change (not per App render), so the chart's legend memos keyed on it
  // only recompute when the selection actually changes.
  const indicatorSelection = useMemo(() => ({
    seriesList: indicatorSeriesList,
    showIndicators,
    setShowIndicators,
    selectedIds: selectedIndicatorIds,
    toggleSeries: toggleIndicatorSeries,
    toggleGroup: toggleIndicatorGroup,
  }), [
    indicatorSeriesList, showIndicators, setShowIndicators, selectedIndicatorIds, toggleIndicatorSeries,
    toggleIndicatorGroup,
  ]);

  // Fullscreen mode: fullscreens the whole results area - toolbar, charts and the
  // StrategyResults tabs below them. The charts fill the first screen; the element scrolls
  // vertically down to the result tabs, which then span the full screen width.
  // Callback-refs (state), not useRef: these elements only mount once `results` is set, and a
  // plain ref's effects wouldn't re-run to notice that later mount.
  const [chartAreaNode, setChartAreaNode] = useState(null);
  const [chartToolbarNode, setChartToolbarNode] = useState(null);
  const { isFullscreen, toggleFullscreen } = useFullscreen(chartAreaNode);
  const chartAreaSize = useElementSize(chartAreaNode);
  // Toolbar (indicator picker + fullscreen button) height is measured, since the picker wraps.
  const chartToolbarSize = useElementSize(chartToolbarNode);
  // Chart block height = the fullscreen content box (viewport minus padding) minus the toolbar
  // row and its margin. ReporterStyleChart (fitHeight) fits its panes, titles and slider into it,
  // so the charts exactly fill the first screen and the StrategyResults tabs start just below.
  const fullscreenChartHeight = Math.max(
    400,
    Math.floor(chartAreaSize.height - chartToolbarSize.height - CHART_TOOLBAR_MARGIN_PX)
  );
  const fullscreenChartWidth = Math.max(600, chartAreaSize.width - 20);

  // Available strategies: on mount and after a constructed strategy is saved / deleted in the
  // Strategy constructor (each one is listed with its current version).
  const reloadStrategies = useCallback(async () => {
    try {
      const strategies = await getAvailableStrategies();
      setAvailableStrategies(Array.isArray(strategies) ? strategies : []);
    } catch (err) {
      setError('Failed to load available strategies');
      console.error(err);
    }
  }, []);

  // Fetch available strategies on component mount
  useEffect(() => {
    const fetchStrategies = reloadStrategies;

    const fetchTickers = async () => {
      try {
        const tickers = await getAvailableTickers();
        setAvailableTickers(tickers);
      } catch (err) {
        console.error('Failed to load tickers:', err);
      }
    };

    fetchStrategies();
    fetchTickers();
  }, [reloadStrategies]);

  // Sets the trade start state (and datesRef) in one go; touched false = follow startDate.
  // Only state setters and a ref: safe to call from the poll loop.
  const applyTradeStart = (date, touched) => {
    datesRef.current.tradeStart = touched ? date : null;
    datesRef.current.touched = touched;
    setTradeStart(touched ? date : null);
    setTradeStartTouched(touched);
    setTradeStartHint(null);
  };

  // Shows a job right away and starts polling it. `initial` is either a placeholder (just started:
  // the first poll asks logSince=0 for all retained lines) or a full job JSON fetched with
  // logSince=0 (reattach on mount: its log is taken as is).
  // syncForm (reattach on mount / 409): set the form's ticker and timeFrame from the job, so the
  // form and the Trades export reflect the job's run. The strategy list is not restored (the job
  // DTO does not echo the request). Applied by the first poll (made right away), which also covers
  // the 409 placeholder that carries no ticker yet.
  const attachOptimizationJob = (initial, { notice = null, syncForm = false } = {}) => {
    optAttached.current = true;
    setJobKind(initial.kind || null);
    optSyncForm.current = syncForm;
    optLastSeq.current = Number.isFinite(initial.lastLogSeq) ? initial.lastLogSeq : 0;
    setOptLog(mergeLogLines([], initial.log || []));
    setOptLogTruncated(!!initial.logTruncated);
    setOptWarning(null);
    setOptNotice(notice);
    setOptBanner(null);
    setOptLost(false);
    setStopRequested(!!initial.cancelRequested);
    setOptJob(initial);
    setOptJobId(initial.jobId);
    setOptPolling(true);
    setLoading(true);
  };

  // On mount: reattach to a QUEUED/RUNNING optimization (e.g. after a page reload).
  // A finished old job is not auto-loaded.
  useEffect(() => {
    let cancelled = false;
    fetchCurrentOptimizationJob(0)
      .then((job) => {
        if (cancelled || !job || optAttached.current || !OPT_ACTIVE_STATUSES.has(job.status)) return;
        setMode('optimize');
        setResults(null);
        attachOptimizationJob(job, { syncForm: true });
      })
      .catch((err) => console.error('Failed to fetch current optimization job:', err));
    return () => { cancelled = true; };
    // Runs once on mount; attachOptimizationJob only uses state setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll the job every second while it runs. Polls never overlap; the loop stops on a terminal
  // status, on a lost job (404) and on unmount. Each poll asks for the log lines after the last
  // seq seen and appends them.
  useEffect(() => {
    if (!optJobId || !optPolling) return undefined;
    let cancelled = false;

    // Terminal status: fetch and show the result (DONE, or CANCELLED with a best-so-far result).
    const finish = async (job) => {
      if (job.kind === 'SCREENING') {
        try {
          if (job.status === 'DONE' || (job.status === 'CANCELLED' && job.hasResult)) {
            const result = await fetchScreeningResult(job.jobId);
            if (cancelled) return;
            setResults(null);
            setScreeningView({ result, jobId: job.jobId, profile: null, lookupKey: null });
            setError(null);
          } else if (job.status === 'CANCELLED') {
            setScreeningView(null);
            setError('Screening stopped before any sample finished');
          } else {
            setScreeningView(null);
            setError(withProblem('Screening failed: ' + (job.error || 'unknown error'), { reason: job.errorReason }));
          }
        } catch (err) {
          if (cancelled) return;
          setScreeningView(null);
          setError(withProblem('Screening failed: ' + err.message, err));
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }
      try {
        if (job.status === 'DONE' || (job.status === 'CANCELLED' && job.hasResult)) {
          const result = await fetchOptimizationResult(job.jobId, job.ticker);
          if (cancelled) return;
          setResults(result);
          setError(null);
          if (job.status === 'CANCELLED') {
            const pct = Number.isFinite(job.percent) ? job.percent.toFixed(1) : '?';
            const done = Number.isFinite(job.done) ? job.done.toLocaleString('en-US') : '?';
            setOptBanner(`Stopped at ${pct} % — best of the ${done} combinations tested`);
          }
        } else if (job.status === 'CANCELLED') {
          setResults(null);
          setError('Optimization stopped before any combination finished');
        } else {
          setResults(null);
          setError(withProblem('Optimization failed: ' + (job.error || 'unknown error'), { reason: job.errorReason }));
        }
      } catch (err) {
        if (cancelled) return;
        setResults(null);
        setError(withProblem('Optimization failed: ' + err.message, err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const tick = async () => {
      if (pollInFlight.current) return; // never overlap polls
      pollInFlight.current = true;
      try {
        const job = await fetchOptimizationJob(optJobId, optLastSeq.current);
        if (cancelled) return;
        if (job.kind && job.kind !== jobKindRef.current) setJobKind(job.kind);
        if (optSyncForm.current && job.ticker && job.kind === 'SCREENING') {
          // Reattach to a screening job: the form follows its ticker / timeframe and the screening
          // settings follow its request echo. The Optimize objective and stability section are kept.
          optSyncForm.current = false;
          setTicker(job.ticker);
          if (job.screening) setScreeningSettings((prev) => screeningSettingsFromRequest(job.screening, prev));
          if (job.timeFrame) {
            setTimeFrame(job.timeFrame);
            setSelectedStrategies((prev) => withTimeframe(prev, job.timeFrame));
          }
        } else if (optSyncForm.current && job.ticker) {
          // Reattach: the form follows the job. Results are not cleared here (unlike
          // handleTimeFrameChange): finish() below may set them in this same tick.
          optSyncForm.current = false;
          setTicker(job.ticker);
          if (job.objective) setObjective(normalizeObjective(job.objective));
          // The job's channel-stability request (absent on an older backend / when off)
          {
            const restored = settingsFromRequest(job.channelStability, job.timeFrame || 'DAY');
            setStabilitySettings((prev) => restored || { ...prev, enabled: false });
          }
          if (job.timeFrame) {
            setTimeFrame(job.timeFrame);
            setSelectedStrategies((prev) => withTimeframe(prev, job.timeFrame));
          }
          // The job's trade start (null = traded from its start date). The job does not echo its
          // date range, so a restored day outside the form's range is clamped (with the hint).
          const jobTradeStart = job.tradeStart ? localDateFromIso(job.tradeStart) : null;
          if (jobTradeStart && !Number.isNaN(jobTradeStart.getTime())) {
            applyTradeStart(jobTradeStart, true);
            clampTradeStart();
          } else {
            applyTradeStart(null, false);
          }
        }
        setOptJob(job);
        setOptLog((prev) => mergeLogLines(prev, job.log));
        if (job.logTruncated) setOptLogTruncated(true);
        if (Number.isFinite(job.lastLogSeq)) optLastSeq.current = Math.max(optLastSeq.current, job.lastLogSeq);
        setOptWarning(null);
        if (OPT_TERMINAL_STATUSES.has(job.status)) {
          // Fetch the result first: stopping the loop re-runs this effect's cleanup, which
          // would mark the in-flight result fetch as cancelled. Ticks meanwhile are skipped
          // by the in-flight guard.
          await finish(job);
          if (!cancelled) setOptPolling(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (err.status === 404) {
          setOptLost(true);
          setOptPolling(false);
          setOptWarning(null);
          setResults(null);
          setError(jobLostMessage());
          setLoading(false);
        } else {
          setOptWarning(`Cannot reach the backend, retrying… (${err.message})`);
        }
      } finally {
        pollInFlight.current = false;
      }
    };

    tick(); // first poll right away, then once a second
    const id = setInterval(tick, POLL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, [optJobId, optPolling]);

  const handleStopOptimization = async () => {
    if (!optJobId) return;
    setStopRequested(true);
    try {
      await stopOptimization(optJobId);
    } catch (err) {
      if (err.status === 404) {
        setOptLost(true);
        setOptPolling(false);
        setError(jobLostMessage());
        setLoading(false);
      } else {
        setStopRequested(false);
        setOptWarning(`Stop failed: ${err.message}`);
      }
    }
  };

  // Optimize mode: start an async job and attach to it (or to the already running one on 409).
  const runOptimization = async (config) => {
    stopFocus.current = false;
    // Finding the channels alone may take long: the question first (the job itself finds them)
    const go = await channelPrep.start({ kind: 'optimize', body: config });
    if (go === null) return;
    if (!go) { setLoading(false); return; }
    channelPrep.finish();
    // A new run clears the previous run's panel, log and result.
    setResults(null);
    setOptJob(null);
    setOptJobId(null);
    setOptLog([]);
    setOptBanner(null);
    setOptNotice(null);
    setOptLost(false);
    setStoredStability(null);
    setScreeningView(null);
    optConfigRef.current = null;
    try {
      // More channel calculations than run without a question: the server asks, unless the user said yes above
      const res = await startWithQuestion((opts) => startOptimization(config, opts),
        (question) => channelPrep.ask({ kind: 'optimize', question }), go === CONFIRMED);
      if (!res) { setLoading(false); return; }
      if (res.conflict) {
        if (!res.jobId) throw new Error(res.error || 'An optimization is already running');
        // Another job (its request is not ours): optConfigRef stays null. The slot is shared with
        // screening jobs: the backend message says which kind runs and for how long.
        attachOptimizationJob({ jobId: res.jobId, status: 'RUNNING' },
          { notice: res.error ? `${res.error} — showing its progress` : OPT_CONFLICT_NOTICE, syncForm: true });
      } else {
        optConfigRef.current = config;
        attachOptimizationJob({ jobId: res.jobId, status: 'QUEUED', total: res.total, done: 0, percent: 0, kind: 'OPTIMIZE' });
      }
    } catch (err) {
      setResults(null);
      setError(withProblem('Optimization failed: ' + err.message, err));
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (runBlocked) {
      setResults(null);
      setError(runBlocked);
      return;
    }
    // Client-side validation. Every error clears the previous result so a stale result is
    // never shown next to an error message.
    if (!ticker || !ticker.trim()) {
      setResults(null);
      setError('Ticker is required');
      return;
    }
    // The same words as under Time Frame, without a request
    if (runTfProblem) {
      setResults(null);
      setError(runTfProblem);
      return;
    }
    // Min channel width of a strategy with different widths: a range needs both ends
    if (mode === 'optimize' && hasPartialWidthRange(selectedStrategies)) {
      setResults(null);
      setError(`Min channel width: ${PARTIAL_RANGE_TEXT}`);
      return;
    }
    // Min above Max, no Step, a number outside its limits: the server would take some of them for a fixed parameter
    const rangeError = mode === 'optimize' ? firstRangeProblem(selectedStrategies, constructedVersions, timeFrame) : null;
    if (rangeError) {
      setResults(null);
      setError(rangeError);
      return;
    }
    // Compare calendar days, not instants: a start and end on the same day are valid
    // (formatStrategyConfig sends T00:00:00 and T23:59:59).
    if (calendarDayKey(startDate) > calendarDayKey(endDate)) {
      setResults(null);
      setError('Start date must be on or before end date');
      return;
    }
    // tradeStart is sent only when the user set a day other than the start date, so a default
    // request (and a case saved from it) is exactly the pre-feature one. A watch run (deep link,
    // Backtest / Signals) always sends the watch's trade start, even when it equals the start
    // date: a seeded position requires one (400 INITIAL_POSITION_REQUIRES_TRADE_START otherwise).
    const watchRun = !!watchContext && mode !== 'optimize';
    const requestTradeStart = tradeStartTouched && tradeStart
      && (watchRun || calendarDayKey(tradeStart) !== calendarDayKey(startDate)) ? tradeStart : null;
    // Never in Optimize (400 INITIAL_POSITION_NOT_SUPPORTED_IN_OPTIMIZE).
    const requestInitialPosition = watchRun ? (watchContext.initialPosition || null) : null;
    if (requestTradeStart && (calendarDayKey(requestTradeStart) < calendarDayKey(startDate)
      || calendarDayKey(requestTradeStart) > calendarDayKey(endDate))) {
      setResults(null);
      setError('Trade start must be inside the date range');
      return;
    }
    const stabilityError = mode === 'optimize' ? stabilityValidationError(stabilitySettings, timeFrame) : null;
    if (stabilityError) {
      setResults(null);
      setError(stabilityError);
      return;
    }
    setLoading(true);
    setError(null);
    setRunStarts((n) => n + 1);

    const config = formatStrategyConfig(
      ticker, timeFrame, startDate, endDate, runStrategies, longOnly, requestTradeStart,
      requestInitialPosition, mode === 'optimize' ? objective : null,
      mode === 'optimize' ? stabilityRequest(stabilitySettings) : null,
      mode === 'optimize' ? appliedProfileRef : null
    );
    if (mode === 'optimize') {
      // Async job: `loading` stays true until the poll loop sees a terminal status.
      await runOptimization(config);
      return;
    }

    // The channels of the run first; until they are ready (or when nothing is run) the previous result stays
    const go = await channelPrep.start({ kind: mode, body: config, form: formSignature });
    if (go === null) return; // replaced by a newer run
    if (!go) { setLoading(false); return; }
    let ok = false;

    if (mode === 'signals') {
      clearSignalCharts();
      const seq = signalSeq.current;
      try {
        const raw = await fetchSignalCharts(config);
        if (seq !== signalSeq.current) return; // the form changed meanwhile
        setSignalCharts({ seq, charts: adaptSignalCharts(raw, { displayNameOf: (key) => strategyDisplayName(key, availableStrategies) }) });
        ok = true;
      } catch (err) {
        if (seq !== signalSeq.current) return;
        setSignalCharts(null);
        setError(withProblem('Signals failed: ' + err.message, err));
      } finally {
        channelPrep.finish(ok);
        setLoading(false);
      }
      return;
    }

    try {
      const result = await submitStrategies(config);
      // Record the config only together with its results: while this run is in flight the
      // previous results (and their Save) stay on screen and must keep saving the previous config.
      backtestConfigRef.current = config;
      backtestRunSeq.current += 1;
      setResults(result);
      ok = true;
    } catch (err) {
      backtestConfigRef.current = null;
      setResults(null);
      setError(withProblem('Backtest failed: ' + err.message, err));
    } finally {
      channelPrep.finish(ok);
      setLoading(false);
    }
  };

  // "Screen parameters" (Optimize mode): an async screening job on the form's config. Same client
  // checks as Optimize; the channels come from the stability section when it is enabled (otherwise
  // the backend uses strategy TF + detector defaults). The screening objective is its own field.
  const handleScreen = async () => {
    if (loading || optActive) return;
    const fail = (msg) => { setScreeningView(null); setError(msg); };
    if (runBlocked) { fail(runBlocked); return; }
    if (!ticker || !ticker.trim()) { fail('Ticker is required'); return; }
    if (calendarDayKey(startDate) > calendarDayKey(endDate)) { fail('Start date must be on or before end date'); return; }
    const requestTradeStart = tradeStartTouched && tradeStart
      && calendarDayKey(tradeStart) !== calendarDayKey(startDate) ? tradeStart : null;
    if (requestTradeStart && (calendarDayKey(requestTradeStart) < calendarDayKey(startDate)
      || calendarDayKey(requestTradeStart) > calendarDayKey(endDate))) {
      fail('Trade start must be inside the date range');
      return;
    }
    if (runTfProblem) { fail(runTfProblem); return; }
    const stabilityError = stabilityValidationError(stabilitySettings, timeFrame);
    if (hasPartialWidthRange(selectedStrategies)) { fail(`Min channel width: ${PARTIAL_RANGE_TEXT}`); return; }
    const rangeError = firstRangeProblem(selectedStrategies, constructedVersions, timeFrame);
    if (rangeError) { fail(rangeError); return; }
    if (stabilityError) { fail(stabilityError); return; }
    const settingsError = screeningValidationError(screeningSettings);
    if (settingsError) { fail(settingsError); return; }

    const config = formatStrategyConfig(
      ticker, timeFrame, startDate, endDate, runStrategies, longOnly, requestTradeStart
    );
    const req = screeningRequest(config, stabilityRequest(stabilitySettings), screeningSettings);
    setLoading(true);
    setError(null);
    setRunStarts((n) => n + 1);
    setResults(null);
    setScreeningView(null);
    setStoredStability(null);
    setOptJob(null);
    setOptJobId(null);
    setOptLog([]);
    setOptBanner(null);
    setOptNotice(null);
    setOptLost(false);
    optConfigRef.current = null;
    try {
      const res = await startWithQuestion((opts) => startScreening(req, opts),
        (question) => channelPrep.ask({ kind: 'screening', question }));
      if (!res) { setLoading(false); return; }
      if (res.conflict) {
        if (!res.jobId) throw new Error(res.error || 'A job is already running');
        attachOptimizationJob({ jobId: res.jobId, status: 'RUNNING' },
          { notice: `${res.error || 'A job is already running'} — showing its progress`, syncForm: true });
      } else {
        attachOptimizationJob({ jobId: res.jobId, status: 'QUEUED', total: res.total, done: 0, percent: 0, kind: 'SCREENING' });
      }
    } catch (err) {
      setError(withProblem('Screening failed: ' + err.message, err));
      setLoading(false);
    }
  };

  // Clamps a user-set trade start into [start, end] (datesRef: the values just set), with a hint.
  const clampTradeStart = () => {
    const dates = datesRef.current;
    if (!dates.touched || !dates.tradeStart) return;
    let next = dates.tradeStart;
    if (calendarDayKey(next) < calendarDayKey(dates.start)) next = dates.start;
    else if (calendarDayKey(next) > calendarDayKey(dates.end)) next = dates.end;
    if (next === dates.tradeStart) return;
    dates.tradeStart = next;
    setTradeStart(next);
    setTradeStartHint(`Trade start moved to ${toLocalIsoDate(next)} to stay inside the date range`);
  };

  const handleStartDateChange = (d) => {
    markWatchEdited();
    datesRef.current.start = d;
    setStartDate(d);
    clearSignalCharts();
    clampTradeStart();
  };

  const handleEndDateChange = (d) => {
    markWatchEdited();
    datesRef.current.end = d;
    setEndDate(d);
    clearSignalCharts();
    clampTradeStart();
  };

  // A trade start change clears the results like any other form field.
  const handleTradeStartChange = (d) => {
    markWatchEdited();
    applyTradeStart(d, true);
    setResults(null);
    clearSignalCharts();
    clampTradeStart(); // a typed day can bypass the input's min / max
  };

  const handleTradeStartReset = () => {
    const changed = datesRef.current.touched;
    if (changed) markWatchEdited();
    applyTradeStart(null, false);
    if (changed) {
      setResults(null);
      clearSignalCharts();
    }
  };

  const handleTimeFrameChange = (tf) => {
    setWatchContext(null); // another timeframe is not the watch's run
    setTimeFrame(tf);
    setResults(null);
    setStoredStability(null);
    // The channel timeframe must not be coarser than the strategy's: follow a finer strategy TF.
    setStabilitySettings((s) => (isCoarserTimeFrame(s.channelTimeFrame, tf) ? { ...s, channelTimeFrame: tf } : s));
    clearSignalCharts();
    setSelectedStrategies(prev => withTimeframe(prev, tf));
  };

  // Add strategy to selected strategies
  const handleAddStrategy = (strategy) => {
    markWatchEdited();
    setResults(null);
    clearSignalCharts();
    setRangeOrigin((prev) => ({ ...prev, [strategy.name]: 'default' }));
    setSelectedStrategies(prev => ({
      ...prev,
      // available-strategies advertises params with timeframe == null
      // (StrategyProviderImpl builds them as new ParamVO(name, class, null)), so stamp the
      // current global timeFrame on them instead of letting the UI fall back to 'DAY'.
      [strategy.name]: strategy.parameters.reduce((acc, param) => {
        acc[param.paramName] = { ...param, timeframe: timeFrame };
        return acc;
      }, {})
    }));
  };

  // Remove strategy from selected strategies
  const handleRemoveStrategy = (strategyName) => {
    markWatchEdited();
    setResults(null);
    clearSignalCharts();
    setSelectedStrategies(prev => {
      const newStrategies = { ...prev };
      delete newStrategies[strategyName];
      return newStrategies;
    });
    setRangeOrigin((prev) => {
      const next = { ...prev };
      delete next[strategyName];
      return next;
    });
  };

  // Constructed strategy pinned to an older version (O2): replace it by the current version the
  // available strategies list, with that version's default thresholds. Never automatic.
  const handleUpdateConstructedVersion = (oldKey) => {
    const current = currentVersionOf(oldKey, availableStrategies);
    if (!current || current.key === oldKey || !current.info) return;
    markWatchEdited();
    setResults(null);
    clearSignalCharts();
    const params = (current.info.parameters || []).reduce((acc, param) => {
      acc[param.paramName] = { ...param, timeframe: timeFrame };
      return acc;
    }, {});
    setSelectedStrategies((prev) => Object.fromEntries(Object.entries(prev)
      .map(([name, p]) => (name === oldKey ? [current.key, params] : [name, p]))));
    setRangeOrigin((prev) => {
      const next = { ...prev, [current.key]: 'default' };
      delete next[oldKey];
      return next;
    });
  };

  // field: 'value' | 'min' | 'max' | 'step' | 'timeframe'
  const handleUpdateParam = (strategyName, paramName, field, value) => {
    markWatchEdited();
    if (field === 'min' || field === 'max' || field === 'step') {
      setRangeOrigin((prev) => ({ ...prev, [strategyName]: 'edited' }));
    }
    setResults(null);
    clearSignalCharts();
    setSelectedStrategies(prev => ({
      ...prev,
      [strategyName]: {
        ...prev[strategyName],
        [paramName]: {
          ...prev[strategyName][paramName],
          // a fixed parameter (Min = Max) is one number: Optimize then runs with the number typed in Backtest
          ...(field === 'value' ? withParamValue(prev[strategyName][paramName], Number(value))
            : { [field]: field === 'timeframe' ? value : Number(value) })
        }
      }
    }));
  };

  // Several parameters of one strategy in one step: Min channel width and the width conditions move together
  const handleReplaceParams = (strategyName, nextParams) => {
    markWatchEdited();
    if (mode === 'optimize') setRangeOrigin((prev) => ({ ...prev, [strategyName]: 'edited' }));
    setResults(null);
    clearSignalCharts();
    setSelectedStrategies((prev) => (prev[strategyName] ? { ...prev, [strategyName]: nextParams } : prev));
  };

  // Puts a StrategiesConfigDTO into the form (a saved case, or a watch's run). `fallback` fills
  // fields the config lacks (the case summary's ticker / timeframe / dates). forceTradeStart: keep
  // the config's trade start as a user-set one even when it equals the start date (a watch run
  // always sends it). Results and signal charts are cleared.
  // keepStability: leave the channel-stability section as it is (Apply params); otherwise it follows
  // cfg.channelStability (off when the config has none).
  const applyConfig = (cfg, { fallback = {}, forceTradeStart = false, keepStability = false } = {}) => {
    const tf = cfg.timeFrame || fallback.timeframe || timeFrame;
    setCaseBlock(null);
    if (!keepStability) {
      const restored = settingsFromRequest(cfg.channelStability, tf);
      setStabilitySettings((prev) => restored
        || { ...prev, enabled: false, channelTimeFrame: isCoarserTimeFrame(prev.channelTimeFrame, tf) ? tf : prev.channelTimeFrame });
    }
    setTicker(cfg.ticker || fallback.ticker || ticker);
    setTimeFrame(tf);
    setLongOnly(!!cfg.longOnly);
    const start = localDateFromIso(cfg.startDate ?? fallback.startDate);
    const end = localDateFromIso(cfg.endDate ?? fallback.endDate);
    if (!Number.isNaN(start.getTime())) {
      setStartDate(start);
      datesRef.current.start = start;
    }
    if (!Number.isNaN(end.getTime())) {
      setEndDate(end);
      datesRef.current.end = end;
    }
    // Saved trade start: null (older case, or saved without one) = trade from the start date.
    const caseTradeStart = cfg.tradeStart ? localDateFromIso(cfg.tradeStart) : null;
    if (caseTradeStart && !Number.isNaN(caseTradeStart.getTime())
      && (forceTradeStart || calendarDayKey(caseTradeStart) !== calendarDayKey(datesRef.current.start))) {
      applyTradeStart(caseTradeStart, true);
      clampTradeStart();
    } else {
      applyTradeStart(null, false);
    }
    setSelectedStrategies(withTimeframe(cfg.strategyNameToParams || {}, tf));
    setLoadSeq((n) => n + 1);
    // A loaded case / watch / job config is never silently replaced by a profile (§5.1)
    setRangeOrigin(Object.fromEntries(Object.keys(cfg.strategyNameToParams || {}).map((n) => [n, 'case'])));
    setAppliedProfile(null);
    setResults(null);
    clearSignalCharts();
    setError(null);
  };

  // Load a saved case (StrategyCaseDTO) into the form. The mode is kept; the stored objective is
  // applied (Long PnL when the case has none). Reconcile warnings are shown above the form.
  const handleLoadCase = (savedCase) => {
    applyConfig(savedCase?.config || {}, { fallback: savedCase || {} });
    setObjective(normalizeObjective(savedCase?.config?.objectiveFunction ?? savedCase?.objective));
    setWatchContext(null);
    setCaseWarnings(Array.isArray(savedCase.warnings) && savedCase.warnings.length > 0 ? savedCase.warnings : null);
    // A case of a deleted constructed strategy: loads, does not run (Q8)
    // Stage 3a #2: also a removed strategy class (replaced by a constructed template) - the blocking
    // keys are then the ones that are not in the available strategies.
    setCaseBlock(savedCase?.runBlocked === true ? {
      reason: savedCase.blockedReason || 'The case references a strategy that no longer exists.',
      keys: Object.keys(savedCase?.config?.strategyNameToParams || {}).filter((k) => isConstructedKey(k)
        || (availableStrategies.length > 0 && !availableStrategies.some((s) => s.name === k))),
    } : null);
    // A case saved from an optimize job with channel stability carries the stored snapshot + results
    setStoredStability(savedCase?.channelStability
      ? { stability: savedCase.channelStability, config: savedCase.config || null, name: savedCase.name || null, savedAt: savedCase.savedAt || null }
      : null);
  };

  const constructedVersions = useConstructedVersions(Object.keys(selectedStrategies || {}));
  // what a run sends: the form without empty Min channel widths, the ones this run does not use fixed
  const runStrategies = useMemo(() => paramsToRun(selectedStrategies, constructedVersions, timeFrame, mode),
    [selectedStrategies, constructedVersions, timeFrame, mode]);

  // The form as the next run would take it: tells whether it was edited while the channels are found
  const formSignature = JSON.stringify([mode, ticker, timeFrame, calendarDayKey(startDate), calendarDayKey(endDate),
    tradeStartTouched && tradeStart ? calendarDayKey(tradeStart) : null, longOnly, runStrategies]);

  // Request of the result on screen, for the Channels tab: the recorded job request, else (reattach)
  // rebuilt from the snapshot (the job's dates) and the form's strategies.
  const stabilityBaseConfig = (() => {
    if (mode !== 'optimize' || !results?.channelStability) return null;
    if (optConfigRef.current) return optConfigRef.current;
    const snap = results.channelStability.snapshot || {};
    const cfg = {
      ticker: results.ticker || ticker,
      timeFrame: snap.strategyTimeFrame || timeFrame,
      startDate: snap.startDate,
      endDate: snap.endDate,
      strategyNameToParams: runStrategies,
      longOnly: results.longOnly === true,
    };
    if (snap.tradeStart) cfg.tradeStart = snap.tradeStart;
    return cfg;
  })();

  // "Apply params" of a chain level: the job's request with the level's Fit-best values into the form,
  // Backtest mode (results cleared by applyConfig; ranges kept, a fixed parameter follows its value).
  const applyStabilityParams = (baseConfig, params) => {
    if (!baseConfig) return;
    applyConfig({ ...baseConfig, strategyNameToParams: withParamValues(baseConfig.strategyNameToParams, params) },
      { keepStability: true });
    setWatchContext(null);
    setMode('backtest');
  };

  // Stored case: "Re-detect on current data" = a new optimize job with the case's config (new
  // snapshot, new result; saving follows the existing name / 409 rules).
  const handleRedetect = async () => {
    if (!storedStability?.config || loading || optActive) return;
    const caseCfg = storedStability.config;
    const snap = storedStability.stability?.snapshot || {};
    const channelStability = caseCfg.channelStability
      || (snap.channelTimeFrame ? { channelTimeFrame: snap.channelTimeFrame, detectorParams: snap.detectorParams || null } : null);
    // eslint-disable-next-line no-unused-vars
    const { initialPosition, ...rest } = caseCfg;
    const config = { ...rest, ...(channelStability ? { channelStability } : {}) };
    setMode('optimize');
    setLoading(true);
    setError(null);
    setRunStarts((n) => n + 1);
    await runOptimization(config);
  };

  // Watchlist deep link (architect.md "Signal watch" §3.8, §6.2): the watch's own config comes
  // from the server whole (snapshot params, startDate, endDate = now, tradeStart, longOnly,
  // initialPosition) - nothing is recomputed here (E1). Opens Backtest, fills the form, runs it
  // once and focuses the signal's bar.
  const openWatchInBacktest = async (watchId, signalId = null) => {
    setWatchLinkError(null);
    setWatchLinkRemoved(null);
    if (loading || optActive) {
      setWatchLinkError('A run is in progress in the Strategy Backtester — wait for it to finish, then open the watch again.');
      return;
    }
    setWatchLinkBusy(true);
    try {
      const dto = await getWatchBacktestConfig(watchId, signalId);
      // A signal of a removed strategy: no config, no chart - show why and offer its case instead
      const removed = watchLinkNotice(dto);
      if (removed) {
        setWatchLinkRemoved(removed);
        return;
      }
      const cfg = dto?.config || {};
      navigate({ tab: 'backtest' });
      setMode('backtest');
      applyConfig(cfg, { forceTradeStart: true });
      setCaseWarnings(null);
      setWatchContext({
        watchId,
        watchName: dto?.watchName || `#${watchId}`,
        mode: dto?.mode || null,
        initialPosition: cfg.initialPosition || null,
        focusBarDate: dto?.focusBarDate || null,
        tradeStart: cfg.tradeStart || null,
        linkedAt: dto?.linkedAt || null,
        edited: false,
      });
      pendingAutoRun.current = true;
      setAutoRunTick((t) => t + 1);
    } catch (err) {
      setWatchLinkError(err.status === 404 && !err.code
        ? 'The watch or its signal no longer exists (or the backend has no watch API).'
        : `Could not open the watch in Backtest: ${describeError(err)}`);
    } finally {
      setWatchLinkBusy(false);
    }
  };

  // "Open case #<id>" of a removed-strategy deep link: loads the case into the Backtest form like the
  // Saved cases panel does (nothing runs by itself).
  const openRemovedLinkCase = async () => {
    const notice = watchLinkRemoved;
    if (!notice || notice.caseId === null) return;
    setWatchLinkError(null);
    if (loading || optActive) {
      setWatchLinkError('A run is in progress in the Strategy Backtester — wait for it to finish, then open the case again.');
      return;
    }
    setWatchLinkBusy(true);
    try {
      const dto = await getCase(notice.caseId);
      navigate({ tab: 'backtest' });
      handleLoadCase(dto);
      setWatchLinkRemoved(null);
    } catch (err) {
      setWatchLinkError(err.status === 404 ? notice.missingText : `Could not open the case: ${err.message}`);
    } finally {
      setWatchLinkBusy(false);
    }
  };

  // ---- Helper show actions (assistant stage 2, screener architect_assistant_stage2_v1.md §5.2 / §5.3,
  // designer_assistant_stage2_v1.md §3) ----
  // Open in Backtest of a Helper run: its config comes whole from the server (GET /api/agent/runs/{id}/
  // backtest-config), the form is filled, run once (the watch link's pendingAutoRun), then the result
  // is compared with the run's `expected` figures (banner). The promise resolves when the run ended.
  const BUSY_TEXT = (what) => `A run is in progress in the Strategy Backtester — wait for it to finish, then open the ${what} again.`;
  const openHelperRun = async (runId) => {
    if (loading || optActive) return { ok: false, text: BUSY_TEXT('Helper run') };
    let dto;
    try {
      dto = await getRunBacktestConfig(runId);
    } catch (err) {
      return { ok: false, text: showErrorText({ type: 'OPEN_RUN', payload: { runId } }, err) };
    }
    const cfg = dto?.config || {};
    navigate({ tab: 'backtest' });
    setMode('backtest');
    applyConfig(cfg, { forceTradeStart: !!cfg.tradeStart });
    setCaseWarnings(null);
    setWatchContext(null);
    setStoredStability(null);
    setHelperBanner(null);
    return new Promise((resolve) => {
      helperRunPending.current = { runId, createdAt: dto?.createdAt ?? null, expected: dto?.expected ?? null, resolve, started: false };
      pendingAutoRun.current = true;
      setAutoRunTick((t) => t + 1);
    });
  };

  // Open case #ID from the Helper chat: loads it like the Saved cases panel (nothing runs).
  const openHelperCase = async (caseId) => {
    if (loading || optActive) return { ok: false, text: BUSY_TEXT('case') };
    try {
      const dto = await getCase(caseId);
      navigate({ tab: 'backtest' });
      handleLoadCase(dto);
      setHelperBanner({ kind: 'case', text: `Case #${caseId}${dto?.name ? ` «${dto.name}»` : ''} loaded from the Helper chat. Press Run to run it.` });
      return { ok: true };
    } catch (err) {
      return { ok: false, text: showErrorText({ type: 'OPEN_CASE', payload: { caseId } }, err) };
    }
  };

  /** A whitelisted show action of the Helper (helper/showActions.js NAVIGATING) → {ok, text?, mark?}. */
  const handleHelperShowAction = async (action) => {
    const p = action?.payload || {};
    switch (action?.type) {
      case 'OPEN_RUN': return openHelperRun(p.runId);
      case 'OPEN_CASE': return openHelperCase(p.caseId);
      case 'OPEN_STRATEGY':
        try {
          await getConstructed(p.strategyId);
        } catch (err) {
          return { ok: false, text: showErrorText(action, err) };
        }
        markHelperOpen(p.strategyId); // a dirty editor asks "Replace unsaved changes?" (designer §3.3)
        navigate({ tab: 'constructor', constructed: { id: p.strategyId, version: p.version ?? null } });
        return { ok: true };
      case 'OPEN_DRAFT':
        try {
          await getAgentDraft(p.draftId);
        } catch (err) {
          return { ok: false, text: showErrorText(action, err) };
        }
        navigate({ tab: 'constructor', constructed: { draftId: p.draftId } });
        return { ok: true };
      case 'SHOW_CHART':
        navigate({ tab: 'channels', channels: chartRequestOf(p) });
        return { ok: true };
      case 'OPEN_DOWNLOADER':
        navigate({ tab: 'downloader' });
        return { ok: true };
      default:
        return { ok: false, text: 'This button does not work here.' };
    }
  };
  const helperShowRef = useRef(null);
  useEffect(() => { helperShowRef.current = handleHelperShowAction; });
  const onHelperShowAction = useCallback((action) => helperShowRef.current(action), []);

  // A pasted / reloaded Helper link #/backtest?run= | ?case=: applied once, then the entry becomes
  // the plain #/backtest so a reload does not run it again.
  const helperLinkKey = route.backtest ? `${route.backtest.runId || ''}|${route.backtest.caseId || ''}` : null;
  useEffect(() => {
    if (!helperLinkKey || !route.backtest) return;
    const { runId, caseId } = route.backtest;
    navigate({ tab: 'backtest' }, { replace: true });
    const p = runId ? openHelperRun(runId) : openHelperCase(caseId);
    p.then((r) => { if (r && !r.ok && r.text) setHelperBanner({ kind: 'error', text: r.text }); });
    // once per link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [helperLinkKey]);

  // Screener → Backtest (after "Prepare for strategies" when needed): the Backtest form with the
  // ticker on DAY (universe tickers have DAY history only); the strategy setup stays as it is and
  // nothing runs by itself.
  const openScreenerTickerInBacktest = (t) => {
    if (loading || optActive) {
      navigate({ tab: 'backtest' });
      return; // a run is in flight: do not swap the ticker under it
    }
    navigate({ tab: 'backtest' });
    setMode('backtest');
    setTicker(t);
    if (timeFrame !== 'DAY') handleTimeFrameChange('DAY');
    setWatchContext(null);
    setResults(null);
    setStoredStability(null);
    setError(null);
    clearSignalCharts();
  };

  // Stage 4d (D-S5): Screener → Backtest of a strategy condition. The config C comes whole from the
  // server (GET …/backtest-config: ticker, TF, run from, end = the basis day, longOnly, the pinned
  // values) - nothing is recomputed here (A11). Opens Backtest, fills the form and runs it once.
  // → false when a Backtest run is in flight (nothing is changed; the Screener says why).
  const openScreenerStrategyBacktest = (cfg) => {
    if (loading || optActive) return false;
    navigate({ tab: 'backtest' });
    setMode('backtest');
    applyConfig(cfg || {}, { forceTradeStart: !!cfg?.tradeStart });
    setCaseWarnings(null);
    setWatchContext(null);
    setStoredStability(null);
    pendingAutoRun.current = true;
    setAutoRunTick((t) => t + 1);
    return true;
  };

  // Stable for the memoised ScreenerPanel: the latest openScreenerTickerInBacktest through a ref.
  const screenerBacktestRef = useRef(null);
  const screenerStrategyBacktestRef = useRef(null);
  useEffect(() => {
    screenerBacktestRef.current = openScreenerTickerInBacktest;
    screenerStrategyBacktestRef.current = openScreenerStrategyBacktest;
  });
  const openScreenerBacktest = useCallback((t) => screenerBacktestRef.current?.(t), []);
  const openScreenerStrategyBacktestStable = useCallback((cfg) => screenerStrategyBacktestRef.current?.(cfg), []);

  // Deep link auto-run: once the form state set by openWatchInBacktest has rendered.
  useEffect(() => {
    if (!pendingAutoRun.current) return;
    pendingAutoRun.current = false;
    handleSubmit();
    // handleSubmit of this render holds the form just applied; only a new deep link re-runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunTick]);

  // A re-opened Helper run: once its auto-run ended, compare with the run's figures (§5.3) and resolve
  // the click ("Opening…" ends; a card marker when the numbers differ).
  useEffect(() => {
    const p = helperRunPending.current;
    if (!p) return;
    if (loading) { p.started = true; return; }
    if (!p.started && !error) return;
    helperRunPending.current = null;
    const cmp = p.started && results ? compareHelperRun(p.expected, results) : { differs: false };
    setHelperBanner({
      kind: 'run', runId: p.runId, createdAt: p.createdAt, differs: cmp.differs,
      text: cmp.differs ? differsText(cmp) : null, atRunStarts: runStarts,
    });
    p.resolve({ ok: true, mark: cmp.differs ? cardMarkText(cmp, toLocalIsoDate(new Date())) : null });
    // runStarts is read when the run ended
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, results, error]);

  // Toast click: open the Watchlist and mark the notification read.
  const handleOpenToast = (n) => {
    watchNotifications.dismiss(n.id);
    navigate({ tab: 'watchlist' });
    markNotificationRead(n.id).catch(() => {}).finally(() => watchNotifications.refresh());
  };

  const clearWatchPosition = () => {
    setWatchContext((c) => (c ? { ...c, initialPosition: null, edited: true } : c));
    setResults(null);
    clearSignalCharts();
  };

  // ---- Parameter profile of the current key (BA-021 §5.1) ----
  const strategyKey = useMemo(() => profileKey(selectedStrategies), [selectedStrategies]);
  // Where the constructed strategies of the form can run; a version not loaded (yet) and class strategies set no limit
  const limitedStrategies = Object.keys(selectedStrategies || {}).filter((k) => constructedVersions[k]?.rules)
    .map((k) => ({ name: strategyDisplayName(k, availableStrategies), rules: constructedVersions[k].rules }));
  const fitTfs = limitedStrategies.reduce((tfs, s) => {
    const can = runTimeframesOf(s.rules);
    return tfs.filter((tf) => can.includes(tf));
  }, timeframeCodes());
  const runTfProblem = runProblemText(limitedStrategies, timeFrame);
  // Names of the constructed strategies on screen, deleted ones too (labels only, minor #11)
  useConstructedNames([...Object.keys(selectedStrategies || {}), ...(strategyKey ? strategyKey.split('+') : [])],
    availableStrategies);
  const lookupKey = mode === 'optimize' && strategyKey && ticker && ticker.trim()
    ? `${ticker.trim()}|${strategyKey}|${timeFrame}` : null;

  // Lookup, debounced: Optimize mode only; 404 → no banner. A failed lookup is logged, not shown.
  useEffect(() => {
    if (!lookupKey) return undefined;
    let cancelled = false;
    const id = setTimeout(() => {
      const [t, k, tf] = lookupKey.split('|');
      getProfileByKey({ ticker: t, strategyKey: k, timeframe: tf })
        .then((profile) => { if (!cancelled) setProfileState({ lookupKey, profile }); })
        .catch((err) => {
          console.error('Failed to fetch the parameter profile:', err);
          if (!cancelled) setProfileState({ lookupKey, profile: null });
        });
    }, PROFILE_LOOKUP_DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(id); };
  }, [lookupKey, profileVersion]);

  const currentProfile = profileState && profileState.lookupKey === lookupKey ? profileState.profile : null;
  const appliedValid = !!(appliedProfile && currentProfile && appliedProfile.lookupKey === lookupKey
    && appliedProfile.profile.id === currentProfile.id && appliedProfile.profile.version === currentProfile.version);
  const profileBannerState = !currentProfile ? null
    : appliedValid
      ? (formMatchesSearchSpace(selectedStrategies, currentProfile.searchSpace) ? 'applied' : 'edited')
      : 'available';
  const currentProfilePeriod = currentProfile ? profileProvenance(currentProfile).period : null;
  // Sent with Optimize requests only together with channelStability (formatStrategyConfig).
  const appliedProfileRef = appliedValid && stabilitySettings.enabled
    ? { profileId: currentProfile.id, version: currentProfile.version, fitEnd: currentProfilePeriod?.fitEnd ?? null }
    : null;
  const formProfileChips = useMemo(
    () => (appliedValid ? profileChips(selectedStrategies, currentProfile.searchSpace) : null),
    [appliedValid, selectedStrategies, currentProfile]
  );
  const stabilityProfileBadge = appliedValid && stabilitySettings.enabled
    ? provisionalClean({
      startDay: toLocalIsoDate(startDate),
      endDay: toLocalIsoDate(endDate),
      tradeStartDay: tradeStartTouched && tradeStart ? toLocalIsoDate(tradeStart) : null,
      channelTimeFrame: stabilitySettings.channelTimeFrame,
    }, currentProfilePeriod)
    : null;

  // Applies a profile's search space to the form: min / max / step only (Q3), Optimize mode.
  const applyProfile = (profile) => {
    if (!profile || !lookupKey) return;
    const { next, missing } = searchSpaceToForm(selectedStrategies, profile.searchSpace);
    setSelectedStrategies(next);
    setRangeOrigin(Object.fromEntries(Object.keys(next).map((n) => [n, 'profile'])));
    setAppliedProfile({ lookupKey, profile, missing });
    suppressAutoApply.current = null;
    markWatchEdited();
    setResults(null);
    clearSignalCharts();
  };

  // Auto-apply when every strategy of the form still holds its untouched default ranges.
  useEffect(() => {
    if (!currentProfile || !lookupKey || appliedValid) return;
    if (suppressAutoApply.current === lookupKey) return;
    const names = Object.keys(selectedStrategies);
    if (names.length === 0 || !names.every((n) => rangeOrigin[n] === 'default')) return;
    applyProfile(currentProfile);
    // applyProfile only reads the state listed here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProfile, lookupKey, appliedValid, rangeOrigin, selectedStrategies]);

  const revertProfile = () => {
    setSelectedStrategies((prev) => withDefaultRanges(prev, availableStrategies));
    setRangeOrigin(Object.fromEntries(Object.keys(selectedStrategies).map((n) => [n, 'default'])));
    setAppliedProfile(null);
    suppressAutoApply.current = lookupKey;
    markWatchEdited();
    setResults(null);
    clearSignalCharts();
  };

  const removeProfile = async () => {
    if (!lookupKey) return;
    const [t, k, tf] = lookupKey.split('|');
    await deleteProfile({ ticker: t, strategyKey: k, timeframe: tf });
    setAppliedProfile(null);
    setScreeningView((v) => (v?.profile ? null : v));
    setProfileVersion((n) => n + 1);
  };

  const viewProfile = () => {
    if (!currentProfile?.result) return;
    setScreeningView({ result: currentProfile.result, jobId: null, profile: currentProfile, lookupKey });
  };

  // "Apply to Optimize form" of the Sensitivity view. A stored profile that is the current one is
  // applied as the profile (banner "applied"); a live screening fills the ranges only.
  const applyScreeningSearchSpace = (searchSpace) => {
    const sv = screeningView;
    if (sv?.profile && currentProfile && sv.profile.id === currentProfile.id && sv.profile.version === currentProfile.version) {
      applyProfile(currentProfile);
      return;
    }
    const { next } = searchSpaceToForm(selectedStrategies, searchSpace);
    setSelectedStrategies(next);
    setRangeOrigin(Object.fromEntries(Object.keys(next).map((n) => [n, 'screening'])));
    setAppliedProfile(null);
    markWatchEdited();
    setResults(null);
    clearSignalCharts();
  };

  // "Apply as Backtest values" of a top sample: values only (ranges kept, a fixed parameter follows its value), Backtest mode.
  const applyBacktestValues = (params) => {
    setSelectedStrategies((prev) => withParamValues(prev, params));
    setLoadSeq((n) => n + 1);
    setWatchContext(null);
    setMode('backtest');
    setResults(null);
    clearSignalCharts();
  };

  const screeningActive = optActive && jobKind === 'SCREENING';
  const screeningBatch = screeningActive
    ? batchInfo(optJob?.total, effectivePlan(screeningSettings, optJob?.timeFrame || timeFrame))
    : null;
  // The number the server or the range check refused, marked in its row; `at`: every refusal opens its row again
  const refusedNumber = errorState && errorForm === selectedStrategies
    ? (errorState.field ? { ...errorState.field, text: errorState.text } : refusedParam(errorState, selectedStrategies, constructedVersions)) : null;
  const refused = refusedNumber && { ...refusedNumber, at: errorState };
  const formGrid = useMemo(() => formGridSize(runStrategies), [runStrategies]);
  // Attempt counters (constructed strategies, Q14) refetch when a run starts / its result arrives.
  const attemptsRefresh = `${runStarts}-${results ? 'r' : ''}-${optJob?.status || ''}`;
  const formTunable = useMemo(() => tunableCount(runStrategies), [runStrategies]);
  // A stored-profile view belongs to its key; a live screening result stays until the next run.
  const showScreeningView = mode === 'optimize' && !!screeningView
    && (!screeningView.profile || screeningView.lookupKey === lookupKey);

  const showOptPanel = mode === 'optimize' && !!optJob;
  // Trading window line and warnings of the result on screen (absent from an older backend).
  const resultPrices = results?.chartDataDTO?.prices || [];
  // Stage B (F-B3b): `{text, message, code}` entries: the plain `warningItems` message, the code in an ⓘ
  const resultWarnings = useMemo(() => warningEntries(results?.warnings, results?.warningItems), [results]);
  // What "Load rates" of the result offers after a load (a new key per result: it starts anew)
  const runAgain = { againLabel: 'Run again', onAgain: () => handleSubmit(), disabled: loading || !!runBlocked };
  const optimizeAgain = useOptimizeRerun({
    jobId: mode === 'optimize' ? optJobId : null, results, config: optConfigRef.current, runAgain, setResults,
  });
  const resultRerun = mode === 'optimize' ? optimizeAgain : { key: `bt-${backtestRunSeq.current}`, ...runAgain };
  // The Helper is told the warnings of the result on screen
  useEffect(() => {
    recordWarnings(resultWarnings.map((w) => ({ code: w.code, message: w.message ?? w.text })), 'backtest');
  }, [resultWarnings]);
  // What the Helper is told about the Backtester (fields visible on screen only)
  useHelperScreenContext('backtest', () => {
    const trades = results && (Number.isFinite(results.profitableTradesCount) || Number.isFinite(results.lostTradesCount))
      ? (results.profitableTradesCount ?? 0) + (results.lostTradesCount ?? 0) : null;
    return {
      mode,
      ticker,
      timeframe: timeFrame,
      startDate: startDate ? toLocalIsoDate(startDate) : null,
      endDate: endDate ? toLocalIsoDate(endDate) : null,
      tradeStart: tradeStart ? toLocalIsoDate(tradeStart) : null,
      longOnly,
      objective: mode === 'optimize' ? (OBJECTIVES.find((o) => o.value === objective)?.label ?? objective) : null,
      strategies: Object.keys(selectedStrategies || {}).map((k) => strategyDisplayName(k, availableStrategies)),
      jobStatus: mode === 'optimize' ? (optJob?.status ?? null) : null,
      running: loading || null,
      hasResult: !!results,
      resultSummary: trades != null ? { closedLongTrades: trades, hasOpenPosition: results.hasOpenPosition === true } : null,
      // assistant stage 2 (REPLAY): the config of the Backtest result on screen and its three figures,
      // lifted to the snapshot's top level by helperContextStore (lastBar = the full bar timestamp)
      backtestConfig: mode === 'backtest' && results && backtestConfigRef.current ? backtestConfigRef.current : null,
      backtestSummary: mode === 'backtest' && results ? resultFigures(results) : null,
    };
  });
  // Next-bar trigger lines of the merged estimate for the main chart (null: older backend,
  // Optimize results - the chart then draws exactly as before)
  const resultTriggers = useMemo(
    () => chartTriggers(adaptNextTriggers(results?.nextTriggers)),
    [results]
  );
  // Save is offered whenever results are on screen: optimize mode needs the job with a result,
  // backtest mode the recorded config of the run.
  const canSaveCase = mode === 'optimize'
    ? !!optJobId && !!optJob?.hasResult
    : !!backtestConfigRef.current;

  const modeLocked = optActive ? 'An optimization is running — stop it or wait for it to finish'
    : channelPrep.finding ? 'Channels are being found for a run — cancel it or wait for it to finish' : undefined;
  const switchMode = (next) => {
    setMode(next);
    setResults(null);
    clearSignalCharts();
    if (!loading) channelPrep.reset(); // "Cancelled…" belongs to the form it was pressed in
  };

  // Backtest, Channels, Screener and Strategy constructor: kept alive once opened (TabPane). Downloader and Watchlist
  // are cheap and poll on their own, so they mount only while shown (as before).
  const renderKeptAlive = () => (
    <>
      <TabPane active={activeTab === 'backtest'}>{renderBacktest()}</TabPane>
      <TabPane active={activeTab === 'channels'}>
        <main className="flex-grow w-full px-4 py-8">
          <IndicatorsChartTab
            request={activeTab === 'channels' ? route.channels : null}
            onRequestChange={changeChannelsRequest}
          />
        </main>
      </TabPane>
      <TabPane active={activeTab === 'screener'}>
        <main className="flex-grow w-full px-4 py-8">
          <ScreenerPanel
            onOpenInChannels={openInChannels}
            onOpenInBacktest={openScreenerBacktest}
            onOpenStrategyBacktest={openScreenerStrategyBacktestStable}
            onSeenRuns={markScreenerRunsSeen}
            latestRunId={screenerLatest.latestRunId}
            route={activeTab === 'screener' ? route.screener : null}
            onRouteChange={changeScreenerRoute}
          />
        </main>
      </TabPane>
      <TabPane active={activeTab === 'constructor'}>
        <main className="flex-grow w-full px-4 py-8">
          <StrategyConstructorPanel
            route={activeTab === 'constructor' ? (route.constructed || { id: null }) : null}
            onRouteChange={changeConstructorRoute}
            onStrategiesChanged={reloadStrategies}
            tickers={availableTickers}
          />
        </main>
      </TabPane>
    </>
  );

  const renderMain = () => {
    switch (activeTab) {
      case 'downloader':
        return (
          <main className="flex-grow w-full px-4 py-8">
            <DownloaderPanel />
          </main>
        );
      case 'watchlist':
        return (
          <main className="flex-grow w-full px-4 py-8">
            {watchLinkError && (
              <div className="form-error mb-4" role="alert" data-testid="watch-link-error">{watchLinkError}</div>
            )}
            {watchLinkRemoved && !watchLinkError && (
              <div
                className="mb-4 p-3 rounded bg-gray-50 border border-gray-300 text-gray-800 text-sm"
                role="status"
                data-testid="watch-link-error"
                data-kind="removed"
              >
                <div>{watchLinkRemoved.message}</div>
                {watchLinkRemoved.openLabel && (
                  <button
                    type="button"
                    className="mt-2 px-3 py-1 rounded border border-gray-300 bg-white text-gray-800 hover:bg-gray-100 disabled:opacity-50"
                    onClick={openRemovedLinkCase}
                    disabled={watchLinkBusy}
                    title={watchLinkRemoved.caseName ? `Load the case "${watchLinkRemoved.caseName}" into the Backtest form` : 'Load the case into the Backtest form'}
                    data-testid="watch-link-open-case"
                  >
                    {watchLinkRemoved.openLabel}
                  </button>
                )}
              </div>
            )}
            {watchLinkBusy && <p className="mb-4 text-sm text-gray-500">Opening the watch in Backtest…</p>}
            <WatchlistPanel
              onOpenInBacktest={openWatchInBacktest}
              latestNotificationId={watchNotifications.latestId}
              onNotificationsChanged={watchNotifications.refresh}
            />
          </main>
        );
      default:
        return null;
    }
  };

  const renderBacktest = () => (
      // Full page width (like the other tabs): a fixed-width parameters column flush at the
      // left gutter, results take all the remaining width. Single column below lg. 410px is the
      // narrowest width (measured) at which the DateRangePicker quick-range buttons stay on one line.
      <main className="flex-grow w-full px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[410px_minmax(0,1fr)] gap-6">
          {/* Configuration Panel */}
          <div className="bg-white p-6 rounded-lg shadow">
            {/* Helper link banner (assistant stage 2, designer §3.3): stays until ✕ or the next run */}
            {helperBanner && !(helperBanner.kind === 'run' && runStarts !== helperBanner.atRunStarts) && (
              <div
                className={`mb-6 p-3 rounded border text-sm ${helperBanner.kind === 'error'
                  ? 'bg-red-50 border-red-300 text-red-800'
                  : helperBanner.differs ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-blue-50 border-blue-300 text-blue-900'}`}
                role={helperBanner.kind === 'error' ? 'alert' : 'status'} data-testid="backtest-helper-banner"
                data-kind={helperBanner.kind} data-differs={helperBanner.differs ? 'true' : 'false'}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    {helperBanner.kind === 'run' && (
                      <div>
                        ⓘ Helper run {helperBanner.runId}{helperBanner.createdAt ? ` · ${fmtBarTimestamp(helperBanner.createdAt)}` : ''} — settings filled from the Helper&apos;s run.
                      </div>
                    )}
                    {helperBanner.kind === 'run' && helperBanner.differs && <div className="mt-1">⚠ {helperBanner.text}</div>}
                    {helperBanner.kind !== 'run' && <div>{helperBanner.kind === 'error' ? '⚠' : 'ⓘ'} {helperBanner.text}</div>}
                  </div>
                  <button type="button" onClick={() => setHelperBanner(null)} className="opacity-70 hover:opacity-100"
                    aria-label="Close" title="Close">✕</button>
                </div>
              </div>
            )}
            {/* Watch run banner (deep link from the Watchlist) */}
            {watchContext && (
              <div className="mb-6 p-3 rounded bg-blue-50 border border-blue-300 text-blue-900 text-sm" role="status" data-testid="watch-banner">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-medium">Watch run «{watchContext.watchName}»</span>
                    {watchContext.mode && <> · {modeLabel(watchContext.mode)}</>}
                    {watchContext.initialPosition ? (
                      <div data-testid="watch-banner-position">
                        Seeded position: LONG from {fmtDay(watchContext.initialPosition.entryDate)} at{' '}
                        {fmtPrice(watchContext.initialPosition.entryPrice)}
                      </div>
                    ) : (
                      <div>Starts flat{watchContext.tradeStart ? ` · trading from ${fmtDay(watchContext.tradeStart)}` : ''}</div>
                    )}
                    {watchContext.edited && (
                      <div className="mt-1 text-amber-800" data-testid="watch-banner-edited">
                        Edited — the run may not match the watch.
                      </div>
                    )}
                    {mode === 'optimize' && watchContext.initialPosition && (
                      <div className="mt-1 text-amber-800">The seeded position is not used in Optimize.</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setWatchContext(null)}
                    className="text-blue-700 hover:text-blue-900 leading-none"
                    aria-label="Close the watch run"
                    title="Close (keeps the form)"
                    data-testid="watch-banner-close"
                  >
                    ✕
                  </button>
                </div>
                {watchContext.initialPosition && (
                  <button
                    type="button"
                    onClick={clearWatchPosition}
                    className="mt-2 py-0.5 px-2 text-xs border border-blue-600 text-blue-700 rounded bg-white hover:bg-blue-100"
                    data-testid="watch-banner-clear-position"
                  >
                    Clear position
                  </button>
                )}
              </div>
            )}

            {caseWarnings && (
              <div className="mb-6 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="status">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">
                    {caseWarnings.every(isChannelSemanticsWarning)
                      ? 'The saved case was computed with the old channel semantics:'
                      : caseWarnings.some(isChannelSemanticsWarning)
                        ? 'The saved case was adjusted to the current strategies and channel semantics:'
                        : 'The saved case was adjusted to the current strategies:'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCaseWarnings(null)}
                    className="text-amber-700 hover:text-amber-900 leading-none"
                    aria-label="Dismiss"
                    title="Dismiss"
                  >
                    ✕
                  </button>
                </div>
                <ul className="mt-1 list-disc pl-5">
                  {caseWarnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </div>
            )}

            {/* Mode Toggle */}
            <div className="mb-6">
              <div className="flex border-2 border-blue-600 rounded overflow-hidden">
                <button
                  type="button"
                  className={mode === 'backtest'
                    ? 'flex-1 py-2 text-sm font-semibold bg-blue-600 text-white'
                    : 'flex-1 py-2 text-sm font-medium bg-white text-blue-600 hover:bg-blue-50 disabled:text-gray-400 disabled:hover:bg-white'}
                  onClick={() => switchMode('backtest')}
                  disabled={optActive || channelPrep.finding}
                  title={modeLocked}
                >
                  Backtest
                </button>
                <button
                  type="button"
                  className={mode === 'optimize'
                    ? 'flex-1 py-2 text-sm font-semibold bg-blue-600 text-white'
                    : 'flex-1 py-2 text-sm font-medium bg-white text-blue-600 hover:bg-blue-50 disabled:text-gray-400 disabled:hover:bg-white'}
                  onClick={() => switchMode('optimize')}
                  disabled={channelPrep.finding}
                  title={channelPrep.finding ? modeLocked : undefined}
                >
                  Optimize
                </button>
                <button
                  type="button"
                  className={mode === 'signals'
                    ? 'flex-1 py-2 text-sm font-semibold bg-blue-600 text-white'
                    : 'flex-1 py-2 text-sm font-medium bg-white text-blue-600 hover:bg-blue-50 disabled:text-gray-400 disabled:hover:bg-white'}
                  onClick={() => switchMode('signals')}
                  disabled={optActive || channelPrep.finding}
                  title={modeLocked
                    || 'Each strategy\'s own signals on its own chart, and the merged result'}
                  data-testid="mode-signals"
                >
                  Signals
                </button>
              </div>
              {mode === 'optimize' && (
                <p className="mt-1 text-xs text-gray-500">Set Min/Max/Step for each parameter to grid-search the best combination.</p>
              )}
              {mode === 'signals' && (
                <p className="mt-1 text-xs text-gray-500">One chart per strategy with its own signals, and the merged result below. No PnL.</p>
              )}
            </div>

            <form onSubmit={handleSubmit} noValidate>
              {/* Ticker and TimeFrame */}
              <div className="mb-6">
                <label htmlFor="ticker-input" className="block text-sm font-medium text-gray-700 mb-2">Ticker</label>
                <TickerCombobox
                  id="ticker-input"
                  value={ticker}
                  onChange={(val) => { setTicker(val); setWatchContext(null); setResults(null); setStoredStability(null); clearSignalCharts(); }}
                  tickers={availableTickers}
                />
              </div>
              
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Time Frame</label>
                <select
                  value={timeFrame}
                  onChange={(e) => handleTimeFrameChange(e.target.value)}
                  className="w-full p-2 border rounded"
                  aria-describedby={runTfProblem ? 'time-frame-why' : undefined}
                  data-testid="backtest-tf"
                >
                  {timeframeCodes().map((tf) => (
                    <option key={tf} value={tf}>{timeframeLabel(tf)}{fitTfs.includes(tf) ? '' : ' (not for these strategies)'}</option>
                  ))}
                </select>
                {runTfProblem && <p id="time-frame-why" className="mt-1 text-xs text-amber-700" data-testid="backtest-tf-why">{runTfProblem}</p>}
              </div>

              {/* Saved cases of the form's ticker + time frame (owner 2026-12-10: under Ticker / Time Frame).
                  Inside the form: every panel button is type="button"; the Create watch dialog is portalled. */}
              <SavedCasesPanel
                ticker={ticker}
                timeframe={timeFrame}
                casesVersion={casesVersion}
                onChanged={bumpCasesVersion}
                onLoad={handleLoadCase}
                disabled={loading}
                runStarts={runStarts}
                onOpenWatchlist={openWatchlistTab}
              />

              {/* Long only toggle */}
              <div className="mb-6">
                <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={longOnly}
                    onChange={(e) => { markWatchEdited(); setLongOnly(e.target.checked); setResults(null); clearSignalCharts(); }}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  Long only
                </label>
                <p className="mt-1 text-xs text-gray-500">Ignore short signals; only the long leg is evaluated.</p>
              </div>

              {/* Optimization objective (Optimize mode only; not sent otherwise) */}
              {mode === 'optimize' && (
                <div className="mb-6">
                  <label htmlFor="objective-select" className="block text-sm font-medium text-gray-700 mb-2">Optimize for</label>
                  <select
                    id="objective-select"
                    data-testid="objective-select"
                    value={objective}
                    onChange={(e) => { setObjective(e.target.value); setResults(null); }}
                    className="w-full p-2 border rounded"
                    title={selectedObjective?.description}
                  >
                    {OBJECTIVES.map((o) => (
                      <option key={o.value} value={o.value} title={o.description}>{o.label}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-gray-500">{selectedObjective?.description}</p>
                </div>
              )}

              {/* Parameter stability by channel (Optimize mode only; not sent otherwise) */}
              {mode === 'optimize' && (
                <StabilitySettings
                  settings={stabilitySettings}
                  onChange={(next) => { setStabilitySettings(next); setResults(null); }}
                  strategyTimeFrame={timeFrame}
                  disabled={optActive}
                  profileBadge={stabilityProfileBadge}
                />
              )}

              {/* Parameter screening (Optimize mode only): its own job, its own objective */}
              {mode === 'optimize' && (
                <ScreeningSettings
                  settings={screeningSettings}
                  onChange={setScreeningSettings}
                  timeFrame={timeFrame}
                  grid={formGrid}
                  tunable={formTunable}
                  stability={stabilitySettings}
                  onRun={handleScreen}
                  disabled={loading || optActive || !!runBlocked}
                  activeJob={screeningActive ? optJob : null}
                />
              )}

              {/* Date Range Picker */}
              <DateRangePicker
                startDate={startDate}
                endDate={endDate}
                onStartDateChange={handleStartDateChange}
                onEndDateChange={handleEndDateChange}
                zone={exchangeZoneForTicker(ticker)}
                tradeStart={effectiveTradeStart}
                onTradeStartChange={handleTradeStartChange}
                onTradeStartReset={handleTradeStartReset}
                tradeStartHint={tradeStartHint}
              />
              
              {/* Strategy Selector */}
              <div className="mb-6">
                <h3 className="text-lg font-medium text-gray-900 mb-3">Strategies</h3>
                <StrategySelector
                  availableStrategies={availableStrategies}
                  onAddStrategy={handleAddStrategy}
                />
              </div>
              
              {/* Parameter profile of the key (Optimize mode only) */}
              {mode === 'optimize' && currentProfile && profileBannerState && (
                <ProfileBanner
                  profile={currentProfile}
                  state={profileBannerState}
                  missing={appliedValid ? withoutFixedConditionNumbers(appliedProfile.missing, selectedStrategies, constructedVersions) : []}
                  onApply={() => applyProfile(currentProfile)}
                  onRevert={revertProfile}
                  onDelete={removeProfile}
                  onView={currentProfile.result ? viewProfile : null}
                  busy={loading || optActive}
                />
              )}

              {/* Selected Strategies Configuration */}
              {Object.keys(selectedStrategies).length > 0 && (
                <div className="mb-6">
                  <h3 className="text-lg font-medium text-gray-900 mb-3">Configure Strategies</h3>
                  <StrategyConfig
                    selectedStrategies={selectedStrategies}
                    onRemoveStrategy={handleRemoveStrategy}
                    onUpdateParam={handleUpdateParam}
                    onReplaceParams={handleReplaceParams}
                    loadSeq={loadSeq}
                    mode={mode}
                    timeFrame={timeFrame}
                    profileChips={mode === 'optimize' ? formProfileChips : null}
                    availableStrategies={availableStrategies}
                    onUpdateVersion={handleUpdateConstructedVersion}
                    ticker={ticker}
                    attemptsRefresh={attemptsRefresh}
                    refused={refused}
                  />
                </div>
              )}
              
              {runBlocked && (
                <div className="mb-3 p-3 rounded bg-red-50 border border-red-300 text-red-800 text-sm" role="alert" data-testid="case-run-blocked">
                  {runBlocked} Remove that strategy (or load another case) to run.
                </div>
              )}

              {/* Submit Button */}
              <button
                ref={runButtonRef}
                type="submit"
                disabled={loading || Object.keys(selectedStrategies).length === 0 || !!runBlocked}
                title={runBlocked || undefined}
                className="w-full bg-blue-600 text-white py-2 px-4 rounded hover:bg-blue-700 disabled:bg-gray-400"
                data-testid="run-submit"
              >
                {loading
                  ? (mode === 'optimize'
                    ? (jobKind === 'SCREENING'
                      ? (optActive && Number.isFinite(optJob?.percent) ? `Screening… ${Math.floor(optJob.percent)} %` : 'Screening…')
                      : (optActive && Number.isFinite(optJob?.percent) ? `Optimizing… ${Math.floor(optJob.percent)} %` : 'Optimizing…'))
                    : (channelPrep.buttonText ?? 'Processing…'))
                  : (mode === 'optimize' ? 'Run Optimization' : mode === 'signals' ? 'Show Signals' : 'Run Backtest')}
              </button>
              
              {error && (
                <div className="form-error" role="alert">
                  {error}
                  <AskHelperLink text={error} reason={errorReason} source={mode === 'optimize' ? 'Optimize' : mode === 'signals' ? 'Signals' : 'Backtest'} />
                  {/* Stage 3a hints (reviewer #35): the same as in the constructor, for a constructed strategy */}
                  {Object.keys(selectedStrategies).some((k) => isConstructedKey(k)) && constructedErrorHint(error, errorReason) && (
                    <div className="mt-1 text-xs font-normal" data-testid="constructed-error-hint">{constructedErrorHint(error, errorReason)}</div>
                  )}
                </div>
              )}
              {error && isMinimalIndicatorsError(error) && ticker && (
                <PrepareStrategiesHint key={ticker} ticker={ticker.trim()} />
              )}
            </form>
          </div>
          
          {/* Results Panel */}
          <div className="min-w-0">
            <ChannelPrepPanel
              prep={channelPrep}
              form={formSignature}
              hasPrevious={mode === 'signals' ? !!signalCharts : !!results}
              returnFocus={returnFocusToRun}
              onConfirm={() => { stopFocus.current = mode === 'optimize'; }}
            />
            {/* Optimize mode: live progress of the async job; after it ends, the collapsed run
                (final best card + log) stays above the result until the next run. */}
            {showOptPanel && (
              <div className={results || showScreeningView || (mode === 'optimize' && storedStability) ? 'mb-6' : ''}>
                <OptimizationProgress
                  job={optJob}
                  logLines={optLog}
                  logTruncated={optLogTruncated}
                  onStop={handleStopOptimization}
                  stopping={stopRequested}
                  warning={optWarning}
                  notice={optNotice}
                  lost={optLost}
                  batch={screeningBatch}
                  stopFocus={stopFocus}
                />
              </div>
            )}
            {mode === 'signals' ? (
              signalCharts ? (
                <div className="bg-white p-6 rounded-lg shadow">
                  <h2 className="text-xl font-bold mb-4">
                    Signals for {signalCharts.charts.ticker || ticker}
                    {signalCharts.charts.timeFrame && (
                      <span className="text-base font-normal text-gray-500"> · {timeframeLabel(signalCharts.charts.timeFrame)}</span>
                    )}
                  </h2>
                  <SignalChartsView key={signalCharts.seq} charts={signalCharts.charts} />
                </div>
              ) : !channelPrep.state.shown && (
                <div className="bg-white p-6 rounded-lg shadow flex items-center justify-center h-64">
                  <p className="text-gray-500">
                    {loading ? 'Processing your request...' : 'Configure strategies and press Show Signals'}
                  </p>
                </div>
              )
            ) : showScreeningView ? (
              <SensitivityView
                key={screeningView.jobId ? `job-${screeningView.jobId}` : `profile-${screeningView.profile?.id}-${screeningView.profile?.version}`}
                result={screeningView.result}
                jobId={screeningView.jobId}
                profile={screeningView.profile}
                onApply={applyScreeningSearchSpace}
                onApplyBacktestValues={applyBacktestValues}
                onSaved={() => setProfileVersion((n) => n + 1)}
                onClose={screeningView.profile ? () => setScreeningView(null) : null}
                busy={loading || optActive}
              />
            ) : results ? (
              <div className="bg-white p-6 rounded-lg shadow">
                {mode === 'optimize' && optBanner && (
                  <div className="mb-4 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm font-medium" role="status">
                    {optBanner}
                  </div>
                )}
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <h2 className="text-xl font-bold">
                    {mode === 'optimize' ? 'Optimization Results' : 'Results'} for {results.ticker}
                  </h2>
                  {canSaveCase && (
                    <SaveCaseControl
                      key={mode === 'optimize' ? `job-${optJobId}` : `bt-${backtestRunSeq.current}`}
                      mode={mode}
                      jobId={optJobId}
                      getConfig={() => backtestConfigRef.current}
                      onSaved={bumpCasesVersion}
                      getCaseMeta={() => (mode === 'optimize'
                        ? { ticker, timeframe: timeFrame, longOnly, startDate: toLocalIsoDate(startDate) }
                        : null)}
                      onOpenWatchlist={openWatchlistTab}
                    />
                  )}
                </div>
                

                {/* Trading window (screener tradeStart): the backend's first bar of the window, shown
                    only when the run had a tradeStart. Bars before it are warm-up (shaded). */}
                {results.tradeStart && results.windowStart && (
                  <p className="mb-3 text-sm text-gray-600" data-testid="trading-window">
                    <span className="font-medium text-gray-800">Trading window:</span>{' '}
                    {fmtBarTimestamp(results.windowStart)}
                    {resultPrices.length > 0 && <> → {fmtBarTimestamp(resultPrices[resultPrices.length - 1].date)}</>}
                    {resultPrices.length > 0 && <> · warm-up from {fmtBarTimestamp(resultPrices[0].date)}</>}
                  </p>
                )}

                {/* Seeded entry of a watch run (StrategyResultDTO.seededEntry; absent on an older backend) */}
                {results.seededEntry && (
                  <p className="mb-3 text-sm text-gray-600" data-testid="seeded-entry">
                    <span className="font-medium text-gray-800">Seeded entry (your position):</span>{' '}
                    {fmtBarTimestamp(results.seededEntry.date)} @ {fmtPrice(results.seededEntry.price)}
                  </p>
                )}

                {/* Backend warnings (e.g. a short warm-up before tradeStart): informational only */}
                {resultWarnings.length > 0 && (
                  <div
                    className="mb-4 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm"
                    role="status"
                    data-testid="result-warnings"
                  >
                    {resultWarnings.map((w, i) => <WarningLine key={i} entry={w} testId="result-warning" />)}
                    {/* A rule lacked the yield: only a new run tells */}
                    <LoadRates key={resultRerun.key} warnings={resultWarnings} {...runAgain} />
                  </div>
                )}

                {/* Results area - the element fullscreened by the toggle. In fullscreen the charts
                    fill the first screen and StrategyResults follows below at full width. */}
                <div ref={setChartAreaNode} className={isFullscreen ? 'chart-fullscreen-active' : ''}>
                  {/* Toolbar: indicator picker + fullscreen toggle (also inside fullscreen) */}
                  <div ref={setChartToolbarNode} className={`chart-toolbar${channelSource || yieldIntervals.intervals ? ' chart-toolbar--wrap' : ''}`}>
                    <IndicatorPicker
                      seriesList={indicatorSeriesList}
                      showIndicators={showIndicators}
                      onToggleShow={setShowIndicators}
                      selectedIds={selectedIndicatorIds}
                      onToggleSeries={toggleIndicatorSeries}
                      onToggleGroup={toggleIndicatorGroup}
                    />
                    {channelSource && (
                      <ChannelLayerControl
                        source={channelSource}
                        sources={channelSources}
                        selectedIndex={channelSourceIndex}
                        onSelectSource={selectChannelSource}
                        tradeChannels={tradeChannels.length > 0
                          ? { count: tradeChannels.length, on: tradeChannelsOn, onToggle: setTradeChannelsOn } : null}
                        tradeChannelsMissing={tradeChannelsAbsent}
                        enabled={channelLayerOn}
                        onToggle={setChannelLayerOn}
                        view={channelLayerView}
                        onViewChange={setChannelLayerView}
                        layer={channelLayer}
                        onOpenChart={() => openStrategyChannels(channelSource)}
                      />
                    )}
                    <IntervalLayerControl intervals={yieldIntervals.intervals} on={yieldIntervals.on}
                      onToggle={yieldIntervals.setOn} rerun={resultRerun} />
                    <button
                      type="button"
                      className="fullscreen-toggle-btn"
                      onClick={toggleFullscreen}
                      title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    >
                      {isFullscreen ? '⤢ Exit Fullscreen' : '⛶ Fullscreen'}
                    </button>
                  </div>

                  {ruleValuesNotes.length > 0 && (
                    <div className="mb-2 text-xs" data-testid="rule-values-notes">
                      {ruleValuesNotes.map((n) => (
                        <div key={n.key} className={n.warn ? 'text-amber-700' : 'text-gray-600'} data-testid={`rule-values-note-${n.key}`}>{n.text}</div>
                      ))}
                    </div>
                  )}

                  {/* Chart */}
                  <div className="mb-6">
                    <ReporterStyleChart
                      data={results.chartDataDTO}
                      width={isFullscreen ? fullscreenChartWidth : 1200}
                      height={isFullscreen ? fullscreenChartHeight : 600}
                      fitHeight={isFullscreen}
                      visibleSeries={visibleIndicatorSeries}
                      indicatorSelection={indicatorSelection}
                      longLegOnly={results.longOnly !== true && results.chartDataDTO?.includesShortSignals !== true}
                      windowStart={results.windowStart ?? null}
                      focusDate={mode === 'backtest' && watchContext && !watchContext.edited ? watchContext.focusBarDate : null}
                      nextTriggers={resultTriggers}
                      channelTree={channelSource && channelLayerOn && channelLayer.channels.length > 0 ? channelLayer.channels : null}
                      tradeChannels={tradeChannelsOn && tradeChannels.length > 0 ? tradeChannels : null}
                      barChannelSources={barSources}
                      timeFrame={resultTimeFrame}
                      intervalShading={yieldIntervals.shading}
                      onOpenLevels={runLevels ? () => navigate({ tab: 'channels', channels: levelsRequestFromStrategy(runLevels) }) : null}
                    />
                  </div>

                  {/* Results Summary - same element position in and out of fullscreen, so its
                      active tab survives the toggle */}
                  <StrategyResults
                    results={results}
                    mode={mode}
                    constructed={{
                      config: mode === 'optimize' ? optConfigRef.current : backtestConfigRef.current,
                      availableStrategies,
                      refreshKey: attemptsRefresh,
                    }}
                    fileContext={{ ticker, timeFrame, selectedStrategies, startDate, endDate }}
                    rerun={resultRerun}
                    stability={results.channelStability ? {
                      baseConfig: stabilityBaseConfig,
                      onApplyParams: (params) => applyStabilityParams(stabilityBaseConfig, params),
                      busy: loading || optActive,
                      totalCombinations: Number.isFinite(optJob?.total) ? optJob.total : null,
                    } : null}
                  />
                </div>
              </div>
            ) : mode === 'optimize' && storedStability && !optActive ? (
              <ChannelStabilityView
                key={`stored-${storedStability.stability?.snapshot?.detectedAt || ''}-${storedStability.name || ''}`}
                stability={storedStability.stability}
                baseConfig={storedStability.config}
                onApplyParams={(params) => applyStabilityParams(storedStability.config, params)}
                stored={{ name: storedStability.name, savedAt: storedStability.savedAt }}
                onRedetect={storedStability.config ? handleRedetect : null}
                busy={loading || optActive}
              />
            ) : !showOptPanel && !channelPrep.state.shown && (
              <div className="bg-white p-6 rounded-lg shadow flex items-center justify-center h-64">
                <p className="text-gray-500">
                  {loading ? 'Processing your request...' : 'Configure and run a strategy to see results'}
                  {!loading && storedStability && mode !== 'optimize' && (
                    <span className="block mt-2 text-sm" data-testid="stored-stability-hint">
                      The loaded case has a stored channel-stability result — switch to Optimize to view it.
                    </span>
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
  );

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">
      <Header
        activeTab={activeTab}
        onChangeTab={changeTab}
        helper={helper.visible ? { open: helper.open, title: helper.title, onToggle: helper.toggle } : null}
        watch={watchNotifications.available ? watchNotifications : null}
        screenerNew={screenerLatest.available && activeTab !== 'screener' ? screenerLatest.newCount : 0}
      />
      <WatchToasts
        toasts={watchNotifications.toasts}
        onOpen={handleOpenToast}
        onDismiss={watchNotifications.dismiss}
        onDismissAll={watchNotifications.dismissAll}
      />

      {renderKeptAlive()}
      {renderMain()}
      {helper.mounted && (
        <HelperPanel
          open={helper.open}
          onClose={helper.close}
          activeTab={activeTab}
          status={helper.status}
          onStatusRefresh={helper.refreshStatus}
          prefill={helper.prefill}
          onShowAction={onHelperShowAction}
        />
      )}

      <footer className="py-4 bg-gray-800 text-white text-center">
        <p>Strategy Backtesting Tool &copy; {new Date().getFullYear()}</p>
        <p className="text-xs mt-1">
          <a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener noreferrer" className="text-gray-300 underline hover:text-white">
            Third-party notices
          </a>
          {' · Charts by '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer" className="text-gray-300 underline hover:text-white">
            TradingView Lightweight Charts™
          </a>
        </p>
      </footer>
    </div>
  );
};

export default App;