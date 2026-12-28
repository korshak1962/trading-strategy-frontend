// src/components/charts/workspace/layers/depthLabels.js
//
// Depth labels (d0, d1, ...) at the right end of the channel lines (channelLayer). Drawn on the price pane's canvas, so
// they follow every zoom, scroll and resize together with the lines. Labels that would overlap share one row.

export const LABEL_ROW_PX = 14;
const FONT = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const PAD = 3;
const GAP = 5;
// Ends closer than this belong to one column of labels.
const COLUMN_PX = 80;
const BACK_ALPHA = 0.85;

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

/**
 * Rows of labels, never closer than LABEL_ROW_PX to one another within a column. Pure.
 * @param {Array<{key: string, x: number, y: number, tfRank: number, tfLabel: ?string, depth: number, color: string}>} ends
 *   the line ends (two per channel); one outside the pane has no label
 * @param {number} height - of the pane, px
 * @returns {Array<{x: number, y: number, parts: Array<{text: string, color: string}>}>} a channel once a row, wider
 *   (coarser timeframe, smaller depth) first; the timeframe is written before its first label (`tfLabel` null: never)
 */
export function layoutDepthLabels(ends, height) {
  const inside = ends.filter((e) => e.y >= 0 && e.y <= height).sort((a, b) => a.x - b.x);
  const columns = [];
  for (const e of inside) {
    const col = columns[columns.length - 1];
    if (col && e.x - col[col.length - 1].x < COLUMN_PX) col.push(e);
    else columns.push([e]);
  }
  return columns.flatMap((col) => {
    const x = Math.max(...col.map((e) => e.x));
    return mergeRows(col, height).map((row) => {
      const byKey = new Map(row.ends.map((e) => [e.key, e]));
      const shown = [...byKey.values()].sort((a, b) => (b.tfRank - a.tfRank) || (a.depth - b.depth));
      let tf = null;
      const parts = shown.map((e) => {
        const prefix = e.tfLabel && e.tfLabel !== tf ? `${e.tfLabel} ` : '';
        tf = e.tfLabel;
        return { text: `${prefix}d${e.depth}`, color: e.color };
      });
      return { x, y: row.y, parts };
    });
  });
}

/**
 * The series primitive that draws the labels.
 * @param {(size: {width: number, height: number}) => Array} endsOf - the line ends for the current scales
 * @param {() => string} background - of the chart
 * @param {(rows: Array) => void} [onRows] - told what was drawn (dev checks)
 */
export function createDepthLabelsPrimitive(endsOf, background, onRows = null) {
  let requestUpdate = null;
  const renderer = {
    draw(target) {
      target.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
        const rows = layoutDepthLabels(endsOf(mediaSize), mediaSize.height);
        onRows?.(rows);
        c.font = FONT;
        c.textBaseline = 'middle';
        c.textAlign = 'left';
        for (const { x, y, parts } of rows) {
          const widths = parts.map((p) => c.measureText(p.text).width);
          const w = widths.reduce((a, b) => a + b, 0) + GAP * (parts.length - 1) + 2 * PAD;
          // Right of the line's end (and of the extend handle there); at the edge of the plot over the last bars.
          let left = Math.max(0, Math.min(x + 8, mediaSize.width - w - 1));
          c.globalAlpha = BACK_ALPHA;
          c.fillStyle = background();
          c.fillRect(left, y - LABEL_ROW_PX / 2, w, LABEL_ROW_PX);
          c.globalAlpha = 1;
          left += PAD;
          parts.forEach((p, i) => {
            c.fillStyle = p.color;
            c.fillText(p.text, left, y + 0.5);
            left += widths[i] + GAP;
          });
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
