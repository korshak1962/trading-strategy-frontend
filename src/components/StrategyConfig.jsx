// src/components/StrategyConfig.jsx
import { useEffect, useState } from 'react';
import './StrategyConfig.css';
import { getParamDescription, OPTIMIZE_FIELD_DESCRIPTIONS } from '../utils/paramDescriptions';
import './screening/SensitivityView.css';
import { flagLabel } from './screening/screeningFormat';
import {
  constructedLabel, currentVersionOf, groupThresholds, isAxisName, isConstructedKey, parseConstructedKey, parseThresholdName,
  constraintText, firstConstraintViolation, violationText,
} from './strategyConstructor/constructedFormat';
import ConstructedAttempts from './strategyConstructor/ConstructedAttempts';
import { getConstructedVersionCached } from '../api/constructedApi';
import {
  isMinWidthParam, minWidthAxesOf, minWidthFields, minWidthParamLabel, minWidthParamOf, minWidthRangeProblem,
  settingValueText,
} from './strategyConstructor/channelMinWidth';
import useConstructedMinWidth from './strategyConstructor/useConstructedMinWidth';
import useChannelMetrics from './strategyConstructor/useChannelMetrics';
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

// Constructed thresholds R1.C2.tolerancePct → "condition 2 · tolerance %" inside the rule's group
// (a channel bound with its metric: "condition 1 · EXISTS min"); an axis ($Gap, stage 3a) keeps its name.
const paramLabel = (paramName, metrics = null) => {
  if (isAxisName(paramName)) return paramName;
  if (isMinWidthParam(paramName)) return minWidthParamLabel(paramName); // stage 3: "Min channel width, %"

  const t = parseThresholdName(paramName, metrics);
  return t ? t.label.replace(/^R\d+ · /, '') : paramName;
};

// Params of one strategy as titled groups: a constructed strategy's thresholds by rule, else one group.
const paramGroups = (strategyName, params) => {
  if (!isConstructedKey(strategyName)) return [{ title: null, entries: Object.entries(params) }];
  return groupThresholds(params).map(({ rule, entries }) => ({
    title: rule === 'axes' ? 'Axes (linked parameters)' : rule === 'settings' ? 'Strategy settings'
      : rule != null ? `Rule R${rule}` : 'Other',
    entries,
  }));
};

