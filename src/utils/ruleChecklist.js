// src/utils/ruleChecklist.js
//
// Constructed chart layers, Part 2 (screener architect_constructed_chart_layers_v2 §P2.5 / §P2.6):
// the rule checklist of the hovered bar - per constructed strategy, per rule and per condition:
// PASS / FAIL / not evaluated (with the reason), the values compared and the level-event details.
//
// chartDataDTO.ruleChecklist carries statuses run-length encoded (`runs: [[startBar, "P"|"F"|"N",
// reason?], ...]`, a run lasts to the next start) and never repeats a value: a side points at a rule
// series (`{series}`, `{series, base}` for a tolerance threshold), the candle (`{barField, overrides?}`)
// or a constant (`{const}`, with `tolerancePct` the compared value is const × (1 + tol / 100)).

import { RATE_TEXTS } from '../api/editorTexts';
import { barIndexMapOf, barTimesOf, rulePricesOf } from './ruleSeries';

export const RUN_STATUS = Object.freeze({ P: 'PASS', F: 'FAIL', N: 'NOT_EVALUATED' });
const STATUS_WORD = Object.freeze({ P: 'pass', F: 'fail', N: 'not evaluated' });
const STATUS_MARK = Object.freeze({ P: '✓', F: '✗', N: '–' });
const BAR_FIELD = Object.freeze({ OPEN: 'open', HIGH: 'high', LOW: 'low', CLOSE: 'close', VOLUME: 'volume' });

/**
 * The run covering `bar` (the last run starting at or before it).
 * @param {Array<[number, string, string?]>} runs
 * @param {number} bar
 * @returns {{code: 'P'|'F'|'N', reason: string|null}|null} null before the first run / no runs
 */
export const runAt = (runs, bar) => {
  if (!Array.isArray(runs) || runs.length === 0 || !Number.isInteger(bar) || bar < 0) return null;
  let lo = 0;
  let hi = runs.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (runs[mid][0] <= bar) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (found < 0) return null;
  const [, code, reason] = runs[found];
  return { code, reason: reason || null };
};

/**
 * Lookup model of a result's checklist (null when the result has none).
 * @param {Object|null} chartDataDTO
 * @param {Array|null} [alignPrices] - the price list bar indices refer to (preview: PreviewDTO.prices)
 */
export const buildChecklistModel = (chartDataDTO, alignPrices = null) => {
  const strategies = chartDataDTO?.ruleChecklist;
  if (!Array.isArray(strategies) || strategies.length === 0) return null;
  const prices = rulePricesOf(chartDataDTO, alignPrices);
  const seriesById = new Map();
  const slopeIds = new Set();
  (chartDataDTO.ruleSeries || []).forEach((s) => { if (s?.id && Array.isArray(s.values)) seriesById.set(s.id, s.values); });
  (chartDataDTO.ruleSeries || []).forEach((s) => { if (s?.unit === 'PP_PER_DAY') slopeIds.add(s.id); });
  // interest rates: the day whose value a bar lacks, per series
  const missingDays = new Map((chartDataDTO.ruleSeries || []).filter((s) => s?.id && Array.isArray(s.missingDates))
    .map((s) => [s.id, new Map(s.missingDates)]));
  return { strategies, prices, barIndexByMs: barIndexMapOf(barTimesOf(prices)), seriesById, slopeIds, missingDays, overrides: new WeakMap() };
};

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const overridesOf = (model, side) => {
  let map = model.overrides.get(side);
  if (!map) {
    map = new Map((side.overrides || []).filter((o) => Array.isArray(o)).map(([bar, v]) => [bar, v]));
    model.overrides.set(side, map);
  }
  return map;
};

/**
 * The value a condition side compared on `bar`.
 * @returns {{value: number|null, base?: number|null, hidden?: boolean}|null} null = no side
 */
