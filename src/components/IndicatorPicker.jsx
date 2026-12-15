// src/components/IndicatorPicker.jsx
import './IndicatorPicker.css';
import { getIndicatorTooltip } from '../utils/indicatorDescriptions';
import { seriesLabel, truncateLabel, SERIES_GROUP_LABELS } from '../utils/indicatorSeries';
import { isRuleGroup, RULE_KIND, PRICE_PANE } from '../utils/ruleSeries';

/** Chip tooltip of a constructed rule value: its words, its code, where it is drawn, its rules. */
const ruleChipTitle = (series) => {
  const where = (series.pane || PRICE_PANE) === PRICE_PANE ? 'on the price chart' : 'in its own pane';
  const rules = [series.rule, ...(series.alsoRules || [])].filter(Boolean).join(', ');
  return `${seriesLabel(series)}${series.codeLabel ? `\n${series.codeLabel}` : ''}\n\n`
    + `The value the rule${(series.alsoRules || []).length > 0 ? 's' : ''} ${rules} compared on each bar, drawn ${where}.`;
};

const GROUP_TITLES = Object.freeze({
  details: 'Details: the inputs of the drawn lines. Hidden by default; this box turns the whole group on or off.',
});

/**
 * Indicator picker for the Strategy Backtester result chart (ReporterStyleChart).
 *
 * Row 1: master "Show indicators" checkbox.
 * Row 2: one chip per series - checkbox + colour swatch + display label + axis hint, with a
 *        tooltip that describes the series (indicatorDescriptions.js). Chips are disabled (but keep
 *        their checked state) while the master toggle is off. Grouped series (SERIES_STYLE `group`,
 *        e.g. "Details") follow the ungrouped ones in their own box, led by a group checkbox that
 *        turns all of them on or off (`onToggleGroup`). The rule values of a constructed strategy
 *        (kind 'rule') come in one box per strategy (its checkbox turns them all on / off), listed
 *        per rule ("R1 Buy"); a value read by several rules is listed under the first, "also R3".
 *
 * Used twice with the same shared selection state: in the toolbar above the chart (default
 * variant) and as the legend next to the price pane (`variant="legend"`: compact, transparent,
 * with the level zone swatches passed as `children` after the chips).
 *
 * Without `onToggleShow` / `onToggleSeries` the checkboxes are read-only (disabled).
 * Renders nothing when there are neither series nor children.
 *
 * @param {Object} props
 * @param {Array<{id, name, label, kind, color, group}>} props.seriesList
 * @param {boolean} props.showIndicators
 * @param {(show: boolean) => void} [props.onToggleShow]
 * @param {Set<string>} props.selectedIds
 * @param {(id: string) => void} [props.onToggleSeries]
 * @param {(group: string, on: boolean) => void} [props.onToggleGroup]
 * @param {'toolbar'|'legend'} [props.variant='toolbar']
 * @param {string} [props.className] - extra class on the root
 * @param {string} [props.testId='indicator-picker']
 * @param {React.ReactNode} [props.children] - extra items after the chips (legend swatches)
 */
