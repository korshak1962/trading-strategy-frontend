// src/api/constructedApi.js
//
// Strategy constructor (screener logs/agents/architect.md "Конструктор стратегий" §4.7): CRUD of
// constructed strategies (versioned, soft delete), their references, the attempt counter (usage)
// and the preview without merge. Relative `/api/strategy/constructed/*` through the Vite proxy.
//
// Wire shapes are adapted in ONE place (toRuleRequest / fromConstructedDTO / normalizePreview
// below) so a naming difference to the backend is a one-line change. Errors: see httpClient.js.
//
// A constructed strategy is referenced from every existing endpoint (submitStrategies, optimize-*,
// screening-jobs, signal-charts, cases, watches) by the request key `Constructed:<id>@<version>`
// (strategyNameToParams key) - see components/strategyConstructor/constructedFormat.js.
//
// Stage 3a (screener logs/agents/architect.md "этап 3a"): operands with `tf: 'RUN'` (= the run's
// TF), axes `$Name` with linked thresholds (`axes[]` of the definition, `links` of a rule
// condition), templates (`/templates`, `/templates/{id}/create`) and `meta.indicators[]`.
//
// Stage 4a (screener logs/agents/architect.md "этап 4a", §1 K1 / K8, §6): channel conditions in a
// rule - `{type: 'CHANNEL_METRIC', tf: RUN|DAY|WEEK, level: 0..2, metric, min?, max?, channel:
// {coveragePct, minBars, minWidthPct, minAgeBars}}` evaluated in semantics B (causal: the channel
// tree after bar t−1, replayed from the ticker's first stored DAY bar). Their bounds link to CONST
// axes through the threshold suffixes `min` / `max`; `meta.channel` lists metrics, levels, TFs and
// the detector defaults / ranges.
//
// Stage 4b (screener logs/agents/architect_constructor_stage4b.md, backend_dev_stage4b.md "API
// contract"): the Levels indicator and the sequence bricks, constructed strategies only -
//   condition `{type: 'LEVEL_EVENT', tf: 'RUN', event, strength?, levels: LevelsSpec}`,
//   condition `{type: 'WITHIN', tf: 'RUN', bars, of: <one market condition>}`,
//   operand `{kind: 'LEVEL', tf: 'RUN', offset, output, levels}`,
//   operands `{kind: AT_LAST|MAX_SINCE|MIN_SINCE, tf: 'RUN', offset: 0, x, a, lag?}` / `{kind: 'BARS_SINCE', a}`.
// Thresholds are paths (`strength`, `bars`, `of.strength`, `[P.]levels.<field>`, `P.x.n`), linked
// to axes like the stage 3a suffixes; get / set by path below; at most
// `meta.maxAxes` (16) axes; template options (`{takeProfit, regime}`) on create.
//
// Stage 4c-1 (screener logs/agents/architect.md §2.7, backend_dev.md): position operands, LONG only,
// constructed rules only - `{kind: AT_ENTRY, tf: 'RUN', offset: 0, x}`, `{kind: MAX_SINCE_ENTRY |
// MIN_SINCE_ENTRY, tf: 'RUN', offset: 0, lag, x}` (existing OperandDTO fields). X is a market operand:
// a bar field, an indicator, LEVEL or a brick. Links inside X: `P.x.n`, `P.x.levels.*` (and a brick X's
// `P.x.x.n`, `P.x.x.levels.*`, `P.x.a.levels.*`); `lag` is never an axis. `meta.position`, the Levels
// outputs OPEN_STOP / OPEN_LINE, `positionDependent` on the DTOs (summary, version, preview).
//
// R5 v2 F1 (screener logs/agents/architect_r5_migration_v2.md §6, backend_dev_r5_v2.md "/meta for the
// frontend"): the position operand of form LEVELS `{kind: STICKY_SINCE_ENTRY, tf: 'RUN', offset: 0,
// levels}` - the Levels sticky-support exit line of the open long; no X, no lag, no output, its own
// Levels spec. Links on it: `P.levels.<field>` (as a LEVEL side), never `P.x.*`.
//
// Stage 4c-2b (screener logs/agents/architect_constructor_stage4c2b_v1.md §1 / §2): a rule may LINK a
// screener filter - `rules[].filterLinks [{filterId, version, name}]` (absent when empty) and, on each
// of that filter's snapshot conditions, `conditions[].fromFilter: <filterId>` (absent on own ones).
// The snapshot is ordinary rule conditions (no axis links); the editor shows them read-only, grouped.
// `POST /filter-conditions {filterId, version?, mode: LINK|COPY}` (pure) gives the conditions of a
// filter version for both modes (the single converter: touches skipped, yield limit → slope on COPY);
// the strategy DTO carries the derived `filterLinkStatus[]`, the list summary `filterLinkUpdates`.

import { timeframeCodes } from './timeframes';
import { COMPACT_CHART_QUERY, decodePreview } from './compactChart';
import { intervalsQuery } from '../utils/intervals';
import { apiRequest, readJson, jsonBody, enc } from './httpClient';
import { warningEntries } from '../utils/warningItems';
import { CMW_ATR_UNIT, CMW_PCT_UNIT, CMW_UNITS, cmwUnitFallback } from '../components/strategyConstructor/channelMinWidthUnits';
import { CONFIRM_FALLBACK, confirmPairOf, normalizeChannelConfirmMeta, rememberConfirmMeta } from '../components/strategyConstructor/channelConfirmUnits';
import { normalizeUnpackNumbers } from '../components/strategyConstructor/unpackNumbers';
import { conditionSpecs, hasIndicatorNumbers, rememberIndicatorTree, strategyNumbersOf } from '../components/strategyConstructor/indicatorParams';
import { toIndicatorParamsDTO } from '../components/strategyConstructor/strategyNumbers';
import { channelConfirmOnLoad, normalizeUnpackConfirm, toChannelConfirmDTO } from '../components/strategyConstructor/channelConfirm';
import {
  channelMinWidthOnLoad, normalizeUnpackMinWidth, toChannelMinWidthDTO,
} from '../components/strategyConstructor/channelMinWidth';
import { isMultiple, withMultipleForms } from '../utils/margin';
import { toConditionDTO, fromConditionDTO, toOperand, fromOperand } from './screenerApi';
import { channelReadsOf } from '../utils/channelOperand'; // read at call time only (the two modules import each other)
import {
  DEFAULT_INDICATORS, normalizeIndicator, numberParamNames, hasLength, setIndicatorCatalog, setLevelOutputUnits,
  LEVEL_KIND, ANCHORED_KINDS, BRICK_OPERAND_KINDS, isStagedOperand, isBrickOperand,
  POSITION_KINDS, POSITION_WINDOW_KINDS, POSITION_LEVELS_KINDS, isPositionOperand, isPositionLevelsOperand,
  TRAIL_ATR_KIND, isTrailAtrOperand,
} from './indicatorCatalog';
import {
  LEVEL_EVENT_TEXTS, LEVEL_OUTPUT_TEXTS, LEVELS_PARAM_TEXTS, LEVELS_FIXED_TEXTS, LEVELS_HELP, LEVELS_GROUPS,
  BRICK_TEXTS, BRICKS_HELP, POSITION_TEXTS, POSITION_HELP, CHANNEL_METRIC_TEXTS, CHANNEL_HELP,
  helpOf, helpMap, normalizeOperandHelp, normalizeSignalTypeHelp, normalizeAxisHelp, setEditorHelp,
} from './editorTexts';

export {
  LEVEL_KIND, ANCHORED_KINDS, BRICK_OPERAND_KINDS, isStagedOperand, isBrickOperand,
  POSITION_KINDS, POSITION_WINDOW_KINDS, POSITION_LEVELS_KINDS, isPositionOperand, isPositionLevelsOperand,
  TRAIL_ATR_KIND, isTrailAtrOperand,
};

export { DEFAULT_INDICATORS };

const API_BASE_URL = '/api/strategy/constructed';

// ---- static contract (fallbacks when /meta is absent or partial) ----

/** Rule signal types (BA Q4); LongBlock from stage 2. No ShortBlock. */
export const SIGNAL_TYPES = Object.freeze(['LongOpen', 'LongClose', 'LongBlock', 'ShortOpen', 'ShortClose']);
/** The operand TF "the TF the strategy runs on" (stage 3a, E3). Constructed strategies only. */
export const RUN_TF = 'RUN';
/** Axis kinds (architect §3.1) and the threshold suffix each kind may be linked to (§3.2). */
export const AXIS_KINDS = Object.freeze(['LENGTH', 'TOLERANCE', 'CONST']);
export const LINK_SUFFIX_KIND = Object.freeze({
  'left.n': 'LENGTH',
  'right.n': 'LENGTH',
  tolerancePct: 'TOLERANCE',
  'right.const': 'CONST',
  // stage 4a: the bounds of a channel condition (R<r>.C<c>.min / .max)
  min: 'CONST',
  max: 'CONST',
  // the margin of a comparison: its multiple k and the length of its indicator
  'margin.k': 'CONST',
  'margin.n': 'LENGTH',
});
/** Fallback of meta.maxAxes (stage 4b: 16, was 10). */
export const MAX_AXES = 16;
/**
 * Axis constraints (stage 3b-2, architect F12): `{left: '$TiltSell', op: 'LE', right: '$TiltBuy'}`,
 * two different axes of one kind; at most MAX_CONSTRAINTS (ConstructedDefinitionValidator).
 */
export const CONSTRAINT_OPS = Object.freeze(['LE', 'LT', 'GE', 'GT']);
export const CONSTRAINT_OP_SYMBOL = Object.freeze({ LE: '≤', LT: '<', GE: '≥', GT: '>' });
export const MAX_CONSTRAINTS = 5;
export const MAX_LINK_TERMS = 2;
export const STATE_RULE_FIRE_RATE = 0.2;   // Q11: a LongOpen / ShortOpen rule firing on > 20 % of bars
export const MIN_TRADES_PER_THRESHOLD = 10; // Q11: trades per threshold in sweep
export const MAX_RULES = 20;
export const MAX_CONDITIONS = 10;

// Editor UX Stage A: a fallback list item gets its plain-English `label` / `tooltip` (and the other
// text keys of its texts entry, e.g. `inMenu`) from editorTexts.js. Stage B3: the meta `hint` key
// is retired (the backend drops it, `tooltip` carries the text): the fallback lists have none and
// the normalizers never read one.
function withTexts(texts, list) {
  return list.map((x) => {
    const t = texts[x.name] || {};
    return { ...x, ...t, label: t.label || x.label || x.name, tooltip: t.tooltip || '' };
  });
}

// ---- channel conditions (stage 4a, architect §1 K1, §2.2, §3.2) ----

export const CHANNEL_LEVELS = Object.freeze([0, 1, 2]);
/** Semantics-B metrics (TOUCHES_* are not in B yet). `unit` = backend ValueUnit. */
export const CHANNEL_METRICS = Object.freeze(withTexts(CHANNEL_METRIC_TEXTS, [
  { name: 'POSITION', label: 'Position', unit: 'RATIO' },
  { name: 'SLOPE_PCT_YEAR', label: 'Slope %/year', unit: 'PERCENT' },
  { name: 'WIDTH_PCT', label: 'Width %', unit: 'PERCENT' },
  { name: 'WIDTH', label: 'Width (price)', unit: 'PRICE_RANGE' },
  { name: 'AGE_BARS', label: 'Age (bars)', unit: 'BARS' },
  { name: 'EXISTS', label: 'Exists', unit: 'RATIO' },
]));
/** Detector parameters of a channel condition (architect K1: written in full in every version). */
export const CHANNEL_DEFAULTS = Object.freeze({ coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 });
/** Ranges as FilterValidator checks them: coveragePct (0.5, 1], minBars [2, 1000], minWidthPct [0, 1), minAgeBars [0, 500]. */
export const CHANNEL_RANGES = Object.freeze({
  coveragePct: { min: 0.5, max: 1, minExclusive: true },
  minBars: { min: 2, max: 1000, integer: true },
  minWidthPct: { min: 0, max: 1, maxExclusive: true },
  minAgeBars: { min: 0, max: 500, integer: true },
});
export const CHANNEL_KEYS = Object.freeze(['coveragePct', 'minBars', 'minWidthPct', 'minAgeBars']);

export const DEFAULT_CHANNEL_META = Object.freeze({
  metrics: CHANNEL_METRICS,
  levels: CHANNEL_LEVELS,
  defaults: CHANNEL_DEFAULTS,
  ranges: CHANNEL_RANGES,
  help: helpMap(null, CHANNEL_HELP),
});

// ---- Levels and sequence bricks (stage 4b) ----

/**
 * The linkable (numeric) LevelsSpec fields (architect §2.3), in the backend's order. Re-arm round
 * (architect_constructor_stage4b_rearm.md §3 + owner's edit): `takeProfitStrength` (0 = none; read
 * only with `rearm`). No `regimeSmaLength`: the regime filter stays a separate rule condition.
 */
export const LEVEL_FIELDS = Object.freeze(['minStrength', 'breakBuffer', 'touchTolerance', 'maxRetestBars', 'maxDwellBars',
  'confirmMode', 'runawayAtr', 'baseMinBars', 'maxBaseBars', 'stopBuffer', 'upgradeStrength', 'upgradeMinTouches',
  'takeProfitStrength']);
