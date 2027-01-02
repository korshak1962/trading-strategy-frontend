// src/components/strategyConstructor/operandSource.js
//
// Editor UX Stage A (screener logs/agents/architect.md §4): the Source ↔ kind mapping of an operand.
// The editor shows one "Source" menu (Price bar, the indicators, Number, Levels, the event functions,
// the position functions) plus a property (Field / Length / Value / Output). The operand JSON is
// unchanged: Source + Field map onto the operand's `kind`.
//
// - sourceOf(operand) → {source, field?}: total; an unknown kind → `UNKNOWN:<kind>`.
// - kindFor(source, field) → kind; kindFor(sourceOf(o)) === o.kind for every kind.
// - transition(operand, source, field, ctx) → the new operand: the composition of the legacy two-select
//   path, unchanged (OperandPicker.changeKind, BrickOperandEditor.changeForm, newPlainOperand), so any
//   user action writes the same operand as master. Picking the current Source / Field is a no-op.
// - sourceGroups(ctx): the grouped menu with the disabled reasons (today's reasons).
//
// Loading an operand only renders sourceOf(); no transition runs, nothing is written.
import {
  FIELD_KINDS, CONST_KIND, LEVEL_KIND, BRICK_OPERAND_KINDS, POSITION_KINDS, descriptorOf, defaultLengthOf, defaultBenchmarkOf,
  operandUnitOf, unitLabel, kindName, getIndicatorCatalog, unitsOfKind, modeForUnit, defaultParamsOf, offersKind, readsChannelKind, isDailyKind, rateClashText,
  scaleOfUnit, startOffsetOf,
} from '../../api/indicatorCatalog';
import { valueTimeframeCodes } from '../../utils/whereCanRun';
import { unitsClash } from '../universeScreener/conditionFormat';
import { newLevelOperand, newPlainOperand, newBrickOperand, newPositionOperand } from './constructedFormat';
import { eventNeedsStrength, CHANNEL_DEFAULTS } from '../../api/constructedApi';
import { marginKinds, multipleDisabledReason, multipleRight, MULTIPLE_SOURCE } from '../../utils/margin';
import { getEditorHelp, positionRefusedText, BRICK_TEXTS, POSITION_TEXTS, RULE_TEXTS, INDICATOR_GROUP_TEXTS, firstSentence } from '../../api/editorTexts';

export const PRICE_BAR = 'PRICE_BAR';
export const UNKNOWN_PREFIX = 'UNKNOWN:';

/** Sources that render a nested block / their own editor (constructor only). */
export const STAGED_SOURCES = Object.freeze([LEVEL_KIND, ...BRICK_OPERAND_KINDS, ...POSITION_KINDS]);

/** The Source of an operand: `{source, field?}` (field only for Price bar). Total. */
export const sourceOf = (o) => {
  const kind = o?.kind;
  if (kind === CONST_KIND && o.asMultiple) return { source: MULTIPLE_SOURCE };
  if (FIELD_KINDS.includes(kind)) return { source: PRICE_BAR, field: kind };
  if (kind === CONST_KIND || kind === LEVEL_KIND || BRICK_OPERAND_KINDS.includes(kind) || POSITION_KINDS.includes(kind)) {
    return { source: kind };
  }
  if (kind && descriptorOf(kind)) return { source: kind };
  return { source: `${UNKNOWN_PREFIX}${kind ?? ''}` };
};

/** The kind of a Source (+ Field). Inverse of sourceOf. */
export const kindFor = (source, field = null) => {
  if (source === PRICE_BAR) return field || 'CLOSE';
  if (source === MULTIPLE_SOURCE) return CONST_KIND;
  if (typeof source === 'string' && source.startsWith(UNKNOWN_PREFIX)) return source.substring(UNKNOWN_PREFIX.length);
  return source;
};

export const isStagedSource = (source) => STAGED_SOURCES.includes(source);

/**
 * Legacy OperandPicker.changeKind: a new kind takes its own default length and an allowed TF; CONST
 * keeps the rest of the operand. CORR: a new kind with a benchmark takes its default benchmark, a
 * kind without one drops `benchmark` (the operand JSON of every other kind stays as before). KAIRI:
 * `mode` is dropped too; a kind with forms takes the form whose unit is `otherUnit` (the left side's
 * unit, on the right side: KAIRI against a DIST_* line gets ATR), else the default form (no `mode`).
 * Channel line: a kind that reads a channel starts at its default parameters, the current channel and the strategy's
 * last detector settings (`channelSpec`); any other kind has none of these fields.
 * An interest rate has one value a day and no timeframe (`tf` null).
 * An average starts at Bars back −1 (`startOffsetOf`); leaving it at that number goes back to 0, so the next value does not
 * silently read the bar before.
 * Applied to `value` as `{...value, ...patch}`.
 */
