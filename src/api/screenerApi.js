// src/api/screenerApi.js
//
// Universe screener (screener logs/agents/architect.md "Universe screener rev 1" §8.2): filters
// (CRUD, active toggle, schedule assignments, soft delete), "Run now", unsaved-filter preview with
// an optional asOf, runs, results, diff, latest run per filter (badge) and the run queue.
// Not to be confused with the parameter screening of BA-021 (strategyApi `/screening-jobs`).
//
// Wire shapes are adapted in ONE place (toFilterRequest / fromFilterDTO / normalizeRun below) so a
// naming difference to the backend is a one-line change. Errors: see httpClient.js.

import { apiRequest, readJson, jsonBody, enc } from './httpClient';
import {
  hasLength, hasBenchmark, defaultBenchmarkOf, setIndicatorCatalog, modeParamOf, descriptorOf, isFieldKind, MODE_PARAM,
  defaultParamsOf, numberParamNames, numberParamOf, readsChannelKind, isDailyKind,
} from './indicatorCatalog';
import { SCREENER_METRIC_TEXTS, OPERATOR_TEXTS, setEditorHelp } from './editorTexts';
import { warningEntries } from '../utils/warningItems';
import { channelReadsOf } from '../utils/channelOperand'; // read at call time only (a module cycle through constructedApi)
import { withMultipleForms } from '../utils/margin';
import { CHANNEL_DEFAULTS } from './constructedApi'; // read at call time only (the two modules import each other)
import { CMW_ATR, CMW_ATR_UNIT } from '../components/strategyConstructor/channelMinWidthUnits';
import { confirmPairOfParams, confirmParams, rememberConfirmMeta } from '../components/strategyConstructor/channelConfirmUnits';

const API_BASE_URL = '/api/screener';

// ---- static contract (fallbacks when /meta is absent or partial) ----

// `label` feeds the screener captions (metricLabel) and stays; `menuLabel` / `tooltip` are the
// editor UX Stage A menu texts (meta.metricHelp over the fallbacks of editorTexts.js).
const withMetricTexts = (list) => list.map((m) => ({
  ...m,
  menuLabel: SCREENER_METRIC_TEXTS[m.value]?.label || m.label,
  tooltip: SCREENER_METRIC_TEXTS[m.value]?.tooltip || m.tooltip,
}));
export const METRICS = Object.freeze(withMetricTexts([
  { value: 'WIDTH_PCT', label: 'Width %', unit: '%', tooltip: 'Upper line above the lower one by this many % of price' },
  { value: 'SLOPE_PCT_YEAR', label: 'Slope %/year', unit: '%/yr', tooltip: 'Signed annualized slope, e.g. -30 = falling 30 % a year' },
  { value: 'POSITION', label: 'Position', unit: '', tooltip: '0 = at the lower line, 1 = at the upper line; not clipped (<0 below, >1 above)' },
  { value: 'AGE_BARS', label: 'Age (bars)', unit: 'bars', tooltip: 'Bars since the channel start (not since its confirmation)' },
  { value: 'TOUCHES_UPPER', label: 'Touches upper', unit: '', tooltip: 'Bars whose high touched the upper line (within 0.1 ATR)' },
  { value: 'TOUCHES_LOWER', label: 'Touches lower', unit: '', tooltip: 'Bars whose low touched the lower line (within 0.1 ATR)' },
]));

// Operand kinds and their rules (length n, unit, TFs) come from meta.indicators / operandKinds:
// see indicatorCatalog.js (stage 3b F1; fallback = the bar fields + SMA).
// `label` is the caption symbol (opSymbol) and stays; `menuLabel` / `tooltip` = editor UX Stage A.
export const OPERATORS = Object.freeze([
  { value: 'GT', label: '>' },
  { value: 'GTE', label: '≥' },
  { value: 'LT', label: '<' },
  { value: 'LTE', label: '≤' },
].map((o) => ({ ...o, menuLabel: OPERATOR_TEXTS[o.value].menuLabel, tooltip: OPERATOR_TEXTS[o.value].tooltip })));
export const LEVELS = Object.freeze([0, 1, 2]);
export const SMA_MIN = 5;
export const SMA_MAX = 200;
export const OFFSET_MIN = -100;
export const OFFSET_MAX = 0;
export const TOLERANCE_LIMIT = 50; // exclusive: (-50, 50)

export const DEFAULT_START_DATE = '2020-01-01';

/** Terminal statuses of a stored run / a preview (QUEUED / RUNNING are not). */
export const RUN_TERMINAL = new Set(['DONE', 'PARTIAL', 'FAILED', 'CANCELLED']);

const DETECTOR_KEYS = ['coveragePct', 'minBars', 'minWidthPct', 'minAnnualYieldPct', 'maxAnnualYieldPct'];
/**
 * Min width in × ATR of a filter (stage 4, architect_channel_min_width_filters_v1 §2.1): `detectorParams.minWidthAtr`,
 * absent = the width is in % (`minWidthPct`). In the editor draft the key is present (a number, or the typed text
 * while invalid) exactly when the unit is × ATR; null / absent = %.
 */
export const MIN_WIDTH_ATR_KEY = 'minWidthAtr';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

// ---- adapters ----

/**
 * Editor operand → OperandDTO `{kind, n?, tf, offset}` / `{kind: 'CONST', value}`. `n` is sent for
 * every kind with a length parameter (SMA, SMA_TILT, ATR, ATR_PCT, ER, RSI, CORR - the descriptor
 * says), never for a field or IBS (stage 3b F1, minor #91). `benchmark` only for a kind with the
 * benchmark choice param (CORR: `{kind: 'CORR', n: 60, benchmark: 'QQQ', tf, offset}`). `mode` (KAIRI's
 * form) only when it is not the default: the default form PCT is left out (`defaultOmitted`), so
 * `{kind: 'KAIRI', n: 20, tf, offset}` = PCT and `{..., mode: 'ATR'}`; a kind the catalog does not
 * know keeps a string `mode` as it came (a round trip of a newer server's operand).
 */