/** Fixed in stage 4b (shown, never edited or linked). */
export const LEVELS_FIXED = Object.freeze({ warmupBars: 60, atrLength: 14 });
/** Every numeric field of the canonical LevelsSpec (15; plus the bool `rearm`). */
export const LEVELS_KEYS = Object.freeze([...LEVEL_FIELDS, 'warmupBars', 'atrLength']);
/** Re-arm after the Levels pass's own (solo, virtual) stop / support break: a structural switch, never an axis. */
export const LEVELS_REARM_DEFAULT = true;
/** Fields the Levels pass reads only with `rearm` (its virtual position). */
export const LEVELS_REARM_FIELDS = Object.freeze(['stopBuffer', 'upgradeStrength', 'upgradeMinTouches', 'takeProfitStrength']);
export const LEVELS_REARM_HINT = 'Re-arm after stop / support break (the Levels re-arm behaviour): Levels replays its own solo '
  + 'virtual position (entry on each confirmation while flat, exit on its stop / support break / take-profit) and '
  + 're-arms the zone after a stop or a support break. The replay follows that solo position, not your '
  + 'strategy\'s trades (stage 4c). Off = a zone confirms once, as before.';
/** The bool `rearm` of a spec (a bool, 'true' / 'false' or 1 / 0), else the fallback. */
export const rearmOf = (spec, fallback = LEVELS_REARM_DEFAULT) => {
  const v = spec?.rearm;
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1 || v === '1') return true;
  if (v === 'false' || v === 0 || v === '0') return false;
  return fallback !== false;
};
export const STRENGTH_MAX = 50;
export const WITHIN_BARS_MAX = 250;
export const LAG_MAX = 10;
/** Events that take a strength threshold (SUPPORT_BREAK / RESISTANCE_REACHED). */
export const STRENGTH_EVENTS = Object.freeze(['SUPPORT_BREAK', 'RESISTANCE_REACHED']);

const lp = (name, defaultValue, min, max, minInclusive, integer, inPass) => ({
  name, defaultValue, min, max, minInclusive, integer, inPass,
});
/**
 * Editor UX Stage A: a Levels param's plain-English `plainLabel` (the meta `label`; the code-style
 * `levelsFieldLabel` stays for captions and new axis names), `tooltip`, `group` and `choices`.
 */
function paramTexts(x, f = {}) {
  const t = LEVELS_PARAM_TEXTS[x.name] || {};
  return {
    plainLabel: (typeof x.label === 'string' && x.label) || f.plainLabel || t.label || x.name,
    tooltip: (typeof x.tooltip === 'string' && x.tooltip) || f.tooltip || t.tooltip || '',
    group: (typeof x.group === 'string' && LEVELS_GROUPS.includes(x.group) && x.group) || f.group || t.group || null,
    choices: normalizeChoices(x.choices) || f.choices || t.choices || null,
  };
}
function normalizeChoices(list) {
  if (!Array.isArray(list) || !list.length) return null;
  const out = list.filter((c) => c && Number.isFinite(Number(c.value)))
    .map((c) => ({ value: Number(c.value), label: typeof c.label === 'string' && c.label ? c.label : String(c.value) }));
  return out.length ? out : null;
}
function withParamTexts(list) {
  return list.map((p) => ({ ...p, ...paramTexts(p) }));
}
/** Fallback of meta.levels.params (backend ConstructedLevelsMeta). */
export const LEVELS_PARAMS = Object.freeze(withParamTexts([
  lp('minStrength', 3, 0, 50, false, false, true),
  lp('breakBuffer', 0.5, 0, 5, true, false, true),
  lp('touchTolerance', 0.25, 0, 5, true, false, true),
  lp('maxRetestBars', 15, 1, 500, true, true, true),
  lp('maxDwellBars', 3, 1, 500, true, true, true),
  lp('confirmMode', 0, 0, 1, true, true, true),
  lp('runawayAtr', 1, 0, 10, true, false, true),
  lp('baseMinBars', 5, 0, 500, true, true, true),
  lp('maxBaseBars', 120, 1, 1000, true, true, true),
  lp('stopBuffer', 0.5, 0, 5, true, false, false),
  lp('upgradeStrength', 3, 0, 50, false, false, false),
  lp('upgradeMinTouches', 2, 1, 20, true, true, false),
  lp('takeProfitStrength', 0, 0, 50, true, false, false),
]));
export const LEVELS_DEFAULTS = Object.freeze({
  ...Object.fromEntries(LEVELS_PARAMS.map((p) => [p.name, p.defaultValue])),
  ...LEVELS_FIXED,
  rearm: LEVELS_REARM_DEFAULT,
});
export const LEVEL_EVENTS = Object.freeze(withTexts(LEVEL_EVENT_TEXTS, [
  { name: 'BREAKOUT_UP', needsStrength: false },
  { name: 'CONFIRMED_RETEST', needsStrength: false },
  { name: 'CONFIRMED_RUNAWAY', needsStrength: false },
  { name: 'CONFIRMED_BASE', needsStrength: false },
  { name: 'CONFIRMED_ANY', needsStrength: false },
  { name: 'FAILED', needsStrength: false },
  { name: 'BROKEN_DOWN', needsStrength: false },
  { name: 'SUPPORT_BREAK', needsStrength: true },
  { name: 'RESISTANCE_REACHED', needsStrength: true },
]).map((e) => ({ ...e, inMenu: e.inMenu !== false })));
export const LEVEL_OUTPUTS = Object.freeze(withTexts(LEVEL_OUTPUT_TEXTS, [
  { name: 'IN_ZONE', unit: 'RATIO' },
  { name: 'SETUP_STOP', unit: 'PRICE' },
  { name: 'SETUP_ZONE_LINE', unit: 'PRICE' },
  { name: 'SUPPORT_LINE', unit: 'PRICE' },
  { name: 'DIST_SUPPORT_ATR', unit: 'ATR_MULTIPLE' },
  { name: 'DIST_RESISTANCE_ATR', unit: 'ATR_MULTIPLE' },
  // stage 4c-1: the lines of a long opened at this close (read them as AT_ENTRY(LEVEL OPEN_*))
  { name: 'OPEN_STOP', unit: 'PRICE' },
  { name: 'OPEN_LINE', unit: 'PRICE' },
]));
/** Editor UX Stage A: the fixed fields with their plain-English texts (meta.levels.fixedParams). */
export const LEVELS_FIXED_PARAMS = Object.freeze(Object.entries(LEVELS_FIXED).map(([name, value]) => ({
  name, value, label: LEVELS_FIXED_TEXTS[name]?.label || name, tooltip: LEVELS_FIXED_TEXTS[name]?.tooltip || '',
})));
export const DEFAULT_LEVELS_META = Object.freeze({
  events: LEVEL_EVENTS,
  outputs: LEVEL_OUTPUTS,
  params: LEVELS_PARAMS,
  fixed: LEVELS_FIXED,
  defaults: LEVELS_DEFAULTS,
  strengthMax: STRENGTH_MAX,
  rearmHint: LEVELS_REARM_HINT,
  fixedParams: LEVELS_FIXED_PARAMS,
  help: helpMap(null, LEVELS_HELP),
});
export const BRICK_KINDS = Object.freeze(withTexts(BRICK_TEXTS, [
  { name: 'WITHIN', form: 'CONDITION', hasX: false, hasLag: false, unit: null },
  { name: 'BARS_SINCE', form: 'OPERAND', hasX: false, hasLag: false, unit: 'BARS' },
  { name: 'AT_LAST', form: 'OPERAND', hasX: true, hasLag: false, unit: null },
  { name: 'MAX_SINCE', form: 'OPERAND', hasX: true, hasLag: true, unit: null },
  { name: 'MIN_SINCE', form: 'OPERAND', hasX: true, hasLag: true, unit: null },
]));
export const DEFAULT_BRICKS_META = Object.freeze({
  kinds: BRICK_KINDS, kMax: WITHIN_BARS_MAX, lagMax: LAG_MAX, help: helpMap(null, BRICKS_HELP),
});

// ---- position operands (stage 4c-1) ----

/** Fallback of meta.position.kinds (backend ConstructedStrategyServiceImpl.positionMeta). */
export const POSITION_KIND_META = Object.freeze(withTexts(POSITION_TEXTS, [
  { name: 'AT_ENTRY', form: 'AT_ENTRY' },
  { name: 'MAX_SINCE_ENTRY', form: 'WINDOW' },
  { name: 'MIN_SINCE_ENTRY', form: 'WINDOW' },
  // R5 v2 F1: form LEVELS - no X / lag, its own `levels`
  { name: 'STICKY_SINCE_ENTRY', form: 'LEVELS' },
  // Helper access P1 S0: the trailing ATR stop - X CLOSE / HIGH, k, n, atrTf
  { name: TRAIL_ATR_KIND, form: 'TRAIL_ATR' },
]));
export const POSITION_REFUSED_IN = Object.freeze(['ShortClose']);
/**
 * Fallback of meta.position.trailAtr (backend PositionMetaDTO.TrailAtr): X, the multiple k (editor default 2.0),
 * the ATR length n (never an axis), the ATR timeframe (never an axis) and the default `$TrailK` axis
 * (CONST, step 0.5, bounds 0.5..5; created only while the stop is the strategy's only exit).
 */
export const TRAIL_ATR_META = Object.freeze({
  x: Object.freeze(['CLOSE', 'HIGH']), xDefault: 'CLOSE',
  k: Object.freeze({ min: 0.5, max: 5, step: 0.1, defaultValue: 2 }),
  n: Object.freeze({ min: 2, max: 100, step: 1, defaultValue: 14 }),
  // every timeframe, asked when read: not known yet when this module loads
  get atrTf() { return timeframeCodes(); }, atrTfDefault: 'DAY',
  axis: Object.freeze({ name: '$TrailK', kind: 'CONST', min: 0.5, max: 1.5, step: 0.5, lo: 0.5, hi: 5, note: 'trailing stop multiple' }),
});
export const DEFAULT_POSITION_META = Object.freeze({
  kinds: POSITION_KIND_META, lagMax: LAG_MAX, side: 'LONG',
  refusedInRules: POSITION_REFUSED_IN, help: helpMap(null, POSITION_HELP), trailAtr: TRAIL_ATR_META,
});

const rangeOr = (r, f) => (r && typeof r === 'object' ? {
  min: finiteOr(r.min, f.min), max: finiteOr(r.max, f.max), step: finiteOr(r.step, f.step),
  defaultValue: finiteOr(r.defaultValue, f.defaultValue),
} : f);
const listOr = (l, f) => (Array.isArray(l) && l.length ? l.filter((x) => typeof x === 'string') : [...f]);

/** meta.position.trailAtr merged over TRAIL_ATR_META. */
export const normalizeTrailAtrMeta = (t) => {
  const f = TRAIL_ATR_META;
  if (!t || typeof t !== 'object') return f;
  const a = t.axis && typeof t.axis === 'object' ? t.axis : {};
  return {
    x: listOr(t.x, f.x),
    xDefault: typeof t.xDefault === 'string' && t.xDefault ? t.xDefault : f.xDefault,
    k: rangeOr(t.k, f.k),
    n: rangeOr(t.n, f.n),
    atrTf: listOr(t.atrTf, f.atrTf),
    atrTfDefault: typeof t.atrTfDefault === 'string' && t.atrTfDefault ? t.atrTfDefault : f.atrTfDefault,
    axis: {
      name: typeof a.name === 'string' && a.name ? a.name : f.axis.name,
      kind: typeof a.kind === 'string' && a.kind ? a.kind : f.axis.kind,
      min: finiteOr(a.min, f.axis.min), max: finiteOr(a.max, f.axis.max), step: finiteOr(a.step, f.axis.step),
      lo: finiteOr(a.lo, f.axis.lo), hi: finiteOr(a.hi, f.axis.hi),
      note: typeof a.note === 'string' && a.note ? a.note : f.axis.note,
    },
  };
};

/** meta.position (PositionMetaDTO) merged over the fallbacks. */
export const normalizePositionMeta = (m) => {
  if (!m || typeof m !== 'object') return DEFAULT_POSITION_META;
  const kinds = mergeByName(m.kinds, POSITION_KIND_META, (k, f) => ({
    name: k.name, form: k.form || f.form || 'AT_ENTRY', ...helpOf(k, f),
  })).filter((k) => POSITION_KINDS.includes(k.name));
  return {
    kinds: kinds.length ? kinds : [...POSITION_KIND_META],
    lagMax: finiteOr(m.lagMax, LAG_MAX),
    side: typeof m.side === 'string' && m.side ? m.side : 'LONG',
    refusedInRules: Array.isArray(m.refusedInRules) ? m.refusedInRules.filter((x) => typeof x === 'string') : [...POSITION_REFUSED_IN],
    help: helpMap(m.help, POSITION_HELP),
    trailAtr: normalizeTrailAtrMeta(m.trailAtr),
  };
};

/** A meta list of `{name, …}` (or names) merged item by item over the fallback list. */
const mergeByName = (list, fallback, map) => (Array.isArray(list) && list.length
  ? list.map((x) => (typeof x === 'string' ? { name: x } : x)).filter((x) => x && x.name)
    .map((x) => map(x, fallback.find((f) => f.name === x.name) || {}))
  : [...fallback]);

