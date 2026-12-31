// src/components/universeScreener/StrategyConditionRow.jsx
//
// Constructor stage 4d: the STRATEGY condition row of the filter editor (screener logs/agents/
// designer_constructor_stage4d_v1.md §2, architect_constructor_stage4d_v2.md §1.1 / §2.3 / §7.3).
// Three lines in the common RowShell frame:
//   1. strategy + version (+ PD badge, status badge / "Use vN"), the facts line
//   2. parameter values: Strategy defaults | Saved case (case select, facts, warnings), the read-only
//      value list (D-S1: no per-value editing)
//   3. timeframe, state on the basis bar (+ k bars / rule), run from (follows the filter start until
//      edited, D-S2)
// Values come from the server (`POST /strategy-condition`, pure): defaults of the version or a case's
// point; the row never computes them. The version's definition (cached, also for a deleted strategy)
// gives the facts line and the rule texts when the draft endpoint is not there.
import TimeframeSelect from '../common/TimeframeSelect';
import { featureLimit, timeframeCodes, timeframeLabel, timeframesList, timeframesText } from '../../api/timeframes';
import { firstRunCause, runTimeframesOf, screenerTimeframes } from '../../utils/whereCanRun';
import { useEffect, useMemo, useState } from 'react';
import { buildStrategyCondition, parseStrategyKey, strategyKeyOf, STRATEGY_STATUS, getStrategyMeta } from '../../api/screenerApi';
import { getConstructedVersionCached } from '../../api/constructedApi';
import { listCases } from '../../api/strategyApi';
import { describeApiError } from '../../api/httpClient';
import { usesPosition } from '../strategyConstructor/constructedFormat';
import { sourceFacts, versionOptions } from '../strategyConstructor/unpackFormat';
import PositionDependentBadge from '../strategyConstructor/PositionDependentBadge';
import { displayOpts, ruleBodyText, ruleHead, EDITOR_MODE, screenerConditionText } from '../../utils/displayLabels';
import InfoTooltip from '../common/InfoTooltip';
import FieldLabel from '../common/FieldLabel';
import WarningLine from '../common/WarningLine';
import { RowShell } from './ConditionRows';
import { conditionCaption } from './conditionFormat';
import {
  STRATEGY_TEXTS, strategyStateOptions, pinnedStatusOf, smaCoverageText, strategyVersionText, strategyCaseOptions, smaPreparationText,
  strategyParamRows,
} from './strategyConditionFormat';
import { flagText } from '../strategyConstructor/indicatorParams';

const sel = 'p-1 border rounded text-sm bg-white';
const LINK_BTN = 'ml-1 text-xs text-blue-700 underline hover:text-blue-900 disabled:text-gray-400';
const segBtn = (active) => `py-1 px-3 text-sm border ${active ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600' : 'bg-white hover:bg-gray-100 text-gray-700'} disabled:text-gray-400 disabled:hover:bg-white`;

// ---- per-page caches (immutable answers: a version's info; the cases list is reloaded on demand) ----

/** 400 reasons of a draft whose timeframe the version cannot run on (the other TF may work). */
const TF_REASONS = new Set(['TF_NOT_ALLOWED', 'CHANNEL_RUN_TF', 'POSITION_RUN_TF', 'RUN_TF_SCREENER']);

/**
 * The draft at `req.tf`. Without a tf the server picks it (B11: the case's TF when the version runs on
 * it, else the version's first run TF) and nothing is retried. With a tf the version can't run on (a
 * WEEK-only version on a DAY row), the 400 is retried on the screener's other timeframes - a fallback.
 * → `{d, tf}`.
 */