export const toOperand = (o) => {
  if (!o) return null;
  if (o.kind === 'CONST') return { kind: 'CONST', value: numOrNull(o.value) };
  const out = { kind: o.kind, tf: isDailyKind(o.kind) ? null : o.tf, offset: Number(o.offset) || 0 };
  if (hasLength(o.kind, o.n)) out.n = numOrNull(o.n);
  // CORR: the benchmark ticker (a string, never a number); the kind's default when the editor has none
  if (hasBenchmark(o.kind, o.benchmark)) {
    const b = (typeof o.benchmark === 'string' && o.benchmark) || defaultBenchmarkOf(o.kind);
    if (b) out.benchmark = b;
  }
  // KAIRI: the form; an unknown one is sent as is (the server answers 400 with the known forms)
  const mp = modeParamOf(o.kind);
  const mode = typeof o.mode === 'string' && o.mode ? o.mode : null;
  if (mp) {
    const m = mode || mp.defaultValue;
    if (m && !(mp.defaultOmitted && m === mp.defaultValue)) out[MODE_PARAM] = m;
  } else if (mode && !descriptorOf(o.kind) && !isFieldKind(o.kind)) {
    out[MODE_PARAM] = mode;
  }
  // Channel line: its decimal parameters by name, and the channel it reads. Other kinds have neither key.
  const names = numberParamNames(o);
  if (names.length) {
    out.params = Object.fromEntries(names.map((k) => [k, numOrNull(o.params?.[k] ?? numberParamOf(o.kind, k)?.defaultValue)]));
  }
  if (readsChannelKind(o.kind) || (!descriptorOf(o.kind) && !isFieldKind(o.kind))) {
    if (o.level != null) out.level = Number(o.level);
    if (o.channel) out.channel = toChannelSpec(o.channel);
  }
  return out;
};

export const fromOperand = (o) => {
  if (!o) return null;
  if (o.kind === 'CONST') return { kind: 'CONST', value: o.value ?? '', n: null, tf: 'DAY', offset: 0 };
  const out = { kind: o.kind || 'CLOSE', n: o.n ?? null, tf: isDailyKind(o.kind) ? null : o.tf || 'DAY', offset: o.offset ?? 0, value: '' };
  if (typeof o.benchmark === 'string' && o.benchmark) out.benchmark = o.benchmark;
  if (typeof o.mode === 'string' && o.mode) out.mode = o.mode; // KAIRI: absent = the default form
  if (o.params && typeof o.params === 'object' && Object.keys(o.params).length) out.params = { ...o.params };
  if (o.level != null) out.level = o.level;
  if (o.channel && typeof o.channel === 'object') out.channel = { ...o.channel };
  return readsChannelKind(out.kind) ? withChannelDefaults(out) : out;
};

/** A Helper draft comes as it was sent, so what it left out gets the defaults the server would store. */
const withChannelDefaults = ({ params, level, channel, ...o }) => {
  const defaults = defaultParamsOf(o.kind); // Channel width has no decimal parameter
  return {
    ...o,
    ...(defaults ? { params: { ...defaults, ...params } } : {}),
    level: level ?? 0,
    channel: fromChannelSpec(channel, (k) => CHANNEL_DEFAULTS[k]),
  };
};

/**
 * A comparison's margin, editor → wire and back: `{sign: PLUS|MINUS, k, of: <operand>}` (the right value
 * moved by k × an indicator). Only a comparison that has one carries the key, so the JSON of every
 * other condition stays as it was.
 */
const toMarginDTO = (m) => ({ sign: m.sign, k: numOrNull(m.k), of: toOperand(m.of) });
const fromMarginDTO = (m) => ({ sign: m.sign || 'PLUS', k: m.k ?? '', of: fromOperand(m.of) });

const CHANNEL_SPEC_KEYS = ['coveragePct', 'minBars', 'minWidthPct', 'minAgeBars'];
/**
 * The detector settings of a channel condition or of an operand that reads a channel, editor → wire. `minWidthAtr`
 * (stage 4: only a condition linked from an × ATR filter carries it) is kept when it is a number and left out
 * otherwise, so every other spec keeps its JSON; a dropped key would fail the linked snapshot check on Save. The same
 * holds for `confirmBars` / `confirmWidthAtr` of a condition linked from a filter that stores them.
 */
const toChannelSpec = (c) => {
  const out = Object.fromEntries(CHANNEL_SPEC_KEYS.map((k) => [k, numOrNull(c[k])]));
  if (isNum(c?.minWidthAtr)) out.minWidthAtr = c.minWidthAtr;
  return Object.assign(out, confirmParams(confirmPairOfParams(c)));
};
/** Wire → editor channel spec (missing keys from `fill`), `minWidthAtr` kept when a number. */
const fromChannelSpec = (c, fill) => {
  const out = Object.fromEntries(CHANNEL_SPEC_KEYS.map((k) => [k, c?.[k] ?? fill(k)]));
  if (isNum(c?.minWidthAtr)) out.minWidthAtr = c.minWidthAtr;
  return Object.assign(out, confirmParams(confirmPairOfParams(c)));
};

// ---- stage 4d: the STRATEGY condition (screener architect_constructor_stage4d_v2.md §1.1) ----

/** Condition type of "a constructed strategy's state on the basis bar". */
export const STRATEGY_TYPE = 'STRATEGY';
/** The states X (§1.1); ENTRY_WITHIN takes `bars`, RULE takes `rule`. */
export const STRATEGY_STATE_VALUES = Object.freeze(['ENTRY', 'EXIT', 'IN_LONG', 'FLAT', 'ENTRY_WITHIN', 'RULE']);
/** Fallback of meta.strategyLimits: at most 3 distinct runs per filter, ENTRY_WITHIN 1..20 bars. */
export const STRATEGY_LIMITS = Object.freeze({ maxRuns: 3, withinBarsMin: 1, withinBarsMax: 20 });

const STRATEGY_KEY_RE = /^Constructed:(\d+)@(\d+)$/;
/** `Constructed:54@1` → `{id: 54, version: 1}`, else null. */
export const parseStrategyKey = (key) => {
  const m = STRATEGY_KEY_RE.exec(typeof key === 'string' ? key : '');
  return m ? { id: Number(m[1]), version: Number(m[2]) } : null;
};
export const strategyKeyOf = (id, version) => (id != null && version != null ? `Constructed:${id}@${version}` : null);

const dayOf = (v) => (typeof v === 'string' && v.length >= 10 ? v.substring(0, 10) : null);
const strOrNull = (v) => (typeof v === 'string' && v ? v : null);

/**
 * CaseSourceDTO `{caseId, caseName, ticker, startDate, endDate, tradeStart?}` (display only, frozen at
 * save) → the same, or null. `tradeStart` is kept only when set (NON_NULL on the wire), so a save sends
 * the source back as it came.
 */
const fromCaseSource = (s) => {
  if (!s || typeof s !== 'object' || s.caseId == null) return null;
  const out = {
    caseId: s.caseId,
    caseName: strOrNull(s.caseName),
    ticker: strOrNull(s.ticker),
    startDate: dayOf(s.startDate),
    endDate: dayOf(s.endDate),
  };
  if (dayOf(s.tradeStart)) out.tradeStart = dayOf(s.tradeStart);
  return out;
};

