// src/components/universeScreener/strategyConditionFormat.js
//
// Constructor stage 4d "strategy as a screener condition" (screener logs/agents/
// architect_constructor_stage4d_v2.md §1, §3.4, §5; designer_constructor_stage4d_v1.md §2, §5, §6):
// the pure parts of the STRATEGY condition - state texts, the code caption, the run key and the run
// limit, the row's run-from / status facts, the result cell, the context columns, the week used, the
// run notes and the "about N s left" estimate. The server is the authority for every result; nothing
// here recomputes a strategy.
import { featureLimit, isTimeframe, limitText, timeframeLabel } from '../../api/timeframes';
import {
  STRATEGY_TYPE, STRATEGY_STATE_VALUES, STRATEGY_STATUS, getStrategyMeta, parseStrategyKey,
} from '../../api/screenerApi';
import { isMinWidthParam, minWidthParamLabel, MIN_WIDTH_PARAM_TOOLTIP } from '../strategyConstructor/channelMinWidth';
import { confirmParamLabel, confirmParamTooltip } from '../strategyConstructor/channelConfirm';
import { conditionSpecOf, indicatorParamTooltip, numberLabel } from '../strategyConstructor/indicatorParams';

// ---- states ----

/** Designer §2.4: plain label first, the code word in brackets; option title. */
const STATE_TEXTS = Object.freeze({
  ENTRY: { label: 'Bought on the basis bar (entry)', tooltip: 'The strategy opened a long on the basis bar (at its close).' },
  EXIT: { label: 'Sold on the basis bar (exit)', tooltip: 'The strategy closed its long on the basis bar (a sell rule, or a sell-short rule closing the long).' },
  IN_LONG: { label: 'Holding a long after the basis bar', tooltip: 'In a long after the basis bar, including a buy on that bar.' },
  FLAT: { label: 'Not in a long', tooltip: 'No long after the basis bar (also when a sell-short rule fired: the screener runs long only).' },
  ENTRY_WITHIN: { label: 'Bought within the last … bars, still holding', tooltip: 'Bought on one of the last k bars up to the basis bar and still in that long. 1 = bought on the basis bar.' },
  RULE: { label: 'A rule passes on the basis bar', tooltip: "The conditions of one rule hold on the basis bar, whether or not it made a trade (e.g. the buy rule passes while the strategy is already long)." },
});

/** The state options `[{value, label, tooltip, needsBars, needsRule}]`: /meta's texts over the fallbacks. */
export const strategyStateOptions = () => {
  const live = new Map(getStrategyMeta().states.map((s) => [s.value, s]));
  return STRATEGY_STATE_VALUES.map((v) => ({
    value: v,
    label: live.get(v)?.label || STATE_TEXTS[v].label,
    tooltip: live.get(v)?.tooltip || STATE_TEXTS[v].tooltip,
    needsBars: v === 'ENTRY_WITHIN',
    needsRule: v === 'RULE',
  }));
};

export const STRATEGY_TEXTS = Object.freeze({
  heading: 'Checks the state of one of your constructed strategies on each ticker: bought on the basis bar, holding, sold, or a rule passing. The strategy is run on every ticker of the universe (long only).',
  addButton: 'Check the state of one of your constructed strategies on each ticker: bought today, holding, sold, or a rule passing. The strategy is run on every ticker of the universe (long only).',
  runsInfo: 'Each different strategy setup (strategy, version, parameter values, timeframe, run-from date) is one run over the whole universe, about 40 s. Conditions with the same setup and a different state share one run. At most 3 runs in a filter.',
  addDisabled: '3 strategy runs already — the most in a filter (each takes about 40 s on the universe). Reuse one: a condition with the same strategy setup and another state costs nothing.',
  strategy: 'One of your constructed strategies (Strategy Constructor). The condition pins the version you pick: later versions do not change it until you switch.',
  version: 'The version the condition runs. A newer version is offered as “Use vN”; the condition never switches by itself.',
  values: "Defaults: the strategy's default value of every parameter. Saved case: the best values an optimization found; the values are copied into the filter, so later changes to the strategy or the case don't change this condition. There is no grid here: the screener doesn't optimize.",
  tf: 'The bars the strategy runs on. Day: up to the basis day. A longer timeframe: the period of the basis day (its week, its month) while it is still open (provisional, its bars up to the basis day), else the last closed one. A strategy condition makes the whole filter a Day filter.',
  state: "What the strategy's own run shows on the basis bar. Entry / exit / holding look at the trades it made; 'a rule passes' looks at the rule's conditions only.",
  bars: '1 to 20 bars of the timeframe, the basis bar included.',
  rule: "Checks this rule's conditions on the basis bar with the strategy's own trade (rules that read the open trade see the strategy's position).",
  runFrom: 'The strategy runs on each ticker from this date (or from the ticker\'s first bar, if later) to the basis day. It is a fixed date, not a moving window: then yesterday\'s signals never change without new data. An earlier date gives a slower run and less dependence on where the run started. Changing it can change today\'s answer for some tickers (in tests: about 4–12 % of the universe).',
  help: 'Runs the strategy on every ticker from the run-from date to the basis day, long only, and checks its trades on the basis bar. About 40 s for the universe.',
  context: 'From the same run of the strategy on this ticker, from the run-from date to the basis day. For your information only: they are not part of the condition, and picking the best rows by them is a selection bias (many tickers, one strategy).',
  caseTicker: "The case's values were optimized on this ticker; its results here are in-sample.",
  backtest: 'Open this ticker in the Strategy Backtester with the strategy, values and dates of the condition (prepares the full indicator set first when the ticker has only the minimal one).',
  backtestDeleted: 'The strategy was deleted in the Constructor: the screener still runs its stored version, but the Backtester cannot open it.',
});

