// src/utils/tooltipPlacement.js
//
// Where the bar tooltip of the price pane goes: the corner of the visible pane with the fewest
// candles under it, not beside the cursor. The corner is kept while it stays about as good
// (hysteresis), and left at once when it would cover the cursor or its candle: not covering them
// comes before everything else. With no reasonably free corner the tooltip takes the side away from
// the cursor. Pure functions, px in pane coordinates.

export const TOOLTIP_MARGIN_PX = 8;
// A corner whose width is covered by candles on more than this share of the bars is not "free"
const CROWDED_SHARE = 0.5;
// Another corner must be better by this share of the bars under the tooltip to take over
const SWITCH_SHARE = 0.15;
// Space kept between the tooltip and the cursor / its bar
const CURSOR_GAP_PX = 12;
// The side away from the cursor changes only this far (share of the width) past the middle
const SIDE_BAND = 0.08;

// Top and bottom corner of one side closer than this share of the tooltip's height are one place: a
// tooltip nearly as tall as the pane does not hop between them
const SAME_PLACE_SHARE = 0.25;

const CORNERS = ['right-top', 'left-top', 'right-bottom', 'left-bottom'];

/** The tooltip's rectangle in a corner of `area` {left, top, right, bottom}. */
export const cornerRect = (corner, area, size) => {
  const [side, edge] = corner.split('-');
  const left = side === 'left' ? area.left + TOOLTIP_MARGIN_PX : area.right - TOOLTIP_MARGIN_PX - size.width;
  const top = edge === 'top' ? area.top + TOOLTIP_MARGIN_PX
    : Math.max(area.top + TOOLTIP_MARGIN_PX, area.bottom - TOOLTIP_MARGIN_PX - size.height);
  return { left, top, right: left + size.width, bottom: top + size.height };
};

// How much a place is in the way of the cursor: clear, closer than the gap, over the cursor, over its candle
const CLEAR = 0;
const conflictOf = (r, bar, cursor) => {
  const hits = (x, top, bottom, gap) => x >= r.left - gap && x <= r.right + gap && bottom >= r.top - gap && top <= r.bottom + gap;
  if (bar && hits(bar.x, bar.top, bar.bottom, 0)) return 3;
  if (hits(cursor.x, cursor.y, cursor.y, 0)) return 2;
  if (hits(cursor.x, cursor.y, cursor.y, CURSOR_GAP_PX) || (bar && hits(bar.x, bar.top, bar.bottom, CURSOR_GAP_PX))) return 1;
  return CLEAR;
};

/**
 * @param {Object} p
 * @param {{left, top, right, bottom}} p.area the part of the price pane on screen
 * @param {{width, height}} p.size the tooltip
 * @param {{width, height}} [p.usualSize] its size on an ordinary bar: how crowded a corner is does not
 *   change when one bar (a signal) has a longer text
 * @param {number} [p.widest] the widest it gets in this pane: how near the cursor a corner may come again
 * @param {Array<{x, top, bottom}>} p.candles drawn candles (x = centre, top = high, bottom = low)
 * @param {{x, y, barX: number}} p.cursor the pointer and the centre of its bar
 * @param {string|null} [p.previous] the corner used last
 * @returns {{corner: string, left: number, top: number}}
 */
export const placeTooltip = ({ area, size, usualSize = size, widest = size.width, candles, cursor, previous = null }) => {
  const bar = candles.find((c) => c.x === cursor.barX);
  const scored = CORNERS.map((corner) => {
    const r = cornerRect(corner, area, size);
    const usual = cornerRect(corner, area, usualSize);
    const reach = cornerRect(corner, area, { width: Math.max(widest, size.width), height: size.height });
    let columns = 0;
    let covered = 0;
    candles.forEach((c) => {
      if (c.x < usual.left || c.x > usual.right) return;
      columns += 1;
      if (c.bottom >= usual.top && c.top <= usual.bottom) covered += 1;
    });
    return { corner, left: r.left, top: r.top, usualTop: usual.top, underCursor: cursor.x >= reach.left - CURSOR_GAP_PX && cursor.x <= reach.right + CURSOR_GAP_PX, share: columns > 0 ? covered / columns : 0, conflict: conflictOf(r, bar, cursor) };
  });
  const result = ({ corner, left, top }) => ({ corner, left, top });
  const sideOf = (s) => s.corner.split('-')[0];

  // Only the corners that keep clear of the cursor and its candle best
  const clearest = Math.min(...scored.map((s) => s.conflict));
  const clear = scored.filter((s) => s.conflict === clearest);
  const prev = clear.find((s) => s.corner === previous) || null;
  // Once moved away from the cursor, it does not come back into the cursor's column between two candles
  const pool = prev && !prev.underCursor ? clear.filter((s) => !s.underCursor) : clear;
  const samePlace = (a, b) => sideOf(a) === sideOf(b) && Math.abs(a.usualTop - b.usualTop) <= usualSize.height * SAME_PLACE_SHARE;
  const settle = (best, list) => {
    const chosen = list.includes(prev) && (samePlace(prev, best) || prev.share - best.share <= SWITCH_SHARE) ? prev : best;
    // The top edge of such a pair: its position does not depend on the tooltip's height
    return result(pool.find((s) => s.corner.endsWith('-top') && samePlace(s, chosen)) || chosen);
  };
  const leastCrowded = (list) => list.reduce((a, b) => (b.share < a.share ? b : a));

  const free = clearest === CLEAR ? pool.filter((s) => s.share <= CROWDED_SHARE + (s === prev ? SWITCH_SHARE : 0)) : [];
  if (free.length > 0) return settle(leastCrowded(free), free);

  // No free corner: the side away from the cursor, on its less crowded edge
  const at = (cursor.x - area.left) / Math.max(1, area.right - area.left);
  let side = at > 0.5 ? 'left' : 'right';
  if (prev && Math.abs(at - 0.5) <= SIDE_BAND) side = sideOf(prev);
  const onSide = pool.filter((s) => sideOf(s) === side);
  const candidates = onSide.length > 0 ? onSide : pool;
  return settle(leastCrowded(candidates), candidates);
};