/** `{name: number}` with finite values only, key-sorted (the canonical order of the server). */
const valuesMap = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.keys(v).sort()
    .filter((k) => v[k] !== '' && v[k] != null && Number.isFinite(Number(v[k])))
    .map((k) => [k, Number(v[k])]));
};

/**
 * StrategyConditionDTO → editor shape `{key, name, values, state, bars, rule, anchor, source}`.
 * `anchor` null = follows the filter's start date (Q-A5 / D-S2); `bars` defaults to 3 so switching
 * to ENTRY_WITHIN has a value; `rule` null unless RULE.
 */
export const fromStrategyConditionDTO = (s) => ({
  key: strOrNull(s?.key),
  name: typeof s?.name === 'string' ? s.name : '',
  values: valuesMap(s?.values),
  state: STRATEGY_STATE_VALUES.includes(s?.state) ? s.state : (strOrNull(s?.state) || 'ENTRY'),
  bars: s?.bars ?? 3,
  rule: strOrNull(s?.rule),
  anchor: dayOf(s?.anchor),
  source: fromCaseSource(s?.source),
});

/** Editor strategy → StrategyConditionDTO: `bars` only with ENTRY_WITHIN, `rule` only with RULE, `anchor` / `source` when set. */
export const toStrategyConditionDTO = (s) => {
  const out = {
    key: s?.key || null,
    name: s?.name || '',
    values: valuesMap(s?.values),
    state: s?.state || 'ENTRY',
  };
  if (out.state === 'ENTRY_WITHIN') out.bars = numOrNull(s?.bars);
  if (out.state === 'RULE') out.rule = s?.rule || null;
  if (s?.anchor) out.anchor = s.anchor;
  if (s?.source && s.source.caseId != null) out.source = { ...s.source };
  return out;
};

/**
 * Editor condition → FilterConditionDTO. A channel condition of a constructed strategy (stage 4a)
 * also carries `channel` {coveragePct, minBars, minWidthPct, minAgeBars} and may take `tf: 'RUN'`;
 * a screener filter's condition has no `channel`, so its JSON stays as before. Stage 4d: a STRATEGY
 * condition is `{type, tf, strategy}` (the other fields absent = null on the server).
 */
export const toConditionDTO = (c) => {
  if (c.type === STRATEGY_TYPE) {
    return { type: STRATEGY_TYPE, tf: c.tf || 'DAY', strategy: toStrategyConditionDTO(c.strategy) };
  }
  if (c.type === 'CHANNEL_METRIC') {
    const out = {
      type: 'CHANNEL_METRIC', tf: c.tf, level: Number(c.level), metric: c.metric,
      min: numOrNull(c.min), max: numOrNull(c.max),
    };
    if (c.channel && typeof c.channel === 'object') {
      out.channel = toChannelSpec(c.channel);
    }
    return out;
  }
  return {
    type: 'COMPARE', left: toOperand(c.left), op: c.op, right: toOperand(c.right),
    tolerancePct: numOrNull(c.tolerancePct) ?? 0,
    ...(c.margin ? { margin: toMarginDTO(c.margin) } : {}),
  };
};

/** FilterConditionDTO (nested `left` / `right` operands — the only shape the backend has) → editor condition. */
export const fromConditionDTO = (c) => {
  if (c?.type === STRATEGY_TYPE) {
    return { type: STRATEGY_TYPE, tf: c.tf || 'DAY', strategy: fromStrategyConditionDTO(c.strategy) };
  }
  if (c?.type === 'CHANNEL_METRIC') {
    const out = {
      type: 'CHANNEL_METRIC', tf: c.tf || 'DAY', level: c.level ?? 0, metric: c.metric || 'WIDTH_PCT',
      min: c.min ?? '', max: c.max ?? '',
    };
    // stage 4a: the detector params of a constructed strategy's channel condition
    if (c.channel && typeof c.channel === 'object') {
      out.channel = fromChannelSpec(c.channel, () => '');
    }
    return out;
  }
  return {
    type: 'COMPARE',
    left: fromOperand(c?.left) || { kind: 'CLOSE', n: null, tf: 'DAY', offset: 0, value: '' },
    op: c?.op || 'GT',
    right: fromOperand(c?.right) || { kind: 'SMA', n: 50, tf: 'DAY', offset: 0, value: '' },
    tolerancePct: c?.tolerancePct ?? 0,
    ...(c?.margin ? { margin: fromMarginDTO(c.margin) } : {}),
  };
};

/**
 * Editor detector params → DetectorParamsDTO, logPrice always true. × ATR (the key present): `minWidthAtr` as a
 * number (null while the box is empty: the client check blocks Save / Preview first); % (absent / null): no key, so
 * the JSON of every % filter stays as it was. Confirm bars / Confirm width: both or none (none = a filter saved before
 * the setting existed, it keeps its numbers).
 */
export const toDetectorParamsDTO = (p) => {
  const out = { ...Object.fromEntries(DETECTOR_KEYS.map((k) => [k, p?.[k]])), logPrice: true };
  if (p?.[MIN_WIDTH_ATR_KEY] != null) out[MIN_WIDTH_ATR_KEY] = numOrNull(p[MIN_WIDTH_ATR_KEY]);
  return Object.assign(out, confirmParams(confirmPairOfParams(p)));
};

/** DetectorParamsDTO (or a run definition's) → editor detector params over `defaults`, logPrice true. */
export const fromDetectorParamsDTO = (src, defaults) => {
  const detectorParams = { ...defaults };
  delete detectorParams[MIN_WIDTH_ATR_KEY];
  delete detectorParams.confirmBars;
  delete detectorParams.confirmWidthAtr;
  DETECTOR_KEYS.forEach((k) => { if (src?.[k] != null) detectorParams[k] = src[k]; });
  if (isNum(src?.[MIN_WIDTH_ATR_KEY])) detectorParams[MIN_WIDTH_ATR_KEY] = src[MIN_WIDTH_ATR_KEY];
  Object.assign(detectorParams, confirmParams(confirmPairOfParams(src))); // absent stays absent: an older filter
  detectorParams.logPrice = true;
  return detectorParams;
};

/** Editor draft → FilterRequest. Detector params nested (`detectorParams`), logPrice always true. */
export const toFilterRequest = (draft) => ({
  name: (draft.name || '').trim(),
  note: draft.note ? draft.note : null,
  startDate: draft.startDate,
  detectorParams: toDetectorParamsDTO(draft.detectorParams),
  active: !!draft.active,
  scheduleIds: [...(draft.scheduleIds || [])],
  conditions: (draft.conditions || []).map(toConditionDTO),
});