/** meta.levels (LevelsMetaDTO) merged over the fallbacks. */
export const normalizeLevelsMeta = (m) => {
  if (!m || typeof m !== 'object') return DEFAULT_LEVELS_META;
  const events = mergeByName(m.events, LEVEL_EVENTS, (x, f) => ({
    name: x.name,
    needsStrength: typeof x.needsStrength === 'boolean' ? x.needsStrength : STRENGTH_EVENTS.includes(x.name),
    ...helpOf(x, f),
    // an old backend sends no flag: every event but BROKEN_DOWN is in the menu (architect §3.2)
    inMenu: typeof x.inMenu === 'boolean' ? x.inMenu : x.name !== 'BROKEN_DOWN',
  }));
  const outputs = mergeByName(m.outputs, LEVEL_OUTPUTS, (x, f) => ({
    name: x.name, unit: x.unit || f.unit || null, ...helpOf(x, f),
  }));
  const params = mergeByName(m.params, LEVELS_PARAMS, (x, f) => ({
    name: x.name,
    defaultValue: finiteOr(x.defaultValue ?? x.default, f.defaultValue),
    min: finiteOr(x.min, f.min),
    max: finiteOr(x.max, f.max),
    minInclusive: typeof x.minInclusive === 'boolean' ? x.minInclusive : f.minInclusive !== false,
    integer: typeof x.integer === 'boolean' ? x.integer : !!f.integer,
    inPass: typeof x.inPass === 'boolean' ? x.inPass : !!f.inPass,
    ...paramTexts(x, f),
  })).filter((x) => LEVEL_FIELDS.includes(x.name));
  // a backend without a field (takeProfitStrength before the re-arm round) keeps the fallback entry
  if (params.length) LEVELS_PARAMS.filter((f) => !params.some((x) => x.name === f.name)).forEach((f) => params.push({ ...f }));
  const fixed = { ...LEVELS_FIXED };
  Object.keys(fixed).forEach((k) => { fixed[k] = finiteOr(m.fixed?.[k], fixed[k]); });
  const defaults = { ...LEVELS_DEFAULTS, ...fixed };
  params.forEach((p) => { defaults[p.name] = p.defaultValue; });
  LEVELS_KEYS.forEach((k) => { defaults[k] = finiteOr(m.defaults?.[k], defaults[k]); });
  // re-arm round: the bool default from meta.levels.defaults.rearm, a `rearm` param entry, or `rearmDefault`
  const rearmParam = Array.isArray(m.params) ? m.params.find((x) => x && x.name === 'rearm') : null;
  const rearmRaw = m.defaults?.rearm ?? rearmParam?.defaultValue ?? rearmParam?.default ?? m.rearmDefault;
  defaults.rearm = rearmRaw == null ? LEVELS_REARM_DEFAULT : rearmOf({ rearm: rearmRaw });
  const rearmHint = (typeof m.rearmHint === 'string' && m.rearmHint) || (typeof rearmParam?.tooltip === 'string' && rearmParam.tooltip)
    || LEVELS_REARM_HINT;
  return {
    events: events.length ? events : [...LEVEL_EVENTS],
    outputs: outputs.length ? outputs : [...LEVEL_OUTPUTS],
    params: params.length ? params : [...LEVELS_PARAMS],
    fixed,
    defaults,
    strengthMax: finiteOr(m.strengthMax, STRENGTH_MAX),
    rearmHint,
    fixedParams: Object.keys(fixed).map((name) => {
      const x = Array.isArray(m.fixedParams) ? m.fixedParams.find((p) => p && p.name === name) : null;
      const f = LEVELS_FIXED_PARAMS.find((p) => p.name === name) || {};
      return { name, value: finiteOr(x?.value, fixed[name]), ...helpOf(x || { name }, f) };
    }),
    // the Re-arm checkbox caption: the live `rearm` param label (no help key on the backend)
    help: helpMap({ ...(m.help && typeof m.help === 'object' ? m.help : {}), rearmLabel: rearmParam?.label }, LEVELS_HELP),
  };
};

/** meta.bricks (BricksMetaDTO) merged over the fallbacks. */
export const normalizeBricksMeta = (m) => {
  if (!m || typeof m !== 'object') return DEFAULT_BRICKS_META;
  const kinds = mergeByName(m.kinds, BRICK_KINDS, (k, f) => ({
    name: k.name,
    form: k.form || f.form || 'OPERAND',
    hasX: typeof k.hasX === 'boolean' ? k.hasX : !!f.hasX,
    hasLag: typeof k.hasLag === 'boolean' ? k.hasLag : !!f.hasLag,
    unit: k.unit ?? f.unit ?? null,
    ...helpOf(k, f),
  }));
  return {
    kinds: kinds.length ? kinds : [...BRICK_KINDS],
    kMax: finiteOr(m.kMax, WITHIN_BARS_MAX),
    lagMax: finiteOr(m.lagMax, LAG_MAX),
    help: helpMap(m.help, BRICKS_HELP),
  };
};

