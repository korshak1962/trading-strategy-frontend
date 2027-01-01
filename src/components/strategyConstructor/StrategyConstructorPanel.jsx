// src/components/strategyConstructor/StrategyConstructorPanel.jsx
//
// "Strategy constructor" tab (screener architect.md "Конструктор стратегий" §4.9, BA spec §4.2):
// the list of constructed strategies, the rule editor (rule = AND-ed screener comparisons → one
// signal type), "import from a screener filter" (a copy, no live link), the preview without merge
// and the attempt counter (Q14). Save → 201 / 200 (+ versionChanged), 409 NAME_EXISTS → rename;
// delete → soft delete; with references the backend answers 409 HAS_REFERENCES: the references are
// listed and "Delete anyway" confirms (O4). The URL names the strategy open in the editor
// (#/constructor?id=12).
// Stage 3a (architect.md §2-§4): axes and linked thresholds (AxesEditor / LinkPicker), the RUN
// operand TF (any run TF for RUN-only strategies), "Create from template" (TemplatePickerDialog)
// and hints under the stage-3a 400s (UNIT_MISMATCH, "not supported yet", grid points).
// Stage 3b-2 (architect F12): axis constraints (`$TiltSell ≤ $TiltBuy`) in AxesEditor; a rename
// of an axis follows into them, removing an axis removes its constraints; a PUT always sends the
// full list and `[]` only when the user removed every stored constraint (a missing field keeps them).
// Stage 4a (architect "этап 4a" §6): channel conditions - meta.channel goes to RuleEditor and the
// client validation; the static "channel LongBlock without an EXISTS = 0 rule" warning shows under
// the rules (the preview repeats the backend's copy); an axis removed from a channel bound leaves
// its value in min / max.
// Preview = Backtest, row click (screener architect_constructor_preview_backtest_v1.md §3.3,
// designer_constructor_preview_v1.md §2): a row click opens the editor and the list is hidden while
// it is open; the editor is left with Close ✕ / Close / "← Strategies" / Escape, a dirty draft asks
// in the in-app "Unsaved changes" dialog (no window.confirm; editorLeave.js). Escape goes through
// the escape stack (innermost first: that dialog, the template / import dialogs, an open link
// editor, then the editor; the first Escape in a text field only blurs it).
// Stage 4c-2a (architect §7, designer §1 / §2.5): "Unpack a strategy or case…" beside the filter
// import opens UnpackDialog; its merged definition replaces the draft's rules / axes / constraints
// (a new version of this strategy), or - "save as a new strategy" (Q-U4, D3) - the editor switches
// at once to an unsaved New strategy holding it, the original untouched. The added rules are
// scrolled to and outlined for 2 s; nothing is saved until Save.
// Stage 4c-2b (architect_constructor_stage4c2b_v1.md §4.2, designer §2-§4, owner 2026-11-28): the
// filter import links (default) or copies a screener filter through the server converter; a linked
// rule shows the filter as one read-only block with its status (the stored version's
// `filterLinkStatus`). Update, "Turn into editable conditions" and "Remove link" change the draft only;
// Save writes the next version, as for Import and Unpack.
import { useTimeframes, timeframeLabel } from '../../api/timeframes';
import { firstRunCause, runProblemText } from '../../utils/whereCanRun';
import RunsOnLine from './RunsOnLine';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { problemReducer, withProblem } from '../common/problemError';
import { locateRuleProblem, effectiveIds } from '../../utils/problemPath';
import { draftProblems, focusDraftProblem, notSavedText, scrollToCenter, sharedErrors } from './draftProblems';
import ConstructedStrategyList from './ConstructedStrategyList';
import RuleEditor from './RuleEditor';
import ImportFromFilterDialog from './ImportFromFilterDialog';
import ConstructedPreview from './ConstructedPreview';
import { useChannelPrep } from '../channelPrep/useChannelPrep';
import { previewSettingsOf, previewStaleReason, previewedDefinition } from './previewFormat';
import { rateMarketProblem } from '../../utils/rates';
import AxesEditor from './AxesEditor';
import TemplatePickerDialog from './TemplatePickerDialog';
import PositionDependentBadge from './PositionDependentBadge';
import UnsavedChangesDialog from './UnsavedChangesDialog';
import ReferencesList from './ReferencesList';
import UnpackDialog from './UnpackDialog';
import { applyUnpack } from './unpackFormat';
import {
  applyFilterImport, applyLinkUpdate, convertLinkToCopy, removeLink, linkUpdatedText, filterLabel,
} from './filterLinkFormat';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ESCAPE_LEVEL } from '../../utils/escapeStack';
import { displayOpts, EDITOR_MODE, levelsLegendText, ruleText } from '../../utils/displayLabels';
import { useHelperScreenContext } from '../../hooks/useHelperScreenContext';
import {
  afterSaveAndClose, editorEscapeAction, isTextField, leaveDirty, requestLeave, resolveLeave,
} from './editorLeave';
import {
  DEFAULT_META, getConstructedMeta, listConstructed, getConstructed, createConstructed, updateConstructed,
  deleteConstructed, previewConstructed, previewRequest, toConstructedRequest, toDefinitionRequest, normalizeMeta, allReferenceCount,
  linkValue, setThreshold,
} from '../../api/constructedApi';
import { describeApiError } from '../../api/httpClient';
import { exchangeToday, addYearsIso, fmtExchangeIntl } from '../../utils/dates';
import AskHelperLink from '../helper/AskHelperLink';
import { getAgentDraft } from '../../api/agentApi';
import { helperDraftEditorState, helperDraftStripText, routeOpenStep, takeHelperOpen } from '../../helper/helperDraftEditor';
import {
  newDraft, newRule, definitionSignature, validateDraft, runTfsOf, axisUsage, newAxis,
  axisHintFor, lastLevelsTemplate, applyLevelsToAll,
  constructedErrorHint, channelBlockWarnings, levelsTakeProfitWarnings, levelsLegendLines,
  usesPosition, positionRuleWarnings, syncTrailAxis,
} from './constructedFormat';
import { applyChannelToAll, channelReadsOf } from '../../utils/channelOperand';
import ChannelMinWidthField from './ChannelMinWidthField';
import ChannelConfirmField from './ChannelConfirmField';
import StrategyNumbersField from './StrategyNumbersField';
import { linkNumber, numberAxis, numbersAtAxes, setNumber } from './indicatorParams';
import {
  decidedFields, decidedNumbers, dropHiddenNumberLinks, filterCopyNumbers, newNumberAxis, numberOfPath, numberToLink, renameNumberAxis, unlinkNumberAxis,
} from './strategyNumbers';
import {
  confirmAtAxes, confirmAxisName, confirmFieldOfPath, dropHiddenConfirmLinks, effectiveConfirm, filterCopyConfirm, lowestConfirm, newConfirmAxis,
  renameConfirmAxis, setConfirmLink, unlinkConfirm,
  isLegacyConfirm, linkedConfirmOf, settingLeavesNoneText, startConfirm, startConfirmNote, stripLinkedConfirm,
} from './channelConfirm';
import { ChannelMinWidthContext } from './ChannelMinWidthContext';
import {
  changeMinWidthUnitInDraft, dropHiddenMinWidthLinks, effectiveMinWidth, minWidthLinkOf, newMinWidthAxis, setMinWidthLink, cmwUnitOf, isLegacyMinWidth, linkedFilterWidths, minWidthFieldFor, minWidthFieldOfPath, minWidthFields, minWidthFor,
  linkedFieldsOf, ownKeyOf, removeOwnMinWidth,
  ownMinWidthValues, takeAsMinWidth, oneWidthForStrategy, unitOfSetting, valueText,
  convertWidthPlan, stripLinkedMinWidthAtr, filterWidthChoiceNote,
} from './channelMinWidth';
import { ConvertWidthDialog } from './FilterWidthChoice';

// where the focus returns at Min channel width
const CMW_ADD = 'cmw-add-own';
const CMW_UNDO = 'cmw-undo';

const input = 'w-full p-2 border rounded';
const label = 'block text-sm font-medium text-gray-700 mb-1';
// F8: "+ Rule" / "Import…" / "Unpack…" - full-width row, the Save button's size; select-none keeps a
// double click from painting the browser's selection highlight behind the label.
const RULE_ACTION_BTN = 'w-full py-2 px-4 border rounded text-gray-700 hover:bg-gray-100 font-medium select-none disabled:text-gray-400';
const fmtWhen = (v) => (v ? fmtExchangeIntl(v, {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}, 'en-CA') : '—');

const defaultPreviewForm = () => {
  const today = exchangeToday();
  // longOnly: the Backtest form's default (off)
  return { ticker: 'SPY', timeFrame: 'DAY', startDay: addYearsIso(today, -5), endDay: today, longOnly: false };
};

/** A server error with the stage-3a hint under it (by `reason` first, Stage B3). */
function ErrorWithHint({ text, reason = null, testId }) {
  const hint = constructedErrorHint(text, reason);
  return (
    <div className="form-error mt-4" role="alert" data-testid={testId}>
      {text}
      <AskHelperLink text={text} reason={reason} source="Strategy Constructor" />
      {hint && <div className="mt-1 text-xs font-normal" data-testid="constructed-error-hint">{hint}</div>}
    </div>
  );
}

/**
 * @param {Object} props
 * @param {{id: number|null}|null} props.route the URL's strategy (null while the tab is hidden)
 * @param {(id: number|null, opts?: {replace?: boolean}) => void} props.onRouteChange
 * @param {() => void} props.onStrategiesChanged a strategy was saved / deleted (the backtester
 *   reloads its available strategies)
 * @param {string[]} props.tickers
 */