const draftAnyTf = async (req) => {
  if (!req.tf) {
    const d = await buildStrategyCondition(req);
    return { d, tf: d?.condition?.tf || null };
  }
  const { tf } = req;
  try {
    return { d: await buildStrategyCondition({ ...req, tf }), tf };
  } catch (err) {
    if (err.status !== 400 || !TF_REASONS.has(err.reason)) throw err;
    let last = err;
    for (const other of screenerTimeframes().filter((t) => t !== tf)) {
      try {
        return { d: await buildStrategyCondition({ ...req, tf: other }), tf: other };
      } catch (e) {
        if (e.status !== 400 || !TF_REASONS.has(e.reason)) throw e;
        last = e;
      }
    }
    throw last;
  }
};

const infoCache = new Map();
/**
 * The version info of a key (the draft endpoint with the key alone: rules, TFs, coverage, and
 * `params[].value` = the defaults, since no case / carried values are given).
 */
const versionInfo = (key) => {
  if (!infoCache.has(key)) {
    infoCache.set(key, draftAnyTf({ key }).then((x) => x.d).catch((err) => {
      infoCache.delete(key);
      throw err;
    }));
  }
  return infoCache.get(key);
};

let casesPromise = null;
const loadCases = (force = false) => {
  if (force || !casesPromise) {
    casesPromise = listCases().then((l) => (Array.isArray(l) ? l : [])).catch((err) => {
      casesPromise = null;
      throw err;
    });
  }
  return casesPromise;
};

const fmtDay = (d) => (typeof d === 'string' && d.length >= 10 ? d.substring(0, 10) : (d || '?'));
const plural = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const fmtValue = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(Number(v.toFixed(6))).replace('-', '−') : '—');



/**
 * @param {Object} props
 * @param {Object} props.condition editor STRATEGY condition `{type, tf, strategy, pinStatus?}`
 * @param {(c: Object) => void} props.onChange
 * @param {string} props.filterStart the filter's "Channel window start" (default run-from date)
 * @param {Array|null} props.strategies live constructed summaries (null while loading)
 * @param {string|null} props.strategiesError
 * @param {() => void} props.onReloadStrategies
 * @param {string} props.today exchange today (date input max)
 * Shell props: index, count, disabled, errors, serverError, onRemove, onMove.
 */