export const DEFAULT_META = Object.freeze({
  signalTypes: SIGNAL_TYPES,
  stateRuleFireRate: STATE_RULE_FIRE_RATE,
  minTradesPerThreshold: MIN_TRADES_PER_THRESHOLD,
  maxRules: MAX_RULES,
  maxConditions: MAX_CONDITIONS,
  indicators: DEFAULT_INDICATORS,
  channel: DEFAULT_CHANNEL_META,
  levels: DEFAULT_LEVELS_META,
  bricks: DEFAULT_BRICKS_META,
  position: DEFAULT_POSITION_META,
  maxAxes: MAX_AXES,
  channelMinWidth: Object.freeze({ units: [...CMW_UNITS], pct: CMW_PCT_UNIT, atr: CMW_ATR_UNIT, maxGridValues: 40, ownTimeframes: [] }),
  channelConfirm: CONFIRM_FALLBACK,
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const finiteOr = (v, fallback) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);

/**
 * ChannelMetaDTO.Range `{min, max, minInclusive, maxInclusive, integer}` → `{min, max,
 * minExclusive, maxExclusive, integer}`; a missing flag keeps the fallback's.
 */
const normalizeRange = (r, fallback) => {
  if (!r || typeof r !== 'object') return fallback;
  return {
    min: finiteOr(r.min, fallback.min),
    max: finiteOr(r.max, fallback.max),
    minExclusive: typeof r.minInclusive === 'boolean' ? !r.minInclusive : !!fallback.minExclusive,
    maxExclusive: typeof r.maxInclusive === 'boolean' ? !r.maxInclusive : !!fallback.maxExclusive,
    integer: typeof r.integer === 'boolean' ? r.integer : !!fallback.integer,
  };
};

/**
 * `meta.channel` (ConstructedMetaDTO.channel, stage 4a): `{metrics: [{name, unit, label, tooltip}],
 * levels, defaults, ranges}` merged over the static fallbacks. A metric
 * keeps the fallback's label / tooltip when the backend sends none (a `hint` is ignored, Stage B3);
 * TOUCHES_* are never offered (not in B).
 */
export const normalizeChannelMeta = (m) => {
  if (!m || typeof m !== 'object') return DEFAULT_CHANNEL_META;
  const known = new Map(CHANNEL_METRICS.map((x) => [x.name, x]));
  const metrics = Array.isArray(m.metrics) && m.metrics.length
    ? m.metrics.map((x) => {
      const name = typeof x === 'string' ? x : x?.name;
      if (!name || /^TOUCHES_/.test(name)) return null;
      const base = known.get(name) || { name, label: name, unit: null, tooltip: '' };
      return {
        ...base, unit: x?.unit || base.unit, label: x?.label || base.label, tooltip: x?.tooltip || base.tooltip || '',
      };
    }).filter(Boolean)
    : [...CHANNEL_METRICS];
  const defaults = { ...CHANNEL_DEFAULTS };
  CHANNEL_KEYS.forEach((k) => { defaults[k] = finiteOr(m.defaults?.[k], defaults[k]); });
  const ranges = Object.fromEntries(CHANNEL_KEYS.map((k) => [k, normalizeRange(m.ranges?.[k], CHANNEL_RANGES[k])]));
  return {
    metrics: metrics.length ? metrics : [...CHANNEL_METRICS],
    levels: Array.isArray(m.levels) && m.levels.length ? m.levels.map(Number).filter((l) => Number.isInteger(l)) : [...CHANNEL_LEVELS],
    defaults,
    ranges,
    help: helpMap(m.help, CHANNEL_HELP),
  };
};

/**
 * `meta.channelMinWidth` (architect_channel_min_width_v1 §9 item 10): `{units: [{unit, label, min, max, maxExclusive,
 * step, start}], maxGridValues}` → the same plus `pct` / `atr` (the unit, or null when the server does not offer it).
 * A known unit falls back to the static description field by field. No meta at all → both units (stage 2); a meta
 * that lists only % (an older backend) → % only, so the editor shows no unit select.
 * `ownTimeframes: ["HOUR", ...]` - the timeframes the server takes an own number for, in a strategy and as a parameter
 * `channelMinWidth.<timeframe>.pct|atr` of a run; [] when it does not say (ownTimeframesOf, useOwnWidthTimeframes).
 */
export const normalizeChannelMinWidthMeta = (m) => {
  const listed = (Array.isArray(m?.units) ? m.units : []).filter((u) => u && typeof u.unit === 'string').map((u) => {
    const base = u.unit === CMW_PCT_UNIT.unit || u.unit === CMW_ATR_UNIT.unit ? cmwUnitFallback(u.unit) : {};
    return {
      unit: u.unit,
      label: typeof u.label === 'string' && u.label ? u.label : base.label || u.unit,
      min: finiteOr(u.min, base.min ?? 0),
      // × ATR has no upper limit: null or absent stays "none"
      max: finiteOr(u.max, base.max === undefined ? 100 : base.max),
      maxExclusive: typeof u.maxExclusive === 'boolean' ? u.maxExclusive : !!base.maxExclusive,
      step: finiteOr(u.step, base.step ?? 1),
      start: finiteOr(u.start, base.start ?? 5),
    };
  });
  const units = listed.length ? listed : [...CMW_UNITS];
  return {
    units,
    pct: units.find((u) => u.unit === CMW_PCT_UNIT.unit) || CMW_PCT_UNIT,
    atr: units.find((u) => u.unit === CMW_ATR_UNIT.unit) || null,
    maxGridValues: isNum(m?.maxGridValues) ? m.maxGridValues : 40,
    ownTimeframes: Array.isArray(m?.ownTimeframes) ? m.ownTimeframes.filter((tf) => typeof tf === 'string' && tf) : [],
  };
};

/** /meta (partial or absent) merged over the static fallbacks. */
export const normalizeMeta = (m) => ({
  signalTypes: Array.isArray(m?.signalTypes) && m.signalTypes.length
    ? m.signalTypes.filter((t) => SIGNAL_TYPES.includes(t)) : [...SIGNAL_TYPES],
  stateRuleFireRate: isNum(m?.stateRuleFireRate) ? m.stateRuleFireRate : STATE_RULE_FIRE_RATE,
  minTradesPerThreshold: isNum(m?.minTradesPerThreshold) ? m.minTradesPerThreshold : MIN_TRADES_PER_THRESHOLD,
  maxRules: isNum(m?.maxRules) ? m.maxRules : MAX_RULES,
  maxConditions: isNum(m?.maxConditions) ? m.maxConditions : MAX_CONDITIONS,
  indicators: Array.isArray(m?.indicators) && m.indicators.length
    ? m.indicators.map(normalizeIndicator).filter(Boolean) : [...DEFAULT_INDICATORS],
  channel: normalizeChannelMeta(m?.channel),
  levels: normalizeLevelsMeta(m?.levels),
  bricks: normalizeBricksMeta(m?.bricks),
  position: normalizePositionMeta(m?.position),
  maxAxes: isNum(m?.maxAxes) && m.maxAxes > 0 ? m.maxAxes : MAX_AXES,
  // editor UX Stage A (new keys only; an old backend → the fallbacks of editorTexts.js)
  operandHelp: normalizeOperandHelp(m?.operandHelp),
  signalTypeHelp: normalizeSignalTypeHelp(m?.signalTypeHelp),
  axisHelp: normalizeAxisHelp(m?.axisHelp),
  channelMinWidth: normalizeChannelMinWidthMeta(m?.channelMinWidth),
  // Confirm bars / Confirm width: {start, legacy, minBars, minWidthAtr, ...}; null on a server without the setting
  channelConfirm: normalizeChannelConfirmMeta(m?.channelConfirm),
});

// ---- adapters ----

// ---- axes and links (stage 3a, architect §3.1) ----
//
// Axis (wire and editor): `{name: '$Gap', kind: LENGTH|TOLERANCE|CONST, value, min, max, step,
// lo?, hi?, note?}`. Link (wire): `links: {'right.n': {terms: [{sign: 1, axis: '$MaLength'}]}}`;
// in the editor a link is the terms array `[{sign: 1|-1, axis}]`. Both fields are left out of a
// definition without axes (NON_EMPTY on the backend), so a stage 0-2 strategy round-trips as is.

const numOr = (v, fallback = null) => (v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Number(v));

const toAxisDTO = (a) => {
  const out = {
    name: (a.name || '').trim(),
    kind: a.kind,
    value: numOr(a.value),
    min: numOr(a.min, numOr(a.value)),
    max: numOr(a.max, numOr(a.value)),
    step: numOr(a.step, a.kind === 'LENGTH' ? 1 : 0.5),
  };
  if (numOr(a.lo) != null) out.lo = numOr(a.lo);
  if (numOr(a.hi) != null) out.hi = numOr(a.hi);
  if (a.note) out.note = a.note;
  return out;
};

export const fromAxisDTO = (a) => ({
  name: a?.name || '',
  kind: AXIS_KINDS.includes(a?.kind) ? a.kind : 'LENGTH',
  value: a?.value ?? '',
  min: a?.min ?? a?.value ?? '',
  max: a?.max ?? a?.value ?? '',
  step: a?.step ?? (a?.kind === 'LENGTH' ? 1 : 0.5),
  lo: a?.lo ?? '',
  hi: a?.hi ?? '',
  note: a?.note || '',
});

// ---- axis constraints (stage 3b-2) ----
// Wire and editor: `{left, op, right}`. Left out of a definition without constraints (NON_EMPTY on
// the backend). PUT: a missing `constraints` keeps the stored ones, `[]` removes them - see
// toConstructedRequest.

/** Wire AxisConstraint → editor constraint (an unknown op is kept as is: the validator flags it). */
export const fromConstraintDTO = (c) => ({
  left: typeof c?.left === 'string' ? c.left : '',
  op: typeof c?.op === 'string' ? c.op : '',
  right: typeof c?.right === 'string' ? c.right : '',
});

const toConstraintDTO = (c) => ({ left: (c.left || '').trim(), op: c.op, right: (c.right || '').trim() });

/** Wire LinkExpr (`{terms}` or a bare terms array) → editor terms `[{sign, axis}]`, null when empty. */
const fromLinkExpr = (x) => {
  const terms = Array.isArray(x) ? x : Array.isArray(x?.terms) ? x.terms : [];
  const out = terms.filter((t) => t && typeof t.axis === 'string' && t.axis)
    .map((t) => ({ sign: Number(t.sign) < 0 ? -1 : 1, axis: t.axis }));
  return out.length ? out : null;
};

// ---- threshold paths (stage 4b, architect §4.2; backend StagedThresholds) ----

// stage 4c-1: a position operand's X adds one `x.` (`right.x.levels.*`, a brick X: `right.x.x.levels.*`, `right.x.a.levels.*`)
const LEVELS_PATH_RE = /^(?:(?:(?:left|right)(?:\.x)?(?:\.[xa])?|of)\.)?levels\.([A-Za-z]+)$/;
/** The X length paths: a brick's / position operand's X (`right.x.n`), a brick X of a position operand (`right.x.x.n`). */
const X_LENGTH_PATHS = Object.freeze(['left.x.n', 'right.x.n', 'left.x.x.n', 'right.x.x.n']);
/** The multiple of a trailing ATR stop (`P.k`, backend StagedThresholds.TRAIL_K): CONST, 0.5..5. */
export const TRAIL_K_PATHS = Object.freeze(['left.k', 'right.k']);

// The other fields of an operand: `left.<field>` of one of these is no decimal parameter
const OPERAND_FIELDS = Object.freeze(['kind', 'n', 'k', 'tf', 'offset', 'value', 'const', 'benchmark', 'mode', 'params',
  'level', 'channel', 'levels', 'output', 'lag', 'x', 'a', 'atrTf']);
const SIDE_PARAM_RE = /^((?:left|right)(?:\.x){0,2})\.([A-Za-z][A-Za-z0-9]*)$/;
/**
 * `left.position` → `{side: 'left', name: 'position'}`: a decimal parameter of a side (the descriptor's
 * `numberParams`, kept in the operand's `params`), or of a value X inside it (`right.x.position` → side `right.x`,
 * a brick X of a position operand `right.x.x.position`); null for any other suffix. By form only, so a link is read
 * before the metadata is there; pruneLinks then checks it against the operand.
 */
export const sideParamOf = (suffix) => {
  const m = SIDE_PARAM_RE.exec(typeof suffix === 'string' ? suffix : '');
  return m && !OPERAND_FIELDS.includes(m[2]) ? { side: m[1], name: m[2] } : null;
};

/**
 * The axis kind a threshold suffix links to, null for an unknown suffix: the stage 3a / 4a suffixes
 * (LINK_SUFFIX_KIND), `strength` / `bars` / `of.strength` / `[P.]levels.<field>` → CONST,
 * `left.x.n` / `right.x.n` (a brick's X length; 4c-1 also a position operand's X, `P.x.x.n` a brick X of one) → LENGTH.
 */
export const linkSuffixKind = (suffix) => {
  if (typeof suffix !== 'string') return null;
  if (LINK_SUFFIX_KIND[suffix]) return LINK_SUFFIX_KIND[suffix];
  if (suffix === 'strength' || suffix === 'bars' || suffix === 'of.strength') return 'CONST';
  if (X_LENGTH_PATHS.includes(suffix)) return 'LENGTH';
  if (TRAIL_K_PATHS.includes(suffix)) return 'CONST'; // the trailing stop's multiple (only-exit rule)
  if (sideParamOf(suffix)) return 'CONST';
  const m = LEVELS_PATH_RE.exec(suffix);
  return m && LEVEL_FIELDS.includes(m[1]) ? 'CONST' : null;
};

/** `right.const` → the operand's `value`; every other path segment is the editor object's key. */
const keyOf = (seg, last) => (seg === 'const' && last ? 'value' : seg);

/** The editor value at a threshold path (`right.x.levels.stopBuffer`, `of.strength`, `right.const`). */
export const getAtPath = (node, path) => {
  const parts = typeof path === 'string' ? path.split('.') : path;
  let n = node;
  for (let i = 0; i < parts.length; i += 1) {
    if (n == null || typeof n !== 'object') return undefined;
    n = n[keyOf(parts[i], i === parts.length - 1)];
  }
  return n;
};

/** A threshold suffix → its place in the editor's condition (`margin.n` = the length of `margin.of`, `left.position` = `left.params.position`). */
const placeOf = (suffix) => {
  if (suffix === 'margin.n') return 'margin.of.n';
  const p = sideParamOf(suffix);
  return p ? `${p.side}.params.${p.name}` : suffix;
};

/** A copy of `node` with `fn(old)` at `path`; unchanged when a node on the way is missing. */
export const updateAtPath = (node, path, fn) => {
  const parts = typeof path === 'string' ? path.split('.') : path;
  if (!node || typeof node !== 'object' || !parts.length) return node;
  const [h, ...rest] = parts;
  const key = keyOf(h, rest.length === 0);
  if (!rest.length) return { ...node, [key]: fn(node[key]) };
  if (!node[key] || typeof node[key] !== 'object') return node;
  return { ...node, [key]: updateAtPath(node[key], rest, fn) };
};

/** A stage 4b condition type (LEVEL_EVENT / WITHIN). */
export const isLevelEvent = (c) => c?.type === 'LEVEL_EVENT';
export const isWithin = (c) => c?.type === 'WITHIN';
export const eventNeedsStrength = (event) => STRENGTH_EVENTS.includes(event);

/**
 * Every Levels spec inside a condition: `[{prefix, linkable, path}]` in the order of the condition
 * (prefix `''`, `of.`, `left.`, `right.x.`, `right.a.`, …; its spec is at `prefix + 'levels'`).
 * `linkable` = the backend accepts links on its fields (StagedThresholds.paths): a LEVEL_EVENT at
 * the top or as WITHIN's anchor, a LEVEL side, a brick's LEVEL X and LEVEL_EVENT anchor - not a
 * Levels operand inside a nested comparison.
 */
export const levelsOccurrences = (condition) => {
  const out = [];
  const walkCond = (c, prefix, linkable) => {
    if (!c || typeof c !== 'object') return;
    if (isLevelEvent(c)) out.push({ prefix, linkable });
    else if (isWithin(c)) walkCond(c.of, `${prefix}of.`, linkable && isLevelEvent(c.of));
    else if (c.type === 'COMPARE') ['left', 'right'].forEach((s) => walkOp(c[s], `${prefix}${s}.`, linkable));
  };
  const walkOp = (o, prefix, linkable) => {
    if (!o) return;
    if (o.kind === LEVEL_KIND) out.push({ prefix, linkable });
    else if (ANCHORED_KINDS.includes(o.kind)) {
      walkOp(o.x, `${prefix}x.`, linkable);
      walkCond(o.a, `${prefix}a.`, linkable && isLevelEvent(o.a));
    } else if (o.kind === 'BARS_SINCE') walkCond(o.a, `${prefix}a.`, linkable && isLevelEvent(o.a));
    else if (POSITION_LEVELS_KINDS.includes(o.kind)) out.push({ prefix, linkable }); // R5 v2 F1: its own levels
    else if (POSITION_KINDS.includes(o.kind)) walkOp(o.x, `${prefix}x.`, linkable); // stage 4c-1
  };
  walkCond(condition, '', true);
  return out.map((x) => ({ ...x, path: `${x.prefix}levels` }));
};

/** true when the condition (or anything nested in it) is a stage 4b form: Levels or a brick. */
export const isStagedCondition = (c) => {
  if (!c) return false;
  if (isLevelEvent(c) || isWithin(c)) return true;
  return c.type === 'COMPARE' && (isStagedOperand(c.left) || isStagedOperand(c.right));
};

/** Wire `links` map → editor `{suffix: terms}` (only the known suffixes). */
export const fromLinksDTO = (links) => {
  const out = {};
  if (links && typeof links === 'object') {
    Object.entries(links).forEach(([suffix, x]) => {
      if (!linkSuffixKind(suffix)) return;
      const terms = fromLinkExpr(x);
      if (terms) out[suffix] = terms;
    });
  }
  return out;
};

const toLinksDTO = (links) => {
  const entries = Object.entries(links || {}).filter(([, terms]) => Array.isArray(terms) && terms.length);
  if (!entries.length) return null;
  return Object.fromEntries(entries.map(([suffix, terms]) => [suffix, {
    terms: terms.map((t) => ({ sign: t.sign < 0 ? -1 : 1, axis: t.axis })),
  }]));
};

/** Value of a link at the axes' defaults: `Σ sign · axis.value`; null when an axis is unknown / empty. */
export const linkValue = (terms, axes) => {
  if (!Array.isArray(terms) || !terms.length) return null;
  let sum = 0;
  for (const t of terms) {
    const a = (axes || []).find((x) => x.name === t.axis);
    const v = a ? Number(a.value) : NaN;
    if (!a || a.value === '' || a.value == null || !Number.isFinite(v)) return null;
    sum += (t.sign < 0 ? -1 : 1) * v;
  }
  return sum;
};

/**
 * A copy of the condition with the threshold `suffix` set to `v` (the literal a link writes, or the
 * value an unlinked threshold keeps). COMPARE: `tolerancePct`, `left.n`, `right.n`, `right.const`,
 * `margin.k`, `margin.n`, a side's or a value X's decimal parameter (`left.position`, `right.x.position`);
 * CHANNEL_METRIC (stage 4a): `min`, `max`. Any other suffix → the condition unchanged.
 */
export const setThreshold = (condition, suffix, v) => {
  if (!condition) return condition;
  if (condition.type === 'CHANNEL_METRIC') {
    return suffix === 'min' || suffix === 'max' ? { ...condition, [suffix]: v } : condition;
  }
  if (!isStagedCondition(condition)) {
    if (suffix === 'tolerancePct') return { ...condition, tolerancePct: v };
    if (suffix === 'left.n') return { ...condition, left: { ...condition.left, n: v } };
    if (suffix === 'right.n') return { ...condition, right: { ...condition.right, n: v } };
    if (suffix === 'right.const') return { ...condition, right: { ...condition.right, value: v } };
    if (suffix.startsWith('margin.') || sideParamOf(suffix)) return updateAtPath(condition, placeOf(suffix), () => v);
    return condition;
  }
  // stage 4b: any path of the condition (strength, bars, of.strength, [P.]levels.<f>, P.x.n, …)
  return linkSuffixKind(suffix) ? updateAtPath(condition, placeOf(suffix), () => v) : condition;
};

/** The literal of a threshold (the value a new axis starts from); NaN when it has none. */
export const thresholdLiteral = (condition, suffix) => {
  if (suffix === 'tolerancePct') return Number(condition?.tolerancePct) || 0;
  const v = getAtPath(condition, placeOf(suffix));
  return v === '' || v == null ? NaN : Number(v);
};

/**
 * The condition with every linked threshold replaced by its value at the axes' defaults. The
 * backend overwrites the literal the same way on save (§3.1), so the literal sent equals what the
 * preview / import will see. Unknown axis → the literal is kept.
 */
export const applyLinks = (condition, links, axes) => {
  if (!condition || !['COMPARE', 'CHANNEL_METRIC', 'LEVEL_EVENT', 'WITHIN'].includes(condition.type)
    || !links || !Object.keys(links).length) return condition;
  let c = condition;
  Object.entries(links).forEach(([suffix, terms]) => {
    const v = linkValue(terms, axes);
    if (v != null) c = setThreshold(c, suffix, v);
  });
  return c;
};

const hasBound = (v) => v !== '' && v != null && Number.isFinite(Number(v));

/**
 * The suffixes a condition can carry a link on (the length of a side whose kind has one - SMA,
 * ATR, RSI, … by the descriptor - a constant, the tolerance). A channel condition (stage 4a): the
 * bounds `min` / `max` it has - a cleared bound drops its link (pruneLinks).
 */
export const linkableSuffixes = (condition) => {
  if (condition?.type === 'CHANNEL_METRIC') return ['min', 'max'].filter((s) => hasBound(condition[s]));
  const levelPaths = () => levelsOccurrences(condition).filter((o) => o.linkable)
    .flatMap((o) => LEVEL_FIELDS.map((f) => `${o.prefix}levels.${f}`));
  // stage 4b: StagedThresholds.paths - the strength of a SUPPORT_BREAK / RESISTANCE_REACHED, the
  // bars of WITHIN (and its LEVEL_EVENT anchor's strength), every linkable Levels field, a brick X's length
  if (isLevelEvent(condition)) {
    return [...(eventNeedsStrength(condition.event) ? ['strength'] : []), ...levelPaths()];
  }
  if (isWithin(condition)) {
    const of = condition.of;
    return ['bars', ...(isLevelEvent(of) && eventNeedsStrength(of.event) ? ['of.strength'] : []), ...levelPaths()];
  }
  if (!condition || condition.type !== 'COMPARE') return [];
  const out = [];
  // the trailing stop's ATR length `n` is never an axis; its multiple `P.k` is (only-exit rule, checked per draft)
  if (!isTrailAtrOperand(condition.left) && hasLength(condition.left?.kind, condition.left?.n)) out.push('left.n');
  if (!isTrailAtrOperand(condition.right) && hasLength(condition.right?.kind, condition.right?.n)) out.push('right.n');
  ['left', 'right'].forEach((s) => { if (isTrailAtrOperand(condition[s])) out.push(`${s}.k`); });
  // "k × indicator": its 0 and its tolerance are not shown, so they carry no link
  const multiple = isMultiple(condition);
  if (condition.right?.kind === 'CONST' && !multiple) out.push('right.const');
  // Channel line: the position of a side itself (that of a value X below); never inside an event
  ['left', 'right'].forEach((s) => { if (!isStagedOperand(condition[s])) numberParamNames(condition[s]).forEach((name) => out.push(`${s}.${name}`)); });
  if (!multiple) out.push('tolerancePct');
  if (condition.margin) {
    out.push('margin.k');
    if (hasLength(condition.margin.of?.kind, condition.margin.of?.n)) out.push('margin.n');
  }
  ['left', 'right'].forEach((s) => {
    const side = condition[s];
    const x = side?.x;
    const xPaths = (o, p) => {
      if (!o || o.kind === LEVEL_KIND) return;
      if (hasLength(o.kind, o.n)) out.push(`${p}.n`);
      numberParamNames(o).forEach((name) => out.push(`${p}.${name}`)); // the position of a Channel line
    };
    if (ANCHORED_KINDS.includes(side?.kind) || POSITION_KINDS.includes(side?.kind)) xPaths(x, `${s}.x`);
    // stage 4c-1: a brick X of a position operand - its own X
    if (POSITION_KINDS.includes(side?.kind) && ANCHORED_KINDS.includes(x?.kind)) xPaths(x.x, `${s}.x.x`);
  });
  out.push(...levelPaths());
  return out;
};

/** Links of a condition without the ones its operands no longer have (e.g. the right side became CONST). */
export const pruneLinks = (condition, links) => {
  const allowed = new Set(linkableSuffixes(condition));
  return Object.fromEntries(Object.entries(links || {})
    .filter(([s, t]) => allowed.has(s) && Array.isArray(t) && t.length));
};

// ---- stage 4b wire shapes (nested `levels` / `of` / `x` / `a`) ----

/** Editor LevelsSpec → LevelsSpecDTO (all 15 numeric fields, a blank one as null = the default; `rearm` always explicit). */
const toLevelsDTO = (s) => ({
  ...Object.fromEntries(LEVELS_KEYS.map((k) => [k, numOr(s?.[k])])),
  rearm: rearmOf(s),
});

/**
 * LevelsSpecDTO (partial or absent) → the editor spec, every field filled from the defaults. A
 * stored spec without `rearm` (a pre-re-arm version) reads as the default (on, OR2).
 */
export const fromLevelsDTO = (s, defaults = LEVELS_DEFAULTS) => ({
  ...Object.fromEntries(LEVELS_KEYS.map((k) => [k, s?.[k] != null && s[k] !== '' ? s[k] : defaults[k]])),
  rearm: rearmOf(s, defaults.rearm),
});

/** Editor operand → OperandDTO, the stage 4b kinds included. */
const toAnyOperandDTO = (o) => {
  if (!o) return null;
  if (o.kind === LEVEL_KIND) {
    return { kind: LEVEL_KIND, tf: o.tf || RUN_TF, offset: Number(o.offset) || 0, output: o.output, levels: toLevelsDTO(o.levels) };
  }
  if (ANCHORED_KINDS.includes(o.kind)) {
    const out = { kind: o.kind, tf: o.tf || RUN_TF, offset: Number(o.offset) || 0, x: toAnyOperandDTO(o.x), a: toAnyConditionDTO(o.a) };
    if (o.kind !== 'AT_LAST') out.lag = numOr(o.lag, 0);
    return out;
  }
  if (o.kind === 'BARS_SINCE') {
    return { kind: o.kind, tf: o.tf || RUN_TF, offset: Number(o.offset) || 0, a: toAnyConditionDTO(o.a) };
  }
  if (POSITION_LEVELS_KINDS.includes(o.kind)) { // R5 v2 F1: no X / lag / output, its own levels
    return { kind: o.kind, tf: o.tf || RUN_TF, offset: Number(o.offset) || 0, levels: toLevelsDTO(o.levels) };
  }
  if (isTrailAtrOperand(o)) { // Helper access P1 S0: X CLOSE / HIGH, k, n, atrTf (always written in full)
    return {
      kind: o.kind, tf: o.tf || RUN_TF, offset: Number(o.offset) || 0, x: toAnyOperandDTO(o.x),
      k: numOr(o.k), n: numOr(o.n), atrTf: o.atrTf || TRAIL_ATR_META.atrTfDefault,
    };
  }
  if (POSITION_KINDS.includes(o.kind)) { // stage 4c-1: no anchor, `lag` only on the windows
    const out = { kind: o.kind, tf: o.tf || RUN_TF, offset: Number(o.offset) || 0, x: toAnyOperandDTO(o.x) };
    if (POSITION_WINDOW_KINDS.includes(o.kind)) out.lag = numOr(o.lag, 0);
    return out;
  }
  return toOperand(o);
};

/** Editor condition → FilterConditionDTO, LEVEL_EVENT / WITHIN / Levels and brick sides included. */
export const toAnyConditionDTO = (c) => {
  if (!c) return null;
  if (isLevelEvent(c)) {
    const out = { type: 'LEVEL_EVENT', tf: c.tf || RUN_TF, event: c.event };
    if (eventNeedsStrength(c.event)) out.strength = numOr(c.strength);
    out.levels = toLevelsDTO(c.levels);
    return out;
  }
  if (isWithin(c)) return { type: 'WITHIN', tf: c.tf || RUN_TF, bars: numOr(c.bars), of: toAnyConditionDTO(c.of) };
  const out = toConditionDTO(c);
  if (c.type === 'COMPARE') {
    if (isStagedOperand(c.left)) out.left = toAnyOperandDTO(c.left);
    if (isStagedOperand(c.right)) out.right = toAnyOperandDTO(c.right);
  }
  return out;
};

const isStagedKind = (k) => k === LEVEL_KIND || BRICK_OPERAND_KINDS.includes(k) || POSITION_KINDS.includes(k);

/** OperandDTO → editor operand, the stage 4b kinds included. */
const fromAnyOperandDTO = (o) => {
  if (!o) return null;
  if (!isStagedKind(o.kind)) return fromOperand(o);
  const base = { kind: o.kind, n: null, tf: o.tf || RUN_TF, offset: o.offset ?? 0, value: '' };
  if (o.kind === LEVEL_KIND) return { ...base, output: o.output || 'SUPPORT_LINE', levels: fromLevelsDTO(o.levels) };
  if (POSITION_LEVELS_KINDS.includes(o.kind)) return { ...base, levels: fromLevelsDTO(o.levels), lag: '' }; // R5 v2 F1
  if (isTrailAtrOperand(o)) { // an absent atrTf reads as DAY
    return {
      ...base, x: fromAnyOperandDTO(o.x), lag: '', k: o.k ?? '', n: o.n ?? TRAIL_ATR_META.n.defaultValue,
      atrTf: o.atrTf || TRAIL_ATR_META.atrTfDefault,
    };
  }
  if (POSITION_KINDS.includes(o.kind)) {
    return { ...base, x: fromAnyOperandDTO(o.x), lag: POSITION_WINDOW_KINDS.includes(o.kind) ? (o.lag ?? 0) : '' };
  }
  const out = { ...base, a: fromAnyConditionDTO(o.a) };
  if (ANCHORED_KINDS.includes(o.kind)) {
    out.x = fromAnyOperandDTO(o.x);
    out.lag = o.kind === 'AT_LAST' ? '' : (o.lag ?? 0);
  }
  return out;
};

/** FilterConditionDTO → editor condition, LEVEL_EVENT / WITHIN / Levels and brick sides included. */
export const fromAnyConditionDTO = (c) => {
  if (c?.type === 'LEVEL_EVENT') {
    return { type: 'LEVEL_EVENT', tf: c.tf || RUN_TF, event: c.event || 'CONFIRMED_ANY', strength: c.strength ?? '', levels: fromLevelsDTO(c.levels) };
  }
  if (c?.type === 'WITHIN') return { type: 'WITHIN', tf: c.tf || RUN_TF, bars: c.bars ?? '', of: fromAnyConditionDTO(c.of) };
  const out = fromConditionDTO(c);
  if (out.type === 'COMPARE') {
    if (isStagedKind(c?.left?.kind)) out.left = fromAnyOperandDTO(c.left);
    if (isStagedKind(c?.right?.kind)) out.right = fromAnyOperandDTO(c.right);
  }
  return out;
};

/**
 * Editor rule `{id, signalType, note, conditions: [{id, condition: editorCondition, links}]}` →
 * RuleDTO `{id?, signalType, note?, conditions: [{id?, condition: FilterConditionDTO, links?}]}`.
 * Ids are the rule's / condition's PERMANENT ids (threshold names R<id>.C<id>.* depend on them):
 * kept as they came from the backend, null for a new one (the backend assigns it). `axes` = the
 * draft's axes (linked literals are written at the axes' defaults).
 */
export const toRuleRequest = (rule, axes = []) => {
  const out = {
    id: rule.id ?? null,
    signalType: rule.signalType,
    note: rule.note ? rule.note : null,
    conditions: (rule.conditions || []).map((c) => {
      const linked = isLinkedCondition(c);
      const links = linked ? {} : pruneLinks(c.condition, c.links); // Q-C8: a linked condition has no axes
      const row = { id: c.id ?? null, condition: toAnyConditionDTO(applyLinks(c.condition, links, axes)) };
      const wire = toLinksDTO(links);
      if (wire) row.links = wire;
      if (linked) row.fromFilter = c.fromFilter; // stage 4c-2b
      return row;
    }),
  };
  const fl = toFilterLinksDTO(rule.filterLinks);
  if (fl) out.filterLinks = fl;
  return out;
};

/**
 * Editor draft → the definition `{rules[], axes?[], constraints?[]}` (axes / constraints only when
 * there are any; also the unsaved definition of a preview).
 */
export const toDefinitionRequest = (draft) => {
  const out = { rules: (draft.rules || []).map((r) => toRuleRequest(r, draft.axes || [])) };
  if ((draft.axes || []).length) out.axes = draft.axes.map(toAxisDTO);
  if ((draft.constraints || []).length) out.constraints = draft.constraints.map(toConstraintDTO);
  // one Min channel width per strategy (architect_channel_min_width_v1 §2): only while the strategy's own rules read
  // a channel and the setting decides; an older strategy (null) sends nothing, so it stays as it is
  const cmw = toChannelMinWidthDTO(draft.channelMinWidth, draft.rules, undefined, draft.axes || []);
  if (cmw) out.channelMinWidth = cmw;
  // Confirm bars / Confirm width: an older strategy (null) sends nothing, so it keeps its numbers
  const confirm = toChannelConfirmDTO(draft.channelConfirm, draft.rules, draft.axes || []);
  if (confirm) out.channelConfirm = confirm;
  // the strategy's indicator numbers: none = no field (the server then writes those all conditions share)
  const numbers = toIndicatorParamsDTO(draft.indicatorParams, draft.rules, draft.axes || []);
  if (numbers) out.indicatorParams = numbers;
  return out;
};

/**
 * Editor draft → ConstructedStrategyRequest `{name, note, rules[], axes?[], constraints?[]}`.
 * `saved` = the stored version open in the editor (PUT). The PUT semantics of the backend: a
 * missing `constraints` KEEPS the stored ones, so the full list is always sent when there is one,
 * and `[]` is sent only when the user removed every constraint of the stored version. The same for
 * `indicatorParams`: `{}` when the user cleared every stored number.
 */
export const toConstructedRequest = (draft, saved = null) => {
  const out = {
    name: (draft.name || '').trim(),
    note: draft.note ? draft.note : null,
    ...toDefinitionRequest(draft),
  };
  if (!out.constraints && draft.id != null && (saved?.constraints || []).length) out.constraints = [];
  // `{}` in the draft itself = the unpack answer cleared them: sent as it came
  const cleared = draft.indicatorParams && !strategyNumbersOf(draft.indicatorParams);
  if (!out.indicatorParams && (cleared || (draft.id != null && saved?.indicatorParams))) out.indicatorParams = {};
  return out;
};

/**
 * RuleDTO → editor rule. Stage 4c-2b: `filterLinks` (only when there are any) and `fromFilter` of a
 * condition (only on a linked one) are carried as they came.
 */
export const fromRuleDTO = (r) => {
  const out = {
    id: r?.id ?? null,
    signalType: SIGNAL_TYPES.includes(r?.signalType) ? r.signalType : 'LongOpen',
    note: r?.note || '',
    conditions: (Array.isArray(r?.conditions) ? r.conditions : []).map((c) => fromRuleConditionDTO(c)),
  };
  const links = fromFilterLinksDTO(r?.filterLinks);
  if (links.length) out.filterLinks = links;
  return out;
};

/**
 * The channel conditions of a rule (also inside an event) with the defaults for the detector settings they do not
 * have: a Helper draft comes as it was sent, and the server stores the same defaults (it also compares a linked
 * condition with its filter in that full form). Complete settings are not touched. `condition` is a fresh copy.
 */
const fillChannelSettings = (condition) => {
  channelReadsOf(condition).filter((x) => x.isCondition).forEach(({ at }) => {
    const missing = CHANNEL_KEYS.filter((k) => at.channel?.[k] == null || at.channel[k] === '');
    if (!missing.length) return;
    at.channel = { ...CHANNEL_DEFAULTS, ...at.channel, ...Object.fromEntries(missing.map((k) => [k, CHANNEL_DEFAULTS[k]])) };
  });
  return condition;
};

/** RuleConditionDTO `{id, condition, links?, fromFilter?}` (or a bare FilterConditionDTO) → editor row. */
export const fromRuleConditionDTO = (c) => {
  const links = fromLinksDTO(c?.links);
  const ff = filterIdOf(c?.fromFilter);
  // RuleConditionDTO {id, condition, links?}; a bare FilterConditionDTO is accepted too
  const condition = fromAnyConditionDTO(c?.condition ?? c);
  const row = {
    id: c?.id ?? null,
    condition: withMultipleForms(fillChannelSettings(condition), links),
    links,
  };
  if (ff != null) {
    row.fromFilter = ff;
    row.links = {};
  }
  return row;
};

// ---- filter links (stage 4c-2b) ----

/** A positive integer id, else null. */
const filterIdOf = (v) => {
  const x = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  return Number.isInteger(x) && x > 0 ? x : null;
};

/** An editor rule condition taken from a linked filter (its snapshot). */
export const isLinkedCondition = (c) => c?.fromFilter != null;

/** FilterLinkDTO `{filterId, version, name}` → the same, checked (an entry without id / version is dropped). */
export const fromFilterLinkDTO = (l) => {
  const filterId = filterIdOf(l?.filterId);
  const version = Number.isInteger(l?.version) && l.version > 0 ? l.version : null;
  if (filterId == null || version == null) return null;
  return { filterId, version, name: typeof l?.name === 'string' ? l.name : '' };
};

const fromFilterLinksDTO = (list) => (Array.isArray(list) ? list.map(fromFilterLinkDTO).filter(Boolean) : []);

const toFilterLinksDTO = (list) => {
  const out = (Array.isArray(list) ? list : []).filter((l) => l && l.filterId != null)
    .map((l) => ({ filterId: l.filterId, version: l.version, name: l.name || '' }));
  return out.length ? out : null;
};

/** The link states of architect §2.2 (derived by the backend at every read, never stored). */
export const FILTER_LINK_STATUS = Object.freeze({
  CURRENT: 'CURRENT', NEWER: 'NEWER', NEWER_UNREADABLE: 'NEWER_UNREADABLE', DELETED: 'DELETED',
  VERSION_MISSING: 'VERSION_MISSING', FILTER_MISSING: 'FILTER_MISSING',
});

/**
 * FilterLinkStatusDTO `{rule: 'R1', filterId, version, name, currentName, currentVersion, active,
 * deleted, status}` → the same plus `ruleId` (the number of `rule`); an unknown status → null (no badge).
 */
export const normalizeFilterLinkStatus = (s) => {
  const filterId = filterIdOf(s?.filterId);
  if (filterId == null) return null;
  const m = /^R(\d+)$/.exec(String(s?.rule ?? ''));
  return {
    rule: typeof s?.rule === 'string' ? s.rule : null,
    ruleId: m ? Number(m[1]) : (Number.isInteger(s?.ruleId) ? s.ruleId : null),
    filterId,
    version: isNum(s?.version) ? s.version : null,
    name: typeof s?.name === 'string' ? s.name : '',
    currentName: typeof s?.currentName === 'string' && s.currentName ? s.currentName : null,
    currentVersion: isNum(s?.currentVersion) ? s.currentVersion : null,
    active: s?.active !== false,
    deleted: s?.deleted === true,
    status: Object.prototype.hasOwnProperty.call(FILTER_LINK_STATUS, s?.status) ? s.status : null,
  };
};

/** Rules / axes of a DTO: top level, or nested in `definition` (TemplateDTO). */
const rulesOf = (d) => (Array.isArray(d?.rules) ? d.rules : Array.isArray(d?.definition?.rules) ? d.definition.rules : []);
const axesOf = (d) => (Array.isArray(d?.axes) ? d.axes : Array.isArray(d?.definition?.axes) ? d.definition.axes : [])
  .map(fromAxisDTO);
const constraintsOf = (d) => (Array.isArray(d?.constraints) ? d.constraints
  : Array.isArray(d?.definition?.constraints) ? d.definition.constraints : []).filter(Boolean).map(fromConstraintDTO);
/** The editor's Min channel width of a DTO (top level or in `definition`); see channelMinWidthOnLoad. */
const channelMinWidthOf = (d, rules) => channelMinWidthOnLoad(d?.channelMinWidth ?? d?.definition?.channelMinWidth, rules);
/** The editor's Confirm bars / Confirm width of a DTO; see channelConfirmOnLoad. */
const channelConfirmOf = (d, rules) => channelConfirmOnLoad(d?.channelConfirm ?? d?.definition?.channelConfirm, rules);

/** The strategy's own indicator numbers of a DTO: `{indicatorParams}`, `{}` when it sets none. */
const indicatorParamsOf = (d) => {
  const numbers = strategyNumbersOf(d?.indicatorParams ?? d?.definition?.indicatorParams);
  return numbers ? { indicatorParams: numbers } : {};
};

/**
 * SavedMinWidthDTO of a version saved before the Min channel width setting: `{unit, value|null, <own key>?, ownValues[]}`
 * (value null = its conditions use different widths; an own key, e.g. `week`, = the width of that timeframe's conditions); null with the setting, without own channel reads, or on an older backend.
 */
const savedMinWidthOf = (w) => {
  if (!w || typeof w !== 'object') return null;
  const ownValues = (Array.isArray(w.ownValues) ? w.ownValues : []).filter(isNum);
  const value = isNum(w.value) ? w.value : null;
  if (value == null && ownValues.length === 0) return null;
  const own = Object.fromEntries(Object.entries(w).filter(([k, v]) => !['unit', 'value', 'ownValues'].includes(k) && isNum(v)));
  return { unit: typeof w.unit === 'string' && w.unit ? w.unit : CMW_PCT_UNIT.unit, value, ...own, ownValues };
};

/** UsageDTO `{version, ticker, timeframe, backtests, optimizations, combinations, lastRunAt}`. */
const normalizeUsage = (u) => ({
  version: u?.version ?? null,
  ticker: u?.ticker ?? '',
  timeframe: u?.timeframe ?? u?.timeFrame ?? '',
  backtests: isNum(u?.backtests) ? u.backtests : 0,
  optimizations: isNum(u?.optimizations) ? u.optimizations : 0,
  combinations: isNum(u?.combinations) ? u.combinations : 0,
  // assistant stage 2: the Helper's share of backtests, and draft previews carried on save (O4 / O5)
  helperBacktests: isNum(u?.helperBacktests) ? u.helperBacktests : 0,
  draftPreviews: isNum(u?.draftPreviews) ? u.draftPreviews : 0,
  lastRunAt: u?.lastRunAt ?? null,
});

/**
 * ConstructedStrategyDTO `{id, name, note, version, key, rules, axes?, constraints?, templateId?, deleted,
 * createdAt, updatedAt, usage[], params[], versionChanged?}` → `{..., rules: editorRule[],
 * axes: editorAxis[], usage: normalized[]}`.
 */
export const fromConstructedDTO = (d) => {
  if (!d) return null;
  const rules = rulesOf(d).map(fromRuleDTO);
  const numbers = conditionSpecs(d);
  return {
    id: d.id ?? null,
    name: d.name || '',
    note: d.note || '',
    version: d.version ?? null,
    key: d.key ?? (d.id != null && d.version != null ? `Constructed:${d.id}@${d.version}` : null),
    rules,
    axes: axesOf(d),
    constraints: constraintsOf(d),
    // one Min channel width per strategy: null = an older strategy whose conditions set their own width
    channelMinWidth: channelMinWidthOf(d, rules),
    // Confirm bars / Confirm width: null = saved before the setting existed (it reads with the older numbers)
    channelConfirm: channelConfirmOf(d, rules),
    ...indicatorParamsOf(d),
    // what an older version's conditions were saved with: the run's Min channel width (runMinWidth.js)
    savedMinWidth: savedMinWidthOf(d.savedMinWidth),
    templateId: d.templateId ?? null,
    deleted: d.deleted === true,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
    usage: (Array.isArray(d.usage) ? d.usage : []).map(normalizeUsage),
    params: Array.isArray(d.params) ? d.params : [],
    versionChanged: typeof d.versionChanged === 'boolean' ? d.versionChanged : null,
    // stage 4c-1: a version with a position operand runs as a position-dependent strategy (derived, never stored)
    positionDependent: d.positionDependent === true,
    // stage 4c-2b: the state of each filter link (derived at every read); [] on an older backend
    filterLinkStatus: (Array.isArray(d.filterLinkStatus) ? d.filterLinkStatus : []).map(normalizeFilterLinkStatus).filter(Boolean),
    // {path: [numbers]} of the conditions for every indicator number the version does not set (derived); more than one = they differ
    ...(d.conditionIndicatorParams ? { conditionIndicatorParams: d.conditionIndicatorParams } : {}),
    // what the run form shows of the numbers inside the conditions (indicatorParams.js); absent on an older backend
    ...(numbers.length ? { conditionNumbers: numbers } : {}),
  };
};

/**
 * ConstructedStrategySummaryDTO `{id, name, version, key, ruleCount, signalTypes[], updatedAt, templateId?,
 * unreadable?}`. `unreadable` (stage 3b-0): the backend's reason why it cannot read the current
 * version (saved by a newer server); null when readable. Such a row can only be deleted.
 */
const normalizeSummary = (s) => ({
  id: s?.id ?? null,
  name: s?.name || '',
  version: s?.version ?? null,
  key: s?.key ?? (s?.id != null && s?.version != null ? `Constructed:${s.id}@${s.version}` : null),
  ruleCount: isNum(s?.ruleCount) ? s.ruleCount : (Array.isArray(s?.rules) ? s.rules.length : null),
  signalTypes: Array.isArray(s?.signalTypes) ? s.signalTypes : [],
  updatedAt: s?.updatedAt ?? null,
  templateId: s?.templateId ?? null,
  unreadable: typeof s?.unreadable === 'string' && s.unreadable ? s.unreadable : null,
  positionDependent: s?.positionDependent === true, // stage 4c-1
  // stage 4c-2b: links whose filter has a newer readable version (the "filter update" pill); 0 when absent
  filterLinkUpdates: isNum(s?.filterLinkUpdates) && s.filterLinkUpdates > 0 ? s.filterLinkUpdates : 0,
});

/** TemplateDTO `{templateId, name, description, definition: {rules[], axes[], constraints?[]}}` → editor shapes. */
export const normalizeTemplate = (t) => ({
  templateId: t?.templateId ?? null,
  name: t?.name || t?.templateId || '',
  description: t?.description || '',
  rules: rulesOf(t).map(fromRuleDTO),
  channelMinWidth: channelMinWidthOf(t, rulesOf(t).map(fromRuleDTO)),
  channelConfirm: channelConfirmOf(t, rulesOf(t).map(fromRuleDTO)),
  axes: axesOf(t),
  constraints: constraintsOf(t),
  // stage 4b: create options (`level-breakout-bricks`: takeProfit / regime); the definition is the no-option variant
  options: (Array.isArray(t?.options) ? t.options : [])
    .filter((o) => o && typeof o.key === 'string' && o.key)
    // re-arm round: `defaultValue` (bool) = the option's initial state in the dialog (`rearm` on)
    .map((o) => ({ key: o.key, label: o.label || o.key, hint: o.hint || '', defaultValue: o.defaultValue === true })),
});

/**
 * ReferencesDTO `{cases[{id,name,version}], watches[{id,name,status}], profiles[{ticker,timeframe,strategyKey}],
 * filters?[{id,name,version,active}]}`. `filters` (stage 4d, NON_EMPTY on the wire): screener filters whose
 * current version has a strategy condition pinned to this strategy.
 */
export const normalizeReferences = (r) => ({
  cases: Array.isArray(r?.cases) ? r.cases : [],
  watches: Array.isArray(r?.watches) ? r.watches : [],
  profiles: Array.isArray(r?.profiles) ? r.profiles : [],
  filters: Array.isArray(r?.filters) ? r.filters.filter((f) => f && f.id != null) : [],
});

/**
 * Cases + watches + profiles: what a new version of the strategy would leave behind (the unpack
 * "Where to save" rule, 4c-2a). Screener filters are not counted here: they pin their version.
 */
export const referenceCount = (r) => (r ? r.cases.length + r.watches.length + r.profiles.length : 0);

/** Everything that uses the strategy, screener filters included (the delete banner, stage 4d). */
export const allReferenceCount = (r) => (r ? referenceCount(r) + (r.filters?.length || 0) : 0);

const countMap = (v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v).filter(([, n]) => isNum(n) && n > 0))
  : {});

