// src/utils/channelOperand.js
//
// An operand that reads a channel (Channel line, screener architect_channel_line_margin_v1.md §3, §8, §10):
// `{kind, tf, offset, params: {position}, level, channel: {coveragePct, minBars, minWidthPct, minAgeBars}}`.
// The descriptor says which kinds do (`readsChannel`); a stored operand is recognised by its `channel`, so this
// also works where no metadata is loaded (the result chart). Nothing here knows the name of an indicator.
import { isWithin, CHANNEL_DEFAULTS, CHANNEL_KEYS, CHANNEL_LEVELS, CHANNEL_RANGES } from '../api/constructedApi';

const finite = (v) => v !== '' && v != null && Number.isFinite(Number(v));
const isChannelCondition = (c) => c?.type === 'CHANNEL_METRIC';

export const readsChannel = (o) => !!o && typeof o.channel === 'object' && o.channel !== null;

/**
 * Every place of a condition that reads a channel, in order: `[{at, path, isCondition, direct}]`.
 * `at` = the + Channel condition or the operand (both have `tf`, `level`, `channel`), `path` = its place in the
 * condition ('' / `left` / `of.right` / `right.x`), `direct` = read on the bar the rule is tested on: the condition
 * itself or a side of it, not something inside an event or a remembered value.
 */
export const channelReadsOf = (condition) => {
  const out = [];
  const walkOp = (o, path, direct) => {
    if (!o) return;
    if (readsChannel(o)) out.push({ at: o, path, isCondition: false, direct });
    walkOp(o.x, `${path}.x`, false);
    walkCond(o.a, `${path}.a`, false);
  };
  const walkCond = (c, path, direct) => {
    if (!c) return;
    const p = path ? `${path}.` : '';
    if (isChannelCondition(c)) out.push({ at: c, path, isCondition: true, direct });
    else if (isWithin(c)) walkCond(c.of, `${p}of`, false);
    else if (c.type === 'COMPARE') {
      ['left', 'right'].forEach((s) => walkOp(c[s], `${p}${s}`, direct));
      walkOp(c.margin?.of, `${p}margin.of`, direct);
    }
  };
  walkCond(condition, '', true);
  return out;
};

/** Does a rule of the draft have an operand that reads a channel (not a + Channel condition)? */
export const hasChannelOperand = (rules) => (rules || [])
  .some((r) => (r.conditions || []).some((c) => channelReadsOf(c.condition).some((x) => !x.isCondition)));

/**
 * The places whose detector settings belong together in the editor, in order: the rules' + Channel conditions and
 * every channel operand. `[{ruleIndex, condIndex, path, at}]`.
 */
export const channelSettingsOf = (rules) => (rules || []).flatMap((r, ruleIndex) => (r.conditions || [])
  .flatMap((rc, condIndex) => channelReadsOf(rc.condition).filter((x) => !x.isCondition || x.direct)
    .map(({ path, at }) => ({ ruleIndex, condIndex, path, at }))));

/** The settings a new channel operand or + Channel condition starts from: the strategy's last ones, else `defaults`. */
export const lastChannelSpec = (rules, defaults = CHANNEL_DEFAULTS) => {
  const last = channelSettingsOf(rules).pop()?.at;
  return Object.fromEntries(CHANNEL_KEYS.map((k) => [k, finite(last?.channel?.[k]) ? Number(last.channel[k])
    : (defaults?.[k] ?? CHANNEL_DEFAULTS[k])]));
};

/**
 * "Apply to all channel conditions in this strategy": the detector settings `channel` written into every place of
 * the draft that reads a channel. A linked filter's conditions stay as the filter has them.
 * @returns {{draft: Object, count: number}} count = the places written
 */
export const applyChannelToAll = (draft, channel) => {
  let count = 0;
  const setAt = (node, parts) => (parts.length
    ? { ...node, [parts[0]]: setAt(node[parts[0]], parts.slice(1)) }
    : { ...node, channel: { ...channel } });
  const rules = (draft.rules || []).map((r) => ({
    ...r,
    conditions: (r.conditions || []).map((rc) => {
      const reads = rc.fromFilter != null ? [] : channelReadsOf(rc.condition);
      count += reads.length;
      return reads.length
        ? { ...rc, condition: reads.reduce((c, x) => setAt(c, x.path ? x.path.split('.') : []), rc.condition) } : rc;
    }),
  }));
  return { draft: { ...draft, rules }, count };
};

/** The range check of one detector setting, as the + Channel condition's. */
export const inChannelRange = (v, r) => {
  if (!finite(v)) return false;
  const n = Number(v);
  if (r.integer && !Number.isInteger(n)) return false;
  if (r.min != null && (r.minExclusive ? n <= r.min : n < r.min)) return false;
  return !(r.max != null && (r.maxExclusive ? n >= r.max : n > r.max));
};

/** Two detector settings are one channel picture (minAgeBars counts too: another current channel). */
export const sameChannelSpec = (a, b) => CHANNEL_KEYS.every((k) => Number(a?.[k]) === Number(b?.[k]));

const bounds = (r) => `${r.minExclusive ? '(' : '['}${r.min}, ${r.max}${r.maxExclusive ? ')' : ']'}`;

/** Problems of the depth and the detector settings of a channel operand (texts). */
export const channelOperandProblems = (o) => {
  const out = [];
  if (!CHANNEL_LEVELS.includes(Number(o.level ?? 0))) out.push('the channel depth must be 0, 1 or 2');
  CHANNEL_KEYS.forEach((k) => {
    const r = CHANNEL_RANGES[k];
    if (!inChannelRange(o.channel?.[k], r)) out.push(`channel.${k} must be ${r.integer ? 'an integer ' : ''}in ${bounds(r)}`);
  });
  return out;
};

const pct = (v) => String(Number((v * 100).toFixed(6)));

/** A position in a channel in words: 1 `upper line`, 0 `lower line`, 0.5 `middle`, 1.2 `20 % above the upper line`. */
export const positionWord = (position) => {
  if (!finite(position)) return '';
  const p = Number(position);
  if (p === 1) return 'upper line';
  if (p === 0) return 'lower line';
  if (p === 0.5) return 'middle';
  if (p > 1) return `${pct(p - 1)} % above the upper line`;
  if (p < 0) return `${pct(-p)} % below the lower line`;
  return `${pct(p)} % above the lower line`;
};
