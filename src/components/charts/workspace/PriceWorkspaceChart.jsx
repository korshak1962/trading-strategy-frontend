// src/components/charts/workspace/PriceWorkspaceChart.jsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createChart, createTextWatermark, CandlestickSeries, PriceScaleMode } from 'lightweight-charts';
import RangeSlider from '../RangeSlider';
import WorkspaceTooltip from './WorkspaceTooltip';
import { WS_TOKENS, chartThemeOptions, candleThemeOptions } from './workspaceTheme';
import { toCandleData } from './bars';
import { useLogScale, LOG_SCALE_STORAGE_KEY } from './useLogScale';
import { useSliderSync } from './useSliderSync';
import { useEscapeFit } from './useEscapeFit';
import { useThemeTokens } from '../../../theme/useTheme';
import { withAlpha } from '../../../theme/theme';
import { PRICE_PANE_KEY, paneRankOf } from './panes';
import { createPaneSizer } from './paneSizer';
import { useTabActive } from '../../tabActive';
import { exchangeZoneForTicker } from '../../../utils/dates';
// The RangeSlider's classes (.reporter-range-slider*) and the tooltip's (.chart-tooltip*) live
// with the Backtest chart: one look for both (TASK §1.2 "the same template").
import '../../ReporterStyleChart.css';
import './PriceWorkspaceChart.css';

/**
 * Layer contract (architect design D2). A layer draws one kind of thing on the shared chart
 * (channels; later indicators, levels, session shading, signals). The chart owns the engine, the
 * candles, the log scale, the slider, the autofit, the tooltip, Escape, fullscreen, the theme and
 * the attribution; everything else is a layer.
 *
 *   descriptor (the `layers` prop): { id, factory: () => layer, data }
 *   layer: {
 *     attach(ctx)              - create series / primitives / DOM; called on mount and again after
 *                                every bars change (the candle grid changed), after a detach
 *     update(data)             - new data (a new `data` reference); always follows attach
 *     applyTheme(tokens)       - recolour every series, marker and primitive (A6a)
 *     tooltipRows(barIndex, hover)
 *                              - [{label, value?, color?, note?}] for the hover tooltip (A4).
 *                                hover: { price, paneIndex, x, y } - the price under the cursor on
 *                                the price pane (the crosshair is in Normal mode, it follows the
 *                                mouse), null on the other panes (TASK_level_zone_hover_select §1.1);
 *                                x / y: the cursor in media px relative to the hovered pane's plot
 *                                (TASK_indicators_chart_volume D6: the volume profile's band).
 *                                Rows of all layers are listed in the `layers` prop order.
 *     detach()                 - remove everything it created; the instance may be attached again
 *     redraw()                 - optional: the price scale changed (log toggle, manual zoom,
 *                                resize); DOM drawn over the plot follows it
 *     fitted()                 - optional: the whole history was just put on the time axis (Fit);
 *                                the layer may add free room after the last bar
 *     escape()                 - optional: Escape was pressed; true when the layer used it (e.g.
 *                                dropped its selection) - then the chart does not Fit
 *   }
 *   ctx: {
 *     chart, candles, container,
 *     candleData()             - [{time, open, high, low, close}] of the loaded bars, ascending
 *     tokens()                 - the resolved WS_TOKENS of the current theme
 *     paneOf(groupKey)         - pane index of a pane group ('price' -> 0); -1 when the group
 *                                has no pane yet
 *     addPaneSeries(groupKey, seriesDefinition, options, paneLabel)
 *                              - adds a series to the pane of the group (stage B, design D6): the
 *                                price pane for 'price', the group's pane when it has one, else a
 *                                new pane at the bottom (above the panes of a higher panes.js rank;
 *                                `paneLabel`, optional, is written in its corner). Panes are the library's: a pane whose last
 *                                series is removed disappears and the ones below move up.
 *     removePaneSeries(series) - removes a series added with addPaneSeries
 *     subscribePanes(cb)       - cb(panes) after every change of the pane set (and once at once);
 *                                returns the unsubscribe function. For pane primitives (shading).
 *     overlayAutoscale         - autoscaleInfoProvider for overlays: they never move the price
 *                                axis, the candles of the visible window define it (A3)
 *     isLog()                  - the price scale is logarithmic
 *     isTabActive()            - the enclosing tab is the visible one (global key handlers)
 *     setTooltipSuppressed(b)  - hide the tooltip, e.g. while a handle is dragged
 *     claimClick(param)        - a layer that used a chart click (subscribeClick param) marks it,
 *     isClickClaimed(param)      so a layer that defers its own click handling (levels, which
 *                                yield to a channel line) can tell
 *   }
 * A descriptor with the same id and factory keeps its instance (update(data) only when `data`
 * changed identity); a new factory re-creates it; a removed id is detached.
 */