export const legacyChangeKind = (value, kind, allowRun, otherUnit = null, channelSpec = null) => {
  const { params: _params, level: _level, channel: _channel, ...kept } = value || {};
  const started = startOffsetOf(kept.kind);
  const plain = started != null && Number(kept.offset) === started ? { ...kept, offset: 0 } : kept;
  if (kind === CONST_KIND) return { ...plain, kind };
  const okTfs = valueTimeframeCodes(kind, { strategy: allowRun === true });
  const { benchmark: _dropped, mode: _droppedMode, ...rest } = plain;
  const out = {
    ...rest,
    kind,
    n: defaultLengthOf(kind),
    tf: isDailyKind(kind) ? null : okTfs.includes(value.tf) ? value.tf : okTfs[0],
  };
  if (startOffsetOf(kind) != null) out.offset = startOffsetOf(kind);
  // CORR: a new kind with a benchmark takes its default (SPY); any other kind carries none
  const benchmark = defaultBenchmarkOf(kind);
  if (benchmark) out.benchmark = benchmark;
  const mode = modeForUnit(kind, otherUnit);
  if (mode) out.mode = mode;
  const params = defaultParamsOf(kind);
  if (params) out.params = params;
  if (readsChannelKind(kind)) {
    out.level = 0;
    out.channel = { ...(channelSpec || CHANNEL_DEFAULTS) };
  }
  return out;
};

/**
 * Legacy BrickOperandEditor.changeForm, verbatim (form = 'VALUE' | LEVEL | a brick | a position kind).
 * Returns the operand unchanged when the form is the current one.
 */
export const legacyChangeForm = (value, f, { levelsSpec, otherUnit = null, positionKinds = POSITION_KINDS } = {}) => {
  const form = STAGED_SOURCES.includes(value?.kind) ? value.kind : 'VALUE';
  if (f === form) return value;
  if (f === 'VALUE') return newPlainOperand();
  if (f === LEVEL_KIND) return newLevelOperand(levelsSpec, otherUnit === 'ATR_MULTIPLE' ? 'DIST_SUPPORT_ATR' : 'SUPPORT_LINE');
  if (positionKinds.includes(f)) return newPositionOperand(f, value, levelsSpec); // STICKY_SINCE_ENTRY: the Levels template
  return newBrickOperand(f, levelsSpec, BRICK_OPERAND_KINDS.includes(value?.kind) ? value : null);
};

/**
 * The operand after the user picks `source` (+ `field` for Price bar).
 * @param {Object} current the current operand
 * @param {string} source the picked Source
 * @param {string|null} field the picked field (Price bar), default: the current field, else CLOSE
 * @param {{allowRun?: boolean, levelsSpec?: Object, channelSpec?: Object, otherUnit?: string|null, positionKinds?: string[]}} ctx
 */
export const transition = (current, source, field = null, ctx = {}) => {
  const cur = sourceOf(current);
  if (source === cur.source && (source !== PRICE_BAR || !field || field === cur.field)) return current;
  if (source === MULTIPLE_SOURCE) return multipleRight(current?.tf); // the comparison adds its margin (margin.js withRight)
  let operand = current;
  if (cur.source === MULTIPLE_SOURCE) {
    const { asMultiple: _form, ...number } = current;
    operand = number;
  }
  if (isStagedSource(source)) return legacyChangeForm(operand, source, ctx);
  const kind = kindFor(source, source === PRICE_BAR ? (field || 'CLOSE') : null);
  if (isStagedSource(operand?.kind)) {
    // staged → plain: the legacy "value" form gives RUN close[0]; picking close there was a no-op
    const plain = newPlainOperand();
    return kind === plain.kind ? plain : legacyChangeKind(plain, kind, ctx.allowRun, ctx.otherUnit, ctx.channelSpec);
  }
  if (kind === operand?.kind) return operand;
  return legacyChangeKind(operand, kind, ctx.allowRun, ctx.otherUnit, ctx.channelSpec);
};

// ---- the menu ----

/**
 * Why a plain kind is disabled (legacy OperandPicker.disabledReason); null = selectable. A kind with
 * forms (KAIRI) fits when any of its forms has the left side's unit (`unitsOfKind`). `strategy`: a constructed
 * strategy (false = a screener filter, see `offersKind`).
 */