export const isStrategyCondition = (c) => c?.type === STRATEGY_TYPE;

// ---- rows ----

/** An empty strategy condition (no strategy yet; DAY, ENTRY, run from = the filter start). */
export const newStrategyCondition = () => ({
  type: STRATEGY_TYPE,
  tf: 'DAY',
  strategy: { key: null, name: '', values: {}, state: 'ENTRY', bars: 3, rule: null, anchor: null, source: null },
});

/** `v1` of the pinned key, or ''. */
export const strategyVersionText = (key) => {
  const k = parseStrategyKey(key);
  return k ? `v${k.version}` : '';
};

/** The run-from date in effect: the explicit anchor, else the filter's start date (Q-A5 / D-S2). */
export const effectiveAnchor = (c, filterStart) => c?.strategy?.anchor || filterStart || null;

/**
 * The run key of a condition (§3.3): one run per distinct (key, values, tf, effective anchor);
 * null for a condition without a strategy yet.
 */
export const strategyRunKey = (c, filterStart) => {
  if (!isStrategyCondition(c) || !c.strategy?.key) return null;
  const v = c.strategy.values || {};
  const values = Object.keys(v).sort().map((k) => `${k}=${Number(v[k])}`).join(',');
  return `${c.strategy.key}|${values}|${c.tf}|${effectiveAnchor(c, filterStart) || ''}`;
};

/**
 * Distinct runs of a filter's conditions: `{count, runIndex: (number|null)[], firstOf: number[]}` -
 * `runIndex[i]` = the 0-based run a condition belongs to (null: no strategy / no strategy yet),
 * `firstOf[r]` = the first condition of run r.
 */
export const strategyRuns = (conditions, filterStart) => {
  const keys = [];
  const firstOf = [];
  const runIndex = (conditions || []).map((c, i) => {
    const k = strategyRunKey(c, filterStart);
    if (k == null) return null;
    let r = keys.indexOf(k);
    if (r < 0) { keys.push(k); firstOf.push(i); r = keys.length - 1; }
    return r;
  });
  return { count: keys.length, runIndex, firstOf };
};

/** Every strategy condition counts toward the "+ Strategy" limit (a row without a strategy reserves one). */
export const strategyRowCount = (conditions) => (conditions || []).filter(isStrategyCondition).length;

/** Designer §2.6 / §6: the time hint of a filter with strategy runs ('' without). */
export const strategyTimeHint = (runs) => {
  if (!runs) return '';
  const t = runs === 1 ? 'about 40 s' : runs === 2 ? 'about 1½ min' : 'about 2 min';
  return `${runs} strategy run${runs === 1 ? '' : 's'}: ${t} for the universe. Try a few tickers in “Only tickers” first.`;
};