/**
 * BA F5 (stage 4): a version saved with an own min width on a Channel line / width operand that differs from the
 * filter's % Min Width runs as stored; the editor names the old number until the next save. The stored number is
 * kept as `channel.savedOwnMinWidthPct` (editor only, never sent: toChannelSpec takes the known keys).
 */
const markOwnOperandWidths = (conditions, p) => {
  if (p?.[MIN_WIDTH_ATR_KEY] != null || !isNum(p?.minWidthPct)) return conditions;
  conditions.forEach((c) => channelReadsOf(c).forEach((x) => {
    const own = x.isCondition ? null : x.at?.channel?.minWidthPct;
    if (isNum(own) && Math.abs(own - p.minWidthPct) > 1e-12) x.at.channel.savedOwnMinWidthPct = own;
  }));
  return conditions;
};

/** FilterDTO / FilterDefinitionDTO → editor draft (detector params nested in `detectorParams`). */
export const fromFilterDTO = (f, defaults) => {
  const detectorParams = fromDetectorParamsDTO(f?.detectorParams || {}, defaults);
  return {
    id: f?.id ?? null,
    name: f?.name || '',
    note: f?.note || '',
    startDate: f?.startDate ? String(f.startDate).substring(0, 10) : DEFAULT_START_DATE,
    detectorParams,
    active: f?.active ?? true,
    scheduleIds: Array.isArray(f?.scheduleIds) ? f.scheduleIds : [],
    conditions: markOwnOperandWidths(
      Array.isArray(f?.conditions) ? f.conditions.map((c) => withMultipleForms(fromConditionDTO(c))) : [], detectorParams),
    version: f?.version ?? null,
    // stage 4d: the state of each strategy condition's pinned version (derived at read; [] when absent)
    strategyStatus: normalizeStrategyStatus(f?.strategyStatus),
    // A1: the SMA preparation of this filter's lengths (only when they are missing / being computed)
    smaPreparation: normalizeSmaPreparation(f?.smaPreparation),
  };
};

// ---- stage 4d Amendment A1: the SMA preparation started on save ----

/** Statuses of the SMA preparation (A1.2): IDLE (nothing running), WAITING (behind another job), RUNNING. */
export const SMA_PREP_STATUS = Object.freeze({ IDLE: 'IDLE', WAITING: 'WAITING', RUNNING: 'RUNNING' });

const intOr = (v) => (Number.isInteger(v) ? v : null);

/**
 * SmaPreparationDTO (A1.3) `{status, jobId?, lengths {DAY: [100]}, missing {members, of}, done?,
 * total?, startedAt?, lastFinishedAt?, lastError?}` → the same, defaulted (`lengths` only integer
 * lists, upper-case TF keys); null when absent / not an object.
 */
export const normalizeSmaPreparation = (p) => {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const status = Object.values(SMA_PREP_STATUS).includes(p.status) ? p.status : SMA_PREP_STATUS.IDLE;
  const lengths = {};
  if (p.lengths && typeof p.lengths === 'object') {
    Object.entries(p.lengths).forEach(([tf, ns]) => {
      const list = (Array.isArray(ns) ? ns : []).filter((n) => Number.isInteger(n));
      if (list.length) lengths[String(tf).toUpperCase()] = [...new Set(list)].sort((a, b) => a - b);
    });
  }
  const m = p.missing && typeof p.missing === 'object' ? p.missing : null;
  return {
    status,
    jobId: p.jobId ?? null,
    lengths,
    missing: m ? { members: intOr(m.members), of: intOr(m.of) } : null,
    done: intOr(p.done),
    total: intOr(p.total),
    startedAt: strOrNull(p.startedAt),
    lastFinishedAt: strOrNull(p.lastFinishedAt),
    lastError: strOrNull(p.lastError),
  };
};

/** GET /sma-preparation → normalized SmaPreparationDTO (IDLE when the body is empty). */
export const getSmaPreparation = async () => {
  const res = await apiRequest(`${API_BASE_URL}/sma-preparation`, undefined, 'Loading the SMA preparation status failed');
  return normalizeSmaPreparation(await readJson(res)) || normalizeSmaPreparation({ status: SMA_PREP_STATUS.IDLE });
};

/** Statuses of FilterDTO.strategyStatus[] (§5.5). */
export const STRATEGY_STATUS = Object.freeze({
  CURRENT: 'CURRENT', NEWER: 'NEWER', NEWER_UNREADABLE: 'NEWER_UNREADABLE', DELETED: 'DELETED', MISSING: 'MISSING',
});

/**
 * FilterDTO.strategyStatus `[{condition, key, name, currentName?, currentVersion?, readable, deleted,
 * caseDeleted?, status}]` → the same, defaulted; entries without a condition index are dropped.
 */
export const normalizeStrategyStatus = (list) => (Array.isArray(list) ? list : [])
  .filter((s) => s && Number.isInteger(s.condition))
  .map((s) => ({
    condition: s.condition,
    key: strOrNull(s.key),
    name: typeof s.name === 'string' ? s.name : '',
    currentName: strOrNull(s.currentName),
    currentVersion: isNum(s.currentVersion) ? s.currentVersion : null,
    readable: s.readable !== false,
    deleted: s.deleted === true,
    caseDeleted: s.caseDeleted === true,
    status: strOrNull(s.status) || (s.deleted === true ? STRATEGY_STATUS.DELETED : STRATEGY_STATUS.CURRENT),
  }));

const RESULT_STATUSES = new Set(['PASS', 'FAIL', 'NOT_EVALUATED']);

const datePrice = (o) => (o && typeof o === 'object' && dayOf(o.date)
  ? { date: dayOf(o.date), price: isNum(o.price) ? o.price : null } : null);
const intOrNull = (v) => (Number.isInteger(v) ? v : null);

/**
 * StrategyCellDTO (§5.1) → `{state, position, bar, week, signal, lastEntry, lastExit, barsSinceEntry,
 * rule, context, history, sma, note}`, every field defaulted; null when absent (an older backend or
 * a condition that is no strategy).
 */