export default function StrategyConstructorPanel({ route, onRouteChange, onStrategiesChanged, onOpenChannels = null, tickers = [] }) {
  const [meta, setMeta] = useState(DEFAULT_META);
  const [items, setItems] = useState(null);
  const [listError, setListError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [deleteBlock, setDeleteBlock] = useState(null); // {item, references}
  const [notice, setNotice] = useState(null);

  const [draft, setDraft] = useState(null);           // null = no editor open
  const [saved, setSaved] = useState(null);           // the stored version open in the editor (DTO)
  const [loadError, setLoadError] = useState(null);
  const [showErrors, setShowErrors] = useState(false);
  const [saveRefused, setSaveRefused] = useState(false); // the line beside Save: until the draft is valid
  const [saving, setSaving] = useState(false);
  // Stage B3: the errors keep the backend's `{path, reason}` (problemError.js)
  const [saveProblem, setSaveError] = useReducer(problemReducer, null);
  const saveError = saveProblem?.text ?? null;
  const [saveMessage, setSaveMessage] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [convertChoice, setConvertChoice] = useState(null); // stage 4: {i, filterId, choose} of an × ATR group
  const [templateOpen, setTemplateOpen] = useState(false);
  const [unpackOpen, setUnpackOpen] = useState(false);
  const [unpackMessage, setUnpackMessage] = useState(null);
  const [unpackFlash, setUnpackFlash] = useState(null); // {from, to}: rule indexes just unpacked

  const [previewForm, setPreviewForm] = useState(defaultPreviewForm);
  const [preview, setPreview] = useState(null);
  const [previewSig, setPreviewSig] = useState(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewProblem, setPreviewError] = useReducer(problemReducer, null);
  const previewError = previewProblem?.text ?? null;
  const previewSeq = useRef(0);
  const { reset: resetChannelPrep, ...channelPrep } = useChannelPrep(); // the channels of a long preview first
  const loadSeq = useRef(0);
  const [leaveOpen, setLeaveOpen] = useState(false);       // the "Unsaved changes" dialog
  const [focusTarget, setFocusTarget] = useState(null);    // list row (id) / 'new' to focus after Close
  const [lastClosedId, setLastClosedId] = useState(null);  // keeps its bg-blue-50 in the list
  const [editorSession, setEditorSession] = useState(0);   // a new open → the preview's tabs reset
  // The Helper's draft open in the editor (assistant stage 2, architect §5.2 OPEN_DRAFT, designer §4.3):
  // {draftId, revision, name, origin, base, lastPreview} - the normal Save carries it (helperDraft), so
  // the draft's previews become attempts of the saved version. null = not a Helper draft.
  const [helperDraft, setHelperDraft] = useState(null);
  // "Replace unsaved changes?" waiting: {kind: 'draft', dto} (OPEN_DRAFT) | {kind: 'strategy', id, version} (OPEN_STRATEGY)
  const [replaceAsk, setReplaceAsk] = useState(null);
  const [helperDraftError, setHelperDraftError] = useState(null);
  const editorRef = useRef(null);
  // one Min channel width per strategy (designer_channel_min_width_v1 §2, §3, §5): its inputs, the green note with
  // Undo (shown while the draft is the one the action made), the focus / 2 s outline after "Use as" / "Change"
  const cmwInputRef = useRef(null);
  const cmwOwnRefs = useRef({}); // {hour: input}
  const cmwAddRef = useRef(null);
  const cmwUndoRef = useRef(null);
  const cmwUseOneRef = useRef(null);
  const [cmwNote, setCmwNote] = useState(null); // {text, kind, field, undo: draft, after: draft, returnId}
  const [cmwFocus, setCmwFocus] = useState(null); // {field, flash} | {returnId} (after Undo)
  const [cmwFlash, setCmwFlash] = useState(false);
  const [numbersNote, setNumbersNote] = useState(null); // the same for the strategy's indicator numbers
  const [confirmNote, setConfirmNote] = useState(null); // {text, undo: draft, after: draft} of Confirm bars / Confirm width
  const clearFocusTarget = useCallback(() => setFocusTarget(null), []);

  const metaReady = useRef(null); // settles with the metadata (or its fallback), never rejects
  useEffect(() => {
    let alive = true;
    metaReady.current = getConstructedMeta()
      .then((m) => { if (alive) setMeta(m); })
      .catch(() => { if (alive) setMeta(normalizeMeta(null)); });
    return () => { alive = false; };
  }, []);

  const refreshList = useCallback(async () => {
    try {
      const list = await listConstructed();
      setItems(list);
      setListError(null);
    } catch (err) {
      setItems((prev) => prev ?? []);
      setListError(describeApiError(err));
    }
  }, []);
  useEffect(() => { refreshList(); }, [refreshList]);

  const resetEditorState = () => {
    setShowErrors(false);
    setSaveRefused(false);
    setUnpackMessage(null);
    setUnpackFlash(null);
    setSaveError(null);
    setSaveMessage(null);
    setPreview(null);
    setPreviewError(null);
    setPreviewSig(null);
    setLeaveOpen(false);
    setEditorSession((n) => n + 1);
    setHelperDraft(null);
    setHelperDraftError(null);
    setCmwNote(null);
    setConfirmNote(null);
    previewSeq.current += 1;
    setPreviewBusy(false);
    resetChannelPrep();
  };

  const openStrategy = useCallback(async (id) => {
    const seq = ++loadSeq.current;
    setLoadError(null);
    try {
      const dto = await getConstructed(id);
      if (seq !== loadSeq.current) return;
      setSaved(dto);
      setDraft({ ...dto, rules: dto.rules, axes: dto.axes || [], constraints: dto.constraints || [] });
      resetEditorState();
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setLoadError(err.status === 404 ? `Strategy #${id} does not exist (or was deleted).` : describeApiError(err));
      setSaved(null);
      setDraft(null);
    }
  }, []);

  // The URL's strategy (Back / Forward / a pasted link): open it, or close a stored one.
  const routeId = route ? route.id ?? null : undefined;
  const routeDraftId = route ? route.draftId ?? null : null;
  const routeVersion = route ? route.version ?? null : null;
  useEffect(() => {
    if (routeId === undefined) return; // tab hidden
    if (routeDraftId != null) return; // a Helper draft link: the effect below applies it
    const fromHelper = takeHelperOpen(routeId);
    const step = routeOpenStep({ routeId, currentId: draft?.id ?? null, askOnLeave, fromHelper });
    if (step === 'open') openStrategy(routeId);
    else if (step === 'ask') setReplaceAsk({ kind: 'strategy', id: routeId, version: routeVersion }); // designer §3.3: as for a draft
    else if (step === 'close') { setDraft(null); setSaved(null); }
    // draft?.id only: the editor's own saves change the URL through onRouteChange
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, openStrategy]);

  // The editor is closed (also by Back): the run and the channel calculation of its preview are let go
  const editorOpen = !!draft;
  useEffect(() => {
    if (editorOpen) return;
    previewSeq.current += 1;
    setPreviewBusy(false);
    resetChannelPrep();
  }, [editorOpen, resetChannelPrep]);

  const draftSig = draft ? definitionSignature(draft) : null;
  const previewSignature = JSON.stringify([draftSig, previewForm]);
  const dirtyRules = !!draft && (!saved || draftSig !== definitionSignature(saved));
  const dirty = !!draft && (dirtyRules || !saved || (draft.name || '') !== (saved.name || '') || (draft.note || '') !== (saved.note || ''));
  const timeframes = useTimeframes();
  const validation = useMemo(
    () => (draft ? validateDraft(draft, {
      allowedTypes: meta.signalTypes, maxRules: meta.maxRules, maxConditions: meta.maxConditions, channelMeta: meta.channel,
      levelsMeta: meta.levels, bricksMeta: meta.bricks, positionMeta: meta.position, maxAxes: meta.maxAxes,
      minWidthUnit: meta.channelMinWidth, channelConfirmMeta: meta.channelConfirm,
    }) : null),
    // `timeframes`: the checks read them
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, meta, timeframes],
  );
  const problems = useMemo(() => draftProblems(draft, validation), [draft, validation]);
  if (saveRefused && !problems.length) setSaveRefused(false);
  // What the Helper is told about this tab: the open strategy and its rule rows as displayed
  useHelperScreenContext('constructor', () => {
    if (!draft) return { view: 'strategy list', strategyCount: Array.isArray(items) ? items.length : null };
    let strategyDraft = null;
    try {
      const rules = draft.rules || [];
      const opts = displayOpts(rules, draft.axes || [], EDITOR_MODE, {
        minWidthDecides: !!draft.channelMinWidth, strategyKeys: Object.keys(decidedFields('CHANNEL', decidedNumbers(draft))),
      });
      strategyDraft = rules.map((r) => ruleText(r, draft.axes || [], opts)).join('\n');
    } catch {
      strategyDraft = null;
    }
    return {
      view: 'editor',
      strategyName: draft.name || null,
      version: saved?.version ?? null,
      dirty,
      preview: preview ? 'shown' : null,
      validationErrors: showErrors ? sharedErrors(problems) : null, // only what Save / Preview has shown
      strategyDraft,
    };
  });
  const runTfs = draft ? runTfsOf(draft.rules) : [];
  const runTfProblem = draft
    ? runProblemText([{ name: draft.name?.trim() || 'This strategy', rules: draft.rules }], previewForm.timeFrame) : null;
  const marketProblem = draft ? rateMarketProblem(draft.rules, previewForm.ticker) : null;
  // ---- Min channel width of the strategy ----
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cmwFields = useMemo(() => minWidthFields(draft?.rules), [draft?.rules, timeframes]);
  const cmwLegacy = isLegacyMinWidth(draft);
  const cmwSetting = draft?.channelMinWidth ?? null;
  // stage 3: a linked number runs at its axis value - the detector blocks and notes read that
  const cmwEffective = useMemo(() => effectiveMinWidth(cmwSetting, draft?.axes), [cmwSetting, draft?.axes]);
  const cmwDecides = !!cmwSetting && cmwFields.any;
  const cmwCtx = useMemo(() => (draft ? {
    setting: cmwEffective,
    fields: cmwFields,
    decides: cmwDecides,
    legacy: cmwLegacy,
    axes: draft.axes || [],
    unit: unitOfSetting(cmwSetting),
    unitMeta: meta.channelMinWidth,
    confirm: confirmAtAxes(draft.channelConfirm, draft.axes), // Confirm bars / Confirm width (a linked filter group compares with it)
    numbers: decidedNumbers(draft),
    valueFor: (tf) => minWidthFor(cmwEffective, cmwFields, tf),
    // "Change" in a detector block: to the field of the block's timeframe
    focusSetting: (tf) => setCmwFocus({ field: minWidthFieldFor(cmwSetting, cmwFields, tf), flash: true }),
    useAs: (ri, ci, returnId) => {
      const res = takeAsMinWidth(draft, ri, ci, undefined, meta.channelMinWidth);
      if (!res) return;
      setDraft(res.draft);
      setCmwNote({ ...res.note, undo: draft, after: res.draft, returnId, only: res.only });
      setCmwFocus({ field: res.note.field, flash: true });
    },
  } : null), [draft, cmwSetting, cmwEffective, cmwFields, cmwDecides, cmwLegacy, meta.channelMinWidth]);
  useEffect(() => {
    if (!cmwFocus) return;
    if (cmwFocus.returnId) { // after Undo: back to the button that was pressed
      const el = { 'cmw-use-one': cmwUseOneRef, [CMW_ADD]: cmwAddRef, [CMW_UNDO]: cmwUndoRef }[cmwFocus.returnId]?.current
        ?? document.getElementById(cmwFocus.returnId) ?? cmwInputRef.current;
      el?.focus?.();
      setCmwFocus(null);
      return;
    }
    const el = cmwOwnRefs.current[cmwFocus.field] || cmwInputRef.current;
    if (el) {
      scrollToCenter(el);
      el.focus?.();
      if (cmwFocus.flash) setCmwFlash(true);
    }
    setCmwFocus(null);
  }, [cmwFocus]);
  useEffect(() => {
    if (!cmwFlash) return undefined;
    const t = setTimeout(() => setCmwFlash(false), 2000);
    return () => clearTimeout(t);
  }, [cmwFlash]);
  const handleUseOne = () => {
    const res = oneWidthForStrategy(draft);
    setDraft(res.draft);
    setCmwNote({ ...res.note, field: 'value', undo: draft, after: res.draft, returnId: 'cmw-use-one' });
    setCmwFocus({ field: 'value', flash: false });
  };
  // the unit select (designer §2.3): the number starts at the new unit's start value, the own numbers go; Undo
  // stage 3: a linked number is unlinked (its axis removed when nothing else uses it): one unit per sweep
  const handleCmwUnit = (unit) => {
    const res = changeMinWidthUnitInDraft(draft, unit, meta.channelMinWidth, axisUsage(draft.rules, null, draft.channelConfirm, draft.indicatorParams));
    if (!res) return;
    const next = res.draft;
    setDraft(next);
    setCmwNote({ ...res.note, field: 'value', undo: draft, after: next, returnId: 'cmw-unit' });
  };
  // stage 3 (designer §2.4): "link" creates a new fixed axis from the number and links it, with a note
  const handleCmwCreateAxis = (field) => {
    if ((draft?.axes || []).length >= meta.maxAxes) {
      setNotice(`At most ${meta.maxAxes} axes per strategy: remove an axis, or link this threshold to an existing one.`);
      return null;
    }
    const s = draft.channelMinWidth;
    const u = cmwUnitOf(meta.channelMinWidth, unitOfSetting(s));
    const shown = effectiveMinWidth(s, draft.axes);
    const axis = newMinWidthAxis(draft.axes || [], field, shown?.[field], u);
    const next = {
      ...draft,
      axes: [...(draft.axes || []), axis],
      channelMinWidth: setMinWidthLink(s, field, [{ sign: 1, axis: axis.name }]),
    };
    setDraft(next);
    const v = String(Number(Number(axis.value).toFixed(6)));
    setCmwNote({
      kind: 'link', field, undo: draft, after: next, returnId: `link-cmw-${field}`,
      text: `${axis.name} added to the axes below, fixed at ${v}. Set its Min and Max there to search a range in Optimize.`,
    });
    return axis.name;
  };
  // the open link editor: another constant axis, or unlink (the number keeps the value it had through the link)
  const handleCmwLink = (field, terms) => setDraft((d) => {
    const s = d.channelMinWidth;
    if (!s) return d;
    const cur = minWidthLinkOf(s, field);
    const want = Array.isArray(terms) && terms.length ? terms[0].axis : null;
    if ((cur?.[0]?.axis ?? null) === want) return d; // the link "link" has just made
    if (!want) {
      const eff = effectiveMinWidth(s, d.axes);
      return { ...d, channelMinWidth: { ...setMinWidthLink(s, field, null), [field]: eff[field] } };
    }
    return { ...d, channelMinWidth: setMinWidthLink(s, field, [{ sign: 1, axis: want }]) };
  });
  // own numbers of single timeframes: "+ Own number" opens an empty field, ✕ removes it (with its link)
  const handleCmwAddOwn = (tf) => {
    setDraft((d) => ({ ...d, channelMinWidth: { ...d.channelMinWidth, [ownKeyOf(tf)]: '' } }));
    setCmwFocus({ field: ownKeyOf(tf), flash: false });
  };
  const handleCmwRemoveOwn = (key) => {
    setDraft((d) => removeOwnMinWidth(d, key, axisUsage(d.rules, null, d.channelConfirm, d.indicatorParams)));
    setCmwFocus({ returnId: CMW_ADD });
  };
  // "Change only Hour" in the note of "Use as": Undo still goes back to before the whole click
  const handleCmwOnly = () => {
    const { only, undo, returnId } = cmwNote;
    setDraft(only.draft);
    setCmwNote({ ...only.note, undo, after: only.draft, returnId });
    setCmwFocus({ returnId: CMW_UNDO });
    setCmwFlash(true);
  };
  const handleCmwUndo = () => {
    if (!cmwNote) return;
    setDraft(cmwNote.undo);
    setCmwFocus({ returnId: cmwNote.returnId || 'cmw-use-one' });
    setCmwNote(null);
  };
  // an older strategy takes the numbers of a new one; Undo brings the draft back
  const handleConfirmStart = () => {
    const pair = startConfirm();
    if (!pair || !isLegacyConfirm(draft)) return;
    const next = { ...draft, channelConfirm: pair };
    setDraft(next);
    setConfirmNote({ text: startConfirmNote(pair), undo: draft, after: next });
  };
  const handleConfirmUndo = () => {
    if (!confirmNote) return;
    setDraft(confirmNote.undo);
    setConfirmNote(null);
  };
  // "link" at Confirm bars / Confirm width: a new fixed axis from the number, linked, with a note
  const handleConfirmCreateAxis = (field) => {
    if ((draft?.axes || []).length >= meta.maxAxes) {
      setNotice(`At most ${meta.maxAxes} axes per strategy: remove an axis, or link this threshold to an existing one.`);
      return null;
    }
    // an older strategy gets its 10 and 5 as its own numbers with the first link
    const setting = draft.channelConfirm ?? effectiveConfirm(null);
    const axis = newConfirmAxis(draft.axes, field, setting[field], meta.channelConfirm);
    const next = { ...draft, axes: [...(draft.axes || []), axis], channelConfirm: setConfirmLink(setting, field, axis.name) };
    setDraft(next);
    setConfirmNote({
      text: `${axis.name} added to the axes below, fixed at ${axis.value}. Set its Min and Max there to search a range in Optimize.`,
      undo: draft, after: next,
    });
    return axis.name;
  };
  // the open link editor: another constant axis, or unlink (the number keeps the value it had through the link)
  const handleConfirmLink = (field, axis) => setDraft((d) => {
    const s = d.channelConfirm;
    if (!s || confirmAxisName(s, field) === axis) return d;
    if (axis) return { ...d, channelConfirm: setConfirmLink(s, field, axis) };
    return { ...d, channelConfirm: { ...setConfirmLink(s, field, null), [field]: confirmAtAxes(s, d.axes)[field] } };
  });
  // ---- the strategy's indicator numbers (Coverage, …): empty = the conditions' own ----
  const handleNumberCreateAxis = (path) => {
    if ((draft?.axes || []).length >= meta.maxAxes) {
      setNotice(`At most ${meta.maxAxes} axes per strategy: remove an axis, or link this threshold to an existing one.`);
      return null;
    }
    const value = numberToLink(draft, path);
    if (value == null) {
      setNotice('The conditions use different numbers. Type one number for the whole strategy first, then press link.');
      return null;
    }
    const axis = newNumberAxis(draft.axes, path, value);
    const next = { ...draft, axes: [...(draft.axes || []), axis], indicatorParams: linkNumber(draft.indicatorParams, path, axis.name) };
    setDraft(next);
    setNumbersNote({
      text: `${axis.name} added to the axes below, fixed at ${axis.value}. Set its Min and Max there to search a range in Optimize.`,
      undo: draft, after: next,
    });
    return axis.name;
  };
  // another constant axis, or unlink (the number keeps the value it had through the link)
  const handleNumberLink = (path, axis) => setDraft((d) => {
    if (numberAxis(d.indicatorParams, path) === axis) return d;
    return {
      ...d,
      indicatorParams: axis ? linkNumber(d.indicatorParams, path, axis)
        : setNumber(d.indicatorParams, path, numbersAtAxes(d.indicatorParams, d.axes)[path]),
    };
  });
  // a server error that names the setting is shown at its field too (designer §2.6)
  const cmwServerProblem = saveProblem?.path ? saveProblem : previewProblem?.path ? previewProblem : null;
  const cmwServerField = minWidthFieldOfPath(cmwServerProblem?.path);
  const confirmServerField = confirmFieldOfPath(cmwServerProblem?.path);
  const numberServerPath = numberOfPath(cmwServerProblem?.path);
  const usage = useMemo(() => axisUsage(draft?.rules, draft?.channelMinWidth, draft?.channelConfirm, draft?.indicatorParams), [draft]);
  const channelWarnings = useMemo(() => channelBlockWarnings(draft?.rules), [draft]);
  // stage 4c-1: a LongOpen / LongBlock rule reading the trade changes nothing; PD = a rule reads the trade
  const positionWarnings = useMemo(() => positionRuleWarnings(draft?.rules), [draft]);
  const draftIsPd = useMemo(() => usesPosition(draft?.rules), [draft]);
  // re-arm round: the Levels take-profit vs the take-profit rule (non-blocking), and the Levels legend (@L2 tags)
  const levelsWarnings = useMemo(
    () => levelsTakeProfitWarnings(draft?.rules, draft?.axes || [], meta.levels?.defaults), [draft, meta]);
  const levelsLegendCode = useMemo(() => levelsLegendLines(draft?.rules, draft?.axes || [], meta.levels?.defaults), [draft, meta]);
  // Stage B (B2): the plain-English legend (`Levels: default settings · re-arm`, `Levels axes: …` once); code in the title
  const levelsLegend = useMemo(() => levelsLegendText(draft?.rules, draft?.axes || []), [draft]);
  // stage 4b: the Levels spec / links a new Levels occurrence copies (the strategy's last one)
  const levelsTemplate = useMemo(() => lastLevelsTemplate(draft?.rules, meta.levels?.defaults), [draft, meta]);
  const evalTf = previewForm.timeFrame;

  // Leave question: a new draft nobody typed into is clean (designer §2.4 p. 4)
  const askOnLeave = leaveDirty({ draft, saved, dirty });

  // ---- the Helper's draft (#/constructor?draft=N, assistant stage 2) ----
  /** Puts the Helper's draft into the editor; the URL becomes the plain editor route. */
  const applyHelperDraft = async (dto) => {
    setReplaceAsk(null);
    let baseSaved = null;
    if (dto?.base?.strategyId != null) {
      try {
        baseSaved = await getConstructed(dto.base.strategyId);
      } catch {
        baseSaved = null; // the base is gone: the draft opens as a new strategy
      }
    }
    const next = helperDraftEditorState(dto, baseSaved);
    loadSeq.current += 1;
    setLoadError(null);
    resetEditorState();
    setSaved(next.saved);
    setDraft(next.draft);
    setHelperDraft(next.helperDraft);
    if (next.previewForm) {
      const d = defaultPreviewForm();
      setPreviewForm({
        ...d, ...next.previewForm,
        startDay: next.previewForm.startDay || d.startDay, endDay: next.previewForm.endDay || d.endDay,
      });
    }
    onRouteChange(next.draft.id ?? null, { replace: true });
  };
  const helperDraftSeq = useRef(0);
  useEffect(() => {
    if (routeDraftId == null || routeId === undefined) return;
    const seq = ++helperDraftSeq.current;
    setHelperDraftError(null);
    // the metadata first: a draft is completed with the defaults of its indicators
    Promise.all([getAgentDraft(routeDraftId), metaReady.current])
      .then(([dto]) => {
        if (seq !== helperDraftSeq.current) return;
        // a dirty editor asks first (designer §4.3); Cancel keeps the editor
        if (askOnLeave) setReplaceAsk({ kind: 'draft', dto });
        else applyHelperDraft(dto);
      })
      .catch((err) => {
        if (seq !== helperDraftSeq.current) return;
        setHelperDraftError(err?.status === 404
          ? 'This draft is no longer available (drafts last as long as the chat, at most 7 days).'
          : describeApiError(err));
        onRouteChange(draft?.id ?? null, { replace: true });
      });
    // once per link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDraftId]);
  const handleReplaceChoice = (choice) => {
    const ask = replaceAsk;
    setReplaceAsk(null);
    if (choice === 'discard' && ask?.kind === 'draft') applyHelperDraft(ask.dto);
    else if (choice === 'discard' && ask?.kind === 'strategy') openStrategy(ask.id);
    else onRouteChange(draft?.id ?? null, { replace: true });
  };
  const strategyNameOf = (id) => {
    const name = (items || []).find((s) => s.id === id)?.name;
    return name ? `«${name}»` : `strategy #${id}`;
  };
  // "The Helper talked about v2" when the link names a version other than the current one
  const versionNote = routeVersion != null && saved && saved.id === routeId && saved.version !== routeVersion
    ? `The Helper talked about v${routeVersion}; the current version is v${saved.version}.` : null;

  // The list is hidden while the editor is open, so New / From template / another row are only
  // reachable with no draft open: nothing to discard there.
  const handleNew = () => {
    loadSeq.current += 1;
    setSaved(null);
    setDraft(newDraft());
    setLoadError(null);
    resetEditorState();
    if (routeId != null) onRouteChange(null);
  };

  const handleEdit = (id) => {
    if (id === draft?.id) return;
    if ((items || []).some((s) => s.id === id && s.unreadable)) return; // stage 3b-0: Delete only
    onRouteChange(id);
  };

  /** Closes the editor now (no question); focus returns to the row of `focusId` (or "+ New strategy"). */
  const closeEditor = (focusId = draft?.id ?? null) => {
    loadSeq.current += 1;
    setDraft(null);
    setSaved(null);
    resetEditorState();
    setLastClosedId(focusId);
    setFocusTarget(focusId ?? 'new');
    if (routeId != null) onRouteChange(null);
  };

  /** Close ✕ / Close / ← Strategies / Escape: close a clean draft, ask about a dirty one. */
  const requestClose = () => {
    const step = requestLeave({ dirty: askOnLeave, saving });
    if (step === 'close') closeEditor();
    else if (step === 'confirm') setLeaveOpen(true);
  };

  const handleLeaveChoice = async (choice) => {
    setLeaveOpen(false);
    const next = resolveLeave(choice);
    if (next === 'close') closeEditor();
    else if (next === 'save') {
      const dto = await handleSave({ thenClose: true });
      if (afterSaveAndClose(!!dto) === 'close') closeEditor(dto.id ?? null);
    }
  };

  // Escape on the editor (the innermost layer below the dialogs): only while the tab is visible
  useEscapeLayer(() => {
    const active = document.activeElement;
    const action = editorEscapeAction({
      fullscreen: !!document.fullscreenElement,
      priceOnly: !!document.querySelector('.reporter-chart-container--price-only'),
      modalOpen: !!document.querySelector('[aria-modal="true"]'),
      focusInTextField: isTextField(active),
      dirty: askOnLeave,
      saving,
    });
    if (action === 'pass') return false;
    if (action === 'blur') {
      active?.blur?.();
      editorRef.current?.focus({ preventScroll: true });
    } else if (action === 'close') closeEditor();
    else if (action === 'confirm') setLeaveOpen(true);
    return true;
  }, { enabled: !!draft && routeId !== undefined, level: ESCAPE_LEVEL.EDITOR });

  // A newly opened editor scrolls into view (the list above it is gone)
  useEffect(() => {
    if (editorOpen) editorRef.current?.scrollIntoView?.({ block: 'start' });
  }, [editorOpen, editorSession]);

  // ---- rules ----
  // P1 S0 (A-7): after a rule edit the trailing stop's `$TrailK` axis is created when the stop becomes the only
  // exit, and folded back to a fixed multiple (with a note) when an edit breaks that rule
  const editRules = (fn) => {
    if (!draft) return;
    // fix round 1 (stage 3): a Min channel width link whose field disappears goes with its unused axis (AXIS_UNUSED)
    const edit = (d) => {
      const t = syncTrailAxis(d, fn(d), { maxAxes: meta.maxAxes, meta: meta.position?.trailAtr });
      const c = dropHiddenMinWidthLinks(t.draft, axisUsage(t.draft.rules, null, t.draft.channelConfirm, t.draft.indicatorParams));
      const f = dropHiddenConfirmLinks(c.draft, axisUsage(c.draft.rules, c.draft.channelMinWidth, null, c.draft.indicatorParams));
      const n = dropHiddenNumberLinks(f.draft, axisUsage(f.draft.rules, f.draft.channelMinWidth, f.draft.channelConfirm));
      return { draft: n.draft, note: [t.note, c.note, f.note, n.note].filter(Boolean).join(' ') || null };
    };
    // from the latest draft: "link" adds the new axis and links the threshold in one click
    setDraft((d) => (d ? edit(d).draft : d));
    const { note } = edit(draft);
    if (note) setNotice(note);
  };
  const setRule = (i, rule) => editRules((d) => ({ ...d, rules: d.rules.map((r, j) => (j === i ? rule : r)) }));
  const removeRule = (i) => editRules((d) => ({ ...d, rules: d.rules.filter((_, j) => j !== i) }));
  const moveRule = (i, delta) => setDraft((d) => {
    const rs = [...d.rules];
    const j = i + delta;
    if (j < 0 || j >= rs.length) return d;
    [rs[i], rs[j]] = [rs[j], rs[i]];
    return { ...d, rules: rs };
  });
  const addRule = () => editRules((d) => ({ ...d, rules: [...d.rules, newRule(meta.signalTypes[0] || 'LongOpen')] }));

  // ---- axes (stage 3a) ----
  const mapConditions = (d, fn) => ({
    ...d,
    rules: d.rules.map((r) => ({ ...r, conditions: r.conditions.map((c) => fn(c)) })),
  });
  const addAxis = (axis) => setDraft((d) => ({ ...d, axes: [...(d.axes || []), axis] }));
  // A rename follows into every link; a kind change is only offered while the axis is unused
  const setAxis = (i, patch) => setDraft((d) => {
    const old = d.axes[i];
    const axes = d.axes.map((a, j) => (j === i ? { ...a, ...patch } : a));
    const next = { ...d, axes };
    if (patch.name == null || patch.name === old.name || axes.some((a, j) => j !== i && a.name === old.name)) return next;
    next.constraints = (d.constraints || []).map((c) => ({
      ...c,
      left: c.left === old.name ? patch.name : c.left,
      right: c.right === old.name ? patch.name : c.right,
    }));
    let cmw = d.channelMinWidth;
    linkedFieldsOf(cmw).forEach((f) => {
      if (minWidthLinkOf(cmw, f)?.[0]?.axis === old.name) cmw = setMinWidthLink(cmw, f, [{ sign: 1, axis: patch.name }]);
    });
    next.channelMinWidth = cmw;
    next.channelConfirm = renameConfirmAxis(d.channelConfirm, old.name, patch.name);
    next.indicatorParams = renameNumberAxis(d.indicatorParams, old.name, patch.name);
    return mapConditions(next, (c) => ({
      ...c,
      links: Object.fromEntries(Object.entries(c.links || {}).map(([sfx, terms]) => [sfx,
        terms.map((t) => (t.axis === old.name ? { ...t, axis: patch.name } : t))])),
    }));
  });
  // Removing an axis unlinks its thresholds; each keeps the value it had through the link
  const removeAxis = (i) => {
    const axis = draft.axes[i];
    const n = usage[axis.name] || 0;
    const nc = (draft.constraints || []).filter((c) => c.left === axis.name || c.right === axis.name).length;
    const parts = [];
    if (n > 0) parts.push(`is used by ${n} threshold${n === 1 ? '' : 's'} (unlinked, they keep the current value)`);
    if (nc > 0) parts.push(`is in ${nc} constraint${nc === 1 ? '' : 's'} (removed with it)`);
    if (parts.length && !window.confirm(`${axis.name} ${parts.join(' and ')}. Remove it?`)) return;
    setDraft((d) => {
      const kept = mapConditions(d, (c) => {
        const links = { ...(c.links || {}) };
        let cond = c.condition;
        Object.entries(c.links || {}).forEach(([sfx, terms]) => {
          if (!terms.some((t) => t.axis === axis.name)) return;
          const v = linkValue(terms, d.axes);
          if (v != null) cond = setThreshold(cond, sfx, v); // COMPARE thresholds and channel min / max
          delete links[sfx];
        });
        return { ...c, condition: cond, links };
      });
      // the Min channel width linked to it keeps the number it had through the link
      let cmw = d.channelMinWidth;
      const eff = effectiveMinWidth(cmw, d.axes);
      linkedFieldsOf(cmw).forEach((f) => {
        if (minWidthLinkOf(cmw, f)?.[0]?.axis === axis.name) cmw = { ...setMinWidthLink(cmw, f, null), [f]: eff[f] };
      });
      return {
        ...kept,
        channelMinWidth: cmw,
        channelConfirm: unlinkConfirm(d.channelConfirm, axis.name, d.axes),
        indicatorParams: unlinkNumberAxis(d.indicatorParams, axis.name, d.axes),
        axes: kept.axes.filter((_, j) => j !== i),
        constraints: (kept.constraints || []).filter((c) => c.left !== axis.name && c.right !== axis.name),
      };
    });
  };
  // "link" on a threshold with no axis of its kind yet: a new fixed axis from its current value
  const createAxisFrom = (kind, value, suffix = null, condition = null) => {
    if ((draft?.axes || []).length >= meta.maxAxes) { // m9: say why instead of silently exceeding the cap
      setNotice(`At most ${meta.maxAxes} axes per strategy: remove an axis, or link this threshold to an existing one.`);
      return null;
    }
    const axis = newAxis(draft?.axes || [], kind, value, axisHintFor(suffix, condition));
    addAxis(axis);
    return axis.name;
  };

  // stage 4b: "Apply to all Levels in this strategy" - the spec / links of one occurrence into every one
  const applyLevelsEverywhere = (ri, ci, prefix) => {
    const { draft: next, count } = applyLevelsToAll(draft, ri, ci, prefix);
    setDraft(next);
    setNotice(`Levels params applied to ${count} Levels occurrence${count === 1 ? '' : 's'} of this strategy.`);
  };

  const applyChannelEverywhere = (channel) => {
    const { draft: next, count } = applyChannelToAll(draft, channel);
    setDraft(next);
    setNotice(`Channel detector settings applied to ${count} place${count === 1 ? '' : 's'} of this strategy.`);
  };

  const handleTemplateCreated = async (dto) => {
    setTemplateOpen(false);
    setNotice(`Created «${dto.name}» v${dto.version} from the template.`);
    loadSeq.current += 1;
    setSaved(dto);
    setDraft(dto);
    setLoadError(null);
    resetEditorState();
    await refreshList();
    onStrategiesChanged?.();
    if (dto.id != null) onRouteChange(dto.id);
  };

  // Stage 4c-2b: Link (a snapshot + the link entry) or Copy (plain conditions + the note), both from the
  // server converter; the rule goes into the draft, outlined for 2 s, and Save writes it.
  const handleImport = (target, dto, opts = {}) => {
    const next = applyFilterImport(draft, target, dto, opts);
    setDraft(next.draft);
    setImportOpen(false);
    setSaveError(null);
    setSaveMessage(null);
    setUnpackMessage({ text: next.message, tone: next.tone });
    setUnpackFlash({ from: next.ruleIndex, to: next.ruleIndex + 1 });
    // stage 4 (designer_channel_min_width_filters_v1 §6.3): the chosen Min channel width, note with Undo at the field
    if (opts.minWidth?.setting && next.draft.channelMinWidth) {
      setCmwNote({
        text: filterWidthChoiceNote(next.draft.channelMinWidth, opts.minWidth.ownValues, draft.id != null),
        kind: 'filterChoice', field: 'value', undo: draft, after: next.draft, returnId: 'constructed-import',
      });
      setCmwFocus({ field: 'value', flash: true });
    }
  };

  // ---- filter links (stage 4c-2b): every action changes the draft only, Save writes (owner 2026-11-28) ----
  const linkNotice = (i, text) => {
    setSaveError(null);
    setSaveMessage(null);
    setUnpackMessage({ text, tone: 'ok' });
    setUnpackFlash({ from: i, to: i + 1 });
  };
  const handleLinkUpdate = (i, filterId, dto) => {
    const rule = draft.rules[i];
    setRule(i, applyLinkUpdate(rule, filterId, dto));
    linkNotice(i, linkUpdatedText(rule, dto, saved));
  };
  const handleConvertLink = (i, filterId, chosen = null) => {
    const rule = draft.rules[i];
    const link = (rule.filterLinks || []).find((l) => l.filterId === filterId);
    // stage 4: an × ATR group - own conditions never hold × ATR; an older strategy chooses one width first
    const plan = convertWidthPlan(draft, i, filterId);
    if (plan.kind === 'choose' && !chosen) {
      setConvertChoice({ i, filterId, choose: plan.choose });
      return;
    }
    // Confirm bars / Confirm width: the strategy's own numbers decide; without own channels it takes the filter's
    const confirm = filterCopyConfirm(draft, linkedConfirmOf(rule, filterId));
    // Coverage, …: the same rule
    const numbers = filterCopyNumbers(draft, rule.conditions.filter((c) => c.fromFilter === filterId));
    const numbersSet = numbers.numbers !== (draft.indicatorParams ?? null);
    const confirmText = [confirm.note, numbers.note].filter(Boolean).map((t) => ` ${t}`).join('');
    const converted = convertLinkToCopy(stripLinkedConfirm(stripLinkedMinWidthAtr(rule, filterId), filterId), filterId);
    const withConverted = {
      ...draft, rules: draft.rules.map((r, j) => (j === i ? converted : r)), ...(confirm.setting ? { channelConfirm: confirm.setting } : {}),
      ...(numbersSet ? { indicatorParams: numbers.numbers } : {}),
    };
    if (plan.kind !== 'none') {
      const setting = chosen || plan.setting;
      const next = { ...withConverted, channelMinWidth: { ...setting } };
      setDraft(next);
      linkNotice(i, `The conditions of ${filterLabel(link?.name, link?.version)} in ${rule.id != null ? `R${rule.id}` : 'the rule'} are now editable; the rule no longer follows the filter. Save to keep it.${confirmText}`);
      setCmwNote({
        text: filterWidthChoiceNote(setting, plan.kind === 'choose' ? plan.choose.ownValues : [], draft.id != null),
        kind: 'filterChoice', field: 'value', undo: draft, after: next, returnId: null,
      });
      setCmwFocus({ field: 'value', flash: true });
      return;
    }
    setRule(i, converted);
    if (confirm.setting) setDraft((d) => ({ ...d, channelConfirm: confirm.setting }));
    if (numbersSet) setDraft((d) => ({ ...d, indicatorParams: numbers.numbers }));
    // one Min channel width per strategy: the conditions now use the strategy's number (designer §6)
    const widths = linkedFilterWidths(rule, filterId);
    const readTf = channelReadsOf(rule.conditions.find((c) => c.fromFilter === filterId && channelReadsOf(c.condition).length)?.condition)[0]?.at?.tf;
    const mine = cmwDecides ? minWidthFor(cmwEffective, cmwFields, readTf) : null;
    const they = widths.length && mine != null ? ` They now use Min channel width ${valueText(mine, unitOfSetting(cmwSetting))}.` : '';
    linkNotice(i, `The conditions of ${filterLabel(link?.name, link?.version)} in ${rule.id != null ? `R${rule.id}` : 'the rule'} are now editable; the rule no longer follows the filter. Save to keep it.${they}${confirmText}`);
  };
  const handleRemoveLink = (i, filterId) => {
    const rule = draft.rules[i];
    const link = (rule.filterLinks || []).find((l) => l.filterId === filterId);
    setRule(i, removeLink(rule, filterId));
    linkNotice(i, `Removed the link to ${filterLabel(link?.name, link?.version)}. Save to keep it.`);
  };

  // ---- unpack (stage 4c-2a) ----
  const handleUnpack = ({ dto, mode, name }) => {
    const firstNew = (draft.rules || []).length; // F8: a new strategy has no rules until + Rule
    const next = applyUnpack({ draft, saved, dto, mode, name, dirty: askOnLeave });
    setUnpackOpen(false);
    if (draft.id != null && next.draft.id == null) {
      // D3: a new unsaved strategy from now on; the stored one stays as saved
      loadSeq.current += 1;
      setSaved(null);
      setDraft(next.draft);
      resetEditorState();
      if (routeId != null) onRouteChange(null);
    } else {
      setDraft(next.draft);
      setSaveError(null);
      setSaveMessage(null);
    }
    setUnpackMessage(next.notice);
    setUnpackFlash({ from: firstNew, to: next.draft.rules.length });
  };
  useEffect(() => {
    if (!unpackFlash) return undefined;
    const el = editorRef.current?.querySelectorAll('[data-testid="constructor-rule"]')?.[unpackFlash.from];
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    const t = setTimeout(() => setUnpackFlash(null), 2000);
    return () => clearTimeout(t);
  }, [unpackFlash]);

  // ---- save ----
  /** Save; resolves the saved DTO, or null (validation error / server error shown in the editor). */
  const handleSave = async ({ thenClose = false } = {}) => {
    setShowErrors(true);
    setSaveError(null);
    setSaveMessage(null);
    setSaveRefused(!validation.ok);
    if (!validation.ok) return null;
    setSaving(true);
    try {
      const req = toConstructedRequest(draft, saved);
      // a Helper draft: the save carries its previews onto the saved version's attempts (O5)
      if (helperDraft?.draftId != null) req.helperDraft = { draftId: helperDraft.draftId, revision: helperDraft.revision };
      const isNew = draft.id == null;
      const dto = isNew ? await createConstructed(req) : await updateConstructed(draft.id, req);
      setSaved(dto);
      setDraft(dto);
      setHelperDraft(null);
      setShowErrors(false);
      setUnpackMessage(null);
      if (isNew) setSaveMessage(`Saved as v${dto.version}.`);
      else if (dto.versionChanged === false) setSaveMessage(`Saved. The rules did not change: still v${dto.version}.`);
      else setSaveMessage(`Saved as v${dto.version}. The backtester, cases and watches keep the version they use.`);
      refreshList();
      onStrategiesChanged?.();
      // Save and close of a new strategy: the editor closes right away, the URL stays on the list
      if (isNew && dto.id != null && !thenClose) onRouteChange(dto.id, { replace: routeId == null });
      return dto;
    } catch (err) {
      setSaveError(err.status === 409 && (!err.code || err.code === 'NAME_EXISTS')
        ? `A strategy named "${draft.name.trim()}" already exists — choose another name.`
        : withProblem(describeApiError(err), err));
      return null;
    } finally {
      setSaving(false);
    }
  };

  // ---- delete ----
  const finishDelete = async (item) => {
    setDeleteBlock(null);
    setNotice(`Deleted «${item.name}».`);
    if (draft?.id === item.id) {
      setDraft(null);
      setSaved(null);
      resetEditorState();
      if (routeId != null) onRouteChange(null, { replace: true });
    }
    await refreshList();
    onStrategiesChanged?.();
  };

  const handleDelete = async (item, confirmed = false) => {
    if (!confirmed && !window.confirm(`Delete the strategy «${item.name}»? Its versions stay readable for saved cases.`)) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await deleteConstructed(item.id, confirmed);
      if (res.blocked) setDeleteBlock({ item, references: res.references });
      else await finishDelete(item);
    } catch (err) {
      setNotice(`Delete failed: ${describeApiError(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  // ---- preview ----
  const handlePreview = async () => {
    setShowErrors(true);
    setPreviewError(null);
    const v = validateDraft(draft, {
      allowedTypes: meta.signalTypes, maxRules: meta.maxRules, maxConditions: meta.maxConditions, requireName: false,
      channelMeta: meta.channel, levelsMeta: meta.levels, bricksMeta: meta.bricks, positionMeta: meta.position, maxAxes: meta.maxAxes,
      minWidthUnit: meta.channelMinWidth, channelConfirmMeta: meta.channelConfirm,
    });
    if (!v.ok) { setPreviewError('Fix the rules first (see the messages above).'); return; }
    if (runTfProblem) {
      // stage 4c-2b (tester F6): a linked filter's condition gets the server's path, so its group opens
      const cause = firstRunCause(draft.rules, previewForm.timeFrame);
      if (cause?.filterName) {
        const ids = effectiveIds(draft.rules, saved)[cause.ruleIndex];
        setPreviewError(withProblem(runTfProblem, { path: `R${ids.ruleId}.C${ids.condIds[cause.condIndex]}`, reason: null }));
      } else setPreviewError(runTfProblem);
      return;
    }
    const ticker = (previewForm.ticker || '').trim().toUpperCase();
    if (!ticker) { setPreviewError('Ticker is required'); return; }
    if (marketProblem) return; // said under Ticker
    if (!previewForm.startDay || !previewForm.endDay || previewForm.startDay > previewForm.endDay) {
      setPreviewError('Start date must be on or before end date');
      return;
    }
    const seq = ++previewSeq.current;
    const sig = definitionSignature(draft);
    setPreviewBusy(true);
    const useKey = !!saved && !dirtyRules && !!saved.key;
    const body = previewRequest({
      key: useKey ? saved.key : null,
      definition: useKey ? null : toDefinitionRequest(draft),
      ticker,
      timeFrame: previewForm.timeFrame,
      startDay: previewForm.startDay,
      endDay: previewForm.endDay,
      longOnly: !!previewForm.longOnly,
    });
    const definition = previewedDefinition(body, saved);
    // The channels first; until they are ready (or when nothing is run) the previous preview stays
    const go = await channelPrep.start({ kind: 'preview', body, form: previewSignature });
    if (seq !== previewSeq.current || go === null) return;
    if (!go) { setPreviewBusy(false); return; }
    let ok = false;
    try {
      const p = await previewConstructed(body);
      if (seq !== previewSeq.current) return;
      setPreview({ ...p, definition, longOnlyRequested: !!previewForm.longOnly, ranWith: previewSettingsOf(previewForm), runSeq: seq });
      setPreviewSig(sig);
      ok = true;
    } catch (err) {
      if (seq !== previewSeq.current) return;
      setPreview(null);
      setPreviewError(withProblem(`Preview failed: ${describeApiError(err)}`, err));
    } finally {
      if (seq === previewSeq.current) {
        channelPrep.finish(ok);
        setPreviewBusy(false);
      }
    }
  };

  // Inline "last preview" line per rule (by permanent id; unsaved rules have none)
  const statsByRule = useMemo(() => {
    const m = new Map();
    (preview?.rules || []).forEach((r) => { if (r.ruleId != null) m.set(r.ruleId, { ...r, bars: preview.bars }); });
    return m;
  }, [preview]);

  // Stage B3: the rule / condition the last server error's `path` names (ids as the backend gives
  // them, new rules included); null on an older backend (no path) or a client-side error
  const problemTarget = useMemo(
    () => locateRuleProblem(saveProblem?.path || previewProblem?.path || null, draft?.rules, saved),
    [saveProblem, previewProblem, draft?.rules, saved],
  );

  const runs = saved?.usage || [];
  const backtests = runs.reduce((s, u) => s + u.backtests, 0);
  const optimizations = runs.reduce((s, u) => s + u.optimizations, 0);
  const err = (x) => (showErrors ? x : null);

  return (
    <ChannelMinWidthContext.Provider value={cmwCtx}>
    <div className="flex flex-col gap-6" data-testid="strategy-constructor">
      {listError && <div className="form-error" role="alert">Loading the strategies failed: {listError}</div>}
      {notice && (
        <div className="p-3 rounded bg-blue-50 border border-blue-300 text-blue-900 text-sm flex justify-between gap-2" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">✕</button>
        </div>
      )}
      {deleteBlock && (
        <div className="p-3 rounded bg-amber-50 border border-amber-300 text-amber-900 text-sm" role="alert" data-testid="delete-references">
          <div className="font-medium">
            «{deleteBlock.item.name}» is used by {allReferenceCount(deleteBlock.references)} item
            {allReferenceCount(deleteBlock.references) === 1 ? '' : 's'}:
          </div>
          <ReferencesList references={deleteBlock.references} />
          <p className="mt-2">
            After deleting, these cases load with a warning and do not run; the watches become BROKEN.
            {deleteBlock.references.filters?.length > 0 && ' The screener filters keep running the version they pin (shown as “strategy deleted”), but their rows can no longer open the Backtester.'}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => handleDelete(deleteBlock.item, true)} disabled={busyId === deleteBlock.item.id}
              className="py-1 px-3 bg-red-600 text-white rounded hover:bg-red-700 disabled:bg-gray-400 text-sm" data-testid="delete-anyway">
              Delete anyway
            </button>
            <button type="button" onClick={() => setDeleteBlock(null)} className="py-1 px-3 border rounded text-gray-700 hover:bg-gray-100 text-sm">
              Keep it
            </button>
          </div>
        </div>
      )}

      {!draft && (
        <ConstructedStrategyList
          items={items}
          selectedId={lastClosedId}
          busyId={busyId}
          onNew={handleNew}
          onFromTemplate={() => setTemplateOpen(true)}
          onEdit={handleEdit}
          onDelete={(s) => handleDelete(s)}
          onRefresh={refreshList}
          focusTarget={focusTarget}
          onFocusDone={clearFocusTarget}
        />
      )}

      {loadError && <div className="form-error" role="alert">{loadError}</div>}
      {helperDraftError && <div className="form-error" role="alert" data-testid="constructed-helper-draft-error">{helperDraftError}</div>}

      {draft && (
        <div ref={editorRef} tabIndex={-1} className="bg-white p-6 rounded-lg shadow focus:outline-none" data-testid="constructed-editor">
          {/* Close ✕ stays top right: the title and "Runs on" wrap inside the left block, never Close */}
          <div className="flex items-start gap-3 mb-4">
            <div className="flex-1 min-w-0 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <h2 className="text-xl font-bold">
                  <button type="button" onClick={requestClose} disabled={saving}
                    className="mr-1 text-base font-normal text-gray-500 hover:text-gray-800 hover:underline disabled:hover:no-underline"
                    title="Back to the list of strategies (Esc)" data-testid="constructed-breadcrumb">← Strategies /</button>
                  <span data-testid="constructed-editor-title">{draft.id != null ? (saved?.name || draft.name || `#${draft.id}`) : (helperDraft ? (draft.name || 'New strategy') : 'New strategy')}</span>
                  {draft.id != null && (
                    <span className="ml-1 text-base font-normal text-gray-500">v{saved?.version ?? draft.version}</span>
                  )}
                  {saved?.templateId && (
                    <span className="ml-2 px-1.5 rounded bg-indigo-100 text-indigo-800 text-xs font-medium align-middle"
                      title={`Created from the template «${saved.templateId}»`} data-testid="constructed-template-badge">template</span>
                  )}
                  {helperDraft && draft.id == null && (
                    <span className="ml-2 px-1.5 rounded border border-amber-500 text-amber-700 text-xs font-medium align-middle"
                      title="This strategy came from the Helper chat and is not saved yet">unsaved</span>
                  )}
                  {helperDraft && (
                    <span className="ml-1 px-1.5 rounded bg-violet-100 text-violet-800 text-xs font-medium align-middle"
                      title="This strategy came from the Helper chat and is not saved yet" data-testid="constructed-helper-badge">drafted by Helper</span>
                  )}
                  {draftIsPd && <PositionDependentBadge testId="constructed-pd-badge" long />}
                  {askOnLeave && (
                    <span className="ml-2 text-sm font-normal text-amber-700" data-testid="constructed-unsaved">● Unsaved changes</span>
                  )}
                </h2>
                {dirtyRules && draft.id != null && (
                  <div className="text-sm text-amber-700">definition changed: saving creates v{(saved?.version ?? 0) + 1}</div>
                )}
                {versionNote && <div className="text-sm text-gray-600" data-testid="constructed-version-note">{versionNote}</div>}
                {helperDraft?.base?.strategyId != null && saved && helperDraft.base.version != null && saved.version > helperDraft.base.version && (
                  <div className="text-sm text-amber-700">Based on v{helperDraft.base.version}; the strategy has v{saved.version} now.</div>
                )}
              </div>
              <RunsOnLine rules={draft.rules} testId="constructed-run-tfs">
                <span className="ml-1 text-xs text-gray-500">
                  · request key <code>{saved?.key || 'assigned on save'}</code>
                </span>
              </RunsOnLine>
            </div>
            <button type="button" onClick={requestClose} disabled={saving}
              className="ml-auto shrink-0 py-1 px-3 border rounded text-gray-700 hover:bg-gray-100 text-sm whitespace-nowrap disabled:text-gray-400"
              title="Close (Esc)" aria-label="Close the editor" aria-keyshortcuts="Escape" data-testid="constructed-close-top">
              Close ✕
            </button>
          </div>

          {helperDraft && (
            <div className="mb-4 p-3 rounded border border-violet-300 bg-violet-50 text-violet-900 text-sm" role="status"
              data-testid="constructed-helper-draft">
              <span aria-hidden="true">✎ </span>{helperDraftStripText(helperDraft)}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4">
              <label className={label} htmlFor="cs-name">Name</label>
              <input id="cs-name" className={input} value={draft.name} maxLength={128}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="e.g. SMA200 regime block"
                data-testid="constructed-name" />
            </div>
            <div className="md:col-span-8">
              <label className={label} htmlFor="cs-note">Description</label>
              <input id="cs-note" className={input} value={draft.note}
                onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
            </div>
          </div>

          {saved && (
            <div className="mt-3 text-sm text-gray-600" data-testid="constructed-attempts">
              <span className="font-medium text-gray-800">Attempts</span> (how many times its versions were tested):{' '}
              {saved.version} version{saved.version === 1 ? '' : 's'} · {backtests} backtest{backtests === 1 ? '' : 's'} ·{' '}
              {optimizations} optimization{optimizations === 1 ? '' : 's'}
              <span className="ml-1 text-xs text-gray-500">(previews and the Signals tab are not counted)</span>
              {runs.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-blue-700">by version, ticker and TF</summary>
                  <table className="mt-1 text-xs">
                    <thead><tr className="text-gray-500">
                      <th className="pr-3 text-left">Version</th><th className="pr-3 text-left">Ticker</th><th className="pr-3 text-left">TF</th>
                      <th className="pr-3 text-right">Backtests</th><th className="pr-3 text-right">Optimizations</th>
                      <th className="pr-3 text-right">Combinations</th><th className="text-left">Last run</th>
                    </tr></thead>
                    <tbody>
                      {runs.map((u, i) => (
                        <tr key={i}>
                          <td className="pr-3">v{u.version}</td><td className="pr-3">{u.ticker}</td><td className="pr-3">{timeframeLabel(u.timeframe)}</td>
                          <td className="pr-3 text-right">{u.backtests}</td><td className="pr-3 text-right">{u.optimizations}</td>
                          <td className="pr-3 text-right">{u.combinations.toLocaleString('en-US')}</td><td>{fmtWhen(u.lastRunAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </div>
          )}

          <ChannelMinWidthField
            setting={cmwSetting}
            fields={cmwFields}
            ownValues={cmwLegacy ? ownMinWidthValues(draft.rules) : []}
            errors={validation.channelMinWidth}
            showErrors={showErrors}
            serverField={cmwServerField}
            serverText={cmwServerField ? cmwServerProblem?.text : null}
            onChange={(setting) => setDraft((d) => ({ ...d, channelMinWidth: setting }))}
            onUseOne={handleUseOne}
            note={cmwNote && cmwNote.after === draft ? cmwNote : null}
            onUndo={handleCmwUndo}
            onDismiss={() => setCmwNote(null)}
            highlight={cmwFlash}
            inputRef={cmwInputRef}
            ownRefs={cmwOwnRefs}
            addRef={cmwAddRef}
            undoRef={cmwUndoRef}
            meta={meta.channelMinWidth}
            onAddOwn={handleCmwAddOwn}
            onRemoveOwn={handleCmwRemoveOwn}
            onOnly={handleCmwOnly}
            useOneRef={cmwUseOneRef}
            units={meta.channelMinWidth?.units}
            onUnitChange={handleCmwUnit}
            axes={draft.axes || []}
            onLink={handleCmwLink}
            onCreateLinkAxis={handleCmwCreateAxis}
            leavesNone={validation.channelMinWidth?.value?.length ? '' : settingLeavesNoneText(cmwEffective, cmwFields, lowestConfirm(draft.channelConfirm, draft.axes))}
            disabled={saving}
          />
          <ChannelConfirmField
            pair={draft.channelConfirm ?? null}
            visible={cmwFields.any && !!meta.channelConfirm}
            errors={validation.channelConfirm}
            showErrors={showErrors}
            serverField={confirmServerField}
            serverText={confirmServerField ? cmwServerProblem?.text : null}
            onChange={(pair) => setDraft((d) => ({ ...d, channelConfirm: pair }))}
            onUseStart={handleConfirmStart}
            note={confirmNote && confirmNote.after === draft ? confirmNote : null}
            onUndo={handleConfirmUndo}
            onDismiss={() => setConfirmNote(null)}
            axes={draft.axes || []}
            onLink={handleConfirmLink}
            onCreateLinkAxis={handleConfirmCreateAxis}
            disabled={saving}
          />
          <StrategyNumbersField
            draft={draft}
            errors={validation.indicatorParams}
            serverPath={numberServerPath}
            serverText={numberServerPath ? cmwServerProblem?.text : null}
            onChange={(path, x) => setDraft((d) => ({ ...d, indicatorParams: setNumber(d.indicatorParams, path, x) }))}
            onLink={handleNumberLink}
            onCreateAxis={handleNumberCreateAxis}
            note={numbersNote && numbersNote.after === draft ? numbersNote : null}
            onUndo={() => { setDraft(numbersNote.undo); setNumbersNote(null); }}
            onDismiss={() => setNumbersNote(null)}
            disabled={saving}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 mt-6 mb-2">
            <h3 className="text-lg font-semibold">
              Rules <span className="text-sm font-normal text-gray-500">(several rules on one bar → one signal: the first in ShortOpen &lt; ShortClose &lt; LongClose &lt; LongBlock &lt; LongOpen)</span>
            </h3>
          </div>
          <div className="flex flex-col gap-3">
            {draft.rules.map((r, i) => (
              <RuleEditor
                key={r.id != null ? `r${r.id}` : `n${i}`}
                rule={r}
                index={i}
                count={draft.rules.length}
                onChange={(x) => setRule(i, x)}
                onRemove={() => removeRule(i)}
                onMove={(d) => moveRule(i, d)}
                signalTypes={meta.signalTypes}
                maxConditions={meta.maxConditions}
                evalTf={evalTf}
                errors={err(validation.rules[i])}
                problem={problemTarget?.ruleIndex === i ? problemTarget : null}
                stats={r.id != null && previewSig === draftSig ? statsByRule.get(r.id) || null : null}
                disabled={saving}
                axes={draft.axes || []}
                onCreateAxis={createAxisFrom}
                channelMeta={meta.channel}
                allRules={draft.rules}
                levelsMeta={meta.levels}
                bricksMeta={meta.bricks}
                levelsTemplate={levelsTemplate}
                positionMeta={meta.position}
                onApplyChannelToAll={applyChannelEverywhere}
                onApplyLevelsToAll={(ci, prefix) => applyLevelsEverywhere(i, ci, prefix)}
                highlight={!!unpackFlash && i >= unpackFlash.from && i < unpackFlash.to}
                linkStatus={saved?.filterLinkStatus || []}
                onLinkUpdate={(filterId, dto) => handleLinkUpdate(i, filterId, dto)}
                onConvertLink={(filterId) => handleConvertLink(i, filterId)}
                onRemoveLink={(filterId) => handleRemoveLink(i, filterId)}
              />
            ))}
            {draft.rules.length === 0 && (
              <p className="text-sm text-gray-500" data-testid="constructed-no-rules">
                No rules yet — add one with + Rule, import a screener filter or unpack a strategy or case.
              </p>
            )}
          </div>
          {levelsLegend.length > 0 && (
            <div className="mt-3 text-xs text-gray-600" data-testid="constructed-levels-legend"
              title={`The Levels settings of this strategy (changed fields only).\n\ncode: ${levelsLegendCode.join(' | ')}`}>
              {levelsLegend.map((l) => <div key={l}>{l}</div>)}
            </div>
          )}
          {levelsWarnings.length > 0 && (
            <div className="mt-3 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="status"
              data-testid="constructed-levels-warnings">
              {levelsWarnings.map((w) => <div key={w}>{w}</div>)}
            </div>
          )}
          {draftIsPd && (
            <div className="mt-3 text-xs text-purple-800" data-testid="constructed-position-note">
              Position operands read the trade: LONG only (in FLAT / SHORT their conditions fail, NOT_LONG). A percent stop
              {' '}<code>close &lt; AT_ENTRY(close)</code> with tolerance −5 is measured from the entry bar&apos;s close; on a seeded
              watch (“I already hold it”) that is the seed bar&apos;s close, not the price you paid.
            </div>
          )}
          {positionWarnings.length > 0 && (
            <div className="mt-3 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="status"
              data-testid="constructed-position-warnings">
              {positionWarnings.map((w) => <div key={w}>{w}</div>)}
            </div>
          )}
          {channelWarnings.length > 0 && (
            <div className="mt-3 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="status"
              data-testid="constructed-channel-warnings">
              {channelWarnings.map((w) => <div key={w}>{w}</div>)}
            </div>
          )}
          {/* F8 (owner 2026-11-28): the three ways to add rules share the full row, primary-button size */}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2" data-testid="constructed-rule-actions">
            <button type="button" onClick={addRule} disabled={saving || draft.rules.length >= meta.maxRules}
              className={RULE_ACTION_BTN} data-testid="constructed-add-rule">
              + Rule
            </button>
            <button type="button" id="constructed-import" onClick={() => setImportOpen(true)} disabled={saving}
              className={RULE_ACTION_BTN} data-testid="constructed-import"
              title="Use the conditions of a saved screener filter in a rule: link them (they follow the filter's versions) or copy them (you can edit them).">
              Import from a screener filter…
            </button>
            <button type="button" onClick={() => setUnpackOpen(true)} disabled={saving || draft.rules.length >= meta.maxRules}
              className={RULE_ACTION_BTN} data-testid="constructed-unpack"
              title={draft.rules.length >= meta.maxRules
                ? `This strategy already has ${meta.maxRules} rules, the most allowed`
                : 'Copy the rules and parameters of another strategy (or of a saved optimization case) into this one. The source is not changed; nothing is saved until you press Save.'}>
              Unpack a strategy or case…
            </button>
          </div>
          <p className="mt-2 mb-0 text-xs text-gray-500">
            Thresholds (tolerance %, SMA lengths, constants, channel min / max) become parameters fixed at these values; set a range in Optimize to sweep one.
            “link” makes several thresholds one parameter (an axis below). TF “RUN” = the TF the strategy runs on.
          </p>

          {unpackMessage && (
            // the unpack / filter import / link update line: green, amber when something was converted or skipped
            <div className={`mt-2 text-sm flex justify-between gap-2 ${unpackMessage.tone === 'warn' ? 'text-amber-700' : 'text-green-700'}`}
              role="status" data-testid="constructed-unpack-message" data-tone={unpackMessage.tone || 'ok'}>
              <span>{typeof unpackMessage === 'string' ? unpackMessage : unpackMessage.text}</span>
              <button type="button" onClick={() => setUnpackMessage(null)} aria-label="Dismiss" className="text-gray-500">✕</button>
            </div>
          )}

          <AxesEditor
            axes={draft.axes || []}
            onChange={setAxis}
            onAdd={addAxis}
            onRemove={removeAxis}
            usage={usage}
            errors={showErrors ? validation.axes : null}
            disabled={saving}
            constraints={draft.constraints || []}
            onConstraintsChange={(constraints) => setDraft((d) => ({ ...d, constraints }))}
            constraintErrors={showErrors ? validation.constraints : null}
            constraintWarnings={validation.constraintWarnings}
            maxAxes={meta.maxAxes}
          />

          {showErrors && validation.general.length > 0 && (
            <ul className="mt-4 text-sm text-red-600 list-disc list-inside" data-testid="constructed-errors">
              {validation.general.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          {saveError && <ErrorWithHint text={saveError} reason={saveProblem.reason} testId="constructed-save-error" />}
          {saveMessage && <div className="mt-4 text-sm text-green-700" role="status" data-testid="constructed-save-message">{saveMessage}</div>}

          <div className="mt-6 flex flex-wrap items-end gap-3 border-t pt-4">
            <button type="button" onClick={() => handleSave()} disabled={saving || (!dirty && draft.id != null)}
              className="py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400" data-testid="constructed-save">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={requestClose} disabled={saving} title="Close (Esc)"
              className="py-2 px-4 border rounded text-gray-700 hover:bg-gray-100" data-testid="constructed-close">
              Close
            </button>
            {saveRefused && problems.length > 0 && (
              <span role="alert" className="self-center min-w-0">
                <button type="button" onClick={() => focusDraftProblem(editorRef.current, problems[0], draft)}
                  className="text-left text-sm text-red-600 hover:underline" title="Go to the first error" data-testid="constructed-not-saved">
                  {notSavedText(problems[0])}
                </button>
              </span>
            )}
          </div>
        </div>
      )}

      {draft && (
        <ConstructedPreview
          key={editorSession}
          strategyName={draft.name || saved?.name || ''}
          form={previewForm}
          onFormChange={(patch) => setPreviewForm((f) => ({ ...f, ...patch }))}
          onRun={handlePreview}
          busy={previewBusy}
          channelPrep={channelPrep}
          signature={previewSignature}
          error={previewError}
          preview={preview}
          onOpenChannels={onOpenChannels}
          stale={preview ? previewStaleReason({ previewSig, draftSig, ranWith: preview.ranWith, form: previewForm }) : null}
          tickers={tickers}
          runTfs={runTfs}
          runTfProblem={runTfProblem}
          marketProblem={marketProblem}
          errorHint={constructedErrorHint(previewError, previewProblem?.reason)}
          stateRuleFireRate={meta.stateRuleFireRate}
        />
      )}

      {leaveOpen && draft && (
        <UnsavedChangesDialog
          name={draft.id != null ? (saved?.name || draft.name || `#${draft.id}`) : (draft.name.trim() || 'New strategy')}
          nextVersion={dirtyRules && draft.id != null ? (saved?.version ?? 0) + 1 : null}
          canSave={!!validation?.ok}
          onChoice={handleLeaveChoice}
        />
      )}

      {replaceAsk && (
        <UnsavedChangesDialog
          title="Replace unsaved changes?"
          text={replaceAsk.kind === 'strategy'
            ? `Replace the unsaved changes in the editor with ${strategyNameOf(replaceAsk.id)}?`
            : 'Replace the unsaved changes in the editor with the Helper\'s draft?'}
          keepLabel="Cancel"
          discardLabel="Replace"
          saveLabel={null}
          canSave={false}
          onChoice={handleReplaceChoice}
        />
      )}

      {templateOpen && (
        <TemplatePickerDialog onCreated={handleTemplateCreated} onClose={() => setTemplateOpen(false)} />
      )}

      {unpackOpen && draft && (
        <UnpackDialog
          draft={draft}
          saved={saved}
          meta={meta}
          evalTf={evalTf}
          onUnpack={handleUnpack}
          onClose={() => setUnpackOpen(false)}
        />
      )}

      {importOpen && draft && (
        <ImportFromFilterDialog
          rules={draft.rules}
          channelMinWidth={draft.channelMinWidth ?? null}
          channelConfirm={confirmAtAxes(draft.channelConfirm, draft.axes)}
          indicatorParams={draft.indicatorParams ?? null}
          axes={draft.axes}
          signalTypes={meta.signalTypes}
          maxConditions={meta.maxConditions}
          currentRunTfs={runTfs}
          evalTf={evalTf}
          onImport={handleImport}
          onClose={() => setImportOpen(false)}
          strategyName={draft.name || ''}
        />
      )}
      {convertChoice && draft && (
        <ConvertWidthDialog
          choose={convertChoice.choose}
          strategyName={draft.name || ''}
          onCancel={() => setConvertChoice(null)}
          onConfirm={(setting) => { const c = convertChoice; setConvertChoice(null); handleConvertLink(c.i, c.filterId, setting); }}
        />
      )}
    </div>
    </ChannelMinWidthContext.Provider>
  );
}