/** The ordinal `S1`, `S2` of a strategy condition among the filter's strategy conditions (by position). */
export const strategyOrdinal = (conditions, i) => {
  let n = 0;
  for (let j = 0; j <= i && j < (conditions || []).length; j += 1) if (isStrategyCondition(conditions[j])) n += 1;
  return isStrategyCondition(conditions?.[i]) ? n : null;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const ANCHOR_MIN = '2000-01-01';

/**
 * Client copy of FilterValidator.strategyCondition (§2.1) + the run limit; the row adds the checks
 * that need the version (rule exists, TF allowed). `today` = the exchange's today (YYYY-MM-DD).
 */
export const validateStrategyCondition = (c, { today = null } = {}) => {
  const errs = [];
  const s = c.strategy || {};
  const limits = getStrategyMeta().limits;
  if (!s.key) errs.push('choose a strategy');
  else if (!parseStrategyKey(s.key)) errs.push(`unknown strategy key ${s.key}`);
  const limit = isTimeframe(c.tf) ? featureLimit('SCREENER', c.tf) : null;
  if (limit || !isTimeframe(c.tf)) errs.push(`${timeframeLabel(c.tf) || 'This timeframe'} is not available here${limit ? `: ${limitText(limit)}` : '.'}`);
  if (!STRATEGY_STATE_VALUES.includes(s.state)) errs.push('choose the state on the basis bar');
  if (s.state === 'ENTRY_WITHIN') {
    const b = Number(s.bars);
    if (s.bars === '' || s.bars == null || !Number.isInteger(b) || b < limits.withinBarsMin || b > limits.withinBarsMax) {
      errs.push(`the number of bars must be a whole number from ${limits.withinBarsMin} to ${limits.withinBarsMax}`);
    }
  }
  if (s.state === 'RULE') {
    if (!s.rule) errs.push(`pick a rule of «${s.name || 'the strategy'}» ${strategyVersionText(s.key)}`.trim());
    else if (!/^R[1-9][0-9]?$/.test(s.rule)) errs.push(`unknown rule ${s.rule}`);
  }
  if (s.anchor != null && s.anchor !== '') {
    if (!DATE_RE.test(s.anchor) || s.anchor < ANCHOR_MIN || (today && s.anchor > today)) {
      errs.push(`the run-from date must be a date from ${ANCHOR_MIN} and can't be in the future`);
    }
  }
  return errs;
};

/**
 * The run-limit error of each condition (array parallel to `conditions`, null = fine): every
 * condition of a run past the limit.
 */
export const runLimitErrors = (conditions, filterStart) => {
  const { maxRuns } = getStrategyMeta().limits;
  const { runIndex, firstOf } = strategyRuns(conditions, filterStart);
  return runIndex.map((r) => {
    if (r == null || r < maxRuns) return null;
    const reuse = firstOf[0] != null ? ` Use the same strategy setup as condition ${firstOf[0] + 1} with another state, or remove a strategy condition.` : '';
    return `this would be strategy run ${r + 1}; at most ${maxRuns} in a filter (about 40 s each).${reuse}`;
  });
};

/** The code caption (backend ConditionDef.label, §1.2): `STRATEGY Constructed:54@1 DAY ENTRY_WITHIN 3 FROM 2020-01-01`. */
export const strategyCodeCaption = (c) => {
  const s = c?.strategy || {};
  let out = `STRATEGY ${s.key || '?'} ${c?.tf || '?'} ${s.state || '?'}`;
  if (s.state === 'ENTRY_WITHIN') out += ` ${s.bars === '' || s.bars == null ? '?' : Number(s.bars)}`;
  if (s.state === 'RULE') out += ` ${s.rule || '?'}`;
  if (s.anchor) out += ` FROM ${s.anchor}`;
  return out;
};

const SHORT_STATE = Object.freeze({
  ENTRY: () => 'bought today',
  EXIT: () => 'sold today',
  IN_LONG: () => 'holding',
  FLAT: () => 'flat',
  ENTRY_WITHIN: (s) => `bought ≤${s.bars === '' || s.bars == null ? '?' : Number(s.bars)} bars`,
  RULE: (s) => `${s.rule || 'R?'} passes`,
});

/** Results column header (designer §5.2): `S1 bought today`, `S2 holding`, `S1 R1 passes`, `S1 bought ≤3 bars`. */
export const strategyShort = (c, ordinal) => {
  const s = c?.strategy || {};
  const f = SHORT_STATE[s.state];
  return `S${ordinal ?? '?'} ${f ? f(s) : (s.state || '?')}`;
};

/** The second header line: `fitted on QQQ` (values of a case) or `defaults`. */
export const strategyValuesLine = (c) => {
  const src = c?.strategy?.source;
  return src?.caseId != null ? `fitted on ${src.ticker || `case #${src.caseId}`}` : 'defaults';
};

// ---- the row: cases of a strategy ----

const fmtDayOf = (d) => (typeof d === 'string' && d.length >= 10 ? d.substring(0, 10) : (d || '?'));
const pluralOf = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const signedPct = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} %` : null);

/**
 * The case options of a strategy (designer §2.3): OPTIMIZATION cases whose constructed key is of this
 * strategy (any version); a case with 2+ constructed strategies is listed disabled.
 */
export const strategyCaseOptions = (cases, strategyId) => (cases || [])
  .filter((c) => c && c.id != null && (c.source == null || c.source === 'OPTIMIZATION'))
  .map((c) => {
    const keys = (Array.isArray(c.strategyKeys) ? c.strategyKeys : []).filter((k) => parseStrategyKey(k) != null);
    const own = keys.map(parseStrategyKey).filter((k) => k && k.id === strategyId);
    if (!own.length) return null;
    const head = [`#${c.id}`, c.ticker, timeframeLabel(c.timeframe), `${fmtDayOf(c.startDate)}…${fmtDayOf(c.endDate)}`].filter(Boolean).join(' ');
    const stats = [c.trades != null ? pluralOf(c.trades, 'trade') : null, signedPct(c.longPnlPercent), `v${own[0].version}`].filter(Boolean).join(' · ');
    const multi = keys.length > 1;
    return {
      value: String(c.id),
      caseId: c.id,
      version: own[0].version,
      label: `${head} · ${stats}${multi ? ` — ${keys.length} strategies in the case (not supported)` : ''}`,
      disabled: multi,
      title: c.name || undefined,
      row: c,
    };
  })
  .filter(Boolean);

