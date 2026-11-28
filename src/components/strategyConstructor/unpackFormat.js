// src/components/strategyConstructor/unpackFormat.js
//
// Stage 4c-2a "Unpack a strategy or case…" (screener logs/agents/architect.md §1 / §7, designer.md
// §2-§5): the pure parts of UnpackDialog - source lists, option defaults, the live prefix check,
// the parameters table texts, the counters line, the trades-per-parameter warning (D1) and the
// hand-over of the unpacked definition to the editor draft (Q-U4, D3). The backend does the merge
// (pin, fold, rename, limits): nothing here recomputes it, the dialog only shows the server's answer.
import { UNPACK_MODE, UNPACK_PREFIX_RE, referenceCount } from '../../api/constructedApi';
import { isConstructedKey, parseConstructedKey, newRule } from './constructedFormat';

/** Axis names are at most 32 characters after `$` (architect §2.4). */
export const AXIS_NAME_MAX = 32;
/** D1 (owner 2026-11-28): warn below 10 trades per swept parameter on a grid of 100+ points. */
export const MIN_TRADES_PER_SWEPT_AXIS = 10;
export const LARGE_GRID_POINTS = 100;

export const UNPACK_SOURCE_KIND = Object.freeze({ STRATEGY: 'STRATEGY', CASE: 'CASE' });

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmtNum = (v) => {
  const x = n(v);
  if (x == null) return '—';
  return Number.isInteger(x) ? x.toLocaleString('en-US') : String(Number(x.toFixed(6))).replace('-', '−');
};
const fmtPlain = (v) => {
  const x = n(v);
  if (x == null) return '—';
  return String(Number(x.toFixed(6))).replace('-', '−');
};
const plural = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

// ---- the target ----

const sameValue = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k]));
};

/** true for the editor's untouched starter rule (`newRule()` as created, no edit at all). */
export const isStarterRule = (rule) => sameValue(rule, newRule());

/**
 * The draft the unpack works on (owner 2026-11-28, BA A-U0): a never-saved strategy whose only
 * rule is the untouched starter rule unpacks as an empty strategy (`rules: []`), so the result
 * holds exactly the source's rules. An edited starter rule, or a stored strategy, is kept as is.
 */
export const unpackTargetOf = (draft) => {
  if (!draft || draft.id != null) return draft;
  const rules = draft.rules || [];
  return rules.length === 1 && isStarterRule(rules[0]) ? { ...draft, rules: [] } : draft;
};

// ---- sources ----

/**
 * The strategy select's options: every readable live strategy, the target itself last as
 * "(this strategy — a copy)" (self-unpack, BA A-U3). Unreadable ones stay listed, disabled.
 * → `[{id, name, version, key, unreadable, self}]`
 */
export const strategySourceOptions = (items, targetId = null) => {
  const list = (items || []).filter((s) => s && s.id != null);
  const others = list.filter((s) => s.id !== targetId);
  const self = list.filter((s) => s.id === targetId);
  return [...others, ...self].map((s) => ({
    id: s.id, name: s.name || `#${s.id}`, version: s.version ?? null, key: s.key ?? null,
    unreadable: s.unreadable || null, self: s.id === targetId,
  }));
};

/** Versions 1..current of a strategy, newest first. */
export const versionOptions = (current) => {
  const v = Number(current);
  if (!Number.isInteger(v) || v < 1) return [];
  return Array.from({ length: v }, (_, i) => v - i);
};

const fmtDay = (d) => (typeof d === 'string' && d.length >= 10 ? d.slice(0, 10) : (d || '?'));
const fmtPct = (v) => {
  const x = n(v);
  if (x == null) return null;
  return `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)} %`;
};

/**
 * The case select (designer §3): OPTIMIZATION cases only (manual saves and watch snapshots are not
 * unpack sources), grouped by their constructed strategy. A case with no constructed key (a class
 * strategy) is a disabled option. One option per constructed key of the case (a case with several
 * needs `strategyKey`; 0 of 23 today).
 * @param {Array} cases StrategyCaseSummaryDTO[] (GET /cases)
 * @param {Array} strategies live constructed summaries (names; a missing id = deleted)
 * → `[{label, options: [{value, caseId, strategyKey, label, disabled, title}]}]`
 */