/**
 * PreviewDTO `{ticker, timeFrame, bars, prices[], signals[], rules[]: {ruleId, signalType, label, displayLabel?,
 * fired, failed, notEvaluated, notEvaluatedByReason{}, firedDates[], stateRule, warnings[]},
 * sweepThresholds, warnings[], backtest?}` → the same, every field defaulted.
 * `backtest` (screener architect_constructor_preview_backtest_v1.md §2.4): the Backtest's
 * StrategyResultDTO of this strategy alone on the preview window, sent without
 * `chartDataDTO.prices` (the bars are the envelope's `prices`): they are re-attached here, in one
 * place. An older backend sends no `backtest` → null (the preview renders its signals-only view).
 */
export const normalizePreview = (p) => {
  if (!p) return null;
  const prices = Array.isArray(p.prices) ? p.prices : [];
  const bars = isNum(p.bars) ? p.bars : prices.length;
  return {
    ticker: p.ticker ?? '',
    timeFrame: p.timeFrame ?? '',
    bars,
    prices,
    signals: (Array.isArray(p.signals) ? p.signals : [])
      .filter((s) => s && s.date && s.type)
      .map((s) => ({
        date: s.date, price: Number(s.price), type: s.type, comment: s.comment ?? null,
        // Stage B (B1 twin): the plain-English comment; absent on an older backend (consumers: displayComment ?? comment)
        ...(typeof s.displayComment === 'string' && s.displayComment ? { displayComment: s.displayComment } : {}),
      })),
    rules: (Array.isArray(p.rules) ? p.rules : []).map((r) => ({
      ruleId: r?.ruleId ?? r?.id ?? null,
      signalType: r?.signalType ?? null,
      label: r?.label ?? '',
      // Stage B (B1 twin): the rule body in plain English without the head; null on an older backend
      displayLabel: typeof r?.displayLabel === 'string' && r.displayLabel ? r.displayLabel : null,
      fired: isNum(r?.fired) ? r.fired : 0,
      failed: isNum(r?.failed) ? r.failed : 0,
      notEvaluated: isNum(r?.notEvaluated) ? r.notEvaluated : 0,
      notEvaluatedByReason: countMap(r?.notEvaluatedByReason),
      firedDates: Array.isArray(r?.firedDates) ? r.firedDates : [],
      stateRule: r?.stateRule === true,
      // Stage 3a CompiledRule.linkNotes ("$Gap = 2"): the label already carries them as "(…)";
      // kept for a backend that sends them apart (map by suffix or a list)
      linkNotes: Array.isArray(r?.linkNotes) ? r.linkNotes.filter((x) => typeof x === 'string')
        : (r?.linkNotes && typeof r.linkNotes === 'object'
          ? Object.values(r.linkNotes).filter((x) => typeof x === 'string') : []),
      warnings: (Array.isArray(r?.warnings) ? r.warnings : []).filter((w) => typeof w === 'string' && w),
      // Stage B (B3): `[{text, message, code}]` parallel to `warnings` (message = the string on an older backend)
      warningItems: warningEntries(r?.warnings, r?.warningItems),
    })),
    sweepThresholds: isNum(p.sweepThresholds) ? p.sweepThresholds : 0,
    warnings: (Array.isArray(p.warnings) ? p.warnings : []).filter((w) => typeof w === 'string' && w),
    warningItems: warningEntries(p.warnings, p.warningItems),
    // re-arm round (m7): one line per Levels spec, `Levels[L2]: MinStrength 2, StopBuffer 1, re-arm (TP 4)`
    levelsLegend: (Array.isArray(p.levelsLegend) ? p.levelsLegend : []).filter((x) => typeof x === 'string' && x),
    // Stage B (B1 twin): `Levels: default settings · re-arm`, `Levels axes: …`; [] on an older backend
    levelsLegendText: (Array.isArray(p.levelsLegendText) ? p.levelsLegendText : []).filter((x) => typeof x === 'string' && x),
    // stage 4c-1: the previewed version reads the trade (its `warnings` carry the POSITION_SOLO note)
    positionDependent: p.positionDependent === true,
    backtest: normalizePreviewBacktest(p.backtest, prices),
  };
};

