// src/utils/ruleSeries.js
//
// Constructed chart layers, Part 2 (screener architect_constructed_chart_layers_v2 §P2.5 / §P2.8):
// the values the rules of a constructed strategy compared, per bar ("rule series",
// chartDataDTO.ruleSeries). Pure helpers: the series become picker / chart entries of kind 'rule'
// (indicatorSeries.js buildSeriesList), drawn on the price pane (pane "PRICE") or on one sub-pane
// per pane key ("PERCENT:RSI", "RATIO:CHANNEL_POSITION", ...).
//
// Contract: `values[i]` belongs to bar i of the price list the result is indexed by
// (chartDataDTO.prices; the constructor preview: PreviewDTO.prices). Points carry the bar time
// (`ms`) and the bar index (`bar`), so a chart whose own candles differ still places them by date.

import { parseExchangeTs } from './dates';

export const RULE_KIND = 'rule';
export const PRICE_PANE = 'PRICE';
/** Pane key of the legacy indicator pane (chartDataDTO.indicators). */
export const LEGACY_PANE = 'legacy';
/** At most this many sub-panes are drawn; the rest are listed in a "+N panes hidden" note. */
export const MAX_SUB_PANES = 4;

const RULE_GROUP_PREFIX = 'rules:';
/** Picker group of the rule series of one strategy. */
export const ruleGroupId = (strategyKey) => `${RULE_GROUP_PREFIX}${strategyKey}`;
export const isRuleGroup = (group) => typeof group === 'string' && group.startsWith(RULE_GROUP_PREFIX);

/** True for a series drawn on the price pane: a legacy price overlay or a rule series of pane PRICE. */
export const isPricePaneSeries = (series) => series?.kind === 'price'
  || (series?.kind === RULE_KIND && (series.pane || PRICE_PANE) === PRICE_PANE);

/** Pane key of a sub-pane series (null for price-pane series). */
export const subPaneKeyOf = (series) => {
  if (!series || isPricePaneSeries(series)) return null;
  return series.kind === RULE_KIND ? series.pane : LEGACY_PANE;
};

const finiteOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Bar time (ms) per bar of a price list. */
export const barTimesOf = (prices) => (Array.isArray(prices) ? prices : [])
  .map((p) => parseExchangeTs(p?.date).getTime());

/** Map bar time (ms) -> bar index. */
export const barIndexMapOf = (times) => {
  const map = new Map();
  (times || []).forEach((ms, i) => { if (Number.isFinite(ms)) map.set(ms, i); });
  return map;
};

/** strategyKey -> rule ("R1") -> rule label ("R1 Buy"), from chartDataDTO.ruleChecklist. */
export const ruleLabelsOf = (checklist) => {
  const out = new Map();
  (Array.isArray(checklist) ? checklist : []).forEach((s) => {
    const byRule = new Map();
    (s?.rules || []).forEach((r) => { if (r?.rule) byRule.set(r.rule, r.label || r.rule); });
    out.set(s?.strategyKey, byRule);
  });
  return out;
};

/** The price list rule bar indices refer to: `alignPrices` when given, else the result's own. */
export const rulePricesOf = (chartDataDTO, alignPrices) => (Array.isArray(alignPrices) && alignPrices.length > 0
  ? alignPrices : (chartDataDTO?.prices || []));

/**
 * The picker / chart entries of a result's rule series (without colour - buildSeriesList assigns it).
 * @param {Object|null} chartDataDTO
 * @param {Array|null} [alignPrices] - the price list the bar indices refer to (preview: PreviewDTO.prices)
 * @returns {Array<Object>} entries of kind 'rule', in payload order (rule order)
 */
export const buildRuleSeriesEntries = (chartDataDTO, alignPrices = null) => {
  const list = chartDataDTO?.ruleSeries;
  if (!Array.isArray(list) || list.length === 0) return [];
  const times = barTimesOf(rulePricesOf(chartDataDTO, alignPrices));
  const barIndexByMs = barIndexMapOf(times);
  const ruleLabels = ruleLabelsOf(chartDataDTO.ruleChecklist);
  return list.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.values)).map((s) => {
    const n = Math.min(s.values.length, times.length);
    const values = new Array(n);
    const points = new Array(n);
    for (let i = 0; i < n; i++) {
      values[i] = finiteOrNull(s.values[i]);
      points[i] = { ms: times[i], bar: i, value: values[i] };
    }
    const rules = [];
    (s.uses || []).forEach((u) => { if (u?.rule && !rules.includes(u.rule)) rules.push(u.rule); });
    const firstRule = rules[0] || null;
    const labelsOfStrategy = ruleLabels.get(s.strategyKey);
    return {
      id: `${RULE_KIND}:${s.id}`,
      name: s.id,
      kind: RULE_KIND,
      pane: s.pane || PRICE_PANE,
      label: s.label || s.codeLabel || s.id,
      codeLabel: s.codeLabel || '',
      unit: s.unit || null,
      timeFrame: s.timeFrame || null,
      strategyKey: s.strategyKey || '',
      strategyName: s.strategyName || s.strategyKey || '',
      rule: firstRule,
      ruleLabel: (firstRule && labelsOfStrategy?.get(firstRule)) || firstRule || '',
      alsoRules: rules.slice(1),
      stepped: s.step === true,
      dashed: false,
      defaultHidden: s.defaultOn === false,
      group: ruleGroupId(s.strategyKey || ''),
      partialPeriod: s.partialPeriod || null,
      asOfPreviousPeriod: s.asOfPreviousPeriod === true,
      priceIndicatorKey: s.priceIndicatorKey || null,
      provisionalFrom: Number.isInteger(s.provisionalFrom) ? s.provisionalFrom : null,
      segmentStarts: new Set((s.segmentStarts || []).filter(Number.isInteger)),
      references: (s.references || []).filter((r) => r && Number.isFinite(r.value)),
      values,
      points,
      barIndexByMs,
    };
  });
};

