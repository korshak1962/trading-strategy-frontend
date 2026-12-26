// src/components/ReporterStyleChart.jsx
import { useEffect, useId, useLayoutEffect, useRef, useState, useCallback, useMemo } from 'react';
import './ReporterStyleChart.css';
import PriceChart from './charts/PriceChart';
import PnLChart from './charts/PnLChart';
import CumulativePnLChart from './charts/CumulativePnLChart';
import IndicatorChart from './charts/IndicatorChart';
import ChartTooltip from './charts/ChartTooltip';
import Crosshair from './charts/Crosshair';
import RangeSlider, { RANGE_SLIDER_HEIGHT, RANGE_SLIDER_DATES_HEIGHT } from './charts/RangeSlider';
import VoteStrip from './charts/VoteStrip';
import {
  findMinMaxPriceRange, deriveSignalTradeIndex, signalKey, plotDateRange, DATE_AXIS_BAND,
  timeToX, xToTime, timeToZoomCoord, zoomCoordToTime, slotWidthPx
} from '../utils/ChartDrawingUtils';
import { pointsForSeries, seriesLabel } from '../utils/indicatorSeries';
import {
  isPricePaneSeries, buildSubPanes, ruleValueAtMs, isProvisionalAtMs, RULE_KIND, LEGACY_PANE
} from '../utils/ruleSeries';
import { buildChecklistModel, checklistAt } from '../utils/ruleChecklist';
import { LEVEL_ZONE_DESCRIPTIONS, NEXT_BAR_DESCRIPTIONS } from '../utils/indicatorDescriptions';
import './nextTriggers/nextBarCard.css';
import { triggerPlacement } from './nextTriggers/nextTriggersAdapter';
import IndicatorPicker from './IndicatorPicker';
import {
  extractTradesFromSignals, cumulativeClosedPnLByBar, barIndexAtOrAfter, preWindowSpan, initialWindowRange,
  stabilityBandSpan, stabilityInitialRange
} from '../utils/ChartDataUtils';
import { parseExchangeTs, fmtExchangeIntl } from '../utils/dates';
import { useElementSize } from '../hooks/useElementSize';
import {
  buildLevelZoneRuns, hasLevelZones, clampNearestN, LEVEL_ZONES_MAX_N, LEVEL_ZONES_DEFAULT_SETTINGS,
  describeZone, levelZoneSettingsFromStored, levelZoneSettingsToStore
} from '../utils/levelZones';
import InfoTooltip from './common/InfoTooltip';
import { visibleTradeChannels, tradeChannelsAt, TRADE_CHANNELS_MAX_DRAWN } from '../utils/channelLayer';
import { recordedChannels, recordedLines, fetchedLines, channelStatusText } from '../utils/barChannels';
import { isClick, signalHitRadius, toggleBar, stepBar, viewWithBar, keyIsForeign, clickHelpText } from '../utils/barSelection';
import { useBarChannels } from '../hooks/useBarChannels';
import { useEscapeLayer } from '../hooks/useEscapeLayer';
import BarDecisionPanel from './charts/BarDecisionPanel';
import { panelDate } from '../utils/barChannels';
import { periodSoFar, timeframeLabel } from '../api/timeframes';

// Pane canvases, top to bottom - used to tell which pane the cursor is over.
const PANE_CANVASES = [
  { pane: 'price', selector: '.price-chart-canvas' },
  { pane: 'votes', selector: '.vote-strip-canvas' },
  { pane: 'trade', selector: '.pnl-chart-canvas' },
  { pane: 'cumulative', selector: '.cumulative-pnl-chart-canvas' },
  // Every sub-pane (legacy indicators + one per rule pane key): pane `indicator:<data-pane>`
  { pane: 'indicator', selector: '.indicator-chart-canvas', many: true },
];

// "Wed 2023-01-11", with the time for a bar inside the day, of a bar time (exchange-local fields carried as UTC, utils/dates).
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const barMoment = (date, timeframe) => `${WEEKDAYS[date.getUTCDay()]} ${panelDate(date.toISOString(), timeframe)}`;

// Extra hit width (px, each side) around a trade bar - a 1-2 bar trade is only a few px wide.
const TRADE_HIT_SLOP_PX = 4;
// Past this distance from the container's right edge the tooltip opens to the left of the cursor.
const TOOLTIP_FLIP_MARGIN_PX = 270;
// Same, for a tooltip carrying level zone blocks (wider, see .chart-tooltip--zones).
const TOOLTIP_FLIP_MARGIN_ZONES_PX = 340;
// Height the range slider (under the price pane) takes out of the `height` budget (track + its
// date row + container flex gap), so the stack still fits the height the fullscreen layout passes in.
const RANGE_SLIDER_BLOCK_PX = RANGE_SLIDER_HEIGHT + 2 + RANGE_SLIDER_DATES_HEIGHT + 16;
// Mouse events inside the range slider belong to the slider (recharts Brush), not to the
// container's drag-zoom / crosshair handlers.
const isInRangeSlider = (target) => Boolean(target?.closest?.('.reporter-range-slider'));
// Likewise the level zone controls: clicking a checkbox / scrolling the N field must not start a
// drag-zoom, clear the signal selection or wheel-zoom the chart.
const isInLevelZoneControls = (target) => Boolean(target?.closest?.('.level-zones-controls'));
// Same for the price legend's toggles, the controls row's buttons and the floating exit button of
// the price-only fullscreen: a click on them is not a click on the chart (it would otherwise clear
// the selected signal or start a drag-zoom), and the wheel over them does not zoom.
const isInChartUi = (target) => Boolean(target?.closest?.('.price-legend, .chart-controls, .price-only-exit-btn, .bar-decision-panel'));
const isOnPriceOnlyExit = (target) => Boolean(target?.closest?.('.price-only-exit-btn'));
// The wheel zooms only over the panes and the range slider; over the controls, legend, titles or
// the signal-reason note it scrolls the page as usual.
const isWheelZoomTarget = (target) => Boolean(target?.closest?.('.chart-wrapper, .reporter-range-slider'));
// fitHeight mode: initial guess for the chart's non-pane chrome (controls row, pane titles, flex
// gaps, padding, wrapper borders); replaced by the measured value after the first layout.
const DEFAULT_FIT_CHROME_PX = 250;
// fitHeight mode: smallest pane budget. With the shares below, 400 keeps the price pane >= 220px
// (0.55 * 400; 0.70 * 400 = 280 without the indicator pane) and every sub-pane >= 60px
// (0.15 * 400). On a short screen the block then grows past the first screen and the fullscreen
// container scrolls; on a tall screen the budget is above it and the block fills the screen exactly.
const MIN_FIT_PANE_BUDGET_PX = 400;
// Level zone display settings (N nearest, weak zones, all strong zones), remembered per browser.
const LEVEL_ZONES_STORAGE_KEY = 'reporterChart.levelZones.v1';
const NO_RUNS = [];
// Zone hit test (tooltip): extra px around a zone band, so a thin band can still be hovered.
const ZONE_HIT_SLOP_PX = 4;
// Escape layers (utils/escapeStack.js): the chart used last clears its selection before anything
// else on the page but a dialog; price-only is the next one out.
const ESCAPE_SELECTION_ACTIVE = 25;
const ESCAPE_PRICE_ONLY = 22;
const ESCAPE_SELECTION_IDLE = 5;
// Price-only fullscreen: its exit button sits in the top right corner, the tooltip goes below it
const PRICE_ONLY_EXIT_PX = 44;
const NONE = [];

// Value of every series at each bar time, built once per result: Map<seriesId, Map<ms, number>>
// (seriesId = `${kind}:${name}`, see indicatorSeries.js). The tooltip reads it on every mouse move
// instead of scanning the point lists.
const buildSeriesValueIndex = (data) => {
  const index = new Map();
  const add = (kind, source) => {
    Object.entries(source || {}).forEach(([name, points]) => {
      const byMs = new Map();
      (points || []).forEach(point => {
        const ms = parseExchangeTs(point.date).getTime();
        if (!Number.isNaN(ms) && typeof point.value === 'number' && !Number.isNaN(point.value)) {
          byMs.set(ms, point.value);
        }
      });
      index.set(`${kind}:${name}`, byMs);
    });
  };
  add('price', data?.priceIndicators);
  add('sub', data?.indicators);
  return index;
};

// Vertical (price-axis) zoom. The value-axis labels sit at the left of the price pane (drawValueAxis
// draws them from x=18, ~35px wide); this strip is the "price axis" the drag / wheel / double-click
// gestures act on.
const PRICE_AXIS_HIT_PX = 56;
// Axis drag: range factor per px dragged (exp, so up and down are symmetric). Drag up = zoom in.
const Y_DRAG_SENSITIVITY = 0.006;
// Wheel step for the price axis, same 15% as the horizontal wheel zoom, per WHEEL_NOTCH_PX of
// wheel delta - so a trackpad pinch (a stream of small Ctrl+wheel deltas) zooms smoothly instead
// of 15% per event. One event is capped at Y_WHEEL_MAX_NOTCHES notches.
const Y_WHEEL_FACTOR = 1.15;
const WHEEL_NOTCH_PX = 100;
const Y_WHEEL_MAX_NOTCHES = 3;
// Vertical pan limit: at least this fraction of the price pane's height must stay over the
// auto-fit price range of the visible candles, so the candles cannot be panned out of sight.
const Y_PAN_MIN_OVERLAP = 0.1;
// Manual price span limits, relative to the auto-fit span of the visible candles.
const Y_MIN_SPAN_RATIO = 0.01;
const Y_MAX_SPAN_RATIO = 50;
// Price-only fullscreen: smallest price pane height.
const MIN_PRICE_ONLY_PANE_PX = 200;
// Fullscreen with two or more sub-panes (rule panes): smallest price pane height.
const MIN_FIT_MULTI_PANE_PRICE_PX = 320;
// ... and smallest sub-pane height there (4 panes in the 400 px minimum budget got 36 px each).
const MIN_FIT_SUB_PANE_PX = 60;
// Sub-panes lower than this drop the rotated axis title and, except the lowest, the date labels.
const SMALL_SUB_PANE_PX = 100;

// The zone settings (N, "Show weak zones") are stored; only `allStrong` ("All strong zones") is
// session-only: never read from nor written to storage (B4).
const loadLevelZoneSettings = () => {
  try {
    return levelZoneSettingsFromStored(window.localStorage.getItem(LEVEL_ZONES_STORAGE_KEY));
  } catch {
    return { ...LEVEL_ZONES_DEFAULT_SETTINGS };
  }
};

