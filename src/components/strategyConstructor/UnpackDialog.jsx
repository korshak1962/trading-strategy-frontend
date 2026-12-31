// src/components/strategyConstructor/UnpackDialog.jsx
//
// Stage 4c-2a "Unpack a strategy or case…" (screener logs/agents/architect.md §1 / §7, designer.md
// §2-§5, owner "approve" 2026-11-28): copies the rules and parameters of another constructed
// strategy (at a version), or of a saved OPTIMIZATION case (its found point as the defaults), into
// the strategy open in the editor. The source never changes; nothing is saved here. Every option
// change re-asks `POST /unpack` (300 ms debounce on the prefix, an older answer is dropped), and
// "Unpack" hands the server's merged definition to the editor (`onUnpack`); the editor's Save stores
// it - a new strategy (Q-U4 default when this one is referenced) or the next version of this one.
import { timeframesList } from '../../api/timeframes';
import { useEffect, useMemo, useRef, useState } from 'react';
import '../watch/watch.css';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ESCAPE_LEVEL } from '../../utils/escapeStack';
import { describeApiError } from '../../api/httpClient';
import {
  listConstructed, getConstructedVersionCached, getConstructedReferences, unpackConstructed, unpackRequestOf,
  referenceCount, UNPACK_MODE, UNREADABLE_CODE,
} from '../../api/constructedApi';
import { listCases, getCase } from '../../api/strategyApi';
import { constructedErrorHint, runTfsOf, usesPosition, ruleCaption, levelsCaptionOpts } from './constructedFormat';
import { displayOpts, ruleBodyText, ruleHead, EDITOR_MODE } from '../../utils/displayLabels';
import InfoTooltip from '../common/InfoTooltip';
import WarningLine from '../common/WarningLine';
import PositionDependentBadge from './PositionDependentBadge';
import ReferencesList from './ReferencesList';
import {
  UNPACK_SOURCE_KIND, strategySourceOptions, versionOptions, caseSourceGroups, unpackSourceOf, sourceFacts,
  defaultUnpackMode, showWhereToSave, prefixProblem, prefixNote, axisValueText, axisRowWhat, countsLine,
  tradesPerAxisWarning, narrowedTfText, addedRulesOf, createRequestSequence, axesLimitOf, axesLimitLine,
  listedUnpackWarnings, hasWarningCode, unpackedFromText, caseOptimizedCount, suggestedNewName,
} from './unpackFormat';
import {
  unpackChoiceRequest, unpackSideChoosable, unpackSideText, unpackValueError,
} from './channelMinWidth';
import { decidedFields, decidedNumbers } from './strategyNumbers';
import {
  numbersIntoTarget, unpackNumberQuestions, unpackNumbersFromSource, unpackNumbersRequest,
} from './unpackNumbers';
import { confirmText, unpackConfirmRequest } from './channelConfirm';

const sel = 'p-2 border rounded text-sm bg-white';
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const PREFIX_REASONS = new Set(['UNPACK_PREFIX', 'UNPACK_AXIS_NAME']);
const DEBOUNCE_MS = 300;
const AXES_COLLAPSE_AT = 8;
const EMPTY = Object.freeze([]);
const LINK_BTN = 'ml-2 border-0 p-0 bg-transparent hover:bg-transparent text-xs text-blue-700 underline';

const TIP = Object.freeze({
  open: 'Copy the rules and parameters of another strategy (or of a saved optimization case) into this one. '
    + 'The source is not changed; nothing is saved until you press Save.',
  sourceKind: 'Strategy: a saved constructed strategy, at the version you pick. Saved case: an optimization result; '
    + 'its best values become the defaults of the copied parameters.',
  version: 'Older versions are listed for strategies with several. Cases and watches use a fixed version; unpack the one you tested.',
  prefix: 'Added to the names of the copied parameters: $BuyLow → $Chh_BuyLow, so they never clash with this strategy\'s own. '
    + 'Letters and digits, starts with a letter, at most 13 characters. Empty = the default (initials of the source name).',
  fold: 'A parameter with one value (min = max) becomes that number inside the copied rules and Levels settings. '
    + 'Signals stay exactly the same, and it does not count toward the 16-parameter limit. Untick it if you plan to widen those ranges later.',
  caseRanges: 'Off: the copied parameters are pinned at the case\'s best values, and Optimize of this strategy does not move them. '
    + 'On: they keep the ranges the case searched, so Optimize searches them again together with this strategy\'s parameters.',
  newStrategy: 'Creates a new strategy: this one plus the unpacked rules. This strategy, its cases, watches and profiles are not touched.',
  newVersion: (name) => `Saving creates the next version of «${name}». Cases and watches keep the version they use. `
    + 'Parameter profiles have no version: they move to the new version and use the default of every new parameter.',
  newName: 'Name of the new strategy; must be unique.',
  levels: 'Each Levels setting gets its own pass. The chart\'s zone map shows the first one (L1) only.',
  counts: 'Parameters: those of this strategy + those the unpack adds; the limit is 16. Grid: the Optimize points of the result with the default ranges.',
  primary: 'Puts the rules into the editor. Nothing is saved until you press Save.',
  pd: 'Reads the open trade: the whole strategy becomes position dependent (LONG only).',
});

