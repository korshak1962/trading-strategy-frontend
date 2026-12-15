// src/components/charts/IndicatorChart.jsx
import { useEffect, useRef } from 'react';
import { 
  findMinMaxValuesForIndicator,
  drawNoDataMessage,
  drawGrid,
  drawDateAxis,
  drawIndicatorAxis,
  drawIndicatorLine,
  drawPreWindowShading,
  drawSeriesPath,
  drawReferenceLines,
  pointTimes,
  visibleSpan,
  timeToX,
} from '../../utils/ChartDrawingUtils';
import { resolveColor } from '../../theme/theme';
import { paneValueRange, RULE_KIND } from '../../utils/ruleSeries';
import { parseExchangeTs, exchangeToday } from '../../utils/dates';
import { useTheme } from '../../theme/useTheme';

/**
 * IndicatorChart component renders one sub-pane: the legacy technical indicators (data.indicators),
 * or the constructed rule series of one pane key (kind 'rule', their own points) - every visible
 * series in its own colour over one shared min/max of the visible points. Rule series draw steps,
 * line breaks at a new position episode, a dashed tail not closed yet, and their fixed thresholds
 * (`references`, never part of the axis range: off-scale ones are edge labels).
 * @param {Object} props - Component props
 * @param {Object} props.data - Chart data
 * @param {number} props.width - Chart width
 * @param {number} props.height - Chart height
 * @param {Object} props.dateRange - Date range [startDate, endDate]
 * @param {Array<{name, color}>} [props.subSeries] - visible sub-pane series (from the shared
 *   IndicatorPicker); values come from data.indicators[name].
 * @param {{endMs: number}|null} [props.preWindowSpan] - warm-up before tradeStart to shade
 * @param {string|null} [props.paneKey] - the pane key (rule panes), set as the canvas' data-pane
 * @param {boolean} [props.showAxisTitle] - draw the rotated value-axis title (off on short panes)
 * @param {boolean} [props.showDateAxis] - draw the date labels (short panes: only the lowest one)
 * @returns {JSX.Element}
 */
const IndicatorChart = ({
  data, width, height, dateRange, subSeries = [], preWindowSpan = null, paneKey = null,
  showAxisTitle = true, showDateAxis = true,
}) => {
  const canvasRef = useRef(null);
  // Colours are read from the theme tokens at draw time: redraw on a theme switch
  const { theme } = useTheme();

  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement || !data) return;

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
    
    if (!data.prices || data.prices.length === 0) {
      drawNoDataMessage(ctx, width, height);
      return;
    }
    
    // Extract data
    const prices = data.prices;
    const indicators = data.indicators || {};
    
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
    
    // Warm-up before the trading window (indicators are computed over the whole range)
    drawPreWindowShading(ctx, preWindowSpan, chartDateRange, width, height);

    // Visible points of every selected sub series, in the current date range
    const startMs = chartDateRange[0].getTime();
    const endMs = chartDateRange[1].getTime();
    const isRule = (series) => series.kind === RULE_KIND && Array.isArray(series.points);
    const visibleBySeries = subSeries
      .map(series => {
        if (isRule(series)) {
          const timestamps = pointTimes(series.points);
          const span = visibleSpan(timestamps, startMs, endMs);
          const points = series.points.filter((p, i) => typeof p.value === 'number'
            && timestamps[i] >= startMs && timestamps[i] <= endMs);
          return { series, points, timestamps, span };
        }
        return {
          series,
          points: (indicators[series.name] || []).filter(item => {
            if (typeof item.value !== 'number' || Number.isNaN(item.value)) return false;
            const itemDate = parseExchangeTs(item.date);
            return itemDate >= chartDateRange[0] && itemDate <= chartDateRange[1];
          })
        };
      })
      .filter(entry => entry.points.length > 0);

    if (subSeries.length > 0) {
      if (visibleBySeries.length > 0) {
        // One shared min/max across all visible series so they are comparable in the pane. Rule
        // panes: references (fixed thresholds) are not part of it; a flat series gets a band.
        const allRule = visibleBySeries.every(entry => isRule(entry.series));
        const minMaxIndicator = allRule
          ? paneValueRange(visibleBySeries.flatMap(entry => entry.points.map(p => p.value)))
          : findMinMaxValuesForIndicator(visibleBySeries.flatMap(entry => entry.points));
        const axisLabel = visibleBySeries.map(entry => entry.series.label || entry.series.name).join(', ');
        const toXY = (ms, value) => ({
          x: timeToX(ms, chartDateRange, width),
          y: height - ((value - minMaxIndicator.min) / (minMaxIndicator.max - minMaxIndicator.min)) * height,
        });

        // Draw chart components
        drawGrid(ctx, width, height, minMaxIndicator);
        visibleBySeries.forEach(({ series, points, timestamps, span }) => {
          if (isRule(series)) {
            if (!span) return;
            ctx.save();
            ctx.strokeStyle = resolveColor(series.color);
            ctx.lineWidth = 1.5;
            drawSeriesPath(ctx, series.points, timestamps, span.from, span.to, toXY, series);
            ctx.restore();
          } else {
            drawIndicatorLine(ctx, points, chartDateRange, minMaxIndicator, width, height, series.color);
          }
        });
        const edgeSlots = { top: 0, bottom: 0 };
        visibleBySeries.forEach(({ series }) => {
          if (isRule(series) && series.references.length > 0) {
            drawReferenceLines(ctx, series.references, minMaxIndicator, width, height, series.color, edgeSlots);
          }
        });
        // Axes last, so their labels sit on top of the lines
        if (showDateAxis) drawDateAxis(ctx, chartDateRange, width, height);
        drawIndicatorAxis(ctx, minMaxIndicator, width, height, showAxisTitle ? axisLabel : null);
      } else {
        drawNoDataMessage(ctx, width, height, "No indicator data in current range");
      }
    } else {
      drawNoDataMessage(ctx, width, height, "No indicator data available");
    }
    
    // Clean up function
    return () => {
      if (canvasElement) {
        const ctx = canvasElement.getContext('2d');
        ctx.clearRect(0, 0, width, height);
      }
    };
  }, [data, width, height, dateRange, subSeries, preWindowSpan, theme, showAxisTitle, showDateAxis]);

  return (
    <div className="chart-wrapper">
      <canvas ref={canvasRef} className="indicator-chart-canvas" data-pane={paneKey || undefined}></canvas>
    </div>
  );
};

export default IndicatorChart;