// #37: a fixed unlinked threshold of a constructed strategy (not an axis, min == max): in Optimize
// these are collapsed into one "fixed thresholds (n)" row (they are not swept).
const isFixedThreshold = (paramName, param) => {
  if (isAxisName(paramName) || (!parseThresholdName(paramName) && !isMinWidthParam(paramName))) return false;
  const min = Number(param?.min);
  const max = Number(param?.max);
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
 */
const StrategyConfig = ({
  selectedStrategies, onRemoveStrategy, onUpdateParam, mode, timeFrame, profileChips = null,
  availableStrategies = [], onUpdateVersion = null, ticker = '', attemptsRefresh = 0,
}) => {
  // Holds only explicit collapses, not the full strategy set: a strategy absent from this map
  // counts as expanded (see isExpanded). Seeding it from selectedStrategies instead would freeze
  // the set at mount, so a strategy added later would have no entry and render collapsed.
  const [collapsedStrategies, setCollapsedStrategies] = useState({});
  // #37: open "fixed thresholds" rows, {strategyName: names frozen when opened} - a threshold the
  // user starts to sweep stays in the open row (no jump under the cursor) until it is closed.
  const [openFixed, setOpenFixed] = useState({});

  const isExpanded = (strategyName) => !collapsedStrategies[strategyName];
  // Channel metric of each constructed condition: labels its fixed bounds "EXISTS min" / "EXISTS max"
  const channelMetrics = useChannelMetrics(Object.keys(selectedStrategies || {}));
  // stage 3: the Min channel width of each constructed strategy - which axis carries it, in which unit
  const minWidthSettings = useConstructedMinWidth(Object.keys(selectedStrategies || {}));
  const minWidthAxes = Object.fromEntries(Object.entries(minWidthSettings).map(([k, st]) => [k, minWidthAxesOf(st)]));
  // the range problem of the Min channel width as a parameter or its axis (designer §8, §2.6); null for any other param
  const minWidthProblem = (strategyName, paramName, param) => {
    const p = minWidthParamOf(paramName);
    const ax = minWidthAxes[strategyName]?.[paramName];
    if (!p && !ax) return null;
    return minWidthRangeProblem(param, (p || ax).unit, {
      name: ax ? paramName : null, week: (p || ax).week, mode: mode === 'optimize' ? 'optimize' : 'backtest',
    });
  };
  const paramTooltip = (strategyName, paramName) => getParamDescription(strategyName, paramName,
    axisNote(strategyName, paramName, availableStrategies), channelMetrics[strategyName]);
  const problemLine = (strategyName, paramName, param) => {
    const text = minWidthProblem(strategyName, paramName, param);
    return text ? <div className="col-span-full text-xs text-red-600" role="alert" data-testid="cmw-param-error">{text}</div> : null;
  };

  // Toggle expansion state for a strategy
  const toggleExpand = (strategyName) => {
    setCollapsedStrategies(prev => ({
      ...prev,
      [strategyName]: !prev[strategyName]
    }));
  };

  return (
    <div className="strategy-list">
      {Object.entries(selectedStrategies).map(([strategyName, params]) => (
        <div 
          key={strategyName}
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
                const renderParam = ([paramName, param]) => (
                mode === 'optimize' ? (
                  <div key={paramName} className="param-optimize-card">
                    <div className="param-optimize-name" title={paramName}>
                      {paramLabel(paramName, channelMetrics[strategyName])}
                      <InfoTooltip text={paramTooltip(strategyName, paramName)} />
                      {profileChips?.[strategyName]?.[paramName] && (
                        <ProfileChip chip={profileChips[strategyName][paramName]} />
                      )}
                    </div>
                    <div className="param-optimize-fields">
                      {[
                        { label: 'Min',  field: 'min',  val: param.min ?? -1 },
                        { label: 'Max',  field: 'max',  val: param.max ?? 50 },
                        { label: 'Step', field: 'step', val: param.step ?? 1 },
                      ].map(({ label, field, val }) => (
                        <div key={field} className="param-optimize-field">
                          <span className="param-optimize-field-label">
                            {label}
                            <InfoTooltip text={OPTIMIZE_FIELD_DESCRIPTIONS[field]} />
                          </span>
                          <input
                            type="number" step="any" value={val}
                            onChange={(e) => onUpdateParam(strategyName, paramName, field, e.target.value)}
                            className="param-optimize-input"
                          />
                        </div>
                      ))}
                    </div>
                    {problemLine(strategyName, paramName, param)}
                  </div>
                ) : (
                  <div key={paramName} className="param-row">
                    <label className="param-label">
                      <span className="param-name" title={paramName}>{paramLabel(paramName, channelMetrics[strategyName])}:</span>
                      <InfoTooltip text={paramTooltip(strategyName, paramName)} />
                    </label>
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
                    />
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
                      <option value="MIN5">MIN5</option>
                      <option value="HOUR">HOUR</option>
                      <option value="DAY">DAY</option>
                      <option value="WEEK">WEEK</option>
                      <option value="MONTH">MONTH</option>
                    </select>
                    )}
                    {problemLine(strategyName, paramName, param)}
                  </div>
                )
                );
                const groups = paramGroups(strategyName, params);
                const renderGroup = ({ title, entries }, keyPrefix = '') => (
                  <div key={`${keyPrefix}${title || 'all'}`}>
                    {title && <div className="param-group-title text-xs font-semibold text-gray-600 mt-2 mb-1">{title}</div>}
                    {entries.map(renderParam)}
                  </div>
                );
                if (mode !== 'optimize' || !isConstructedKey(strategyName)) return groups.map((g) => renderGroup(g));
                // #37 (Optimize): fixed unlinked thresholds collapse into one expandable row
                const frozen = openFixed[strategyName];
                const fixedSet = new Set(frozen
                  ? frozen.filter((n) => n in params)
                  : Object.entries(params).filter(([n, p]) => isFixedThreshold(n, p)).map(([n]) => n));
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