export const normalizeStrategyCell = (s) => {
  if (!s || typeof s !== 'object') return null;
  const ctx = s.context && typeof s.context === 'object' ? s.context : {};
  const wk = s.week && typeof s.week === 'object' ? s.week : null;
  const sig = s.signal && typeof s.signal === 'object' ? s.signal : null;
  const rule = s.rule && typeof s.rule === 'object' ? s.rule : null;
  const hist = s.history && typeof s.history === 'object' ? s.history : null;
  // the backend's state label: `ENTRY`, `ENTRY_WITHIN 3`, `RULE R1` (StrategyCondDef.stateLabel)
  const stateLabel = strOrNull(s.state);
  return {
    state: stateLabel ? stateLabel.split(' ')[0] : null,
    stateLabel,
    position: s.position === 'LONG' ? 'LONG' : (s.position === 'FLAT' ? 'FLAT' : null),
    bar: dayOf(s.bar),
    week: wk ? { key: dayOf(wk.key), lastDay: dayOf(wk.lastDay), forming: wk.forming === true } : null,
    signal: sig ? {
      type: strOrNull(sig.type), date: dayOf(sig.date), price: isNum(sig.price) ? sig.price : null,
      comment: strOrNull(sig.comment), displayComment: strOrNull(sig.displayComment),
    } : null,
    lastEntry: datePrice(s.lastEntry),
    lastExit: datePrice(s.lastExit),
    barsSinceEntry: intOrNull(s.barsSinceEntry),
    rule: rule ? {
      label: strOrNull(rule.label), signalType: strOrNull(rule.signalType), status: strOrNull(rule.status), reason: strOrNull(rule.reason),
    } : null,
    context: {
      anchor: dayOf(ctx.anchor),
      runFrom: dayOf(ctx.runFrom),
      bars: intOrNull(ctx.bars),
      closedTrades: intOrNull(ctx.closedTrades),
      winning: intOrNull(ctx.winning),
      winSharePct: isNum(ctx.winSharePct) ? ctx.winSharePct : null,
      openPnLPct: isNum(ctx.openPnLPct) ? ctx.openPnLPct : null,
    },
    history: hist ? { needed: intOrNull(hist.needed), have: intOrNull(hist.have) } : null,
    sma: (Array.isArray(s.sma) ? s.sma : []).filter((x) => x && typeof x === 'object').map((x) => ({
      tf: strOrNull(x.tf), n: intOrNull(x.n), kind: strOrNull(x.kind), storedTo: dayOf(x.storedTo),
    })),
    note: strOrNull(s.note),
  };
};

/** Operand result `{v, date, provisional}` → `{value, date, provisional}`. */
const normalizeOperandValue = (o) => (o
  ? { value: isNum(o.v) ? o.v : null, date: o.date ?? null, provisional: !!o.provisional }
  : null);

/**
 * TickerResultDTO `{ticker, name, kind, indicatorSet, status, reason, provisional, lastBarDate, close,
 * flags[], primaryTicker, conditions[]}` → table row. `conditions` are in the filter's condition
 * order: `{label, status, reason, value, left, right, provisional, channel, missingDates, lastBar}`;
 * a comparison with a margin also has `threshold`, the moved right value it was compared with (`right` is the plain one).
 */
export const normalizeResult = (r) => ({
  ticker: r.ticker,
  name: r.name ?? null,
  kind: r.kind ?? null,
  status: RESULT_STATUSES.has(r.status) ? r.status : 'NOT_EVALUATED',
  reason: r.reason ?? null,
  provisional: !!r.provisional,
  lastBarDate: r.lastBarDate ?? null,
  close: isNum(r.close) ? r.close : null,
  flags: Array.isArray(r.flags) ? r.flags.filter(Boolean) : [],
  primaryTicker: r.primaryTicker ?? null,
  indicatorSet: r.indicatorSet ?? null,
  conditions: (Array.isArray(r.conditions) ? r.conditions : []).map((c) => ({
    label: c.label ?? null,
    status: RESULT_STATUSES.has(c.status) ? c.status : 'NOT_EVALUATED',
    reason: c.reason ?? null,
    value: isNum(c.value) ? c.value : null,
    left: normalizeOperandValue(c.left),
    right: normalizeOperandValue(c.right),
    threshold: isNum(c.threshold) ? c.threshold : null,
    provisional: !!c.provisional,
    channel: c.channel ?? null,
    missingDates: c.missingDates ?? null, // CORR: a number of days
    missingDate: dayOf(c.missingDate), // RATE_MISSING: the day whose yield is not loaded
    lastBar: c.lastBar ?? null,
    strategy: normalizeStrategyCell(c.strategy), // stage 4d: a STRATEGY condition's cell
  })),
});

/** DiffDTO `{runId, prevRunId, entered[], exited[], undetermined[], newMembers[], filterChanged}` (ticker strings). */
export const normalizeDiff = (d) => {
  if (!d) return null;
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  return {
    prevRunId: d.prevRunId ?? null,
    entered: list(d.entered),
    exited: list(d.exited),
    undetermined: list(d.undetermined),
    newMembers: list(d.newMembers),
    filterChanged: d.filterChanged ?? null,
  };
};

/**
 * `marketConditions[]` of a run / preview: the conditions that are the same for every ticker, in the filter's order:
 * `{index, status, label, series, seriesName, value, unit, op, threshold, thresholdLabel, valueDate, missingDate,
 * lastValue, lastValueDate, reason, earlierTickers, earlierText}`; `thresholdLabel` when the right side is a rate too;
 * `earlierTickers` / `earlierText`: tickers without a price for the last session, judged by an earlier value;
 * [] when absent (no such condition, an old run or an older backend).
 */
export const normalizeMarketConditions = (list) => (Array.isArray(list) ? list : [])
  .filter((c) => c && RESULT_STATUSES.has(c.status))
  .map((c) => ({
    index: intOrNull(c.index),
    status: c.status,
    label: strOrNull(c.label),
    series: strOrNull(c.series),
    seriesName: strOrNull(c.seriesName),
    value: isNum(c.value) ? c.value : null,
    unit: strOrNull(c.unit),
    op: strOrNull(c.op),
    threshold: isNum(c.threshold) ? c.threshold : null,
    thresholdLabel: strOrNull(c.thresholdLabel),
    valueDate: dayOf(c.valueDate),
    missingDate: dayOf(c.missingDate),
    lastValue: isNum(c.lastValue) ? c.lastValue : null,
    lastValueDate: dayOf(c.lastValueDate),
    reason: strOrNull(c.reason),
    earlierTickers: intOrNull(c.earlierTickers),
    earlierText: strOrNull(c.earlierText),
  }));

/**
 * RunDTO / PreviewDTO → `{..., id, results: row[], diff: normalized | null}`. `results` is null on
 * the wire until DONE / PARTIAL → []. A preview's id is `previewId`.
 */
