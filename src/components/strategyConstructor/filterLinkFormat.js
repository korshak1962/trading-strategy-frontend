// src/components/strategyConstructor/filterLinkFormat.js
//
// Stage 4c-2b LINK / COPY of a screener filter into a rule (screener
// logs/agents/architect_constructor_stage4c2b_v1.md §1.2 / §4.2, designer_constructor_stage4c2b_v1.md
// §2-§4, owner decisions 2026-11-28): the pure parts of the import dialog, the linked group in a rule
// and the Update / "Turn into editable conditions" / "Remove link" actions. The backend converts the
// filter (POST /filter-conditions, the single converter for both modes); nothing here recomputes it.
//
// Editor shapes: a rule `{id, signalType, note, conditions: [{id, condition, links, fromFilter?}],
// filterLinks?: [{filterId, version, name}]}`. The conditions of one link are contiguous; the editor
// keeps every linked group before the rule's own conditions (the order the rule text reads them in).
// Every action changes the editor draft only: Save writes the version (owner: Update too, no auto-save).
//
// Imports only from the API module (constructedFormat and displayLabels import this one).
import { timeframeLabel, timeframesText } from '../../api/timeframes';
import {
  FILTER_MODE, FILTER_LINK_STATUS, LINK_BLOCK_REASONS, MAX_CONDITIONS, isLinkedCondition, isStrategySkip,
} from '../../api/constructedApi';
import { filterCopyWidth } from './channelMinWidth';
import { filterCopyNumbers } from './strategyNumbers';
import { filterCopyConfirm } from './channelConfirm';

/** The longest rule note the backend keeps (architect §4.2: the COPY note is cut to it). */
export const NOTE_MAX = 200;

const plural = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const ruleName = (rule, index = null) => (rule?.id != null ? `R${rule.id}` : (index != null ? `rule #${index + 1} (new)` : 'the new rule'));

/** `«Rising channel, lower quarter» v2` (the UI quote style). */
export const filterLabel = (name, version) => `«${name || 'filter'}»${version != null ? ` v${version}` : ''}`;

/** The note of a copied filter: the server's suggestion, else the same text built here (architect §2.1). */
export const copyNoteOf = (dto) => dto?.noteSuggestion
  || `copied from filter «${dto?.filter?.name || 'filter'}»${dto?.filter?.version != null ? ` v${dto.filter.version}` : ''}`;

/** A rule note with `add` appended (` · `), never replacing what the user wrote; cut to NOTE_MAX. */
export const appendNote = (note, add) => {
  const a = String(note || '').trim();
  const b = String(add || '').trim();
  const out = a && b ? (a.includes(b) ? a : `${a} · ${b}`) : (a || b);
  return out.length > NOTE_MAX ? out.slice(0, NOTE_MAX) : out;
};

// ---- groups of a rule ----

/**
 * The linked groups of a rule, in link order: `[{link, linkIndex, condIndexes: number[]}]` (a link
 * whose conditions are missing has `condIndexes: []`).
 */
export const linkGroupsOf = (rule) => (rule?.filterLinks || []).map((link, linkIndex) => ({
  link,
  linkIndex,
  condIndexes: (rule.conditions || []).map((c, i) => (c.fromFilter === link.filterId ? i : -1)).filter((i) => i >= 0),
}));

/** Indexes of the rule's own conditions (not from a linked filter). */
export const ownConditionIndexes = (rule) => (rule?.conditions || [])
  .map((c, i) => (isLinkedCondition(c) ? -1 : i)).filter((i) => i >= 0);

/** `{total, own, linked}` condition counts of a rule. */
export const conditionCounts = (rule) => {
  const total = (rule?.conditions || []).length;
  const linked = (rule?.conditions || []).filter(isLinkedCondition).length;
  return { total, own: total - linked, linked };
};

/** The rule's condition counter: `8 of 10 (5 from the filter)` / `3 of 10`. */
export const conditionCounterText = (rule, max = MAX_CONDITIONS) => {
  const { total, linked, own } = conditionCounts(rule);
  const groups = (rule?.filterLinks || []).length;
  if (!linked) return `${total} of ${max}`;
  return `${total} of ${max} (${linked} from ${groups === 1 ? 'the filter' : `${groups} filters`}${own ? '' : ', none of its own'})`;
};

