// src/utils/thinning.js
//
// Not more marks than the pixels can show: a view with more than two bars per pixel of width draws one candle,
// and at most four points of a line, per pixel column. A less crowded view is not touched. Pure functions.

// Up to this many bars per pixel everything is drawn as it is (years of daily bars look as before)
const DENSE_PER_PX = 2;

/** True when there are too many bars for `width` pixels to draw each of them. */
export const isDense = (count, width) => count > width * DENSE_PER_PX;

/**
 * One candle per pixel column: open of the first bar, close of the last, the highest high, the lowest low.
 * @param {Array<{open, high, low, close}>} prices ascending
 * @param {(i: number) => number} xOf x (px) of bar i
 * @returns {Array<{x, open, high, low, close}>} x = the middle of the column
 */
export const thinCandles = (prices, xOf) => {
  const out = [];
  let column = null;
  let last = null;
  prices.forEach((p, i) => {
    const c = Math.floor(xOf(i));
    if (c !== column) {
      column = c;
      last = { x: c + 0.5, open: p.open, high: p.high, low: p.low, close: p.close };
      out.push(last);
      return;
    }
    if (p.high > last.high) last.high = p.high;
    if (p.low < last.low) last.low = p.low;
    last.close = p.close;
  });
  return out;
};

/**
 * The indices of from..to a line needs: per pixel column the first, lowest, highest and last value of every
 * unbroken piece, and one index per gap. The line through them covers the same pixels.
 * @param {(i: number) => number} valueOf NaN = no value (the line breaks)
 * @param {(i: number) => number} xOf x (px) of point i, ascending
 * @param {(i: number) => boolean} [startsPiece] true: a new piece begins at i (always kept)
 */
export const thinLine = (from, to, valueOf, xOf, startsPiece = () => false) => {
  const out = [];
  let column = null;
  let first = -1;
  let min = -1;
  let max = -1;
  let last = -1;
  const flush = () => {
    if (first === -1) return;
    [first, Math.min(min, max), Math.max(min, max), last].forEach((i) => { if (i !== out[out.length - 1]) out.push(i); });
    first = -1;
  };
  let gap = false;
  for (let i = from; i <= to; i += 1) {
    const v = valueOf(i);
    if (typeof v !== 'number' || Number.isNaN(v)) {
      flush();
      if (!gap) out.push(i);
      gap = true;
      continue;
    }
    gap = false;
    const c = Math.floor(xOf(i));
    if (first === -1 || c !== column || startsPiece(i)) {
      flush();
      column = c;
      first = i; min = i; max = i;
    } else {
      if (v < valueOf(min)) min = i;
      if (v > valueOf(max)) max = i;
    }
    last = i;
  }
  flush();
  return out;
};

// ---- range slider ----

// The slider's own line and handles need no more than two rows per pixel
const SLIDER_ROWS_PER_PX = 2;

/** How many bars one row of the slider stands for. */
export const sliderStep = (bars, width) => Math.max(1, Math.ceil(bars / Math.max(1, width * SLIDER_ROWS_PER_PX)));

/** Every `step`-th row and the last one. */
export const sliderRowsOf = (rows, step) => (step === 1 ? rows
  : rows.filter((_, i) => i % step === 0 || i === rows.length - 1));

const rowOf = (bar, step, rows) => Math.min(rows - 1, step === 1 ? bar : Math.round(bar / step));
const barOf = (row, step, bars, rows) => (row >= rows - 1 ? bars - 1 : row * step);

/** The slider rows of a window of bars. */
export const windowToRows = ({ startIndex, endIndex }, step, bars, rows) => ({
  startIndex: rowOf(startIndex, step, rows),
  endIndex: endIndex === bars - 1 ? rows - 1 : rowOf(endIndex, step, rows),
});

/**
 * The window of bars after the slider moved to `moved` (rows). A handle that did not move keeps its bar; both
 * moved by the same distance = the window is dragged and keeps its number of bars.
 */
export const rowsToWindow = (moved, window, step, bars, rows) => {
  const was = windowToRows(window, step, bars, rows);
  if (moved.startIndex === was.startIndex && moved.endIndex === was.endIndex) return window;
  const dStart = moved.startIndex - was.startIndex;
  const dEnd = moved.endIndex - was.endIndex;
  if (step > 1 && dStart !== 0 && dStart === dEnd) {
    const size = window.endIndex - window.startIndex;
    const startIndex = moved.endIndex >= rows - 1 ? bars - 1 - size
      : Math.min(bars - 1 - size, Math.max(0, moved.startIndex === 0 ? 0 : window.startIndex + dStart * step));
    return { startIndex, endIndex: startIndex + size };
  }
  const startIndex = dStart === 0 ? window.startIndex : barOf(moved.startIndex, step, bars, rows);
  const endIndex = dEnd === 0 ? window.endIndex : barOf(moved.endIndex, step, bars, rows);
  return { startIndex: Math.min(startIndex, endIndex), endIndex: Math.max(startIndex, endIndex) };
};