/** PreviewDTO.backtest → the StrategyResultDTO the Backtest views take (prices re-attached), or null. */
export const normalizePreviewBacktest = (bt, prices) => {
  if (!bt || typeof bt !== 'object') return null;
  const chart = bt.chartDataDTO && typeof bt.chartDataDTO === 'object' ? bt.chartDataDTO : {};
  return {
    ...bt,
    warnings: (Array.isArray(bt.warnings) ? bt.warnings : []).filter((w) => typeof w === 'string' && w),
    // shown entries (the raw `warningItems` of StrategyResultDTO are replaced by them)
    warningItems: warningEntries(bt.warnings, bt.warningItems),
    chartDataDTO: {
      ...chart,
      prices: Array.isArray(chart.prices) && chart.prices.length ? chart.prices : (prices || []),
      signals: Array.isArray(chart.signals) ? chart.signals : [],
    },
  };
};

/**
 * Preview dates: the StrategiesConfigDTO convention (LocalDateTime, start of the first day, end of
 * the last one). `day` is 'YYYY-MM-DD'.
 */
const previewStart = (day) => `${day}T00:00:00`;
const previewEnd = (day) => `${day}T23:59:59`;

// ---- endpoints ----

/**
 * GET /meta → normalized meta (fallbacks on 404 / a network failure are the caller's choice). The
 * indicator descriptors are registered in the operand catalog (indicatorCatalog.js, stage 3b F1).
 */
