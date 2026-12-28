// src/components/charts/workspace/paneHeights.js
//
// Heights of the panes of the price workspace: px per pane group (panes.js keys), remembered in this browser. Every pane
// has its own height; the chart is as tall as their sum. Pure helpers plus the store.

export const PANE_HEIGHTS_KEY = 'tsf.indicatorsChart.paneHeights.v1';
export const MIN_PANE_PX = 30;
// Not a limit of the design: browsers cannot draw a canvas much taller than this.
export const MAX_PANE_PX = 30000;
export const PRICE_PANE_PX = 412;
export const INDICATOR_PANE_PX = 150;
export const SEPARATOR_PX = 1; // of lightweight-charts
const EDGE_PX = 40;
const EDGE_MAX_STEP = 30;

export const defaultPaneHeight = (key) => (key === 'price' ? PRICE_PANE_PX : INDICATOR_PANE_PX);

/** Even px: the library rounds the chart's height to even, an odd pane would change the height of another one by 1. */
export const clampPaneHeight = (px) => 2 * Math.round(Math.min(MAX_PANE_PX, Math.max(MIN_PANE_PX, px)) / 2);

/** The valid entries of a stored value: numbers in the possible range. */
export const sanitizePaneHeights = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([, v]) => typeof v === 'number' && v >= MIN_PANE_PX && v <= MAX_PANE_PX)
    .map(([k, v]) => [k, clampPaneHeight(v)]));
};

/** The panes from top to bottom: [{key, top, height, bottom}] and their total height, separators included. */
export const stackPanes = (keys, heights) => {
  let y = 0;
  const rows = keys.map((key, i) => {
    if (i > 0) y += SEPARATOR_PX;
    const height = heights[key] ?? defaultPaneHeight(key);
    const row = { key, top: y, height, bottom: y + height };
    y += height;
    return row;
  });
  return { rows, total: y };
};

/** px to scroll the page by per frame while a border is dragged at the window's edge (faster beyond it); 0 = none. */
export const edgeScrollStep = (clientY, viewportHeight) => {
  const below = clientY - (viewportHeight - EDGE_PX);
  const above = EDGE_PX - clientY;
  if (below > 0) return Math.min(EDGE_MAX_STEP, Math.ceil(below / 2));
  if (above > 0) return -Math.min(EDGE_MAX_STEP, Math.ceil(above / 2));
  return 0;
};

// Without storage the heights last for this page.
let memory = {};

export const loadPaneHeights = () => {
  try {
    const raw = window.localStorage.getItem(PANE_HEIGHTS_KEY);
    return raw ? sanitizePaneHeights(JSON.parse(raw)) : { ...memory };
  } catch {
    return { ...memory };
  }
};

export const savePaneHeights = (heights) => {
  memory = { ...heights };
  try {
    window.localStorage.setItem(PANE_HEIGHTS_KEY, JSON.stringify(heights));
  } catch { /* storage blocked */ }
};