// ---- the row: status of the pinned version ----

/**
 * The status of a condition's pinned version: the filter's `strategyStatus` entry for this condition
 * when the key still matches, else derived from the version info of the draft endpoint
 * (`currentVersion`, `deleted`). → `{status, currentVersion}` or null (current / unknown).
 */
export const pinnedStatusOf = (c, index, strategyStatus = [], info = null) => {
  const key = c?.strategy?.key;
  if (!key) return null;
  const st = (strategyStatus || []).find((s) => s.condition === index && (s.key == null || s.key === key));
  if (st && st.status !== STRATEGY_STATUS.CURRENT) return { status: st.status, currentVersion: st.currentVersion };
  if (st) return null;
  const k = parseStrategyKey(key);
  if (info?.deleted) return { status: STRATEGY_STATUS.DELETED, currentVersion: null };
  if (k && info?.currentVersion != null && info.currentVersion > k.version) {
    return { status: STRATEGY_STATUS.NEWER, currentVersion: info.currentVersion };
  }
  return null;
};

/** The SMA coverage warning of the version info, or null when every needed length is stored for every member. */
export const smaCoverageText = (info) => {
  const rows = (info?.smaCoverage || []).filter((x) => x.n != null && x.total != null && x.stored != null && x.stored < x.total);
  if (!rows.length) return null;
  const parts = rows.map((x) => `${timeframeLabel(x.tf || 'DAY')} SMA ${x.n} is stored for ${x.stored} of ${x.total} universe members`);
  return `${parts.join('; ')}. The others are not evaluated until it is computed: saving the active filter starts that in the background.`;
};

// ---- Amendment A1: the SMA preparation started on save ----

const PREP_ACTIVE = new Set(['RUNNING', 'WAITING']);
/** Is the preparation running or waiting (the UI polls then)? */
export const prepActive = (prep) => !!prep && PREP_ACTIVE.has(prep.status);

/** `{tf: [n]}` → `[{tf, n}]`. */
const lengthPairs = (lengths) => Object.entries(lengths || {})
  .flatMap(([tf, ns]) => (Array.isArray(ns) ? ns : []).map((n) => ({ tf: String(tf).toUpperCase(), n })));

/** `SMA 100 (day)`, `SMA 50 (day) and SMA 20 (week)`. */
export const smaListText = (pairs) => {
  const parts = (pairs || []).map((x) => `SMA ${x.n}${x.tf ? ` (${String(x.tf).toLowerCase()})` : ''}`);
  if (parts.length <= 1) return parts[0] || 'SMA';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
};

/**
 * The preparation's lengths that a condition needs (the version info's `smaLengths {tf: [n]}`);
 * all of the preparation's lengths when the needs are unknown. → `[{tf, n}]`.
 */
export const prepLengthsFor = (prep, needs = null) => {
  const all = lengthPairs(prep?.lengths);
  if (!needs || typeof needs !== 'object') return all;
  const want = new Set(lengthPairs(needs).map((x) => `${x.tf}:${x.n}`));
  return all.filter((x) => want.has(`${x.tf}:${x.n}`));
};

/** `57 / 182` of a running job, else ''. */
const progressText = (prep) => (prep?.done != null && (prep.total ?? prep.missing?.members) != null
  ? `${prep.done} / ${prep.total ?? prep.missing.members}` : '');

/**
 * The editor's coverage line under A1 (A1.4), or null when the preparation does not concern this
 * condition (then the stored-coverage line stays):
 * RUNNING `SMA 100 (day) is being computed for 182 of 206 members… 57 / 182`;
 * WAITING `SMA 100 (day) will be computed when the current download finishes`;
 * IDLE with missing members (a failed job) `SMA 100 (day) is not stored for 182 of 206 members. …`.
 */
export const smaPreparationText = (prep, needs = null) => {
  if (!prep) return null;
  const pairs = prepLengthsFor(prep, needs);
  if (!pairs.length) return null;
  const sma = smaListText(pairs);
  const m = prep.missing;
  const of = m?.members != null && m?.of != null ? ` for ${m.members} of ${m.of} members` : '';
  if (prep.status === 'RUNNING') {
    const p = progressText(prep);
    return { tone: 'blue', text: `${sma} ${pairs.length > 1 ? 'are' : 'is'} being computed${of}…${p ? ` ${p}` : ''}` };
  }
  if (prep.status === 'WAITING') {
    // A1.4 wording: no timeframe word here
    return { tone: 'blue', text: `${smaListText(pairs.map((x) => ({ n: x.n })))} will be computed when the current download finishes` };
  }
  if (m?.members) {
    return {
      tone: 'amber',
      text: `${sma} ${pairs.length > 1 ? 'are' : 'is'} not stored${of}${prep.lastError ? ` (the last computation failed: ${prep.lastError})` : ''}. `
        + 'Use “Recalc indicators” in the Universe tab, or save the filter again to retry.',
    };
  }
  return null;
};

