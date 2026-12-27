// src/components/charts/workspace/layers/intervalLayer.js
//
// Yield intervals on the Indicators Chart (screener designer_yield_2y_v1.md §4): a faint fill of every pane in the
// colour of the side and a solid ribbon at the bottom of the price pane. A bar whose side is not known stays plain;
// the tooltip says why. The structure is that of sessionShadeLayer.js.
//
// data: { intervals (utils/intervals.js readIntervals), timeframe, slopeAt: (time) => {value, date} | null, or null }
import { resolveColor } from '../../../../theme/theme';
import { intervalAtBar, toneColor, toneFill } from '../../../../utils/intervals';

export const RIBBON_PX = 5;
const PRICE_PANE = 0;

/** Creates a yield interval layer instance (PriceWorkspaceChart layer contract). */
export function createIntervalLayer() {
  let ctx = null;
  let data = null;
  let unsubscribe = null;
  let attachedPanes = [];

  const runs = () => data?.intervals?.runs || [];

  function makePrimitive(withRibbon) {
    let requestUpdate = null;
    const renderer = {
      draw(target) {
        if (!ctx) return;
        const ts = ctx.chart.timeScale();
        const range = ts.getVisibleLogicalRange();
        const last = ctx.candleData().length - 1;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const c0 = ts.logicalToCoordinate(0);
          const c1 = ts.logicalToCoordinate(1);
          const half = (c0 !== null && c1 !== null ? c1 - c0 : 6) / 2;
          for (const run of runs()) {
            const to = Math.min(run.toBar, last);
            if (run.fromBar > last || (range && (to < range.from - 1 || run.fromBar > range.to + 1))) continue;
            const xa = ts.logicalToCoordinate(run.fromBar);
            const xb = ts.logicalToCoordinate(to);
            if (xa === null || xb === null) continue;
            const x0 = Math.round(xa - half);
            const w = Math.max(1, Math.round(xb + half) - x0);
            context.fillStyle = resolveColor(toneFill(run.tone));
            context.fillRect(x0, 0, w, mediaSize.height);
            if (withRibbon) {
              context.fillStyle = resolveColor(toneColor(run.tone));
              context.fillRect(x0, mediaSize.height - RIBBON_PX, w, RIBBON_PX);
            }
          }
        });
      },
    };
    const view = { zOrder: () => 'bottom', renderer: () => renderer };
    return {
      attached(param) { requestUpdate = param.requestUpdate; },
      detached() { requestUpdate = null; },
      paneViews: () => [view],
      updateAllViews() {},
      refresh() { requestUpdate?.(); },
    };
  }

  function detachFromPanes() {
    for (const { pane, prim } of attachedPanes) {
      try { pane.detachPrimitive(prim); } catch { /* the pane is gone */ }
    }
    attachedPanes = [];
  }

  function onPanes(panes) {
    detachFromPanes();
    attachedPanes = panes.map((pane, i) => {
      const prim = makePrimitive(i === PRICE_PANE);
      pane.attachPrimitive(prim);
      return { pane, prim };
    });
  }

  function stop() {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    detachFromPanes();
  }

  return {
    attach(c) {
      ctx = c;
    },
    update(d) {
      data = d;
      if (!ctx) return;
      stop();
      if (runs().length > 0) unsubscribe = ctx.subscribePanes(onPanes);
    },
    applyTheme() {
      attachedPanes.forEach(({ prim }) => prim.refresh());
    },
    tooltipRows(barIndex) {
      const candle = ctx?.candleData()[barIndex];
      if (!candle) return [];
      const row = intervalAtBar(data?.intervals, barIndex, { timeframe: data?.timeframe, slope: data?.slopeAt?.(candle.time) });
      if (!row) return [];
      const { tone, ...rest } = row;
      return [{ ...rest, color: tone && toneColor(tone) }];
    },
    detach() {
      stop();
      ctx = null;
    },
  };
}
