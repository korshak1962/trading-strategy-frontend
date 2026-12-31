// src/components/StrategyConfig.jsx
import { timeframeCodes, timeframeLabel } from '../api/timeframes';
import { useEffect, useRef, useState } from 'react';
import './StrategyConfig.css';
import { getParamDescription, OPTIMIZE_FIELD_DESCRIPTIONS } from '../utils/paramDescriptions';
import './screening/SensitivityView.css';
import { flagLabel } from './screening/screeningFormat';
import {
  constructedLabel, currentVersionOf, groupThresholds, isAxisName, isConstructedKey, parseConstructedKey, parseThresholdName,
  constraintText, firstConstraintViolation, violationText, channelMetricsOf, dailyLengthsOf, thresholdTextsOf,
} from './strategyConstructor/constructedFormat';
import ConstructedAttempts from './strategyConstructor/ConstructedAttempts';
import { getConstructedVersionCached } from '../api/constructedApi';
import {
  COMMON_WIDTH_TOOLTIP, isMinWidthParam, minWidthAxesOf, minWidthFields, minWidthParamLabel, minWidthParamOf, minWidthRangeProblem,
  ownChannelReads, settingValueText,
} from './strategyConstructor/channelMinWidth';
import {
  confirmAxesOf, confirmNumberError, confirmParamAfter, confirmParamLabel, confirmParamOf, isConfirmParam,
} from './strategyConstructor/channelConfirm';
import IndicatorNumbersGroup from './strategyConstructor/IndicatorNumbersGroup';
import IndicatorParamField from './strategyConstructor/IndicatorParamField';
import {
  belowNote, changedNumbersText, commitIndicatorParam, conditionSpecOf, indicatorParamLabel, indicatorParamProblem, inGroups, isEmptyIndicatorParam, isIndicatorParam, numberSpecOf, useIndicatorSpecs, withIndicatorFields,
} from './strategyConstructor/indicatorParams';
import { numberAxisProblem, rangeContext, rangeProblem } from './strategyConstructor/runRanges';
import useConstructedVersions from './strategyConstructor/useConstructedVersions';
import {
  EMPTY_FIELD_TEXT, WIDTH_LIMIT_TOOLTIP, addOwn, addableOwn, changeOnly, commitCondition, commitMinWidth, commitMinWidthRange, fieldLine, fieldProblem,
  fieldRows, fieldTooltipPrefix, hasOwnNumbers, isEmptyField, isWidthConditionParam, isWidthLowerLimit, mayBeEmpty, noteHolds, noteTouchedBy, paramsWithFields,
  placeholderOf, removeOwn, runWidthModel, scopeText, searchWidthInstead, undo, unusedText, useAsMinWidth as takeAsMinWidth, useHere as lowerConditions, widthFieldOf, widthLine,
} from './strategyConstructor/runMinWidth';
import useOwnWidthTimeframes from './strategyConstructor/useOwnWidthTimeframes';
import { RunMinWidthLine, RunMinWidthNote, RunMinWidthScope } from './strategyConstructor/RunMinWidthNote';
import { signalWord } from '../utils/displayLabels';
import { trackPress } from '../utils/pressTracker';
import CommitNumberInput from './common/CommitNumberInput';
// shared hover/focus tooltip (editor UX Stage A: extracted to common/, same markup and classes)
import InfoTooltip from './common/InfoTooltip';


// Optimize mode: a small chip on params whose range came from the applied parameter profile
// (screener BA-021 §8.4). Read-only display; editing the range removes the chip.
const ProfileChip = ({ chip }) => {
  const eta = typeof chip.eta2 === 'number' && Number.isFinite(chip.eta2) ? ` · η² ${chip.eta2.toFixed(3)}` : '';
  const flags = (chip.flags || []).length > 0 ? ` · ${chip.flags.map(flagLabel).join(', ')}` : '';
  const title = `${chip.frozen ? 'Frozen by the parameter profile' : 'Range from the parameter profile'}`
    + ` · ${chip.verdict || 'n/a'}${eta}${flags}`;
  return (
    <span className={`param-profile-chip${chip.frozen ? ' param-profile-chip--frozen' : ''}`} title={title} data-testid="param-profile-chip">
      {chip.frozen ? 'frozen by profile' : 'range from profile'}
    </span>
  );
};

// Constructed thresholds R1.C2.tolerancePct → "2 · tolerance %" inside the rule's group (a channel bound with what it
// measures: "2 · Width, % of price, min"); an axis ($Gap, stage 3a) keeps its name; a length in days says so: "1 · left length, days", "$Len, days".
const paramLabel = (paramName, texts = null) => {
  if (isAxisName(paramName)) return texts?.[paramName] || paramName;
  if (isMinWidthParam(paramName)) return minWidthParamLabel(paramName); // stage 3: "Min channel width, %"
  if (isConfirmParam(paramName)) return confirmParamLabel(paramName); // "Confirm bars", "Confirm width (× ATR)"
  if (isIndicatorParam(paramName)) return indicatorParamLabel(paramName); // the server's label

  const t = parseThresholdName(paramName, texts);
  return t ? t.label.replace(/^R\d+ · /, '') : paramName;
};