/**
 * F10: the save notice's messages. While the preparation is active, the server's
 * `STRATEGY_SMA_NOT_STORED` warnings ("stored for 0 of 206 … Saving an active filter computes it")
 * become one editor-line text ("… is being computed …"). `entries` = warningEntries(). → string[].
 */
export const saveWarningMessages = (entries, prep) => {
  const list = entries || [];
  const prepLine = prepActive(prep) ? smaPreparationText(prep) : null;
  if (!prepLine) return list.map((w) => w.message);
  const out = [];
  let replaced = false;
  list.forEach((w) => {
    if (w.code !== 'STRATEGY_SMA_NOT_STORED') out.push(w.message);
    else if (!replaced) {
      replaced = true;
      out.push(`${prepLine.text}.`);
    }
  });
  return out;
};

/**
 * A1.4 result cell of an `SMA_NOT_STORED` / `SMA_STALE` condition while its lengths are being
 * prepared or after the preparation finished in this session: `{line2, detail}` or null (the plain
 * reason text then). `finished` = this page saw the preparation go from active to IDLE.
 */
export const smaPrepCellText = (cr, prep, finished = false) => {
  if (!cr || !['SMA_NOT_STORED', 'SMA_STALE'].includes(cr.reason) || !prep) return null;
  const cellPairs = (cr.strategy?.sma || []).filter((x) => x.n != null).map((x) => ({ tf: x.tf || 'DAY', n: x.n }));
  const prepKeys = new Set(lengthPairs(prep.lengths).map((x) => `${x.tf}:${x.n}`));
  const hit = cellPairs.filter((x) => prepKeys.has(`${String(x.tf).toUpperCase()}:${x.n}`));
  if (cellPairs.length && !hit.length) return null;
  const sma = smaListText(hit.length ? hit.map((x) => ({ n: x.n })) : lengthPairs(prep.lengths).map((x) => ({ n: x.n })));
  if (prep.status === 'RUNNING') {
    const p = progressText(prep);
    return { line2: `${sma} is being computed…${p ? ` (${p})` : ''}`, detail: `${sma} is being computed for the universe now (a background job started when the filter was saved). Run the filter again when it finishes.` };
  }
  if (prep.status === 'WAITING') {
    // A1.4: the same cell text while waiting (no progress yet); the tooltip says why
    return { line2: `${sma} is being computed…`, detail: `${sma} will be computed when the current download finishes. Run the filter again afterwards.` };
  }
  if (finished && !prep.lastError) {
    return { line2: `${sma} ready - run the filter again`, detail: `${sma} has been computed since this run. Run the filter again to evaluate this ticker.` };
  }
  return null;
};

// ---- the result cell (designer §5.1) ----

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** `11-25` of `2026-11-25`. */
export const shortDay = (d) => (typeof d === 'string' && d.length >= 10 ? d.substring(5, 10) : (d || '?'));
/** `469.24`, `1,086.81`. */
export const fmtPrice = (v) => (isNum(v)
  ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '—');
const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** Reason texts of a strategy cell (line 2), with the lengths / rule from the cell. */
export const strategyReasonText = (cr, reasonText) => {
  const s = cr?.strategy;
  const r = cr?.reason;
  if (!r) return '';
  const smas = (s?.sma || []).filter((x) => x.n != null);
  const smaList = smas.map((x) => `SMA ${x.n}${x.tf && x.tf !== 'DAY' ? ` (${x.tf.toLowerCase()})` : ''}`).join(', ');
  if (r === 'SMA_NOT_STORED') return smaList ? `${smaList} not stored` : 'SMA not stored';
  if (r === 'SMA_STALE') return smaList ? `${smaList} out of date` : 'SMA out of date';
  if (r === 'STRATEGY_ERROR') return 'the strategy failed on this ticker';
  if (cr.status === 'NOT_EVALUATED' && s?.rule?.label) return `${s.rule.label}: ${reasonText(s.rule.reason || r)}`;
  return reasonText(r);
};

/** The long reason (tooltip) of SMA / history reasons, or null. */
export const strategyReasonDetail = (cr) => {
  const s = cr?.strategy;
  if (!s) return null;
  if (cr.reason === 'SMA_NOT_STORED') {
    const list = s.sma.filter((x) => x.kind !== 'STALE').map((x) => `SMA ${x.n}`).join(', ') || 'an SMA';
    return `The strategy needs ${list}, which is not stored for this ticker yet. Saving the active filter computes it in the background.`;
  }
  if (cr.reason === 'SMA_STALE') {
    return s.sma.map((x) => `Stored SMA ${x.n} ends on ${x.storedTo || '?'}, before the basis day.`).join(' ')
      + ' Saving the active filter updates it in the background.';
  }
  if (cr.reason === 'INSUFFICIENT_HISTORY' && s.history) {
    return `The strategy needs ${s.history.needed ?? '?'} bars before it can trade; this ticker has ${s.history.have ?? '?'}.`;
  }
  if (cr.status === 'NOT_EVALUATED' && s.rule?.label) {
    return `Rule ${s.rule.label} could not be checked on the basis bar, so we don't know whether it ${s.rule.signalType === 'LongClose' ? 'sold' : 'bought'}.`;
  }
  return null;
};

