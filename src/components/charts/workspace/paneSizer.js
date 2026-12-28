// src/components/charts/workspace/paneSizer.js
//
// Free pane heights of the price workspace: owns the height of the plot, the stretch factors of the library's panes and
// the draggable borders. A border changes the pane above it only, the chart grows or shrinks and the page scrolls. (The
// library's own separators take from the neighbour; they are on in full screen, where the stack has to fit the screen.)
import {
  MIN_PANE_PX, clampPaneHeight, edgeScrollStep, loadPaneHeights, savePaneHeights, stackPanes,
} from './paneHeights';

const KEY_STEP_PX = 10;
const KEY_BIG_STEP_PX = 50;
const TITLE = 'Drag to change the height of the pane above · double-click for its default height';

/**
 * @param {Object} o
 * @param {HTMLElement} o.plot - the box around the chart container; its height is set here
 * @param {HTMLElement} o.host - an empty layer over the plot for the borders
 * @param {HTMLElement} o.container - the chart container
 * @param {Object} o.chart - the lightweight-charts API
 * @param {() => Array<?string>} o.groups - the pane group key per pane
 */
export function createPaneSizer({ plot, host, container, chart, groups }) {
  let heights = loadPaneHeights();
  let fullscreen = false;
  let rows = [];
  let drag = null;
  const borders = new Map(); // pane key -> element

  const rowOf = (key) => rows.find((r) => r.key === key) || null;

  function layout() {
    const keys = groups().map((k, i) => k ?? `#${i}`);
    const stack = stackPanes(keys, heights);
    rows = stack.rows;
    const panes = chart.panes();
    panes.forEach((p, i) => p.setStretchFactor(rows[i].height));
    if (fullscreen) {
      plot.style.height = '';
      return;
    }
    // Twice at most: the height of the time axis is known only after the first paint.
    for (let i = 0; i < 2; i++) {
      const axis = chart.timeScale().height();
      const raw = stack.total + axis;
      const pad = raw % 2;
      // The pane heights are the stretch factors, so they must add up to the room the panes get.
      panes[panes.length - 1].setStretchFactor(rows[rows.length - 1].height + pad);
      plot.style.height = `${raw + pad}px`;
      chart.resize(container.clientWidth || chart.options().width, raw + pad, true);
      if (chart.timeScale().height() === axis) break;
    }
    drawBorders();
  }

  function drawBorders() {
    // The pane under the drag went away: its border goes too, so no release would reach the host.
    if (drag && !rowOf(drag.key)) endDrag();
    for (const [key, el] of borders) {
      if (!rowOf(key)) { el.remove(); borders.delete(key); }
    }
    rows.forEach(({ key, height, bottom }, i) => {
      let el = borders.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = 'ws-pane-border';
        el.dataset.testid = 'ws-pane-border';
        el.dataset.pane = key;
        el.title = TITLE;
        el.tabIndex = 0;
        el.setAttribute('role', 'separator');
        el.setAttribute('aria-orientation', 'horizontal');
        borders.set(key, el);
        host.appendChild(el);
      }
      el.style.top = `${bottom}px`;
      el.setAttribute('aria-label', i === 0 ? 'Height of the price pane' : `Height of indicator pane ${i}`);
      el.setAttribute('aria-valuenow', String(height));
    });
  }

  function setHeight(key, px) {
    const height = clampPaneHeight(px);
    if (!rowOf(key) || rowOf(key).height === height) return;
    heights = { ...heights, [key]: height };
    layout();
  }

  // ---- drag ----
  function follow() {
    const row = rowOf(drag.key);
    if (!row) { endDrag(); return; }
    // From the pane's place on the screen, so any scrolling during the drag is accounted for.
    const px = drag.y - drag.grab - (plot.getBoundingClientRect().top + row.top);
    // A shrinking page must not scroll by itself under the cursor: its length is kept until the release.
    document.body.style.paddingBottom = `${drag.bodyPadding + drag.peak}px`;
    setHeight(drag.key, px);
    if (!drag) return; // the pane was gone when the heights were applied
    drag.peak = Math.max(drag.peak, plot.offsetHeight);
    document.body.style.paddingBottom = `${drag.bodyPadding + drag.peak - plot.offsetHeight}px`;
  }
  function onFrame() {
    if (!drag) return;
    const step = edgeScrollStep(drag.y, window.innerHeight);
    // Nothing to scroll for once the pane cannot get any smaller.
    const done = step < 0 && (rowOf(drag.key)?.height ?? 0) <= MIN_PANE_PX;
    if (step !== 0 && drag.moved && !done) {
      window.scrollBy(0, step);
      follow();
    }
    if (drag) drag.raf = requestAnimationFrame(onFrame);
  }
  function onPointerDown(e) {
    const key = e.target?.dataset?.pane;
    const row = key ? rowOf(key) : null;
    if (e.button !== 0 || !row || drag) return;
    e.preventDefault();
    e.target.focus({ preventScroll: true });
    e.target.setPointerCapture(e.pointerId);
    e.target.classList.add('ws-pane-border--active');
    drag = {
      key,
      el: e.target,
      y: e.clientY,
      startY: e.clientY,
      grab: e.clientY - (plot.getBoundingClientRect().top + row.bottom),
      moved: false,
      peak: plot.offsetHeight,
      bodyPadding: parseFloat(getComputedStyle(document.body).paddingBottom) || 0,
      raf: 0,
    };
    // Scroll anchoring would move the page back when the chart grows.
    document.documentElement.style.overflowAnchor = 'none';
    drag.raf = requestAnimationFrame(onFrame);
  }
  function onPointerMove(e) {
    if (!drag) return;
    drag.y = e.clientY;
    if (!drag.moved && Math.abs(drag.y - drag.startY) < 2) return;
    drag.moved = true;
    follow();
  }
  function endDrag() {
    if (!drag) return;
    const { el, raf, moved } = drag;
    drag = null;
    cancelAnimationFrame(raf);
    el.classList.remove('ws-pane-border--active');
    document.body.style.paddingBottom = '';
    document.documentElement.style.overflowAnchor = '';
    if (moved) savePaneHeights(heights);
  }

  function reset(key) {
    if (!rowOf(key)) return;
    const { [key]: _old, ...rest } = heights;
    heights = rest;
    savePaneHeights(heights);
    layout();
  }
  function onDoubleClick(e) {
    if (e.target?.dataset?.pane) reset(e.target.dataset.pane);
  }
  function onKeyDown(e) {
    const row = rowOf(e.target?.dataset?.pane);
    if (!row) return;
    const step = e.shiftKey ? KEY_BIG_STEP_PX : KEY_STEP_PX;
    if (e.key === 'ArrowDown') setHeight(row.key, row.height + step);
    else if (e.key === 'ArrowUp') setHeight(row.key, row.height - step);
    else if (e.key === 'Enter') { e.preventDefault(); reset(row.key); return; }
    else return;
    e.preventDefault();
    savePaneHeights(heights);
  }

  const listeners = {
    pointerdown: onPointerDown, pointermove: onPointerMove, pointerup: endDrag, pointercancel: endDrag,
    lostpointercapture: endDrag, dblclick: onDoubleClick, keydown: onKeyDown,
  };
  for (const [type, fn] of Object.entries(listeners)) host.addEventListener(type, fn);

  return {
    /** Applies the heights to the current panes: after a pane came or went. */
    layout,
    /** Full screen: the same proportions on the screen's height, the remembered heights stay as they are. */
    setFullscreen(on) {
      if (on === fullscreen) return;
      endDrag();
      fullscreen = on;
      host.hidden = on;
      chart.applyOptions({ layout: { panes: { enableResize: on } } });
      layout();
    },
    destroy() {
      endDrag();
      for (const [type, fn] of Object.entries(listeners)) host.removeEventListener(type, fn);
      for (const el of borders.values()) el.remove();
      borders.clear();
    },
  };
}