// The spoken name of a parameter's box: "R1, condition 2: Width, % of price, min"
const paramAriaLabel = (paramName, texts) => {
  const t = isMinWidthParam(paramName) || isConfirmParam(paramName) ? null : parseThresholdName(paramName, texts);
  return t ? `R${t.rule}, condition ${t.cond}: ${t.label.split(' · ').slice(2).join(' · ')}` : paramLabel(paramName, texts);
};

// Params of one strategy as titled groups: a constructed strategy's thresholds by rule, else one group.
const paramGroups = (strategyName, params, dto = null) => {
  const ruleTitle = (id) => {
    const type = (dto?.rules || []).find((r) => r.id === id)?.signalType;
    return `Rule R${id}${type ? ` · ${signalWord(type)}` : ''}`;
  };
  if (!isConstructedKey(strategyName)) return [{ title: null, entries: Object.entries(params) }];
  return groupThresholds(params, dto).map(({ rule, entries }) => ({
    title: rule === 'axes' ? 'Axes (linked parameters)' : rule === 'settings' ? 'Strategy settings'
      : rule != null ? ruleTitle(rule) : 'Other',
    entries,
  }));
};

// #37: a fixed unlinked threshold of a constructed strategy (not an axis, min == max): in Optimize
// these are collapsed into one "fixed thresholds (n)" row (they are not swept).
const isFixedThreshold = (paramName, param, dto) => {
  if (isAxisName(paramName) || (!parseThresholdName(paramName) && !isMinWidthParam(paramName) && !isConfirmParam(paramName)
    && !numberSpecOf(paramName, dto))) return false;
  if (param?.min == null || param?.max == null) return false; // a number just added, still empty
  const min = Number(param.min);
  const max = Number(param.max);
  return Number.isFinite(min) && Number.isFinite(max) && min === max;
};

// Axis constraints of a constructed strategy version (stage 3b-2, architect F12), read from
// GET /constructed/{id}/versions/{v}: listed under the params, and a point of the current values
// (Backtest) or of the current Min / Max / Step grids (Optimize) that violates one is named here,
// because the backend refuses such a run before it starts (validateGrid / compile): a 400, or a 202
// followed by a FAILED job until optimize-jobs validates the grid before the 202.
const ConstructedConstraints = ({ strategyKey, params, mode }) => {
  const parsed = parseConstructedKey(strategyKey);
  const id = parsed?.id ?? null;
  const version = parsed?.version ?? null;
  const [constraints, setConstraints] = useState([]);
  useEffect(() => {
    if (id == null || version == null) return undefined;
    let alive = true;
    getConstructedVersionCached(id, version)
      .then((dto) => { if (alive) setConstraints(dto?.constraints || []); })
      .catch(() => { if (alive) setConstraints([]); });
    return () => { alive = false; };
  }, [id, version]);
  if (constraints.length === 0) return null;
  const optimize = mode === 'optimize';
  const rangeOf = (name) => {
    const p = params?.[name];
    if (!p) return null;
    return optimize ? { value: p.value, min: p.min, max: p.max, step: p.step } : { value: p.value };
  };
  const v = firstConstraintViolation(constraints, rangeOf);
  return (
    <div className="px-1 pb-1 text-xs" data-testid="constructed-config-constraints">
      <span className="text-gray-600">Axis constraints: </span>
      <span className="font-mono">{constraints.map(constraintText).join(', ')}</span>
      {v && (
        <div className="mt-0.5 text-red-700" role="alert" data-testid="constructed-config-constraint-violation">
          {optimize
            ? `The grid has a violating point: ${violationText(v)}. `
              + 'The backend will refuse this run before it starts: narrow Min / Max so that every pair satisfies it.'
            : `${violationText(v)}: the backend will refuse this run.`}
        </div>
      )}
    </div>
  );
};

// One Min channel width per strategy (designer_channel_min_width_v1 §8). Stage 3: the number is a parameter (or its
// axis), so this read-only line "Min channel width 10 % (set in the Constructor)" is shown only when the params carry
// neither (a case saved before stage 3, an older backend); absent while it loads, when it fails, for an older strategy.
const ConstructedMinWidth = ({ strategyKey }) => {
  const parsed = parseConstructedKey(strategyKey);
  const id = parsed?.id ?? null;
  const version = parsed?.version ?? null;
  const [text, setText] = useState('');
  useEffect(() => {
    if (id == null || version == null) return undefined;
    let alive = true;
    getConstructedVersionCached(id, version)
      .then((dto) => {
        if (alive) setText(dto?.channelMinWidth ? settingValueText(dto.channelMinWidth, minWidthFields(dto.rules)) : '');
      })
      .catch(() => { if (alive) setText(''); });
    return () => { alive = false; };
  }, [id, version]);
  if (!text) return null;
  return (
    <div className="px-1 pb-1 text-xs text-gray-600" data-testid="constructed-config-min-width">
      Min channel width {text} (set in the Constructor)
    </div>
  );
};

// Description of an axis of a constructed strategy: its note (StrategyInfoDTO.paramNotes of the
// listed version, stage 3a §4.3), else null (the generic text of paramDescriptions).
const axisNote = (strategyName, paramName, availableStrategies) => {
  if (!isConstructedKey(strategyName) || !isAxisName(paramName)) return null;
  const note = currentVersionOf(strategyName, availableStrategies)?.info?.paramNotes?.[paramName];
  return typeof note === 'string' && note ? note : null;
};

