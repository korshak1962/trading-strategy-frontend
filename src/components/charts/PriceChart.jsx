// src/components/charts/PriceChart.jsx
import { useEffect, useRef } from 'react';
import {
  findMinMaxPriceRange,
  drawNoDataMessage,
  drawGrid,
  drawDateAxis,
  drawPriceAxis,
  drawPriceCandlesticks,
  drawChannelTree,
  drawTradeChannels,
  drawBarChannels,
  drawSelectedBar,
  drawLevelZones,
  drawPriceOverlays,
  drawSignals,
  drawPositionShading,
  drawPreWindowShading,
  drawIntervalShading,
  drawStabilityBand,
  drawNextBarTriggers,
  slotWidthPx,
  barSlotMs,
  DATE_AXIS_BAND
} from '../../utils/ChartDrawingUtils';
import { parseExchangeTs, exchangeToday } from '../../utils/dates';
import { itemsBetween } from '../../utils/timeIndex';
import { useTheme } from '../../theme/useTheme';

const EMPTY_RUNS = [];

/**
 * PriceChart component renders the price candlestick chart with signals
 * @param {Object} props - Component props
 * @param {Object} props.data - Chart data
 * @param {number} props.width - Chart width
 * @param {number} props.height - Chart height
 * @param {Object} props.dateRange - Date range [startDate, endDate] the x axis spans - the plot
 *   range (plotDateRange), i.e. the zoom window plus half a candle slot each side
 * @param {[Date, Date]} [props.visibleRange] - the logical zoom window: which candles and signals
 *   are drawn (defaults to dateRange). Kept apart from dateRange because with uneven bar spacing
 *   (weekends, overnight gaps) a neighbouring bar can fall inside the half-slot margin, and it
 *   would be drawn cut in half at the edge.
 * @param {number|null} [props.highlightTradeIndex] - When set, that trade's signals get a halo and, with
 *   `tradeChannels`, its channels are emphasized (see ReporterStyleChart's click-to-select).
 * @param {Map} [props.signalTradeIndex] - signalKey -> tradeIndex, from deriveSignalTradeIndex.
 * @param {Array<{name, color}>} [props.priceSeries] - visible price-axis indicator series
 *   (from the shared IndicatorPicker); values come from data.priceIndicators[name].
 * @param {Array} [props.levelZoneRuns] - level zone bands to draw (a result with `levelZones[]`),
 *   already selected and merged by utils/levelZones.js buildLevelZoneRuns; empty otherwise.
 * @param {{min: number, max: number}|null} [props.priceRange] - manual price-axis range (vertical
 *   zoom, see ReporterStyleChart); null = auto-fit to the visible candles.
 * @param {Array<{startMs, endMs, fill}>|null} [props.positionSpans] - Signals mode: the merged
 *   position to shade (signalPanes.js normalizePositionSpans); null = no position shading.
 * @param {{endMs: number}|null} [props.preWindowSpan] - warm-up before tradeStart to shade
 *   (ChartDataUtils.preWindowSpan); null = no warm-up.
 * @param {Array<{startMs, endMs, fill, ribbon}>|null} [props.intervalSpans] - yield intervals to shade; null = none
 * @param {Object|null} [props.nextBarTriggers] - next-bar trigger lines to draw: a
 *   nextTriggersAdapter.js chartTriggers() result plus {placement: 'slot'|'lastBar', showInfo};
 *   'slot' = the empty slot after the last bar (the plot range carries it, see extraSlots),
 *   'lastBar' = on the last bar, which is the bar in progress. null = nothing (as before).
 * @param {number} [props.extraSlots=0] - empty slots the plot range adds after the last bar
 *   (plotDateRange extraSlotsRight); counted when sizing the candles
 * @param {{startMs, midMs, endMs}|null} [props.stabilityBand] - Parameter stability by channel: the
 *   selected chain node's Fit / Check halves (ChartDataUtils.stabilityBandSpan); null = nothing drawn
 * @param {Array|null} [props.channelTree] - the channel tree layer (utils/channelLayer.js, A or B
 *   view): Channel objects drawn always, under the trade channels; null = nothing drawn
 * @param {Array|null} [props.tradeChannels] - trade channels of a constructed strategy to draw
 *   (already picked for the visible window, utils/channelLayer.js visibleTradeChannels); null = none
 * @param {Array|null} [props.selectedTradeChannels] - the trade channels the clicked signal's rules read,
 *   drawn emphasized whatever `tradeChannels` is; null = none
 * @param {Array|null} [props.barChannels] - the channels of the selected bar ({upper, lower, direction,
 *   level, week}, utils/barChannels.js); null = none
 * @param {number|null} [props.selectedBarMs] - the selected bar, marked with a dotted line
 * @returns {JSX.Element}
 */