export const normalizeRun = (run) => {
  if (!run) return null;
  const results = Array.isArray(run.results) ? run.results.map(normalizeResult) : [];
  return {
    ...run,
    id: run.id ?? run.previewId ?? null,
    results,
    marketConditions: normalizeMarketConditions(run.marketConditions),
    diff: run.diff ? normalizeDiff(run.diff) : null,
  };
};

// ---- endpoints ----

/**
 * GET /meta → ScreenerMetaDTO `{metrics[], operandKinds[], ops[], timeframes[], smaMin, smaMax,
 * offsetMin, offsetMax, levelMax, toleranceAbsMax, detectorDefaults, defaultStartDate,
 * schedules[{id, name, enabled, timeFrame, portfolios}], indicators[]}`. The ranges equal the
 * constants above; the UI takes detectorDefaults, defaultStartDate and the schedule names from it.
 * Stage 3b: `operandKinds` and the indicator descriptors are registered in the operand catalog
 * (indicatorCatalog.js), which the operand picker, captions and validation read.
 */
export const getScreenerMeta = async () => {
  const res = await apiRequest(`${API_BASE_URL}/meta`, undefined, 'Loading screener metadata failed');
  const meta = await readJson(res);
  rememberConfirmMeta(meta);
  setIndicatorCatalog({ indicators: meta?.indicators, operandKinds: meta?.operandKinds });
  // editor UX Stage A: operand and metric texts (absent on an old backend → the fallbacks)
  setEditorHelp({ operandHelp: meta?.operandHelp, metricHelp: meta?.metricHelp });
  // stage 4d: the strategy states' texts and the run limits (absent on an older backend → fallbacks)
  setStrategyMeta({ strategyStates: meta?.strategyStates, strategyLimits: meta?.strategyLimits });
  return meta;
};

/**
 * The × ATR unit of a filter's Min Width from /meta `minWidthUnits [{unit, label, min, max, maxExclusive, step,
 * start}]` (stage 4), field by field over the static description; null when the meta does not list it (an older
 * backend: the filter stays % only and the editor shows no unit select, designer_channel_min_width_filters_v1 §2.5).
 */
export const screenerMinWidthAtrUnit = (meta) => {
  const list = Array.isArray(meta?.minWidthUnits) ? meta.minWidthUnits : null;
  const u = list?.find((x) => x && x.unit === CMW_ATR);
  if (!u) return null;
  const n = (v, d) => (isNum(v) ? v : d);
  return {
    unit: CMW_ATR,
    label: typeof u.label === 'string' && u.label ? u.label : CMW_ATR_UNIT.label,
    min: n(u.min, CMW_ATR_UNIT.min),
    max: n(u.max, CMW_ATR_UNIT.max),
    maxExclusive: typeof u.maxExclusive === 'boolean' ? u.maxExclusive : CMW_ATR_UNIT.maxExclusive,
    step: n(u.step, CMW_ATR_UNIT.step),
    start: n(u.start, CMW_ATR_UNIT.start),
  };
};

// ---- stage 4d: live strategy meta (meta.strategyStates / strategyLimits over the fallbacks) ----

let strategyMeta = { states: [], limits: STRATEGY_LIMITS };

/**
 * Registers `strategyStates [{value, label, tooltip, needsBars, needsRule}]` and `strategyLimits
 * {maxRuns, withinBarsMax}` of /meta. Missing / malformed parts keep the fallbacks.
 */
export const setStrategyMeta = ({ strategyStates = null, strategyLimits = null } = {}) => {
  const states = (Array.isArray(strategyStates) ? strategyStates : [])
    .filter((s) => s && typeof s.value === 'string' && s.value)
    .map((s) => ({
      value: s.value,
      label: strOrNull(s.label),
      tooltip: strOrNull(s.tooltip),
      needsBars: s.needsBars === true,
      needsRule: s.needsRule === true,
    }));
  const l = strategyLimits && typeof strategyLimits === 'object' ? strategyLimits : {};
  strategyMeta = {
    states,
    limits: {
      maxRuns: Number.isInteger(l.maxRuns) && l.maxRuns > 0 ? l.maxRuns : STRATEGY_LIMITS.maxRuns,
      withinBarsMin: STRATEGY_LIMITS.withinBarsMin,
      withinBarsMax: Number.isInteger(l.withinBarsMax) && l.withinBarsMax > 0 ? l.withinBarsMax : STRATEGY_LIMITS.withinBarsMax,
    },
  };
};

/** The live strategy meta `{states, limits}` (fallback limits until /meta has loaded). */
export const getStrategyMeta = () => strategyMeta;

/**
 * Error code of a filter version this server cannot read (stage 3b-0b): 409 `{error, message}` on
 * run / PUT / duplicate (and on activating it, minor #57).
 */
export const FILTER_UNREADABLE_CODE = 'FILTER_VERSION_UNREADABLE';

/**
 * FilterDTO as is, with `unreadable` normalized: the backend's reason (string) when this server
 * cannot read the current version (saved by a newer server), else null. Such a filter has
 * `conditions: []`, `evalTf: null` and can only be deactivated or deleted.
 */
export const normalizeFilter = (f) => (f && typeof f === 'object'
  ? {
    ...f,
    unreadable: typeof f.unreadable === 'string' && f.unreadable ? f.unreadable : null,
    strategyStatus: normalizeStrategyStatus(f.strategyStatus),
    smaPreparation: normalizeSmaPreparation(f.smaPreparation),
  }
  : f);

/** GET /filters → FilterDTO[] with `lastRun` (basis, counts, entered / exited) and `unreadable`. */
export const listFilters = async () => {
  const res = await apiRequest(`${API_BASE_URL}/filters`, undefined, 'Loading filters failed');
  const data = await readJson(res);
  return Array.isArray(data) ? data.map(normalizeFilter) : [];
};

/** GET /filters/{id} → FilterDTO; 404. */
export const getFilter = async (id) => {
  const res = await apiRequest(`${API_BASE_URL}/filters/${enc(id)}`, undefined, 'Loading the filter failed');
  return normalizeFilter(await readJson(res));
};

/** POST /filters FilterRequest → 201 FilterDTO (+ warnings); 409 NAME_EXISTS; 400. */
export const createFilter = async (request) => {
  const res = await apiRequest(`${API_BASE_URL}/filters`, { method: 'POST', ...jsonBody(request) }, 'Saving the filter failed');
  return readJson(res);
};

/** PUT /filters/{id} FilterRequest → 200 FilterDTO (version +1 when the definition changed); 404 / 409 / 400. */
export const updateFilter = async (id, request) => {
  const res = await apiRequest(`${API_BASE_URL}/filters/${enc(id)}`, { method: 'PUT', ...jsonBody(request) },
    'Saving the filter failed');
  return readJson(res);
};

