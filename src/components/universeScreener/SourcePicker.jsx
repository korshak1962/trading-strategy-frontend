// src/components/universeScreener/SourcePicker.jsx
//
// Editor UX Stage A (screener logs/agents/architect.md §3.1, §4): the grouped "Source" menu of an
// operand (Market data · Number · Levels · From the last event · From my open long) and the
// operand's Timeframe select (Run TF and the server's timeframes, or a muted "Run TF" for the run-TF-only sources).
// Used by the screener rows and the constructor. Option values stay codes (PRICE_BAR, SMA, CONST,
// LEVEL, AT_LAST, …, the timeframe codes); disabled items carry their reason in `title`.
import { useContext } from 'react';
import FieldLabel from '../common/FieldLabel';
import TimeframeSelect from '../common/TimeframeSelect';
import { ValuePlaceContext } from '../common/ValuePlaceContext';
import { RATE_TEXTS, useEditorHelp } from '../../api/editorTexts';
import { readsChannelKind, useIndicatorCatalog } from '../../api/indicatorCatalog';
import { marginKinds } from '../../utils/margin';
import { IN_POSITION, valueTimeframes } from '../../utils/whereCanRun';
import { sourceGroups, sourceItemOf, sourceOf, transition } from '../strategyConstructor/operandSource';

const sel = 'p-1 border rounded text-sm bg-white';

/** A grouped <select> over `groups` (sourceGroups()). */
export function SourceSelect({ groups, value, onChange, disabled, ariaLabel, testId, title }) {
  return (
    <select className={sel} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel} data-testid={testId} title={title || undefined}>
      {groups.map((g) => {
        const options = g.items.map((it) => (
          <option key={it.source} value={it.source} disabled={!!it.disabledReason} title={it.disabledReason || it.tooltip || undefined}>
            {it.label}
          </option>
        ));
        return g.label ? <optgroup key={g.name} label={g.label} title={g.title || undefined}>{options}</optgroup> : options;
      })}
    </select>
  );
}

/**
 * The Source heading + menu of one operand. `sourceCtx` (constructor): `{levels, bricks, positions,
 * signalType, refusedInRules, levelsSpec, channelSpec}`; `otherUnit` / `otherScale` the left side's unit and scale (right side).
 * A pick goes through operandSource.transition, so the operand written equals master's two-select path.
 */
export default function SourcePicker({
  value, onChange, side, otherUnit = null, otherScale = null, allowRun = false, sourceCtx = null, disabled = false, testId, ariaLabel,
}) {
  useIndicatorCatalog(); // re-render when a meta registers indicators
  const help = useEditorHelp().operand;
  const current = sourceOf(value).source;
  const margins = side === 'right' && help.margins ? marginKinds(allowRun) : [];
  const groups = sourceGroups({
    side, otherUnit, otherScale, current, filter: !allowRun,
    // a filter gets the form together with the channel values; an older backend has neither
    multiple: allowRun ? margins.length > 0 : margins.some(readsChannelKind),
    levels: !!sourceCtx?.levels,
    bricks: sourceCtx?.bricks || null,
    positions: sourceCtx?.positions || null,
    signalType: sourceCtx?.signalType ?? null,
    refusedInRules: sourceCtx?.refusedInRules,
  });
  const item = sourceItemOf(groups, current);
  const pick = (source) => onChange(transition(value, source, null, {
    allowRun, levelsSpec: sourceCtx?.levelsSpec, channelSpec: sourceCtx?.channelSpec, otherUnit,
  }));
  return (
    <FieldLabel label="Source" tooltip={help.help.source}
      testId={testId ? `info-${testId}-source` : undefined}>
      <SourceSelect groups={groups} value={current} onChange={pick} disabled={disabled}
        ariaLabel={ariaLabel || `${side} operand kind`} testId={testId} title={item?.tooltip} />
    </FieldLabel>
  );
}

/**
 * The Timeframe of a plain operand: Run TF (a strategy) and every timeframe, with the reason of each one a value of
 * this `kind` cannot have. The Run TF of the preview disables nothing: the condition decides where the strategy runs.
 */
export function TimeframeField({ value, kind, inPosition = false, onChange, allowRun = false, disabled, side, testId, tooltip = null }) {
  const help = useEditorHelp().operand;
  const place = useContext(ValuePlaceContext);
  return (
    <TimeframeSelect value={value} options={valueTimeframes(kind, { strategy: allowRun, inside: inPosition ? IN_POSITION : place })} onChange={onChange}
      disabled={disabled} ariaLabel={`${side} timeframe`} testId={testId} titleOf={(tf) => help.timeframes[tf]?.tooltip}
      wrap={(select) => (
        <FieldLabel label="Timeframe" tooltip={tooltip || help.help.tf} testId={testId ? `info-${testId}-tf` : undefined}>{select}</FieldLabel>
      )} />
  );
}

/** The muted "Daily" of a value with one number a day (no choice). */
export function DailyOnly({ testId }) {
  return (
    <FieldLabel label="Timeframe" tooltip={RATE_TEXTS.timeframe} testId={testId ? `info-${testId}` : undefined}>
      <span className="px-1 py-1 text-sm text-gray-500" data-testid={testId}>Daily</span>
    </FieldLabel>
  );
}

/** The muted "Run TF" of Levels / the event functions / the position functions (no choice). */
export function RunTfOnly() {
  const help = useEditorHelp().operand;
  return (
    <FieldLabel label="Timeframe" tooltip={help.help.tf}>
      <span className="px-1 py-1 text-sm text-gray-500" data-testid="source-run-tf">{help.timeframes.RUN?.label || 'Run TF'}</span>
    </FieldLabel>
  );
}