/**
 * The two lines of a strategy cell: `{line1, line2, line2Class}` (designer §5.1). `state` = the
 * condition's state (the cell's own when the server sent it).
 */
export const strategyCellLines = (cr, cond, reasonText) => {
  const s = cr?.strategy || null;
  const st = s?.state || cond?.strategy?.state || null;
  const ruleLabel = s?.rule?.label || cond?.strategy?.rule || 'R?';
  const pos = s?.position || null;
  const posWord = pos === 'LONG' ? 'long' : pos === 'FLAT' ? 'flat' : null;
  const posClass = pos === 'LONG' ? 'text-green-700' : 'text-gray-600';
  const entry = s?.lastEntry;
  const exit = s?.lastExit;
  const since = () => {
    if (pos === 'LONG') return entry ? `long since ${shortDay(entry.date)}` : 'long';
    if (pos === 'FLAT') return exit ? `flat since ${shortDay(exit.date)}` : 'flat';
    return '';
  };
  if (cr?.status === 'NOT_EVALUATED') {
    return { line1: 'not evaluated', line2: strategyReasonText(cr, reasonText), line2Class: 'text-gray-500' };
  }
  if (cr?.status === 'FAIL') {
    const line1 = st === 'RULE' ? `${ruleLabel} doesn't pass` : (since() || 'not met');
    const line2 = cr.reason && cr.reason !== 'NOT_MET' ? strategyReasonText(cr, reasonText) : (st === 'RULE' ? posWord : null);
    return { line1, line2, line2Class: cr.reason && cr.reason !== 'NOT_MET' ? 'text-gray-500' : posClass };
  }
  // PASS
  if (st === 'ENTRY' || st === 'ENTRY_WITHIN') {
    const e = entry || (s?.signal ? { date: s.signal.date, price: s.signal.price } : null);
    const line1 = e ? `bought ${shortDay(e.date)} · ${fmtPrice(e.price)}` : 'bought';
    const line2 = st === 'ENTRY_WITHIN' && s?.barsSinceEntry != null ? `long, ${ordinal(s.barsSinceEntry + 1)} bar` : 'long';
    return { line1, line2, line2Class: 'text-green-700' };
  }
  if (st === 'EXIT') {
    const x = exit || (s?.signal ? { date: s.signal.date, price: s.signal.price } : null);
    return { line1: x ? `sold ${shortDay(x.date)} · ${fmtPrice(x.price)}` : 'sold', line2: 'flat', line2Class: 'text-gray-600' };
  }
  if (st === 'IN_LONG' || st === 'FLAT') return { line1: since() || (st === 'IN_LONG' ? 'long' : 'flat'), line2: null, line2Class: posClass };
  if (st === 'RULE') return { line1: `${ruleLabel} passes`, line2: posWord, line2Class: posClass };
  return { line1: since(), line2: null, line2Class: posClass };
};

/** "week" / "month": the period of a timeframe in a sentence. */
export const periodName = (tf) => timeframeLabel(tf).toLowerCase();

/**
 * The period a strategy condition longer than a day used (the cell's `week`, also for a month):
 * `forming week of 2026-11-23 (bars to 2026-11-25)` / `closed month of 2026-10-01`.
 */
export const periodUsedText = (period, tf) => {
  if (!period?.key) return null;
  return period.forming
    ? `forming ${periodName(tf)} of ${period.key}${period.lastDay ? ` (bars to ${period.lastDay})` : ''}`
    : `closed ${periodName(tf)} of ${period.key}`;
};

/** The tooltip of that period above the results. */
export const periodTitle = (tf, forming) => (forming
  ? `The ${periodName(tf)} of the basis day was still open when the run happened, so the strategy ran on its bars up to the basis day. `
    + `Its answer can change when the ${periodName(tf)} closes.`
  : `The ${periodName(tf)} of the basis day was closed: the strategy ran on closed bars only.`);

/** The multi-line tooltip of a strategy cell. */
export const strategyCellTitle = (cr, reasonText, tf) => {
  const s = cr?.strategy;
  if (!s) return reasonText(cr?.reason) || '';
  const ctx = s.context || {};
  const lines = [
    s.signal ? (s.signal.displayComment || s.signal.comment) : null,
    s.lastEntry ? `last entry ${s.lastEntry.date} at ${fmtPrice(s.lastEntry.price)}` : null,
    s.lastExit ? `last exit ${s.lastExit.date} at ${fmtPrice(s.lastExit.price)}` : null,
    ctx.anchor ? `run from ${ctx.anchor}${ctx.runFrom && ctx.runFrom !== ctx.anchor ? ` (ticker from ${ctx.runFrom})` : ''}` : null,
    s.week ? `${periodName(tf)} used: ${periodUsedText(s.week, tf)}` : null,
    cr.reason && cr.reason !== 'NOT_MET' ? (strategyReasonDetail(cr) || reasonText(cr.reason)) : null,
    s.note,
  ];
  return lines.filter(Boolean).join('\n');
};