const PriceChart = ({
  data, width, height, dateRange, visibleRange = null, highlightTradeIndex = null, signalTradeIndex = null,
  priceSeries = [], levelZoneRuns = EMPTY_RUNS, priceRange = null,
  positionSpans = null, preWindowSpan = null, intervalSpans = null,
  nextBarTriggers = null, extraSlots = 0, stabilityBand = null, channelTree = null, tradeChannels = null,
  selectedTradeChannels = null, barChannels = null, selectedBarMs = null
}) => {
  const canvasRef = useRef(null);
  // Colours are read from the theme tokens at draw time: redraw on a theme switch
  const { theme } = useTheme();

  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;

    // Get device pixel ratio for high-DPI displays
    const pixelRatio = window.devicePixelRatio || 1;
    
    // Set physical canvas size
    canvasElement.width = width * pixelRatio;
    canvasElement.height = height * pixelRatio;
    
    // Set display size via CSS
    canvasElement.style.width = `${width}px`;
    canvasElement.style.height = `${height}px`;
    
    // Get drawing context
    const ctx = canvasElement.getContext('2d');
    
    // Scale context for high-DPI displays
    ctx.scale(pixelRatio, pixelRatio);
    
    // Clear canvas
    ctx.clearRect(0, 0, width, height);
    
    if (!data || !data.prices || data.prices.length === 0) {
      drawNoDataMessage(ctx, width, height);
      return;
    }
    
    // Extract data
    const prices = data.prices;
    const signals = data.signals || [];
    
    // Use passed dateRange if provided and valid, otherwise calculate it
    let chartDateRange = dateRange;
    
    if (!chartDateRange || !chartDateRange[0] || !chartDateRange[1] || 
        !(chartDateRange[0] instanceof Date) || !(chartDateRange[1] instanceof Date)) {
      try {
        // Try to extract date range from prices
        chartDateRange = [
          parseExchangeTs(prices[0].date),
          parseExchangeTs(prices[prices.length - 1].date)
        ];
        
        // Validate the calculated date range
        if (isNaN(chartDateRange[0].getTime()) || isNaN(chartDateRange[1].getTime())) {
          // If dates are invalid, create a fallback range
          const now = parseExchangeTs(exchangeToday()); // UTC-faked exchange today (decision 0.18)
          chartDateRange = [
            new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
            now
          ];
        }
      } catch (e) {
        // Fallback to a default range if all else fails
        console.warn('Error creating date range from prices:', e);
        const now = parseExchangeTs(exchangeToday()); // UTC-faked exchange today (decision 0.18)
        chartDateRange = [
          new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
          now
        ];
      }
    }

    // Filter to only show prices within the logical window (see visibleRange)
    const shownRange = visibleRange || chartDateRange;
    const visiblePrices = itemsBetween(prices, shownRange[0].getTime(), shownRange[1].getTime());
    
    // Calculate how many candles we're displaying in the current view
    const visibleCandleCount = visiblePrices.length;
    
    // Calculate optimal candle width based on zoom level. dateRange is the plot range
    // (plotDateRange): with its bar axis every bar has one equal slot (no room for nights /
    // weekends), and its half-slot margins keep the 80% body whole even at the edges.
    const candleWidthRatio = 0.8; // 80% of available space per candle
    const candleSpacing = slotWidthPx(chartDateRange, width, visibleCandleCount + extraSlots);
    const candleWidth = Math.min(
      candleSpacing * candleWidthRatio, 
      20 // Maximum width in pixels
    );
    
    // Find min/max values only for visible prices (for vertical scaling), unless the price axis
    // was zoomed manually (priceRange)
    let minMaxPrice;
    if (priceRange && priceRange.max > priceRange.min) {
      minMaxPrice = priceRange;
    } else if (visiblePrices.length > 0) {
      // Calculate min/max only for the visible price range
      minMaxPrice = findMinMaxPriceRange(visiblePrices);
    } else {
      // Fall back to the entire dataset if no visible prices
      minMaxPrice = findMinMaxPriceRange(prices);
    }
    
    // Draw chart components
    drawGrid(ctx, width, height, minMaxPrice);

    // With a manual (vertically zoomed) price range, bars / lines / zones / markers outside it
    // would run over the date labels and past the top: clip all series drawing to the plot area
    // above the date-axis band. Auto-fit keeps the full canvas (its padding keeps data clear of it).
    const manualRange = minMaxPrice === priceRange;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, manualRange ? Math.max(0, height - DATE_AXIS_BAND) : height);
    ctx.clip();

    // Yield intervals: under everything else, with the ribbon at the bottom edge
    drawIntervalShading(ctx, intervalSpans, chartDateRange, width, height, { ribbon: true });
    // Warm-up before the trading window: the next layer, under the position shading
    drawPreWindowShading(ctx, preWindowSpan, chartDateRange, width, height, { label: true });
    // Stability band of the selected chain node (Fit / Check halves), right above the warm-up
    drawStabilityBand(ctx, stabilityBand, chartDateRange, width, height);

    // Position shading (Signals mode: the merged position), then the level zone bands - under the
    // candles, so the candles stay readable over them
    if (positionSpans) {
      drawPositionShading(ctx, positionSpans, chartDateRange, minMaxPrice, width, height);
    }
    drawLevelZones(ctx, levelZoneRuns, chartDateRange, minMaxPrice, width, height);

    drawSelectedBar(ctx, selectedBarMs, chartDateRange, width, height);

    // Draw price candlesticks with the calculated width
    drawPriceCandlesticks(ctx, visiblePrices, chartDateRange, minMaxPrice, width, height, candleWidth);

    // Price-axis indicator overlays (MAs, bands) over the candles, under channels and signals.
    // The axis range stays candle-driven (minMaxPrice is not widened by the overlays).
    drawPriceOverlays(ctx, data.priceIndicators || {}, priceSeries, chartDateRange, minMaxPrice, width, height);

    // Channel tree layer (when on) under the trade channels
    drawChannelTree(ctx, channelTree, chartDateRange, minMaxPrice, width, height);

    // Trade channels of a constructed strategy (when on): over the tree, under the signal markers
    drawTradeChannels(ctx, tradeChannels, chartDateRange, minMaxPrice, width, height, highlightTradeIndex);

    // The selected bar's channels: behind the signal markers, in front of everything else
    (selectedTradeChannels || []).forEach((tc) => (
      drawTradeChannels(ctx, [tc], chartDateRange, minMaxPrice, width, height, tc.tradeIndex)));
    drawBarChannels(ctx, barChannels, chartDateRange, minMaxPrice, width, height);

    // Draw signals that are within the date range
    if (signals.length > 0) {
      const visibleSignals = itemsBetween(signals, shownRange[0].getTime(), shownRange[1].getTime());

      if (visibleSignals.length > 0) {
        drawSignals(
          ctx, visibleSignals, chartDateRange, minMaxPrice, width, height,
          highlightTradeIndex, signalTradeIndex
        );
      }
    }

    // Next-bar trigger lines, one bar wide: in the empty slot after the last bar, or on the last
    // bar while it is in progress. Slot = one bar slot of the plot range's bar axis.
    if (nextBarTriggers && prices.length > 0) {
      const fallbackSlotMs = (chartDateRange[1].getTime() - chartDateRange[0].getTime())
        / Math.max(visibleCandleCount + extraSlots, 1);
      const lastMs = parseExchangeTs(prices[prices.length - 1].date).getTime();
      const onLastBar = nextBarTriggers.placement === 'lastBar';
      const [slotStartMs, slotEndMs] = barSlotMs(lastMs, chartDateRange, onLastBar ? 0 : 1, fallbackSlotMs);
      drawNextBarTriggers(ctx, {
        ...nextBarTriggers,
        slotStartMs,
        slotEndMs,
      }, chartDateRange, minMaxPrice, width, height);
    }

    ctx.restore(); // end of the plot-area clip

    // Axes last, so their labels sit on top of candles / overlays / signals
    drawDateAxis(ctx, chartDateRange, width, height);
    drawPriceAxis(ctx, minMaxPrice, width, height);
    
    // Clean up function
    return () => {
      if (canvasElement) {
        const ctx = canvasElement.getContext('2d');
        ctx.clearRect(0, 0, width, height);
      }
    };
  }, [data, width, height, dateRange, visibleRange, highlightTradeIndex, signalTradeIndex, priceSeries, levelZoneRuns, priceRange,
    positionSpans, preWindowSpan, intervalSpans, nextBarTriggers, extraSlots, stabilityBand, channelTree,
    tradeChannels, selectedTradeChannels, barChannels, selectedBarMs, theme]);

  return (
    <div className="chart-wrapper">
      <canvas ref={canvasRef} className="price-chart-canvas"></canvas>
    </div>
  );
};

export default PriceChart;