/**
 * @param {Object} props
 * @param {Object} props.draft the editor draft (unsaved edits included; `id` null = a new strategy)
 * @param {Object|null} props.saved the stored version open in the editor
 * @param {Object} props.meta normalized constructor meta (maxAxes, maxRules)
 * @param {string} [props.evalTf] the preview's TF (the code captions in the ⓘ)
 * @param {(result: {dto: Object, mode: string, name: string|null}) => void} props.onUnpack
 * @param {() => void} props.onClose
 */
export default function UnpackDialog({ draft, saved, meta, evalTf = 'DAY', onUnpack, onClose }) {
  const boxRef = useRef(null);
  const firstRef = useRef(null);
  const targetId = draft.id ?? null;
  const targetName = (targetId != null ? saved?.name || draft.name : draft.name) || 'New strategy';

  const [kind, setKind] = useState(UNPACK_SOURCE_KIND.STRATEGY);
  const [strategies, setStrategies] = useState(null);
  const [cases, setCases] = useState(null);
  const [listError, setListError] = useState(null);
  const [listsTick, setListsTick] = useState(0);
  const [strategyId, setStrategyId] = useState('');
  const [version, setVersion] = useState(null);
  const [sourceDef, setSourceDef] = useState(null);
  const [caseValue, setCaseValue] = useState('');
  const [prefixInput, setPrefixInput] = useState(null); // null = the backend's default
  const [prefixSent, setPrefixSent] = useState(null);   // debounced
  const [fold, setFold] = useState(true);
  const [caseRanges, setCaseRanges] = useState(false);
  const [refs, setRefs] = useState(targetId == null ? null : undefined); // undefined = loading
  const [userMode, setUserMode] = useState(null);
  const [newName, setNewName] = useState(null);
  const [result, setResult] = useState(null);
  const [resultSig, setResultSig] = useState(null);
  const [problem, setProblem] = useState(null); // {text, reason, path, status}
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [probeTotal, setProbeTotal] = useState(null); // A23: the total with fold on, when fold off is over the limit
  const [showTargetRules, setShowTargetRules] = useState(false);
  const [showAllAxes, setShowAllAxes] = useState(false);
  const [showRefs, setShowRefs] = useState(false);
  // Min channel width differs between the two sides (architect_channel_min_width_v1 §4.1, designer §7): the user's
  // choice, nothing preselected; 'VALUE' = a typed number (an older side with several numbers)
  const [cmwChoice, setCmwChoice] = useState(null);
  const [cmwTyped, setCmwTyped] = useState('');
  const [confirmChoice, setConfirmChoice] = useState(null); // Confirm bars / Confirm width: TARGET | SOURCE
  const [numberChoices, setNumberChoices] = useState({}); // {path: OWN | TARGET | SOURCE}; none = both are kept
  const seq = useRef(createRequestSequence());
  const abortRef = useRef(null);

  useEscapeLayer(() => { onClose(); }, { level: ESCAPE_LEVEL.DIALOG });

  useEffect(() => {
    const previous = document.activeElement;
    firstRef.current?.focus();
    const s = seq.current;
    return () => {
      s.cancel();
      abortRef.current?.abort();
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  // ---- lists and the target's references ----
  useEffect(() => {
    let alive = true;
    listConstructed()
      .then((l) => { if (alive) setStrategies(l); })
      .catch((err) => { if (alive) { setStrategies([]); setListError(describeApiError(err)); } });
    listCases()
      .then((l) => { if (alive) setCases(Array.isArray(l) ? l : []); })
      .catch((err) => { if (alive) { setCases([]); setListError(describeApiError(err)); } });
    return () => { alive = false; };
  }, [listsTick]);

  useEffect(() => {
    if (targetId == null) return undefined;
    let alive = true;
    getConstructedReferences(targetId)
      .then((r) => { if (alive) setRefs(r); })
      // unknown references: the safe default (a new strategy) until the unpack answer brings them
      .catch(() => { if (alive) setRefs({ cases: [], watches: [], profiles: [], unknown: true }); });
    return () => { alive = false; };
  }, [targetId]);

  const references = result?.targetReferences ?? (refs && !refs.unknown ? refs : null);
  const mode = userMode ?? (refs?.unknown && !result?.targetReferences
    ? UNPACK_MODE.NEW_STRATEGY
    : defaultUnpackMode({ targetId, references }));
  const whereToSave = showWhereToSave({ targetId, references });

  // ---- the chosen source ----
  const strategyOptions = useMemo(() => strategySourceOptions(strategies, targetId), [strategies, targetId]);
  const chosenStrategy = strategyOptions.find((s) => String(s.id) === String(strategyId)) || null;
  const caseGroups = useMemo(() => caseSourceGroups(cases, strategies || []), [cases, strategies]);
  const caseOption = caseGroups.flatMap((g) => g.options).find((o) => o.value === caseValue) || null;
  const caseRow = (cases || []).find((c) => c.id === caseOption?.caseId) || null;
  const isCase = kind === UNPACK_SOURCE_KIND.CASE;

  useEffect(() => {
    setSourceDef(null);
    if (!chosenStrategy || version == null) return undefined;
    let alive = true;
    getConstructedVersionCached(chosenStrategy.id, version)
      .then((d) => { if (alive) setSourceDef(d); })
      .catch(() => { if (alive) setSourceDef(null); }); // the unpack answer says what is wrong
    return () => { alive = false; };
  }, [chosenStrategy, version]);

  // the case itself (its search ranges): "N were optimized" must not follow the ranges option
  const [caseDetail, setCaseDetail] = useState(null);
  const chosenCaseId = isCase ? caseOption?.caseId ?? null : null;
  useEffect(() => {
    setCaseDetail(null);
    if (chosenCaseId == null) return undefined;
    let alive = true;
    getCase(chosenCaseId)
      .then((d) => { if (alive) setCaseDetail(d); })
      .catch(() => {}); // the count is then left out
    return () => { alive = false; };
  }, [chosenCaseId]);

  const chooseStrategy = (id) => {
    setStrategyId(id);
    const s = strategyOptions.find((x) => String(x.id) === String(id));
    setVersion(s?.version ?? null);
    setPrefixInput(null);
    setPrefixSent(null);
  };

  useEffect(() => {
    if (prefixInput === prefixSent) return undefined;
    const t = setTimeout(() => setPrefixSent(prefixInput), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [prefixInput, prefixSent]);

  const source = unpackSourceOf({ kind, strategyId: chosenStrategy?.id, version, caseOption });
  const keptSourceAxes = (result?.axes || []).filter((a) => !a.folded).map((a) => a.source);
  const localPrefixProblem = prefixProblem(prefixInput ?? '', keptSourceAxes);
  const keptSourceAxesRef = useRef([]);
  useEffect(() => { keptSourceAxesRef.current = keptSourceAxes; });
  // another source asks again
  const sourceKey = source ? `${source.key ?? ''}|${source.caseId ?? ''}|${source.strategyKey ?? ''}` : '';
  const [cmwSourceKey, setCmwSourceKey] = useState(sourceKey);
  if (cmwSourceKey !== sourceKey) {
    setCmwSourceKey(sourceKey);
    setCmwChoice(null);
    setCmwTyped('');
    setConfirmChoice(null);
    setNumberChoices({});
  }
  const cmwRequest = unpackChoiceRequest(cmwChoice, cmwTyped);
  const cmwRequestSig = cmwRequest && !unpackValueError(cmwTyped) ? JSON.stringify(cmwRequest) : '';
  const request = useMemo(() => (source && refs !== undefined ? unpackRequestOf({
    draft, saved, source, mode, prefix: prefixSent, foldFixedAxes: fold, caseRanges: isCase && caseRanges,
    channelMinWidth: cmwRequestSig ? JSON.parse(cmwRequestSig) : null,
    channelConfirm: unpackConfirmRequest(confirmChoice),
    indicatorParams: unpackNumbersRequest(numberChoices),
  }) : null), [draft, saved, source?.key, source?.caseId, source?.strategyKey, mode, prefixSent, fold, caseRanges, isCase, refs, cmwRequestSig, confirmChoice, numberChoices]); // eslint-disable-line react-hooks/exhaustive-deps
  const requestSig = request ? JSON.stringify(request) : null;

  // ---- the preview (server unpack, latest wins) ----
  useEffect(() => {
    if (!request) { setResult(null); setResultSig(null); setProblem(null); setProbeTotal(null); return; }
    if (prefixProblem(prefixSent ?? '', keptSourceAxesRef.current)) return; // the field shows why; no request
    const token = seq.current.next();
    abortRef.current?.abort();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    setBusy(true);
    setProbeTotal(null);
    unpackConstructed(request, { signal: ctrl?.signal })
      .then((dto) => {
        if (!seq.current.isCurrent(token)) return;
        setResult(dto);
        setResultSig(requestSig);
        setProblem(null);
      })
      .catch((err) => {
        if (!seq.current.isCurrent(token)) return;
        // F7: the previous answer belongs to another request - only the error is shown
        setResult(null);
        setResultSig(null);
        setProblem({ text: problemText(err, { chosenStrategy, version, caseOption }), reason: err.reason || null,
          path: err.path || null, status: err.status, network: err.status === undefined });
        if (err.status === 404) setListsTick((x) => x + 1);
        // A23: over the limit without folding - would folding fit? (designer §2.4: the hint names the toggle)
        if (err.reason === 'UNPACK_AXES_LIMIT' && request.foldFixedAxes === false) {
          unpackConstructed({ ...request, foldFixedAxes: true })
            .then((d) => { if (seq.current.isCurrent(token)) setProbeTotal(d?.counts || null); })
            .catch(() => {});
        }
      })
      .finally(() => { if (seq.current.isCurrent(token)) setBusy(false); });
  }, [requestSig, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = !!result && resultSig === requestSig && !busy;
  const prefixServerProblem = problem && PREFIX_REASONS.has(problem.reason) ? problem : null;
  const otherProblem = problem && !prefixServerProblem ? problem : null;
  const limitCounts = otherProblem?.reason === 'UNPACK_AXES_LIMIT' ? axesLimitOf(otherProblem.text) : null;
  const shownPrefix = prefixInput ?? result?.prefix ?? '';

  // ---- derived views of the answer ----
  const targetRuleCount = (draft.rules || []).length;
  const mergedRules = result?.definition?.rules || EMPTY;
  const mergedAxes = result?.definition?.axes || EMPTY;
  const added = useMemo(() => (result ? addedRulesOf(result, targetRuleCount) : []), [result, targetRuleCount]);
  const allForCaptions = useMemo(() => [...mergedRules.slice(0, targetRuleCount), ...added], [mergedRules, targetRuleCount, added]);
  const dOpts = useMemo(() => displayOpts(allForCaptions, mergedAxes, EDITOR_MODE, {
    strategyKeys: Object.keys(decidedFields('CHANNEL', decidedNumbers(result?.definition))), // not a condition's own number
  }), [allForCaptions, mergedAxes, result]);
  const capOpts = useMemo(() => levelsCaptionOpts(allForCaptions, mergedAxes), [allForCaptions, mergedAxes]);
  const facts = sourceDef ? sourceFacts(sourceDef) : null;
  const sourceTfs = sourceDef ? runTfsOf(sourceDef.rules) : null;
  const caseSource = result?.source?.kind === 'CASE' || isCase;
  const d1 = tradesPerAxisWarning(result?.counts, { caseSource, caseRanges, caseTrades: result?.source?.caseTrades ?? caseRow?.trades ?? null });
  const warnings = listedUnpackWarnings(result?.warningItems, { d1: !!d1 });
  const hasTfWarning = hasWarningCode(warnings, 'UNPACK_TF_NARROWED');
  const tfText = !hasTfWarning ? narrowedTfText(result?.runTimeFrames) : null;
  const addsShort = added.some((r) => /^Short/.test(r.signalType || ''));
  const becomesPd = !!result?.positionDependent && !usesPosition(draft.rules) && !hasWarningCode(warnings, 'UNPACK_POSITION_DEPENDENT');
  const levelsTwo = (result?.counts?.levelsSpecs ?? 0) >= 2;
  const axisRows = result?.axes || [];
  const axisRowsShown = showAllAxes || axisRows.length <= AXES_COLLAPSE_AT ? axisRows : axisRows.slice(0, AXES_COLLAPSE_AT - 2);
  const refCount = referenceCount(references);
  const nameValue = newName ?? (result
    ? suggestedNewName(result, targetId != null ? saved?.name || draft.name : draft.name, targetRuleCount) : '');
  const caseOptimized = result && isCase
    ? caseOptimizedCount(caseDetail, caseOption?.strategyKey, result.axes.map((a) => a.source)) : null;
  const nameMissing = mode === UNPACK_MODE.NEW_STRATEGY && whereToSave && !nameValue.trim();
  const cmw = result?.channelMinWidth || null;
  const cmwMustChoose = cmw?.state === 'CHOOSE' && !cmwRequestSig;
  const confirm = result?.channelConfirm || null;
  const confirmMustChoose = confirm?.state === 'CHOOSE' && !confirmChoice;
  const intoTarget = numbersIntoTarget(result);
  const canUnpack = fresh && !localPrefixProblem && added.length > 0 && !nameMissing && !cmwMustChoose && !confirmMustChoose;
  const primaryLabel = mode === UNPACK_MODE.NEW_STRATEGY && targetId != null
    ? 'Unpack into a new strategy'
    : (added.length ? `Unpack ${added.length} rule${added.length === 1 ? '' : 's'}` : 'Unpack');

  const doUnpack = () => {
    if (!canUnpack) return;
    // the name field exists only in "Where to save"; otherwise applyUnpack picks the name
    onUnpack({ dto: result, mode, name: mode === UNPACK_MODE.NEW_STRATEGY && whereToSave ? nameValue.trim() || null : null });
  };

  // Focus trap: Tab / Shift+Tab wrap inside the dialog; Enter in a text field never submits
  const onKeyDown = (e) => {
    if (e.key === 'Enter' && e.target?.tagName === 'INPUT' && e.target.type === 'text') { e.preventDefault(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(boxRef.current?.querySelectorAll(FOCUSABLE) || []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const segBtn = (active) => `py-1 px-3 text-sm border ${active ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600' : 'bg-white hover:bg-gray-100 text-gray-700'}`;

  return (
    <div className="watch-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} className="watch-modal watch-modal--wide" role="dialog" aria-modal="true" aria-labelledby="unpack-title"
        onKeyDown={onKeyDown} data-testid="unpack-dialog">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h2 id="unpack-title" className="text-lg font-bold">Unpack into «{targetName}»</h2>
            <p className="text-sm text-gray-600">
              The source&apos;s rules and parameters are copied into this strategy. The source does not change, and nothing is
              saved until you press Save in the editor.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-800" aria-label="Close">✕</button>
        </div>

        {/* 2. Source */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-gray-700">Source</span>
          <div className="inline-flex rounded overflow-hidden" role="group" aria-label="Source kind">
            <button ref={firstRef} type="button" className={`${segBtn(!isCase)} rounded-l`} aria-pressed={!isCase}
              onClick={() => setKind(UNPACK_SOURCE_KIND.STRATEGY)} data-testid="unpack-kind-strategy">Strategy</button>
            <button type="button" className={`${segBtn(isCase)} rounded-r border-l-0`} aria-pressed={isCase}
              onClick={() => setKind(UNPACK_SOURCE_KIND.CASE)} data-testid="unpack-kind-case">Saved case</button>
          </div>
          <InfoTooltip text={TIP.sourceKind} editor align="left" />
        </div>

        {!isCase && (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <select className={`${sel} flex-1 min-w-0`} value={strategyId} onChange={(e) => chooseStrategy(e.target.value)}
              disabled={strategies == null} aria-label="Source strategy" data-testid="unpack-strategy-select">
              <option value="">
                {strategies == null ? 'Loading strategies…' : strategyOptions.length === 0 ? 'No constructed strategies' : 'Choose a strategy'}
              </option>
              {strategyOptions.map((s) => (
                <option key={s.id} value={s.id} disabled={!!s.unreadable} title={s.unreadable || undefined}>
                  {`${s.name}${s.version != null ? ` · v${s.version}` : ''}${s.self ? ' (this strategy — a copy)' : ''}`
                    + `${s.unreadable ? ' — not readable by this server' : ''}`}
                </option>
              ))}
            </select>
            <label className="text-sm text-gray-700 flex items-center gap-1">
              Version
              <select className={sel} value={version ?? ''} onChange={(e) => setVersion(Number(e.target.value))}
                disabled={!chosenStrategy || versionOptions(chosenStrategy.version).length < 2} title={TIP.version}
                data-testid="unpack-version-select">
                {!chosenStrategy && <option value="">—</option>}
                {chosenStrategy && versionOptions(chosenStrategy.version).map((v) => (
                  <option key={v} value={v}>{`v${v}${v === chosenStrategy.version ? ' (current)' : ''}`}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {!isCase && strategies != null && strategyOptions.length === 0 && (
          <p className="mt-2 text-sm text-gray-500">No other constructed strategies yet. Create one first (New / From template).</p>
        )}
        {!isCase && facts && (
          <div className="mt-1 text-xs text-gray-600" data-testid="unpack-source-summary">
            {facts.rules} rule{facts.rules === 1 ? '' : 's'} · {facts.axes} parameter{facts.axes === 1 ? '' : 's'}
            {facts.fixed ? ` (${facts.fixed} fixed)` : ''}{sourceTfs?.length ? ` · runs on ${timeframesList(sourceTfs)}` : ''}
            {facts.hasShort ? ' · has short rules' : ''}{facts.usesLevels ? ' · uses Levels' : ''}{facts.usesChannel ? ' · uses a channel' : ''}
            {usesPosition(sourceDef.rules) && <PositionDependentBadge testId="unpack-source-pd" />}
          </div>
        )}

        {isCase && (
          <div className="mt-2">
            <select className={`${sel} w-full`} value={caseValue} onChange={(e) => { setCaseValue(e.target.value); setPrefixInput(null); setPrefixSent(null); }}
              disabled={cases == null} aria-label="Source case" data-testid="unpack-case-select">
              <option value="">
                {cases == null ? 'Loading cases…' : caseGroups.length === 0 ? 'No optimization cases saved yet' : 'Choose a case'}
              </option>
              {caseGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.options.map((o) => (
                    <option key={o.value} value={o.value} disabled={o.disabled} title={o.title}>{o.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            {cases != null && caseGroups.length === 0 && (
              <p className="mt-2 text-sm text-gray-500">No optimization cases saved yet. Run Optimize and save a case.</p>
            )}
            {caseOption && (
              <div className="mt-1 text-xs text-gray-600" data-testid="unpack-case-summary">
                The case&apos;s best values become the defaults.
                {result && ` ${result.axes.length} parameter${result.axes.length === 1 ? '' : 's'}`}
                {result && (caseOptimized != null ? `, ${caseOptimized} ${caseOptimized === 1 ? 'was' : 'were'} optimized.` : '.')}
              </div>
            )}
          </div>
        )}

        {/* 3. Options */}
        {source && (
          <div className="mt-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm text-gray-700" htmlFor="unpack-prefix">Prefix</label>
              <input id="unpack-prefix" type="text" className="p-1 border rounded text-sm w-28" value={shownPrefix} maxLength={20}
                onChange={(e) => setPrefixInput(e.target.value)} aria-invalid={!!(localPrefixProblem || prefixServerProblem)}
                data-testid="unpack-prefix" />
              <InfoTooltip text={TIP.prefix} editor align="left" />
              {result && fresh && !localPrefixProblem && (
                <span className="text-xs text-gray-500" data-testid="unpack-prefix-note">{prefixNote(result.prefix, result.axes)}</span>
              )}
            </div>
            {(localPrefixProblem || prefixServerProblem) && (
              <div className="text-xs text-red-600" role="alert" data-testid="unpack-prefix-error">
                {localPrefixProblem || prefixServerProblem.text}
                {!localPrefixProblem && constructedErrorHint(prefixServerProblem.text, prefixServerProblem.reason) && (
                  <div className="mt-0.5">{constructedErrorHint(prefixServerProblem.text, prefixServerProblem.reason)}</div>
                )}
              </div>
            )}
            <label className="text-sm text-gray-700 flex items-center gap-2">
              <input type="checkbox" checked={fold} onChange={(e) => setFold(e.target.checked)} data-testid="unpack-fold" />
              Turn fixed parameters into plain numbers
              <InfoTooltip text={TIP.fold} editor align="left" />
            </label>
            {isCase && (
              <label className="text-sm text-gray-700 flex items-center gap-2">
                <input type="checkbox" checked={caseRanges} onChange={(e) => setCaseRanges(e.target.checked)} data-testid="unpack-case-ranges" />
                Use the case&apos;s search ranges instead of its best values
                <InfoTooltip text={TIP.caseRanges} editor align="left" />
              </label>
            )}
          </div>
        )}

        {/* 4. Where to save (Q-U4) */}
        {source && whereToSave && (
          <div className="mt-3 p-3 rounded bg-amber-50 border border-amber-300 text-amber-900 text-sm" data-testid="unpack-where">
            <div className="font-medium">
              v{saved?.version ?? draft.version} of this strategy is used by {refSummary(references)}.
              <button type="button" className={LINK_BTN} onClick={() => setShowRefs((x) => !x)}
                data-testid="unpack-refs-toggle">{showRefs ? 'hide' : 'show which'}</button>
            </div>
            <p className="mt-1">
              Cases and watches stay on v{saved?.version ?? draft.version}.
              {references?.profiles?.length ? ' Profiles follow the strategy to the next version and get the default value of every new parameter.' : ''}
            </p>
            {showRefs && <ReferencesList references={references} testId="unpack-refs" />}
            <div className="mt-2 flex flex-col gap-1">
              <label className="flex flex-wrap items-center gap-2" title={TIP.newStrategy}>
                <input type="radio" name="unpack-mode" checked={mode === UNPACK_MODE.NEW_STRATEGY}
                  onChange={() => setUserMode(UNPACK_MODE.NEW_STRATEGY)} data-testid="unpack-mode-new" />
                Save as a new strategy
                <input type="text" className="p-1 border rounded text-sm flex-1 min-w-[12rem] bg-white" value={nameValue} maxLength={128}
                  onChange={(e) => setNewName(e.target.value)} disabled={mode !== UNPACK_MODE.NEW_STRATEGY}
                  aria-label="Name of the new strategy" title={TIP.newName} data-testid="unpack-new-name" />
              </label>
              <label className="flex items-center gap-2" title={TIP.newVersion(targetName)}>
                <input type="radio" name="unpack-mode" checked={mode === UNPACK_MODE.NEW_VERSION}
                  onChange={() => setUserMode(UNPACK_MODE.NEW_VERSION)} data-testid="unpack-mode-version" />
                Add to «{targetName}» (becomes v{(saved?.version ?? 0) + 1} when you save)
              </label>
            </div>
            {refCount > 0 && nameMissing && <div className="mt-1 text-xs text-red-600">Name the new strategy.</div>}
          </div>
        )}

        {source && !result && busy && <p className="mt-3 text-sm text-gray-500" data-testid="unpack-loading">Building the preview…</p>}

        {/* 5-7. Preview */}
        {result && (
          <div className={`mt-3 ${fresh ? '' : 'opacity-60'}`} data-testid="unpack-preview" aria-busy={busy}>
            {cmw?.state === 'CHOOSE' && (
              <UnpackMinWidthChoice cmw={cmw} targetName={targetName} sourceName={result.source?.name || ''}
                choice={cmwChoice} typed={cmwTyped} onChoice={setCmwChoice} onTyped={setCmwTyped} />
            )}
            {confirm?.state === 'CHOOSE' && (
              <UnpackConfirmChoice confirm={confirm} targetName={targetName} sourceName={result.source?.name || ''}
                choice={confirmChoice} onChoice={setConfirmChoice} />
            )}
            {unpackNumberQuestions(result.indicatorParams, targetName, result.source?.name || '').map((q) => (
              <UnpackNumberChoice key={q.path} question={q} choice={numberChoices[q.path] ?? q.options[0].key}
                onChoice={(c) => setNumberChoices((x) => ({ ...x, [q.path]: c }))} />
            ))}
            <div className="text-sm font-medium text-gray-700">Rules after unpacking</div>
            {targetRuleCount > 0 && (
              <div className="text-sm text-gray-500" data-testid="unpack-target-rules">
                {targetRuleRange(mergedRules.slice(0, targetRuleCount))} of «{targetName}»: unchanged{intoTarget ? `, ${intoTarget} written into the conditions` : ''}
                <button type="button" className={LINK_BTN} onClick={() => setShowTargetRules((x) => !x)}>
                  {showTargetRules ? 'hide' : 'show'}
                </button>
                {showTargetRules && (
                  <ul className="mt-1 pl-4">
                    {mergedRules.slice(0, targetRuleCount).map((r, i) => (
                      <li key={i}>{ruleHead(r)}: {ruleBodyText(r, mergedAxes, dOpts) || '(no conditions)'}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <ul className="mt-1 flex flex-col gap-0.5" data-testid="unpack-added-rules">
              {added.map((r, i) => (
                <li key={i} className="text-sm text-gray-800">
                  <span className="font-semibold text-green-700 mr-1" aria-label="added">+</span>
                  <span className="font-semibold">{ruleHead(r)}</span>: {ruleBodyText(r, mergedAxes, dOpts) || '(no conditions)'}
                  {usesPosition([r]) && <PositionDependentBadge title={TIP.pd} />}
                  <InfoTooltip text={`code: ${ruleCaption(r, evalTf, mergedAxes, capOpts)}`} editor align="right" />
                </li>
              ))}
            </ul>
            {added.length > 0 && (
              <div className="text-xs text-gray-500">
                “+” rules get the note “{unpackedFromText(result.source)}”.
              </div>
            )}
            {levelsTwo && (
              <div className="mt-1 text-xs text-indigo-800" data-testid="unpack-levels-note">
                Several Levels settings now: L1 ({targetHasLevels(draft) ? 'this strategy' : 'the first'}) and L2 (unpacked). The chart shows the zones of L1 only.
                <InfoTooltip text={TIP.levels} editor align="left" />
              </div>
            )}

            <div className="mt-3 text-sm font-medium text-gray-700">Parameters</div>
            {axisRows.length === 0 && result.constraints.length === 0 ? (
              <p className="text-sm text-gray-500">The source has no parameters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="text-sm" data-testid="unpack-axes">
                  <thead>
                    <tr className="text-xs text-gray-600 text-left">
                      <th className="p-1">Source</th><th className="p-1" /><th className="p-1">In this strategy</th>
                      <th className="p-1">Value / grid</th><th className="p-1">What happens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {axisRowsShown.map((a) => (
                      <tr key={a.source} data-folded={a.folded ? 'true' : undefined}>
                        <td className="p-1 font-mono">{a.source}</td>
                        <td className="p-1 text-gray-500">→</td>
                        <td className="p-1 font-mono">{a.folded ? axisValueText({ value: a.value }) : a.name}</td>
                        <td className="p-1">{a.folded ? (caseSource ? 'fixed (best)' : 'fixed') : axisValueText(a)}</td>
                        <td className="p-1 text-gray-600">{axisRowWhat(a, { caseSource, caseRanges })}</td>
                      </tr>
                    ))}
                    {axisRowsShown.length < axisRows.length && (
                      <tr><td colSpan={5} className="p-1 text-xs text-gray-500">
                        … {axisRows.length - axisRowsShown.length} more
                        <button type="button" className={LINK_BTN} onClick={() => setShowAllAxes(true)}>show all</button>
                      </td></tr>
                    )}
                    {result.constraints.map((c) => (
                      <tr key={c.source}>
                        <td className="p-1 text-gray-600" colSpan={2}>Constraint {c.source}</td>
                        <td className={c.folded ? 'p-1 text-gray-600' : 'p-1 font-mono'} colSpan={3}>
                          {c.folded ? '→ dropped: both of its parameters are numbers now' : `→ ${c.label}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-2 text-sm text-gray-700" data-testid="unpack-counts">
              {countsLine({ ...result.counts, maxAxes: result.counts.maxAxes ?? meta?.maxAxes, maxRules: result.counts.maxRules ?? meta?.maxRules })}
              {(cmw?.state === 'FROM_SOURCE' || cmw?.state === 'SAME') && unpackSideText(cmw.source) && (
                <span data-testid="unpack-cmw-from-source">{` · Min channel width ${unpackSideText(cmw.source)}, from the source`}</span>
              )}
              <span data-testid="unpack-numbers-from-source">{unpackNumbersFromSource(result.indicatorParams)}</span>
              {/* F7: "right" (the bubble opens leftwards) - the line ends near the box edge; "left" overflowed it by 60-90 px at 900 px */}
              <InfoTooltip text={TIP.counts} editor align="right" />
            </div>

            {(d1 || tfText || addsShort || becomesPd || warnings.length > 0) && (
              <div className="mt-2 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm flex flex-col gap-1"
                role="status" data-testid="unpack-warnings">
                {d1 && <div data-testid="unpack-d1-warning">⚠ {d1}</div>}
                {tfText && <div>⚠ {tfText}</div>}
                {addsShort && <div>⚠ The source has short rules (Sell short / Cover). They run only when the backtest is not long-only.</div>}
                {becomesPd && <div>⚠ An unpacked rule reads the open trade: the whole strategy becomes position dependent (LONG only).</div>}
                {warnings.map((w, i) => <WarningLine key={i} entry={w} testId="unpack-warning" />)}
              </div>
            )}
          </div>
        )}

        {otherProblem && (
          <div className="form-error mt-3" role="alert" data-testid="unpack-error" data-reason={otherProblem.reason || undefined}>
            {otherProblem.text}
            {constructedErrorHint(otherProblem.text, otherProblem.reason) && (
              <div className="mt-1 text-xs font-normal" data-testid="unpack-error-hint">
                {constructedErrorHint(otherProblem.text, otherProblem.reason)}
              </div>
            )}
            {otherProblem.reason === 'UNPACK_AXES_LIMIT' && limitCounts && (
              <div className="mt-1 text-xs font-normal" data-testid="unpack-limit-counts">{axesLimitLine(limitCounts)}</div>
            )}
            {otherProblem.reason === 'UNPACK_AXES_LIMIT' && probeTotal && probeTotal.totalAxes != null && probeTotal.totalAxes <= probeTotal.maxAxes && (
              <div className="mt-1 text-xs font-normal" data-testid="unpack-fold-fix">
                With “Turn fixed parameters into plain numbers” ticked: {probeTotal.targetAxes} + {probeTotal.addedAxes} = {probeTotal.totalAxes} of {probeTotal.maxAxes}.
              </div>
            )}
            {otherProblem.network && (
              <button type="button" className={`mt-1 ${LINK_BTN} text-red-700`} onClick={() => setRetry((x) => x + 1)}>Try again</button>
            )}
          </div>
        )}
        {listError && <div className="form-error mt-3" role="alert">Loading the sources failed: {listError}</div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="py-2 px-4 border rounded text-gray-700 hover:bg-gray-100">Cancel</button>
          <button type="button" onClick={doUnpack} disabled={!canUnpack} title={cmwMustChoose ? 'Choose Min channel width first' : confirmMustChoose ? 'Choose Confirm bars and Confirm width first' : TIP.primary}
            className="py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400" data-testid="unpack-apply">
            {busy && source ? 'Building…' : primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** `R1–R3` / `R1` of the target's rules (new rules as `R(new)`). */
/**
 * "Min channel width differs" (designer_channel_min_width_v1 §7): a radio per side, nothing preselected; a side that
 * cannot be one number (an older strategy with several) is replaced by "one number for all: [  ] %".
 */
function UnpackMinWidthChoice({ cmw, targetName, sourceName, choice, typed, onChoice, onTyped }) {
  const err = choice === 'VALUE' ? unpackValueError(typed) : '';
  const sides = [
    { key: 'TARGET', side: cmw.target, name: targetName, effect: 'the added rules will read other channels' },
    { key: 'SOURCE', side: cmw.source, name: sourceName, effect: 'your existing rules will read other channels' },
  ];
  const needValue = sides.some((x) => !unpackSideChoosable(x.side));
  return (
    <fieldset className="mb-3 p-2 border rounded border-indigo-300 bg-indigo-50 text-sm text-indigo-900" data-testid="unpack-cmw">
      <legend className="px-1 font-medium">Min channel width differs</legend>
      {sides.filter((x) => unpackSideChoosable(x.side)).map((x) => (
        <label key={x.key} className="flex items-start gap-2">
          <input type="radio" name="unpack-cmw" checked={choice === x.key} onChange={() => onChoice(x.key)}
            data-testid={`unpack-cmw-${x.key.toLowerCase()}`} />
          <span>{unpackSideText(x.side)}, as in «{x.name}»: {x.effect}</span>
        </label>
      ))}
      {needValue && (
        <label className="flex flex-wrap items-center gap-2">
          <input type="radio" name="unpack-cmw" checked={choice === 'VALUE'} onChange={() => onChoice('VALUE')}
            data-testid="unpack-cmw-value-choice" />
          <span>one number for all:</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <input type="text" inputMode="decimal" className={`p-1 border rounded text-sm w-20 bg-white ${err ? 'border-red-600' : ''}`}
              value={typed} onChange={(e) => { onTyped(e.target.value); onChoice('VALUE'); }}
              aria-label="Min channel width for all rules" aria-invalid={err ? 'true' : undefined} data-testid="unpack-cmw-value" />
            %
          </span>
          {sides.filter((x) => !unpackSideChoosable(x.side) && unpackSideText(x.side)).map((x) => (
            <span key={x.key} className="text-xs text-indigo-800">({unpackSideText(x.side)} of «{x.name}»)</span>
          ))}
        </label>
      )}
      {err && <div className="text-xs text-red-600" data-testid="unpack-cmw-error">{err}</div>}
    </fieldset>
  );
}

/** "Coverage differs": both numbers are kept unless the user takes one for all rules. */
export function UnpackNumberChoice({ question: { path, name, note, options }, choice, onChoice }) {
  return (
    <fieldset className="mb-3 p-2 border rounded border-indigo-300 bg-indigo-50 text-sm text-indigo-900" data-testid={`unpack-number-${path}`}>
      <legend className="px-1 font-medium">{name} differs</legend>
      {note && <p className="text-xs">{note}</p>}
      {options.map((o) => (
        <label key={o.key} className="flex items-start gap-2">
          <input type="radio" name={`unpack-number-${path}`} checked={choice === o.key} onChange={() => onChoice(o.key)}
            data-testid={`unpack-number-${path}-${o.key.toLowerCase()}`} />
          <span>{o.text}{o.hint && <span className="block text-xs">{o.hint}</span>}</span>
        </label>
      ))}
    </fieldset>
  );
}

function UnpackConfirmChoice({ confirm, targetName, sourceName, choice, onChoice }) {
  const sides = [
    { key: 'TARGET', pair: confirm.target, name: targetName, effect: 'the added rules will read other channels' },
    { key: 'SOURCE', pair: confirm.source, name: sourceName, effect: 'your existing rules will read other channels' },
  ];
  return (
    <fieldset className="mb-3 p-2 border rounded border-indigo-300 bg-indigo-50 text-sm text-indigo-900" data-testid="unpack-confirm">
      <legend className="px-1 font-medium">Confirm bars and Confirm width differ</legend>
      {sides.map((x) => (
        <label key={x.key} className="flex items-start gap-2">
          <input type="radio" name="unpack-confirm" checked={choice === x.key} onChange={() => onChoice(x.key)}
            data-testid={`unpack-confirm-${x.key.toLowerCase()}`} />
          <span>{confirmText(x.pair)}, as in «{x.name}»: {x.effect}</span>
        </label>
      ))}
    </fieldset>
  );
}

function targetRuleRange(rules) {
  const ids = rules.map((r) => (r.id != null ? `R${r.id}` : 'R(new)'));
  if (ids.length <= 1) return ids[0] || '';
  return `${ids[0]}–${ids[ids.length - 1]}`;
}

function targetHasLevels(draft) {
  return /"LEVEL_EVENT"|"kind":"LEVEL"|STICKY_SINCE_ENTRY/.test(JSON.stringify(draft.rules || []));
}

/** "5 saved cases, 5 watches and 1 parameter profile". */
function refSummary(r) {
  if (!r) return 'other items';
  const parts = [];
  const p = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  if (r.cases.length) parts.push(p(r.cases.length, 'saved case', 'saved cases'));
  if (r.watches.length) parts.push(p(r.watches.length, 'watch', 'watches'));
  if (r.profiles.length) parts.push(p(r.profiles.length, 'parameter profile', 'parameter profiles'));
  if (parts.length <= 1) return parts[0] || 'nothing';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** The dialog's text of a failed unpack (designer §5); the server's plain message otherwise. */
function problemText(err, { chosenStrategy, version, caseOption }) {
  const what = chosenStrategy ? `«${chosenStrategy.name}»` : caseOption ? `case #${caseOption.caseId}` : 'The source';
  if (err.status === 409 && (err.code === UNREADABLE_CODE || err.body?.error === UNREADABLE_CODE)) {
    return `${chosenStrategy && version != null ? `v${version} of ${what}` : what} was saved by a newer server and can't be read here.`;
  }
  if (err.status === 404) return `${what} no longer exists.`;
  return describeApiError(err);
}
