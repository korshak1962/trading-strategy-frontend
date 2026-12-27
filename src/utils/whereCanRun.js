// src/utils/whereCanRun.js
//
// Where a strategy can run and why not elsewhere, and which timeframes a value may take: the one place that
// applies the limits of api/timeframes.js to conditions. Both answers keep every reason, so a screen never
// shows an impossible timeframe without words.
import {
  RUN, featureTimeframes, isTimeframe, limitText, limitsOf, timeframeCodes, timeframeLabel, timeframesText,
} from '../api/timeframes';
import {
  CONST_KIND, LEVEL_KIND, descriptorOf, isDailyKind, isPositionLevelsOperand, isPositionOperand, isStagedOperand, kindName,
} from '../api/indicatorCatalog';
import { POSITION_TEXTS, BRICK_TEXTS } from '../api/editorTexts';

const kindLabel = (kind) => POSITION_TEXTS[kind]?.label || BRICK_TEXTS[kind]?.label || descriptorOf(kind)?.menuLabel || kindName(kind);

/** Where a value stands: inside a value of the open long, remembered since an event (null = neither, also the event itself). */
export const IN_POSITION = 'POSITION';
export const IN_EVENT = 'EVENT';
/** The feature of the function around the value, and the feature of a value inside it. */
const PLACE = Object.freeze({
  [IN_POSITION]: { around: 'POSITION', value: 'POSITION_VALUE' },
  [IN_EVENT]: { around: 'EVENTS', value: 'EVENT_VALUE' },
});

/** One value (`kind`), or a channel condition (null), read on `tf`. */
const valueRead = (kind, tf, barsBack, inside = null) => ({
  what: kind ? kindLabel(kind) : 'channel',
  features: [kind || 'CHANNEL', PLACE[inside]?.value].filter(Boolean),
  tf: tf || RUN,
  barsBack,
});

/** Everything one condition reads, in reading order: `[{what, features, tf, barsBack}]`. */
export const readsOf = (condition) => {
  const out = [];
  const feature = (what, ...features) => out.push({ what, features, tf: RUN, barsBack: 0 });
  const walkOperand = (o, inside = null) => {
    if (!o?.kind || o.kind === CONST_KIND) return;
    if (isPositionOperand(o)) {
      feature(kindLabel(o.kind), 'POSITION', ...(isPositionLevelsOperand(o) ? ['LEVELS'] : []));
      walkOperand(o.x, IN_POSITION);
    } else if (o.kind === LEVEL_KIND) feature('Levels', 'LEVELS');
    else if (isStagedOperand(o)) {
      feature(kindLabel(o.kind), 'EVENTS');
      walkOperand(o.x, IN_EVENT);
      walkCondition(o.a); // the event is an ordinary condition, checked on every bar of the run
    } else if (isDailyKind(o.kind)) out.push(valueRead(o.kind, RUN, 0)); // one value a day, known on every timeframe
    else out.push(valueRead(o.kind, o.tf, Number(o.offset) || 0, inside));
  };
  const walkCondition = (c) => {
    if (!c) return;
    if (c.type === 'CHANNEL_METRIC') out.push(valueRead(null, c.tf, 0));
    else if (c.type === 'LEVEL_EVENT') feature('Levels', 'LEVELS');
    else if (c.type === 'WITHIN') {
      feature('Within', 'EVENTS');
      walkCondition(c.of);
    } else [c.left, c.right, c.margin?.of].forEach((o) => walkOperand(o));
  };
  walkCondition(condition);
  return out;
};

const causesOf = (condition) => {
  const found = new Map();
  const add = (key, tf, cause) => {
    if (!found.has(key)) found.set(key, { timeframes: [], ...cause });
    const c = found.get(key);
    if (!c.timeframes.includes(tf)) c.timeframes.push(tf);
  };
  const reads = readsOf(condition);
  timeframeCodes().forEach((run) => reads.forEach((read) => {
    const { general, rules } = limitsOf(read, run);
    if (general) add(`reads|${read.tf}`, run, { ruleKind: 'GENERAL', reads: read.tf, reason: null, advice: null });
    rules.forEach((r) => add(`${read.what}|${r.reason}|${r.advice}`, run, {
      // "Run on Day or Week." of a limit on the run alone says no more than the list of timeframes beside it
      ruleKind: r.id, what: read.what, reason: r.reason, advice: (r.operandTimeframes || r.maxBarsBack != null) && r.advice ? r.advice : null,
    }));
  }));
  return [...found.values()];
};

/** "R1, condition 2" / "R2, condition 1 of filter «Name»"; a rule not saved yet by its place. */
const whereOf = (rule, ruleIndex, condIndex) => {
  const head = rule.id != null ? `R${rule.id}` : `new rule ${ruleIndex + 1}`;
  const conds = rule.conditions || [];
  const from = conds[condIndex].fromFilter;
  if (from == null) return { where: `${head}, condition ${condIndex + 1}`, filterName: null };
  const link = (rule.filterLinks || []).find((l) => l.filterId === from);
  const filterName = link?.name || `#${from}`;
  const n = conds.slice(0, condIndex + 1).filter((c) => c.fromFilter === from).length;
  return { where: `${head}, condition ${n} of filter «${filterName}»`, filterName };
};

/**
 * Where the rules can run. `causes` has every reason of every excluded timeframe, rule by rule:
 * `{timeframes, ruleId, conditionId, ruleIndex, condIndex, filterName, where, what, reads, reason, advice, text}`;
 * `text` is the finished sentence.
 */
