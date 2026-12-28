// src/components/charts/workspace/layers/depthLabels.js
//
// Depth labels (d0, d1, ...) at the right end of the channel lines (channelLayer). Drawn on the price pane's canvas, so
// they follow every zoom, scroll and resize together with the lines. Labels that would overlap share one row.
// `labelRoom` / `rangeWithRoom`: the free room the labels need right of the last bar.

export const LABEL_ROW_PX = 14;
const FONT = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const PAD = 3;
const GAP = 5;
// Ends closer than this belong to one column of labels.
const COLUMN_PX = 80;
const BACK_ALPHA = 0.85;
// The room for the labels never takes more of the plot than this.
const MAX_ROOM_SHARE = 1 / 3;

const mergeRows = (ends, height) => {
  const lo = LABEL_ROW_PX / 2;
  const hi = Math.max(lo, height - LABEL_ROW_PX / 2);
  let rows = ends
    .map((e) => ({ y: Math.min(hi, Math.max(lo, e.y)), ends: [e] }))
    .sort((a, b) => a.y - b.y);
  for (let merged = true; merged;) {
    merged = false;
    const next = [];
    for (const row of rows) {
      const prev = next[next.length - 1];
      if (prev && row.y - prev.y < LABEL_ROW_PX) {
        const n = prev.ends.length + row.ends.length;
        prev.y = (prev.y * prev.ends.length + row.y * row.ends.length) / n;
        prev.ends = [...prev.ends, ...row.ends];
        merged = true;
      } else next.push(row);
    }
    rows = next;
  }
  return rows;
};

/** The place nearest to `y` where a row from `left` to `right` covers no placed row; null: there is none. */
const freeY = (y, left, right, placed, height) => {
  const lo = LABEL_ROW_PX / 2;
  const hi = Math.max(lo, height - LABEL_ROW_PX / 2);
  const near = placed.filter((r) => r.left < right && left < r.left + r.width);
  const free = (v) => v >= lo && v <= hi && near.every((r) => Math.abs(r.y - v) >= LABEL_ROW_PX - 1e-6);
  const places = [y, ...near.flatMap((r) => [r.y - LABEL_ROW_PX, r.y + LABEL_ROW_PX])].filter(free);
  return places.length === 0 ? null : places.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
};

/**
 * Rows of labels that never overlap: ends close to one another in time are one column, close rows of a column are one
 * row, and a row that would cover one of a column further right moves up or down (no place at all: it is left out). Pure.
 * @param {Array<{key: string, x: number, y: number, tfRank: number, tfLabel: ?string, depth: number, color: string}>} ends
 *   the line ends (two per channel); one outside the pane has no label
 * @param {{width: number, height: number, gap: number}} size - of the pane, px; `gap`: from a line's end to its label
 * @param {(text: string) => number} measure - the width of a text, px
 * @returns {Array<{x: number, y: number, left: number, width: number, parts: Array<{text: string, color: string, width: number}>}>}
 *   `x`: the end of the line; `left`: of the row, inside the pane. A channel once a row, wider (coarser timeframe,
 *   smaller depth) first; the timeframe is written before its first label (`tfLabel` null: never)
 */
export function layoutDepthLabels(ends, { width, height, gap }, measure) {
  const inside = ends.filter((e) => e.y >= 0 && e.y <= height).sort((a, b) => a.x - b.x);
  const columns = [];
  for (const e of inside) {
    const col = columns[columns.length - 1];
    if (col && e.x - col[0].x < COLUMN_PX) col.push(e);
    else columns.push([e]);
  }
  const placed = [];
  // From the right: the newest labels keep their places.
  return columns.reverse().map((col) => {
    const x = Math.max(...col.map((e) => e.x));
    return mergeRows(col, height).flatMap((row) => {
      const byKey = new Map(row.ends.map((e) => [e.key, e]));
      const shown = [...byKey.values()].sort((a, b) => (b.tfRank - a.tfRank) || (a.depth - b.depth));
      let tf = null;
      const parts = shown.map((e) => {
        const prefix = e.tfLabel && e.tfLabel !== tf ? `${e.tfLabel} ` : '';
        tf = e.tfLabel;
        const label = `${prefix}d${e.depth}`;
        return { text: label, color: e.color, width: measure(label) };
      });
      const w = parts.reduce((sum, p) => sum + p.width, 0) + GAP * (parts.length - 1) + 2 * PAD;
      const left = Math.max(0, Math.min(x + gap, width - w - 1));
      const y = freeY(row.y, left, left + w, placed, height);
      if (y === null) return [];
      const out = { x, y, left, width: w, parts };
      placed.push(out);
      return [out];
    }).sort((a, b) => a.y - b.y);
  }).reverse().flat();
}

/** From a line's end to its label: clear of the candle there, however wide it is. Pure. */
export const labelGap = (barSpacing) => Math.max(8, barSpacing / 2 + 3);

/** The room, px, the drawn rows need right of `edge`, the right side of the last candle. Pure. */
export const labelRoom = (rows, gap, edge) => Math.max(0, ...rows.map((r) => r.x + gap + r.width + 1 - edge));

/**
 * The logical range that shows the bars `from`..`last` with `room` px free after them. Pure.
 * @param {{from: number, last: number, plot: number, room: number, minBarSpacing: number}} o - `plot`: its width, px
 */
export function rangeWithRoom({ from, last, plot, room, minBarSpacing }) {
  const to = last + 0.5;
  if (!(plot > 0)) return { from, to };
  const free = Math.min(room, plot * MAX_ROOM_SHARE);
  return { from, to: to + free / Math.max(minBarSpacing, (plot - free) / (to - from)) };
}

/**
 * The series primitive that draws the labels.
 * @param {(size: {width: number, height: number}) => Array} endsOf - the line ends for the current scales
 * @param {() => string} background - of the chart
 * @param {() => number} gapOf - from a line's end to its label, px
 * @param {(rows: Array) => void} [onRows] - told what was drawn
 */
export function createDepthLabelsPrimitive(endsOf, background, gapOf, onRows = null) {
  let requestUpdate = null;
  const renderer = {
    draw(target) {
      target.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
        c.font = FONT;
        const rows = layoutDepthLabels(endsOf(mediaSize), { ...mediaSize, gap: gapOf() }, (t) => c.measureText(t).width);
        onRows?.(rows);
        c.textBaseline = 'middle';
        c.textAlign = 'left';
        for (const { y, left, width, parts } of rows) {
          c.globalAlpha = BACK_ALPHA;
          c.fillStyle = background();
          c.fillRect(left, y - LABEL_ROW_PX / 2, width, LABEL_ROW_PX);
          c.globalAlpha = 1;
          let x = left + PAD;
          for (const p of parts) {
            c.fillStyle = p.color;
            c.fillText(p.text, x, y + 0.5);
            x += p.width + GAP;
          }
        }
      });
    },
  };
  const views = [{ zOrder: () => 'top', renderer: () => renderer }];
  return {
    attached(param) { requestUpdate = param.requestUpdate; },
    detached() { requestUpdate = null; },
    paneViews: () => views,
    updateAllViews() {},
    refresh() { requestUpdate?.(); },
  };
}