/** PATCH /filters/{id} {active?, scheduleIds?, note?} → 200 FilterDTO (version unchanged). */
export const patchFilter = async (id, patch) => {
  const res = await apiRequest(`${API_BASE_URL}/filters/${enc(id)}`, { method: 'PATCH', ...jsonBody(patch) },
    'Updating the filter failed');
  return normalizeFilter(await readJson(res));
};

/** POST /filters/{id}/duplicate {name?} → 201 FilterDTO; 409 NAME_EXISTS; 404. */
export const duplicateFilter = async (id, name) => {
  const res = await apiRequest(`${API_BASE_URL}/filters/${enc(id)}/duplicate`, { method: 'POST', ...jsonBody({ name }) },
    'Duplicating the filter failed');
  return readJson(res);
};

/** DELETE /filters/{id} → 204 (soft delete: runs and versions stay). */
export const deleteFilter = async (id) => {
  await apiRequest(`${API_BASE_URL}/filters/${enc(id)}`, { method: 'DELETE' }, 'Deleting the filter failed');
};

/** POST /filters/{id}/runs → 202 {runId}; 409 {runId, error} (this filter is queued / running). */
export const runFilterNow = async (id) => {
  const res = await apiRequest(`${API_BASE_URL}/filters/${enc(id)}/runs`, { method: 'POST' }, 'Run now failed');
  return readJson(res);
};

/** GET /filters/{id}/runs?limit= → RunSummaryDTO[], newest first. */
export const listFilterRuns = async (id, limit = 20) => {
  const res = await apiRequest(`${API_BASE_URL}/filters/${enc(id)}/runs?${new URLSearchParams({ limit: String(limit) })}`,
    undefined, 'Loading runs failed');
  const data = await readJson(res);
  return Array.isArray(data) ? data : [];
};

/** GET /runs/{id} → RunDTO (status, done/total, definition, conditionLabels; results + diff when DONE / PARTIAL), normalized. */
export const getRun = async (runId) => {
  const res = await apiRequest(`${API_BASE_URL}/runs/${enc(runId)}`, undefined, 'Loading the run failed');
  return normalizeRun(await readJson(res));
};

/** GET /runs/{id}/diff → DiffDTO, normalized; 404; 409 while the run is going. */
export const getRunDiff = async (runId) => {
  const res = await apiRequest(`${API_BASE_URL}/runs/${enc(runId)}/diff`, undefined, 'Loading the diff failed');
  return normalizeDiff(await readJson(res));
};

/** GET /latest → the latest run of every active filter (RunSummaryDTO[]). */
export const getLatestRuns = async () => {
  const res = await apiRequest(`${API_BASE_URL}/latest`, undefined, 'Loading the latest runs failed');
  const data = await readJson(res);
  return Array.isArray(data) ? data : [];
};

/**
 * POST /preview {filter: FilterRequest (name optional), asOf?: 'YYYY-MM-DDTHH:mm:ss' (New York wall
 * clock), tickers?: string[] (only these tickers, members or not)} → 202 {previewId};
 * 409 PREVIEW_RUNNING; 400.
 */
export const startPreview = async (filterRequest, asOf = null, tickers = null) => {
  const body = { filter: filterRequest };
  if (asOf) body.asOf = asOf;
  if (Array.isArray(tickers) && tickers.length) body.tickers = tickers;
  const res = await apiRequest(`${API_BASE_URL}/preview`, { method: 'POST', ...jsonBody(body) }, 'Preview failed to start');
  return readJson(res);
};

/** GET /preview/{id} → status + results (kept in memory, last 5), normalized; 404. */
export const getPreview = async (previewId) => {
  const res = await apiRequest(`${API_BASE_URL}/preview/${enc(previewId)}`, undefined, 'Loading the preview failed');
  return normalizeRun(await readJson(res));
};

/**
 * POST /preview/{id}/cancel → 202 (D-S7): the pool stops starting tickers; the preview ends
 * CANCELLED with the rows done so far. 404 = unknown / already gone (treated as done by the caller).
 */
export const cancelPreview = async (previewId) => {
  await apiRequest(`${API_BASE_URL}/preview/${enc(previewId)}/cancel`, { method: 'POST' }, 'Cancelling the preview failed');
};

// ---- missing prices of a run / preview (architect_filter_missing_data_v1 §4.4) ----

const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);

/**
 * FilterDataStatusDTO → `{expectedDay, basisDay, checked, notEvaluated, behind {count, lastDay,
 * sample[]}, historyPending, noNewer {count, sample[]}, other [{reason, count}], rerun, job {jobId,
 * done, total} | null}`; absent parts are 0 / [] / null.
 */
export const normalizeDataStatus = (s) => {
  if (!s || typeof s !== 'object') return null;
  return {
    expectedDay: s.expectedDay ?? null,
    basisDay: s.basisDay ?? null,
    checked: count(s.checked),
    notEvaluated: count(s.notEvaluated),
    behind: { count: count(s.behind?.count), lastDay: s.behind?.lastDay ?? null, sample: texts(s.behind?.sample) },
    historyPending: count(s.historyPending),
    noNewer: { count: count(s.noNewer?.count), sample: texts(s.noNewer?.sample) },
    other: (Array.isArray(s.other) ? s.other : []).filter((o) => o?.reason && count(o.count) > 0),
    rerun: s.rerun === true,
    job: s.job?.jobId ? { jobId: s.job.jobId, done: count(s.job.done), total: count(s.job.total) } : null,
  };
};

const sourceUrl = ({ kind, id }) => `${API_BASE_URL}/${kind === 'preview' ? 'preview' : 'runs'}/${enc(id)}`;

/**
 * GET /runs/{id}/data-status or /preview/{id}/data-status, normalized; 404 unknown id (or an older
 * backend); 409 while it is not finished. `source` = `{kind: 'run' | 'preview', id}`. A background
 * check: its failure is not recorded as the user's last problem.
 */
export const getDataStatus = async (source) => {
  const res = await apiRequest(`${sourceUrl(source)}/data-status`, undefined, 'Checking the prices failed', { record: false });
  return normalizeDataStatus(await readJson(res));
};

/**
 * POST /runs/{id}/download-prices or /preview/{id}/download-prices → 202 `{jobId, tickers}`, 200
 * `{tickers: 0}` (nothing is behind); 409 `{jobId?, error}`: another download (its id) or a data change.
 */
