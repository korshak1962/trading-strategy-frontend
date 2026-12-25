// src/utils/barSelection.js
//
// Selecting one bar of the strategy chart (ReporterStyleChart): click or drag, which bar a click
// means, the Left / Right step, the window that keeps the selected bar in view, and whether a key
// press belongs to the chart at all. Pure functions.

// A press that moved farther than this is a drag, never a click
export const CLICK_SLOP_PX = 5;
// A signal marker is only ~7 px; with many bars on screen a click this close means the signal
export const SIGNAL_HIT_RADIUS_PX = 22;
// ... but with wide bars the neighbouring candles are separate targets: only the marker itself
const MARKER_RADIUS_PX = 8;
const WIDE_SLOT_PX = 6;

export const isClick = (dx, dy) => Math.hypot(dx, dy) <= CLICK_SLOP_PX;

/** How close to a signal marker a click must be to mean the signal. */
export const signalHitRadius = (slotPx, barsSelectable = true) =>
  (barsSelectable && slotPx >= WIDE_SLOT_PX ? MARKER_RADIUS_PX : SIGNAL_HIT_RADIUS_PX);

/** The selection after a click on bar `index`: the same bar again (or no bar) clears it. */
export const toggleBar = (selected, index) => (index === null || index === undefined || index === selected ? null : index);

/** The neighbouring bar, staying inside the data. */
export const stepBar = (selected, delta, count) => Math.min(count - 1, Math.max(0, selected + delta));

/**
 * The window moved (same number of bars) so that bar `index` is inside; the same window when it is.
 * @param {number[]} barTimes
 * @param {{startIndex: number, endIndex: number}} view
 * @returns {{startIndex: number, endIndex: number}}
 */
export const viewWithBar = (barTimes, view, index) => {
  const { startIndex, endIndex } = view;
  if (index >= startIndex && index <= endIndex) return view;
  const span = endIndex - startIndex;
  const last = barTimes.length - 1;
  const start = index < startIndex ? index : Math.min(last, index) - span;
  const from = Math.max(0, Math.min(start, last - span));
  return { startIndex: from, endIndex: Math.min(last, from + span) };
};

const OWN_KEYS = 'input, select, textarea, [contenteditable=""], [contenteditable="true"], .reporter-range-slider, '
  + '[role="slider"], [role="tab"], [role="menu"], [role="listbox"], [role="combobox"], [role="radio"], [role="separator"]';

/**
 * True when a key press must be left alone: with a modifier, in a field or a widget with arrow keys
 * of its own, or while a dialog the chart is not part of has the focus / is open on top.
 * @param {{target: Element, ctrlKey, metaKey, altKey, shiftKey}} event
 * @param {Element|null} container the chart
 * @param {Element[]} modals the open modal dialogs
 */
export const keyIsForeign = (event, container, modals = []) => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return true;
  const target = event.target;
  if (target?.closest?.(OWN_KEYS)) return true;
  const dialog = target?.closest?.('[role="dialog"], [role="alertdialog"], dialog');
  if (dialog && !dialog.contains(container)) return true;
  return modals.some((m) => !m.contains(container));
};

/**
 * What a click on the price chart does, for the chart help. `barsSelectable`: any candle can be clicked;
 * `channelOnBar`: this chart draws the channel of a clicked candle (the Preview has the rule checklist only);
 * `signalChannels`: a signal has channels of its own.
 */
export const clickHelpText = ({ barsSelectable, channelOnBar, signalChannels }) => {
  if (!barsSelectable) return 'Click a signal to see why it fired; click it again or press Esc to clear the selection.';
  const signal = channelOnBar || signalChannels ? 'the channels its rule read and why it fired' : 'why it fired';
  const candle = channelOnBar ? 'the channel on that bar and why nothing fired' : 'why nothing fired on that bar';
  return `Click a signal to see ${signal}, or any other candle to see ${candle}; the details are under the price chart. `
    + 'Left / Right arrow: the next bar; the same bar again or Esc clears the selection.';
};
