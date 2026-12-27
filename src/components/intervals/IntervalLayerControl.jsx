// src/components/intervals/IntervalLayerControl.jsx
//
// Toolbar row of the yield intervals on a result chart (screener designer_yield_2y_v1.md §4.3), in the style of
// charts/ChannelLayerControl.jsx: the switch, the legend, the settings (shown, not changed here).
import InfoTooltip from '../common/InfoTooltip';
import LoadRates from '../common/LoadRates';
import {
  NOTHING_KNOWN_TEXT, SHADING_HINT, issueText, missingWarnings, settingsText, toneColor,
} from '../../utils/intervals';

/** The colour of a side in legends and headings. */
export const SideSwatch = ({ tone }) => (
  <span aria-hidden="true" className="inline-block align-middle mr-1"
    style={{ width: 10, height: 10, borderRadius: 2, background: toneColor(tone) }} />
);

/**
 * @param {Object} props
 * @param {Object|null} props.intervals utils/intervals.js readIntervals; null = no row
 * @param {boolean} props.on
 * @param {(on: boolean) => void} props.onToggle
 * @param {{key: string, againLabel: string, onAgain: () => void, disabled: boolean}} props.rerun what "Load rates"
 *   offers after a load
 */
export default function IntervalLayerControl({ intervals, on, onToggle, rerun }) {
  if (!intervals || intervals.sides.length === 0) return null;
  const issue = issueText(intervals);
  const nothing = !issue && intervals.runs.length === 0;
  const { key, ...again } = rerun;
  return (
    <div className="channel-layer-row text-xs text-gray-700 border border-gray-200 rounded px-2 py-1 bg-white" data-testid="interval-layer-control">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1">
          <label className="inline-flex items-center gap-1 font-medium">
            <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} data-testid="interval-layer-toggle" />
            Yield intervals
          </label>
          <InfoTooltip align="left" text={SHADING_HINT} />
        </span>
        <span className={`inline-flex gap-3 ${on ? '' : 'opacity-50'}`} data-testid="interval-legend">
          {intervals.sides.map((s) => <span key={s.code}><SideSwatch tone={s.tone} />{s.label}</span>)}
        </span>
        <span className="text-gray-500" data-testid="interval-settings">{settingsText(intervals)}</span>
        {on && issue && <span className="text-red-700" role="alert" data-testid="interval-issue">{issue}</span>}
        {on && nothing && <span className="text-amber-700" role="status" data-testid="interval-nothing">{NOTHING_KNOWN_TEXT}</span>}
      </div>
      {on && nothing && <LoadRates key={key} warnings={missingWarnings(intervals)} {...again} />}
    </div>
  );
}