/**
 * Client mirror of the backend's structural link rules (architect §1.2): duplicates, a condition of
 * an unknown link, a link without conditions, a split group, axes on a linked condition. Messages are
 * plain English; the backend's 400 stays authoritative.
 */
export const filterLinkErrors = (rule) => {
  const out = [];
  const links = rule?.filterLinks || [];
  const conds = rule?.conditions || [];
  const seen = new Set();
  links.forEach((l) => {
    if (seen.has(l.filterId)) out.push(`Filter ${filterLabel(l.name, null)} is already linked in this rule.`);
    seen.add(l.filterId);
  });
  conds.forEach((c, i) => {
    if (isLinkedCondition(c) && !links.some((l) => l.filterId === c.fromFilter)) {
      out.push(`Condition ${i + 1} comes from filter #${c.fromFilter}, which this rule does not link. Remove it.`);
    }
    if (isLinkedCondition(c) && Object.keys(c.links || {}).length) {
      out.push('Conditions of a linked filter are not tuned. Turn the link into editable conditions to link its thresholds to axes.');
    }
  });
  linkGroupsOf(rule).forEach(({ link, condIndexes }) => {
    if (!condIndexes.length) {
      out.push(`Filter ${filterLabel(link.name, link.version)} has no conditions in this rule: remove the link.`);
    } else if (condIndexes[condIndexes.length - 1] - condIndexes[0] + 1 !== condIndexes.length) {
      out.push(`The conditions of filter ${filterLabel(link.name, link.version)} must stay together.`);
    }
  });
  return out;
};

/**
 * The "too many conditions" message of a rule with links (Q-L2, architect §1.2 `LIMITS`):
 * `A rule has at most 10 conditions: R1 has 6 of its own and 5 from filter «X» v2 = 11.`; null when
 * the rule fits or has no links (the plain message is used then).
 */
export const tooManyConditionsText = (rule, max = MAX_CONDITIONS, index = null) => {
  const { total, own } = conditionCounts(rule);
  if (total <= max || !(rule?.filterLinks || []).length) return null;
  const parts = linkGroupsOf(rule).filter((g) => g.condIndexes.length)
    .map((g) => `${g.condIndexes.length} from filter ${filterLabel(g.link.name, g.link.version)}`);
  // as the backend's LIMITS message: `6 of its own and 5 from …`, `1 of its own, 5 from … and 5 from …`
  const all = [`${own} of its own`, ...parts];
  const list = `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
  return `A rule has at most ${max} conditions: ${ruleName(rule, index)} has ${list} = ${total}. Remove an own condition or put the filter in a new rule.`;
};

// ---- the import dialog ----

/** A filter option text: `Rising channel, lower quarter · v2 · 5 conditions (off in the Screener)`. */
export const filterOptionText = (f) => {
  const parts = [f?.name || `#${f?.id}`];
  if (f?.version != null) parts.push(`v${f.version}`);
  if (Array.isArray(f?.conditions) && !f?.unreadable) parts.push(plural(f.conditions.length, 'condition'));
  // stage 4d: a filter with a strategy condition can only be copied (the strategy condition is skipped)
  if (Array.isArray(f?.conditions) && f.conditions.some((c) => c?.type === 'STRATEGY')) parts.push('uses a strategy: Copy only');
  let s = parts.join(' · ');
  if (f?.active === false) s += ' (off in the Screener)';
  if (f?.unreadable) s += ' — not readable by this server';
  return s;
};

/**
 * The dialog's condition rows from the server's answer: `[{kind, label, condition?, note?}]`, kind
 * `used` (✓), `added` (+ the converted yield limit), `skipped` (− a touch count, Copy) or `blocked`
 * (✕ what refuses Link; `blocked` = the rows are COPY's answer shown for a refused LINK). Skipped rows
 * sit at their place in the filter (`index`); `textOf(condition)` is the fallback label.
 */