const PRICE_PANE = 0;
/** The muted name in the top left corner of a pane. */
const paneLabelOptions = (text, tokens) => ({
  horzAlign: 'left', vertAlign: 'top', lines: [{ text, color: tokens.flat, fontSize: 11 }],
});
// The tooltip flips left of the cursor when this much room is not left on the right.
const TOOLTIP_FLIP_PX = 280;
const overlayAutoscale = () => null;
// Off-session candles (design §5 Q1): the bar's colour at this alpha.
const OFF_SESSION_ALPHA = 0.45;
const INDICATOR_PANE_MARGINS = { top: 0.12, bottom: 0.08 };
// Price-pane scale margins (A3 ~0.08 / 0.05). They also apply to a manual range: see manualRangeRef.
const SCALE_MARGINS = { top: 0.08, bottom: 0.05 };
// A plot drag becomes a vertical price pan only past this many pixels, and only if mainly vertical.
const VPAN_THRESHOLD_PX = 3;

/**
 * The shared price chart (TASK stage A): candles on lightweight-charts v5 with a log / linear
 * price scale (A1), the bottom range slider (A2), autofit to the candles of the visible window
 * (A3), the hover tooltip (A4), Escape = Fit (A5), the TradingView attribution (A6) and the theme
 * re-applied to every layer (A6a). The height follows from the panes: each has its own, set by dragging its bottom
 * border and remembered in the browser (paneSizer.js).
 * @param {Object} props
 * @param {Array<{date:string, open:number, high:number, low:number, close:number}>} props.bars
 * @param {string} props.timeframe
 * @param {string} props.ticker
 * @param {Array<{id:string, factory:Function, data:*}>} [props.layers]
 * @param {(range:{startIndex:number, endIndex:number}) => void} [props.onRangeChange]
 * @param {string} [props.storageKey] - localStorage key of the Log choice
 * @param {React.ReactNode} [props.toolbar] - extra controls in the top-left toolbar
 * @param {React.ReactNode} [props.hint] - text under the chart
 * @param {string} [props.className] - extra class of the wrapper
 * @param {string} [props.containerClassName] - extra class of the chart container
 * @param {string} [props.emptyText]
 * @param {{offSession?: Set<number>, openFromTime?: ?number}} [props.barMarks] - candle marks
 *   (stage B, design §5): bars whose time is in `offSession` are muted (outside the strategy run
 *   session), bars from `openFromTime` on are hollow (not closed yet, provisional)
 */
