// src/utils/pressTracker.js
//
// Knows whether a mouse button / finger is down, and says when a press and the click that follows it are over. Used to
// keep the layout still during a press: a button that slides away between mouse down and mouse up loses its click.

/** The click event comes right after pointerup; this is long enough to let it be handled first. */
export const RELEASE_DELAY_MS = 30;

/**
 * @param {EventTarget} target the window
 * @param {() => void} onReleased called RELEASE_DELAY_MS after the pointer went up, unless it went down again meanwhile
 * @returns {{isDown: () => boolean, dispose: () => void}}
 */
export const trackPress = (target, onReleased) => {
  let isDown = false;
  let timer = null;
  const down = () => {
    isDown = true;
    clearTimeout(timer); // the release of an earlier press must not redraw during this one
  };
  const up = () => {
    if (!isDown) return;
    isDown = false;
    clearTimeout(timer);
    timer = setTimeout(onReleased, RELEASE_DELAY_MS);
  };
  const move = (e) => { if (e.buttons === 0) up(); }; // released where no event came (a scroll bar)
  const listeners = { pointerdown: down, pointerup: up, pointercancel: up, pointermove: move };
  Object.entries(listeners).forEach(([type, fn]) => target.addEventListener(type, fn, { capture: true }));
  return {
    isDown: () => isDown,
    dispose: () => {
      clearTimeout(timer);
      Object.entries(listeners).forEach(([type, fn]) => target.removeEventListener(type, fn, { capture: true }));
    },
  };
};
