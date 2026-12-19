// src/utils/tooltipPlacement.js
//
// Where the bar tooltip of the price pane goes: the corner of the visible pane with the fewest
// candles under it, not beside the cursor. The corner is kept while it stays about as good
// (hysteresis), and left at once when it would cover the cursor or its candle. With no reasonably
// free corner the tooltip takes the side away from the cursor. Pure functions, px in pane coordinates.

export const TOOLTIP_MARGIN_PX = 8;
// A corner whose width is covered by candles on more than this share of the bars is not "free"
const CROWDED_SHARE = 0.5;
// Another corner must be better by this share of the bars under the tooltip to take over
const SWITCH_SHARE = 0.15;
// Space kept between the tooltip and the cursor / its bar
const CURSOR_GAP_PX = 12;
// The side away from the cursor changes only this far (share of the width) past the middle
const SIDE_BAND = 0.08;

const CORNERS = ['right-top', 'left-top', 'right-bottom', 'left-bottom'];

/** The tooltip's rectangle in a corner of `area` {left, top, right, bottom}. */
export const cornerRect = (corner, area, size) => {
  const [side, edge] = corner.split('-');
  const left = side === 'left' ? area.left + TOOLTIP_MARGIN_PX : area.right - TOOLTIP_MARGIN_PX - size.width;
  const top = edge === 'top' ? area.top + TOOLTIP_MARGIN_PX
    : Math.max(area.top + TOOLTIP_MARGIN_PX, area.bottom - TOOLTIP_MARGIN_PX - size.height);
  return { left, top, right: left + size.width, bottom: top + size.height };
};

/**
 * @param {Object} p
 * @param {{left, top, right, bottom}} p.area the part of the price pane on screen
 * @param {{width, height}} p.size the tooltip
 * @param {Array<{x, top, bottom}>} p.candles drawn candles (x = centre, top = high, bottom = low)
 * @param {{x, y, barX: number}} p.cursor the pointer and the centre of its bar
 * @param {string|null} [p.previous] the corner used last
 * @returns {{corner: string, left: number, top: number}}
 */
export const placeTooltip = ({ area, size, candles, cursor, previous = null }) => {
  const scored = CORNERS.map((corner) => {
    const r = cornerRect(corner, area, size);
    let columns = 0;
    let covered = 0;
    let coversBar = false;
    candles.forEach((c) => {
      if (c.x < r.left || c.x > r.right) return;
      columns += 1;
      if (c.bottom >= r.top && c.top <= r.bottom) covered += 1;
    });
    const bar = candles.find((c) => c.x === cursor.barX);
    const near = (x) => x >= r.left - CURSOR_GAP_PX && x <= r.right + CURSOR_GAP_PX;
    if (bar && near(bar.x) && bar.bottom >= r.top - CURSOR_GAP_PX && bar.top <= r.bottom + CURSOR_GAP_PX) coversBar = true;
    if (near(cursor.x) && cursor.y >= r.top - CURSOR_GAP_PX && cursor.y <= r.bottom + CURSOR_GAP_PX) coversBar = true;
    return { corner, left: r.left, top: r.top, share: columns > 0 ? covered / columns : 0, coversBar };
  });
  const result = ({ corner, left, top }) => ({ corner, left, top });
  const prev = scored.find((s) => s.corner === previous) || null;

  const free = scored.filter((s) => !s.coversBar && s.share <= CROWDED_SHARE);
  if (free.length > 0) {
    const best = free.reduce((a, b) => (b.share < a.share ? b : a));
    if (prev && free.includes(prev) && prev.share - best.share <= SWITCH_SHARE) return result(prev);
    return result(best);
  }

  // No free corner: the side away from the cursor, on its less crowded edge
  const at = (cursor.x - area.left) / Math.max(1, area.right - area.left);
  let side = at > 0.5 ? 'left' : 'right';
  if (prev && Math.abs(at - 0.5) <= SIDE_BAND) side = prev.corner.split('-')[0];
  const onSide = scored.filter((s) => s.corner.startsWith(side));
  const open = onSide.filter((s) => !s.coversBar);
  const pool = open.length > 0 ? open : onSide;
  const best = pool.reduce((a, b) => (b.share < a.share ? b : a));
  if (prev && pool.includes(prev) && prev.share - best.share <= SWITCH_SHARE) return result(prev);
  return result(best);
};