export const caseSourceGroups = (cases, strategies = []) => {
  const byId = new Map((strategies || []).map((s) => [s.id, s]));
  const groups = new Map();
  const add = (label, opt) => {
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(opt);
  };
  (cases || []).filter((c) => c && c.id != null && (c.source == null || c.source === 'OPTIMIZATION')).forEach((c) => {
    const head = [`#${c.id}`, c.ticker, c.timeframe, `${fmtDay(c.startDate)}…${fmtDay(c.endDate)}`]
      .filter(Boolean).join(' ');
    const stats = [c.trades != null ? plural(c.trades, 'trade') : null, fmtPct(c.longPnlPercent)].filter(Boolean).join(' · ');
    const keys = (Array.isArray(c.strategyKeys) ? c.strategyKeys : []).filter(isConstructedKey);
    if (!keys.length) {
      add('Class strategies (cannot be unpacked)', {
        value: `case:${c.id}`, caseId: c.id, strategyKey: null, disabled: true,
        label: `${head}${stats ? ` · ${stats}` : ''} — class strategies can't be unpacked`,
        title: classCaseTitle(templateNameOf(c.blockedReason)),
      });
      return;
    }
    keys.forEach((key) => {
      const k = parseConstructedKey(key);
      const s = byId.get(k.id);
      const name = s ? `${s.name} v${k.version}` : `#${k.id} v${k.version} (strategy deleted)`;
      add(s ? s.name : `#${k.id} (strategy deleted)`, {
        value: `case:${c.id}:${key}`, caseId: c.id, strategyKey: key, disabled: false,
        label: `${head}${stats ? ` · ${stats}` : ''} · ${name}${keys.length > 1 ? ` (${keys.length} strategies in the case)` : ''}`,
        title: c.name || undefined,
      });
    });
  });
  // constructed groups first (by name), the class group last
  return [...groups.entries()]
    .sort(([a], [b]) => (a.startsWith('Class ') - b.startsWith('Class ')) || a.localeCompare(b))
    .map(([label, options]) => ({ label, options }));
};

/**
 * The template a class case should be rebuilt from, read from the case row's `blockedReason`
 * (backend RemovedStrategies hint: `… create it from the template 'Higher prev high' …`) or a 400
 * message (`… from the template «SMA tilt» first …`); null when neither names one.
 */
export const templateNameOf = (text) => {
  if (typeof text !== 'string') return null;
  const m = /the template [«'"]([^»'"]+)[»'"]/.exec(text);
  return m ? m[1] : null;
};

/** The class-case option title: the named template when known, else the generic advice. */
export const classCaseTitle = (templateName) => (templateName
  ? `Only constructed strategies can be unpacked. Create a strategy from the template «${templateName}» first, then unpack it.`
  : 'Only constructed strategies can be unpacked. Create a strategy from its template first, then unpack it.');

/**
 * How many of the source's parameters the case optimized (designer §3 "13 parameters, 5 were
 * optimized"), from the case itself (`GET /cases/{id}`: `config.strategyNameToParams[key]`, a
 * ParamVO is swept when `step > 0` and `max > min`, backend ParamVO.isTunable) - so it does not
 * change with the "search ranges" option. null when the case or its params are not known.
 */
export const caseOptimizedCount = (caseDto, strategyKey, axisNames) => {
  const params = caseDto?.config?.strategyNameToParams?.[strategyKey];
  if (!params || typeof params !== 'object' || !Array.isArray(axisNames)) return null;
  return axisNames.filter((name) => {
    const p = params[name];
    return p && Number(p.step) > 0 && Number(p.max) - Number(p.min) > 1e-9;
  }).length;
};

/**
 * The prefilled name of the new strategy (designer §2.5): `<target name> + <Prefix>` for a target
 * with a name and rules, else the server's suggestion (`<source> (unpacked)`).
 */
export const suggestedNewName = (dto, targetName, targetRuleCount) => {
  const t = typeof targetName === 'string' ? targetName.trim() : '';
  if (t && targetRuleCount > 0 && dto?.prefix) return `${t} + ${dto.prefix}`;
  return dto?.definition?.name || '';
};

/** The request `source` of the dialog's selection, or null while nothing is chosen. */
export const unpackSourceOf = ({ kind, strategyId, version, caseOption }) => {
  if (kind === UNPACK_SOURCE_KIND.CASE) {
    return caseOption && !caseOption.disabled
      ? { caseId: caseOption.caseId, ...(caseOption.strategyKey ? { strategyKey: caseOption.strategyKey } : {}) }
      : null;
  }
  if (strategyId == null || strategyId === '' || version == null) return null;
  return { key: `Constructed:${strategyId}@${version}` };
};