export const downloadMissingPrices = async (source) => {
  const res = await apiRequest(`${sourceUrl(source)}/download-prices`, { method: 'POST' }, 'The download did not start');
  return readJson(res);
};

// ---- stage 4d: strategy conditions ----

const tfList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);

/**
 * StrategyConditionDraftDTO (§2.3) → `{condition (editor shape), strategy {key, id, name, version,
 * currentVersion, deleted, positionDependent, rules[{label, signalType, displayLabel}], params[{name,
 * value, min, max, step, fromCase, axis}], runTimeFrames[], smaLengths {tf: n[]}, smaCoverage[{tf, n,
 * stored, total}]}, source {caseId, caseName, ticker, startDate, endDate, tradeStart, trades,
 * inUniverse} | null, warnings[], warningItems[]}`.
 */
export const normalizeStrategyDraft = (d) => {
  if (!d || typeof d !== 'object') return null;
  const s = d.strategy && typeof d.strategy === 'object' ? d.strategy : {};
  const parsed = parseStrategyKey(s.key || d.condition?.strategy?.key);
  const src = d.source && typeof d.source === 'object' && d.source.caseId != null ? d.source : null;
  const condition = d.condition ? fromConditionDTO(d.condition) : null;
  return {
    condition,
    strategy: {
      key: strOrNull(s.key) || condition?.strategy?.key || null,
      id: parsed?.id ?? null,
      name: typeof s.name === 'string' ? s.name : (condition?.strategy?.name || ''),
      version: isNum(s.version) ? s.version : (parsed?.version ?? null),
      currentVersion: isNum(s.currentVersion) ? s.currentVersion : null,
      deleted: s.deleted === true,
      positionDependent: s.positionDependent === true,
      rules: (Array.isArray(s.rules) ? s.rules : []).filter((r) => r && typeof r.label === 'string').map((r) => ({
        label: r.label, signalType: strOrNull(r.signalType), displayLabel: strOrNull(r.displayLabel),
      })),
      params: (Array.isArray(s.params) ? s.params : []).filter((p) => p && typeof p.name === 'string').map((p) => ({
        name: p.name,
        value: isNum(p.value) ? p.value : null,
        min: isNum(p.min) ? p.min : null,
        max: isNum(p.max) ? p.max : null,
        step: isNum(p.step) ? p.step : null,
        fromCase: p.fromCase === true,
        axis: p.axis !== false,
      })),
      runTimeFrames: tfList(s.runTimeFrames),
      smaLengths: s.smaLengths && typeof s.smaLengths === 'object' ? s.smaLengths : {},
      smaCoverage: (Array.isArray(s.smaCoverage) ? s.smaCoverage : []).filter((x) => x && typeof x === 'object').map((x) => ({
        tf: strOrNull(x.tf), n: isNum(x.n) ? x.n : null, stored: isNum(x.stored) ? x.stored : null, total: isNum(x.total) ? x.total : null,
      })),
      // A1: next to smaCoverage (read on the strategy part, or at the top level of the draft)
      smaPreparation: normalizeSmaPreparation(s.smaPreparation ?? d.smaPreparation),
    },
    source: src ? {
      caseId: src.caseId,
      caseName: strOrNull(src.caseName),
      ticker: strOrNull(src.ticker),
      startDate: dayOf(src.startDate),
      endDate: dayOf(src.endDate),
      tradeStart: dayOf(src.tradeStart),
      trades: isNum(src.trades) ? src.trades : null,
      inUniverse: src.inUniverse !== false,
    } : null,
    warnings: (Array.isArray(d.warnings) ? d.warnings : []).filter((w) => typeof w === 'string' && w),
    warningItems: warningEntries(d.warnings, d.warningItems),
  };
};

/**
 * The StrategyConditionDraft request: `key` (a strategy version) or `caseId` (its single constructed
 * strategy at the reconciled point), `tf` / `state` when given, `carryValues` ("Update to vN": names
 * still present keep their value).
 */
export const strategyDraftRequestOf = ({ key = null, caseId = null, tf = null, state = null, carryValues = null } = {}) => {
  const body = {};
  if (caseId != null) body.caseId = Number(caseId);
  else if (key) body.key = key;
  if (tf) body.tf = tf;
  if (state) body.state = state;
  if (carryValues && typeof carryValues === 'object') body.carryValues = valuesMap(carryValues);
  return body;
};

/**
 * POST /strategy-condition (pure, never writes) → normalized StrategyConditionDraftDTO. 400
 * STRATEGY_SOURCE (a WATCH case, 0 / 2+ constructed strategies, a class strategy) with `path` /
 * `reason`; 404 unknown strategy / case; 409 STRATEGY_VERSION_UNREADABLE.
 */
export const buildStrategyCondition = async (req, { signal } = {}) => {
  const res = await apiRequest(`${API_BASE_URL}/strategy-condition`,
    { method: 'POST', ...jsonBody(strategyDraftRequestOf(req)), signal }, 'Loading the strategy failed');
  return normalizeStrategyDraft(await readJson(res));
};

const backtestConfigQuery = (ticker, conditionIndex) => new URLSearchParams({ ticker, condition: String(conditionIndex) });

/**
 * GET /runs/{runId}/backtest-config?ticker=&condition=<i> → the StrategiesConfigDTO the condition's
 * cell was computed from (C, §5.3: ticker, timeFrame, startDate = run from, endDate = basis day
 * 23:59:59, longOnly, {key: ParamVO(value)}). 404 run / ticker / not a strategy condition; 409
 * STRATEGY_DELETED (Q-A1: the Backtest refuses a deleted strategy).
 */
export const getRunBacktestConfig = async (runId, ticker, conditionIndex) => {
  const res = await apiRequest(`${API_BASE_URL}/runs/${enc(runId)}/backtest-config?${backtestConfigQuery(ticker, conditionIndex)}`,
    undefined, 'Loading the Backtest setup failed');
  return readJson(res);
};

/** GET /preview/{id}/backtest-config?ticker=&condition=<i> → as getRunBacktestConfig, for an unsaved preview. */
export const getPreviewBacktestConfig = async (previewId, ticker, conditionIndex) => {
  const res = await apiRequest(`${API_BASE_URL}/preview/${enc(previewId)}/backtest-config?${backtestConfigQuery(ticker, conditionIndex)}`,
    undefined, 'Loading the Backtest setup failed');
  return readJson(res);
};

/** GET /queue → the current and the waiting runs. */
export const getRunQueue = async () => {
  const res = await apiRequest(`${API_BASE_URL}/queue`, undefined, 'Loading the run queue failed');
  return readJson(res);
};