const IndicatorPicker = ({
  seriesList, showIndicators, onToggleShow, selectedIds, onToggleSeries, onToggleGroup,
  variant = 'toolbar', className = '', testId = 'indicator-picker', children = null,
}) => {
  const hasSeries = Boolean(seriesList && seriesList.length > 0);
  if (!hasSeries && !children) return null;
  const readOnly = !onToggleShow || !onToggleSeries;

  const rootClass = [
    'indicator-picker',
    variant === 'legend' ? 'indicator-picker--legend' : '',
    className,
  ].filter(Boolean).join(' ');

  const list = seriesList || [];
  const ungrouped = list.filter(series => !series.group);
  const groupMap = new Map();
  list.filter(series => series.group).forEach(series => {
    if (!groupMap.has(series.group)) groupMap.set(series.group, []);
    groupMap.get(series.group).push(series);
  });
  const groups = Array.from(groupMap.entries());

  const renderChip = (series) => {
    const checked = selectedIds.has(series.id);
    const isRule = series.kind === RULE_KIND;
    // m7: a long name (a constructed rule line, up to 64 characters) is cut at ~40; the full text is in the title
    const label = seriesLabel(series);
    const short = truncateLabel(label);
    return (
      <label
        key={series.id}
        className={`indicator-chip${checked ? ' indicator-chip--checked' : ''}`}
        title={isRule ? ruleChipTitle(series) : getIndicatorTooltip(series)}
        data-testid={isRule ? 'rule-chip' : undefined}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={readOnly || !showIndicators}
          onChange={() => onToggleSeries?.(series.id)}
        />
        <span
          className={`indicator-chip__swatch${series.dashed ? ' indicator-chip__swatch--dashed' : ''}`}
          style={series.dashed
            // Dashed series (e.g. "Exit line (flat)"): a dash pattern in the series colour
            ? { backgroundImage: `repeating-linear-gradient(90deg, ${series.color} 0 3px, transparent 3px 5px)` }
            : { backgroundColor: series.color }}
        />
        <span className="indicator-chip__name" data-full-label={short !== label ? label : undefined}>{short}</span>
        {isRule
          ? (series.alsoRules || []).length > 0 && (
            <span className="indicator-chip__kind">also {series.alsoRules.join(', ')}</span>)
          : <span className="indicator-chip__kind">({series.kind})</span>}
      </label>
    );
  };

  return (
    <div className={rootClass} data-testid={testId}>
      {hasSeries && (
        <label
          className="indicator-picker__master"
          title="Draw the selected indicator series on the chart. Off hides them all but keeps the selection."
        >
          <input
            type="checkbox"
            checked={showIndicators}
            disabled={readOnly}
            onChange={(e) => onToggleShow?.(e.target.checked)}
          />
          <span>Show indicators</span>
        </label>
      )}

      {hasSeries && (
        <div className={`indicator-picker__chips${showIndicators ? '' : ' indicator-picker__chips--disabled'}`}>
          {ungrouped.map(renderChip)}
          {groups.map(([group, members]) => {
            const onCount = members.filter(series => selectedIds.has(series.id)).length;
            const allOn = onCount === members.length;
            if (isRuleGroup(group)) {
              // One constructed strategy: its rule values, per rule (first rule that reads each)
              const byRule = new Map();
              members.forEach(series => {
                const key = series.ruleLabel || series.rule || '';
                if (!byRule.has(key)) byRule.set(key, []);
                byRule.get(key).push(series);
              });
              return (
                <span key={group} className="indicator-group indicator-group--rules" data-testid="rule-values-group">
                  <label className="indicator-group__toggle" title="The values the rules of this constructed strategy compared. This box turns all of them on or off.">
                    <input
                      type="checkbox"
                      checked={allOn}
                      ref={(el) => { if (el) el.indeterminate = onCount > 0 && !allOn; }}
                      disabled={readOnly || !onToggleGroup || !showIndicators}
                      onChange={() => onToggleGroup?.(group, !allOn)}
                    />
                    <span>{members[0].strategyName || 'Rule values'}</span>
                  </label>
                  {Array.from(byRule.entries()).map(([ruleLabel, chips]) => (
                    <span key={ruleLabel} className="indicator-rule">
                      {ruleLabel && <span className="indicator-rule__label">{ruleLabel}:</span>}
                      {chips.map(renderChip)}
                    </span>
                  ))}
                </span>
              );
            }
            return (
              <span key={group} className="indicator-group" data-testid={`indicator-group-${group}`}>
                <label className="indicator-group__toggle" title={GROUP_TITLES[group] || undefined}>
                  <input
                    type="checkbox"
                    checked={allOn}
                    ref={(el) => { if (el) el.indeterminate = onCount > 0 && !allOn; }}
                    disabled={readOnly || !onToggleGroup || !showIndicators}
                    onChange={() => onToggleGroup?.(group, !allOn)}
                  />
                  <span>{SERIES_GROUP_LABELS[group] || group}</span>
                </label>
                {members.map(renderChip)}
              </span>
            );
          })}
        </div>
      )}

      {children}
    </div>
  );
};

export default IndicatorPicker;