/** The sort value of a strategy cell: the date of the last entry (newest first on ▼). */
export const strategySortValue = (cr) => cr?.strategy?.lastEntry?.date ?? null;

// ---- context columns (designer §5.2, D-S4) ----

export const CONTEXT_COLUMNS = Object.freeze([
  { id: 'entry', label: 'Last entry' },
  { id: 'trades', label: 'Trades' },
  { id: 'won', label: 'Won' },
  { id: 'pnl', label: 'Open P&L' },
]);

/**
 * Where the context columns go (4d tester): once per distinct strategy run, after the run's first
 * condition. → array parallel to `conditions`: `{ordinals: [1, 2], label: 'S1 = S2', shared: true}`
 * at a run's first condition, null elsewhere (no strategy, or a later condition of a shared run).
 */
export const contextGroups = (conditions, filterStart) => {
  const { runIndex, firstOf } = strategyRuns(conditions, filterStart);
  return (conditions || []).map((c, i) => {
    if (!isStrategyCondition(c)) return null;
    const r = runIndex[i];
    if (r == null) return { ordinals: [strategyOrdinal(conditions, i)], label: `S${strategyOrdinal(conditions, i)}`, shared: false };
    if (firstOf[r] !== i) return null;
    const ordinals = runIndex.map((x, j) => (x === r ? strategyOrdinal(conditions, j) : null)).filter((x) => x != null);
    return { ordinals, label: ordinals.map((o) => `S${o}`).join(' = '), shared: ordinals.length > 1 };
  });
};

/** A context cell: `{text, title?, className?, sort}`. */
export const contextCell = (cr, id) => {
  const s = cr?.strategy;
  const ctx = s?.context || {};
  if (!s || cr.status === 'NOT_EVALUATED') return { text: '—', sort: null };
  if (id === 'entry') {
    return s.lastEntry
      ? { text: `${s.lastEntry.date} ${fmtPrice(s.lastEntry.price)}`, sort: s.lastEntry.date }
      : { text: '—', sort: null };
  }
  if (id === 'trades') return { text: ctx.closedTrades == null ? '—' : String(ctx.closedTrades), sort: ctx.closedTrades };
  if (id === 'won') {
    if (!ctx.closedTrades) return { text: '—', sort: null };
    const pct = ctx.winSharePct ?? (ctx.winning != null ? (100 * ctx.winning) / ctx.closedTrades : null);
    return {
      text: pct == null ? '—' : `${Math.round(pct)} %`,
      title: ctx.winning != null ? `${ctx.winning} of ${ctx.closedTrades} closed trades made money` : undefined,
      sort: pct,
    };
  }
  if (id === 'pnl') {
    if (s.position !== 'LONG' || ctx.openPnLPct == null) return { text: '—', sort: null };
    const v = ctx.openPnLPct;
    return {
      text: `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} %`,
      className: v > 0 ? 'text-green-700' : v < 0 ? 'text-red-700' : '',
      sort: v,
    };
  }
  return { text: '—', sort: null };
};

/** localStorage key of the "Strategy context" toggle (per browser). */
export const CONTEXT_TOGGLE_KEY = 'screener.strategyContext';
export const readContextToggle = () => {
  try {
    const v = window.localStorage.getItem(CONTEXT_TOGGLE_KEY);
    return v == null ? true : v !== 'off';
  } catch {
    return true;
  }
};
export const writeContextToggle = (on) => {
  try { window.localStorage.setItem(CONTEXT_TOGGLE_KEY, on ? 'on' : 'off'); } catch { /* private window: per session only */ }
};

// ---- run header and notes (designer §5.3, §5.4) ----

/**
 * The period used per strategy condition longer than a day: `[{index, ordinal, name, title, text, forming}]` from the
 * first row whose cell carries it (`week`, also for a month).
 */
export const periodsUsed = (conditions, rows) => (conditions || []).map((c, i) => {
  if (!isStrategyCondition(c)) return null;
  const w = (rows || []).map((r) => r.conditions?.[i]?.strategy?.week).find((x) => x?.key);
  if (!w) return null;
  return {
    index: i, ordinal: strategyOrdinal(conditions, i), name: periodName(c.tf), title: periodTitle(c.tf, w.forming),
    text: periodUsedText(w, c.tf), forming: w.forming,
  };
}).filter(Boolean);

/** A1: how the missing SMA gets computed, as the run note's second sentence. */
const smaNoteTail = (prep, finished, lengths) => {
  const concerns = !!prep && (lengths.length === 0
    || lengthPairs(prep.lengths).some((x) => lengths.includes(x.n)));
  if (concerns && prep.status === 'RUNNING') {
    const p = progressText(prep);
    return `It is being computed now${p ? ` (${p})` : ''}: run the filter again when it finishes.`;
  }
  if (concerns && prep.status === 'WAITING') return 'It will be computed when the current download finishes: run the filter again afterwards.';
  if (concerns && finished && !prep.lastError) return 'It has been computed since this run: run the filter again.';
  return 'Saving the active filter computes it in the background (or use “Recalc indicators” in the Universe tab).';
};