export const whereCanRun = (rules) => {
  const causes = (rules || []).flatMap((rule, ruleIndex) => (rule.conditions || []).flatMap((rc, condIndex) => causesOf(rc.condition)
    .map((c) => {
      const w = whereOf(rule, ruleIndex, condIndex);
      return {
        ...c, ...w, ruleIndex, condIndex, ruleId: rule.id ?? null, conditionId: rc.id ?? condIndex + 1,
        text: c.reads
          ? `${w.where} reads ${timeframeLabel(c.reads)}. A strategy can read its own timeframe or a longer one.`
          : `${w.where} (${c.what}): ${limitText(c)}`,
      };
    })));
  const allowed = timeframeCodes().filter((tf) => !causes.some((c) => c.timeframes.includes(tf)));
  return { allowed, causes };
};

export const runTimeframesOf = (rules) => whereCanRun(rules).allowed;

const runsOnSentence = (it, allowed) => (allowed.length ? `${it} on ${timeframesText(allowed)}.` : `${it} on no timeframe.`);

/**
 * Why the strategies of a form cannot run on `tf`: one sentence for each that cannot, then where they can; null
 * when all can. `list`: `[{name, rules}]`, strategies without limits (class strategies) left out.
 */
export const runProblemText = (list, tf) => {
  const seen = (list || []).map((s) => ({ name: s.name, ...whereCanRun(s.rules) }));
  const bad = seen.filter((s) => !s.allowed.includes(tf));
  if (!bad.length) return null;
  const lines = bad.map((s) => {
    const cause = s.causes.find((c) => c.timeframes.includes(tf));
    return `${s.name} does not run on ${timeframeLabel(tf)}${cause ? `: ${cause.text}` : '.'}`;
  });
  const common = timeframeCodes().filter((t) => seen.every((s) => s.allowed.includes(t)));
  if (seen.length === 1) lines.push(runsOnSentence('It runs', common));
  else lines.push(common.length ? runsOnSentence('All of them run', common) : 'No timeframe fits all of them.');
  return lines.join(' ');
};

/** The first condition that stops a run on `tf`: the cause of `whereCanRun`, or null. */
export const firstRunCause = (rules, tf) => whereCanRun(rules).causes.find((c) => c.timeframes.includes(tf)) || null;

// ---- the timeframe of a value ----

const firstLimit = (tf, readFor, runs) => {
  const tried = runs.map((run) => limitsOf(readFor(tf), run));
  if (tried.some((l) => !l.general && !l.rules.length)) return null;
  return limitsOf(readFor(tf), tf).rules[0] || tried.flatMap((l) => l.rules)[0] || { reason: '', advice: '' };
};

/**
 * The timeframes of a value: `[{code, limit}]`, `limit` = the rule that makes it impossible, null = possible.
 * @param {string|null} kind the value's kind; null = a channel condition
 * @param {{strategy?: boolean, inside?: string|null}} [opts] `strategy` false = a screener filter (no Run TF, the
 *   filter itself works on the timeframe); `inside` = IN_POSITION / IN_EVENT
 */
export const valueTimeframes = (kind, { strategy = true, inside = null } = {}) => {
  const codes = timeframeCodes();
  const read = (tf) => {
    const r = valueRead(kind, tf, strategy && kind ? -1 : 0, inside);
    const around = strategy ? PLACE[inside]?.around : 'SCREENER';
    return around ? { ...r, features: [around, ...r.features] } : r;
  };
  const list = codes.map((code) => ({ code, limit: firstLimit(code, read, strategy ? codes : [code]) }));
  return strategy ? [{ code: RUN, limit: null }, ...list] : list;
};

/** The codes a value may take (`valueTimeframes` without the impossible ones). */
export const valueTimeframeCodes = (kind, opts) => valueTimeframes(kind, opts).filter((x) => !x.limit).map((x) => x.code);

/** "Hour is not available here: reason" of a value's timeframe, or null when it is possible. */
export const valueTimeframeProblem = (kind, tf, opts) => {
  const x = valueTimeframes(kind, opts).find((t) => t.code === tf);
  if (x && !x.limit) return null;
  const why = x ? limitText(x.limit) : '';
  return `${timeframeLabel(tf) || 'This timeframe'} is not available here${why ? `: ${why}` : '.'}`;
};

const canRead = (inside, tf, barsBack, run) => {
  const l = limitsOf({ features: [PLACE[inside].around, PLACE[inside].value], tf, barsBack }, run);
  return !l.general && l.rules.length === 0;
};

/**
 * Inside `inside` (IN_POSITION / IN_EVENT): does Bars back −1 let the strategy run on timeframes where 0 does not
 * (there the period of `tf` is still forming).
 */
export const closedPeriodWidens = (tf, inside) => tf !== RUN
  && timeframeCodes().some((run) => canRead(inside, tf, -1, run) && !canRead(inside, tf, 0, run));

/** Inside `inside`: no run reads `tf` at Bars back 0, but one reads it at −1. */
export const needsClosedPeriod = (tf, inside) => tf !== RUN && isTimeframe(tf) && !timeframeCodes().some((run) => canRead(inside, tf, 0, run))
  && timeframeCodes().some((run) => canRead(inside, tf, -1, run));

/** The timeframes of the screener: a filter's values and its strategy conditions. */
export const screenerTimeframes = () => featureTimeframes('SCREENER').filter(isTimeframe);