// The chart controls help row: open / closed is kept across reloads (shared by every chart).
const CHART_HELP_STORAGE_KEY = 'reporterChart.helpOpen';
const loadChartHelpOpen = () => {
  try {
    return window.localStorage.getItem(CHART_HELP_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};
const saveChartHelpOpen = (open) => {
  try {
    window.localStorage.setItem(CHART_HELP_STORAGE_KEY, open ? '1' : '0');
  } catch {
    // storage unavailable - the help just starts collapsed next time
  }
};

const saveLevelZoneSettings = (settings) => {
  try {
    window.localStorage.setItem(LEVEL_ZONES_STORAGE_KEY, levelZoneSettingsToStore(settings));
  } catch {
    // storage unavailable (private window, blocked site data) - the settings just aren't kept
  }
};

// Watch deep-link focus window (architect.md "Signal watch" §6.2): bars shown around the focus bar.
const FOCUS_BARS_BEFORE = 30;
const FOCUS_BARS_AFTER = 5;

/**
 * ReporterStyleChart component - Main container for financial charts with synchronized zoom
 * @param {Object} props - Component props
 * @param {Object} props.data - Chart data including prices, signals, indicators, priceIndicators
 * @param {number} props.width - Chart width
 * @param {number} props.height - Chart height: the panes + range slider budget, or with
 *   `fitHeight` the total outer height of the whole chart block.
 * @param {boolean} [props.fitHeight] - fullscreen layout: the chart measures its own non-pane
 *   chrome (controls row, titles, gaps) and sizes the panes so the block is exactly `height` tall.
 * @param {Array<{id, name, kind, color}>} [props.visibleSeries] - indicator series to draw, from
 *   the shared IndicatorPicker. 'price' kind overlays the candles, 'sub' kind goes to the
 *   indicator pane (rendered only while at least one sub series is visible).
 * @param {boolean} [props.longLegOnly] - true when the result is NOT long-only but the chart data
 *   carries the long leg's signals only (an older backend without `data.includesShortSignals`),
 *   so the PnL pane titles say "(long leg)". When the backend merges the short leg's signals in
 *   (`data.includesShortSignals`) the caller passes false and the panes cover long + short.
 * @param {'full'|'signals'} [props.panes] - 'full' (Backtest / Optimize): price, trade PnL,
 *   cumulative PnL and indicator panes. 'signals' (Signals mode): price pane (+ vote strip) and the
 *   indicator pane only, no PnL panes.
 * @param {[Date, Date]|null} [props.dateRange] - controlled zoom window, used together with
 *   `onDateRangeChange` (Signals mode: one window shared by every pane). The parent owns it,
 *   including its initial full range. Without `onDateRangeChange` the chart keeps its own window
 *   (Backtest / Optimize, unchanged).
 * @param {(range: [Date, Date]) => void} [props.onDateRangeChange] - must be stable (a state setter)
 * @param {boolean} [props.showRangeSlider=true] - the range slider under the price pane (Signals
 *   mode shows it under the last pane only; always shown in price-only fullscreen)
 * @param {Array<{startMs, endMs, type}>|null} [props.votes] - Signals mode vote strip under the
 *   price pane (signalPanes.js normalizeVotes); null = no strip
 * @param {Array<{startMs, endMs, fill}>|null} [props.positionSpans] - Signals mode merged position
 *   shading (signalPanes.js normalizePositionSpans); null = no position shading
 * @param {boolean} [props.longOnly] - Signals mode: labels the ShortOpen vote as a long exit
 * @param {import('react').ReactNode} [props.priceTitle] - title left of the price legend
 * @param {boolean} [props.showInstructions=true] - the "ⓘ Chart controls" toggle in the controls row and
 *   the zoom / pan help row it opens (false: no help at all)
 * @param {string|null} [props.windowStart] - first bar of the trading window (screener tradeStart;
 *   StrategyResultDTO / SignalChartsDTO.windowStart). When it is after the first bar, the warm-up
 *   before it is shaded on every pane, and (own zoom only) a new result opens zoomed on the window
 *   with some warm-up context (ChartDataUtils.initialWindowRange); Reset Zoom shows the full range.
 *   Null / absent (older backend, no tradeStart) = no shading, full range, as before.
 * @param {Object} [props.indicatorSelection] - the shared indicator selection (App's
 *   useIndicatorSelection: seriesList, showIndicators, setShowIndicators, selectedIds, toggleSeries).
 *   Its 'price' series are listed in the legend right above the price pane, where each item also
 *   toggles its series - the same state as the IndicatorPicker, so the two stay in sync. Without
 *   it the legend lists only the visible price series, read-only.
 * @param {string|null} [props.focusDate] - Signal watch deep link: a bar's API timestamp. A new
 *   result (own zoom only) opens zoomed on [focus − 30 bars, focus + 5 bars] and selects the
 *   signal on that bar (the same selection as a click on it). Null = no focus.
 * @param {Object|null} [props.nextTriggers] - next-bar trigger lines of one estimate
 *   (nextTriggersAdapter.js chartTriggers: the merged one, or a Signals pane's strategy). When the
 *   next bar is not in the data and the window reaches the last bar, every pane's plot range gets
 *   one empty slot after the last bar and the lines are drawn there; when the last bar is the bar
 *   in progress (after the basis bar) they are drawn on it. null = nothing drawn, no slot (as before).
 * @param {boolean} [props.reserveNextBarSlot=false] - Signals mode: keep the empty slot after the
 *   last bar even without lines of this pane (another pane draws there), so the panes stay aligned
 * @param {{start: string, mid: string, end: string}|null} [props.stabilityBand] - Parameter stability
 *   by channel: the selected chain node (ChainNodeDTO start / mid / end, strategy-TF bars). Draws its
 *   Fit / Check halves and the midpoint line on the price pane, and a new band (or result) opens zoomed
 *   on the node plus 10 % of its length on the left. null = unchanged drawing.
 * @param {Array|null} [props.channelTree] - channel tree layer of a result with a channel strategy
 *   (utils/channelLayer.js, A or B view), drawn on the price pane; null = none (as before)
 * @param {Array|null} [props.tradeChannels] - chartDataDTO.tradeChannels of a constructed strategy
 *   with channel conditions, when the Trade channels checkbox is on: drawn on the trade bars of the
 *   visible window (at most TRADE_CHANNELS_MAX_DRAWN, else the clicked trade's), listed in the bar
 *   tooltip; null = none
 * @param {Array|null} [props.barChannelSources] - the channel sources a click on a candle reads
 *   (utils/barChannels.js barChannelSources); null / [] = no channel is asked for. A candle can be
 *   selected when there are sources or a rule checklist; otherwise only the signals can.
 * @param {Array|null} [props.ruleBarPrices] - the price list the rule series / rule checklist bar
 *   indices refer to (constructor preview: PreviewDTO.prices); null = data.prices. Constructed rule
 *   series (visibleSeries of kind 'rule') are drawn on the price pane (pane PRICE) or one sub-pane per
 *   pane key (at most MAX_SUB_PANES, then a "+N panes hidden" note); the bar tooltip lists their values
 *   and the rule checklist (data.ruleChecklist).
 * @param {string|null} [props.timeFrame] - the timeframe of the run shown: how the dates of its bars are written
 * @returns {JSX.Element}
 */
const ReporterStyleChart = ({
  data, width = 1200, height = 600, fitHeight = false, visibleSeries = [], longLegOnly = false,
  indicatorSelection = null, panes = 'full', dateRange: controlledDateRange = null, onDateRangeChange = null,
  showRangeSlider = true, votes = null, positionSpans = null, longOnly = false,
  priceTitle = 'Price Chart with Signals', showInstructions = true, windowStart = null,
  focusDate = null, nextTriggers = null, reserveNextBarSlot = false, stabilityBand = null,
  channelTree = null, tradeChannels = null, barChannelSources = null, ruleBarPrices = null, timeFrame = null
}) => {
  const fullPanes = panes !== 'signals';
  const containerRef = useRef(null);
  const legSuffix = longLegOnly ? ' (long leg)' : '';

  // Warm-up before the trading window, shaded on every pane (null = none).
  const warmupSpan = useMemo(() => preWindowSpan(data?.prices, windowStart), [data, windowStart]);

  // Stability band of the selected chain node (null = none). Keyed by its dates, so a parent that
  // rebuilds the band object each render does not re-zoom the chart.
  const stabilityKey = stabilityBand ? `${stabilityBand.start}|${stabilityBand.mid}|${stabilityBand.end}` : '';
  const stabilitySpan = useMemo(
    () => stabilityBandSpan(data?.prices, stabilityBand),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, stabilityKey]
  );

  // Closed trades, paired once and shared by the trade pane, the cumulative pane and the tooltip.
  const trades = useMemo(() => extractTradesFromSignals(data?.signals || []), [data]);

  // Realized cumulative PnL per price bar (cumulativeClosedPnLByBar): each trade's PnL is booked on the bar it closed on (the first bar
  // at/after its close date) and carried forward.
  const cumulativePoints = useMemo(() => {
    const prices = data?.prices || [];
    if (prices.length === 0) return [];
    const barTimes = prices.map(price => parseExchangeTs(price.date).getTime());
    const closes = trades.map(trade => {
      const index = barIndexAtOrAfter(barTimes, trade.closeDate.getTime());
      return { index: index === -1 ? barTimes.length - 1 : index, pnl: trade.pnl };
    });
    const cumulative = cumulativeClosedPnLByBar(barTimes.length, closes);
    // Running count of closed trades per bar, for the tooltip ("N closed trades so far")
    const closedCount = cumulativeClosedPnLByBar(barTimes.length, closes.map(({ index }) => ({ index, pnl: 1 })));
    return barTimes.map((ms, i) => ({ date: new Date(ms), value: cumulative[i], closedCount: closedCount[i] }));
  }, [data, trades]);

  // Split once per selection change - PriceChart / IndicatorChart key their draw effects on these.
  // Constructed rule series: PRICE pane ones join the price overlays, the others one sub-pane per pane
  // key (legacy indicators first, at most MAX_SUB_PANES; the rest are named in a note).
  const priceSeries = useMemo(() => visibleSeries.filter(isPricePaneSeries), [visibleSeries]);
  // A legacy sub series with no value at all (e.g. a run with rule panes only) gets no pane: no
  // empty "No indicator data" block under the rule panes.
  const subPanes = useMemo(() => buildSubPanes(visibleSeries, undefined, (series) => (data?.indicators?.[series.name] || [])
    .some((point) => typeof point?.value === 'number' && Number.isFinite(point.value))), [visibleSeries, data]);
  // Rule checklist of the hovered bar (constructed strategies), read from the result
  const checklistModel = useMemo(() => buildChecklistModel(data, ruleBarPrices), [data, ruleBarPrices]);

  // Legend next to the price pane: the shared selection (App's useIndicatorSelection) - or, without
  // one, a read-only list of the drawn series.
  const legendSelection = useMemo(() => indicatorSelection || {
    seriesList: visibleSeries,
    showIndicators: true,
    selectedIds: new Set(visibleSeries.map(series => series.id)),
  }, [indicatorSelection, visibleSeries]);

  // Level zones (only results that send levelZones[] - the others get no controls).
  // Selection per bar is done here, once per result/setting change, not on every redraw.
  const showLevelZoneControls = hasLevelZones(data);
  const [levelZoneSettings, setLevelZoneSettings] = useState(loadLevelZoneSettings);
  const updateLevelZoneSettings = useCallback((patch) => {
    setLevelZoneSettings(prev => ({ ...prev, ...patch }));
  }, []);
  // Persisted after commit, not inside the state updater (updaters must stay pure).
  useEffect(() => { saveLevelZoneSettings(levelZoneSettings); }, [levelZoneSettings]);
  // The N field's text while it is being edited (null = show the applied value). Lets the field be
  // cleared / retyped; the applied N only ever takes valid, clamped values. Typing a number applies
  // it at once; blur or Enter commits - an empty / invalid entry falls back to the last valid N.
  const [nearestNDraft, setNearestNDraft] = useState(null);
  const handleNearestNChange = useCallback((e) => {
    const raw = e.target.value;
    setNearestNDraft(raw);
    if (raw.trim() !== '' && Number.isFinite(Number(raw))) {
      updateLevelZoneSettings({ nearestN: clampNearestN(raw) });
    }
  }, [updateLevelZoneSettings]);
  const commitNearestN = useCallback(() => setNearestNDraft(null), []);
  const levelZoneRuns = useMemo(() => {
    if (!hasLevelZones(data)) return NO_RUNS;
    return buildLevelZoneRuns(data.prices, data.levelZones, levelZoneSettings);
  }, [data, levelZoneSettings]);
  // Series values by bar time, for the tooltip's indicator rows and the zone tooltip.
  const seriesValueIndex = useMemo(() => buildSeriesValueIndex(data), [data]);

  // Price-only fullscreen: just the price pane, its range slider and a floating exit button (✕)
  // filling the viewport - no controls row, legend, zone panel or reason note (screener
  // TASK_level_lines_always_zone_hover_fullscreen.md §F3; all of it comes back on exit, state kept).
  // Independent of App's "Fullscreen" (whole results area): it is a fixed overlay over the
  // viewport, and when nothing is natively fullscreen yet it also requests native fullscreen on
  // this container. Exits with its button, Esc, or whenever the native fullscreen state changes
  // away from this container (the browser eats Esc in native fullscreen and only reports the change).
  const [priceOnly, setPriceOnly] = useState(false);
  // Entered while another element (App's "Fullscreen") was natively fullscreen: then a real Esc is
  // taken by the browser and leaves that fullscreen too, so the button must not promise "Esc".
  const [priceOnlyNested, setPriceOnlyNested] = useState(false);
  // Read by measureFitChrome (a layout effect). Synced in a layout effect declared before it, so it
  // is already current when that effect runs in the same commit - not assigned during render.
  const priceOnlyRef = useRef(false);
  useLayoutEffect(() => { priceOnlyRef.current = priceOnly; }, [priceOnly]);
  const priceOnlyToggleRef = useRef(null);
  const priceOnlyExitRef = useRef(null);
  // Set while price-only is on, so leaving it puts focus back on the re-mounted toggle button.
  const restoreToggleFocusRef = useRef(false);
  // The legend above the price pane lists only what that pane draws: the price-axis series. Sub-pane
  // series ("long PnL", "current PnL", RSI, ...) change nothing there and are toggled from the
  // toolbar IndicatorPicker above the chart (also present in App's fullscreen).
  const legendSeriesList = useMemo(
    () => (legendSelection.seriesList || []).filter(isPricePaneSeries),
    [legendSelection]
  );
  const [pricePaneNode, setPricePaneNode] = useState(null);
  const pricePaneSize = useElementSize(pricePaneNode);
  const enterPriceOnly = useCallback(() => {
    setPriceOnly(true);
    const el = containerRef.current;
    setPriceOnlyNested(Boolean(document.fullscreenElement && document.fullscreenElement !== el));
    if (el && !document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().catch(() => { /* denied - the fixed overlay still fills the viewport */ });
    }
  }, []);
  const exitPriceOnly = useCallback(() => {
    setPriceOnly(false);
    if (containerRef.current && document.fullscreenElement === containerRef.current) {
      document.exitFullscreen?.().catch(() => { /* already left fullscreen */ });
    }
  }, []);
  useEffect(() => {
    if (!priceOnly) return;
    const onFullscreenChange = () => {
      if (document.fullscreenElement !== containerRef.current) setPriceOnly(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [priceOnly]);
  useEscapeLayer(exitPriceOnly, { enabled: priceOnly, level: ESCAPE_PRICE_ONLY });

  // Price-only is modal: focus moves into it on entry (the floating exit button) and stays there
  // (Tab / Shift+Tab wrap inside the container, focus landing outside is pulled back), so keyboard
  // users cannot reach the controls hidden behind the overlay. On exit focus returns to the
  // "Price chart only" toggle - re-mounted by then, so it is focused in the effect below, after the
  // commit, not through a node captured here (that one is gone).
  useEffect(() => {
    if (priceOnly) {
      restoreToggleFocusRef.current = true;
      return;
    }
    if (restoreToggleFocusRef.current) {
      restoreToggleFocusRef.current = false;
      priceOnlyToggleRef.current?.focus({ preventScroll: true });
    }
  }, [priceOnly]);
  useEffect(() => {
    if (!priceOnly) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;
    const focusables = () => Array.from(container.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.getClientRects().length > 0 && el.getAttribute('aria-hidden') !== 'true');
    (priceOnlyExitRef.current || focusables()[0] || container).focus({ preventScroll: true });
    const onKeyDown = (e) => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!container.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (e) => {
      if (!container.contains(e.target)) (focusables()[0] || container).focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [priceOnly]);

  // Vertical zoom: a manual price-axis range, or null = auto-fit to the visible candles (what
  // PriceChart does by itself). Once set it stays put under horizontal zoom / pan (like a manually
  // scaled price axis elsewhere) until Reset Zoom, "Auto-fit price axis" or a double-click on the axis.
  const [priceYRange, setPriceYRange] = useState(null);
  const [yDrag, setYDrag] = useState(null); // {mode: 'scale'|'pan', startY, start: {min,max}, height}

  // State for crosshair position
  // x: relative to the plot (all panes share it); y: relative to the hovered pane's canvas
  const [crosshairPosition, setCrosshairPosition] = useState({ x: 0, y: 0 });
  const [hoverPane, setHoverPane] = useState(null);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [tooltipData, setTooltipData] = useState(null);
  
  // State for zoom
  const [zoomActive, setZoomActive] = useState(false);
  const [zoomStart, setZoomStart] = useState(null);
  const [zoomEnd, setZoomEnd] = useState(null);
  // Zoom window: own state (Backtest / Optimize), or controlled by the parent (Signals mode - one
  // window for all panes). Every zoom / pan / slider / reset goes through setDateRange.
  const controlledZoom = typeof onDateRangeChange === 'function';
  const [ownDateRange, setOwnDateRange] = useState(null);
  const dateRange = controlledZoom ? controlledDateRange : ownDateRange;
  const setDateRange = useCallback((range) => {
    if (controlledZoom) onDateRangeChange(range);
    else setOwnDateRange(range);
  }, [controlledZoom, onDateRangeChange]);

  // Click-to-select a bar: a candle shows the channel the strategy saw on it and its rule checklist
  // (why there was no trade); a bar with a signal shows the channels its rules read and the reason,
  // and the trade's own markers get a halo. Independent of dateRange / zoom: a click does not change
  // the view and zooming keeps the selection; only an arrow step past the edge moves the window.
  const [selection, setSelection] = useState(null); // {index, viaKey} | null
  const selectedIndex = selection ? selection.index : null;
  // True while this chart is the one clicked last: only then the arrow keys are its own
  const [chartActive, setChartActive] = useState(false);
  const panelRef = useRef(null);
  const barsSelectable = Boolean(checklistModel) || (barChannelSources || NONE).length > 0;
  const clearSelection = useCallback(() => { setSelection(null); setChartActive(false); }, []);
  const signalTradeIndexMap = useMemo(() => deriveSignalTradeIndex(data?.signals), [data]);
  // The trades' own signals by bar time (a LongBlock vote or a signal outside every trade is none)
  const tradeSignalsByMs = useMemo(() => {
    const map = new Map();
    (data?.signals || []).forEach((signal) => {
      if (signalTradeIndexMap.get(signalKey(signal)) === undefined) return;
      const ms = parseExchangeTs(signal.date).getTime();
      if (map.has(ms)) map.get(ms).push(signal); else map.set(ms, [signal]);
    });
    return map;
  }, [data, signalTradeIndexMap]);
  const selectedDate = selectedIndex === null ? null : data?.prices?.[selectedIndex]?.date ?? null;
  const selectedMs = selectedDate === null ? null : parseExchangeTs(selectedDate).getTime();
  const selectedSignals = (selectedMs !== null && tradeSignalsByMs.get(selectedMs)) || NONE;
  // A reversal bar belongs to two trades: the one it opens
  const selectedTradeIndex = selectedSignals.length > 0
    ? signalTradeIndexMap.get(signalKey(selectedSignals[selectedSignals.length - 1])) : null;
  // What the bar's signals read: the trade channels of their rules (matched by date and signal type,
  // never the trade's other end), or the channels a class strategy recorded for them
  const selectedTradeChannels = useMemo(() => (selectedSignals.length === 0 ? NONE
    : tradeChannelsAt(data?.tradeChannels, selectedMs, parseExchangeTs)
      .filter((tc) => selectedSignals.some((signal) => signal.type === tc.signalType))),
  [data, selectedMs, selectedSignals]);
  const selectedRecorded = useMemo(() => selectedSignals.flatMap((signal) => (
    recordedChannels(data?.channels, signal).map((g) => recordedLines(g, signal.date, data?.prices)))), [data, selectedSignals]);
  // Everything else - a bar without a signal, a signal nothing was recorded for - asks the detection
  const everySignalRead = selectedSignals.length > 0 && selectedSignals.every((signal) => (
    selectedTradeChannels.some((tc) => tc.signalType === signal.type) || recordedChannels(data?.channels, signal).length > 0));
  const { results: barResults, ask: askChannel, cancel: cancelChannel } = useBarChannels(everySignalRead ? null : barChannelSources, data?.prices, selectedIndex, Boolean(selection?.viaKey));
  const panelOpen = selectedIndex !== null && !priceOnly;
  const runTimeFrame = timeFrame ?? barChannelSources?.[0]?.timeFrame ?? null;
  const barLines = useMemo(() => {
    const lines = [...selectedRecorded, ...fetchedLines(barResults, runTimeFrame)];
    return lines.length > 0 ? lines : null;
  }, [selectedRecorded, barResults, runTimeFrame]);
  // Trade channels in the visible window (capped: only the clicked trade's, plus a zoom hint)
  const tradeChannelView = useMemo(
    () => visibleTradeChannels(tradeChannels, dateRange, selectedTradeIndex, parseExchangeTs),
    [tradeChannels, dateRange, selectedTradeIndex]);
  // Several constructed strategies with trade channels: the tooltip names the strategy
  const tradeChannelStrategies = useMemo(
    () => new Set((tradeChannels || []).map((tc) => tc.strategyKey)).size, [tradeChannels]);
  const [originalDateRange, setOriginalDateRange] = useState(null);

  // Drawable width of the chart wrappers (container content box minus the wrapper border).
  // Measured with a ResizeObserver so the canvases always fill the wrapper exactly: drawing at
  // the raw `width` prop (1200) inside a narrower `overflow: hidden` wrapper silently clips the
  // most recent bars off the right edge.
  const [measuredWidth, setMeasuredWidth] = useState(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const style = window.getComputedStyle(el);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const inner = Math.floor(el.clientWidth - padding - 2); // 2 = chart-wrapper border
      // Only commit real changes: a state update per observer tick would re-render (and redraw
      // three canvases) on every no-op notification.
      if (inner > 0) setMeasuredWidth(prev => (prev === inner ? prev : inner));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Bounding rect of the price canvas - the single source of truth for mouse -> date mapping.
  // The container is wider than the canvas (padding, borders), so using its rect skews the
  // tooltip/zoom by a few bars.
  const getPlotRect = useCallback(() => {
    const canvas = containerRef.current?.querySelector('.price-chart-canvas');
    return canvas ? canvas.getBoundingClientRect() : null;
  }, []);
  
  // fitHeight: non-pane chrome = rendered block height - the panes' canvases - the slider block.
  // Canvases and block are measured in the same pass, so the value does not depend on whether
  // the canvases already picked up the latest heights - no feedback oscillation. Measured after
  // layout and again whenever the block resizes (the chrome changes e.g. when the signal-reason
  // note appears or the controls row re-wraps); the 1px tolerance swallows sub-pixel jitter.
  const [fitChromePx, setFitChromePx] = useState(DEFAULT_FIT_CHROME_PX);
  const measureFitChrome = useCallback(() => {
    const el = containerRef.current;
    if (!el || priceOnlyRef.current) return; // price-only lays out the price pane by flex instead
    const panes = PANE_CANVASES.reduce((sum, { selector }) => sum + Array.from(el.querySelectorAll(selector))
      .reduce((h, canvas) => h + canvas.getBoundingClientRect().height, 0), 0);
    if (panes <= 0) return;
    // The selected bar's panel is not chrome: it pushes the lower panes down instead of shrinking the
    // price pane under the pointer (the fullscreen container scrolls)
    const panel = panelRef.current;
    const panelPx = panel ? panel.getBoundingClientRect().height + (parseFloat(window.getComputedStyle(el).rowGap) || 0) : 0;
    const chrome = Math.ceil(el.getBoundingClientRect().height - panes - RANGE_SLIDER_BLOCK_PX - panelPx);
    if (chrome > 0) setFitChromePx(prev => (Math.abs(chrome - prev) > 1 ? chrome : prev));
  }, []);
  useLayoutEffect(() => {
    if (fitHeight) measureFitChrome();
  }, [fitHeight, height, width, priceOnly, measureFitChrome]);
  useEffect(() => {
    const el = containerRef.current;
    if (!fitHeight || !el) return;
    const observer = new ResizeObserver(measureFitChrome);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitHeight, measureFitChrome]);

  // Calculate sub-chart heights
  // Shares add up to 1.0 with every pane shown, so the fullscreen layout (which passes the
  // available height) still fits after the cumulative pane was added.
  // The range slider's block is taken off the top so it fits too; with fitHeight the measured
  // chrome as well, and the indicator pane's share goes to the price pane while it is hidden.
  const sliderShown = showRangeSlider || priceOnly;
  const paneBudget = Math.max(
    fitHeight ? MIN_FIT_PANE_BUDGET_PX : 200,
    height - (sliderShown ? RANGE_SLIDER_BLOCK_PX : 0) - (fitHeight ? fitChromePx : 0)
  );
  const subPaneCount = subPanes.shown.length;
  const hasIndicatorPane = subPaneCount > 0;
  const hasVoteStrip = Array.isArray(votes);
  // Price-only fullscreen: the price pane's wrapper takes the remaining viewport height (flex), and
  // the canvas is sized to it.
  // Signals mode: no PnL panes - the price pane takes their share (all of it without indicators).
  const priceChartHeight = priceOnly
    ? Math.max(MIN_PRICE_ONLY_PANE_PX, Math.floor(pricePaneSize.height))
    : !fullPanes
      ? paneBudget * (hasIndicatorPane ? 0.75 : 1)
      : paneBudget * (fitHeight && !hasIndicatorPane ? 0.70 : 0.55);
  const pnlChartHeight = paneBudget * 0.15;
  const cumulativeChartHeight = paneBudget * 0.15;
  // One sub-pane: as before. More (rule panes): fullscreen keeps the block inside `height` - the
  // sub-panes share at most 36 % (each at least MIN_FIT_SUB_PANE_PX) and the price pane gives up
  // the rest; otherwise each keeps 15 %.
  const singleSubShare = fullPanes ? 0.15 : 0.25;
  const indicatorChartHeight = subPaneCount <= 1 || !fitHeight
    ? paneBudget * singleSubShare
    : Math.max(MIN_FIT_SUB_PANE_PX, paneBudget * Math.min(singleSubShare * subPaneCount, 0.36) / subPaneCount);
  // Fullscreen with several sub-panes: the price pane keeps at least MIN_FIT_MULTI_PANE_PRICE_PX
  // (3 rule panes squeezed it to ~136 px); the stack may then outgrow the screen and the fullscreen
  // container scrolls to the lower panes.
  const priceChartHeightFit = fitHeight && subPaneCount > 1 && fullPanes && !priceOnly
    ? Math.max(MIN_FIT_MULTI_PANE_PRICE_PX, paneBudget * 0.3, paneBudget * (1 - 0.30) - indicatorChartHeight * subPaneCount)
    : null;
  // Short sub-panes (< SMALL_SUB_PANE_PX): no rotated axis title (the pane title / legend names
  // it) and the date labels only on the lowest one - in ~80 px they were clipped and crowded.
  const smallSubPanes = indicatorChartHeight < SMALL_SUB_PANE_PX;
  
  // Store data for tooltip
  const chartData = useRef({
    prices: [],
    dateRange: []
  });
  
  // Process and store data for tooltips and zoom
  useEffect(() => {
    // A new result always drops the previous result's zoom and selection.
    setSelection(null);
    setPriceYRange(null);
    if (!data || !data.prices || data.prices.length === 0) {
      // No bars: clear rather than keep the previous result's tooltip prices and zoom range.
      chartData.current.prices = [];
      chartData.current.dateRange = [];
      if (!controlledZoom) setDateRange(null);
      setOriginalDateRange(null);
      return;
    }

    // Store processed price data
    chartData.current.prices = data.prices.map(price => ({
      date: parseExchangeTs(price.date),
      open: price.open,
      high: price.high,
      low: price.low,
      close: price.close,
      volume: price.volume
    }));
    
    // Store date range. A new result (new `data` identity) always starts at the full range (or
    // the trading window, below) - the zoom and any signal selection belong to the previous result.
    const range = [
      parseExchangeTs(data.prices[0].date),
      parseExchangeTs(data.prices[data.prices.length - 1].date)
    ];
    chartData.current.dateRange = range;
    // Controlled (Signals mode): the parent sets the shared window for a new result itself.
    // With a warm-up before tradeStart the result opens on the trading window (plus context);
    // originalDateRange stays the full range, so Reset Zoom and the slider reach the warm-up.
    // A stability band (Channels tab) opens on the selected chain node instead.
    if (!controlledZoom) {
      setDateRange(stabilityInitialRange(data.prices, stabilityBand)
        || initialWindowRange(data.prices, windowStart) || range);
    }
    setOriginalDateRange(range);
    // controlledZoom / setDateRange are fixed for a chart's lifetime; only a new result (or a new
    // stability band) resets
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, windowStart, stabilityKey]);

  // Bottom range slider rows: one per bar (stable identity per result, so the Brush keeps state).
  const sliderRows = useMemo(() => (data?.prices || []).map(price => ({
    ms: parseExchangeTs(price.date).getTime(),
    close: price.close
  })), [data]);

  // What the panes actually draw: dateRange widened by half a candle slot each side so the edge
  // candles are not cut in half. Every pane gets this, and every mouse <-> time mapping below
  // uses it, so they all agree; dateRange itself stays the logical zoom window (slider, badge).
  // Next-bar triggers: on the last bar when it is after the basis bar (the bar in progress), else
  // in one extra empty slot after the last bar - only while the window reaches the last bar.
  const [showTriggerInfo, setShowTriggerInfo] = useState(false);
  // The zoom / pan help row (collapsed by default; open / closed kept in localStorage).
  const [helpOpen, setHelpOpen] = useState(loadChartHelpOpen);
  const helpId = useId();
  useEffect(() => { saveChartHelpOpen(helpOpen); }, [helpOpen]);
  const toggleHelp = useCallback(() => setHelpOpen(prev => !prev), []);
  const lastBarMs = sliderRows.length > 0 ? sliderRows[sliderRows.length - 1].ms : null;
  const placement = useMemo(() => triggerPlacement(nextTriggers, lastBarMs), [nextTriggers, lastBarMs]);
  // reserveNextBarSlot: a Signals pane without lines of its own keeps the slot of the other panes,
  // so every pane shares one x mapping
  const triggerSlots = (placement === 'slot' || reserveNextBarSlot) && dateRange && lastBarMs !== null
    && dateRange[1].getTime() >= lastBarMs ? 1 : 0;
  const nextBarTriggers = useMemo(
    () => (placement ? { ...nextTriggers, placement, showInfo: showTriggerInfo } : null),
    [nextTriggers, placement, showTriggerInfo]
  );
  // the "info lines" toggle only when the estimate has informational lines with a price
  const hasTriggerInfo = Boolean(nextTriggers?.estimate?.lines.some(l => l.informational && l.price !== null));

  const plotRange = useMemo(
    () => plotDateRange(dateRange, sliderRows.map(row => row.ms), triggerSlots),
    [dateRange, sliderRows, triggerSlots]
  );

  // The auto-fit price range PriceChart draws without a manual range: the candles in the logical
  // window (dateRange), padded - the base for vertical zoom gestures and their span limits.
  const autoPriceRange = useMemo(() => {
    const prices = data?.prices || [];
    if (prices.length === 0) return null;
    if (!dateRange) return findMinMaxPriceRange(prices);
    const startMs = dateRange[0].getTime();
    const endMs = dateRange[1].getTime();
    const visible = prices.filter(price => {
      const ms = parseExchangeTs(price.date).getTime();
      return ms >= startMs && ms <= endMs;
    });
    return findMinMaxPriceRange(visible.length > 0 ? visible : prices);
  }, [data, dateRange]);
  const effectivePriceRange = priceYRange || autoPriceRange;

  // Keeps a manual price range's span within limits relative to the auto-fit span.
  const clampPriceRange = useCallback((min, max) => {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
    const autoSpan = autoPriceRange ? autoPriceRange.max - autoPriceRange.min : max - min;
    if (!(autoSpan > 0)) return { min, max };
    const span = Math.min(autoSpan * Y_MAX_SPAN_RATIO, Math.max(autoSpan * Y_MIN_SPAN_RATIO, max - min));
    const center = (min + max) / 2;
    return { min: center - span / 2, max: center + span / 2 };
  }, [autoPriceRange]);

  // Keeps a manual price range's position within limits: at least Y_PAN_MIN_OVERLAP of the pane
  // height stays over the auto-fit range, i.e. min in [autoMin - (1 - k)*span, autoMax - k*span].
  // The span is unchanged; null passes through.
  const boundPriceRange = useCallback((range) => {
    if (!range || !autoPriceRange) return range;
    const span = range.max - range.min;
    const lo = autoPriceRange.min - (1 - Y_PAN_MIN_OVERLAP) * span;
    const hi = autoPriceRange.max - Y_PAN_MIN_OVERLAP * span;
    if (!(span > 0) || !(hi >= lo)) return range;
    const min = Math.min(hi, Math.max(lo, range.min));
    return min === range.min ? range : { min, max: min + span };
  }, [autoPriceRange]);

  // Pointer position over the price canvas, or null when outside it. `onAxis`: in the price-axis strip.
  const getPricePanePoint = useCallback((clientX, clientY) => {
    const canvas = containerRef.current?.querySelector('.price-chart-canvas');
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    if (px < 0 || px > rect.width || py < 0 || py > rect.height || rect.height <= 0) return null;
    return { px, py, height: rect.height, onAxis: px <= PRICE_AXIS_HIT_PX };
  }, []);

  // Price-axis drag in progress: follow the pointer on window, so it keeps working outside the pane.
  useEffect(() => {
    if (!yDrag) return;
    const onMove = (e) => {
      // Button released outside the window (no mouseup reached us): end the drag instead of sticking.
      if (e.buttons === 0) { setYDrag(null); return; }
      const dy = e.clientY - yDrag.startY;
      const { min, max } = yDrag.start;
      if (yDrag.mode === 'scale') {
        const factor = Math.exp(dy * Y_DRAG_SENSITIVITY); // drag up (dy < 0) = zoom in
        const center = (min + max) / 2;
        const half = ((max - min) / 2) * factor;
        setPriceYRange(boundPriceRange(clampPriceRange(center - half, center + half)));
      } else {
        const shift = (dy / yDrag.height) * (max - min); // content follows the pointer
        setPriceYRange(boundPriceRange({ min: min + shift, max: max + shift }));
      }
    };
    const onUp = () => setYDrag(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [yDrag, clampPriceRange, boundPriceRange]);

  // dateRange -> slider indices: first bar at/after the range start, last bar at/before its end.
  // Derived (not separate state), so wheel zoom / drag zoom / Reset Zoom move the slider and
  // there is nothing to keep in sync.
  const sliderIndices = useMemo(() => {
    const n = sliderRows.length;
    const last = Math.max(0, n - 1);
    if (n === 0 || !dateRange) return { startIndex: 0, endIndex: last };
    const barTimes = sliderRows.map(row => row.ms);
    let startIndex = barIndexAtOrAfter(barTimes, dateRange[0].getTime());
    if (startIndex === -1) startIndex = last;
    const afterEnd = barIndexAtOrAfter(barTimes, dateRange[1].getTime() + 1);
    let endIndex = afterEnd === -1 ? last : afterEnd - 1;
    // A window narrower than one bar holds no bar: show the bar it starts on.
    if (endIndex < startIndex) endIndex = startIndex;
    return { startIndex, endIndex };
  }, [sliderRows, dateRange]);

  // Slider -> dateRange: snap to the bar dates. Only called when the indices actually changed
  // (RangeSlider compares), and the derived indices then equal these, so there is no loop.
  const handleSliderChange = useCallback(({ startIndex, endIndex }) => {
    const start = sliderRows[startIndex];
    const end = sliderRows[endIndex];
    if (!start || !end) return;
    setDateRange([new Date(start.ms), new Date(end.ms)]);
  }, [sliderRows, setDateRange]);
  
  // Which pane canvas contains the pointer ('price' | 'trade' | 'cumulative' | 'indicator'),
  // plus the pointer's y within it. Null between panes (titles, gaps).
  const getHoveredPane = useCallback((clientY) => {
    const container = containerRef.current;
    if (!container) return null;
    for (const { pane, selector, many } of PANE_CANVASES) {
      const canvases = many ? Array.from(container.querySelectorAll(selector)) : [container.querySelector(selector)];
      for (const canvas of canvases) {
        if (!canvas) continue;
        const rect = canvas.getBoundingClientRect();
        if (clientY >= rect.top && clientY <= rect.bottom) {
          return { pane: many ? `${pane}:${canvas.dataset.pane || LEGACY_PANE}` : pane, y: clientY - rect.top };
        }
      }
    }
    return null;
  }, []);

  // The price axis PriceChart is drawing right now: the manual range, else the auto-fit of the
  // candles in the logical window.
  const currentPriceScale = useCallback(() => {
    if (priceYRange) return priceYRange;
    const currentDateRange = plotRange || chartData.current.dateRange;
    if (!currentDateRange || currentDateRange.length !== 2) return null;
    const [startDate, endDate] = dateRange || currentDateRange;
    const visiblePrices = chartData.current.prices.filter(p => p.date >= startDate && p.date <= endDate);
    return findMinMaxPriceRange(visiblePrices.length > 0 ? visiblePrices : chartData.current.prices);
  }, [priceYRange, plotRange, dateRange]);

  // Finds the signal nearest a point, in the Price sub-chart specifically (returns
  // {signal, dist, canvas} or null if the point isn't within that canvas or there's no visible
  // date range - regardless of distance, so callers can apply their own threshold/feedback).
  // Measures against the canvas's own bounding rect rather than reusing the crosshair's
  // container-relative math, since the price chart sits below a header this component doesn't
  // otherwise need to account for.
  const findNearestSignal = useCallback((clientX, clientY) => {
    if (!containerRef.current || !data?.signals?.length) return null;
    const canvas = containerRef.current.querySelector('.price-chart-canvas');
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    if (px < 0 || px > rect.width || py < 0 || py > rect.height) return null;

    // Same x mapping (plot range), drawn set (logical window) and price scale as PriceChart
    const currentDateRange = plotRange || chartData.current.dateRange;
    if (!currentDateRange || currentDateRange.length !== 2) return null;
    const [startDate, endDate] = dateRange || currentDateRange;

    const minMax = currentPriceScale();
    if (!minMax) return null;

    let closest = null;
    let closestDist = Infinity;
    data.signals.forEach(signal => {
      const sDate = parseExchangeTs(signal.date);
      if (sDate < startDate || sDate > endDate) return;
      const x = timeToX(sDate.getTime(), currentDateRange, rect.width);
      const y = rect.height - ((signal.price - minMax.min) / (minMax.max - minMax.min)) * rect.height;
      // Vertically zoomed: a marker outside the price range is clipped away (PriceChart), so it
      // must not be clickable at its off-plot position either.
      if (priceYRange && (y < 0 || y > rect.height - DATE_AXIS_BAND)) return;
      const dist = Math.hypot(x - px, y - py);
      if (dist < closestDist) {
        closestDist = dist;
        closest = signal;
      }
    });
    if (!closest) return null;

    // Every signal drawn at the very same point as the nearest one - a reversal bar carries a
    // close of one leg and an open of the other (e.g. LongClose + ShortOpen) at one date/price.
    // Nearest first, then the backend's order (closes before opens).
    const coincident = [closest, ...data.signals.filter(signal =>
      signal !== closest && signal.date === closest.date && signal.price === closest.price)];

    return { signal: closest, signals: coincident, dist: closestDist, canvas };
  }, [data, dateRange, plotRange, priceYRange, currentPriceScale]);

  // Bar time (ms) -> bar index, and the closes, for the zone tooltip.
  const barIndexByMs = useMemo(() => {
    const map = new Map();
    sliderRows.forEach((row, i) => { if (!Number.isNaN(row.ms)) map.set(row.ms, i); });
    return map;
  }, [sliderRows]);
  const barCloses = useMemo(() => sliderRows.map(row => Number(row.close)), [sliderRows]);

  // The level zones under the cursor on bar `barIndex` of the price pane (§F2): the DRAWN zone runs
  // covering the bar whose band contains the cursor price (± ZONE_HIT_SLOP_PX for thin bands) -
  // zones hidden by N nearest / weak / all-strong are not hit. Same y mapping as the marker hit
  // test. Lowest `low` first. [] when nothing is hit.
  const findZonesAt = useCallback((barIndex, clientY) => {
    if (barIndex < 0 || levelZoneRuns.length === 0) return [];
    const canvas = containerRef.current?.querySelector('.price-chart-canvas');
    const minMax = currentPriceScale();
    if (!canvas || !minMax || !(minMax.max > minMax.min)) return [];
    const rect = canvas.getBoundingClientRect();
    const py = clientY - rect.top;
    if (py < 0 || py > rect.height || rect.height <= 0) return [];
    // Vertically zoomed: everything is clipped above the date-axis band (PriceChart)
    if (priceYRange && py > rect.height - DATE_AXIS_BAND) return [];
    const yOf = (price) => rect.height - ((price - minMax.min) / (minMax.max - minMax.min)) * rect.height;
    const hitsBand = (low, high) => py >= yOf(high) - ZONE_HIT_SLOP_PX && py <= yOf(low) + ZONE_HIT_SLOP_PX;

    const hits = [];
    levelZoneRuns.forEach(run => {
      if (run.startIndex <= barIndex && barIndex <= run.endIndex && hitsBand(run.low, run.high)) {
        hits.push({ segment: run.segment || null, band: { zoneId: run.zoneId, low: run.low, high: run.high } });
      }
    });
    return hits.sort((a, b) => a.band.low - b.band.low);
  }, [levelZoneRuns, currentPriceScale, priceYRange]);

  // Tooltip rows for hovered zones (levelZones.js describeZone). The breakout line is read from the
  // result's 'resistanceTrigger' price series when it sends one (NaN otherwise).
  const describeZones = useCallback((hits, barIndex) => {
    if (!hits || hits.length === 0) return [];
    const breakoutLine = seriesValueIndex.get('price:resistanceTrigger')?.get(sliderRows[barIndex]?.ms);
    const context = {
      closes: barCloses,
      barIndexByMs,
      breakoutLine: typeof breakoutLine === 'number' ? breakoutLine : NaN,
    };
    return hits.map(hit => describeZone(hit, barIndex, context));
  }, [barCloses, barIndexByMs, seriesValueIndex, sliderRows]);

  // The drawn bar (inside the logical window) nearest to a plot x - over the half-slot margin, or an
  // empty weekend at a window edge, the nearest bar in time can be one that is not drawn. -1 = none.
  const barIndexAtX = useCallback((plotX, plotWidth) => {
    const { prices, dateRange: full } = chartData.current;
    const range = plotRange || full;
    if (!prices?.length || range?.length !== 2 || !(plotWidth > 0)) return -1;
    const ms = xToTime(plotX, range, plotWidth);
    const shownRange = dateRange || range;
    const startMs = shownRange[0].getTime();
    const endMs = shownRange[1].getTime();
    const anyDrawn = prices.some(price => price.date.getTime() >= startMs && price.date.getTime() <= endMs);
    let closestIndex = -1;
    let minTimeDiff = Infinity;
    prices.forEach((price, index) => {
      const barMs = price.date.getTime();
      if (anyDrawn && (barMs < startMs || barMs > endMs)) return;
      const timeDiff = Math.abs(barMs - ms);
      if (timeDiff < minTimeDiff) {
        minTimeDiff = timeDiff;
        closestIndex = index;
      }
    });
    return closestIndex;
  }, [plotRange, dateRange]);

  // The drawn candles in price-pane px, for the tooltip's corner; built once per view, not per move.
  const candleBoxes = useRef({ key: null, boxes: NONE });
  const getCandleBoxes = useCallback((rect) => {
    const scale = currentPriceScale();
    const range = plotRange || chartData.current.dateRange;
    if (!scale || range?.length !== 2 || !(scale.max > scale.min)) return NONE;
    const key = [range, chartData.current.prices, scale.min, scale.max, rect.width, rect.height];
    const cached = candleBoxes.current;
    if (cached.key && cached.key.every((v, i) => v === key[i])) return cached.boxes;
    const y = (price) => rect.height - ((price - scale.min) / (scale.max - scale.min)) * rect.height;
    const boxes = [];
    chartData.current.prices.forEach((price) => {
      const x = timeToX(price.date.getTime(), range, rect.width);
      if (x >= 0 && x <= rect.width) boxes.push({ x, top: y(price.high), bottom: y(price.low) });
    });
    candleBoxes.current = { key, boxes };
    return boxes;
  }, [plotRange, currentPriceScale]);

  // Where the price pane's tooltip may dock: the part of the pane on screen, right of the price labels
  // and above the dates, with the candles in it (pane px; `origin` = the pane in the container).
  const tooltipDock = useCallback((clientX, clientY, barMs) => {
    const canvas = containerRef.current?.querySelector('.price-chart-canvas');
    const range = plotRange || chartData.current.dateRange;
    if (!canvas || range?.length !== 2) return null;
    const rect = canvas.getBoundingClientRect();
    const box = containerRef.current.getBoundingClientRect();
    return {
      origin: { x: rect.left - box.left, y: rect.top - box.top },
      area: {
        left: Math.max(PRICE_AXIS_HIT_PX, -rect.left),
        top: Math.max(0, -rect.top) + (priceOnly ? PRICE_ONLY_EXIT_PX : 0),
        right: Math.min(rect.width, window.innerWidth - rect.left),
        bottom: Math.min(rect.height - DATE_AXIS_BAND, window.innerHeight - rect.top),
      },
      candles: getCandleBoxes(rect),
      cursor: { x: clientX - rect.left, y: clientY - rect.top, barX: timeToX(barMs, range, rect.width) },
    };
  }, [plotRange, priceOnly, getCandleBoxes]);

  // Function to update tooltip data based on mouse position.
  // mouseX is plot-relative (drives the date); tooltipPos is container-relative (placement - the
  // container is the tooltip's offset parent, so price-canvas coordinates put it too high on
  // the lower panes).
  const updateTooltipData = useCallback((mouseX, pane, tooltipPos, clientX, clientY) => {
    // Skip if we don't have prices
    if (!chartData.current.prices || chartData.current.prices.length === 0) return;

    // Find price data at mouse position
    const prices = chartData.current.prices;
    const currentDateRange = plotRange || chartData.current.dateRange;

    const plotRect = getPlotRect();
    if (prices.length > 0 && currentDateRange.length === 2 && plotRect && plotRect.width > 0) {
      // Calculate date at mouse position (through the plot range's bar axis)
      const mouseMs = xToTime(mouseX, currentDateRange, plotRect.width);
      const containerWidth = containerRef.current?.clientWidth ?? plotRect.width;
      const placement = {
        position: tooltipPos,
        flip: tooltipPos.x > containerWidth - TOOLTIP_FLIP_MARGIN_PX
      };
      // A tooltip with zone blocks is wider: flip earlier.
      const zonePlacement = (zones) => (zones.length > 0
        ? { ...placement, flip: tooltipPos.x > containerWidth - TOOLTIP_FLIP_MARGIN_ZONES_PX }
        : placement);

      // Individual Trade PnL pane: the trade(s) whose bar spans the cursor - not prices.
      if (pane === 'trade') {
        // Hit in px: a bar spans open..close on x, give or take the slop
        const hits = trades.filter(trade =>
          timeToX(trade.openDate.getTime(), currentDateRange, plotRect.width) - TRADE_HIT_SLOP_PX <= mouseX
          && mouseX <= timeToX(trade.closeDate.getTime(), currentDateRange, plotRect.width) + TRADE_HIT_SLOP_PX
        );
        setTooltipData({ kind: 'trade', date: new Date(mouseMs), trades: hits, legLabel: legSuffix, ...placement });
        return;
      }

      // Signals mode vote strip: the vote run under the cursor
      if (pane === 'votes') {
        const vote = (votes || []).find(v => v.startMs <= mouseMs && mouseMs <= v.endMs) || null;
        setTooltipData({ kind: 'vote', vote, longOnly, ...placement });
        return;
      }

      const closestIndex = barIndexAtX(mouseX, plotRect.width);
      const closestPrice = prices[closestIndex];
      if (!closestPrice) return;

      // Cumulative PnL pane: the realized total at this bar.
      if (pane === 'cumulative') {
        const point = cumulativePoints[closestIndex];
        if (!point) return;
        setTooltipData({
          kind: 'cumulative',
          date: closestPrice.date,
          value: point.value,
          closedCount: point.closedCount,
          legLabel: legSuffix,
          ...placement
        });
        return;
      }

      // Level zones under the cursor (price pane): appended to the bar tooltip
      const zones = pane === 'price' ? describeZones(findZonesAt(closestIndex, clientY), closestIndex) : [];

      // Find signals for this price point
      let signals = [];
      if (data && data.signals) {
        signals = data.signals.filter(signal => 
          parseExchangeTs(signal.date).getTime() === closestPrice.date.getTime()
        );
      }
      
      // Indicator values at this bar - only the visible series, in picker order, with colour
      const closestMs = closestPrice.date.getTime();
      const indicatorValues = [];
      visibleSeries.forEach(series => {
        if (series.kind === RULE_KIND) {
          // Constructed rule value: the value the rule read on this bar, with its state
          const value = ruleValueAtMs(series, closestMs);
          if (value === null) return;
          const notes = [];
          if (series.partialPeriod) notes.push(`${periodSoFar(series.partialPeriod)} (to ${barMoment(closestPrice.date, runTimeFrame)})`);
          if (series.asOfPreviousPeriod) notes.push(`as of the ${timeframeLabel(series.timeFrame).toLowerCase()} before`);
          if (isProvisionalAtMs(series, closestMs)) notes.push('not closed yet');
          indicatorValues.push({ name: seriesLabel(series), value, color: series.color, note: notes.join(', ') || null,
            title: series.codeLabel ? `${seriesLabel(series)} (${series.codeLabel})` : null });
          return;
        }
        const byMs = seriesValueIndex.get(series.id);
        const value = byMs
          ? byMs.get(closestMs)
          : pointsForSeries(data, series).find(ind => parseExchangeTs(ind.date).getTime() === closestMs)?.value;
        if (typeof value === 'number' && !Number.isNaN(value)) {
          indicatorValues.push({ name: seriesLabel(series), value, color: series.color });
        }
      });

      // Trade channels read on this bar (the Trade channels checkbox on)
      const barTradeChannels = pane === 'price' ? tradeChannelsAt(tradeChannels, closestMs, parseExchangeTs) : [];

      // Rule checklist of the constructed strategies on this bar (per rule and condition)
      const checklist = checklistAt(checklistModel, closestMs, signals);

      setTooltipData({
        kind: 'price',
        price: closestPrice,
        signals,
        indicators: indicatorValues,
        checklist,
        zones,
        tradeChannels: barTradeChannels,
        tradeChannelStrategyNames: tradeChannelStrategies > 1,
        dock: pane === 'price' ? tooltipDock(clientX, clientY, closestMs) : null,
        // A tooltip with trade channel blocks is as wide as one with zones: flip as early
        ...(barTradeChannels.length > 0 || checklist.length > 0
          ? { ...placement, flip: tooltipPos.x > containerWidth - TOOLTIP_FLIP_MARGIN_ZONES_PX }
          : zonePlacement(zones))
      });
    }
  }, [
    data, plotRange, visibleSeries, getPlotRect, trades, cumulativePoints, legSuffix, barIndexAtX, tooltipDock,
    seriesValueIndex, findZonesAt, describeZones, votes, longOnly, tradeChannels, tradeChannelStrategies,
    checklistModel, runTimeFrame
  ]);

  // The signal under the pointer (a bar of a trade), or null.
  const signalAt = useCallback((clientX, clientY) => {
    const nearest = findNearestSignal(clientX, clientY);
    if (!nearest || signalTradeIndexMap.get(signalKey(nearest.signal)) === undefined) return null;
    const slot = slotWidthPx(plotRange, nearest.canvas.getBoundingClientRect().width, chartData.current.prices.length);
    return nearest.dist <= signalHitRadius(slot, barsSelectable) ? nearest.signal : null;
  }, [findNearestSignal, signalTradeIndexMap, plotRange, barsSelectable]);

  // The bar a click on the price pane means: the signal's, else the candle's (only where a candle has
  // something to tell). null = nothing to select.
  const clickedBar = useCallback((clientX, clientY) => {
    const signal = signalAt(clientX, clientY);
    if (signal) return barIndexByMs.get(parseExchangeTs(signal.date).getTime()) ?? null;
    if (!barsSelectable) return null;
    const rect = getPlotRect();
    const index = rect ? barIndexAtX(clientX - rect.left, rect.width) : -1;
    return index >= 0 ? index : null;
  }, [signalAt, barIndexByMs, barsSelectable, getPlotRect, barIndexAtX]);

  // The reason text shown under the price chart once a signal is clicked. The backend already writes a
  // precise, factual explanation into every Signal's own comment (which channel/bars produced
  // it - see Utils.createSignal call sites in CausalChannelBreakoutStrategy) - that IS the reason
  // this signal was generated, so show it verbatim rather than re-deriving something looser.
  // Appends a plain-language note when the channel that explains this signal ends well before the
  // signal's own date - entryChild for an Open (the walk-forward "entry backlog":
  // checkForNewEntry only runs once the previous position closes, so a confirmed-but-not-yet-
  // recognized pattern can sit unclaimed a long time) or resumptionLeg for a Close (B.7: the exit
  // only fires once that recovery leg is itself confirmed, which can lag well behind where it
  // visibly completed) - since the channels drawn will sit correspondingly far from the signal
  // marker on the timeline, which is otherwise easy to mistake for the channels being wrong or
  // missing entirely.
  const getSignalReasonText = useCallback((signal, tradeIndex) => {
    if (!signal) return null;
    // Stage B: the plain-English twin (displayComment) when the backend sends one, not cut
    let text = signal.displayComment || signal.comment || `${signal.type} signal.`;

    const isOpen = signal.type.endsWith('Open');
    const relevantRole = isOpen ? 'entryChild' : 'resumptionLeg';
    const relevantChannel = (data?.channels || [])
      .find(g => g.tradeIndex === tradeIndex && g.role === relevantRole);
    if (relevantChannel) {
      const channelEnd = parseExchangeTs(relevantChannel.channel.endDate).getTime();
      const gapDays = Math.round((parseExchangeTs(signal.date).getTime() - channelEnd) / (1000 * 60 * 60 * 24));
      if (gapDays > 3) {
        const why = isOpen
          ? 'the strategy only looks for a new entry once the previous position closes, so an already-confirmed pattern can sit unclaimed for a while'
          : 'the exit only fires once this recovery is itself confirmed, which can lag well behind where it visibly completed';
        text += ` (The highlighted channels end ${gapDays} days before this signal - ${why}, so you may need to zoom out to see both together.)`;
      }
    }
    return text;
  }, [data]);

  // Focus (watch deep link): runs after the reset-on-new-result effect above, so it wins for the
  // same result. Zooms on the focus bar with context and selects its signal like a click would.
  useEffect(() => {
    if (!focusDate || controlledZoom || !data?.prices?.length) return;
    const barTimes = data.prices.map(price => parseExchangeTs(price.date).getTime());
    const focusMs = parseExchangeTs(focusDate).getTime();
    if (Number.isNaN(focusMs)) return;
    let index = barIndexAtOrAfter(barTimes, focusMs);
    if (index === -1) index = barTimes.length - 1;
    const from = Math.max(0, index - FOCUS_BARS_BEFORE);
    const to = Math.min(barTimes.length - 1, index + FOCUS_BARS_AFTER);
    setDateRange([new Date(barTimes[from]), new Date(barTimes[to])]);
    if (tradeSignalsByMs.has(barTimes[index])) setSelection({ index, viaKey: false });
    // Only a new result or a new focus re-focuses; zoom / selection afterwards are the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, focusDate]);

  const selectedReasons = selectedSignals.map(signal => ({
    type: signal.type,
    text: getSignalReasonText(signal, signalTradeIndexMap.get(signalKey(signal))),
  }));
  const selectedChecklist = useMemo(
    () => (selectedMs === null ? NONE : checklistAt(checklistModel, selectedMs, selectedSignals)),
    [checklistModel, selectedMs, selectedSignals]);

  // Keyboard: the arrows step the selected bar (the window follows), Esc clears it. Only the chart
  // clicked last listens to the arrows, and never while a field, a widget or a dialog has the key.
  const isForeignKey = useCallback((e) => {
    const container = containerRef.current;
    if (!container || container.getClientRects().length === 0) return true; // on a hidden tab
    return keyIsForeign(e, container, Array.from(document.querySelectorAll('[aria-modal="true"], dialog[open]')));
  }, []);
  useEscapeLayer((e) => {
    if (isForeignKey(e)) return false;
    clearSelection();
    return true;
  }, { enabled: selection !== null, level: chartActive ? ESCAPE_SELECTION_ACTIVE : ESCAPE_SELECTION_IDLE });
  useEffect(() => {
    if (selectedIndex === null) return undefined;
    const onMouseDown = (e) => {
      const container = containerRef.current;
      if (!container?.contains(e.target) && !e.target?.closest?.('.chart-toolbar')) setChartActive(false);
    };
    document.addEventListener('mousedown', onMouseDown, true);
    return () => document.removeEventListener('mousedown', onMouseDown, true);
  }, [selectedIndex]);
  useEffect(() => {
    if (selectedIndex === null || !chartActive) return undefined;
    const onKeyDown = (e) => {
      const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!delta || e.defaultPrevented || isForeignKey(e)) return;
      e.preventDefault();
      const index = stepBar(selectedIndex, delta, sliderRows.length);
      if (index === selectedIndex) return;
      setSelection({ index, viaKey: true });
      // the pointer did not move: its tooltip would stay on the bar left behind
      setTooltipData(null);
      setShowCrosshair(false);
      const view = viewWithBar(sliderRows.map(row => row.ms), sliderIndices, index);
      if (view !== sliderIndices) handleSliderChange(view);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedIndex, chartActive, sliderRows, sliderIndices, handleSliderChange, isForeignKey]);
  // Native fullscreen: the browser takes Esc for itself. Where it can be asked for (Chromium), Esc
  // is ours while a bar is selected, so the first one clears the selection and the next one leaves.
  useEffect(() => {
    if (selectedIndex === null || !navigator.keyboard?.lock) return undefined;
    const sync = () => {
      if (document.fullscreenElement?.contains(containerRef.current)) navigator.keyboard.lock(['Escape']).catch(() => {});
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      navigator.keyboard.unlock?.();
    };
  }, [selectedIndex]);

  // Where the button went down: a release farther away is a drag, not a click
  const pressRef = useRef(null);

  // Handle mouse down for zoom selection start
  const handleMouseDown = useCallback((e) => {
    if (!containerRef.current) return;
    
    // Only activate zoom with left mouse button
    if (e.button !== 0) return;
    // The range slider handles its own drags; the level zone controls are plain form inputs
    if (isInRangeSlider(e.target) || isInLevelZoneControls(e.target) || isInChartUi(e.target)) return;

    // Price axis strip: drag scales the price axis; Shift + drag anywhere on the price pane pans
    // it vertically. Neither starts the horizontal drag-zoom.
    const pricePoint = getPricePanePoint(e.clientX, e.clientY);
    if (pricePoint && (pricePoint.onAxis || e.shiftKey) && effectivePriceRange) {
      e.preventDefault(); // no text selection while dragging
      setYDrag({
        mode: pricePoint.onAxis ? 'scale' : 'pan',
        startY: e.clientY,
        start: effectivePriceRange,
        height: pricePoint.height,
      });
      return;
    }

    const plotRect = getPlotRect();
    if (!plotRect) return;

    // Get mouse position relative to the plot
    const x = e.clientX - plotRect.left;
    pressRef.current = { x: e.clientX, y: e.clientY };
    
    // Start zoom selection
    setZoomActive(true);
    setZoomStart(x);
    setZoomEnd(x);
  }, [getPlotRect, getPricePanePoint, effectivePriceRange]);
  
  // Handle mouse move for zoom selection
  const handleMouseMove = useCallback((e) => {
    if (!containerRef.current) return;
    
    // Over the range slider or the price-only exit button: no crosshair/tooltip (unless a pane
    // drag-zoom is in progress)
    if (!zoomActive && (isInRangeSlider(e.target) || isOnPriceOnlyExit(e.target))) {
      setShowCrosshair(false);
      setHoverPane(null);
      setTooltipData(null);
      return;
    }

    const plotRect = getPlotRect();
    if (!plotRect) return;
    
    // Get mouse position relative to the plot
    const x = e.clientX - plotRect.left;
    const hovered = getHoveredPane(e.clientY);

    // Update crosshair position (horizontal line only on the pane under the cursor)
    setCrosshairPosition({ x, y: hovered ? hovered.y : 0 });
    setHoverPane(hovered ? hovered.pane : null);
    setShowCrosshair(true);

    // Find tooltip data - its body depends on the pane under the cursor
    if (hovered) {
      const containerRect = containerRef.current.getBoundingClientRect();
      updateTooltipData(x, hovered.pane, {
        x: e.clientX - containerRect.left,
        y: e.clientY - containerRect.top
      }, e.clientX, e.clientY);
    } else {
      setTooltipData(null);
    }

    // Update zoom selection if active
    if (zoomActive) {
      setZoomEnd(x);
    }

    // Cursor feedback for "you're close enough to click this signal" - a direct style mutation
    // (not React state) since it needs to update on every mouse move without forcing a re-render.
    if (!zoomActive) {
      const canvas = containerRef.current.querySelector('.price-chart-canvas');
      const pricePoint = getPricePanePoint(e.clientX, e.clientY);
      if (yDrag || pricePoint?.onAxis) {
        if (canvas) canvas.style.cursor = yDrag?.mode === 'pan' ? 'grabbing' : 'ns-resize';
      } else {
        if (canvas) canvas.style.cursor = signalAt(e.clientX, e.clientY) ? 'pointer' : '';
      }
    }
  }, [zoomActive, yDrag, updateTooltipData, signalAt, getPlotRect, getHoveredPane, getPricePanePoint]);

  // Handle mouse up for zoom selection end
  const handleMouseUp = useCallback((e) => {
    if (!zoomActive || !containerRef.current) {
      setZoomActive(false);
      return;
    }

    // Calculate zoom range
    const plotRect = getPlotRect();
    const containerWidth = plotRect ? plotRect.width : containerRef.current.clientWidth;
    // Pixels map to time through the plot range (what is drawn), not the logical dateRange
    const currentDateRange = plotRange || chartData.current.dateRange;

    if (!currentDateRange || currentDateRange.length !== 2) {
      setZoomActive(false);
      return;
    }

    // Get start and end dates for zoom. Divide by containerWidth BEFORE clamping to [0, 1] -
    // clamping the raw pixel offset against the literal bound 1 (instead of the ratio) collapsed
    // endRatio to ~1/containerWidth on virtually every drag, since zoomStart/zoomEnd are pixel
    // values almost always greater than 1.
    const startRatio = Math.max(0, Math.min(zoomStart, zoomEnd) / containerWidth);
    const endRatio = Math.min(1, Math.max(zoomStart, zoomEnd) / containerWidth);

    // Only apply zoom if selection is significant (more than 5% of width) - anything smaller is
    // not a zoom: a click selects the bar (or the signal) under it.
    if (Math.abs(endRatio - startRatio) < 0.05) {
      // A short drag is neither a zoom nor a click. A click on the price pane selects its bar (the
      // same bar again clears it) and leaves the zoom alone; charts whose candles tell nothing keep
      // "a click off the signals clears".
      const press = pressRef.current;
      if (press && isClick(e.clientX - press.x, e.clientY - press.y)) {
        const index = getPricePanePoint(e.clientX, e.clientY) ? clickedBar(e.clientX, e.clientY) : null;
        if (index !== null || !barsSelectable) {
          const next = toggleBar(selectedIndex, index);
          setSelection(next === null ? null : { index: next, viaKey: false });
          setChartActive(next !== null);
        }
      }
      setZoomActive(false);
      return;
    }

    // A drag into the half-slot margin must not take the window past the data's own range
    const originalRange = originalDateRange || chartData.current.dateRange;
    const newStartDate = new Date(Math.max(
      xToTime(startRatio * containerWidth, currentDateRange, containerWidth), originalRange[0].getTime()));
    const newEndDate = new Date(Math.min(
      xToTime(endRatio * containerWidth, currentDateRange, containerWidth), originalRange[1].getTime()));
    if (newEndDate <= newStartDate) {
      setZoomActive(false);
      return;
    }

    // Apply zoom
    setDateRange([newStartDate, newEndDate]);
    setZoomActive(false);
  }, [
    zoomActive, zoomStart, zoomEnd, plotRange, originalDateRange, clickedBar, getPricePanePoint, selectedIndex,
    barsSelectable, getPlotRect, setDateRange
  ]);
  
  // Handle mouse wheel for zoom in/out
  const handleMouseWheel = useCallback((e) => {
    if (!containerRef.current) return;
    // Only over the panes / range slider: the controls row, legend, zone controls, titles and the
    // reason note scroll the page normally (and the N field keeps its own wheel behaviour).
    if (!isWheelZoomTarget(e.target) || isInChartUi(e.target)) return;
    e.preventDefault(); // Prevent page scrolling (and Ctrl+wheel page zoom)

    // Vertical zoom: Shift/Ctrl + wheel over the price pane, or the plain wheel over its price
    // axis strip - scales the price axis around the price under the cursor.
    const pricePoint = getPricePanePoint(e.clientX, e.clientY);
    if (pricePoint && (e.shiftKey || e.ctrlKey || e.metaKey || pricePoint.onAxis)) {
      // Legacy mousewheel / DOMMouseScroll duplicates of the same tick: handled once, as 'wheel'.
      if (e.type !== 'wheel' || !effectivePriceRange) return;
      // Shift+wheel arrives as horizontal scroll (deltaX) in Chromium / Windows
      const rawDelta = e.deltaY || e.deltaX;
      if (!rawDelta) return;
      // Normalised to px (deltaMode 1 = lines, 2 = pages); the step scales with the delta's size:
      // a mouse notch (~100px) = one 15% step, a pinch's small deltas = proportionally less.
      const deltaPx = rawDelta * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1);
      const notches = Math.min(Y_WHEEL_MAX_NOTCHES, Math.abs(deltaPx) / WHEEL_NOTCH_PX);
      const step = Math.pow(Y_WHEEL_FACTOR, notches);
      const factor = deltaPx > 0 ? step : 1 / step; // wheel down = zoom out
      const { min, max } = effectivePriceRange;
      const pivot = max - (pricePoint.py / pricePoint.height) * (max - min);
      const next = clampPriceRange(pivot - (pivot - min) * factor, pivot + (max - pivot) * factor);
      if (next) {
        // The span clamp recentres; keep the pivot under the cursor instead.
        const ratio = (pivot - min) / (max - min);
        const span = next.max - next.min;
        setPriceYRange(boundPriceRange({ min: pivot - ratio * span, max: pivot - ratio * span + span }));
      }
      return;
    }

    // Get current dateRange or use the original
    const currentDateRange = dateRange || chartData.current.dateRange;
    
    if (!currentDateRange || currentDateRange.length !== 2) return;
    
    const plotRect = getPlotRect();
    if (!plotRect || plotRect.width === 0) return;
    
    // Get mouse position relative to the plot width
    const mouseX = e.clientX - plotRect.left;
    
    // Calculate current date at mouse position - through the drawn plot range, so the pivot is
    // the bar actually under the cursor. The zoom itself works in the plot range's zoom
    // coordinate (bar index with a bar axis, see timeToZoomCoord): a wheel step changes the number
    // of bars in view by the same ratio, whatever nights / weekends lie inside the window.
    const plot = plotRange || currentDateRange;
    const toCoord = (ms) => timeToZoomCoord(ms, plot);
    const pivotTime = toCoord(xToTime(mouseX, plot, plotRect.width));
    const windowStart = toCoord(currentDateRange[0].getTime());
    const totalTime = toCoord(currentDateRange[1].getTime()) - windowStart;
    if (!(totalTime > 0)) return;
    
    // Determine zoom direction and factor
    // Normalize wheel delta across browsers
    const delta = e.deltaY || e.detail || e.wheelDelta;
    const zoomOut = delta > 0;
    
    // Use a zoom factor of 15% per wheel tick
    const zoomFactor = zoomOut ? 1.15 : 0.85; 
    
    // Calculate new timespan
    const currentTimespan = totalTime;
    const newTimespan = currentTimespan * zoomFactor;
    
    // Calculate new start and end dates based on the pivot point
    // (clamped: over the half-slot margins the pivot lies just outside the logical window)
    const pivotRatio = Math.min(1, Math.max(0, (pivotTime - windowStart) / totalTime));
    const newStartTime = pivotTime - (pivotRatio * newTimespan);
    const newEndTime = newStartTime + newTimespan;
    
    // Apply bounds checking against original date range
    const originalRange = originalDateRange || chartData.current.dateRange;
    const minStartTime = toCoord(originalRange[0].getTime());
    const maxEndTime = toCoord(originalRange[1].getTime());
    const originalTimespan = maxEndTime - minStartTime;
    
    // Don't allow zooming out beyond original range
    if (newStartTime <= minStartTime && newEndTime >= maxEndTime) {
      setDateRange(originalRange);
      return;
    }
    
    // Don't allow zooming in too far (prevent excessive zoom)
    const minTimespan = originalTimespan * 0.01; // Minimum 1% of original range
    if (newTimespan < minTimespan) return;
    
    // Apply the zoom, keeping within the original bounds
    const boundedStart = new Date(zoomCoordToTime(Math.max(newStartTime, minStartTime), plot));
    const boundedEnd = new Date(zoomCoordToTime(Math.min(newEndTime, maxEndTime), plot));
    
    setDateRange([boundedStart, boundedEnd]);
  }, [dateRange, plotRange, originalDateRange, getPlotRect, getPricePanePoint, effectivePriceRange, clampPriceRange, boundPriceRange, setDateRange]);
  
  // Handle mouse leave
  const handleMouseLeave = useCallback(() => {
    setShowCrosshair(false);
    setHoverPane(null);
    setTooltipData(null);
    
    // Cancel zoom if active
    if (zoomActive) {
      setZoomActive(false);
    }
  }, [zoomActive]);
  
  // Reset zoom to original date range
  // Reset Zoom resets both axes: the date window and any manual price-axis range.
  const handleResetZoom = useCallback(() => {
    setDateRange(originalDateRange);
    setPriceYRange(null);
  }, [originalDateRange, setDateRange]);

  // Double-click on the price axis strip: back to auto-fit (vertical only).
  const handleDoubleClick = useCallback((e) => {
    const pricePoint = getPricePanePoint(e.clientX, e.clientY);
    if (pricePoint?.onAxis) setPriceYRange(null);
  }, [getPricePanePoint]);
  
  // Set up event handlers for crosshair, tooltip, and zoom
  useEffect(() => {
    // Add mouse event listeners to container
    const currentContainerRef = containerRef.current;
    if (currentContainerRef) {
      currentContainerRef.addEventListener('mousedown', handleMouseDown);
      currentContainerRef.addEventListener('mousemove', handleMouseMove);
      currentContainerRef.addEventListener('mouseup', handleMouseUp);
      currentContainerRef.addEventListener('mouseleave', handleMouseLeave);
      currentContainerRef.addEventListener('dblclick', handleDoubleClick);

      // Add wheel event listener with passive: false to prevent scrolling
      // Use all variations for cross-browser compatibility
      currentContainerRef.addEventListener('wheel', handleMouseWheel, { passive: false });
      currentContainerRef.addEventListener('mousewheel', handleMouseWheel, { passive: false });
      currentContainerRef.addEventListener('DOMMouseScroll', handleMouseWheel, { passive: false });
    }
    
    // Cleanup
    return () => {
      if (currentContainerRef) {
        currentContainerRef.removeEventListener('mousedown', handleMouseDown);
        currentContainerRef.removeEventListener('mousemove', handleMouseMove);
        currentContainerRef.removeEventListener('mouseup', handleMouseUp);
        currentContainerRef.removeEventListener('mouseleave', handleMouseLeave);
        currentContainerRef.removeEventListener('dblclick', handleDoubleClick);

        currentContainerRef.removeEventListener('wheel', handleMouseWheel);
        currentContainerRef.removeEventListener('mousewheel', handleMouseWheel);
        currentContainerRef.removeEventListener('DOMMouseScroll', handleMouseWheel);
      }
    };
  }, [handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave, handleMouseWheel, handleDoubleClick]);
  
  // Calculate chart width based on container
  const getChartWidth = () => measuredWidth ?? width;
  
  // Render zoom selection overlay
  const renderZoomSelection = () => {
    if (!zoomActive || zoomStart === null || zoomEnd === null) return null;
    
    const left = Math.min(zoomStart, zoomEnd);
    const width = Math.abs(zoomEnd - zoomStart);
    
    return (
      <div 
        className="zoom-selection"
        style={{
          position: 'absolute',
          left,
          top: 0,
          width,
          height: '100%',
          backgroundColor: 'var(--chart-selection-fill)',
          border: '1px solid var(--chart-selection-edge)',
          pointerEvents: 'none'
        }}
      />
    );
  };
  
  // Format date for display
  const formatDate = (date) => {
    if (!date) return '';
    // UTC-faked exchange wall clock (decision 0.18) — never the browser zone.
    return fmtExchangeIntl(date, { 
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };
  
  const selectedStatus = channelStatusText(selectedTradeChannels, barResults);

  const isZoomed = Boolean(dateRange && originalDateRange && (
    dateRange[0].getTime() !== originalDateRange[0].getTime() ||
    dateRange[1].getTime() !== originalDateRange[1].getTime()
  ));

  return (
    <div
      className={`reporter-chart-container${priceOnly ? ' reporter-chart-container--price-only' : ''}`}
      ref={containerRef}
    >
      {/* Everything above the price pane is chrome: not rendered in price-only fullscreen (§F3). It
          is all driven by React state, so leaving price-only brings it back unchanged. */}
      {!priceOnly && (<>
      {/* Zoom controls */}
      <div className="chart-controls">
        <div className="zoom-info">
          <button 
            className="zoom-reset-btn"
            onClick={handleResetZoom}
            disabled={!isZoomed && !priceYRange}
          >
            Reset Zoom
          </button>
          {showInstructions && (
            <button
              type="button"
              className={`zoom-reset-btn chart-help-toggle-btn${helpOpen ? ' chart-help-toggle-btn--open' : ''}`}
              onClick={toggleHelp}
              aria-expanded={helpOpen}
              aria-controls={helpId}
              title={helpOpen ? 'Hide the chart controls help' : 'Show how to zoom and pan the chart'}
              data-testid="chart-help-toggle"
            >
              ⓘ Chart controls
            </button>
          )}
        </div>

        {/* Always laid out (hidden while the axis is auto-fit), like the date badge: appearing on
            the first axis drag must not re-wrap the row and shift the pane under the pointer. */}
        <button
          type="button"
          className="zoom-reset-btn price-autofit-btn"
          onClick={() => setPriceYRange(null)}
          title="Back to fitting the price axis to the visible candles"
          style={{ visibility: priceYRange ? 'visible' : 'hidden' }}
          aria-hidden={!priceYRange}
          tabIndex={priceYRange ? 0 : -1}
        >
          Auto-fit price axis
        </button>

        {/* Date range badge - always rendered (hidden at full range) so it appearing on the first
            zoom never shifts the layout (which made the range slider jump mid-drag). */}
        {dateRange && (
          <div
            className="zoom-range-display"
            style={{ visibility: isZoomed ? 'visible' : 'hidden' }}
            aria-hidden={!isZoomed}
          >
            {formatDate(dateRange[0])} - {formatDate(dateRange[1])}
          </div>
        )}

        <button
          ref={priceOnlyToggleRef}
          type="button"
          className="zoom-reset-btn price-only-toggle-btn"
          onClick={enterPriceOnly}
          title="Price chart only, filling the screen"
        >
          ⛶ Price chart only
        </button>
      </div>

      {/* The zoom / pan help: a full-width row under the controls, collapsed by default (its
          long text in the controls row squeezed into a narrow column and made the row very tall). */}
      {showInstructions && helpOpen && (
        <div className="chart-help-box" id={helpId} data-testid="chart-help-text">
          Click and drag horizontally to zoom in on a specific time range, use the mouse wheel to zoom in/out,
          or drag the slider below the price chart (its handles resize the window, its middle pans it).
          Price axis: drag the price labels up/down (or use the wheel over them), or Shift/Ctrl + wheel over
          the price chart, to zoom vertically; Shift + drag pans it; double-click the labels to auto-fit.{' '}
          {clickHelpText({
            barsSelectable,
            channelOnBar: (barChannelSources || NONE).length > 0,
            signalChannels: (data?.tradeChannels || NONE).length > 0 || (data?.channels || NONE).length > 0,
          })}
        </div>
      )}

      {showLevelZoneControls && (
        <div className="level-zones-controls" data-testid="level-zones-controls">
          <span className="level-zones-controls__title">Level zones</span>
          <label className="level-zones-controls__item" title="Zones drawn per bar: the one containing the previous close, plus this many nearest above and below">
            N nearest
            <input
              type="number"
              className="level-zones-controls__number"
              min={0}
              max={LEVEL_ZONES_MAX_N}
              step={1}
              value={nearestNDraft ?? levelZoneSettings.nearestN}
              onChange={handleNearestNChange}
              onBlur={commitNearestN}
              onKeyDown={(e) => { if (e.key === 'Enter') commitNearestN(); }}
            />
          </label>
          <label className="level-zones-controls__item">
            <input
              type="checkbox"
              checked={levelZoneSettings.showWeak}
              onChange={(e) => updateLevelZoneSettings({ showWeak: e.target.checked })}
            />
            Show weak zones
          </label>
          <span className="level-zones-controls__item">
            <label className="level-zones-controls__item">
              <input
                type="checkbox"
                data-testid="level-zones-all-strong"
                checked={levelZoneSettings.allStrong}
                onChange={(e) => updateLevelZoneSettings({ allStrong: e.target.checked })}
              />
              All strong zones (faint)
            </label>
            <InfoTooltip
              align="left"
              text="Every strong zone, drawn faint; the N nearest stay solid. Not remembered after reload."
            />
          </span>
        </div>
      )}

      {tradeChannelView.capped && (
        <div className="trade-channels-cap-note" data-testid="trade-channels-cap">
          {tradeChannelView.inView} trade channels in view (more than {TRADE_CHANNELS_MAX_DRAWN}): zoom in to see every trade channel, or click a signal to see its own.
        </div>
      )}

      {/* Title + legend of what the price pane draws, right above it (and so also in both
          fullscreen modes): the same "Show indicators" + series chips as the IndicatorPicker above
          the chart (shared selection state, so the two stay in sync), but only the price-axis
          series, followed by the level zone swatches. */}
      <div className="price-chart-header">
        {typeof priceTitle === 'string' ? <h3 className="chart-title">{priceTitle}</h3> : priceTitle}
        <IndicatorPicker
          variant="legend"
          className="price-legend"
          testId="price-legend"
          seriesList={legendSeriesList}
          showIndicators={Boolean(legendSelection.showIndicators)}
          onToggleShow={legendSelection.setShowIndicators}
          selectedIds={legendSelection.selectedIds || new Set()}
          onToggleSeries={legendSelection.toggleSeries}
          onToggleGroup={legendSelection.toggleGroup}
        >
          {nextBarTriggers && (
            <span className="price-legend__zones" data-testid="next-bar-legend">
              <span className="price-legend__zone" title={NEXT_BAR_DESCRIPTIONS.lines}>
                <span className="nbt-legend-swatch" /> next-bar triggers
              </span>
              {hasTriggerInfo && (
                <label className="price-legend__zone" title={NEXT_BAR_DESCRIPTIONS.info}>
                  <input
                    type="checkbox"
                    checked={showTriggerInfo}
                    onChange={(e) => setShowTriggerInfo(e.target.checked)}
                    data-testid="next-bar-info-toggle"
                  />
                  info lines
                </label>
              )}
            </span>
          )}
          {showLevelZoneControls && (
            <span className="price-legend__zones">
              <span className="price-legend__zone" title={LEVEL_ZONE_DESCRIPTIONS.strong}>
                <span className="level-zones-swatch level-zones-swatch--strong" /> strong zone
              </span>
              <span className="price-legend__zone" title={LEVEL_ZONE_DESCRIPTIONS.weak}>
                <span className="level-zones-swatch level-zones-swatch--weak" /> weak zone
              </span>
              <span className="price-legend__zone" title={LEVEL_ZONE_DESCRIPTIONS.trigger}>
                <span className="level-zones-swatch level-zones-swatch--armed" /> resistance trigger zone
              </span>
              {levelZoneSettings.allStrong && (
                <span className="price-legend__zone" title={LEVEL_ZONE_DESCRIPTIONS.faint} data-testid="level-zones-faint-legend">
                  <span className="level-zones-swatch level-zones-swatch--faint" /> faint: other strong zones
                </span>
              )}
            </span>
          )}
        </IndicatorPicker>
      </div>
      </>)}
      <div
        ref={setPricePaneNode}
        className={`chart-wrapper position-relative${priceOnly ? ' price-only-pane' : ''}`}
      >
        <PriceChart
          data={data}
          width={getChartWidth()}
          height={priceChartHeightFit ?? priceChartHeight}
          dateRange={plotRange}
          visibleRange={dateRange}
          highlightTradeIndex={selectedTradeIndex}
          signalTradeIndex={signalTradeIndexMap}
          priceSeries={priceSeries}
          levelZoneRuns={levelZoneRuns}
          priceRange={priceYRange}
          positionSpans={positionSpans}
          preWindowSpan={warmupSpan}
          nextBarTriggers={nextBarTriggers}
          extraSlots={triggerSlots}
          stabilityBand={stabilitySpan}
          channelTree={channelTree}
          tradeChannels={tradeChannelView.shown.length > 0 ? tradeChannelView.shown : null}
          selectedTradeChannels={selectedTradeChannels}
          barChannels={barLines}
          selectedBarMs={selectedMs}
        />
        <Crosshair 
          show={showCrosshair} 
          position={crosshairPosition} 
          horizontal={hoverPane === 'price'}
          vertical={true}
        />
        {renderZoomSelection()}
        {priceOnly && selectedMs !== null && selectedStatus && (
          <div className="bar-channel-status" data-testid="bar-channel-status">{selectedStatus}</div>
        )}
        {priceOnly && (
          <button
            ref={priceOnlyExitRef}
            type="button"
            className="price-only-exit-btn"
            onClick={exitPriceOnly}
            title={priceOnlyNested
              ? 'Back to all charts, staying in fullscreen. Esc leaves fullscreen entirely.'
              : 'Back to all charts (Esc)'}
            aria-label={priceOnlyNested ? 'Back to all charts' : 'Exit price chart (Esc)'}
            data-testid="price-only-exit"
          >
            ✕
          </button>
        )}
      </div>

      {/* Range slider directly under the price pane - two-way synced
          with dateRange. Panes are hit-tested by their own canvas rects (getHoveredPane), so
          sitting between panes does not shift the lower panes' crosshair/tooltip. */}
      {/* Signals mode: the strategy's vote, bar by bar, right under its price pane */}
      {hasVoteStrip && !priceOnly && (
        <div className="chart-wrapper position-relative vote-strip-wrapper">
          <VoteStrip votes={votes} width={getChartWidth()} dateRange={plotRange} />
          <Crosshair show={showCrosshair} position={crosshairPosition} horizontal={false} vertical={true} />
        </div>
      )}

      {sliderShown && (
      <RangeSlider
        rows={sliderRows}
        startIndex={sliderIndices.startIndex}
        endIndex={sliderIndices.endIndex}
        onChange={handleSliderChange}
        width={getChartWidth()}
      />
      )}

      {/* The selected bar: why there was a signal, or why not. Under the price chart, so a click never
          moves the chart under the pointer. */}
      {!priceOnly && selectedMs !== null && (
        <BarDecisionPanel
          ref={panelRef}
          title={panelDate(selectedDate, runTimeFrame)}
          reasons={selectedReasons}
          tradeChannels={selectedTradeChannels}
          recorded={selectedRecorded}
          sources={barResults}
          checklist={selectedChecklist}
          runTimeFrame={runTimeFrame}
          onClear={clearSelection}
          onAskChannel={askChannel}
          onCancelChannel={cancelChannel}
        />
      )}

      {/* Lower panes - not in price-only fullscreen; the PnL panes only in the full layout */}
      {!priceOnly && (<>
      {fullPanes && (<>
      <h3 className="chart-title">Individual Trade PnL{legSuffix}</h3>
      <div className="chart-wrapper position-relative">
        <PnLChart
          data={data}
          width={getChartWidth()}
          height={pnlChartHeight}
          dateRange={plotRange}
          trades={trades}
          preWindowSpan={warmupSpan}
        />
        <Crosshair
          show={showCrosshair}
          position={crosshairPosition}
          horizontal={hoverPane === 'trade'}
          vertical={true}
        />
      </div>

      <h3 className="chart-title">
        Cumulative PnL (closed trades{longLegOnly ? ', long leg' : ''}{data?.includesShortSignals === true ? ', long + short' : ''})
      </h3>
      <div className="chart-wrapper position-relative">
        <CumulativePnLChart
          points={cumulativePoints}
          hasTrades={trades.length > 0}
          width={getChartWidth()}
          height={cumulativeChartHeight}
          dateRange={plotRange}
          preWindowSpan={warmupSpan}
        />
        <Crosshair
          show={showCrosshair}
          position={crosshairPosition}
          horizontal={hoverPane === 'cumulative'}
          vertical={true}
        />
      </div>
      </>)}
      
      {/* Sub-panes - only while some sub series is selected in the picker: the legacy indicator
          pane, then one per constructed rule pane key (at most MAX_SUB_PANES, the rest named below) */}
      {subPanes.shown.map((pane, paneIndex) => (
        <div key={pane.key} className="sub-pane" data-testid={pane.key === LEGACY_PANE ? 'indicator-pane' : 'rule-pane'}>
          <h3 className="chart-title" title={pane.title}>{pane.title}</h3>
          <div className="chart-wrapper position-relative">
            <IndicatorChart
              data={data}
              width={getChartWidth()}
              height={indicatorChartHeight}
              dateRange={plotRange}
              subSeries={pane.series}
              preWindowSpan={warmupSpan}
              paneKey={pane.key}
              showAxisTitle={!smallSubPanes}
              showDateAxis={!smallSubPanes || paneIndex === subPanes.shown.length - 1}
            />
            <Crosshair
              show={showCrosshair}
              position={crosshairPosition}
              horizontal={hoverPane === `indicator:${pane.key}`}
              vertical={true}
            />
          </div>
        </div>
      ))}
      {subPanes.hidden.length > 0 && (
        <p className="sub-panes-hidden-note" data-testid="sub-panes-hidden">
          +{subPanes.hidden.length} {subPanes.hidden.length === 1 ? 'pane' : 'panes'} hidden
          ({subPanes.hidden.map((pane) => pane.title).join('; ')}): at most {subPanes.shown.length} panes are drawn,
          turn some values off in the indicator list to see them.
        </p>
      )}
      </>)}

      {/* Render tooltip if data available */}
      {/* No checklist in it while the panel shows the selected bar's one: the tooltip stays small */}
      <ChartTooltip
        tooltipData={panelOpen && tooltipData?.checklist ? { ...tooltipData, checklist: NONE } : tooltipData}
        priceOnly={priceOnly}
      />
    </div>
  );
};

export default ReporterStyleChart;