/**
 * The source summary facts (designer §3): rules, parameters (fixed), short rules, Levels, channel.
 * `def` = an editor-shaped definition (`rules`, `axes`).
 */
export const sourceFacts = (def) => {
  const rules = def?.rules || [];
  const axes = def?.axes || [];
  const fixed = axes.filter((a) => a.min !== '' && a.max !== '' && Number(a.min) === Number(a.max)).length;
  const conds = rules.flatMap((r) => (r.conditions || []).map((c) => c.condition));
  const json = JSON.stringify(conds);
  return {
    rules: rules.length,
    axes: axes.length,
    fixed,
    hasShort: rules.some((r) => /^Short/.test(r.signalType || '')),
    usesLevels: /"LEVEL_EVENT"|"kind":"LEVEL"|STICKY_SINCE_ENTRY/.test(json),
    usesChannel: conds.some((c) => c?.type === 'CHANNEL_METRIC'),
  };
};

// ---- options ----

/**
 * Q-U4: where the result is saved by default. An unsaved target is always a new strategy; a stored
 * target referenced by cases / watches / profiles defaults to a new strategy; an unreferenced
 * stored target gets a new version.
 */
export const defaultUnpackMode = ({ targetId, references }) => {
  if (targetId == null) return UNPACK_MODE.NEW_STRATEGY;
  return referenceCount(references) > 0 ? UNPACK_MODE.NEW_STRATEGY : UNPACK_MODE.NEW_VERSION;
};

/** The "Where to save" box is shown only for a stored target with references (designer §2). */
export const showWhereToSave = ({ targetId, references }) => targetId != null && referenceCount(references) > 0;

/**
 * The live prefix check under the field (designer §4): characters / length, then the first copied
 * axis name that would pass 32 characters. `sourceAxes` = the source names of the axes that stay
 * (`$BuyLow`), as the last preview listed them. null = fine (the server still has the last word).
 */
export const prefixProblem = (prefix, sourceAxes = []) => {
  const p = typeof prefix === 'string' ? prefix.trim() : '';
  if (!p) return null; // empty = the default prefix
  if (!UNPACK_PREFIX_RE.test(p)) {
    return p.length > 13
      ? `At most 13 characters (this one has ${p.length}).`
      : 'Letters and digits only, starting with a letter (no “_”, spaces or signs).';
  }
  const names = (sourceAxes || []).map((s) => String(s || '').replace(/^\$/, '')).filter(Boolean);
  const longest = names.reduce((a, b) => (b.length > a.length ? b : a), '');
  if (longest && p.length + 1 + longest.length > AXIS_NAME_MAX) {
    const fit = AXIS_NAME_MAX - 1 - longest.length;
    return `$${p}_${longest} would be ${p.length + 1 + longest.length} of ${AXIS_NAME_MAX} characters. `
      + (fit >= 1 ? `Use a prefix of at most ${fit} character${fit === 1 ? '' : 's'}.` : 'This source has a parameter name too long to prefix.');
  }
  return null;
};

/** "axes become $Chh_BuyLow … (longest: $Chh_SellLow, 11 of 32)", or null with no copied axes. */
export const prefixNote = (prefix, rows = []) => {
  const kept = (rows || []).filter((r) => !r.folded && r.name);
  if (!kept.length) return prefix ? 'Every copied parameter becomes a number: the prefix is not used.' : null;
  const longest = kept.reduce((a, b) => (b.name.length > a.name.length ? b : a));
  return `parameters become ${kept[0].name}${kept.length > 1 ? ' …' : ''} `
    + `(longest: ${longest.name}, ${longest.name.length - 1} of ${AXIS_NAME_MAX})`;
};

// ---- the parameters table ----

/** `−0.2..0 step 0.1 (−0.1)` for a range, `−0.25` for a fixed value. */
export const axisValueText = (row) => {
  if (!row) return '—';
  const { min, max, step, value } = row;
  if (min != null && max != null && max > min) {
    return `${fmtPlain(min)}..${fmtPlain(max)}${step != null ? ` step ${fmtPlain(step)}` : ''} (${fmtPlain(value)})`;
  }
  return fmtPlain(value ?? min);
};

/** The "What happens" cell of an axis row. */
export const axisRowWhat = (row, { caseSource = false, caseRanges = false } = {}) => {
  if (row.folded) return caseSource ? 'turned into a number (best value)' : 'turned into a number';
  const parts = [row.name && row.source && row.name !== row.source ? 'renamed' : 'kept'];
  if (caseSource && caseRanges && row.swept) parts.push('case range');
  else if (caseSource && !caseRanges) parts.push('pinned at the best value');
  else if (!row.swept && row.min === row.max) parts.push('fixed');
  return parts.join(', ');
};