export const getConstructedMeta = async () => {
  const res = await apiRequest(`${API_BASE_URL}/meta`, undefined, 'Loading constructor metadata failed');
  const raw = await readJson(res);
  rememberConfirmMeta(raw);
  rememberIndicatorTree(raw);
  const meta = normalizeMeta(raw);
  setIndicatorCatalog({ indicators: meta.indicators });
  setLevelOutputUnits(meta.levels.outputs);
  // the raw meta lists, as getScreenerMeta registers them: both tabs register the same live texts
  setEditorHelp({ operandHelp: raw?.operandHelp, signalTypeHelp: raw?.signalTypeHelp, axisHelp: raw?.axisHelp });
  return meta;
};

let catalogAnswer = null;
/**
 * The operand catalog for the run forms, which open without the constructor (is a length in days?): the metadata is
 * asked once, a failure is asked again by the next caller. Never rejects: without it the plain names stay.
 */
export const loadOperandCatalog = () => {
  catalogAnswer ??= getConstructedMeta().then(() => {}, () => { catalogAnswer = null; });
  return catalogAnswer;
};

let ownWidthAnswer = null;
/** `meta.channelMinWidth.ownTimeframes` for the run forms ([] when the server does not say); asked once, a failure is asked again. */
export const getOwnWidthTimeframes = () => {
  ownWidthAnswer ??= apiRequest(`${API_BASE_URL}/meta`, undefined, 'Loading constructor metadata failed').then(readJson)
    .then((raw) => { rememberConfirmMeta(raw); rememberIndicatorTree(raw); return normalizeChannelMinWidthMeta(raw?.channelMinWidth).ownTimeframes; })
    .catch((err) => { ownWidthAnswer = null; throw err; });
  return ownWidthAnswer;
};

/** GET / → summaries of the non-deleted strategies, newest first. */
export const listConstructed = async () => {
  const res = await apiRequest(`${API_BASE_URL}`, undefined, 'Loading constructed strategies failed');
  const data = await readJson(res);
  return Array.isArray(data) ? data.map(normalizeSummary) : [];
};

/** Error code of a version this server cannot read: 409 on get / versions / PUT, 400 on run paths. */
export const UNREADABLE_CODE = 'CONSTRUCTED_VERSION_UNREADABLE';

/**
 * GET /{id} → the current version with usage[] and params[]; 404 (also for a deleted one); 409
 * UNREADABLE_CODE when this server cannot read the version.
 */
export const getConstructed = async (id) => {
  const res = await apiRequest(`${API_BASE_URL}/${enc(id)}`, undefined, 'Loading the constructed strategy failed');
  return fromConstructedDTO(await readJson(res));
};

// Readers that only need the current DTO for display (the attempt counters of the form and of the
// results) share one request per id while it is in flight: opening a run renders several of them at
// once (and StrictMode runs each effect twice in dev). Nothing is kept after it settles.
const inFlight = new Map();

/** getConstructed, one request per id while it is in flight (a later call after it settles asks again). */
export const getConstructedShared = (id) => {
  const key = String(id);
  const pending = inFlight.get(key);
  if (pending) return pending;
  const p = getConstructed(id).finally(() => { inFlight.delete(key); });
  inFlight.set(key, p);
  return p;
};

/** GET /{id}/versions/{v} → that version (works for a deleted strategy too); 404. */
export const getConstructedVersion = async (id, version) => {
  const res = await apiRequest(`${API_BASE_URL}/${enc(id)}/versions/${enc(version)}`, undefined,
    'Loading the strategy version failed');
  return fromConstructedDTO(await readJson(res));
};

// A version `id@v` never changes once saved, so its DTO is fetched once per page load (a failure is
// not kept: the next call asks again).
const versionCache = new Map();

/** getConstructedVersion through a per-page cache (immutable versions; failures are not cached). */
export const getConstructedVersionCached = (id, version) => {
  const k = `${id}@${version}`;
  if (!versionCache.has(k)) {
    versionCache.set(k, getConstructedVersion(id, version).catch((err) => {
      versionCache.delete(k);
      throw err;
    }));
  }
  return versionCache.get(k);
};

/** POST / ConstructedStrategyRequest → 201 DTO; 409 NAME_EXISTS; 400. */
export const createConstructed = async (request) => {
  const res = await apiRequest(`${API_BASE_URL}`, { method: 'POST', ...jsonBody(request) }, 'Saving the strategy failed');
  return fromConstructedDTO(await readJson(res));
};

/** PUT /{id} → 200 DTO + versionChanged; 404 / 409 / 400. */
export const updateConstructed = async (id, request) => {
  const res = await apiRequest(`${API_BASE_URL}/${enc(id)}`, { method: 'PUT', ...jsonBody(request) }, 'Saving the strategy failed');
  return fromConstructedDTO(await readJson(res));
};

/** GET /{id}/references → normalized ReferencesDTO. */
export const getConstructedReferences = async (id) => {
  const res = await apiRequest(`${API_BASE_URL}/${enc(id)}/references`, undefined, 'Loading references failed');
  return normalizeReferences(await readJson(res));
};

/**
 * DELETE /{id}[?confirm=true] → 204 (soft delete). Without confirm and with references the backend
 * answers 409 `{code: 'HAS_REFERENCES', references}`: returned as `{blocked: true, references}`.
 */
export const deleteConstructed = async (id, confirm = false) => {
  try {
    await apiRequest(`${API_BASE_URL}/${enc(id)}${confirm ? '?confirm=true' : ''}`, { method: 'DELETE' },
      'Deleting the strategy failed');
    return { blocked: false, references: null };
  } catch (err) {
    const code = err.body?.code || err.code;
    if (err.status === 409 && (code === 'HAS_REFERENCES' || err.body?.references)) {
      return { blocked: true, references: normalizeReferences(err.body?.references) };
    }
    throw err;
  }
};

/**
 * The body of POST /preview.
 * @param {{definition?: Object, key?: string, ticker: string, timeFrame: string,
 *   startDay: string, endDay: string, longOnly?: boolean}} req `definition` = `{rules: RuleDTO[]}` (an unsaved or
 *   edited draft) or `key` = `Constructed:<id>@<v>` (the saved version as is); `longOnly` as the
 *   Backtest's checkbox (sent only when true: absent = false, the Backtest default)
 */
export const previewRequest = ({ definition = null, key = null, ticker, timeFrame, startDay, endDay, longOnly = false }) => {
  const body = { ticker, timeFrame, startDate: previewStart(startDay), endDate: previewEnd(endDay) };
  if (longOnly) body.longOnly = true;
  if (definition) body.definition = definition;
  else if (key) body.key = key;
  return body;
};

/** POST /preview with a previewRequest() body → normalized PreviewDTO; 400 (validation / no SMA / wrong TF). */
export const previewConstructed = async (body) => {
  const res = await apiRequest(`${API_BASE_URL}/preview${COMPACT_CHART_QUERY}${intervalsQuery(body?.ticker)}`, { method: 'POST', ...jsonBody(body) }, 'Preview failed');
  return normalizePreview(decodePreview(await readJson(res)));
};

// ---- templates (stage 3a, architect §4.3) ----

/** GET /templates → normalized TemplateDTO[] (the code templates, e.g. "Price vs MA", "MA crossover"). */
export const listTemplates = async () => {
  const res = await apiRequest(`${API_BASE_URL}/templates`, undefined, 'Loading templates failed');
  const data = await readJson(res);
  return Array.isArray(data) ? data.map(normalizeTemplate).filter((t) => t.templateId) : [];
};

/**
 * POST /templates/{templateId}/create `{name?, options?}` → 201 the new strategy v1 (normalized DTO
 * with `templateId`); 409 NAME_EXISTS; 404 unknown template; 400 an unknown option or options on a
 * template without options - so `options` (`{takeProfit: true, regime: false}`, stage 4b) is sent
 * only when given. Errors are thrown (httpClient).
 */
export const createFromTemplate = async (templateId, name = null, options = null) => {
  const body = name && name.trim() ? { name: name.trim() } : {};
  if (options && typeof options === 'object' && Object.keys(options).length) body.options = options;
  const res = await apiRequest(`${API_BASE_URL}/templates/${enc(templateId)}/create`,
    { method: 'POST', ...jsonBody(body) }, 'Creating the strategy from the template failed');
  return fromConstructedDTO(await readJson(res));
};

// ---- unpack (stage 4c-2a, screener logs/agents/architect.md §1) ----
//
// `POST /unpack` copies a source (a constructed strategy `Constructed:<id>@<v>`, or an OPTIMIZATION
// case's constructed strategy at its found point) into the editor's draft: pin, fold the fixed axes,
// rename the rest `$<Prefix>_<Axis>`, append the source rules. It never writes: the returned
// `definition` goes into the draft, and the editor's Save stores it (`POST /` for a new strategy,
// `PUT /{id}` for a new version of the target). 400 `INVALID_CONSTRUCTED_STRATEGY` + `path` / `reason`
// (`UNPACK_SOURCE`, `UNPACK_AXES_LIMIT`, `UNPACK_PREFIX`, `UNPACK_AXIS_NAME`, `UNPACK_TARGET`,
// `LIMITS`, validator reasons), 400 `CONSTRUCTED_STRATEGY_MISSING`, 404, 409 UNREADABLE_CODE.

export const UNPACK_MODE = Object.freeze({ NEW_STRATEGY: 'NEW_STRATEGY', NEW_VERSION: 'NEW_VERSION' });