// Header of a constructed strategy: display name, pinned version, newer version / deleted.
const ConstructedName = ({ strategyKey, availableStrategies, onUpdateVersion }) => {
  const pinned = parseConstructedKey(strategyKey);
  const current = currentVersionOf(strategyKey, availableStrategies);
  const newer = current && current.version != null && current.version > pinned.version;
  return (
    <div className="strategy-name flex flex-wrap items-center gap-1" title={strategyKey} data-testid="constructed-config-name">
      <span>{constructedLabel(strategyKey, availableStrategies, { withVersion: false, markDeleted: false })}</span>
      <span className="px-1.5 rounded bg-indigo-100 text-indigo-800 text-xs font-medium">v{pinned.version}</span>
      <span className="text-xs font-normal text-gray-500">constructed</span>
      {!current && availableStrategies.length > 0 && (
        <span className="px-1.5 rounded bg-red-100 text-red-800 text-xs" title="Not in the list of strategies: deleted in the constructor">
          deleted
        </span>
      )}
      {newer && (
        <button
          type="button"
          className="px-1.5 rounded border border-amber-400 bg-amber-50 text-amber-800 text-xs hover:bg-amber-100"
          title={`A newer version v${current.version} exists. Update? Thresholds take the v${current.version} defaults.`}
          onClick={(e) => { e.stopPropagation(); onUpdateVersion?.(strategyKey); }}
          data-testid="constructed-update-version"
        >
          new version v{current.version} available — update?
        </button>
      )}
    </div>
  );
};

/**
 * profileChips (Optimize only): {strategyName: {paramName: {frozen, verdict, eta2, flags}}}
 * Constructed strategies (key Constructed:<id>@<v>, screener architect.md "Конструктор стратегий"
 * §4.9): shown by display name with the pinned version; "vN available — update" when the
 * constructor has a newer one (O2: never switched silently); thresholds grouped by rule.
 * availableStrategies: the StrategyInfoDTO list (display names, current versions).
 * onUpdateVersion(key): replace the pinned version with the current one.
 * ticker / attemptsRefresh: the attempt counter line (Q14).
 * onReplaceParams(strategy, params): several numbers in one step (Min channel width and the width conditions move
 * together, strategyConstructor/runMinWidth.js). loadSeq: changes when a case / watch / job is loaded into the form.
 * refused: `{strategyName, paramName, text, at}` a number the server (runMinWidth.js refusedParam) or the range check
 * (runRanges.js firstRangeProblem) refused, marked in its row; another `at` = refused once more: its row opens again.
 */