export const sideValue = (side, bar, model, tolerancePct = null) => {
  if (!side || typeof side !== 'object') return null;
  if (side.hidden) return { value: null, hidden: true };
  if (typeof side.series === 'string') {
    const value = finite(model.seriesById.get(side.series)?.[bar]);
    if (typeof side.base === 'string') return { value, base: finite(model.seriesById.get(side.base)?.[bar]) };
    return model.slopeIds?.has(side.series) ? { value, slope: true } : { value };
  }
  if (typeof side.barField === 'string') {
    const over = overridesOf(model, side);
    if (over.has(bar)) return { value: finite(over.get(bar)) };
    const field = BAR_FIELD[side.barField.toUpperCase()] || side.barField.toLowerCase();
    return { value: finite(model.prices[bar]?.[field]) };
  }
  if (Object.prototype.hasOwnProperty.call(side, 'const')) {
    const c = finite(side.const);
    if (c !== null && Number.isFinite(tolerancePct) && tolerancePct !== 0) {
      return { value: c * (1 + tolerancePct / 100), base: c };
    }
    return { value: c };
  }
  return null;
};

/** A slope in percentage points per day: +0.0096. */
export const formatSlope = (v) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(v).toFixed(4)}`;

/** A compared value in a tooltip: 412.30 / 0.220 / 12 / 1,234,567. */
export const formatRuleValue = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  if (a >= 100000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (Number.isInteger(v)) return String(v);
  return a >= 1 ? v.toFixed(2) : v.toFixed(3);
};

/** What moved a comparison's right value, for "(before ... )"; undefined without a margin (= tolerance). */
export const movedBy = (hasMargin, tolerancePct) => {
  if (!hasMargin) return undefined;
  return tolerancePct ? 'tolerance and margin' : 'margin';
};

const sideText = (sv, moved = 'tolerance') => {
  if (!sv) return null;
  if (sv.hidden) return 'value hidden (chart limit)';
  const main = sv.slope && sv.value !== null ? formatSlope(sv.value) : formatRuleValue(sv.value);
  return sv.base !== undefined && sv.base !== null ? `${main} (before ${moved} ${formatRuleValue(sv.base)})` : main;
};

/** "412.30 vs 401.80" / "0.220" / null when the condition compares no value (EXISTS, level event). */
export const valuesText = (left, right, moved) => {
  const l = sideText(left);
  const r = sideText(right, moved);
  if (l && r) return `${l} vs ${r}`;
  return l || r || null;
};

const detailAt = (details, bar) => {
  if (!Array.isArray(details)) return null;
  const hit = details.find((d) => Array.isArray(d) && d[0] === bar);
  return hit ? hit[1] : null;
};

// A signal carries no strategy key, only its type and the "R<n> " comment prefix: with two
// constructed strategies that share a rule label, B's R1 signal would also match A's R1. A rule can
// only have fired on a bar where it passed, so a rule that did not pass is never marked fired.
const ruleFired = (rule, code, signals) => code === 'P' && (signals || []).some((s) => s?.type === rule.signalType
  && typeof s.comment === 'string' && s.comment.startsWith(`${rule.rule} `));

/**
 * The checklist of the bar at `ms`.
 * @param {Object|null} model - buildChecklistModel
 * @param {number} ms - bar time
 * @param {Array} [signals] - the signals on that bar (marks the rule that fired)
 * @returns {Array<{strategyKey, strategyName, channelWidthText, rules: Array}>} [] when the bar is not in the result
 */
export const checklistAt = (model, ms, signals = []) => {
  if (!model) return [];
  const bar = model.barIndexByMs.get(ms);
  if (bar === undefined) return [];
  return model.strategies.map((s) => {
    const reasonText = (code) => (code ? (s.reasonTexts?.[code] || code.toLowerCase().replace(/_/g, ' ')) : null);
    // "US 2Y yield not loaded for 2026-12-23": with the day when a side of one of the conditions knows it
    const reasonOf = (code, conditions) => {
      const day = code === 'RATE_MISSING' ? conditions.flatMap((c) => [c.left, c.right])
        .map((side) => model.missingDays?.get(side?.series)?.get(bar)).find(Boolean) : null;
      return day ? RATE_TEXTS.missing(day) : reasonText(code);
    };
    const rules = (s.rules || []).map((r) => {
      const run = runAt(r.runs, bar);
      const conditions = (r.conditions || []).map((c) => {
        const crun = runAt(c.runs, bar);
        const left = sideValue(c.left, bar, model);
        const right = sideValue(c.right, bar, model, c.tolerancePct);
        const text = Number.isInteger(c.within) && c.within > 0 && !/within/i.test(c.text || '')
          ? `${c.text} (within ${c.within} bars)` : (c.text || `condition ${c.index + 1}`);
        return {
          index: c.index,
          text,
          fromFilter: c.fromFilter || null,
          code: crun?.code || null,
          reason: reasonOf(crun?.reason, [c]),
          // a margin moves the right value too: "401.80 (before margin 398.10)"
          values: valuesText(left, right, movedBy(!!c.margin, c.tolerancePct)),
          // a side without a value (outside a position, warm-up): the reason says why, not "–"
          missing: [left, right].some((sv) => sv && !sv.hidden && sv.value === null),
          detail: crun?.code === 'P' ? detailAt(c.details, bar) : null,
        };
      });
      return {
        rule: r.rule,
        label: r.label || r.rule,
        signalType: r.signalType,
        code: run?.code || null,
        reason: reasonOf(run?.reason, r.conditions || []),
        fired: ruleFired(r, run?.code, signals),
        provisional: Number.isInteger(r.provisionalFrom) && bar >= r.provisionalFrom,
        conditions,
      };
    });
    return {
      strategyKey: s.strategyKey,
      strategyName: s.strategyName || s.strategyKey,
      // "Min channel width 10 %: narrower channels are skipped." - the number this run used
      channelWidthText: s.channelWidthText || null,
      rules,
    };
  });
};

/** Mark of a status code: ✓ pass, ✗ fail, – not evaluated. */
export const statusMark = (code) => STATUS_MARK[code] || '?';
/** Word of a status code: pass / fail / not evaluated. */
export const statusWord = (code) => STATUS_WORD[code] || 'no status';

/** One condition line: "✓ Close is above SMA 50: 412.30 vs 401.80" / "– …: not evaluated: warming up". */
export const conditionLine = (c) => {
  const parts = [`${statusMark(c.code)} ${c.text}`];
  const tail = [];
  if (c.code === 'N') tail.push(`not evaluated${c.reason ? `: ${c.reason}` : ''}`);
  else if (c.reason) tail.push(c.reason);
  if (c.values && !(c.missing && (c.code === 'N' || c.reason))) tail.push(c.values);
  if (c.detail) tail.push(c.detail);
  return tail.length > 0 ? `${parts[0]}: ${tail.join(' · ')}` : parts[0];
};

/** One rule head: "R1 Buy: pass · fired" / "R2 Sell: fail (not in a position)". */
export const ruleHead = (r) => {
  let text = `${r.label}: ${statusWord(r.code)}`;
  if (r.reason) text += ` (${r.reason})`;
  if (r.fired) text += ' · fired';
  if (r.provisional) text += ' · bar not closed yet';
  return text;
};

/** A rule in one line, for a tooltip without room for its conditions: "R1 Buy: fail · 3 of 4 ✓". */
export const ruleSummary = (r) => {
  const total = r.conditions.length;
  if (total === 0 || r.code !== 'F') return ruleHead(r);
  return `${ruleHead(r)} · ${r.conditions.filter((c) => c.code === 'P').length} of ${total} ✓`;
};

/**
 * True when the result should carry a checklist but does not: a constructed strategy in the config
 * and no ruleChecklist - a stored result computed before rule values existed. The chart then shows
 * "Re-run to see the values the rules read".
 */
export const ruleChecklistMissing = (results, config) => {
  const chart = results?.chartDataDTO;
  if (!chart || !Array.isArray(chart.prices) || chart.prices.length === 0) return false;
  if (Array.isArray(chart.ruleChecklist) && chart.ruleChecklist.length > 0) return false;
  const keys = Object.keys(config?.strategyNameToParams || {});
  return keys.some((k) => k.startsWith('Constructed:'));
};