/**
 * The notes above the table: SMA not stored / stale per strategy condition, a newer version, a
 * deleted strategy. → `[{tone: 'amber'|'gray', text}]`.
 */
export const strategyRunNotes = (conditions, rows, strategyStatus = [], smaPrep = null, smaPrepFinished = false) => {
  const out = [];
  const total = (rows || []).length;
  (conditions || []).forEach((c, i) => {
    if (!isStrategyCondition(c)) return;
    const s = `S${strategyOrdinal(conditions, i)}`;
    const sma = (rows || []).filter((r) => ['SMA_NOT_STORED', 'SMA_STALE'].includes(r.conditions?.[i]?.reason));
    if (sma.length) {
      const lengths = [...new Set(sma.flatMap((r) => (r.conditions[i].strategy?.sma || []).map((x) => x.n)).filter((n) => n != null))]
        .sort((a, b) => a - b);
      const what = lengths.length ? `SMA ${lengths.join(', ')}` : 'an SMA';
      out.push({
        tone: 'amber',
        text: `${sma.length} of ${total} tickers not evaluated by ${s}: the strategy needs ${what}, which is not stored (or not up to date) for them yet. `
          + smaNoteTail(smaPrep, smaPrepFinished, lengths),
      });
    }
    const st = (strategyStatus || []).find((x) => x.condition === i);
    const name = c.strategy?.name || st?.name || 'the strategy';
    const v = strategyVersionText(c.strategy?.key);
    if (st?.status === STRATEGY_STATUS.NEWER && st.currentVersion != null) {
      out.push({ tone: 'gray', text: `${s} uses «${name}» ${v}; v${st.currentVersion} is available. Edit the filter to switch.` });
    } else if (st?.status === STRATEGY_STATUS.DELETED || st?.deleted) {
      out.push({ tone: 'gray', text: `${s}'s strategy was deleted; its stored ${v} still runs.` });
    }
  });
  return out;
};

/** Strategy conditions whose Backtest is refused (Q-A1: deleted strategy). */
export const backtestBlocked = (index, strategyStatus = []) => (strategyStatus || [])
  .some((s) => s.condition === index && (s.status === STRATEGY_STATUS.DELETED || s.deleted));

// ---- progress (designer §6) ----

/** Epoch ms of a server timestamp that carries a zone (`Z` / `+hh:mm`), else null (a NY wall clock is not comparable). */
export const zonedMs = (ts) => {
  if (typeof ts !== 'string' || !/(Z|[+-]\d{2}:?\d{2})$/.test(ts)) return null;
  const ms = Date.parse(ts);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * Seconds left of a run from its rate since `t0` (`done0` tickers then): null before 10 % of the
 * tickers are done or when nothing moved yet.
 */
export const secondsLeft = ({ done, total, done0 = 0, t0, now, minShare = 0.1 }) => {
  if (!isNum(done) || !isNum(total) || total <= 0 || !isNum(t0) || !isNum(now)) return null;
  if (done / total < minShare || done <= done0 || now <= t0) return null;
  const rate = (done - done0) / ((now - t0) / 1000);
  if (!(rate > 0)) return null;
  return Math.max(1, Math.round((total - done) / rate));
};

/** `about 25 s left` / `about 2 min left` / `starting…`. */
export const leftText = (sec) => {
  if (sec == null) return 'starting…';
  if (sec < 90) return `about ${sec} s left`;
  return `about ${Math.round(sec / 60)} min left`;
};

// ---- parameter values ----

/**
 * The "Parameter values" list `[{name, label, tooltip, value, def}]`: the version's parameters (`params`, with
 * the condition's value over the default), then every stored value that is not among them (`def` null) - the
 * run uses it too, e.g. a case's `channelMinWidth.pct` when the version's conditions have different widths.
 * `dto`: the version itself, it describes the numbers inside its conditions.
 */
export const strategyParamRows = (params, values, dto = null) => {
  const own = params || [];
  const known = new Set(own.map((p) => p.name));
  return [
    ...own.map((p) => ({ name: p.name, value: values?.[p.name] ?? p.value, def: p.value })),
    ...Object.entries(values || {})
      .filter(([name, value]) => !known.has(name) && value != null)
      .map(([name, value]) => ({ name, value, def: null })),
  ].map((row) => ({
    ...row,
    label: minWidthParamLabel(row.name) || confirmParamLabel(row.name) || numberLabel(row.name, dto) || row.name,
    tooltip: isMinWidthParam(row.name) ? MIN_WIDTH_PARAM_TOOLTIP : confirmParamTooltip(row.name)
      || conditionSpecOf(row.name, dto)?.help || indicatorParamTooltip(row.name),
  }));
};