/** The value of a rule entry on the bar at `ms` (null = none). */
export const ruleValueAtMs = (entry, ms) => {
  const bar = entry?.barIndexByMs?.get(ms);
  return bar === undefined ? null : (entry.values[bar] ?? null);
};

/** True when the bar at `ms` is in the entry's dashed tail (read from a period not closed yet). */
export const isProvisionalAtMs = (entry, ms) => {
  if (!Number.isInteger(entry?.provisionalFrom)) return false;
  const bar = entry.barIndexByMs?.get(ms);
  return bar !== undefined && bar >= entry.provisionalFrom;
};

const PANE_UNIT_WORDS = Object.freeze({
  PERCENT: '%', BARS: 'bars', VOLUME: 'volume', PRICE_RANGE: 'price range', ATR_MULTIPLE: '× ATR',
});

/**
 * The sub-panes of the visible series: one per pane key, in first-appearance order (rule order),
 * the legacy indicator pane first. At most MAX_SUB_PANES are shown, the rest are hidden.
 * A legacy series without any value (legacyHasData false) gets no pane: the legacy pane is only
 * drawn when one of its series has something to draw, never as an empty "no data" block.
 * @param {Array} visibleSeries
 * @param {number} [max]
 * @param {(series: Object) => boolean} [legacyHasData] - default: every legacy series counts
 * @returns {{shown: Array<{key, title, series}>, hidden: Array<{key, title, series}>}}
 */
export const buildSubPanes = (visibleSeries, max = MAX_SUB_PANES, legacyHasData = null) => {
  const byKey = new Map();
  (visibleSeries || []).forEach((s) => {
    const key = subPaneKeyOf(s);
    if (!key) return;
    if (key === LEGACY_PANE && legacyHasData && !legacyHasData(s)) return;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(s);
  });
  const keys = Array.from(byKey.keys());
  keys.sort((a, b) => (a === LEGACY_PANE ? -1 : b === LEGACY_PANE ? 1 : 0));
  const panes = keys.map((key) => ({ key, title: paneTitle(key, byKey.get(key)), series: byKey.get(key) }));
  return { shown: panes.slice(0, max), hidden: panes.slice(max) };
};

/** Title of a sub-pane: "Indicator Chart" (legacy), else the labels of its series and the unit. */
export const paneTitle = (key, series) => {
  if (key === LEGACY_PANE) return 'Indicator Chart';
  const labels = [];
  (series || []).forEach((s) => { const l = s.label || s.name; if (l && !labels.includes(l)) labels.push(l); });
  const unit = PANE_UNIT_WORDS[String(key).split(':')[0]];
  const text = labels.join(' · ');
  return unit && !/\(.*\)$/.test(text) ? `${text} (${unit})` : text;
};

/**
 * y of a reference line on a pane, or the pane edge it is pinned to when it is outside the
 * visible value range (references never widen the axis, design §P2.3).
 * @returns {{y: number, edge: null|'top'|'bottom'}|null}
 */
export const referencePlacement = (value, minMax, height) => {
  const min = minMax?.min;
  const max = minMax?.max;
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return null;
  const y = height - ((value - min) / (max - min)) * height;
  if (y < 0) return { y: 0, edge: 'top' };
  if (y > height) return { y: height, edge: 'bottom' };
  return { y, edge: null };
};

/** Min / max of a pane's values with 10 % padding; a flat series gets a small band around it. */
export const paneValueRange = (values) => {
  let min = Infinity;
  let max = -Infinity;
  (values || []).forEach((v) => {
    if (typeof v === 'number' && Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; }
  });
  if (!Number.isFinite(min)) return null;
  if (max - min < 1e-12) {
    const pad = Math.abs(min) > 1e-9 ? Math.abs(min) * 0.05 : 1;
    return { min: min - pad, max: max + pad };
  }
  const pad = (max - min) * 0.1;
  return { min: min - pad, max: max + pad };
};