export const plainDisabledReason = (kind, otherUnit, strategy = false) => {
  const u = operandUnitOf({ kind });
  if (unitsClash(u, otherUnit) && !unitsOfKind(kind).includes(otherUnit)) {
    const rate = rateClashText(otherUnit, u);
    if (rate) return rate;
    return `${kindName(kind)} is a ${unitLabel(u)} value; the left side is a ${unitLabel(otherUnit)} value: `
      + (u === 'PRICE_RANGE' || otherUnit === 'PRICE_RANGE'
        ? distanceFitsText(strategy)
        : 'compare values of one unit (or a number)');
  }
  return null;
};

const distanceFitsText = (strategy) => {
  const kinds = marginKinds(strategy);
  return kinds.length > 1 ? `a distance in price compares only with ${kinds.map(kindName).join(', ')} or a number`
    : 'ATR compares only with ATR or a number';
};

const POSITION_REFUSED_DEFAULT = Object.freeze(['ShortClose']);

/**
 * The grouped Source menu.
 * @param {Object} ctx
 * @param {'left'|'right'} ctx.side the right side also offers Number
 * @param {string|null} ctx.otherUnit the left side's unit (right side): disables kinds of another unit
 * @param {string|null} [ctx.otherScale] the left side's scale (operandScaleOf), for "k × indicator"; default: its unit's
 * @param {boolean} [ctx.filter] a screener filter: an indicator that reads a channel is offered only when the screener's
 *   metadata lists it
 * @param {boolean} [ctx.multiple] offer "k × indicator" (right side)
 * @param {boolean} [ctx.levels] offer Levels (constructor)
 * @param {Array} [ctx.bricks] brick kinds `[{name, label, tooltip}]` to offer (constructor, not inside an anchor)
 * @param {Array} [ctx.positions] position kinds `[{name, label, tooltip}]` to offer (a rule side only)
 * @param {string|null} [ctx.signalType] the rule's signal type: "From my open long" is refused in ShortClose
 * @param {string[]} [ctx.refusedInRules] meta.position.refusedInRules
 * @param {string} ctx.current the current Source (always listed, never disabled)
 * An indicator with a `group` in its descriptor (Rates) stands in that group, after Market data.
 * @returns {Array<{name, label, tooltip, title?, items: Array<{source, label, tooltip, disabledReason}>}>}
 */
export const sourceGroups = (ctx) => {
  const help = getEditorHelp().operand;
  const { side, otherUnit = null, current = null } = ctx;
  const g = (name) => ({ name, label: help.groups[name]?.label || name, tooltip: help.groups[name]?.tooltip || '', items: [] });
  const market = g('MARKET');
  const own = new Map(); // the groups the descriptors name
  const groupOf = (name) => {
    if (!name) return market;
    if (!own.has(name)) {
      const tooltip = INDICATOR_GROUP_TEXTS[name] || '';
      own.set(name, { name, label: name, tooltip, title: tooltip, items: [] });
    }
    return own.get(name);
  };
  const fieldReasons = FIELD_KINDS.map((k) => plainDisabledReason(k, side === 'right' ? otherUnit : null, !ctx.filter));
  market.items.push({
    source: PRICE_BAR, label: help.sources.PRICE_BAR?.label || 'Price bar', tooltip: help.sources.PRICE_BAR?.tooltip || '',
    // Price bar is disabled only when every field is
    disabledReason: fieldReasons.every(Boolean) ? fieldReasons[FIELD_KINDS.indexOf('CLOSE')] : null,
  });
  getIndicatorCatalog().kinds.filter((k) => !FIELD_KINDS.includes(k) && offersKind(k, !ctx.filter)).forEach((k) => {
    const d = descriptorOf(k);
    groupOf(d?.group).items.push({
      source: k, label: d?.menuLabel || d?.displayName || k, tooltip: d?.tooltip || d?.description || '',
      disabledReason: plainDisabledReason(k, side === 'right' ? otherUnit : null, !ctx.filter),
    });
  });
  const groups = [market, ...own.values()];
  if (side === 'right') {
    const num = g('NUMBER');
    num.items.push({ source: CONST_KIND, label: help.sources.CONST?.label || 'Number', tooltip: help.sources.CONST?.tooltip || '', disabledReason: null });
    if (ctx.multiple || current === MULTIPLE_SOURCE) {
      num.items.push({
        source: MULTIPLE_SOURCE, label: help.sources.MULTIPLE?.label || 'k × indicator', tooltip: help.sources.MULTIPLE?.tooltip || '',
        disabledReason: multipleDisabledReason(ctx.otherScale ?? scaleOfUnit(otherUnit), !ctx.filter),
      });
    }
    groups.push(num);
  }
  if (ctx.levels) {
    const lv = g('LEVELS');
    lv.items.push({ source: LEVEL_KIND, label: help.sources.LEVEL?.label || 'Levels', tooltip: help.sources.LEVEL?.tooltip || '', disabledReason: null });
    groups.push(lv);
  }
  if (Array.isArray(ctx.bricks) && ctx.bricks.length) {
    const ev = g('EVENT_FUNCTIONS');
    ctx.bricks.forEach((k) => ev.items.push({ source: k.name, label: k.label || k.name, tooltip: k.tooltip || '', disabledReason: null }));
    groups.push(ev);
  }
  if (Array.isArray(ctx.positions) && ctx.positions.length) {
    const pos = g('POSITION_FUNCTIONS');
    const refused = (ctx.refusedInRules || POSITION_REFUSED_DEFAULT).includes(ctx.signalType);
    ctx.positions.forEach((k) => pos.items.push({
      source: k.name, label: k.label || k.name, tooltip: k.tooltip || '',
      disabledReason: refused ? (ctx.refusedText || positionRefusedText()) : null,
    }));
    groups.push(pos);
  }
  // the current Source is never disabled; one this menu does not list is appended as is
  groups.forEach((gr) => gr.items.forEach((it) => { if (it.source === current) it.disabledReason = null; }));
  if (current && !groups.some((gr) => gr.items.some((it) => it.source === current))) {
    const kind = kindFor(current);
    const staged = isStagedSource(kind);
    groups.push({
      name: 'CURRENT', label: '', tooltip: '', items: [{
        source: current,
        label: current.startsWith(UNKNOWN_PREFIX) ? `${kind} (not in this version)` : `${kind}${staged ? ' (not allowed here)' : ''}`,
        tooltip: '', disabledReason: null,
      }],
    });
  }
  return groups;
};