export const dialogRows = (dto, { blocked = false, textOf = null } = {}) => {
  if (!dto) return [];
  const added = new Set((dto.converted || []).map((x) => x.index).filter((i) => i != null));
  const rows = (dto.conditions || []).map((rc, i) => {
    const label = dto.displayLabels?.[i] || (textOf ? textOf(rc.condition) : '');
    if (added.has(i)) {
      return blocked
        ? { kind: 'blocked', label: `channel yield limit (it would become: ${label})`, condition: rc.condition, note: "can't be linked" }
        : { kind: 'added', label, condition: rc.condition, note: "from the filter's yield limit" };
    }
    return { kind: 'used', label, condition: rc.condition };
  });
  [...(dto.skipped || [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).forEach((s) => {
    const strategy = isStrategySkip(s);
    const row = blocked
      ? { kind: 'blocked', label: s.label, note: strategy ? "can't be linked: a strategy can't be used inside a strategy" : "can't be linked", strategy }
      : { kind: 'skipped', label: s.label, note: strategy ? "skipped: a strategy can't be used inside a strategy" : 'skipped: not available in strategies', strategy };
    const at = s.index == null ? rows.length : Math.min(Math.max(0, s.index), rows.length);
    rows.splice(at, 0, row);
  });
  return rows;
};

/** Is this error a refused LINK that COPY can do (touch counts / a real yield limit)? */
export const isLinkBlocked = (err) => !!err && err.status === 400 && LINK_BLOCK_REASONS.includes(err.reason);

/** The plain sentence of a refused LINK (the server's message first). */
export const linkBlockedText = (err) => {
  if (!err) return null;
  const m = typeof err.message === 'string' && err.message ? err.message : null;
  if (m) return m;
  if (err.reason === 'FILTER_LINK_STRATEGY') {
    return "This filter uses a strategy's signals, so it can't be linked: that would put a strategy inside a strategy. Copy it instead: the strategy condition is skipped.";
  }
  if (err.reason === 'FILTER_LINK_YIELD_LIMIT') {
    return "This filter can't be linked: it limits the channel's yearly yield, which strategies don't have. Copy it: the limit becomes a slope condition.";
  }
  return "This filter can't be linked: it counts touches of the channel lines, which strategies don't have. Copy it: those conditions are skipped.";
};

/**
 * The "Into" options: `[{value, label, title, disabled}]` - "a new rule" first, then every rule of the
 * draft; a rule is disabled when the filter does not fit in it, or (Link) it already links this filter.
 */
export const targetOptions = (rules, { mode, filterId = null, needed = 0, maxConditions = MAX_CONDITIONS, typeLabel = (t) => t } = {}) => [
  { value: 'new', label: 'a new rule', title: '', disabled: false },
  ...(rules || []).map((r, i) => {
    const { total } = conditionCounts(r);
    const dup = mode === FILTER_MODE.LINK && filterId != null && (r.filterLinks || []).some((l) => l.filterId === filterId);
    const full = needed > 0 && total + needed > maxConditions;
    const name = `${r.id != null ? `rule R${r.id}` : `new rule #${i + 1}`} · ${typeLabel(r.signalType)}`;
    let label = `${name} (add)`;
    let title = '';
    if (dup) {
      label = `${name} — already linked to this filter`;
      title = 'One link per filter in a rule.';
    } else if (full) {
      label = `${name} — full (${total} of ${maxConditions}, the filter needs ${needed})`;
      title = `At most ${maxConditions} conditions in a rule; linked filters count by their conditions.`;
    }
    return { value: String(i), label, title, disabled: dup || full };
  }),
];

/**
 * The room line under "Into": `{text, over}`. New rule (Link): `5 of 10 conditions used by the filter ·
 * 5 left for the rule's own`; existing: `R2 has 6 conditions (4 own + 2 from linked filters) · 6 + 5 =
 * 11 of 10` with `over` and the advice line (A29).
 */
export const roomLine = (rule, needed, { mode = FILTER_MODE.LINK, maxConditions = MAX_CONDITIONS, index = null } = {}) => {
  if (!rule) {
    const over = needed > maxConditions;
    if (mode === FILTER_MODE.LINK) {
      return {
        over,
        text: `${needed} of ${maxConditions} conditions used by the filter · ${Math.max(0, maxConditions - needed)} left for the rule's own`,
        advice: over ? `Too many conditions: at most ${maxConditions} in a rule.` : null,
      };
    }
    return { over, text: `${needed} of ${maxConditions} conditions`, advice: over ? `Too many conditions: at most ${maxConditions} in a rule.` : null };
  }
  const { total, own, linked } = conditionCounts(rule);
  const sum = total + needed;
  const over = sum > maxConditions;
  const name = ruleName(rule, index);
  const has = linked ? `${plural(total, 'condition')} (${own} own + ${linked} from linked filters)` : plural(total, 'condition');
  return {
    over,
    text: `${name} has ${has} · ${total} + ${needed} = ${sum} of ${maxConditions}`,
    advice: over
      ? `Too many conditions: ${name} can take ${Math.max(0, maxConditions - total)} more (at most ${maxConditions} in a rule, linked filters count by their conditions).`
      : null,
  };
};

/** `Day only` / `Day or Week` / null (unknown). */
export const worksOnText = (tfs) => {
  const list = (tfs || []).filter(Boolean);
  if (!list.length) return null;
  return list.length === 1 ? `${timeframeLabel(list[0])} only` : timeframesText(list, 'or');
};

/**
 * The amber line when the link narrows the strategy's run timeframes: `This strategy runs on Day or
 * Week now; with this filter it will run on Day only.`; null when nothing narrows. An empty
 * intersection says no timeframe is left.
 */
export const narrowedRunTfsText = (currentTfs, filterTfs) => {
  const cur = (currentTfs || []).filter(Boolean);
  const f = (filterTfs || []).filter(Boolean);
  if (!cur.length || !f.length) return null;
  const both = cur.filter((t) => f.includes(t));
  if (both.length === cur.length) return null;
  if (!both.length) return `This strategy runs on ${timeframesText(cur, 'or')} now; the filter's conditions run on ${timeframesText(f, 'or')}: no timeframe would be left. Put the filter into another strategy.`;
  return `This strategy runs on ${timeframesText(cur, 'or')} now; with this filter it will run on ${worksOnText(both)}.`;
};

/** The dialog's info / amber split of the server warnings (info codes say how, not what is lost). */
const INFO_WARNING_CODES = new Set(['FILTER_CHANNEL_SEMANTICS_B', 'FILTER_LINK_INACTIVE']);
export const splitFilterWarnings = (items) => {
  const info = [];
  const warn = [];
  (items || []).forEach((w) => (INFO_WARNING_CODES.has(w.code) ? info : warn).push(w));
  return { info, warn };
};

/**
 * Applies the dialog's answer to the draft (pure). `target.ruleIndex` null = a new rule of
 * `target.signalType`. COPY: the conditions are appended, the note gets `copied from filter «X» vN`
 * (also on an existing rule, architect §4.2). LINK: the rule gets the link entry and the snapshot,
 * placed after the rule's linked groups (before its own conditions).
 * → `{draft, ruleIndex, message, tone: 'ok'|'warn'}`.
 */
export const applyFilterImport = (draft, { ruleIndex = null, signalType = 'LongOpen' } = {}, dto, { minWidth = null } = {}) => {
  const rules = draft?.rules || [];
  const rows = (dto?.conditions || []).map((c) => ({ ...c, id: null }));
  const isLink = dto?.mode === FILTER_MODE.LINK && !!dto.link;
  const label = filterLabel(dto?.filter?.name || dto?.link?.name, dto?.filter?.version ?? dto?.link?.version);
  const at = ruleIndex == null ? rules.length : ruleIndex;
  let next;
  if (isLink) {
    const linked = rows.map((c) => ({ ...c, fromFilter: dto.link.filterId, links: {} }));
    const link = { ...dto.link };
    if (ruleIndex == null) {
      next = [...rules, { id: null, signalType, note: '', conditions: linked, filterLinks: [link] }];
    } else {
      next = rules.map((r, j) => {
        if (j !== ruleIndex) return r;
        const cs = r.conditions || [];
        const lastLinked = cs.reduce((m, c, i) => (isLinkedCondition(c) ? i : m), -1);
        return {
          ...r,
          conditions: [...cs.slice(0, lastLinked + 1), ...linked, ...cs.slice(lastLinked + 1)],
          filterLinks: [...(r.filterLinks || []), link],
        };
      });
    }
  } else {
    const plain = rows.map((c) => {
      const out = { ...c, links: c.links || {} };
      delete out.fromFilter;
      return out;
    });
    const note = copyNoteOf(dto);
    next = ruleIndex == null
      ? [...rules, { id: null, signalType, note: appendNote('', note), conditions: plain }]
      : rules.map((r, j) => (j === ruleIndex ? { ...r, note: appendNote(r.note, note), conditions: [...(r.conditions || []), ...plain] } : r));
  }
  const into = ruleIndex == null ? 'a new rule' : ruleName(rules[ruleIndex], ruleIndex);
  const n = plural(rows.length, 'condition');
  let message;
  let tone = 'ok';
  if (isLink) {
    message = `Linked ${label} (${n}) into ${into}. Save to keep it.`;
  } else {
    message = `Copied ${n} from ${label} into ${into}.`;
    const conv = dto?.converted || [];
    if (conv.length) {
      tone = 'warn';
      message += ` The yield limit became ${conv.map((c) => `“${c.label}”`).join(' and ')}; results may differ slightly.`;
    }
    const skipped = dto?.skipped || [];
    const sk = skipped.filter((s) => !isStrategySkip(s)).length;
    const ss = skipped.length - sk;
    if (sk) {
      tone = 'warn';
      message += ` ${plural(sk, 'touch condition')} skipped.`;
    }
    if (ss) {
      tone = 'warn';
      message += ` ${plural(ss, 'strategy condition')} skipped: a strategy can't be used inside a strategy.`;
    }
  }
  // COPY: a strategy with no setting and no own channel takes the filter's width (architect_channel_min_width_v1 §4)
  // stage 4: an × ATR filter copied into an older strategy - the setting the user chose in the dialog (`minWidth`)
  const width = !isLink ? filterCopyWidth(draft, dto?.channelMinWidth) : { setting: null };
  const out = { ...draft, rules: next };
  if (width.setting) out.channelMinWidth = width.setting;
  else if (!isLink && width.choose && minWidth?.setting) out.channelMinWidth = { ...minWidth.setting };
  // COPY: Confirm bars / Confirm width - the strategy's numbers stay, one without own channels takes the filter's
  const confirm = !isLink ? filterCopyConfirm(draft, dto?.channelConfirm) : null;
  if (confirm?.setting) out.channelConfirm = confirm.setting;
  if (confirm?.note) message += ` ${confirm.note}`;
  // COPY: the same for the strategy's indicator numbers (Coverage, …)
  const numbers = !isLink ? filterCopyNumbers(draft, rows, dto?.indicatorParams) : null;
  if (numbers && (numbers.numbers || draft?.indicatorParams)) out.indicatorParams = numbers.numbers;
  if (numbers?.note) message += ` ${numbers.note}`;
  return { draft: out, ruleIndex: at, message, tone };
};

// ---- the linked group: status, Update, convert, remove (F3) ----

const STATUS_BADGES = {
  [FILTER_LINK_STATUS.NEWER]: (s) => ({
    text: `v${s.currentVersion} available · Update`,
    style: 'update',
    canUpdate: true,
    title: `The filter has v${s.currentVersion}. Update replaces these conditions with v${s.currentVersion}'s in the editor; Save creates the next version of this strategy. Cases and watches keep the version they use.`,
  }),
  [FILTER_LINK_STATUS.NEWER_UNREADABLE]: (s, link) => ({
    text: `v${s.currentVersion} can't be read here`,
    style: 'amber',
    canUpdate: false,
    title: `v${s.currentVersion} of the filter was saved by a newer server. This rule keeps running on v${link.version}.`,
  }),
  [FILTER_LINK_STATUS.DELETED]: (s, link) => ({
    text: 'filter deleted',
    style: 'gray',
    canUpdate: false,
    title: `The filter was deleted in the Screener. This rule keeps its v${link.version} conditions and runs as before. To change them, turn them into editable conditions (⋯).`,
  }),
  [FILTER_LINK_STATUS.VERSION_MISSING]: (s, link) => ({
    text: 'version not found',
    style: 'gray',
    canUpdate: false,
    title: `Version ${link.version} of the filter is no longer stored. This rule keeps running on its own copy of the conditions.`,
  }),
  [FILTER_LINK_STATUS.FILTER_MISSING]: () => ({
    text: 'filter not found',
    style: 'gray',
    canUpdate: false,
    title: 'The filter no longer exists. This rule keeps running on its own copy of the conditions.',
  }),
};

/**
 * The status of a link of a draft rule from the stored version's `filterLinkStatus` (by the rule's
 * permanent id and the filter id), or null (an unsaved rule, an older backend). When the draft's link
 * moved to another version (an Update not saved yet) the stored status is re-derived: at or after the
 * filter's current version it is CURRENT.
 */
export const linkStatusOf = (rule, link, statusList) => {
  if (!rule || rule.id == null || !link) return null;
  const s = (statusList || []).find((x) => x && x.ruleId === rule.id && x.filterId === link.filterId);
  if (!s) return null;
  if (s.version === link.version) return s;
  if (s.currentVersion != null && link.version >= s.currentVersion
    && (s.status === FILTER_LINK_STATUS.NEWER || s.status === FILTER_LINK_STATUS.CURRENT)) {
    return { ...s, version: link.version, status: FILTER_LINK_STATUS.CURRENT };
  }
  return { ...s, version: link.version };
};

/** The badge of a link status: `{text, style: 'update'|'amber'|'gray', canUpdate, title}` or null (none). */
export const linkBadgeOf = (status, link) => {
  if (!status || !status.status) return null;
  const make = STATUS_BADGES[status.status];
  return make ? make(status, link || { version: status.version }) : null;
};

/** Can "Open in Screener" go there (the filter still exists)? */
export const filterReachable = (status) => !status
  || ![FILTER_LINK_STATUS.DELETED, FILTER_LINK_STATUS.VERSION_MISSING, FILTER_LINK_STATUS.FILTER_MISSING].includes(status.status);

/** The rule's link header ⓘ. */
export const linkHeaderInfo = (link, status = null) => {
  let s = `A link to the screener filter at version ${link.version}. The rule uses a stored copy of these conditions, so editing or deleting the filter never changes this strategy by itself. Thresholds of a linked filter are not optimized; use ⋯ → Turn into editable conditions to change them.`;
  if (status && status.active === false) s += ' The filter is switched off in the Screener; the link works the same.';
  return s;
};

/**
 * Update of a link to the filter's newer version (owner 2026-11-28: the draft only, Save writes): the
 * group of `filterId` is replaced by `dto`'s snapshot (new conditions, `id` null: their ids are new)
 * in its place, the entry takes the new version / name. Returns the new rule.
 */
export const applyLinkUpdate = (rule, filterId, dto) => {
  const cs = rule.conditions || [];
  const first = cs.findIndex((c) => c.fromFilter === filterId);
  const fresh = (dto?.conditions || []).map((c) => ({ ...c, id: null, fromFilter: filterId, links: {} }));
  const kept = cs.filter((c) => c.fromFilter !== filterId);
  const at = first < 0 ? kept.reduce((m, c, i) => (isLinkedCondition(c) ? i + 1 : m), 0) : first;
  const link = dto?.link || { filterId, version: dto?.filter?.version, name: dto?.filter?.name };
  return {
    ...rule,
    conditions: [...kept.slice(0, at), ...fresh, ...kept.slice(at)],
    filterLinks: (rule.filterLinks || []).map((l) => (l.filterId === filterId
      ? { filterId, version: link.version ?? l.version, name: link.name || l.name } : l)),
  };
};

/** Drops an empty `filterLinks` (the wire omits it; the signature compares it). */
const tidy = (rule) => {
  if ((rule.filterLinks || []).length) return rule;
  const out = { ...rule };
  delete out.filterLinks;
  return out;
};

/**
 * "Turn into editable conditions" (D-L2): the snapshot conditions stay where they are as ordinary
 * conditions (ids kept), the link entry goes, the note gets `copied from filter «X» vN`. No network.
 */
export const convertLinkToCopy = (rule, filterId) => {
  const link = (rule.filterLinks || []).find((l) => l.filterId === filterId);
  if (!link) return rule;
  return tidy({
    ...rule,
    note: appendNote(rule.note, `copied from filter «${link.name || 'filter'}» v${link.version}`),
    conditions: (rule.conditions || []).map((c) => {
      if (c.fromFilter !== filterId) return c;
      const out = { ...c, links: {} };
      delete out.fromFilter;
      return out;
    }),
    filterLinks: rule.filterLinks.filter((l) => l.filterId !== filterId),
  });
};

/** "Remove link": the link entry and its conditions go. */
export const removeLink = (rule, filterId) => tidy({
  ...rule,
  conditions: (rule.conditions || []).filter((c) => c.fromFilter !== filterId),
  filterLinks: (rule.filterLinks || []).filter((l) => l.filterId !== filterId),
});

/**
 * The Update popover's diff of two snapshots, by position and kind (designer §3.5): `[{kind:
 * 'same'|'changed'|'added'|'removed', from?, to?}]`. `textOf(condition)` gives the sentence. Equal
 * conditions are `same`; the same type (and the same channel metric) is `changed`; else removed + added.
 */
export const snapshotDiff = (oldConds, newConds, textOf) => {
  const a = oldConds || [];
  const b = newConds || [];
  const kindOf = (c) => (c?.type === 'CHANNEL_METRIC' ? `CH:${c.metric}:${c.level}:${c.tf}` : c?.type);
  const out = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x && y) {
      if (JSON.stringify(x) === JSON.stringify(y)) out.push({ kind: 'same', to: textOf(y) });
      else if (kindOf(x) === kindOf(y)) out.push({ kind: 'changed', from: textOf(x), to: textOf(y) });
      else {
        out.push({ kind: 'removed', from: textOf(x) });
        out.push({ kind: 'added', to: textOf(y) });
      }
    } else if (x) out.push({ kind: 'removed', from: textOf(x) });
    else out.push({ kind: 'added', to: textOf(y) });
  }
  return out;
};