/**
 * `Parameters 2 + 3 = 5 of 16 (1 turned into a number) · Optimize grid 6,600 points · Rules 6 of 20`.
 * When folding is what keeps the result under the limit (`totalAxesWithoutFold` > `maxAxes`), the
 * parenthesis says so: `(12 turned into numbers; 26 without that, over the limit)`.
 */
export const countsLine = (c) => {
  if (!c) return '';
  const parts = [];
  if (c.targetAxes != null && c.addedAxes != null && c.totalAxes != null) {
    let s = `Parameters ${c.targetAxes} + ${c.addedAxes} = ${c.totalAxes} of ${c.maxAxes}`;
    if (c.foldedAxes) {
      const over = c.totalAxesWithoutFold != null && c.maxAxes != null && c.totalAxesWithoutFold > c.maxAxes
        ? `; ${c.totalAxesWithoutFold} without that, over the limit` : '';
      s += ` (${c.foldedAxes} turned into ${c.foldedAxes === 1 ? 'a number' : 'numbers'}${over})`;
    }
    parts.push(s);
  }
  if (c.gridPoints != null) parts.push(`Optimize grid ${fmtNum(c.gridPoints)} point${c.gridPoints === 1 ? '' : 's'}`);
  if (c.rules != null) parts.push(`Rules ${c.rules} of ${c.maxRules}`);
  return parts.join(' · ');
};

/**
 * The counters of a 400 `UNPACK_AXES_LIMIT` (the body has no counts; its message is
 * `The target has 14 axes and unpacking adds 3 (1 more folded): 14 + 3 = 17 > 16. …`, backend
 * ConstructedUnpacker). → `{targetAxes, addedAxes, totalAxes, maxAxes, over}` or null.
 */
export const axesLimitOf = (message) => {
  const m = /(\d+) \+ (\d+) = (\d+) > (\d+)/.exec(typeof message === 'string' ? message : '');
  if (!m) return null;
  const [targetAxes, addedAxes, totalAxes, maxAxes] = m.slice(1).map(Number);
  return { targetAxes, addedAxes, totalAxes, maxAxes, over: totalAxes - maxAxes };
};

/** `Parameters 14 + 12 = 26 of 16 · 10 over` (designer §2.4), or null. */
export const axesLimitLine = (limit) => (limit
  ? `Parameters ${limit.targetAxes} + ${limit.addedAxes} = ${limit.totalAxes} of ${limit.maxAxes} · ${limit.over} over`
  : null);

/**
 * The server warnings the dialog lists as they come, without the ones it shows in its own words:
 * `UNPACK_LEVELS_L1_ONLY` (the Levels note), `UNPACK_CASE_RANGES` while the D1 warning is shown
 * (it carries the same Pardo sentence), `UNPACK_POSITION_DEPENDENT` (the client PD line is dropped
 * instead when it comes - see `showsPdWarning`).
 */
export const listedUnpackWarnings = (items, { d1 = false } = {}) => (items || [])
  .filter((w) => w && w.code !== 'UNPACK_LEVELS_L1_ONLY' && !(d1 && w.code === 'UNPACK_CASE_RANGES'));

/** true when the server sent its own position-dependent / TF-narrowed warning (the client line is then not shown). */
export const hasWarningCode = (items, code) => (items || []).some((w) => w?.code === code);

/**
 * The note the backend appends to every unpacked rule (ConstructedUnpacker): `from «S» v1`, or
 * `from case #321 «name» (S v1)`.
 */
export const unpackedFromText = (src) => {
  if (!src) return '';
  const sv = `${src.name}${src.version != null ? ` v${src.version}` : ''}`;
  return src.kind === 'CASE'
    ? `from case #${src.caseId}${src.caseName ? ` «${src.caseName}»` : ''} (${sv})`
    : `from «${src.name}»${src.version != null ? ` v${src.version}` : ''}`;
};

/**
 * D1: the overfitting warning of "use the case's search ranges" - fewer than 10 trades per swept
 * parameter on a grid of 100+ points. null otherwise (below 100 points the counters show the number).
 */