/** The prefix the backend accepts (architect §2.4): a letter, then up to 12 letters or digits. */
export const UNPACK_PREFIX_RE = /^[A-Za-z][A-Za-z0-9]{0,12}$/;

/**
 * The UnpackRequest of the editor draft (unsaved edits included) and the dialog's options.
 * @param {Object} o
 * @param {Object} o.draft the editor draft (`id` null for an unsaved strategy)
 * @param {Object|null} o.saved the stored version open in the editor (PUT semantics of constraints)
 * @param {{key: string}|{caseId: number, strategyKey?: string}} o.source
 * @param {'NEW_STRATEGY'|'NEW_VERSION'} o.mode
 * @param {string|null} o.prefix null = the backend's default (initials of the source name)
 * @param {boolean} o.foldFixedAxes Q-U2 (default true)
 * @param {boolean} o.caseRanges Q-U1 (default false; sent only with a case source)
 * @param {Object|null} o.indicatorParams the user's choices of indicator numbers `{path: 'TARGET'|'SOURCE'}`
 */
export const unpackRequestOf = ({ draft, saved = null, source, mode = UNPACK_MODE.NEW_STRATEGY, prefix = null,
  foldFixedAxes = true, caseRanges = false, channelMinWidth = null, channelConfirm = null, indicatorParams = null }) => {
  const target = toConstructedRequest(draft, saved);
  // always said, also "none": without the field the server would take a stored version's numbers
  if (!target.indicatorParams && hasIndicatorNumbers()) target.indicatorParams = {};
  if (draft?.id != null) target.id = draft.id;
  const src = source?.caseId != null
    ? { caseId: Number(source.caseId), ...(source.strategyKey ? { strategyKey: source.strategyKey } : {}) }
    : { key: source?.key };
  const body = { target, source: src, mode, foldFixedAxes: foldFixedAxes !== false };
  if (typeof prefix === 'string' && prefix.trim()) body.prefix = prefix.trim();
  if (src.caseId != null) body.caseRanges = caseRanges === true;
  // the user's choice of Min channel width (architect_channel_min_width_v1 §4.1): {choice, unit?, value?, week?}
  if (channelMinWidth && channelMinWidth.choice) body.channelMinWidth = channelMinWidth;
  if (channelConfirm?.choice) body.channelConfirm = channelConfirm; // {choice: TARGET | SOURCE}
  if (indicatorParams) body.indicatorParams = indicatorParams;
  return body;
};

const strOr = (v, d = null) => (typeof v === 'string' && v ? v : d);
const numOrNull = (v) => (isNum(v) ? v : null);
const RULE_ID_RE = /^R(\d+)$/;
const tfList = (v) => (Array.isArray(v) ? v.filter((t) => typeof t === 'string' && t) : []);

/**
 * UnpackDTO (architect §1.3) → the dialog's shape: `definition` in editor shapes (rules / axes /
 * constraints as fromConstructedDTO gives them), the mapping rows, `counts` (numbers or null),
 * `runTimeFrames`, `targetReferences` (normalized, or null without a stored target) and the
 * warnings as entries `[{text, message, code}]`.
 */
export const normalizeUnpack = (d) => {
  if (!d || typeof d !== 'object') return null;
  const def = d.definition && typeof d.definition === 'object' ? d.definition : {};
  const c = d.counts && typeof d.counts === 'object' ? d.counts : {};
  const src = d.source && typeof d.source === 'object' ? d.source : {};
  const counts = Object.fromEntries(['targetAxes', 'sourceAxes', 'foldedAxes', 'addedAxes', 'totalAxes', 'maxAxes',
    'totalAxesWithoutFold', 'rules', 'maxRules', 'constraints', 'maxConstraints', 'gridPoints', 'sweptAxes', 'tradesPerSweptAxis', 'levelsSpecs']
    .map((k) => [k, numOrNull(c[k])]));
  if (counts.maxAxes == null) counts.maxAxes = MAX_AXES;
  if (counts.maxRules == null) counts.maxRules = MAX_RULES;
  const defRules = rulesOf(def).map(fromRuleDTO);
  return {
    definition: {
      name: def.name || '',
      note: def.note || '',
      rules: defRules,
      axes: axesOf(def),
      constraints: constraintsOf(def),
      channelMinWidth: channelMinWidthOf(def, defRules),
      channelConfirm: channelConfirmOf(def, defRules),
      ...(def.indicatorParams ? { indicatorParams: {} } : {}), // `{}` = clears the stored numbers
      ...indicatorParamsOf(def),
    },
    // Min channel width of both sides (architect §4.1): {state, target, source}; null on an older backend
    channelMinWidth: normalizeUnpackMinWidth(d.channelMinWidth),
    channelConfirm: normalizeUnpackConfirm(d.channelConfirm),
    // the indicator numbers of both sides, `{path: {state, target, source}}`; null on an older backend
    indicatorParams: normalizeUnpackNumbers(d.indicatorParams),
    source: {
      kind: src.kind === 'CASE' ? 'CASE' : 'STRATEGY',
      key: strOr(src.key),
      name: src.name || '',
      version: numOrNull(src.version),
      deleted: src.deleted === true,
      caseId: src.caseId ?? null,
      caseName: strOr(src.caseName),
      caseTrades: numOrNull(src.caseTrades),
    },
    prefix: strOr(d.prefix, ''),
    rules: (Array.isArray(d.rules) ? d.rules : []).filter(Boolean).map((r) => {
      const m = RULE_ID_RE.exec(String(r.newRule ?? ''));
      return {
        sourceRule: strOr(r.sourceRule, ''),
        newRule: strOr(r.newRule, ''),
        newRuleId: m ? Number(m[1]) : (isNum(r.newRule) ? r.newRule : null),
        signalType: strOr(r.signalType),
      };
    }),
    axes: (Array.isArray(d.axes) ? d.axes : []).filter(Boolean).map((a) => ({
      source: strOr(a.source, ''),
      name: strOr(a.name),
      folded: a.folded === true,
      value: numOrNull(a.value),
      min: numOrNull(a.min),
      max: numOrNull(a.max),
      step: numOrNull(a.step),
      swept: a.swept === true,
    })),
    constraints: (Array.isArray(d.constraints) ? d.constraints : []).filter(Boolean)
      .map((x) => ({ source: strOr(x.source, ''), label: strOr(x.label, ''), folded: x.folded === true })),
    counts,
    runTimeFrames: { target: tfList(d.runTimeFrames?.target), result: tfList(d.runTimeFrames?.result) },
    positionDependent: d.positionDependent === true,
    targetReferences: d.targetReferences && typeof d.targetReferences === 'object' ? normalizeReferences(d.targetReferences) : null,
    warnings: (Array.isArray(d.warnings) ? d.warnings : []).filter((w) => typeof w === 'string' && w),
    warningItems: warningEntries(d.warnings, d.warningItems),
  };
};

/**
 * POST /unpack (pure, never writes) → normalized UnpackDTO. Errors are thrown with `status`, `code`,
 * `path`, `reason` (httpClient.js). `signal` aborts a superseded request (the dialog's debounce).
 */
export const unpackConstructed = async (request, { signal } = {}) => {
  const res = await apiRequest(`${API_BASE_URL}/unpack`, { method: 'POST', ...jsonBody(request), signal },
    'Unpacking failed');
  return normalizeUnpack(await readJson(res));
};

// ---- filter conditions (stage 4c-2b, screener logs/agents/architect_constructor_stage4c2b_v1.md §2.1) ----
//
// `POST /filter-conditions {filterId, version?, mode}` is pure (never writes): LINK gives the snapshot
// (each condition `fromFilter: filterId`) and the `link` entry; COPY gives plain conditions, the skipped
// touch counts, the yield limit converted to a slope condition (Q-C9″) and the note suggestion. The rule
// is made in the editor draft and Save writes it (owner 2026-11-28: also an Update of a link).
// Errors (thrown, httpClient): 404 FILTER_NOT_FOUND, 409 FILTER_VERSION_UNREADABLE, 400
// INVALID_CONSTRUCTED_STRATEGY + `reason` (FILTER_LINK_SOURCE, CHANNEL_METRIC_B, FILTER_LINK_YIELD_LIMIT,
// FILTER_LINK_INVALID) and `path`.

export const FILTER_MODE = Object.freeze({ LINK: 'LINK', COPY: 'COPY' });

/**
 * The reasons of a 400 that refuse LINK while COPY works ("Switch to Copy"). Stage 4d:
 * FILTER_LINK_STRATEGY - the filter has a strategy condition (a strategy inside a strategy); COPY skips it.
 */
export const LINK_BLOCK_REASONS = Object.freeze(['CHANNEL_METRIC_B', 'FILTER_LINK_YIELD_LIMIT', 'FILTER_LINK_STRATEGY']);

/** Is this COPY `skipped` item the filter's strategy condition (stage 4d)? Touch counts are the other kind. */
export const isStrategySkip = (s) => typeof s?.reason === 'string' && /STRATEGY/.test(s.reason);

/** The FilterConditionsRequest (`version` omitted = the filter's current one, D-L4). */
export const filterConditionsRequestOf = ({ filterId, version = null, mode = FILTER_MODE.LINK }) => {
  const body = { filterId: Number(filterId), mode: mode === FILTER_MODE.COPY ? FILTER_MODE.COPY : FILTER_MODE.LINK };
  if (Number.isInteger(version) && version > 0) body.version = version;
  return body;
};

const strList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

const normalizeFilterMinWidth = (m) => {
  const values = (Array.isArray(m?.values) ? m.values : []).filter(isNum);
  if (!values.length) return null;
  const s = m.suggested && typeof m.suggested === 'object' && isNum(m.suggested.value)
    ? { unit: strOr(m.suggested.unit, 'PCT'), value: m.suggested.value } : null;
  // stage 4: the unit of the filter's width (`PCT` / `ATR`); absent on an older backend (= %)
  return { values, suggested: s, ...(typeof m.unit === 'string' && m.unit ? { unit: m.unit } : {}) };
};

/**
 * FilterConditionsDTO → `{mode, filter: {id, name, version, currentVersion, active, deleted}, link,
 * conditions: editorRow[], displayLabels: string[], skipped: [{index, label, reason}],
 * converted: [{from, value, index, label}], runTimeFrames: string[], noteSuggestion, warnings,
 * warningItems}`. Rows are new (`id` null); LINK rows carry `fromFilter`, COPY rows never do.
 */
export const normalizeFilterConditions = (d) => {
  if (!d || typeof d !== 'object') return null;
  const mode = d.mode === FILTER_MODE.COPY ? FILTER_MODE.COPY : FILTER_MODE.LINK;
  const f = d.filter && typeof d.filter === 'object' ? d.filter : {};
  const filter = {
    id: filterIdOf(f.id),
    name: typeof f.name === 'string' ? f.name : '',
    version: numOrNull(f.version),
    currentVersion: numOrNull(f.currentVersion) ?? numOrNull(f.version),
    active: f.active !== false,
    deleted: f.deleted === true,
  };
  const link = mode === FILTER_MODE.LINK
    ? (fromFilterLinkDTO(d.link) || (filter.id != null && filter.version != null
      ? { filterId: filter.id, version: filter.version, name: filter.name } : null))
    : null;
  const conditions = (Array.isArray(d.conditions) ? d.conditions : []).filter(Boolean).map((c) => {
    const row = fromRuleConditionDTO(c);
    row.id = null; // a new condition of the draft: the backend assigns its id on save
    if (link) {
      row.fromFilter = link.filterId;
      row.links = {};
    } else {
      delete row.fromFilter;
    }
    return row;
  });
  return {
    mode,
    filter,
    link,
    conditions,
    displayLabels: strList(d.displayLabels),
    skipped: (Array.isArray(d.skipped) ? d.skipped : []).filter(Boolean).map((x) => ({
      index: numOrNull(x.index), label: strOr(x.label, ''), reason: strOr(x.reason),
    })),
    converted: (Array.isArray(d.converted) ? d.converted : []).filter(Boolean).map((x) => ({
      from: strOr(x.from, ''), value: numOrNull(x.value), index: numOrNull(x.index), label: strOr(x.label, ''),
    })),
    runTimeFrames: tfList(d.runTimeFrames),
    noteSuggestion: strOr(d.noteSuggestion),
    // COPY of a filter that reads a channel (architect_channel_min_width_v1 §4): {values: [5, 8], suggested: {unit, value},
    // unit?} - stage 4: `unit` ATR = an × ATR filter (values in × ATR)
    channelMinWidth: normalizeFilterMinWidth(d.channelMinWidth),
    // the numbers the filter confirms channels with, null when it reads none
    channelConfirm: confirmPairOf(d.channelConfirm),
    // the filter's indicator numbers, for a strategy that reads no such indicator yet; null on an older backend
    indicatorParams: strategyNumbersOf(d.indicatorParams),
    warnings: (Array.isArray(d.warnings) ? d.warnings : []).filter((w) => typeof w === 'string' && w),
    warningItems: warningEntries(d.warnings, d.warningItems),
  };
};

/**
 * POST /filter-conditions (pure, never writes) → normalized FilterConditionsDTO. Errors are thrown
 * with `status`, `code`, `path`, `reason` (httpClient.js). `signal` aborts a superseded request.
 */
export const filterConditions = async ({ filterId, version = null, mode = FILTER_MODE.LINK }, { signal } = {}) => {
  const res = await apiRequest(`${API_BASE_URL}/filter-conditions`,
    { method: 'POST', ...jsonBody(filterConditionsRequestOf({ filterId, version, mode })), signal },
    'Loading the filter conditions failed');
  return normalizeFilterConditions(await readJson(res));
};