export default function StrategyConditionRow({
  condition, onChange, filterStart, strategies, strategiesError = null, onReloadStrategies, today, smaPrep = null, smaPrepFinished = false, ...shell
}) {
  const s = condition.strategy || {};
  const key = s.key || null;
  const parsed = parseStrategyKey(key);
  const [info, setInfo] = useState(null);          // normalized draft (version info) of `key`
  const [infoError, setInfoError] = useState(null); // {text, status}
  const [def, setDef] = useState(null);            // the version's definition (facts, rules)
  const [cases, setCases] = useState(null);
  const [casesError, setCasesError] = useState(null);
  const [caseMode, setCaseMode] = useState(() => !!s.source);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [statusLine, setStatusLine] = useState(null);
  const [caseWarnings, setCaseWarnings] = useState([]);
  const [showValues, setShowValues] = useState(false);
  const [coverageRefreshing, setCoverageRefreshing] = useState(false);
  const disabled = shell.disabled || busy;

  // version info + definition of the pinned key
  useEffect(() => {
    setInfo(null);
    setInfoError(null);
    setDef(null);
    if (!key) return undefined;
    let alive = true;
    versionInfo(key)
      .then((d) => { if (alive) setInfo(d.strategy); })
      .catch((err) => { if (alive) setInfoError({ text: describeApiError(err), status: err.status, code: err.code }); });
    const k = parseStrategyKey(key);
    if (k) {
      getConstructedVersionCached(k.id, k.version)
        .then((d) => { if (alive) setDef(d); })
        .catch(() => {}); // the info (or its error) says enough
    }
    return () => { alive = false; };
  }, [key]);

  // F10: the SMA preparation finished on this page - the cached coverage is stale, read it again
  useEffect(() => {
    if (!smaPrepFinished || !key) return undefined;
    let alive = true;
    infoCache.delete(key);
    setCoverageRefreshing(true);
    versionInfo(key)
      .then((d) => { if (alive) setInfo(d.strategy); })
      .catch(() => {}) // the old info stays; its coverage line is hidden below until a reload
      .finally(() => { if (alive) setCoverageRefreshing(false); });
    return () => { alive = false; };
  }, [smaPrepFinished, key]);

  // cases of the strategy (for the segment and the case select)
  useEffect(() => {
    if (!parsed) return undefined;
    let alive = true;
    loadCases()
      .then((l) => { if (alive) { setCases(l); setCasesError(null); } })
      .catch((err) => { if (alive) { setCases([]); setCasesError(describeApiError(err)); } });
    return () => { alive = false; };
  }, [parsed?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = (strategies || []).find((x) => x.id === parsed?.id) || null;
  const deletedPin = !!parsed && strategies != null && !live;
  const caseOptions = useMemo(() => (parsed ? strategyCaseOptions(cases, parsed.id) : []), [cases, parsed?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const caseRow = caseOptions.find((o) => o.caseId === s.source?.caseId)?.row || null;

  // the version's rules `{label, signalType, head, body}`: the definition's (with the plain body),
  // else the server's list (its displayLabel is the head `R1 Buy`, no body)
  const rules = useMemo(() => {
    if (def?.rules?.length) {
      const opts = displayOpts(def.rules, def.axes, EDITOR_MODE);
      return def.rules.map((r) => ({
        label: `R${r.id}`, signalType: r.signalType, head: ruleHead(r), body: ruleBodyText(r, def.axes, opts),
      }));
    }
    return (info?.rules || []).map((r) => ({
      label: r.label, signalType: r.signalType, head: r.displayLabel || ruleHead({ id: r.label.replace(/^R/, ''), signalType: r.signalType }), body: null,
    }));
  }, [info, def]);
  const runTfs = info?.runTimeFrames?.length ? info.runTimeFrames : (def ? runTimeframesOf(def.rules) : null);
  const facts = def ? sourceFacts(def) : null;
  const paramCount = info?.params?.length ?? facts?.axes ?? null;
  const pd = info?.positionDependent || (def ? usesPosition(def.rules) : false);
  const nameV = `«${s.name || live?.name || 'strategy'}» ${strategyVersionText(key)}`.trim();
  const pin = pinnedStatusOf(condition, 0, condition.pinStatus ? [{ ...condition.pinStatus, condition: 0 }] : [], info);
  const unreadable = infoError?.status === 409;

  const set = (patch) => onChange({ ...condition, ...patch });
  const setStrategy = (patch) => onChange({ ...condition, strategy: { ...s, ...patch } });

  /** The anchor after the values stop coming from a case: the case start goes back to "follows the filter start". */
  const anchorWithoutCase = () => (s.source && s.anchor === s.source.startDate ? null : s.anchor);

  /** Pins `nextKey` with its default values (or carries the current values, "Use vN"). */
  const applyKey = async (nextKey, { carry = false, name = null } = {}) => {
    setActionError(null);
    setStatusLine(null);
    setCaseWarnings([]);
    setBusy(true);
    try {
      const { d, tf } = await draftAnyTf({ key: nextKey, tf: condition.tf, state: s.state, carryValues: carry ? s.values : null });
      const got = d?.condition?.strategy || {};
      const ruleLabels = (d?.strategy?.rules || []).map((r) => r.label);
      if (tf !== condition.tf) setStatusLine(`${strategyVersionText(nextKey)} can't run on ${timeframeLabel(condition.tf)}: the timeframe is set to ${timeframeLabel(tf)}.`);
      onChange({
        ...condition,
        tf,
        pinStatus: null,
        strategy: {
          ...s,
          key: nextKey,
          name: d?.strategy?.name || got.name || name || s.name,
          values: got.values || {},
          rule: s.rule && ruleLabels.length && !ruleLabels.includes(s.rule) ? null : s.rule,
          source: carry ? s.source : null,
          anchor: carry ? s.anchor : anchorWithoutCase(),
        },
      });
      if (!carry) setCaseMode(false);
      if (carry && tf === condition.tf) setStatusLine(`Switched to ${strategyVersionText(nextKey)}; the values that still exist were kept. Save the filter to keep it.`);
    } catch (err) {
      // the pin still changes (the server checks it on Save / Preview); values = the server's defaults then
      onChange({
        ...condition,
        pinStatus: null,
        strategy: { ...s, key: nextKey, name: name || s.name, values: carry ? s.values : {}, source: carry ? s.source : null, anchor: carry ? s.anchor : anchorWithoutCase() },
      });
      setActionError(`Could not load ${strategyVersionText(nextKey)}: ${describeApiError(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const chooseStrategy = (id) => {
    const x = (strategies || []).find((y) => String(y.id) === String(id));
    if (!x || x.version == null) return;
    applyKey(strategyKeyOf(x.id, x.version), { name: x.name });
  };

  const chooseVersion = (v) => {
    if (!parsed) return;
    applyKey(strategyKeyOf(parsed.id, Number(v)), { name: live?.name || s.name });
  };

  const chooseCase = async (caseId) => {
    if (!caseId) return;
    setActionError(null);
    setStatusLine(null);
    setBusy(true);
    try {
      const { d, tf } = await draftAnyTf({ caseId, tf: condition.tf, state: s.state });
      const got = d?.condition?.strategy || {};
      const nextKey = got.key || key;
      const ruleLabels = (d?.strategy?.rules || []).map((r) => r.label);
      onChange({
        ...condition,
        tf,
        pinStatus: null,
        strategy: {
          ...s,
          key: nextKey,
          name: d?.strategy?.name || got.name || s.name,
          values: got.values || {},
          anchor: got.anchor || d?.source?.startDate || s.anchor,
          source: got.source || (d?.source ? {
            caseId: d.source.caseId, caseName: d.source.caseName, ticker: d.source.ticker, startDate: d.source.startDate, endDate: d.source.endDate,
            ...(d.source.tradeStart ? { tradeStart: d.source.tradeStart } : {}),
          } : null),
          rule: s.rule && ruleLabels.length && !ruleLabels.includes(s.rule) ? null : s.rule,
        },
      });
      setCaseWarnings(d?.warningItems || []);
      const lines = [];
      if (nextKey !== key) lines.push(`Version set to ${strategyVersionText(nextKey)}: the case was optimized on ${strategyVersionText(nextKey)}.`);
      const start = got.anchor || d?.source?.startDate;
      if (start) lines.push(`Run from set to ${start}, the case's start.`);
      setStatusLine(lines.join(' ') || null);
    } catch (err) {
      setActionError(err.status === 400 && err.reason === 'STRATEGY_SOURCE' && err.message
        ? err.message
        : `Could not use case #${caseId}: ${describeApiError(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const chooseDefaults = () => {
    setCaseMode(false);
    setCaseWarnings([]);
    if (s.source && key) applyKey(key);
  };

  // the screener's own limits first, then the version's: its first cause, or the server's list of its timeframes
  const tfOptions = timeframeCodes().map((code) => {
    const limit = featureLimit('SCREENER', code);
    if (limit || !runTfs || runTfs.includes(code)) return { code, limit };
    const cause = def ? firstRunCause(def.rules, code) : null;
    return { code, limit: { reason: cause ? cause.text : `${nameV} does not run on it`, advice: '' } };
  });

  // ---- row checks that need the version (the server repeats them) ----
  const versionErrors = [];
  if (key && runTfs && !runTfs.includes(condition.tf)) {
    const can = runTfs.filter((t) => screenerTimeframes().includes(t));
    versionErrors.push(`${nameV} does not run on ${timeframeLabel(condition.tf)}. Choose ${timeframesText(can, 'or') || 'another strategy'}.`);
  }
  if (key && s.state === 'RULE' && s.rule && rules.length && !rules.some((r) => r.label === s.rule)) {
    versionErrors.push(`pick a rule of ${nameV}: ${s.rule} is not one of its rules`);
  }
  const errors = [...new Set([...(shell.errors || []), ...versionErrors])];

  const states = strategyStateOptions();
  const stateOpt = states.find((o) => o.value === s.state);
  const limits = getStrategyMeta().limits;
  const ruleSignalType = (label) => rules.find((r) => r.label === label)?.signalType || null;
  const followsStart = !s.anchor;
  const isCaseStart = !!s.source && s.anchor === s.source.startDate;
  // A1: the preparation started on save replaces the stored-coverage line while it concerns this condition
  const prepLine = key ? smaPreparationText(smaPrep || info?.smaPreparation || null, info?.smaLengths || null) : null;
  const coverage = prepLine || coverageRefreshing ? null : smaCoverageText(info);
  const noCases = cases != null && caseOptions.length === 0;
  const versions = live ? versionOptions(live.version) : (parsed ? [parsed.version] : []);
  const paramRows = strategyParamRows(info?.params, s.values, def);

  let badge = null;
  if (unreadable) {
    badge = <span className="ml-1 text-xs text-amber-800" title="This version was saved by a newer server; runs of this filter fail until the server is updated." data-testid="strategy-unreadable">{strategyVersionText(key)} can&apos;t be read here</span>;
  } else if (pin?.status === STRATEGY_STATUS.NEWER && pin.currentVersion != null && parsed) {
    badge = (
      <button type="button" className="ml-1 py-0.5 px-2 text-xs border border-blue-600 text-blue-600 rounded hover:bg-blue-50 disabled:border-gray-300 disabled:text-gray-400"
        disabled={disabled} onClick={() => applyKey(strategyKeyOf(parsed.id, pin.currentVersion), { carry: true })}
        title={`${nameV.replace(/ v\d+$/, '')} has v${pin.currentVersion}. This condition stays on ${strategyVersionText(key)} until you switch. Switching keeps the values that still exist and takes v${pin.currentVersion}'s defaults for the rest; you save the filter as usual.`}
        data-testid="strategy-use-newer">
        v{pin.currentVersion} available · Use v{pin.currentVersion}
      </button>
    );
  } else if (pin?.status === STRATEGY_STATUS.NEWER_UNREADABLE && pin.currentVersion != null) {
    badge = <span className="ml-1 text-xs text-amber-800" title={`v${pin.currentVersion} was saved by a newer server. This condition keeps running on ${strategyVersionText(key)}.`}>v{pin.currentVersion} can&apos;t be read here</span>;
  } else if (pin?.status === STRATEGY_STATUS.DELETED || deletedPin) {
    badge = (
      <span className="ml-1 px-1.5 rounded text-xs bg-gray-100 text-gray-600 border" data-testid="strategy-deleted"
        title={`The strategy was deleted in the Constructor. This condition keeps running on ${strategyVersionText(key)} with its stored values.`}>
        strategy deleted
      </span>
    );
  } else if (pin?.status === STRATEGY_STATUS.MISSING) {
    badge = <span className="ml-1 text-xs text-amber-800" title="The pinned version is not on this server.">strategy not found</span>;
  }

  return (
    <RowShell {...shell} errors={errors}
      caption={screenerConditionText(condition, { ruleSignalType })}
      codeCaption={conditionCaption(condition)}
      testId="strategy-condition"
      heading={{ text: 'Strategy', tooltip: STRATEGY_TEXTS.heading, className: 'text-emerald-700' }}
      help={STRATEGY_TEXTS.help}>
      {/* line 1: strategy + version */}
      <div className="w-full flex flex-col gap-1 min-w-0" data-testid="strategy-line-source">
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2 min-w-0">
          <FieldLabel label="Strategy" tooltip={STRATEGY_TEXTS.strategy} className="flex-1 min-w-[12rem]">
            <select className={`${sel} w-full min-w-0`} value={parsed ? String(parsed.id) : ''} disabled={disabled || strategies == null || (strategies.length === 0 && !parsed)}
              onChange={(e) => chooseStrategy(e.target.value)} aria-label="strategy" data-testid="strategy-select"
              title={s.name || undefined}>
              <option value="">
                {strategies == null ? 'Loading strategies…' : strategies.length === 0 ? 'No constructed strategies' : 'Choose a strategy'}
              </option>
              {(strategies || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map((x) => (
                <option key={x.id} value={x.id} disabled={!!x.unreadable} title={x.unreadable || undefined}>
                  {`${x.name}${x.version != null ? ` · v${x.version}` : ''}${x.unreadable ? ' — not readable by this server' : ''}`}
                </option>
              ))}
              {parsed && strategies != null && !live && <option value={String(parsed.id)} disabled>{`${s.name || `#${parsed.id}`} (deleted)`}</option>}
            </select>
          </FieldLabel>
          <FieldLabel label="Version" tooltip={STRATEGY_TEXTS.version}>
            <span className="inline-flex items-center">
              <select className={sel} value={parsed ? String(parsed.version) : ''} disabled={disabled || versions.length < 2}
                onChange={(e) => chooseVersion(e.target.value)} aria-label="version" data-testid="strategy-version">
                {!parsed && <option value="">—</option>}
                {versions.map((v) => (
                  <option key={v} value={v}>{`v${v}${live && v === live.version ? ' (current)' : ''}`}</option>
                ))}
              </select>
              {pd && <PositionDependentBadge testId="strategy-pd" />}
              {badge}
            </span>
          </FieldLabel>
        </div>
        {strategies != null && strategies.length === 0 && !parsed && (
          <p className="text-xs text-gray-600">Build one in the Strategy Constructor first.</p>
        )}
        {strategiesError && (
          <div className="form-error text-xs" role="alert">
            Could not load the strategies: {strategiesError}
            <button type="button" className={LINK_BTN} onClick={onReloadStrategies}>Try again</button>
          </div>
        )}
        {key && (
          <div className="text-xs text-gray-600" data-testid="strategy-facts">
            {facts || info ? (
              <>
                {plural(facts?.rules ?? rules.length, 'rule')}
                {paramCount != null ? ` · ${plural(paramCount, 'parameter')}` : ''}
                {runTfs?.length ? ` · runs on ${timeframesList(runTfs)}` : ''}
                {facts?.hasShort ? ' · has short rules' : ''}{facts?.usesLevels ? ' · uses Levels' : ''}{facts?.usesChannel ? ' · uses a channel' : ''}
              </>
            ) : infoError ? <span className="text-amber-800">{infoError.text}</span> : `Loading ${strategyVersionText(key)}…`}
          </div>
        )}
      </div>

      {/* line 2: parameter values */}
      {key && (
        <div className="w-full flex flex-col gap-1 min-w-0" data-testid="strategy-line-values">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-gray-500">
              Parameter values
              <InfoTooltip text={STRATEGY_TEXTS.values} editor align="left" />
            </span>
            <div className="inline-flex rounded overflow-hidden" role="group" aria-label="Parameter values from">
              <button type="button" className={`${segBtn(!caseMode)} rounded-l`} aria-pressed={!caseMode} disabled={disabled}
                onClick={chooseDefaults} data-testid="strategy-values-defaults">Strategy defaults</button>
              <button type="button" className={`${segBtn(caseMode)} rounded-r border-l-0`} aria-pressed={caseMode}
                disabled={disabled || noCases} onClick={() => setCaseMode(true)}
                title={noCases ? `No optimization cases of ${nameV.replace(/ v\d+$/, '')} saved yet.` : undefined}
                data-testid="strategy-values-case">Saved case</button>
            </div>
            {paramRows.length > 0 && (
              <button type="button" className="text-xs text-gray-600 hover:text-gray-900" onClick={() => setShowValues((v) => !v)}
                aria-expanded={showValues} data-testid="strategy-values-toggle">
                {plural(paramRows.length, 'value')} · {showValues ? '▾ hide' : '▸ show'}
              </button>
            )}
          </div>
          {caseMode && (
            <select className={`${sel} w-full min-w-0`} value={s.source?.caseId != null ? String(s.source.caseId) : ''}
              disabled={disabled || cases == null} onChange={(e) => chooseCase(e.target.value)} aria-label="saved case" data-testid="strategy-case-select">
              <option value="">{cases == null ? 'Loading cases…' : 'Choose a case'}</option>
              {caseOptions.map((o) => <option key={o.value} value={o.value} disabled={o.disabled} title={o.title}>{o.label}</option>)}
              {s.source?.caseId != null && !caseOptions.some((o) => o.caseId === s.source.caseId) && cases != null && (
                <option value={String(s.source.caseId)} disabled>{`#${s.source.caseId} (deleted)`}</option>
              )}
            </select>
          )}
          {casesError && caseMode && <div className="text-xs text-red-600">Could not load the cases: {casesError}</div>}
          {s.source?.caseId != null && (
            <div className="text-xs text-gray-600" data-testid="strategy-case-facts">
              {cases != null && !caseRow && (condition.pinStatus?.caseDeleted || !caseOptions.some((o) => o.caseId === s.source.caseId))
                ? `Case #${s.source.caseId} was deleted; the values stored in the filter are used.`
                : `Fitted on ${s.source.ticker || '?'} (${[timeframeLabel(caseRow?.timeframe), `${fmtDay(s.source.startDate)}…${fmtDay(s.source.endDate)}`, caseRow?.trades != null ? plural(caseRow.trades, 'trade') : null].filter(Boolean).join(', ')}).`}
              {isCaseStart && ' The run-from date is the case\'s start.'}
            </div>
          )}
          {caseWarnings.map((w, i) => (
            <WarningLine key={`${w.code || 'w'}-${i}`} entry={w} className="text-xs text-amber-800" testId="strategy-case-warning" />
          ))}
          {showValues && paramRows.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 font-mono text-xs text-gray-700" data-testid="strategy-values">
              {paramRows.map((p) => {
                const differs = p.def != null && Number(p.value) !== Number(p.def);
                return (
                  <div key={p.name} className={differs ? 'font-bold' : ''} title={differs ? `default ${flagText(p.name, p.def) ?? fmtValue(p.def)}` : undefined}>
                    {p.label}
                    {p.tooltip && <InfoTooltip text={p.tooltip} editor align="left" />}
                    {' '}{flagText(p.name, p.value) ?? fmtValue(Number(p.value))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* line 3: timeframe, state, run from */}
      <div className="w-full flex flex-wrap items-end gap-x-3 gap-y-2 min-w-0" data-testid="strategy-line-state">
        <TimeframeSelect value={condition.tf} options={tfOptions} disabled={disabled} onChange={(tf) => set({ tf })}
          ariaLabel="timeframe" testId="strategy-tf"
          wrap={(select) => <FieldLabel label="Timeframe" tooltip={STRATEGY_TEXTS.tf}>{select}</FieldLabel>} />
        <FieldLabel label="State on the basis bar" tooltip={STRATEGY_TEXTS.state} className="min-w-0">
          <span className="inline-flex flex-wrap items-center gap-1 min-w-0">
            <select className={`${sel} min-w-0 max-w-full`} value={s.state} disabled={disabled} title={stateOpt?.tooltip}
              onChange={(e) => setStrategy({ state: e.target.value })} aria-label="state" data-testid="strategy-state">
              {states.map((o) => (
                <option key={o.value} value={o.value} title={o.tooltip} disabled={o.needsRule && key != null && rules.length === 0 && !!def}>{o.label}</option>
              ))}
            </select>
            {s.state === 'ENTRY_WITHIN' && (
              <span className="inline-flex items-center gap-1 text-xs text-gray-600">
                <input type="number" min={limits.withinBarsMin} max={limits.withinBarsMax} step={1} className="p-1 border rounded text-sm w-16"
                  value={s.bars ?? ''} disabled={disabled} onChange={(e) => setStrategy({ bars: e.target.value === '' ? '' : Number(e.target.value) })}
                  aria-label="bars" data-testid="strategy-bars" />
                bars
                <InfoTooltip text={STRATEGY_TEXTS.bars} editor align="left" />
              </span>
            )}
            {s.state === 'RULE' && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <select className={`${sel} min-w-0 max-w-[22rem]`} value={s.rule || ''} disabled={disabled || !key}
                  onChange={(e) => setStrategy({ rule: e.target.value || null })} aria-label="rule" data-testid="strategy-rule"
                  title={(() => { const r = rules.find((x) => x.label === s.rule); return r ? `${r.head}${r.body ? `: ${r.body}` : ''}` : undefined; })()}>
                  <option value="">{key && !rules.length && !def && !info ? `Loading ${strategyVersionText(key)}…` : 'Pick a rule'}</option>
                  {rules.map((r) => {
                    const text = `${r.head}${r.body ? `: ${r.body}` : ''}`;
                    return <option key={r.label} value={r.label} title={text}>{text}</option>;
                  })}
                </select>
                <InfoTooltip text={STRATEGY_TEXTS.rule} editor align="left" />
              </span>
            )}
          </span>
        </FieldLabel>
        <FieldLabel label="Run from" tooltip={STRATEGY_TEXTS.runFrom}>
          <span className="inline-flex flex-wrap items-center gap-1">
            <input type="date" className="p-1 border rounded text-sm" value={s.anchor || filterStart || ''} max={today} min="2000-01-01"
              disabled={disabled} onChange={(e) => setStrategy({ anchor: e.target.value || null })} aria-label="run from" data-testid="strategy-anchor" />
            {followsStart && <span className="text-xs text-gray-500" data-testid="strategy-anchor-follows">= filter start</span>}
            {isCaseStart && <span className="text-xs text-gray-500">= case start</span>}
            {!followsStart && (
              <button type="button" className={LINK_BTN} disabled={disabled} onClick={() => setStrategy({ anchor: null })}
                title="Run from the filter's “Channel window start” again (follows it)" data-testid="strategy-anchor-reset">↺ filter start</button>
            )}
            {s.source?.startDate && !isCaseStart && (
              <button type="button" className={LINK_BTN} disabled={disabled} onClick={() => setStrategy({ anchor: s.source.startDate })}>↺ case start</button>
            )}
          </span>
        </FieldLabel>
      </div>

      {(coverage || prepLine || statusLine || actionError) && (
        <div className="w-full flex flex-col gap-0.5">
          {coverage && <div className="text-xs text-amber-800" data-testid="strategy-sma-coverage">⚠ {coverage}</div>}
          {prepLine && (
            <div className={`text-xs ${prepLine.tone === 'amber' ? 'text-amber-800' : 'text-blue-800'}`} role="status" data-testid="strategy-sma-preparation">
              {prepLine.tone === 'amber' ? '⚠ ' : '⟳ '}{prepLine.text}
            </div>
          )}
          {statusLine && <div className="text-xs text-blue-800" role="status" data-testid="strategy-status-line">{statusLine}</div>}
          {actionError && <div className="text-xs text-red-600" role="alert" data-testid="strategy-action-error">{actionError}</div>}
        </div>
      )}
    </RowShell>
  );
}