export const tradesPerAxisWarning = (counts, { caseSource = false, caseRanges = false, caseTrades = null } = {}) => {
  if (!caseSource || !caseRanges || !counts) return null;
  const tpa = counts.tradesPerSweptAxis;
  const swept = counts.sweptAxes;
  const grid = counts.gridPoints;
  if (tpa == null || !swept || grid == null) return null;
  if (!(tpa < MIN_TRADES_PER_SWEPT_AXIS && grid >= LARGE_GRID_POINTS)) return null;
  const trades = caseTrades != null ? `${caseTrades} trades over ` : '';
  return `${trades}${plural(swept, 'optimized parameter')} = ${fmtPlain(Number(tpa.toFixed(1)))} trades per parameter `
    + `(fewer than ${MIN_TRADES_PER_SWEPT_AXIS}) on a ${fmtNum(grid)}-point grid. Re-optimizing what the case already found `
    + 'on the same data is likely to fit noise. Keep the best values unless you will validate on other data.';
};

/** "Runs on DAY / WEEK → WEEK" when the result runs on fewer TFs than the target, else null. */
export const narrowedTfText = (rtf) => {
  const t = rtf?.target || [];
  const r = rtf?.result || [];
  if (!t.length || !r.length) return null;
  if (t.length === r.length && t.every((x) => r.includes(x))) return null;
  return `This strategy runs on ${t.join(' / ')}; after unpacking it runs on ${r.join(' / ')} only.`;
};

/** The source rules the unpack adds, as the merged definition holds them (after the target's). */
export const addedRulesOf = (dto, targetRuleCount) => {
  const rules = dto?.definition?.rules || [];
  const added = rules.slice(Math.max(0, targetRuleCount));
  // the predicted ids (`R7`) name the rows; the save assigns exactly these (architect §0.3)
  return added.map((r, i) => {
    const id = dto.rules?.[i]?.newRuleId;
    return id != null && r.id == null ? { ...r, id } : r;
  });
};

// ---- hand-over to the editor (Q-U4, D3) ----

/**
 * The editor state after "Unpack": `{draft, saved, notice}`.
 * - NEW_STRATEGY: an unsaved new strategy (id null, saved null) holding target + unpacked parts,
 *   named `name` (the dialog's field; the server's suggestion by default). The original is untouched.
 * - NEW_VERSION: the same strategy, its rules / axes / constraints replaced by the merged ones;
 *   name and note stay the draft's. Save then creates the next version.
 * `dirty` = the stored draft had unsaved edits (they travel into the new strategy; the notice says so).
 */
export const applyUnpack = ({ draft: editorDraft, saved, dto, mode, name = null, dirty = false }) => {
  const draft = unpackTargetOf(editorDraft);
  const def = dto.definition;
  const added = Math.max(0, def.rules.length - (draft.rules || []).length);
  const src = dto.source.kind === 'CASE'
    ? `case #${dto.source.caseId}${dto.source.name ? ` («${dto.source.name}» v${dto.source.version})` : ''}`
    : `«${dto.source.name}»${dto.source.version != null ? ` v${dto.source.version}` : ''}`;
  const what = `Unpacked ${plural(dto.rules?.length || added, 'rule')} from ${src}.`;
  const parts = { rules: def.rules, axes: def.axes, constraints: def.constraints };
  if (mode === UNPACK_MODE.NEW_VERSION && draft.id != null) {
    return {
      draft: { ...draft, ...parts },
      saved,
      notice: `${what} Review them, then Save (creates v${(saved?.version ?? 0) + 1}).`,
    };
  }
  const wasStored = draft.id != null;
  const dirtyOriginal = wasStored && dirty === true;
  const newName = (name && name.trim()) || (!wasStored && draft.name?.trim())
    || suggestedNewName(dto, saved?.name || draft.name, (draft.rules || []).length);
  const next = {
    id: null, name: newName, note: draft.note || def.note || '',
    ...parts,
  };
  let notice = `${what} Review them, then Save (creates the new strategy).`;
  if (wasStored) {
    const orig = saved?.name || draft.name || `#${draft.id}`;
    notice = `${what} This is a new strategy; «${orig}» itself is unchanged. Review the rules, then Save (creates v1).`;
    if (dirtyOriginal) notice += ` The unsaved changes of «${orig}» went into the new strategy.`;
  }
  return { draft: next, saved: null, notice };
};

/**
 * Latest-wins request counter of the dialog's preview: `next()` before a request, `isCurrent(t)`
 * when its answer arrives (an older answer is dropped), `cancel()` on close.
 */
export const createRequestSequence = () => {
  let seq = 0;
  return {
    next: () => { seq += 1; return seq; },
    isCurrent: (t) => t === seq,
    cancel: () => { seq += 1; },
  };
};