/** The item of `source` in the groups (for its tooltip / label), or null. */
export const sourceItemOf = (groups, source) => {
  for (const gr of groups) {
    const it = gr.items.find((x) => x.source === source);
    if (it) return it;
  }
  return null;
};

/**
 * The ⓘ text of an operand's Source (the help line of a comparison). `kinds`: the live meta kinds
 * (meta.bricks.kinds / meta.position.kinds, `{name, tooltip, hint}`) the Source menu shows, so the
 * help line of an event / since-entry source reads the same text as its ⓘ (tester M7); the static
 * fallbacks only when no kind is given.
 */
export const sourceTooltipOf = (o, kinds = null) => {
  const help = getEditorHelp().operand;
  const { source, field } = sourceOf(o);
  if (source === PRICE_BAR) return help.barFields[field]?.tooltip || help.sources.PRICE_BAR?.tooltip || '';
  if (source === CONST_KIND || source === LEVEL_KIND || source === MULTIPLE_SOURCE) return help.sources[source]?.tooltip || '';
  if (BRICK_OPERAND_KINDS.includes(source) || POSITION_KINDS.includes(source)) {
    const k = Array.isArray(kinds) ? kinds.find((x) => x?.name === source) : null;
    const live = (k && k.tooltip) || '';
    if (live) return live;
    return (BRICK_OPERAND_KINDS.includes(source) ? BRICK_TEXTS : POSITION_TEXTS)[source]?.tooltip || '';
  }
  const d = descriptorOf(source);
  return d?.tooltip || d?.description || '';
};

/** The help line of a comparison: the first sentence of each side's Source tooltip (distinct ones). */
export const compareHelpLine = (sideTips) => sideTips.map(firstSentence).filter(Boolean)
  .filter((t, i, a) => a.indexOf(t) === i).join(' · ');

/**
 * The Levels Event menu: the `inMenu` events, plus the selected one when it is out of the menu
 * (BROKEN_DOWN, labelled "(retired)") or unknown to this build ("(not in this version)").
 */
export const eventMenuOf = (events, selected) => {
  const shown = (events || []).filter((e) => e.inMenu !== false || e.name === selected);
  if (selected && !(events || []).some((e) => e.name === selected)) {
    shown.push({ name: selected, label: `${selected} ${RULE_TEXTS.unknownSuffix}`, tooltip: '', needsStrength: eventNeedsStrength(selected) });
  }
  return shown;
};