/**
 * Why an Update can't be applied, or null: the room (Q-L2) - `v3 has 7 conditions; with R1's 4 own
 * that is 11 of 10. Remove an own condition first.`
 */
export const updateRoomProblem = (rule, filterId, dto, max = MAX_CONDITIONS) => {
  const others = (rule.conditions || []).filter((c) => c.fromFilter !== filterId).length;
  const n = (dto?.conditions || []).length;
  if (others + n <= max) return null;
  const v = dto?.filter?.version;
  return `v${v} has ${plural(n, 'condition')}; with ${ruleName(rule)}'s ${others} other${others === 1 ? '' : 's'} that is ${others + n} of ${max}. Remove an own condition first.`;
};

/** The status line after an Update: `Rule R1 now uses «X» v3. Save to create v4 of this strategy.` */
export const linkUpdatedText = (rule, dto, saved) => {
  const v = saved?.version != null ? ` v${saved.version + 1} of this strategy` : ' the strategy';
  return `Rule ${ruleName(rule)} now uses ${filterLabel(dto?.filter?.name, dto?.filter?.version)}. Save to create${v}.`;
};

/**
 * Should a linked group open by itself (D-L5)? When the server error's place (`problem`: `{condIndex,
 * rest}` of this rule) points inside it - a condition of the group, or `filterLinks[j]` of its link -
 * or a client error names one of its conditions.
 */
export const groupErrorOpen = (group, problem, condErrors = []) => {
  if (problem) {
    if (problem.condIndex != null && group.condIndexes.includes(problem.condIndex)) return true;
    if (problem.condIndex == null && typeof problem.rest === 'string'
      && new RegExp(`^filterLinks\\[${group.linkIndex}\\]`).test(problem.rest)) return true;
  }
  return group.condIndexes.some((i) => (condErrors[i] || []).length > 0);
};

/** The list pill's title (D-L3): only links with a newer readable version count. */
export const filterUpdatePillTitle = (n) => `${n === 1 ? 'A linked filter has' : `${n} linked filters have`} a newer version. Open the strategy to update (the update goes into the editor; Save creates the next version).`;