export default function PriceWorkspaceChart({
  bars, timeframe, ticker, layers = null, onRangeChange = null,
  storageKey = LOG_SCALE_STORAGE_KEY, toolbar = null, hint = null,
  className = '', containerClassName = '', emptyText = 'No price data available', barMarks = null,
}) {
  const wrapperRef = useRef(null);
  const containerRef = useRef(null);
  const plotRef = useRef(null);
  const bordersRef = useRef(null);
  const sizerRef = useRef(null);
  const chartRef = useRef(null);
  const candlesRef = useRef(null);
  const candleDataRef = useRef([]);
  const ctxRef = useRef(null);
  // id -> {factory, instance, data, attached}
  const layerMapRef = useRef(new Map());
  // Layer ids in the order of the latest `layers` prop: the tooltip lists the rows in this order,
  // not in attach order (a layer whose data arrives later attaches later).
  const layerOrderRef = useRef([]);
  const layersPropRef = useRef(layers);
  // Manual price-axis zoom of the price pane: null = auto-fit to the visible candles (A3).
  // Rule (fix round 1): the axis goes manual ONLY on an explicit price-axis gesture - a wheel over
  // the price axis or a mainly vertical drag of the plot (|dy| > 3 px and |dy| > |dx|). A
  // horizontal pan, a time zoom and every slider move keep / re-run the autofit to the candles
  // of the new window. An explicit manual range is sticky across time changes (the slider follows
  // the time axis, it does not touch the price axis) until Fit, Escape, a double-click on the
  // price axis, a new load or a Log / Linear switch - the A3 reset gestures.
  // The range is stored as the price range of the scale's INNER area (inside scaleMargins),
  // which is what autoscaleInfoProvider's priceRange means to lightweight-charts.
  const manualRangeRef = useRef(null);
  const tooltipSuppressedRef = useRef(false);
  // Stage B panes: series -> pane group key (addPaneSeries), pane-set subscribers.
  const seriesGroupRef = useRef(new Map());
  const paneSubsRef = useRef(new Set());
  const panesChangePendingRef = useRef(false);
  // Labels of the panes that have one: pane group key -> {text, mark}.
  const paneLabelsRef = useRef(new Map());
  const measureSliderRef = useRef(null);
  const barMarksRef = useRef(barMarks);
  // The candle data last sent to the library and the grid it was built on (marks effect diff).
  const styledRef = useRef(null);
  const styledGridRef = useRef(null);

  const tabActive = useTabActive();
  const tabActiveRef = useRef(tabActive);
  useEffect(() => { tabActiveRef.current = tabActive; }, [tabActive]);

  const tokens = useThemeTokens(WS_TOKENS);
  const tokensRef = useRef(tokens);

  const [log, setLog] = useLogScale(storageKey);
  const logRef = useRef(log);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tip, setTip] = useState(null);
  const [sliderWidth, setSliderWidth] = useState(0);

  const candleData = useMemo(() => toCandleData(bars), [bars]);
  const hasBars = candleData.length > 0;
  const sliderRows = useMemo(() => candleData.map(c => ({ ms: c.time * 1000, close: c.close })), [candleData]);
  const { range, fromLogical, onSliderChange, bindChart } = useSliderSync(candleData.length, onRangeChange);
  const zone = exchangeZoneForTicker(ticker);

  useEffect(() => { layersPropRef.current = layers; }, [layers]);

  // ---- fullscreen (native API: Escape-to-exit for free) ----
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrapperRef.current?.requestFullscreen();
  };

  /** Re-runs the price pane's autoscale (after the manual range or the scale mode changed). */
  const refreshPriceScale = useCallback(() => {
    // Re-applying (even empty) options makes lightweight-charts re-invoke autoscaleInfoProvider.
    candlesRef.current?.applyOptions({});
    // Layers with DOM over the plot (the channel handle) follow the new scale after the repaint.
    requestAnimationFrame(() => {
      for (const entry of layerMapRef.current.values()) entry.instance.redraw?.();
    });
  }, []);

  /**
   * The whole loaded history on the time axis: the bars -0.5 .. n-0.5, the same mapping the slider
   * uses (useSliderSync); a layer may add free room after them (`fitted`), the slider stays full.
   */
  const fitTime = useCallback(() => {
    const n = candleDataRef.current.length;
    if (n === 0 || !chartRef.current) return;
    chartRef.current.timeScale().setVisibleLogicalRange({ from: -0.5, to: n - 0.5 });
    for (const entry of layerMapRef.current.values()) entry.instance.fitted?.();
  }, []);

  /** Fit: full history, auto price range (A3 "Fit", double-click on the price axis, Escape). */
  const fit = useCallback(() => {
    if (!chartRef.current) return;
    manualRangeRef.current = null;
    // The library's own price-axis drag switches autoScale off; Fit turns it back on.
    chartRef.current.priceScale('right').applyOptions({ autoScale: true });
    refreshPriceScale();
    fitTime();
  }, [refreshPriceScale, fitTime]);
  // Escape: a layer that holds a selection drops it first (the level zone); otherwise Fit.
  const escapeOrFit = useCallback(() => {
    for (const entry of layerMapRef.current.values()) {
      if (entry.instance.escape?.()) return;
    }
    fit();
  }, [fit]);
  useEscapeFit(escapeOrFit, tabActive);

  // ---- stage B panes (design D6) ----
  /** Group key per pane index ('price' for pane 0); null for a pane holding no known series. */
  const paneGroups = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return [];
    return chart.panes().map((pane, i) => {
      if (i === PRICE_PANE) return PRICE_PANE_KEY;
      for (const s of pane.getSeries()) {
        const k = seriesGroupRef.current.get(s);
        if (k) return k;
      }
      return null;
    });
  }, []);

  /**
   * Puts the panes in the order of their ranks (panes.js); equal ranks stay as they are. false: the library has not
   * built every pane yet (it does so when it draws) and cannot move one.
   */
  const sortPanes = useCallback((chart) => {
    const panes = chart.panes();
    const rankOf = paneGroups().map((key, i) => (i === PRICE_PANE ? -1 : paneRankOf(key)));
    const wanted = panes.map((pane, i) => ({ pane, rank: rankOf[i] })).sort((a, b) => a.rank - b.rank);
    if (wanted.every(({ pane }, i) => pane === panes[i])) return true;
    if (panes.some((pane) => !pane.getHTMLElement())) return false;
    wanted.forEach(({ pane }, i) => pane.moveTo(i));
    return true;
  }, [paneGroups]);

  /** After a pane was added / removed: order, heights, the slider width, pane subscribers. */
  const panesChanged = useCallback(() => {
    if (panesChangePendingRef.current) return;
    panesChangePendingRef.current = true;
    requestAnimationFrame(() => {
      panesChangePendingRef.current = false;
      const chart = chartRef.current;
      if (!chart) return;
      if (!sortPanes(chart)) { panesChanged(); return; }
      const panes = chart.panes();
      sizerRef.current?.layout();
      for (const cb of paneSubsRef.current) cb(panes);
      measureSliderRef.current?.();
    });
  }, [sortPanes]);

  // ---- layers: attach / update / detach against the current descriptors ----
  const syncLayers = useCallback((descriptors) => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const map = layerMapRef.current;
    const seen = new Set();
    const order = [];
    for (const d of descriptors || []) {
      if (!d || !d.id || typeof d.factory !== 'function') continue;
      if (!seen.has(d.id)) order.push(d.id);
      seen.add(d.id);
      let entry = map.get(d.id);
      if (entry && entry.factory !== d.factory) {
        entry.instance.detach();
        map.delete(d.id);
        entry = null;
      }
      if (!entry) {
        const instance = d.factory();
        instance.attach(ctx);
        instance.update(d.data);
        map.set(d.id, { factory: d.factory, instance, data: d.data });
      } else if (entry.data !== d.data) {
        entry.data = d.data;
        entry.instance.update(d.data);
      }
    }
    for (const [id, entry] of map) {
      if (seen.has(id)) continue;
      entry.instance.detach();
      map.delete(id);
    }
    layerOrderRef.current = order;
  }, []);

  const detachAllLayers = useCallback(() => {
    for (const entry of layerMapRef.current.values()) entry.instance.detach();
    layerMapRef.current.clear();
    layerOrderRef.current = [];
  }, []);

  /** Candle data with the stage B marks: muted off-session bars, hollow open bars (design §5). */
  const styledCandles = useCallback(() => {
    const data = candleDataRef.current;
    const marks = barMarksRef.current;
    const off = marks?.offSession;
    const openFrom = marks?.openFromTime ?? null;
    if ((!off || off.size === 0) && openFrom === null) return data;
    const tv = tokensRef.current;
    return data.map((c) => {
      const isOff = off ? off.has(c.time) : false;
      const isOpen = openFrom !== null && c.time >= openFrom;
      if (!isOff && !isOpen) return c;
      const base = c.close >= c.open ? tv.up : tv.down;
      const col = isOff ? withAlpha(base, OFF_SESSION_ALPHA) : base;
      return isOpen
        ? { ...c, color: tv.bg, borderColor: col, wickColor: col }
        : { ...c, color: col, borderColor: col, wickColor: col };
    });
  }, []);

  const measureSlider = useCallback(() => {
    const chart = chartRef.current;
    const el = containerRef.current;
    if (!chart || !el || el.clientWidth === 0) return;
    const w = Math.max(0, Math.floor(el.clientWidth - chart.priceScale('right').width()));
    setSliderWidth(prev => (prev === w ? prev : w));
  }, []);

  // ---- the chart itself: created once per "has bars" period ----
  useEffect(() => {
    if (!hasBars || !containerRef.current) return undefined;
    const el = containerRef.current;
    const theme = tokensRef.current;
    const seriesGroups = seriesGroupRef.current;
    const paneSubs = paneSubsRef.current;
    const claimedClicks = new WeakSet();
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      rightPriceScale: {
        scaleMargins: SCALE_MARGINS,
        mode: logRef.current ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 1 },
      // A6: the visible link to tradingview.com (Apache-2.0 NOTICE obligation). Never hidden.
      // The library's own separators take from the neighbour: full screen only (paneSizer.js).
      layout: { attributionLogo: true, panes: { enableResize: false } },
    });
    chart.applyOptions(chartThemeOptions(theme));
    chartRef.current = chart;
    const sizer = createPaneSizer({ plot: plotRef.current, host: bordersRef.current, container: el, chart, groups: paneGroups });
    sizerRef.current = sizer;
    sizer.layout();
    // Dev builds only: the chart API on its container, for Playwright checks of the testers.
    if (import.meta.env.DEV) el.__wsChart = chart;

    const candles = chart.addSeries(CandlestickSeries, {
      ...candleThemeOptions(theme),
      lastValueVisible: false,
      priceLineVisible: false,
      // Manual: the stored range is already the inner (inside scaleMargins) range, see setManual.
      autoscaleInfoProvider: (original) => (manualRangeRef.current
        ? { priceRange: manualRangeRef.current, margins: { above: 0, below: 0 } }
        : original()),
    }, PRICE_PANE);
    candlesRef.current = candles;
    bindChart(chart);

    const paneLabels = paneLabelsRef.current;
    paneLabels.clear();
    ctxRef.current = {
      chart,
      candles,
      container: el,
      candleData: () => candleDataRef.current,
      tokens: () => tokensRef.current,
      paneOf: (key) => (key === PRICE_PANE_KEY ? PRICE_PANE : paneGroups().indexOf(key)),
      addPaneSeries: (key, definition, options, paneLabel = null) => {
        let idx = key === PRICE_PANE_KEY ? PRICE_PANE : paneGroups().indexOf(key);
        const isNew = idx < 0;
        if (isNew) idx = chart.panes().length;
        const s = chart.addSeries(definition, options, idx);
        seriesGroupRef.current.set(s, key);
        // The chart-level rightPriceScale options (Log) are every pane's default: only the price
        // pane is logarithmic (BA §3.9), indicator panes are linear.
        if (idx !== PRICE_PANE) {
          // Margins: the top / bottom tick labels must not be cut by the pane separator (m7).
          s.priceScale().applyOptions({ mode: PriceScaleMode.Normal, autoScale: true, scaleMargins: INDICATOR_PANE_MARGINS });
          if (isNew && paneLabel) {
            paneLabels.set(key, { text: paneLabel, mark: createTextWatermark(s.getPane(), paneLabelOptions(paneLabel, tokensRef.current)) });
          }
          panesChanged();
        }
        return s;
      },
      removePaneSeries: (s) => {
        if (!s) return;
        const key = seriesGroupRef.current.get(s);
        seriesGroupRef.current.delete(s);
        try { chart.removeSeries(s); } catch { /* already gone with the chart */ }
        if (key && key !== PRICE_PANE_KEY) {
          // the last series of a pane takes the pane, and its label, with it
          if (![...seriesGroupRef.current.values()].includes(key)) paneLabels.delete(key);
          panesChanged();
        }
      },
      subscribePanes: (cb) => {
        paneSubsRef.current.add(cb);
        cb(chart.panes());
        return () => paneSubsRef.current.delete(cb);
      },
      overlayAutoscale,
      isLog: () => logRef.current,
      isTabActive: () => tabActiveRef.current,
      setTooltipSuppressed: (on) => {
        tooltipSuppressedRef.current = Boolean(on);
        if (on) setTip(null);
      },
      claimClick: (param) => { if (param && typeof param === 'object') claimedClicks.add(param); },
      isClickClaimed: (param) => Boolean(param && typeof param === 'object' && claimedClicks.has(param)),
    };

    const ro = new ResizeObserver(() => {
      // 0 wide = the tab is hidden (keep-alive): keep the size; showing it fires again.
      if (el.clientWidth === 0) return;
      chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
      measureSlider();
      requestAnimationFrame(() => {
        for (const entry of layerMapRef.current.values()) entry.instance.redraw?.();
      });
    });
    ro.observe(el);

    const onLogicalRange = (logical) => {
      fromLogical(logical);
      measureSlider();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onLogicalRange);

    // ---- A4 tooltip ----
    const onCrosshair = (param) => {
      const data = candleDataRef.current;
      const point = param.point;
      if (tooltipSuppressedRef.current || !point || param.logical === undefined) {
        setTip(null);
        return;
      }
      // Every pane shares the time axis and the crosshair (stage B): the tooltip shows in all of
      // them. point.y is relative to the hovered pane; the tooltip is placed in container terms.
      const paneIndex = param.paneIndex ?? PRICE_PANE;
      const plotWidth = el.clientWidth - chart.priceScale('right').width();
      let paneTop = 0;
      let paneHeight;
      try {
        paneHeight = chart.paneSize(paneIndex).height;
        if (paneIndex !== PRICE_PANE) {
          const paneEl = chart.panes()[paneIndex]?.getHTMLElement();
          if (paneEl) paneTop = paneEl.getBoundingClientRect().top - el.getBoundingClientRect().top;
        }
      } catch {
        setTip(null);
        return;
      }
      if (point.x < 0 || point.x > plotWidth || point.y < 0 || point.y > paneHeight) {
        setTip(null);
        return;
      }
      const i = Math.round(param.logical);
      if (i < 0 || i >= data.length) { setTip(null); return; }
      // The price under the cursor, on the price pane only (coordinateToPrice follows the log scale).
      let price = null;
      if (paneIndex === PRICE_PANE) {
        const p = candles.coordinateToPrice(point.y);
        price = Number.isFinite(p) ? p : null;
      }
      const hover = { price, paneIndex, x: point.x, y: point.y };
      // Rows in the `layers` prop order (the caller's descriptor order), whatever order the layers
      // attached in; tooltipRows is called on every layer (it also drives each layer's hover state).
      const rows = [];
      const map = layerMapRef.current;
      for (const id of layerOrderRef.current) {
        const entry = map.get(id);
        const r = entry?.instance.tooltipRows?.(i, hover);
        if (r && r.length) rows.push(...r);
      }
      setTip({
        x: point.x,
        y: paneTop + point.y,
        flip: point.x + TOOLTIP_FLIP_PX > plotWidth,
        bar: data[i],
        prevClose: i > 0 ? data[i - 1].close : null,
        rows,
      });
    };
    chart.subscribeCrosshairMove(onCrosshair);

    // ---- price axis: wheel zoom, double-click = Fit, vertical pan of the plot ----
    // lightweight-charts' wheel only zooms time and its drag only pans time; the price axis is
    // zoomed / panned by hand through the candles' autoscaleInfoProvider. In log mode the math is
    // done on ln(price), so the price under the cursor stays put in both scales.
    const toScale = (v) => (logRef.current ? Math.log(v) : v);
    const fromScale = (v) => (logRef.current ? Math.exp(v) : v);
    const paneHeight = () => chart.paneSize(PRICE_PANE).height;
    const overPriceAxis = (e) => {
      const rect = el.getBoundingClientRect();
      return e.clientX - rect.left >= rect.width - chart.priceScale('right').width()
        && e.clientY - rect.top < paneHeight();
    };
    /** The price range shown from the pane's top edge to its bottom edge (margins included). */
    const visibleRange = () => {
      const top = candles.coordinateToPrice(0);
      const bottom = candles.coordinateToPrice(paneHeight());
      if (top === null || bottom === null) return null;
      return { minValue: Math.min(top, bottom), maxValue: Math.max(top, bottom) };
    };
    const validForScale = (r) => r && Number.isFinite(r.minValue) && Number.isFinite(r.maxValue)
      && r.maxValue > r.minValue && (!logRef.current || r.minValue > 0);
    /**
     * Makes `visible` (edge-to-edge, as visibleRange() reads it) the manual range. lightweight-charts
     * lays the autoscale priceRange out INSIDE scaleMargins, so the margins are taken off here in
     * scale space; otherwise every wheel tick / pan step would be stretched by them and the price
     * under the cursor would drift (tester minor, ~0.8 % over 3 ticks).
     */
    const setManual = (visible) => {
      if (!validForScale(visible)) return false;
      const lo = toScale(visible.minValue);
      const hi = toScale(visible.maxValue);
      const span = hi - lo;
      const inner = {
        minValue: fromScale(lo + span * SCALE_MARGINS.bottom),
        maxValue: fromScale(hi - span * SCALE_MARGINS.top),
      };
      if (!validForScale(inner)) return false;
      manualRangeRef.current = inner;
      refreshPriceScale();
      return true;
    };

    function onWheel(e) {
      if (!overPriceAxis(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const cursor = candles.coordinateToPrice(e.clientY - rect.top);
      const cur = visibleRange();
      if (cursor === null || !validForScale(cur) || (logRef.current && cursor <= 0)) return;
      // Scroll up zooms in, down zooms out, anchored on the cursor's price.
      const factor = e.deltaY < 0 ? 0.9 : 1 / 0.9;
      const c = toScale(cursor);
      const top = fromScale(c + (toScale(cur.maxValue) - c) * factor);
      const bottom = fromScale(c + (toScale(cur.minValue) - c) * factor);
      setManual({ minValue: Math.min(top, bottom), maxValue: Math.max(top, bottom) });
    }
    // Capture phase: the library's own wheel listener sits on its inner canvas and would zoom
    // time first during the bubble phase.
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });

    function onDblClick(e) {
      if (overPriceAxis(e)) fit();
    }
    el.addEventListener('dblclick', onDblClick);

    // A left drag in the plot is the library's time pan. It ALSO pans the price axis only once it
    // is recognised as vertical: the first move past VPAN_THRESHOLD_PX decides the gesture, and
    // |dy| > |dx| makes it a price pan for the rest of the drag; otherwise the drag stays a pure
    // time pan and the price axis keeps auto-fitting (A3, fix round 1).
    let vDrag = null;
    function inPlotArea(e) {
      const rect = el.getBoundingClientRect();
      return e.clientX - rect.left < rect.width - chart.priceScale('right').width()
        && e.clientY - rect.top < paneHeight();
    }
    function onPlotMouseMove(e) {
      if (!vDrag) return;
      const dx = e.clientX - vDrag.x;
      const dy = e.clientY - vDrag.y;
      if (vDrag.mode === null) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= VPAN_THRESHOLD_PX) return;
        vDrag.mode = Math.abs(dy) > Math.abs(dx) ? 'price' : 'time';
        if (vDrag.mode === 'price') {
          // Read the range only now: an auto axis may have refit since mousedown.
          vDrag.range = visibleRange();
          vDrag.y0 = vDrag.y;
        }
      }
      if (vDrag.mode !== 'price' || !validForScale(vDrag.range)) return;
      // Shift (not scale) by the pixel delta: the price under the cursor stays under it.
      const lo = toScale(vDrag.range.minValue);
      const hi = toScale(vDrag.range.maxValue);
      const delta = (e.clientY - vDrag.y0) * ((hi - lo) / paneHeight());
      setManual({ minValue: fromScale(lo + delta), maxValue: fromScale(hi + delta) });
    }
    function onPlotMouseUp() {
      vDrag = null;
      window.removeEventListener('mousemove', onPlotMouseMove);
      window.removeEventListener('mouseup', onPlotMouseUp);
    }
    function onPlotMouseDown(e) {
      // Not preventDefault: the library's own time pan keeps seeing the same drag.
      // Not a drag of a pane separator (full screen) either: that is no gesture on the plot.
      if (e.button !== 0 || e.target?.tagName !== 'CANVAS' || !inPlotArea(e)) return;
      vDrag = { x: e.clientX, y: e.clientY, mode: null, range: null, y0: e.clientY };
      window.addEventListener('mousemove', onPlotMouseMove);
      window.addEventListener('mouseup', onPlotMouseUp);
    }
    el.addEventListener('mousedown', onPlotMouseDown);

    return () => {
      sizer.destroy();
      sizerRef.current = null;
      detachAllLayers();
      window.removeEventListener('mousemove', onPlotMouseMove);
      window.removeEventListener('mouseup', onPlotMouseUp);
      el.removeEventListener('wheel', onWheel, { capture: true });
      el.removeEventListener('dblclick', onDblClick);
      el.removeEventListener('mousedown', onPlotMouseDown);
      chart.unsubscribeCrosshairMove(onCrosshair);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onLogicalRange);
      ro.disconnect();
      bindChart(null);
      seriesGroups.clear();
      paneSubs.clear();
      ctxRef.current = null;
      chartRef.current = null;
      candlesRef.current = null;
      chart.remove();
    };
  }, [hasBars, bindChart, fromLogical, measureSlider, refreshPriceScale, fit, detachAllLayers, paneGroups, panesChanged]);

  // ---- bars: new candle grid -> set data, fit, re-attach every layer on the new grid ----
  useEffect(() => {
    const chart = chartRef.current;
    const candles = candlesRef.current;
    if (!chart || !candles) return;
    candleDataRef.current = candleData;
    manualRangeRef.current = null;
    chart.priceScale('right').applyOptions({ autoScale: true });
    setTip(null);
    const styled = styledCandles();
    candles.setData(styled);
    styledRef.current = styled;
    styledGridRef.current = candleData;
    fitTime();
    // Layers are re-attached (not just updated): their series sit on the old grid. The same
    // instances, so their own state (e.g. channel edits of the current run) survives.
    for (const entry of layerMapRef.current.values()) {
      entry.instance.detach();
      entry.instance.attach(ctxRef.current);
      entry.instance.update(entry.data);
    }
    syncLayers(layersPropRef.current);
    // Fit again after the first paint: on a just-created chart the range set above does not
    // stick (the library lays the time scale out with its default bar spacing on first paint).
    const raf = requestAnimationFrame(() => { fitTime(); measureSlider(); });
    return () => cancelAnimationFrame(raf);
  }, [candleData, hasBars, syncLayers, measureSlider, fitTime, styledCandles]);

  // ---- candle marks (off-session / open bars) and their colours on a theme switch ----
  // Only the bars whose style changed are re-sent, with update(bar, historicalUpdate). Never
  // candles.setData() on the unchanged grid: in lightweight-charts 5.2.1 re-setting the candles
  // with the same time points while another series (an indicator line) shares them leaves the
  // time scale without a visible range for good - every pane goes blank (F2 round 1, B1), and a
  // load that had just been fitted fell back to the default bar spacing (B2).
  useEffect(() => {
    barMarksRef.current = barMarks;
    tokensRef.current = tokens;
    const candles = candlesRef.current;
    if (!candles || candleDataRef.current.length === 0) return;
    const prev = styledRef.current;
    const next = styledCandles();
    if (styledGridRef.current !== candleDataRef.current || !prev || prev.length !== next.length) {
      // Not drawn on this grid yet (cannot happen after the bars effect; kept as a guard).
      candles.setData(next);
      styledGridRef.current = candleDataRef.current;
      styledRef.current = next;
      return;
    }
    for (let i = 0; i < next.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (a === b || (a.color === b.color && a.borderColor === b.borderColor && a.wickColor === b.wickColor)) continue;
      candles.update(b, true);
    }
    styledRef.current = next;
  }, [barMarks, tokens, styledCandles]);

  // ---- layer descriptors changed (same bars) ----
  useEffect(() => {
    syncLayers(layers);
  }, [layers, syncLayers]);

  useEffect(() => { measureSliderRef.current = measureSlider; }, [measureSlider]);

  useEffect(() => { sizerRef.current?.setFullscreen(isFullscreen); }, [isFullscreen]);

  // ---- A1 log / linear ----
  useEffect(() => {
    logRef.current = log;
    const chart = chartRef.current;
    if (!chart) return;
    // A manual zoom is in the other scale's terms: reset it on a mode change.
    manualRangeRef.current = null;
    chart.priceScale('right').applyOptions({
      mode: log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      autoScale: true,
    });
    refreshPriceScale();
    requestAnimationFrame(measureSlider);
  }, [log, refreshPriceScale, measureSlider]);

  // ---- A6a theme: chart options, candles, then every layer's series / markers / primitives ----
  useEffect(() => {
    tokensRef.current = tokens;
    chartRef.current?.applyOptions(chartThemeOptions(tokens));
    candlesRef.current?.applyOptions(candleThemeOptions(tokens));
    for (const { text, mark } of paneLabelsRef.current.values()) mark.applyOptions(paneLabelOptions(text, tokens));
    for (const entry of layerMapRef.current.values()) entry.instance.applyTheme?.(tokens);
  }, [tokens]);

  if (!hasBars) {
    return <div className="ws-chart-empty">{emptyText}</div>;
  }

  return (
    <div className={`ws-chart-wrapper${className ? ` ${className}` : ''}`} ref={wrapperRef} data-testid="ws-chart">
      <div className="ws-toolbar">
        <button
          type="button"
          className="ws-tool-btn"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
          data-testid="ws-fullscreen"
        >
          {isFullscreen ? '✕' : '⛶'}
        </button>
        <button
          type="button"
          className={`ws-tool-btn ws-tool-btn--text${log ? ' ws-tool-btn--active' : ''}`}
          onClick={() => setLog(!log)}
          aria-pressed={log}
          title={log
            ? 'Logarithmic price scale (channels fitted on ln(price) draw straight). Click for linear.'
            : 'Linear price scale. Click for logarithmic.'}
          data-testid="ws-log-toggle"
        >
          Log
        </button>
        <button
          type="button"
          className="ws-tool-btn ws-tool-btn--text"
          onClick={fit}
          title="Fit: full history, auto price range (Esc, or double-click the price axis)"
          data-testid="ws-fit"
        >
          Fit
        </button>
        {toolbar}
      </div>
      {/* The tooltip is a sibling of the chart container, not its child: lightweight-charts owns
          the container's DOM. */}
      <div className="ws-plot" ref={plotRef}>
        <div
          className={`ws-chart-container${containerClassName ? ` ${containerClassName}` : ''}`}
          ref={containerRef}
        />
        {/* Filled by paneSizer.js: the draggable bottom border of every pane. */}
        <div className="ws-pane-borders" ref={bordersRef} />
        {tip && <WorkspaceTooltip tip={tip} timeframe={timeframe} zone={zone} />}
      </div>
      <div className="ws-slider" data-testid="ws-slider">
        {sliderWidth > 0 && (
          <RangeSlider
            rows={sliderRows}
            startIndex={range.startIndex}
            endIndex={range.endIndex}
            onChange={onSliderChange}
            width={sliderWidth}
          />
        )}
      </div>
      {hint && <div className="ws-chart-hint">{hint}</div>}
    </div>
  );
}
