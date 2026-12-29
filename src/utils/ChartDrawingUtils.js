// src/utils/ChartDrawingUtils.js
import { parseExchangeTs } from './dates';
import { barIndexAtOrAfter, barTimesMs, itemsBetween, sortedByTime } from './timeIndex';
import { isDense, thinCandles, thinLine } from './thinning';
import { referencePlacement } from './ruleSeries';
import { readsPeriodBefore } from './channelLayer';
// Colours come from the theme tokens (src/theme/tokens.css, --chart-*), read at draw time: the
// panes redraw on a theme switch (useTheme().theme in their effect dependencies).
import { chartColor, resolveColor, withAlpha } from '../theme/theme';

// Helper functions for finding min/max values
export const findMinMaxPriceRange = (prices) => {
    if (!prices || prices.length === 0) return { min: 0, max: 100 };
    
    let min = prices[0].low; // Start with low of first candle
    let max = prices[0].high; // Start with high of first candle
    
    prices.forEach(price => {
      // Check if this price's low is lower than current min
      if (price.low < min) min = price.low;
      // Check if this price's high is higher than current max
      if (price.high > max) max = price.high;
    });
    
    // Add some padding (10%)
    const padding = (max - min) * 0.1;
    return { min: min - padding, max: max + padding };
  };
  
  export const findMinMaxValuesForIndicator = (data) => {
    if (!data || data.length === 0) return { min: 0, max: 100 };
    
    let min = data[0].value;
    let max = data[0].value;
    
    data.forEach(item => {
      if (item.value < min) min = item.value;
      if (item.value > max) max = item.value;
    });
    
    // Add some padding
    const padding = (max - min) * 0.1;
    return { min: min - padding, max: max + padding };
  };
  
  export const findMinMaxTradeValues = (trades) => {
    if (!trades || trades.length === 0) return { min: -1, max: 1 };
    
    let min = trades[0].pnl;
    let max = trades[0].pnl;
    
    trades.forEach(trade => {
      if (trade.pnl < min) min = trade.pnl;
      if (trade.pnl > max) max = trade.pnl;
    });
    
    // Add some padding and ensure zero is included
    const absMax = Math.max(Math.abs(min), Math.abs(max));
    // Add some padding - 20%
    const padding = absMax * 0.2;
    return { min: -absMax - padding, max: absMax + padding };
  };
  
  // ---------------------------------------------------------------------------------------------
  // Bar-index ("logical") time axis. Every bar gets one equal slot on x; time between two bars
  // (nights, weekends, holidays) takes no room - the same as TradingView. For a time between bars
  // i and i+1 the logical coordinate is v = i + (ms - t_i) / (t_i+1 - t_i); before the first bar
  // it extrapolates with the first bar spacing, after the last one with the last bar spacing, so
  // the slot edges of utils/levelZones.js slotEdges (half the neighbouring spacing) fall exactly
  // on v = i +/- 0.5 at both ends of the series too.
  //
  // The axis rides on the plot range itself (plotDateRange sets `range.axis`), so every drawing
  // function keeps its signature: timeToX / xToTime read it and fall back to the old linear
  // wall-clock mapping when a range has no axis (a plain [Date, Date]).
  // ---------------------------------------------------------------------------------------------
  const FALLBACK_SLOT_MS = 24 * 60 * 60 * 1000;

  // One axis per array of bar times: a zoom step only moves its window
  const axisByTimes = new WeakMap();
  const barAxisOf = (barTimes) => {
    if (!barTimes) return null;
    if (!axisByTimes.has(barTimes)) axisByTimes.set(barTimes, buildBarAxis(barTimes));
    return axisByTimes.get(barTimes);
  };

  /** Bar axis for ascending bar times (non-finite and non-increasing entries dropped), or null. */
  const buildBarAxis = (barTimes) => {
    const times = [];
    (barTimes || []).forEach(ms => {
      if (Number.isFinite(ms) && (times.length === 0 || ms > times[times.length - 1])) times.push(ms);
    });
    const n = times.length;
    if (n === 0) return null;
    return {
      times,
      headStep: n >= 2 ? times[1] - times[0] : FALLBACK_SLOT_MS,
      tailStep: n >= 2 ? times[n - 1] - times[n - 2] : FALLBACK_SLOT_MS,
    };
  };

  /** ms -> logical bar coordinate on `axis` (binary search; the bar found last or the next one first: drawing goes bar by bar). */
  const msToLogical = (axis, ms) => {
    const { times, headStep, tailStep } = axis;
    const n = times.length;
    if (ms <= times[0]) return (ms - times[0]) / headStep;
    if (ms >= times[n - 1]) return n - 1 + (ms - times[n - 1]) / tailStep;
    let lo = 0;
    let hi = n - 1; // times[lo] <= ms < times[hi]
    const near = axis.near || 0;
    if (times[near] <= ms) {
      if (ms < times[near + 1]) { lo = near; hi = near + 1; }
      else if (ms < times[near + 2]) { lo = near + 1; hi = near + 2; }
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= ms) lo = mid; else hi = mid;
    }
    axis.near = lo;
    return lo + (ms - times[lo]) / (times[hi] - times[lo]);
  };

  /** Logical bar coordinate -> ms on `axis` (inverse of msToLogical). */
  const logicalToMs = (axis, v) => {
    const { times, headStep, tailStep } = axis;
    const n = times.length;
    if (v <= 0) return times[0] + v * headStep;
    if (v >= n - 1) return times[n - 1] + (v - (n - 1)) * tailStep;
    const i = Math.floor(v);
    return times[i] + (v - i) * (times[i + 1] - times[i]);
  };

  /**
   * Time (ms) -> x (px) on a plot range. With a bar axis (plotDateRange) bars sit in equal slots
   * and non-trading time takes no room; a plain [Date, Date] maps wall-clock time linearly.
   * @param {number} ms
   * @param {[Date, Date] & {axis?: Object}} range - the plot range
   * @param {number} width - px
   */
  export const timeToX = (ms, range, width) => {
    const axis = range?.axis;
    if (axis) return ((msToLogical(axis, ms) - axis.lo) / (axis.hi - axis.lo)) * width;
    const startMs = range[0].getTime();
    return ((ms - startMs) / (range[1].getTime() - startMs)) * width;
  };

  /** x (px) -> time (ms) on a plot range: the inverse of {@link timeToX}. */
  export const xToTime = (x, range, width) => {
    const axis = range?.axis;
    if (axis) return logicalToMs(axis, axis.lo + (x / width) * (axis.hi - axis.lo));
    const startMs = range[0].getTime();
    return startMs + (x / width) * (range[1].getTime() - startMs);
  };

  /**
   * Time (ms) -> the range's zoom coordinate: the logical bar coordinate with a bar axis, else
   * the ms itself. Zoom gestures scale / shift in this coordinate, so a wheel step changes the
   * number of bars in view by the same ratio whatever the gaps inside the window.
   */
  export const timeToZoomCoord = (ms, range) => (range?.axis ? msToLogical(range.axis, ms) : ms);

  /** The inverse of {@link timeToZoomCoord}. */
  export const zoomCoordToTime = (v, range) => (range?.axis ? logicalToMs(range.axis, v) : v);

  /**
   * Width of one bar slot in px on a plot range with a bar axis; `fallbackSlots` (slots across the
   * width) is used for a plain range.
   */
  export const slotWidthPx = (range, width, fallbackSlots) => {
    const axis = range?.axis;
    if (axis) return width / (axis.hi - axis.lo);
    return width / Math.max(fallbackSlots || 1, 1);
  };

  /**
   * One bar slot after the bar at `ms`, in ms: [start, end] of the slot `offset` bars to the right
   * of the bar (offset 0 = the bar's own slot, 1 = the next, empty slot after the last bar). Uses
   * the bar axis when there is one, else `fallbackSlotMs`.
   */
  export const barSlotMs = (ms, range, offset, fallbackSlotMs) => {
    const axis = range?.axis;
    if (axis) {
      const v = msToLogical(axis, ms) + offset;
      return [logicalToMs(axis, v - 0.5), logicalToMs(axis, v + 0.5)];
    }
    return [ms + (offset - 0.5) * fallbackSlotMs, ms + (offset + 0.5) * fallbackSlotMs];
  };

  /**
   * The drawing ("plot") date range for a logical, zoomed dateRange: the same window widened by
   * half a candle slot on each side, so the first and last candles - centred on their own date -
   * are drawn whole instead of half cut off at x=0 / x=width.
   *
   * Every pane draws with, and every mouse <-> time mapping uses, this one range, so the panes,
   * crosshair, tooltip, signals and zoom stay aligned; the logical range (zoom state, slider,
   * zoom badge) is left as is.
   *
   * With bar times the range carries a bar axis (`range.axis`, non-enumerable: {times, headStep,
   * tailStep, lo, hi}, lo / hi in logical bar coordinates): x is then the bar index, every bar gets
   * one equal slot and non-trading time takes no room (see timeToX). range[0] / range[1] are the
   * times at x=0 / x=width, so "is it in view" filters on them keep working.
   *
   * @param {[Date, Date]|null} dateRange - the logical range
   * @param {number[]} barTimes - every bar's epoch ms, ascending
   * @param {number} [extraSlotsRight=0] - empty bar slots appended after the window's right edge
   *   (the next-bar trigger slot after the last bar). Every pane gets the same range, so they stay
   *   aligned; PriceChart counts the extra slots when it sizes its candles.
   * @returns {[Date, Date]|null}
   */
  export const plotDateRange = (dateRange, barTimes, extraSlotsRight = 0) => {
    if (!dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return dateRange;
    const startMs = dateRange[0].getTime();
    const endMs = dateRange[1].getTime();
    const axis = barAxisOf(barTimes);
    if (axis && Number.isFinite(startMs) && Number.isFinite(endMs)) {
      const lo = msToLogical(axis, startMs) - 0.5;
      let hi = msToLogical(axis, Math.max(startMs, endMs)) + 0.5 + extraSlotsRight;
      if (!(hi > lo)) hi = lo + 1;
      const range = [new Date(logicalToMs(axis, lo)), new Date(logicalToMs(axis, hi))];
      Object.defineProperty(range, 'axis', { value: { ...axis, lo, hi }, enumerable: false });
      return range;
    }
    const times = barTimes || [];
    let count = 0;
    times.forEach(ms => { if (ms >= startMs && ms <= endMs) count++; });

    let slotMs;
    if (count >= 2 && endMs > startMs) {
      slotMs = (endMs - startMs) / (count - 1);
    } else if (times.length >= 2) {
      // 0-1 bars in view: fall back to the whole series' average bar spacing
      slotMs = (times[times.length - 1] - times[0]) / (times.length - 1);
    } else {
      slotMs = 24 * 60 * 60 * 1000; // a lone bar: any non-zero width centres it
    }
    return [new Date(startMs - slotMs / 2), new Date(endMs + slotMs / 2 + extraSlotsRight * slotMs)];
  };

  // Canvas drawing functions
  export const drawNoDataMessage = (ctx, width, height, message = "No data available") => {
    ctx.fillStyle = chartColor('no-data');
    ctx.font = '16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, width / 2, height / 2);
  };
  
  /**
   * "Nice" value ticks for [min, max]: the step is 1, 2, 2.5 or 5 x 10^k, chosen as the finest
   * one giving at most maxTicks ticks; ticks are the step's multiples inside [min, max].
   * `decimals` is what the step needs (2.5 -> 1, 0.25 -> 2, 50 -> 0).
   * @returns {{step: number, decimals: number, ticks: number[]}}
   */
  export const niceTicks = (min, max, maxTicks = 6) => {
    if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return { step: 0, decimals: 2, ticks: [] };
    const raw = (max - min) / Math.max(1, maxTicks - 1);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    let step = 10 * mag;
    for (const c of [1, 2, 2.5, 5, 10]) {
      const candidate = c * mag;
      if (Math.floor(max / candidate) - Math.ceil(min / candidate) + 1 <= maxTicks) {
        step = candidate;
        break;
      }
    }
    let decimals = 0;
    while (decimals < 10 && Math.abs(Math.round(step * 10 ** decimals) - step * 10 ** decimals) > 1e-6) decimals++;
    const ticks = [];
    const first = Math.ceil(min / step - 1e-9);
    const last = Math.floor(max / step + 1e-9);
    for (let k = first; k <= last; k++) ticks.push(Number((k * step).toFixed(decimals)));
    return { step, decimals, ticks };
  };

  // Value ticks of a pane: shared by drawValueAxis (labels) and drawGrid (horizontal lines), so the
  // grid lines sit at the labelled values. Short panes get fewer, less crowded ticks.
  const paneValueTicks = (min, max, height) => niceTicks(min, max, height < 120 ? 5 : 6);
  const valueToY = (value, min, max, height) => height - ((value - min) / (max - min)) * height;

  /**
   * Background grid. With `minMax` the horizontal lines sit at the value axis's nice ticks (see
   * drawValueAxis); without it, at fixed fifths of the height.
   */
  export const drawGrid = (ctx, width, height, minMax = null) => {
    ctx.strokeStyle = chartColor('grid');
    ctx.lineWidth = 0.5;

    // Draw horizontal grid lines
    const ys = [];
    if (minMax && minMax.max > minMax.min) {
      paneValueTicks(minMax.min, minMax.max, height).ticks
        .forEach(value => ys.push(valueToY(value, minMax.min, minMax.max, height)));
    } else {
      const numHLines = 5;
      for (let i = 0; i <= numHLines; i++) ys.push((i / numHLines) * height);
    }
    ys.forEach(y => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    });
    
    // Draw vertical grid lines
    const numVLines = 10;
    for (let i = 0; i <= numVLines; i++) {
      const x = (i / numVLines) * width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
  };
  
  export const drawDateAxis = (ctx, dateRange, width, height) => {
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] || 
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      // Draw a generic axis if no valid date range is provided
      ctx.fillStyle = chartColor('axis-text');
      ctx.font = '10px Arial';
      ctx.textAlign = 'center';
      
      const numLabels = 10;
      for (let i = 0; i <= numLabels; i++) {
        const x = (i / numLabels) * width;
        ctx.fillText(`Point ${i}`, x, height - 5);
      }
      return;
    }
    
    ctx.fillStyle = chartColor('axis-text');
    ctx.font = '10px Arial';
    ctx.textAlign = 'center';

    // Draw date labels at equal x. With a bar axis the date is the nearest bar's (a point between
    // two bars - a night, a weekend - has no trading date of its own); past either end of the
    // series it is extrapolated. Bar times ascend, so the labels stay chronological.
    const axis = dateRange.axis;
    const numLabels = Math.min(10, Math.floor(width / 80)); // Ensure labels don't overlap
    for (let i = 0; i <= numLabels; i++) {
      const x = (i / numLabels) * width;
      let ms = xToTime(x, dateRange, width);
      if (axis) {
        const v = msToLogical(axis, ms);
        const n = axis.times.length;
        if (v >= 0 && v <= n - 1) ms = axis.times[Math.min(n - 1, Math.round(v))];
      }
      const date = new Date(ms);
      
      // Format date as YYYY-MM-DD. Dates here are UTC-faked exchange wall clock (utils/dates.js,
      // decision 0.18), so toISOString() yields the exchange calendar day in every browser zone.
      const dateString = date.toISOString().split('T')[0];

      // Edge labels are anchored inward: centred on x=0 / x=width they were half cut off.
      ctx.textAlign = i === 0 ? 'left' : i === numLabels ? 'right' : 'center';
      const labelX = i === 0 ? 2 : i === numLabels ? width - 2 : x;
      // Light backing so the dates stay legible over bars / lines running along the bottom
      const textWidth = ctx.measureText(dateString).width;
      const boxLeft = i === 0 ? labelX : i === numLabels ? labelX - textWidth : labelX - textWidth / 2;
      ctx.fillStyle = chartColor('label-bg');
      ctx.fillRect(boxLeft - 2, height - 14, textWidth + 4, 12);
      ctx.fillStyle = chartColor('axis-text');
      ctx.fillText(dateString, labelX, height - 5);
    }
    ctx.textAlign = 'center';
  };

  // Height reserved at the bottom of every pane for the date axis labels (see drawDateAxis).
  export const DATE_AXIS_BAND = 18;
  const VALUE_LABEL_X = 18; // right of the rotated axis title centred at x=8
  const MIN_LABEL_GAP = 12;

  /**
   * Shared value-axis renderer for the price / trade-PnL / indicator / cumulative panes.
   * Labels are left-aligned just right of the rotated axis title (they used to be right-aligned
   * at x=40 and ran into it), kept inside the canvas vertically (the top one was clipped), kept
   * clear of the date-axis band (the bottom one collided with the first date), and drawn on a
   * light backing so they stay readable over candles/bars.
   */
  const drawValueAxis = (ctx, min, max, height, axisTitle, format = (v, decimals) => v.toFixed(decimals)) => {
    ctx.save();
    ctx.font = '10px Arial';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // Labels at nice round values (niceTicks; short panes get fewer), the same values drawGrid
    // draws its horizontal lines at. A tick inside the date-axis band or at the very top is not
    // labelled (moving its label off the tick would misplace the value); a label close to the
    // edge is nudged just inside the canvas.
    const { ticks, decimals } = (max > min) ? paneValueTicks(min, max, height) : { ticks: [], decimals: 2 };
    const top = 7;
    const bottom = height - DATE_AXIS_BAND - 6;
    let lastY = -Infinity;
    for (let i = ticks.length - 1; i >= 0; i--) { // top-down so the gap check keeps the upper labels
      const rawY = valueToY(ticks[i], min, max, height);
      if (rawY < 2 || rawY > height - DATE_AXIS_BAND - 2) continue;
      const y = Math.min(bottom, Math.max(top, rawY));
      if (y - lastY < MIN_LABEL_GAP) continue;
      lastY = y;
      const text = format(ticks[i], decimals);
      const textWidth = ctx.measureText(text).width;
      ctx.fillStyle = chartColor('label-bg');
      ctx.fillRect(VALUE_LABEL_X - 2, y - 6, textWidth + 4, 12);
      ctx.fillStyle = chartColor('axis-text');
      ctx.fillText(text, VALUE_LABEL_X, y);
    }

    if (axisTitle) {
      ctx.translate(8, (height - DATE_AXIS_BAND) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = chartColor('axis-title');
      ctx.fillText(axisTitle, 0, 0);
    }
    ctx.restore();
  };
  
  export const drawPriceAxis = (ctx, minMax, width, height) => {
    drawValueAxis(ctx, minMax.min, minMax.max, height, 'Price');
  };
  
  export const drawPnLAxis = (ctx, minMax, width, height, axisTitle = 'Trade PnL') => {
    const { min, max } = minMax;
    // Zero line first so the labels' backing sits on top of it
    const zeroY = height - ((0 - min) / (max - min)) * height;
    ctx.strokeStyle = chartColor('zero-line');
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, zeroY);
    ctx.lineTo(width, zeroY);
    ctx.stroke();

    drawValueAxis(ctx, min, max, height, axisTitle);
  };
  
  export const drawIndicatorAxis = (ctx, minMax, width, height, indicatorName) => {
    drawValueAxis(ctx, minMax.min, minMax.max, height, indicatorName);
  };
  
  // Helper functions for drawing shapes
  export const drawUpTriangle = (ctx, x, y, size) => {
    ctx.beginPath();
    ctx.moveTo(x, y - size); // Top point
    ctx.lineTo(x - size, y + size); // Bottom left
    ctx.lineTo(x + size, y + size); // Bottom right
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  
  export const drawDownTriangle = (ctx, x, y, size) => {
    ctx.beginPath();
    ctx.moveTo(x, y + size); // Bottom point
    ctx.lineTo(x - size, y - size); // Top left
    ctx.lineTo(x + size, y - size); // Top right
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  
  export const drawCircle = (ctx, x, y, radius) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  
  // Chart element drawing functions. Callers pass the plot range (see plotDateRange) as dateRange.
  export const drawPriceCandlesticks = (ctx, prices, dateRange, minMax, width, height, candleWidth) => {
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] || 
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return; // Skip drawing if no valid date range
    }
    
    const [startDate, endDate] = dateRange;
    const { min, max } = minMax;
    
    // Default candle width if not provided
    const defaultCandleWidth = Math.min(
      width / prices.length * 0.8, // Maximum width as percentage of available space per price point
      15 // Hard maximum pixel width
    );
    
    // Use provided candle width or fall back to default
    const actualCandleWidth = candleWidth || defaultCandleWidth;
    
    // Filter to only show prices within the date range
    const visiblePrices = itemsBetween(prices, startDate.getTime(), endDate.getTime());
    const times = barTimesMs(visiblePrices);
    const xOf = (i) => timeToX(times[i], dateRange, width);
    const dense = isDense(visiblePrices.length, width);
    
    (dense ? thinCandles(visiblePrices, xOf) : visiblePrices).forEach((price, i) => {
      const x = dense ? price.x : xOf(i);
      
      // Calculate y coordinates for the price components
      const openY = height - ((price.open - min) / (max - min)) * height;
      const highY = height - ((price.high - min) / (max - min)) * height;
      const lowY = height - ((price.low - min) / (max - min)) * height;
      const closeY = height - ((price.close - min) / (max - min)) * height;
      
      // Determine if it's an up or down candle
      const isUp = price.close >= price.open;
      
      // Set colors based on candle direction
      if (isUp) {
        ctx.strokeStyle = chartColor('candle-up'); // Green for up candles
        ctx.fillStyle = chartColor('candle-up-fill'); // Semi-transparent green
      } else {
        ctx.strokeStyle = chartColor('candle-down'); // Red for down candles
        ctx.fillStyle = chartColor('candle-down-fill'); // Semi-transparent red
      }
      
      // Draw the high-low wick (vertical line)
      ctx.beginPath();
      ctx.moveTo(x, highY);
      ctx.lineTo(x, lowY);
      ctx.stroke();
      
      // Draw the body (rectangle) for open-close
      const candleHeight = Math.abs(closeY - openY);
      const yStart = isUp ? closeY : openY;
      
      // Draw rectangle with minimum height of 1px
      ctx.fillRect(
        x - actualCandleWidth / 2, 
        yStart, 
        actualCandleWidth, 
        Math.max(candleHeight, 1)
      );
      
      // Draw outline
      ctx.strokeRect(
        x - actualCandleWidth / 2, 
        yStart, 
        actualCandleWidth, 
        Math.max(candleHeight, 1)
      );
    });
    // The long signal markers are outlined in the colour of the last bar
    const lastBar = visiblePrices[visiblePrices.length - 1];
    if (dense) ctx.strokeStyle = chartColor(lastBar.close >= lastBar.open ? 'candle-up' : 'candle-down');
  };
  
  export const drawIndicatorLine = (ctx, indicators, dateRange, minMax, width, height, color = null) => {
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] || 
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return; // Skip drawing if no valid date range
    }
    
    const { min, max } = minMax;
    
    ctx.strokeStyle = resolveColor(color) || chartColor('indicator-default');
    ctx.lineWidth = 1;
    ctx.beginPath();
    
    const times = barTimesMs(indicators);
    const xOf = (i) => timeToX(times[i], dateRange, width);
    const shown = isDense(indicators.length, width)
      ? thinLine(0, indicators.length - 1, (i) => indicators[i].value, xOf) : indicators.map((_, i) => i);

    // NaN / non-numeric values break the polyline rather than drawing a bogus segment.
    let started = false;
    shown.forEach((index) => {
      const indicator = indicators[index];
      if (typeof indicator.value !== 'number' || Number.isNaN(indicator.value)) {
        started = false;
        return;
      }
      const x = xOf(index);
      const y = height - ((indicator.value - min) / (max - min)) * height;
      
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    
    ctx.stroke();
  };

  /**
   * Draws price-axis indicator overlays (moving averages, bands, ...) on the price chart, using
   * exactly the same x/y mapping as drawPriceCandlesticks so the lines sit on the
   * candles they belong to.
   *
   * `minMax` is deliberately NOT widened by the overlays: the price axis stays candle-driven, so
   * a series that leaves the candle range (e.g. a wide Bollinger band) clips at the canvas edge.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object<string, Array<{date: string, value: number}>>} priceIndicators - the DTO map
   * @param {Array<{name: string, color: string, stepped?: boolean, dashed?: boolean}>} series - the
   *   visible price-kind series; `stepped` ones (indicatorSeries.js SERIES_STYLE) draw as a step-after
   *   line, `dashed` ones with a [5, 4] dash and a thinner 1.25px stroke
   * @param {[Date, Date]} dateRange
   * @param {{min: number, max: number}} minMax - the candle-derived price range
   * @param {number} width
   * @param {number} height
   */
  export const drawPriceOverlays = (ctx, priceIndicators, series, dateRange, minMax, width, height) => {
    if (!priceIndicators || !series || series.length === 0) return;
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] ||
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return; // Skip drawing if no valid date range
    }

    const [startDate, endDate] = dateRange;
    const { min, max } = minMax;
    const totalMs = endDate.getTime() - startDate.getTime();
    if (totalMs <= 0 || max === min) return;
    const startMs = startDate.getTime();
    const endMs = endDate.getTime();

    const toXY = (ms, value) => ({
      x: timeToX(ms, dateRange, width),
      y: height - ((value - min) / (max - min)) * height,
    });

    const edgeSlots = { top: 0, bottom: 0 };
    series.forEach(entry => {
      // Rule series of a constructed strategy carry their own points ({ms, bar, value})
      const points = Array.isArray(entry.points) ? entry.points : priceIndicators[entry.name];
      if (!points || points.length === 0) return;

      // Keep the points inside dateRange plus one point of overhang on each side so the line
      // runs to the canvas edges instead of stopping at the first/last visible bar.
      const timestamps = pointTimes(points);
      const span = visibleSpan(timestamps, startMs, endMs);
      if (!span) return; // nothing of this series in view

      ctx.save();
      ctx.strokeStyle = resolveColor(entry.color);
      // Dash state lives inside this save/restore, so it never leaks into the next series.
      ctx.lineWidth = entry.dashed ? 1.25 : 1.5;
      drawSeriesPath(ctx, points, timestamps, span.from, span.to, toXY, entry, width);
      ctx.restore();
      // Constructed rule series: the fixed thresholds of its conditions (never widen the axis)
      if (Array.isArray(entry.references) && entry.references.length > 0) {
        drawReferenceLines(ctx, entry.references, minMax, width, height, entry.color, edgeSlots);
      }
    });
  };

  /** Bar time (ms) of every point: `ms` when set (rule series), else the parsed `date`. */
  export const pointTimes = barTimesMs;

  /** Index range of the points in [startMs, endMs] plus one point of overhang each side, or null. */
  export const visibleSpan = (timestamps, startMs, endMs) => {
    let firstVisible = -1;
    let lastVisible = -1;
    for (let i = 0; i < timestamps.length; i++) {
      const ms = timestamps[i];
      if (ms >= startMs && ms <= endMs) {
        if (firstVisible === -1) firstVisible = i;
        lastVisible = i;
      }
    }
    if (firstVisible === -1) return null;
    return { from: Math.max(0, firstVisible - 1), to: Math.min(timestamps.length - 1, lastVisible + 1) };
  };

  /**
   * Strokes one value series over points[from..to] with the current stroke style / width.
   * - null / NaN values break the line;
   * - `entry.stepped`: step-after (hold the previous value up to this bar, then jump);
   * - `entry.dashed`: the whole line dashed [5, 4];
   * - `entry.segmentStarts` (Set of bar indices, constructed position operands): a new long episode
   *   starts on that bar - the line breaks there even without a gap;
   * - `entry.provisionalFrom` (bar index): from that bar on the value is read from a bar / week not
   *   closed yet - that tail is dashed.
   * Points of a rule series carry their bar index in `bar`.
   * In a dense view (isDense for `width`) only the points the line needs are drawn (thinLine).
   */
  export const drawSeriesPath = (ctx, points, timestamps, from, to, toXY, entry = {}, width = Infinity) => {
    const baseDash = entry.dashed ? [5, 4] : [];
    const tailFrom = Number.isInteger(entry.provisionalFrom) ? entry.provisionalFrom : Infinity;
    const breaks = entry.segmentStarts instanceof Set ? entry.segmentStarts : null;
    let dashedTail = false;
    let started = false;
    let prev = null;
    ctx.setLineDash(baseDash);
    ctx.beginPath();
    const barOf = (i) => (Number.isInteger(points[i]?.bar) ? points[i].bar : i);
    const shown = isDense(to - from + 1, width)
      ? thinLine(from, to, (i) => (Number.isNaN(timestamps[i]) ? NaN : points[i]?.value), (i) => toXY(timestamps[i], 0).x,
        (i) => (breaks !== null && breaks.has(barOf(i))) || (barOf(i) >= tailFrom && i > from && barOf(i - 1) < tailFrom))
      : null;
    const count = shown ? shown.length : to - from + 1;
    for (let k = 0; k < count; k++) {
      const i = shown ? shown[k] : from + k;
      const point = points[i];
      const value = point?.value;
      if (typeof value !== 'number' || Number.isNaN(value) || Number.isNaN(timestamps[i])) {
        started = false; // break the line across gaps
        continue;
      }
      const bar = barOf(i);
      const { x, y } = toXY(timestamps[i], value);
      const newSegment = breaks !== null && breaks.has(bar);
      if (!dashedTail && bar >= tailFrom) {
        // Not closed yet from here on: finish the solid part, continue dashed from the last point
        ctx.stroke();
        dashedTail = true;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        if (started && !newSegment) ctx.moveTo(prev.x, prev.y);
      }
      if (!started || newSegment) {
        ctx.moveTo(x, y);
        started = true;
      } else if (entry.stepped) {
        ctx.lineTo(x, prev.y);
        ctx.lineTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
      prev = { x, y };
    }
    ctx.stroke();
    ctx.setLineDash([]);
  };

  /**
   * Fixed thresholds of a constructed rule series (`references: [{value, label}]`): a thin dashed
   * horizontal line with its label at the right, in the series colour. References never take part
   * in the axis range: one outside the visible range is drawn as its label with an arrow pinned at
   * the pane's top / bottom edge ("▲ > 0"). `edgeSlots` ({top, bottom} px used so far from the right)
   * keeps several edge labels of one pane from overlapping.
   */
  export const drawReferenceLines = (ctx, references, minMax, width, height, color, edgeSlots = { top: 0, bottom: 0 }) => {
    if (!Array.isArray(references) || references.length === 0) return;
    const resolved = resolveColor(color);
    ctx.save();
    ctx.font = '11px Arial';
    ctx.textBaseline = 'middle';
    references.forEach(ref => {
      const place = referencePlacement(Number(ref.value), minMax, height);
      if (!place) return;
      const label = String(ref.label || ref.value);
      if (place.edge === null) {
        ctx.strokeStyle = resolved;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, place.y);
        ctx.lineTo(width, place.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        const textWidth = ctx.measureText(label).width;
        ctx.fillStyle = resolved;
        ctx.fillText(label, width - textWidth - 6, Math.max(7, Math.min(height - 7, place.y - 7)));
        return;
      }
      const text = `${place.edge === 'top' ? '▲' : '▼'} ${label}`;
      const textWidth = ctx.measureText(text).width;
      const used = edgeSlots[place.edge] || 0;
      const x = width - textWidth - 6 - used;
      edgeSlots[place.edge] = used + textWidth + 10;
      const y = place.edge === 'top' ? 8 : height - 26; // above the date-axis labels
      ctx.fillStyle = resolved;
      ctx.fillText(text, x, y);
    });
    ctx.restore();
  };

  // Identifies a signal for the {@link signalTradeIndex}/click-hit-testing maps - date+type+price
  // is specific enough that two distinct signals should never collide.
  export const signalKey = (signal) => `${signal.date}|${signal.type}|${signal.price}`;

  /**
   * Pairs LongOpen/LongClose and ShortOpen/ShortClose signals chronologically into trades and
   * assigns each a 0-based tradeIndex - closed trades first, in the order they closed, then any
   * still-open trade last. Mirrors the backend's own tradeIndex assignment (see
   * CausalChannelBreakoutStrategy.buildInvolvedChannels: closedTradeRefs appended in chronological
   * close order, then openTradeRefs), which is safe to rely on exactly because both sides share
   * the same "one open position at a time" invariant that strategy is built on - relevant since
   * this mapping is what lets a clicked signal find its own channels even when they're dated far
   * from the signal itself (see the walk-forward "entry backlog" behavior).
   * Returns a Map from {@link signalKey} to tradeIndex.
   */
  export const deriveSignalTradeIndex = (signals) => {
    const map = new Map();
    const sorted = sortedByTime(signals);
    const openSignals = {}; // 'Long' | 'Short' -> signal
    const trades = []; // {open, close|null}, in the order each trade closed

    sorted.forEach(signal => {
      if (signal.type === 'LongOpen' || signal.type === 'ShortOpen') {
        openSignals[signal.type === 'LongOpen' ? 'Long' : 'Short'] = signal;
      } else if (signal.type === 'LongClose' || signal.type === 'ShortClose') {
        const key = signal.type === 'LongClose' ? 'Long' : 'Short';
        const open = openSignals[key];
        if (open) {
          trades.push({ open, close: signal });
          delete openSignals[key];
        }
      }
    });
    // Still-open trade(s) at the end - at most one, per the invariant above - come last.
    Object.values(openSignals).forEach(open => trades.push({ open, close: null }));

    trades.forEach((trade, tradeIndex) => {
      map.set(signalKey(trade.open), tradeIndex);
      if (trade.close) map.set(signalKey(trade.close), tradeIndex);
    });

    return map;
  };

  // Short signal markers: stroke-only triangles, a little larger than the filled 7px long ones.
  const SHORT_MARKER_SIZE = 9;

  const traceUpTriangle = (ctx, x, y, size) => {
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x - size, y + size);
    ctx.lineTo(x + size, y + size);
    ctx.closePath();
  };

  const traceDownTriangle = (ctx, x, y, size) => {
    ctx.beginPath();
    ctx.moveTo(x, y + size);
    ctx.lineTo(x - size, y - size);
    ctx.lineTo(x + size, y - size);
    ctx.closePath();
  };

  const strokeShortMarker = (ctx, color, trace) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    trace();
    ctx.stroke();
    ctx.restore();
  };

  // Signal marker colour tokens (--chart-long-open, ...), shared by the filled and hollow markers.
  const SIGNAL_TOKEN = Object.freeze({
    LongOpen: 'long-open', LongClose: 'long-close', ShortOpen: 'short-open', ShortClose: 'short-close',
  });
  const signalColor = (type) => chartColor(SIGNAL_TOKEN[type] || 'signal-other');

  // Hollow (not executed) marker: the filled shape's outline over a surface-coloured body; short
  // markers are already outlines, so theirs is dashed. Same size / position, so hit-testing is unchanged.
  const drawHollowSignal = (ctx, type, x, y) => {
    const color = signalColor(type);
    const isShort = type === 'ShortOpen' || type === 'ShortClose';
    const size = isShort ? SHORT_MARKER_SIZE : 7;
    ctx.save();
    if (type === 'LongOpen' || type === 'ShortClose') traceUpTriangle(ctx, x, y, size);
    else if (type === 'LongClose' || type === 'ShortOpen') traceDownTriangle(ctx, x, y, size);
    else { ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); }
    if (!isShort) {
      ctx.fillStyle = chartColor('hollow-fill');
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    if (isShort) ctx.setLineDash([3, 2]);
    ctx.stroke();
    ctx.restore();
  };

  // Opacity of a warm-up (OUTSIDE_WINDOW) marker.
  const OUTSIDE_WINDOW_ALPHA = 0.35;

  export const drawSignals = (
    ctx, signals, dateRange, minMax, width, height, highlightTradeIndex = null, signalTradeIndex = null
  ) => {
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] ||
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return; // Skip drawing if no valid date range
    }

    const { min, max } = minMax;
    const times = barTimesMs(signals);
    // A dense view: of the signals that look the same on the same pixel one is drawn
    const drawn = isDense(signals.length, width) ? new Set() : null;

    signals.forEach((signal, i) => {
      // LongBlock is not an order (a constructed strategy's "do not enter"): it is drawn on the vote
      // strip only, never as a marker - skipped defensively should one ever arrive here.
      if (signal.type === 'LongBlock') return;
      const x = timeToX(times[i], dateRange, width);
      const y = height - ((signal.price - min) / (max - min)) * height;
      const highlighted = highlightTradeIndex !== null && signalTradeIndex?.get(signalKey(signal)) === highlightTradeIndex;
      if (drawn && !highlighted) {
        const key = `${Math.round(x)}|${Math.round(y)}|${signal.type}|${signal.executed}|${signal.reason}`;
        if (drawn.has(key)) return;
        drawn.add(key);
      }

      // Halo behind the selected trade's own signal markers - confirms what got clicked, since
      // the trade's other end can sit far away in time.
      if (highlighted) {
        ctx.save();
        ctx.fillStyle = chartColor('highlight-fill');
        ctx.strokeStyle = chartColor('highlight-edge');
        ctx.lineWidth = 1.5;
        drawCircle(ctx, x, y, 11);
        ctx.restore();
      }

      // Signals mode: a strategy's signal on a warm-up bar before tradeStart (reason OUTSIDE_WINDOW)
      // could not trade at all - hollow and muted, so it reads apart from a merge veto.
      if (signal.reason === 'OUTSIDE_WINDOW') {
        ctx.save();
        ctx.globalAlpha = OUTSIDE_WINDOW_ALPHA;
        drawHollowSignal(ctx, signal.type, x, y);
        ctx.restore();
        return;
      }

      // Signals mode: a strategy's signal the merge did not execute (vetoed / not a transition) is
      // drawn hollow - same shape, white body, coloured outline; a short one gets a dashed outline.
      if (signal.executed === false) {
        drawHollowSignal(ctx, signal.type, x, y);
        return;
      }

      // Set color based on signal type
      if (signal.type === 'LongOpen') {
        ctx.fillStyle = signalColor('LongOpen');
        drawUpTriangle(ctx, x, y, 7); // Up triangle for open signals
      } else if (signal.type === 'LongClose') {
        ctx.fillStyle = signalColor('LongClose');
        drawDownTriangle(ctx, x, y, 7); // Down triangle for close signals
      } else if (signal.type === 'ShortOpen') {
        // Sell to open: down triangle. Short markers are outlined and larger than the filled long
        // ones, so on a reversal bar (LongClose + ShortOpen at the same date/price) both stay
        // visible - the outline rings the filled marker - and the hit-test point is unchanged.
        strokeShortMarker(ctx, signalColor('ShortOpen'), () => traceDownTriangle(ctx, x, y, SHORT_MARKER_SIZE));
      } else if (signal.type === 'ShortClose') {
        // Buy to cover: up triangle (rings a same-point LongOpen on a short->long reversal).
        strokeShortMarker(ctx, signalColor('ShortClose'), () => traceUpTriangle(ctx, x, y, SHORT_MARKER_SIZE));
      } else {
        // Default for unknown signal types
        ctx.fillStyle = signalColor(null);
        drawCircle(ctx, x, y, 6);
      }
    });
  };
  
  // Validated categorical palette, fixed order - see the dataviz skill's references/palette.md;
  // tokens --chart-channel-1..8 (hex; the dark set brightens the darkest hues). Colors a trade's parent/entryChild/resumptionLeg trio together so
  // adjacent/overlapping trades' channels are visually distinguishable, instead of every channel
  // drawing in one indistinguishable blue. Cycles past 8 trades (acceptable here since trades are
  // temporally ordered and rarely visually adjacent that many apart, unlike a fixed-category
  // legend where reuse would be misleading).
  // blue, orange, aqua, yellow, magenta, green, violet, red
  const CHANNEL_TRADE_PALETTE_SIZE = 8;

  export const colorForTradeIndex = (tradeIndex, alpha = 0.6) =>
    withAlpha(chartColor(`channel-${(tradeIndex % CHANNEL_TRADE_PALETTE_SIZE) + 1}`), alpha);

  // Channel tree layer (screener TASK_incremental_channels rev 2, utils/channelLayer.js): the
  // detected channels of the result's first channel strategy, A or B view, always drawn when the
  // layer is on (unlike the selected bar's channels below, which need a click). Drawn under the trade
  // channels, thin, by direction. A PROVISIONAL channel ("draft": shorter than Confirm bars or
  // narrower than Confirm width) stays in the same hierarchy but is dashed and fainter; the CURRENT channel is
  // thicker. An older backend sends no status: everything is drawn solid, as confirmed.
  // var() strings: DOM legends use them as is, the canvas resolves them (withAlpha).
  export const CHANNEL_TREE_COLORS = Object.freeze({
    1: 'var(--chart-tree-up)', '-1': 'var(--chart-tree-down)', 0: 'var(--chart-tree-flat)',
  });
  export const CHANNEL_TREE_DASH = [6, 4];

  export const drawChannelTree = (ctx, channels, dateRange, minMax, width, height) => {
    if (!channels || channels.length === 0) return;
    if (!dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    const [startDate, endDate] = dateRange;
    const { min, max } = minMax;
    const totalMs = endDate.getTime() - startDate.getTime();
    if (!(totalMs > 0) || !(max > min)) return;

    const toXY = (point) => ({
      x: timeToX(parseExchangeTs(point.date).getTime(), dateRange, width),
      y: height - ((point.price - min) / (max - min)) * height,
    });
    const drawPolyline = (points) => {
      if (!points || points.length < 2) return;
      ctx.beginPath();
      points.forEach((p, i) => {
        const { x, y } = toXY(p);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    ctx.save();
    // Confirmed first, then drafts, then the current channel on top
    const order = (ch) => (ch.current ? 2 : ch.status === 'PROVISIONAL' ? 1 : 0);
    [...channels].sort((a, b) => order(a) - order(b)).forEach((ch) => {
      const first = ch.upperPoints?.[0]?.date ?? ch.startDate;
      const last = ch.upperPoints?.[ch.upperPoints.length - 1]?.date ?? ch.endDate;
      if (!first || !last) return;
      if (parseExchangeTs(last) < startDate || parseExchangeTs(first) > endDate) return;
      const provisional = ch.status === 'PROVISIONAL';
      const color = CHANNEL_TREE_COLORS[ch.direction] ?? CHANNEL_TREE_COLORS[0];
      ctx.strokeStyle = withAlpha(color, provisional ? 0.45 : 0.75);
      ctx.lineWidth = ch.current ? 2.25 : 1.25;
      ctx.setLineDash(provisional ? CHANNEL_TREE_DASH : []);
      drawPolyline(ch.upperPoints);
      drawPolyline(ch.lowerPoints);
    });
    ctx.restore();
  };

  // Trade channels of a constructed strategy (constructed chart layers, Part 1; utils/channelLayer.js
  // visibleTradeChannels picks the ones of the visible window, at most 60): on each trade bar the
  // channel its channel condition read - the node as known at the previous bar, lines from the
  // node's start to the signal bar - ending in a tick across the channel on the signal bar. Colour
  // per trade (as the per-trade channels of CausalChannelBreakout); a channel longer than the run
  // is thicker (as "Also detect on" in the Indicators Chart). With a clicked trade, its channels
  // are emphasized and the others dimmed. Lines before the first drawn bar run off the plot's left
  // edge (clipped by the canvas).
  export const drawTradeChannels = (ctx, tradeChannels, dateRange, minMax, width, height, highlightTradeIndex = null) => {
    if (!tradeChannels || tradeChannels.length === 0) return;
    if (!dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    const { min, max } = minMax;
    if (!(max > min)) return;

    const toXY = (point) => ({
      x: timeToX(parseExchangeTs(point.date).getTime(), dateRange, width),
      y: height - ((point.price - min) / (max - min)) * height,
    });
    const drawPolyline = (points) => {
      ctx.beginPath();
      points.forEach((p, i) => {
        const { x, y } = toXY(p);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    ctx.save();
    // The selected trade's channels last, on top
    const selected = (tc) => highlightTradeIndex !== null && tc.tradeIndex === highlightTradeIndex;
    [...tradeChannels].sort((a, b) => Number(selected(a)) - Number(selected(b))).forEach((tc) => {
      if (!Array.isArray(tc.upper) || tc.upper.length < 2 || !Array.isArray(tc.lower) || tc.lower.length < 2) return;
      const isSelected = selected(tc);
      const dimmed = highlightTradeIndex !== null && !isSelected;
      const base = readsPeriodBefore(tc) ? 2.5 : 1.5;
      ctx.strokeStyle = colorForTradeIndex(tc.tradeIndex ?? 0, dimmed ? 0.25 : isSelected ? 1 : 0.8);
      ctx.lineWidth = isSelected ? base + 1 : base;
      ctx.setLineDash(tc.side === 'EXIT' ? [5, 3] : []);
      drawPolyline(tc.upper);
      drawPolyline(tc.lower);
      // Marker: a tick across the channel on the signal bar (the lines' last point)
      const top = toXY(tc.upper[tc.upper.length - 1]);
      const bottom = toXY(tc.lower[tc.lower.length - 1]);
      ctx.setLineDash([]);
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      [top, bottom].forEach(({ x, y }) => {
        ctx.beginPath();
        ctx.arc(x, y, isSelected ? 3.5 : 2.5, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    ctx.restore();
  };

  // Channels of the selected bar (a clicked candle or signal, utils/barChannels.js): what the strategy
  // read on that bar, lines up to the bar with a tick across the channel there. Coloured by
  // direction as the channel tree; the parent levels are thinner, a channel longer than the run thicker.
  export const drawBarChannels = (ctx, barChannels, dateRange, minMax, width, height) => {
    if (!barChannels || barChannels.length === 0) return;
    if (!dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    const { min, max } = minMax;
    if (!(max > min)) return;
    const toXY = (point) => ({
      x: timeToX(parseExchangeTs(point.date).getTime(), dateRange, width),
      y: height - ((point.price - min) / (max - min)) * height,
    });
    ctx.save();
    ctx.setLineDash([]);
    // Parents first, the channel itself on top
    [...barChannels].sort((a, b) => b.level - a.level).forEach(({ upper, lower, direction, level, longer }) => {
      const lines = [upper, lower].filter((points) => Array.isArray(points) && points.length > 1);
      if (lines.length < 2) return;
      ctx.strokeStyle = withAlpha(CHANNEL_TREE_COLORS[direction] ?? CHANNEL_TREE_COLORS[0], level > 0 ? 0.65 : 1);
      ctx.lineWidth = (level > 0 ? 1.25 : 2.25) + (longer ? 1 : 0);
      const ends = lines.map((points) => {
        ctx.beginPath();
        points.forEach((p, i) => {
          const { x, y } = toXY(p);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
        return toXY(points[points.length - 1]);
      });
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(ends[0].x, ends[0].y);
      ctx.lineTo(ends[1].x, ends[1].y);
      ctx.stroke();
    });
    ctx.restore();
  };

  /** The selected bar: a thin dotted vertical line under the candles. */
  export const drawSelectedBar = (ctx, ms, dateRange, width, height) => {
    if (!Number.isFinite(ms) || !dateRange) return;
    const x = timeToX(ms, dateRange, width);
    if (x < 0 || x > width) return;
    ctx.save();
    ctx.strokeStyle = chartColor('selection-edge');
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
    ctx.restore();
  };

  // Level zone bands (a result's levelZones[], see utils/levelZones.js). Strong zones get a medium
  // fill, weak ones a pale fill with no border; the zone the breakout line comes from (segment
  // flag `trigger`, its tracker is ARMED) gets a dashed line along its upper edge - the edge the
  // trigger sits a buffer above. The edge is fuchsia and dashed so it does not read as a solid
  // green breakout line drawn just above it: fuchsia is not in
  // the indicator palette (utils/indicatorSeries.js), nor a candle / signal colour.
  // "All strong zones" (run.faint): the strong zones outside the N nearest are faint context, all of
  // them filled as ONE path (non-zero winding), so overlapping bands do not stack their alpha.
  // The swatches in ReporterStyleChart.css read the same tokens.
  export const LEVEL_ZONE_STYLE = Object.freeze({
    get strongFill() { return chartColor('zone-strong'); }, // violet, from the channel palette
    get weakFill() { return chartColor('zone-weak'); },
    get faintFill() { return chartColor('zone-faint'); },
    get armedEdge() { return chartColor('zone-armed'); }, // fuchsia
    armedEdgeWidth: 2,
    armedEdgeDash: [6, 4],
  });

  // More bands in view than this per pixel of width: those that fall on the same pixels are drawn as
  // one. Below it every band is drawn as it is.
  const DENSE_ZONE_BANDS_PER_PX = 2;
  const ROW_KEY = 2 ** 24; // two pixel rows in one number

  /**
   * Bands of one look joined where they fall on the same pixel rows and follow each other within a
   * pixel. `bands` ascending by x0, extended in place. Bands that overlap by more than a pixel are joined only with
   * `union` (one path, no stacked alpha); otherwise both stay, so their fills still stack.
   */
  const joinZoneBands = (bands, union) => {
    const open = new Map(); // pixel rows -> the band still being extended
    const joined = [];
    bands.forEach((band) => {
      const key = Math.round(band.y) * ROW_KEY + Math.round(band.y + band.h);
      const last = open.get(key);
      if (last && band.x0 <= last.x1 + 1 && (union || band.x0 >= last.x1 - 1)) {
        last.x1 = Math.max(last.x1, band.x1);
      } else {
        joined.push(band);
        open.set(key, band);
      }
    });
    return joined;
  };

  /**
   * Draws level zone runs as horizontal bands, one fillRect per run (consecutive bars showing the
   * same zone segment are already merged by buildLevelZoneRuns); in a dense view the runs on the
   * same pixels share one (joinZoneBands). Same x/y mapping as
   * drawPriceOverlays; drawn under the candles so they stay readable.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<{low, high, strong, outlined, startMs, endMs, faint?}>} runs - from buildLevelZoneRuns
   * @param {[Date, Date]} dateRange - the plot range
   * @param {{min: number, max: number}} minMax - the candle-derived price range
   * @param {number} width
   * @param {number} height
   */
  export const drawLevelZones = (ctx, runs, dateRange, minMax, width, height) => {
    if (!runs || runs.length === 0) return;
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] ||
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return; // Skip drawing if no valid date range
    }

    const startMs = dateRange[0].getTime();
    const endMs = dateRange[1].getTime();
    const totalMs = endMs - startMs;
    const { min, max } = minMax;
    if (totalMs <= 0 || max === min) return;

    const xOf = (ms) => timeToX(ms, dateRange, width);
    const yOf = (price) => height - ((price - min) / (max - min)) * height;

    // Faint context first (one path, one fill: no stacking, no edge), then weak under strong, the
    // outlined trigger zones on top.
    const faint = [];
    const weak = [];
    const strong = [];
    const outlined = [];
    let count = 0;
    runs.forEach((run) => {
      if (!(run.endMs >= startMs && run.startMs <= endMs && run.high >= min && run.low <= max)) return;
      const x0 = Math.max(0, xOf(run.startMs));
      const x1 = Math.min(width, xOf(run.endMs));
      if (x1 <= x0) return;
      const y = yOf(run.high);
      const band = { x0, x1, y, h: Math.max(1, yOf(run.low) - y), strong: run.strong };
      count += 1;
      if (run.faint === true) faint.push(band);
      else if (run.outlined) outlined.push(band);
      else (run.strong ? strong : weak).push(band);
    });
    const dense = count > width * DENSE_ZONE_BANDS_PER_PX;
    const drawn = (bands, union = false) => (dense ? joinZoneBands(bands, union) : bands);
    const { strongFill, weakFill } = LEVEL_ZONE_STYLE;

    ctx.save();
    if (faint.length > 0) {
      ctx.beginPath();
      drawn(faint, true).forEach(({ x0, x1, y, h }) => ctx.rect(x0, y, x1 - x0, h));
      ctx.fillStyle = LEVEL_ZONE_STYLE.faintFill;
      ctx.fill('nonzero');
    }
    const fillBand = ({ x0, x1, y, h }) => ctx.fillRect(x0, y, x1 - x0, h);
    ctx.fillStyle = weakFill;
    drawn(weak).forEach(fillBand);
    ctx.fillStyle = strongFill;
    drawn(strong).forEach(fillBand);
    if (outlined.length > 0) {
      ctx.strokeStyle = LEVEL_ZONE_STYLE.armedEdge;
      ctx.lineWidth = LEVEL_ZONE_STYLE.armedEdgeWidth;
      ctx.setLineDash(LEVEL_ZONE_STYLE.armedEdgeDash);
      // a zone's strength may change while it is the trigger: joined only within one look
      const triggers = dense
        ? [...drawn(outlined.filter((b) => !b.strong)), ...drawn(outlined.filter((b) => b.strong))]
        : outlined;
      triggers.forEach((band) => {
        ctx.fillStyle = band.strong ? strongFill : weakFill;
        fillBand(band);
        ctx.beginPath();
        ctx.moveTo(band.x0, band.y);
        ctx.lineTo(band.x1, band.y);
        ctx.stroke();
      });
    }
    ctx.restore();
  };

  export const drawIndividualTradeBars = (ctx, trades, dateRange, minMax, width, height) => {
    // Guard against undefined or incomplete dateRange
    if (!dateRange || !dateRange[0] || !dateRange[1] || 
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return; // Skip drawing if no valid date range
    }
    
    const { min, max } = minMax;
    
    const zeroY = height - ((0 - min) / (max - min)) * height;
    
    // Draw individual trade bars
    trades.forEach(trade => {
      // Ensure trade dates are properly processed as Date objects
      const openDate = trade.openDate instanceof Date ? trade.openDate : parseExchangeTs(trade.openDate);
      const closeDate = trade.closeDate instanceof Date ? trade.closeDate : parseExchangeTs(trade.closeDate);
      
      // Calculate x positions for open and close dates
      const openX = timeToX(openDate.getTime(), dateRange, width);
      const closeX = timeToX(closeDate.getTime(), dateRange, width);
      
      // Bar width spans from open to close
      const barWidth = closeX - openX;
      
      // Bar height depends on PnL
      const barHeight = Math.abs(((trade.pnl - 0) / (max - min)) * height);
      
      // Position from zero line
      const y = trade.pnl >= 0 ? zeroY - barHeight : zeroY;
      
      // Draw bar
      ctx.fillStyle = chartColor(trade.pnl >= 0 ? 'pnl-pos-fill' : 'pnl-neg-fill');
      ctx.fillRect(openX, y, barWidth, barHeight);
      
      // Draw outline
      ctx.strokeStyle = chartColor(trade.pnl >= 0 ? 'pnl-pos-edge' : 'pnl-neg-edge');
      ctx.lineWidth = 1;
      ctx.strokeRect(openX, y, barWidth, barHeight);
      
      // Add gradient for visual appeal
      const gradient = ctx.createLinearGradient(openX, y, closeX, y + barHeight);
      const side = trade.pnl >= 0 ? 'pos' : 'neg';
      gradient.addColorStop(0, chartColor(`pnl-${side}-grad-from`));
      gradient.addColorStop(1, chartColor(`pnl-${side}-grad-to`));
      
      // Apply gradient to draw a decorative overlay
      ctx.fillStyle = gradient;
      ctx.fillRect(openX, y, barWidth, barHeight);
      
      // Draw a small label if the bar is wide enough
      if (barWidth > 30) {
        ctx.fillStyle = chartColor('pnl-label');
        ctx.font = '9px Arial';
        ctx.textAlign = 'center';
        // Position text in middle of bar
        ctx.fillText(trade.pnl.toFixed(2), openX + barWidth / 2, y + barHeight / 2 + 3);
      }
    });
  };

  /**
   * Symmetric-ish value range for the cumulative PnL pane: always includes zero, 10% padding.
   * @param {number[]} values
   */
  export const findMinMaxCumulative = (values) => {
    let min = 0;
    let max = 0;
    (values || []).forEach(v => {
      if (v < min) min = v;
      if (v > max) max = v;
    });
    if (min === max) return { min: -1, max: 1 };
    const padding = (max - min) * 0.1;
    return { min: min - padding, max: max + padding };
  };

  /**
   * Realized cumulative PnL as a step line (value changes on each trade's close bar) with a
   * green/red fill against zero. Uses the same time->x mapping as every other pane.
   * @param {Array<{date: Date, value: number}>} points - one per bar, ascending
   */
  export const drawCumulativePnLLine = (ctx, points, dateRange, minMax, width, height) => {
    if (!dateRange || !dateRange[0] || !dateRange[1] ||
        !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) {
      return;
    }
    if (!points || points.length === 0) return;
    const [startDate, endDate] = dateRange;
    const startMs = startDate.getTime();
    const endMs = endDate.getTime();
    const totalMs = endMs - startMs;
    const { min, max } = minMax;
    if (totalMs <= 0 || max === min) return;

    // Visible bars plus one of overhang each side so the line reaches the canvas edges.
    const times = barTimesMs(points);
    let from = barIndexAtOrAfter(times, startMs);
    if (from === -1) return;
    from = Math.max(0, from - 1);
    let to = barIndexAtOrAfter(times, endMs + 1);
    if (to === -1) to = points.length - 1;

    const xOf = (ms) => timeToX(ms, dateRange, width);
    const yOf = (v) => height - ((v - min) / (max - min)) * height;
    const zeroY = yOf(0);

    // One step path, reused for the stroke and (closed down to zero) for the fill
    const line = new Path2D();
    const area = new Path2D();
    const firstX = xOf(times[from]);
    area.moveTo(firstX, zeroY);
    let prevY = null;
    let lastX = firstX;
    const shown = isDense(to - from + 1, width)
      ? thinLine(from, to, (i) => points[i].value, (i) => xOf(times[i])) : null;
    const count = shown ? shown.length : to - from + 1;
    for (let k = 0; k < count; k++) {
      const i = shown ? shown[k] : from + k;
      const x = xOf(times[i]);
      const y = yOf(points[i].value);
      if (prevY === null) {
        line.moveTo(x, y);
      } else {
        line.lineTo(x, prevY); // step: hold the previous total until this bar
        area.lineTo(x, prevY);
        line.lineTo(x, y);
      }
      area.lineTo(x, y);
      prevY = y;
      lastX = x;
    }
    area.lineTo(lastX, zeroY);
    area.closePath();

    ctx.save();
    // Fill between the curve and zero: green above, red below
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, zeroY);
    ctx.clip();
    ctx.fillStyle = chartColor('cum-pos-fill');
    ctx.fill(area);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, zeroY, width, height - zeroY);
    ctx.clip();
    ctx.fillStyle = chartColor('cum-neg-fill');
    ctx.fill(area);
    ctx.restore();

    ctx.strokeStyle = chartColor('cum-line');
    ctx.lineWidth = 2;
    ctx.stroke(line);
    ctx.restore();
  };

  // Position shading fill when a span carries none (Signals mode passes a per-side `fill`).
  const POSITION_FILL_TOKEN = 'level-position';

  /** x/y mapping for the price pane, or null when the range is unusable. */
  const priceMapper = (dateRange, minMax, width, height) => {
    if (!dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date) || !minMax) return null;
    const startMs = dateRange[0].getTime();
    const endMs = dateRange[1].getTime();
    const totalMs = endMs - startMs;
    const { min, max } = minMax;
    if (!(totalMs > 0) || !(max > min)) return null;
    return {
      startMs,
      endMs,
      xOf: (ms) => timeToX(ms, dateRange, width),
      yOf: (price) => height - ((price - min) / (max - min)) * height,
    };
  };

  /**
   * Very light background from each trade's entry bar to its exit bar (open trade: last bar).
   * @param {Array<{startMs, endMs, fill?}>} spans - the Signals mode's merged spans
   *   (signalPanes.js normalizePositionSpans, with a per-side `fill`)
   */
  export const drawPositionShading = (ctx, spans, dateRange, minMax, width, height) => {
    const map = priceMapper(dateRange, minMax, width, height);
    if (!map || !spans || spans.length === 0) return;
    ctx.save();
    spans.forEach(span => {
      if (span.endMs < map.startMs || span.startMs > map.endMs) return;
      const x0 = Math.max(0, map.xOf(span.startMs));
      const x1 = Math.min(width, map.xOf(span.endMs));
      // `fill`: the Signals mode's merged spans colour long / short apart
      ctx.fillStyle = resolveColor(span.fill) || chartColor(POSITION_FILL_TOKEN);
      if (x1 > x0) ctx.fillRect(x0, 0, x1 - x0, height);
    });
    ctx.restore();
  };

  // Warm-up before the trading window (screener tradeStart): neutral grey, so it never reads as
  // the green / red position shading. Same look on every pane (price, PnL, cumulative, indicator).
  export const PRE_WINDOW_STYLE = Object.freeze({
    get fill() { return chartColor('prewindow-fill'); },
    get line() { return chartColor('prewindow-line'); },
    dash: [4, 3],
    label: 'trade start',
    get labelColor() { return chartColor('prewindow-text'); },
  });

  /**
   * Shades the warm-up left of the trading window and marks its start with a dashed vertical line.
   * x only (no price mapping), so every pane can call it with its own height.
   * @param {{endMs: number}|null} span - ChartDataUtils.preWindowSpan (null = no warm-up, no-op)
   * @param {[Date, Date]} dateRange - the pane's plot range
   * @param {{label?: boolean}} [options] - label: write "trade start" next to the line (price pane)
   */
  export const drawPreWindowShading = (ctx, span, dateRange, width, height, { label = false } = {}) => {
    if (!span || !dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    const startMs = dateRange[0].getTime();
    const totalMs = dateRange[1].getTime() - startMs;
    if (!(totalMs > 0) || !Number.isFinite(span.endMs)) return;
    const x = timeToX(span.endMs, dateRange, width);
    if (x <= 0) return; // the whole view is inside the trading window
    ctx.save();
    ctx.fillStyle = PRE_WINDOW_STYLE.fill;
    ctx.fillRect(0, 0, Math.min(width, x), height);
    if (x < width) {
      ctx.strokeStyle = PRE_WINDOW_STYLE.line;
      ctx.lineWidth = 1;
      ctx.setLineDash(PRE_WINDOW_STYLE.dash);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, height);
      ctx.stroke();
      if (label) {
        ctx.setLineDash([]);
        ctx.font = '11px sans-serif';
        ctx.textBaseline = 'top';
        const textWidth = ctx.measureText(PRE_WINDOW_STYLE.label).width;
        // Right of the line; flipped to its left near the right edge
        const right = x + 4 + textWidth <= width;
        ctx.textAlign = right ? 'left' : 'right';
        ctx.fillStyle = PRE_WINDOW_STYLE.labelColor;
        ctx.fillText(PRE_WINDOW_STYLE.label, right ? x + 4 : x - 4, 4);
      }
    }
    ctx.restore();
  };

  /** Height of the interval ribbon, px. */
  export const INTERVAL_RIBBON_PX = 5;

  /**
   * Yield intervals: each span filled from the left edge of its first bar to the right edge of its last one; with
   * `ribbon` also a solid strip right above the date labels (price pane). x only, so every pane can call it.
   * @param {Array<{startMs, endMs, fill, ribbon}>|null} spans - first / last bar of each interval (ribbon: its solid colour)
   * @param {[Date, Date]} dateRange - the pane's plot range
   */
  export const drawIntervalShading = (ctx, spans, dateRange, width, height, { ribbon = false } = {}) => {
    if (!spans?.length || !(dateRange?.[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    if (!(dateRange[1].getTime() > dateRange[0].getTime())) return;
    ctx.save();
    spans.forEach((s) => {
      const x0 = Math.max(0, timeToX(barSlotMs(s.startMs, dateRange, 0, 0)[0], dateRange, width));
      const x1 = Math.min(width, timeToX(barSlotMs(s.endMs, dateRange, 0, 0)[1], dateRange, width));
      if (!(x1 > x0)) return;
      ctx.fillStyle = resolveColor(s.fill);
      ctx.fillRect(x0, 0, x1 - x0, height);
      if (ribbon) {
        ctx.fillStyle = resolveColor(s.ribbon);
        ctx.fillRect(x0, height - DATE_AXIS_BAND - INTERVAL_RIBBON_PX, x1 - x0, INTERVAL_RIBBON_PX);
      }
    });
    ctx.restore();
  };

  // Parameter stability by channel: the selected chain node's Fit half (light tint) and Check half
  // (stronger tint, the recent stretch the fit-best params are checked on), a solid node-start
  // line, a dashed midpoint line and the labels "Fit" / "Check".
  export const STABILITY_BAND_STYLE = Object.freeze({
    get fitFill() { return chartColor('stability-fit'); },
    get checkFill() { return chartColor('stability-check'); },
    get edge() { return chartColor('stability-edge'); },
    get midLine() { return chartColor('stability-mid'); },
    dash: [5, 4],
    fitLabel: 'Fit',
    checkLabel: 'Check',
    get fitLabelColor() { return chartColor('stability-fit-text'); },
    get checkLabelColor() { return chartColor('stability-check-text'); },
  });

  /**
   * Draws a stability band (x only, like drawPreWindowShading).
   * @param {{startMs: number, midMs: number, endMs: number}|null} span - ChartDataUtils.stabilityBandSpan
   * @param {[Date, Date]} dateRange - the pane's plot range
   */
  export const drawStabilityBand = (ctx, span, dateRange, width, height) => {
    if (!span || !dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    const rangeStart = dateRange[0].getTime();
    const totalMs = dateRange[1].getTime() - rangeStart;
    if (!(totalMs > 0)) return;
    const xOf = (ms) => timeToX(ms, dateRange, width);
    const clamp = (x) => Math.max(0, Math.min(width, x));
    const xStart = xOf(span.startMs);
    const xMid = xOf(span.midMs);
    const xEnd = xOf(span.endMs);
    ctx.save();
    // Fit half
    if (xMid > 0 && xStart < width) {
      ctx.fillStyle = STABILITY_BAND_STYLE.fitFill;
      ctx.fillRect(clamp(xStart), 0, clamp(xMid) - clamp(xStart), height);
    }
    // Check half
    if (xEnd > 0 && xMid < width) {
      ctx.fillStyle = STABILITY_BAND_STYLE.checkFill;
      ctx.fillRect(clamp(xMid), 0, clamp(xEnd) - clamp(xMid), height);
    }
    ctx.lineWidth = 1;
    const vLine = (x) => {
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, height);
      ctx.stroke();
    };
    // Node start (solid)
    if (xStart >= 0 && xStart <= width) {
      ctx.strokeStyle = STABILITY_BAND_STYLE.edge;
      vLine(xStart);
    }
    // Midpoint (dashed)
    if (xMid >= 0 && xMid <= width) {
      ctx.strokeStyle = STABILITY_BAND_STYLE.midLine;
      ctx.setLineDash(STABILITY_BAND_STYLE.dash);
      vLine(xMid);
      ctx.setLineDash([]);
    }
    // Labels at the top of each visible half (below the "trade start" label row)
    ctx.font = 'bold 11px sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const fitX = Math.max(0, xStart) + 4;
    if (xMid > 0 && xStart < width
      && fitX + ctx.measureText(STABILITY_BAND_STYLE.fitLabel).width < clamp(xMid)) {
      ctx.fillStyle = STABILITY_BAND_STYLE.fitLabelColor;
      ctx.fillText(STABILITY_BAND_STYLE.fitLabel, fitX, 18);
    }
    const checkX = Math.max(0, xMid) + 4;
    if (xEnd > 0 && xMid < width
      && checkX + ctx.measureText(STABILITY_BAND_STYLE.checkLabel).width <= clamp(xEnd) + 1) {
      ctx.fillStyle = STABILITY_BAND_STYLE.checkLabelColor;
      ctx.fillText(STABILITY_BAND_STYLE.checkLabel, checkX, 18);
    }
    ctx.restore();
  };

  /**
   * Signals mode vote strip (screener TASK_position_dependable_and_signals_tab.md §2.3): one coloured
   * segment per collapsed run of a stateless strategy's vote, over the whole strip canvas. Same x
   * mapping (the plot range) as the price pane above it.
   * @param {Array<{startMs, endMs, type}>} votes - signalPanes.js normalizeVotes
   * @param {Object<string, string>} colors - vote type -> fill (signalPanes.js VOTE_COLORS)
   */
  export const drawVoteStrip = (ctx, votes, dateRange, width, height, colors) => {
    if (!dateRange || !(dateRange[0] instanceof Date) || !(dateRange[1] instanceof Date)) return;
    const startMs = dateRange[0].getTime();
    const endMs = dateRange[1].getTime();
    const totalMs = endMs - startMs;
    if (!(totalMs > 0)) return;
    const xOf = (ms) => timeToX(ms, dateRange, width);
    ctx.save();
    ctx.fillStyle = chartColor('vote-strip-bg');
    ctx.fillRect(0, 0, width, height);
    (votes || []).forEach(vote => {
      if (vote.endMs < startMs || vote.startMs > endMs) return;
      const x0 = Math.max(0, xOf(vote.startMs));
      const x1 = Math.min(width, xOf(vote.endMs));
      if (!(x1 > x0)) return;
      ctx.fillStyle = resolveColor(colors?.[vote.type]) || chartColor('vote-other');
      // at least 1px, so a one-bar vote stays visible when zoomed out
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
    });
    ctx.restore();
  };

  // ---------------------------------------------------------------------------------------------
  // Next-bar trigger prices (screener architect.md "nextTriggers" §3): short horizontal segments
  // one bar wide - in an empty slot after the last bar, or on the last bar while it is in progress.
  // Colours: --chart-next-* tokens; keep nextTriggers/nextBarCard.css (.nbt-legend-swatch, .nbt-side--*) in sync.
  // ---------------------------------------------------------------------------------------------
  export const NEXT_BAR_STYLE = Object.freeze({
    get BUY() { return chartColor('next-buy'); },
    get SELL() { return chartColor('next-sell'); },
    get VETO() { return chartColor('next-veto'); },
    get INFO() { return chartColor('next-info'); },
    get NECESSARY() { return chartColor('next-veto'); },
    closeDash: [5, 3],
    conditionalDash: [2, 2],
    get vetoFill() { return chartColor('next-veto-fill'); },
    get bandFill() { return chartColor('next-band-fill'); },
    get slotFill() { return chartColor('next-slot-fill'); },
    get actual() { return chartColor('next-actual'); },
    get labelBacking() { return chartColor('next-label-bg'); },
    labelGap: 12,
    // first label row: below the "trade start" text (drawPreWindowShading, y 4..15), never cut at the top
    labelTop: 20,
  });

  const NEXT_BAR_OPS = Object.freeze({ ABOVE: '>', BELOW: '<', AT_OR_ABOVE: '≥', AT_OR_BELOW: '≤' });

  const nextBarLabelText = (line) => {
    const price = `${line.category === 'APPROX' ? '≈' : ''}${line.price.toFixed(Math.abs(line.price) < 1 ? 4 : 2)}`;
    const op = NEXT_BAR_OPS[line.direction] || '';
    if (line.informational) return price;
    if (line.side === 'VETO') return `veto ${op} ${price}`;
    if (line.category === 'NECESSARY') return `${op} ${price} possible`;
    const on = line.on === 'LOW' ? 'low ' : line.on === 'HIGH' ? 'high ' : '';
    const stop = line.on === 'LOW' && line.side === 'SELL' ? 'stop ' : `${line.side} `;
    return `${stop}${on}${op} ${price}${line.and ? '*' : ''}`;
  };

  /**
   * @param {Object} triggers - nextTriggersAdapter.js chartTriggers() result, plus
   *   {slotStartMs, slotEndMs, showInfo}: the bar slot to draw in and whether informational lines
   *   are drawn.
   */
  export const drawNextBarTriggers = (ctx, triggers, dateRange, minMax, width, height) => {
    const map = priceMapper(dateRange, minMax, width, height);
    if (!map || !triggers || !triggers.estimate) return;
    const { estimate, slotStartMs, slotEndMs, showInfo = false, actual = null } = triggers;
    if (!Number.isFinite(slotStartMs) || !Number.isFinite(slotEndMs)) return;
    if (slotEndMs < map.startMs || slotStartMs > map.endMs) return;
    const x0 = Math.max(0, map.xOf(slotStartMs));
    const x1 = Math.min(width, map.xOf(slotEndMs));
    if (!(x1 > x0)) return;
    const plotBottom = height - DATE_AXIS_BAND;
    const clampY = (y) => Math.min(plotBottom - 2, Math.max(2, y));

    const lines = estimate.lines.filter(l => l.price !== null && Number.isFinite(l.price)
      && (showInfo || !l.informational));
    if (lines.length === 0) return;

    ctx.save();
    // A faint backing marks the slot itself (the next bar)
    ctx.fillStyle = NEXT_BAR_STYLE.slotFill;
    ctx.fillRect(x0, 0, x1 - x0, plotBottom);

    // NECESSARY band (CausalChannelBreakout): shaded between A and B - "no signal inside"
    const necessary = lines.filter(l => l.category === 'NECESSARY');
    if (necessary.length >= 2) {
      const ys = necessary.map(l => clampY(map.yOf(l.price)));
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      ctx.fillStyle = NEXT_BAR_STYLE.bandFill;
      ctx.fillRect(x0, top, x1 - x0, Math.max(1, bottom - top));
    }
    // VETO regions: from the line to the bottom (BELOW) or to the top (ABOVE) of the pane
    lines.filter(l => l.side === 'VETO').forEach(l => {
      const y = clampY(map.yOf(l.price));
      const below = l.direction === 'BELOW' || l.direction === 'AT_OR_BELOW';
      ctx.fillStyle = NEXT_BAR_STYLE.vetoFill;
      if (below) ctx.fillRect(x0, y, x1 - x0, plotBottom - y);
      else ctx.fillRect(x0, 0, x1 - x0, y);
    });

    // Segments
    const labels = [];
    lines.forEach(l => {
      const rawY = map.yOf(l.price);
      const y = clampY(rawY);
      const color = l.informational ? NEXT_BAR_STYLE.INFO
          : l.category === 'NECESSARY' ? NEXT_BAR_STYLE.NECESSARY
            : NEXT_BAR_STYLE[l.side] || NEXT_BAR_STYLE.INFO;
      ctx.strokeStyle = color;
      ctx.lineWidth = l.informational ? 1 : 2;
      ctx.setLineDash(l.category === 'CONDITIONAL' || l.and ? NEXT_BAR_STYLE.conditionalDash
          : l.on === 'CLOSE' ? NEXT_BAR_STYLE.closeDash : []);
      ctx.beginPath();
      ctx.moveTo(x0, Math.round(y) + 0.5);
      ctx.lineTo(x1, Math.round(y) + 0.5);
      ctx.stroke();
      const arrow = rawY < 2 ? '↑ ' : rawY > plotBottom - 2 ? '↓ ' : '';
      labels.push({ y, text: `${arrow}${nextBarLabelText(l)}`, color });
    });
    ctx.setLineDash([]);

    // What actually happened (a run that ended in the past): the real close of the bar as a tick
    if (actual && Number.isFinite(actual.close)) {
      const y = clampY(map.yOf(actual.close));
      const cx = (x0 + x1) / 2;
      ctx.fillStyle = NEXT_BAR_STYLE.actual;
      ctx.beginPath();
      ctx.arc(cx, y, 3, 0, Math.PI * 2);
      ctx.fill();
      labels.push({ y, text: `actual close ${actual.close.toFixed(2)}`, color: NEXT_BAR_STYLE.actual });
    }

    // Labels left of the slot, right-aligned, nudged apart so they never overlap
    ctx.font = '10px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    labels.sort((a, b) => a.y - b.y);
    let lastY = -Infinity;
    labels.forEach(label => {
      const y = Math.max(label.y, lastY + NEXT_BAR_STYLE.labelGap, NEXT_BAR_STYLE.labelTop);
      lastY = y;
      const textWidth = ctx.measureText(label.text).width;
      const right = x0 - 3;
      ctx.fillStyle = NEXT_BAR_STYLE.labelBacking;
      ctx.fillRect(right - textWidth - 2, y - 6, textWidth + 4, 12);
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, right, y);
    });
    ctx.restore();
  };