const StrategyConfig = ({
  selectedStrategies, onRemoveStrategy, onUpdateParam, mode, timeFrame, profileChips = null,
  availableStrategies = [], onUpdateVersion = null, ticker = '', attemptsRefresh = 0, onReplaceParams = null, loadSeq = 0, refused = null,
}) => {
  // Holds only explicit collapses, not the full strategy set: a strategy absent from this map
  // counts as expanded (see isExpanded). Seeding it from selectedStrategies instead would freeze
  // the set at mount, so a strategy added later would have no entry and render collapsed.
  const [collapsedStrategies, setCollapsedStrategies] = useState({});
  // #37: open "fixed thresholds" rows, {strategyName: names frozen when opened} - a threshold the
  // user starts to sweep stays in the open row (no jump under the cursor) until it is closed.
  const [openFixed, setOpenFixed] = useState({});

  const isExpanded = (strategyName) => !collapsedStrategies[strategyName];
  const versions = useConstructedVersions(Object.keys(selectedStrategies || {}));
  useIndicatorSpecs(); // the fields of the indicators' numbers appear when their description arrives
  const perVersion = (fn) => Object.fromEntries(Object.entries(versions).map(([k, dto]) => [k, fn(dto)]));
  // what each condition measures: the metric (tooltips) and the readable names of the thresholds
  const channelMetrics = perVersion((dto) => channelMetricsOf(dto.rules));
  const dailyLengths = perVersion((dto) => dailyLengthsOf(dto.rules));
  const thresholdTexts = perVersion((dto) => thresholdTextsOf(dto.rules));
  // stage 3: the Min channel width of each constructed strategy - which axis carries it, in which unit
  const minWidthAxes = perVersion((dto) => minWidthAxesOf(dto.channelMinWidth));
  const confirmAxes = perVersion((dto) => confirmAxesOf(dto.channelConfirm));

  // ---- Min channel width and the width conditions (runMinWidth.js) ----
  const rootRef = useRef(null);
  const runMode = mode === 'optimize' ? 'optimize' : 'backtest';
  const ownTfs = useOwnWidthTimeframes(Object.values(versions).some((dto) => ownChannelReads(dto.rules).length > 0));
  const modelOf = (strategyName, params) => (isConstructedKey(strategyName) && onReplaceParams
    ? runWidthModel(versions[strategyName], params, timeFrame, ownTfs) : null);
  const [notes, setNotes] = useState({}); // {strategyName: the green note}
  const [emptyBox, setEmptyBox] = useState(null); // "strategy|param" of a required box that is empty while typing
  const [statusTexts, setStatusTexts] = useState({}); // what the screen reader hears
  const [flash, setFlash] = useState(null); // {strategyName, names}: the boxes that moved, outlined for 2 s
  const memories = useRef({}); // {strategyName: memory of the last move}
  // A box commits on mouse-down elsewhere (blur). Its messages change the height of the panel, so Run Backtest below
  // would slide away under the cursor and the click would be lost: until the click has finished, the messages (and in
  // Optimize the "fixed thresholds" list) are drawn from the state before it. The numbers themselves move at once.
  const [held, setHeld] = useState(null); // {strategies, notes, emptyBox}
  const press = useRef(null);
  useEffect(() => {
    press.current = trackPress(window, () => setHeld(null));
    return () => press.current.dispose();
  }, []);
  // another mode, time frame or a loaded case: the notes go, and nothing is remembered of the earlier moves
  useEffect(() => {
    memories.current = {};
    setNotes({});
    setStatusTexts({});
    setFlash(null);
  }, [mode, timeFrame, loadSeq]);
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(null), 2000);
    return () => clearTimeout(t);
  }, [flash]);
  const view = held || { strategies: selectedStrategies, notes, emptyBox };
  const viewParams = (strategyName) => view.strategies[strategyName] || selectedStrategies[strategyName] || {};
  const hold = () => {
    if (press.current?.isDown()) setHeld((h) => h || { strategies: selectedStrategies, notes, emptyBox });
  };
  const markEmptyBox = (strategyName, paramName, empty) => {
    if (!empty) hold();
    setEmptyBox(empty ? `${strategyName}|${paramName}` : null);
  };
  // the focus after a button of a note or a line: tried in this order once the row is there
  const wantFocus = useRef(null); // {strategyName, selectors, scroll}
  useEffect(() => {
    const w = wantFocus.current;
    if (!w) return;
    wantFocus.current = null;
    const item = [...(rootRef.current?.querySelectorAll('[data-strategy]') || [])].find((el) => el.dataset.strategy === w.strategyName);
    const el = w.selectors.map((s) => item?.querySelector(s)).find(Boolean);
    if (!el) return;
    if (w.scroll) el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: w.scroll });
  });
  const boxSelector = (paramName) => `input[data-param="${CSS.escape(paramName)}"]`;
  /** Puts the result of a runMinWidth function into the form; `edited` = the parameter the user changed. */
  const applyMove = (strategyName, res, edited) => {
    hold();
    memories.current[strategyName] = res.memory ?? null;
    if (res.params !== selectedStrategies[strategyName]) onReplaceParams(strategyName, res.params);
    const old = notes[strategyName];
    if (res.note || noteTouchedBy(old, edited)) {
      setNotes((prev) => ({ ...prev, [strategyName]: res.note || null }));
      setStatusTexts((prev) => ({ ...prev, [strategyName]: res.note?.text || '' }));
    }
    if (res.note && !res.kept) setFlash({ strategyName, names: res.note.moved });
  };
  /** A committed box of a Min channel width or of a width condition. */
  const commitWidthBox = (strategyName, model, paramName, field, x) => {
    const params = selectedStrategies[strategyName];
    if (!model) { // the version is not loaded: a plain parameter
      if (x != null) onUpdateParam(strategyName, paramName, field, x);
      return;
    }
    if (field !== 'value') {
      applyMove(strategyName, commitMinWidthRange(
        model, params, paramName, field, x, memories.current[strategyName] || null, notes[strategyName] || null), paramName);
      return;
    }
    const memory = memories.current[strategyName] || null;
    applyMove(strategyName, widthFieldOf(model, paramName)
      ? commitMinWidth(model, params, paramName, x, memory)
      : commitCondition(model, params, paramName, x, memory), paramName);
  };
  /** A box of Confirm bars / Confirm width: a fixed number is one number (Value = Min = Max), a searched range stays. */
  const commitConfirm = (strategyName, paramName, field, x) => {
    if (x == null) return;
    hold();
    const next = confirmParamAfter(selectedStrategies[strategyName][paramName], field, x);
    if (onReplaceParams) onReplaceParams(strategyName, { ...selectedStrategies[strategyName], [paramName]: next });
    else ['value', 'min', 'max', 'step'].forEach((f) => onUpdateParam(strategyName, paramName, f, next[f]));
  };
  /** A box of an indicator's number (null = cleared), see commitIndicatorParam. */
  const commitIndicator = (strategyName, paramName, field, x) => {
    hold();
    onReplaceParams?.(strategyName, commitIndicatorParam(
      selectedStrategies[strategyName], versions[strategyName], paramName, field, x, timeFrame));
  };
  /** The parameters with a field for every number the strategy has, also those that are not in the form yet. */
  const shownParamsOf = (strategyName, model, params, seen = params) => {
    const shown = paramsWithFields(model, params, runMode, seen);
    return isConstructedKey(strategyName) ? withIndicatorFields(shown, versions[strategyName]) : shown;
  };
  const runLineAction = (strategyName, model, paramName, action) => {
    const params = selectedStrategies[strategyName];
    const fn = { useAs: takeAsMinWidth, search: searchWidthInstead, useHere: lowerConditions }[action.kind];
    const res = fn(model, params, paramName, runMode);
    if (!res.note) return; // the numbers changed with the same click: the line says something else now
    applyMove(strategyName, res, paramName);
    if (action.kind === 'search') {
      // Min channel width stands on top with its range; the fixed condition joins the list when it is open
      setOpenFixed((prev) => (prev[strategyName]
        ? { ...prev, [strategyName]: [...prev[strategyName].filter((n) => n !== res.note.field), paramName] } : prev));
      wantFocus.current = { strategyName, selectors: [boxSelector(res.note.field)], scroll: true };
    } else {
      wantFocus.current = { strategyName, selectors: ['[data-run-note-undo]'], scroll: false };
    }
  };
  /** "+ Own number": the new empty box takes the focus; in the open "fixed thresholds" list it stays there. */
  const addOwnNumber = (strategyName, model, tf) => {
    const params = addOwn(model, selectedStrategies[strategyName], tf);
    const name = Object.keys(params).find((n) => !(n in selectedStrategies[strategyName]));
    onReplaceParams(strategyName, params);
    setOpenFixed((prev) => (prev[strategyName] ? { ...prev, [strategyName]: [...prev[strategyName], name] } : prev));
    wantFocus.current = { strategyName, selectors: [boxSelector(name)], scroll: false };
  };
  const removeOwnNumber = (strategyName, model, paramName) => {
    applyMove(strategyName, { params: removeOwn(model, selectedStrategies[strategyName], paramName), note: null, memory: null }, paramName);
    wantFocus.current = { strategyName, selectors: ['[data-own-number]'], scroll: false };
  };
  const changeOnlyOne = (strategyName, model, note) => {
    applyMove(strategyName, changeOnly(model, selectedStrategies[strategyName], note, runMode), note.at);
    wantFocus.current = { strategyName, selectors: ['[data-run-note-undo]'], scroll: false };
  };
  const closeNote = (strategyName, note, { undone = false } = {}) => {
    memories.current[strategyName] = null;
    setFlash(null);
    if (undone) onReplaceParams(strategyName, undo(selectedStrategies[strategyName], note));
    setNotes((prev) => ({ ...prev, [strategyName]: null }));
    setStatusTexts((prev) => ({ ...prev, [strategyName]: undone ? note.undone : '' }));
    wantFocus.current = {
      strategyName, selectors: [note.at, ...Object.keys(note.expected)].map(boxSelector).concat('[data-testid="fixed-thresholds-toggle"]'), scroll: false,
    };
  };
  /** What stands under a row: the error, or the green note, or the grey line. `{node, describedBy, invalid}` */
  const rowMessage = (strategyName, model, paramName, param, isLastField) => {
    const params = viewParams(strategyName);
    const id = `pmsg-${`${strategyName}-${paramName}`.replace(/[^A-Za-z0-9]+/g, '-')}`;
    const field = widthFieldOf(model, paramName);
    const confirm = confirmParamOf(paramName) || confirmAxes[strategyName]?.[paramName];
    const shownParam = params[paramName] || param;
    const problem = view.emptyBox === `${strategyName}|${paramName}`
      ? (confirm ? confirmNumberError(confirm, '') : EMPTY_FIELD_TEXT(field || minWidthParamOf(paramName)))
      : mode === 'optimize' ? rangeProblem(rangeContext(versions[strategyName], model), params, paramName, shownParam)
      : field ? fieldProblem(model, params, paramName, runMode)
        : (confirm && confirmNumberError(confirm, shownParam?.value)) || minWidthProblem(strategyName, paramName, shownParam)
          || numberAxisProblem(versions[strategyName]?.indicatorParams, paramName, shownParam, runMode); // an axis can carry both settings
    const refusal = refused?.strategyName === strategyName && refused.paramName === paramName ? refused.text : null;
    const scope = scopeText(model, params, paramName, runMode);
    const unused = isLastField ? unusedText(model, params, runMode) : '';
    const addable = isLastField ? addableOwn(model, params, runMode) : [];
    const scopeNode = (scope || unused || addable.length > 0 || field?.added) && (
      <RunMinWidthScope id={`${id}-scope`} scope={scope} unused={unused} addable={addable} onAdd={(tf) => addOwnNumber(strategyName, model, tf)}
        onRemove={field?.added ? () => removeOwnNumber(strategyName, model, paramName) : null}
        removeLabel={field?.added ? `Remove the own number for ${timeframeLabel(field.tf)} channels` : undefined} />
    );
    const ids = (own) => [own && id, (scope || unused) && `${id}-scope`].filter(Boolean).join(' ') || undefined;
    if (problem || refusal) {
      return {
        invalid: true,
        describedBy: ids(true),
        node: <><div id={id} className="col-span-full text-xs text-red-600" role="alert" data-testid="cmw-param-error">{problem || refusal}</div>{scopeNode}</>,
      };
    }
    if (!model) return {};
    const note = view.notes[strategyName];
    const noteHere = note?.at === paramName && noteHolds(note, params);
    const line = noteHere && note.id !== 'N1b' ? null
      : fieldLine(model, params, paramName, runMode) || widthLine(model, params, paramName, runMode);
    if (!noteHere && !line && !scopeNode) return {};
    return {
      describedBy: ids(!!line),
      node: (
        <>
          {scopeNode}
          {noteHere && <RunMinWidthNote note={note} onUndo={() => closeNote(strategyName, note, { undone: true })} onClose={() => closeNote(strategyName, note)}
            onOnly={() => changeOnlyOne(strategyName, model, note)} />}
          {line && <RunMinWidthLine id={id} line={line} onAction={(a) => runLineAction(strategyName, model, paramName, a)} />}
        </>
      ),
    };
  };
  // Backtest: the wrong Value of the Min channel width as a parameter or its axis (designer §8, §2.6); null for any other param
  const minWidthProblem = (strategyName, paramName, param) => {
    const p = minWidthParamOf(paramName);
    const ax = minWidthAxes[strategyName]?.[paramName];
    if (!p && !ax) return null;
    return minWidthRangeProblem(param, (p || ax).unit, {
      name: ax ? paramName : null, tf: (p || ax).tf, mode: 'backtest',
    });
  };
  const paramTooltip = (strategyName, paramName, model) => {
    const text = getParamDescription(strategyName, paramName,
      axisNote(strategyName, paramName, availableStrategies), channelMetrics[strategyName], dailyLengths[strategyName]);
    if (!model || !text) return text;
    const common = widthFieldOf(model, paramName)?.tf === null && hasOwnNumbers(model) ? ` ${COMMON_WIDTH_TOOLTIP}` : '';
    return `${fieldTooltipPrefix(model, paramName)}${text}${common}`
      + (isWidthLowerLimit(model, selectedStrategies[strategyName], paramName) ? ` ${WIDTH_LIMIT_TOOLTIP}` : '');
  };

  /** Optimize: the parameters that stand in the closed "fixed thresholds" row of a strategy (#37). */
  const fixedNamesOf = (dto, model, seen, shown, note = null) => Object.entries(shown)
    .filter(([n, p]) => (isFixedThreshold(n, seen[n] || p, dto) || isEmptyField(model, seen, n) || isEmptyIndicatorParam(n, seen[n] || p))
      // a Min channel width that has just become fixed stays in sight while its note tells what moved
      && !(note?.at === n && widthFieldOf(model, n) && noteHolds(note, seen))).map(([n]) => n);

  // A refused number is marked in its row, so the row must be visible: a new refusal opens the strategy and, when the
  // number is a fixed threshold, that list. It stays open while the number is corrected; the user can close both.
  const refusal = refused ? [refused.strategyName, refused.paramName, refused.text, mode].join('|') : null;
  const [shownRefusal, setShownRefusal] = useState({ key: null, at: null });
  if (refusal !== shownRefusal.key || (refused?.at ?? null) !== shownRefusal.at) {
    setShownRefusal({ key: refusal, at: refused?.at ?? null });
    const name = refused?.strategyName;
    const params = selectedStrategies[name];
    if (params) {
      if (!isExpanded(name)) setCollapsedStrategies((prev) => ({ ...prev, [name]: false }));
      if (mode === 'optimize' && !openFixed[name]) {
        const model = modelOf(name, params);
        const fixed = fixedNamesOf(versions[name], model, params, shownParamsOf(name, model, params));
        if (fixed.includes(refused.paramName)) setOpenFixed((prev) => ({ ...prev, [name]: fixed }));
      }
    }
  }

  // Toggle expansion state for a strategy
  const toggleExpand = (strategyName) => {
    setCollapsedStrategies(prev => ({
      ...prev,
      [strategyName]: !prev[strategyName]
    }));
  };

  return (
    <div className="strategy-list" ref={rootRef}>
      {Object.entries(selectedStrategies).map(([strategyName, params]) => (
        <div 
          key={strategyName}
          data-strategy={strategyName}
          className="strategy-item"
        >
          {/* Strategy Header */}
          <div 
            className="strategy-header"
            onClick={() => toggleExpand(strategyName)}
          >
            {isConstructedKey(strategyName) ? (
              <ConstructedName
                strategyKey={strategyName}
                availableStrategies={availableStrategies}
                onUpdateVersion={onUpdateVersion}
              />
            ) : (
              <div className="strategy-name">{strategyName}</div>
            )}
            <div className="strategy-actions">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveStrategy(strategyName);
                }}
                className="strategy-remove-btn"
              >
                Remove
              </button>
              <span className="strategy-toggle">
                {isExpanded(strategyName) ? '▼' : '►'}
              </span>
            </div>
          </div>
          {isConstructedKey(strategyName) && !Object.keys(params || {}).some((n) => isMinWidthParam(n) || minWidthAxes[strategyName]?.[n])
            && <ConstructedMinWidth strategyKey={strategyName} />}
          
          {isConstructedKey(strategyName) && (
            <div className="sr-only" role="status" data-testid="run-width-status">{statusTexts[strategyName] || ''}</div>
          )}

          {/* Parameters */}
          {isExpanded(strategyName) && (
            <div className="strategy-params">
              {Object.keys(params).length === 0 && (
                <p className="param-no-params">No parameters</p>
              )}
              {isConstructedKey(strategyName) && (
                <div className="px-1 pb-1">
                  <ConstructedAttempts strategyKey={strategyName} ticker={ticker} timeFrame={timeFrame} refreshKey={attemptsRefresh} compact />
                </div>
              )}
              {isConstructedKey(strategyName) && (
                <ConstructedConstraints strategyKey={strategyName} params={params} mode={mode} />
              )}
              {(() => {
                const model = modelOf(strategyName, params);
                const seen = viewParams(strategyName);
                const shownParams = shownParamsOf(strategyName, model, params, seen);
                const widthRows = fieldRows(model, shownParams);
                let lastWidthRow = widthRows[widthRows.length - 1];
                const texts = thresholdTexts[strategyName];
                const dto = versions[strategyName];
                const constructed = isConstructedKey(strategyName);
                const chipOf = (paramName) => profileChips?.[strategyName]?.[paramName]
                  && <ProfileChip chip={profileChips[strategyName][paramName]} />;
                // the number of a parameter in this run, none for a range
                const rangeOf = (p) => (mode === 'optimize' ? { from: p?.min, to: p?.max } : { from: p?.value, to: p?.value });
                const singleValueOf = (name) => { const r = rangeOf(shownParams[name]); return Number(r.from) === Number(r.to) ? r.from : NaN; };
                const renderParam = ([paramName, param]) => {
                if (constructed && numberSpecOf(paramName, dto)) {
                  return (
                    <IndicatorParamField key={paramName} name={paramName} param={param} dto={dto} optimize={mode === 'optimize'}
                      refusal={refused?.strategyName === strategyName && refused.paramName === paramName ? refused.text : null}
                      chip={chipOf(paramName)} note={belowNote(paramName, singleValueOf)}
                      onCommit={(field, x) => commitIndicator(strategyName, paramName, field, x)} />
                  );
                }
                const msg = rowMessage(strategyName, model, paramName, param, paramName === lastWidthRow);
                const commits = isMinWidthParam(paramName) || isWidthConditionParam(model, params, paramName);
                const flashed = flash?.strategyName === strategyName && flash.names.includes(paramName);
                const ring = flashed ? ' ring-2 ring-indigo-400' : '';
                const aria = constructed ? {
                  'data-param': paramName, 'aria-describedby': msg.describedBy, 'aria-invalid': msg.invalid || undefined,
                } : { 'aria-describedby': msg.describedBy, 'aria-invalid': msg.invalid || undefined };
                const optional = mayBeEmpty(model, paramName);
                const box = (field) => ({
                  allowEmpty: optional && field !== 'step',
                  placeholder: optional && field !== 'step' ? placeholderOf(model, params, paramName, runMode, field) : undefined,
                  onCommit: (x) => commitWidthBox(strategyName, model, paramName, field, x),
                  onEmptyChange: isMinWidthParam(paramName) && field !== 'step' ? (e) => markEmptyBox(strategyName, paramName, e) : null,
                });
                const confirmBox = (field, label = null) => (
                  <CommitNumberInput
                    value={param[field]} onCommit={(x) => commitConfirm(strategyName, paramName, field, x)} {...aria} data-field={field}
                    onEmptyChange={(e) => markEmptyBox(strategyName, paramName, e)}
                    aria-label={`${paramAriaLabel(paramName, texts)}${label ? `, ${label}` : ''}`}
                    className={mode === 'optimize' ? 'param-optimize-input' : 'param-input'}
                  />
                );
                return mode === 'optimize' ? (
                  <div key={paramName} className="param-optimize-card">
                    <div className="param-optimize-name" title={paramName}>
                      {paramLabel(paramName, texts)}
                      <InfoTooltip text={paramTooltip(strategyName, paramName, model)} />
                      {chipOf(paramName)}
                    </div>
                    <div className="param-optimize-fields">
                      {[
                        { label: 'Min',  field: 'min',  val: param.min ?? (commits ? null : -1) },
                        { label: 'Max',  field: 'max',  val: param.max ?? (commits ? null : 50) },
                        { label: 'Step', field: 'step', val: param.step ?? 1 },
                      ].map(({ label, field, val }) => (
                        <div key={field} className="param-optimize-field">
                          <span className="param-optimize-field-label">
                            {label}
                            <InfoTooltip text={OPTIMIZE_FIELD_DESCRIPTIONS[field]} />
                          </span>
                          {isConfirmParam(paramName) ? confirmBox(field, label) : commits ? (
                            <CommitNumberInput
                              value={val} {...box(field)} {...aria} data-field={field}
                              aria-label={`${paramAriaLabel(paramName, texts)}, ${label}`}
                              className={`param-optimize-input${ring}`}
                            />
                          ) : (
                          <input
                            type="number" step="any" value={val}
                            onChange={(e) => onUpdateParam(strategyName, paramName, field, e.target.value)}
                            className="param-optimize-input"
                            {...aria} aria-label={constructed ? `${paramAriaLabel(paramName, texts)}, ${label}` : undefined}
                          />
                          )}
                        </div>
                      ))}
                    </div>
                    {msg.node && <div className="mt-1">{msg.node}</div>}
                  </div>
                ) : (
                  <div key={paramName} className={`param-row${constructed ? ' param-row--constructed' : ''}`}>
                    <label className="param-label">
                      <span className="param-name" title={paramName}>{paramLabel(paramName, texts)}:</span>
                      <InfoTooltip text={paramTooltip(strategyName, paramName, model)} />
                    </label>
                    {isConfirmParam(paramName) ? confirmBox('value') : (commits ? (
                      <CommitNumberInput
                        value={param.value} {...box('value')} {...aria} data-field="value"
                        aria-label={paramAriaLabel(paramName, texts)}
                        className={`param-input${ring}`}
                      />
                    ) : (
                    <input
                      type="number"
                      value={param.value}
                      // No min/max here: those fields are the Optimize-mode grid-search range
                      // (see StrategyConfig's Optimize-mode Min/Max/Step fields below), not a
                      // domain constraint on a single Backtest-mode value. A strategy can
                      // legitimately pin min===max to opt a param out of grid-search sweeping
                      // (e.g. CausalChannelBreakoutStrategy's WarmupBars) without that also
                      // locking the value here to that one number.
                      step="any"
                      onChange={(e) => onUpdateParam(strategyName, paramName, 'value', e.target.value)}
                      className="param-input"
                      {...aria} aria-label={constructed ? paramAriaLabel(paramName, texts) : undefined}
                    />
                    ))}
                    {/* #12: a constructed strategy's conditions carry their own TF (or RUN): the param TF is dead */}
                    {!isConstructedKey(strategyName) && (
                    <select
                      // App keeps every param's timeframe equal to the global timeFrame
                      // (handleTimeFrameChange); timeFrame is only the fallback for a param that
                      // somehow arrived without one.
                      value={param.timeframe || timeFrame}
                      onChange={(e) => onUpdateParam(strategyName, paramName, 'timeframe', e.target.value)}
                      className="param-timeframe"
                    >
                      {timeframeCodes().map((tf) => <option key={tf} value={tf}>{timeframeLabel(tf)}</option>)}
                    </select>
                    )}
                    {msg.node}
                  </div>
                );
                };
                const groups = paramGroups(strategyName, shownParams, dto);
                // numbers of an indicator with a group title stand folded under it; it opens for a wrong number and for a search
                const renderBlock = ({ group, items }, keyPrefix) => {
                  if (!group || !constructed) return items.map(renderParam);
                  const wrong = items.map(([n, p]) => {
                    const refusedHere = refused?.strategyName === strategyName && refused.paramName === n;
                    if (refusedHere) return `${n}|${refused.text}|${refused.at ?? ''}`;
                    return indicatorParamProblem(n, p, mode, dto) ? n : null;
                  }).find(Boolean);
                  const searched = mode === 'optimize' && items.some(([, p]) => Number(p?.min) !== Number(p?.max));
                  return (
                    <IndicatorNumbersGroup key={`${keyPrefix}${group.key}`} id={`run-${keyPrefix}${strategyName}-${group.key}`.replace(/[^A-Za-z0-9]+/g, '-')}
                      title={group.title} changed={changedNumbersText(items.map(([path, p]) => ({ path, ...rangeOf(p) })), dto)}
                      unchanged={conditionSpecOf(items[0][0], dto) ? 'as in the rules' : undefined}
                      openKey={wrong || (searched ? 'searched' : null)}>
                      {items.map(renderParam)}
                    </IndicatorNumbersGroup>
                  );
                };
                const renderGroup = ({ title, entries }, keyPrefix = '') => (
                  <div key={`${keyPrefix}${title || 'all'}`}>
                    {title && <div className="param-group-title text-xs font-semibold text-gray-600 mt-2 mb-1">{title}</div>}
                    {inGroups(entries, ([n]) => n, dto).map((b) => renderBlock(b, keyPrefix))}
                  </div>
                );
                if (mode !== 'optimize' || !isConstructedKey(strategyName)) return groups.map((g) => renderGroup(g));
                // #37 (Optimize): fixed unlinked thresholds collapse into one expandable row
                const frozen = openFixed[strategyName];
                const fixedSet = new Set(frozen
                  ? frozen.filter((n) => n in shownParams)
                  : fixedNamesOf(dto, model, seen, shownParams, view.notes[strategyName]));
                lastWidthRow = widthRows.filter((n) => !fixedSet.has(n)).pop() ?? lastWidthRow;
                const swept = groups
                  .map((g) => ({ ...g, entries: g.entries.filter(([n]) => !fixedSet.has(n)) }))
                  .filter((g) => g.entries.length > 0);
                const fixed = groups
                  .map((g) => ({ ...g, entries: g.entries.filter(([n]) => fixedSet.has(n)) }))
                  .filter((g) => g.entries.length > 0);
                const toggleFixed = () => setOpenFixed((prev) => {
                  const next = { ...prev };
                  if (next[strategyName]) delete next[strategyName];
                  else next[strategyName] = [...fixedSet];
                  return next;
                });
                return (
                  <>
                    {swept.map((g) => renderGroup(g))}
                    {fixedSet.size > 0 && (
                      <div className="mt-2" data-testid="fixed-thresholds">
                        <button type="button" onClick={toggleFixed} aria-expanded={!!frozen}
                          className="text-xs font-semibold text-gray-600 hover:text-gray-800"
                          title="Thresholds that are not axes and have Min = Max: not swept. Open to give one a range."
                          data-testid="fixed-thresholds-toggle">
                          {frozen ? '▼' : '►'} fixed thresholds ({fixedSet.size})
                        </button>
                        {frozen && <div data-testid="fixed-thresholds-list">{fixed.map((g) => renderGroup(g, 'fixed-'))}</div>}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export default StrategyConfig;