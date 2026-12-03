// src/utils/tooltipSide.js
//
// InfoTooltip's side choice (stage 4d F8): a bubble flips so it stays inside the viewport.

/** Bubble widths of InfoTooltip.css (max-width): the plain one and the editor one. */
export const BUBBLE_W = 260;
export const EDITOR_BUBBLE_W = 320;
const EDGE = 8;

/**
 * The side a bubble opens to so it stays in the viewport (4d tester: hidden / visible bubbles near
 * the right edge widened the page). `align` is the wish; it flips when the bubble would cross an edge:
 * 'left' (extends rightwards) → 'right' near the right edge, 'right' → 'left' near the left edge,
 * 'center' → whichever side has room. Pure, for the tests.
 */
export const tooltipSide = (align, iconLeft, iconRight, viewportWidth, bubbleWidth) => {
  const w = Math.min(bubbleWidth, Math.max(0, viewportWidth - 2 * EDGE));
  const fitsRightwards = iconLeft - 4 + w <= viewportWidth - EDGE;
  const fitsLeftwards = iconRight + 4 - w >= EDGE;
  const mid = (iconLeft + iconRight) / 2;
  const fitsCentered = mid - w / 2 >= EDGE && mid + w / 2 <= viewportWidth - EDGE;
  if (align === 'left') return fitsRightwards || !fitsLeftwards ? 'left' : 'right';
  if (align === 'right') return fitsLeftwards || !fitsRightwards ? 'right' : 'left';
  if (fitsCentered) return 'center';
  return fitsRightwards ? 'left' : 'right';
};

/**
 * When no side fits (a 400 px phone with a 320 px bubble), the bubble's inline placement relative to
 * its anchor: `{left, width}` (px) keeping it inside [EDGE, viewportWidth - EDGE]; null when a side fits.
 */
export const tooltipClamp = (iconLeft, iconRight, viewportWidth, bubbleWidth) => {
  const w = Math.min(bubbleWidth, Math.max(0, viewportWidth - 2 * EDGE));
  const fitsRightwards = iconLeft - 4 + w <= viewportWidth - EDGE;
  const fitsLeftwards = iconRight + 4 - w >= EDGE;
  if (fitsRightwards || fitsLeftwards) return null;
  const left = Math.min(Math.max(iconLeft - 4, EDGE), viewportWidth - EDGE - w);
  return { left: Math.round(left - iconLeft), width: Math.floor(w) };
};
