// src/components/charts/ChannelLayerControl.jsx
//
// Toolbar control of the channel tree layer on the strategy result chart (utils/channelLayer.js):
// on / off, the A / B view, the load state and a small legend. Shown only for a result whose
// config contains a channel strategy. Light theme, like the rest of the strategy screen.
// Constructed chart layers (Part 1): a source list when the run has several channel sources
// (class strategies and every channel TF + detector of a constructed strategy), the
// **Trade channels** checkbox when the result carries trade channels, and the note "Re-run to see
// the channels the trades used" on a stored result without them.

import { CHANNEL_VIEW } from '../../api/channelApi';
import { CHANNEL_TREE_COLORS, CHANNEL_TREE_DASH } from '../../utils/ChartDrawingUtils';
import { formatBarDate } from '../channelExplorer/format';
import WaitingTime from './WaitingTime';
import { isConstructedSource } from '../../utils/channelLayer';
import { confirmText, confirmPairOfParams, legacyConfirm, sameConfirm } from '../strategyConstructor/channelConfirm';

const VIEWS = [
  { value: CHANNEL_VIEW.FULL, label: 'A · as seen today',
    title: 'Full detection over the data window: past channels are drawn knowing the bars that came after them (look-ahead by meaning).' },
  { value: CHANNEL_VIEW.INCREMENTAL, label: 'B · as the strategy saw them',
    title: 'The bar-by-bar replay the strategy traded on (same data window and structural params). Judge the trades by eye only here.' },
];


const Swatch = ({ dashed = false, thick = false, faint = false }) => (
  <svg width="22" height="8" aria-hidden="true" className="inline-block align-middle mr-1">
    <line
      x1="1" y1="4" x2="21" y2="4"
      stroke={CHANNEL_TREE_COLORS[1]}
      strokeOpacity={faint ? 0.45 : 0.75}
      strokeWidth={thick ? 2.25 : 1.25}
      strokeDasharray={dashed ? CHANNEL_TREE_DASH.join(' ') : undefined}
    />
  </svg>
);

/**
 * @param {Object} props
 * @param {Object} props.source the selected channel source (resolveChannelSources entry; non-null:
 *   the caller hides the control otherwise)
 * @param {Array} [props.sources] every channel source of the result; a list is shown when > 1
 * @param {number} [props.selectedIndex] index of `source` in `sources`
 * @param {(index: number) => void} [props.onSelectSource]
 * @param {{count: number, on: boolean, onToggle: (on: boolean) => void}|null} [props.tradeChannels]
 *   the Trade channels checkbox (null = the result carries none)
 * @param {boolean} [props.tradeChannelsMissing] a constructed source but no trade channels (stored result)
 * @param {boolean} props.enabled
 * @param {(on: boolean) => void} props.onToggle
 * @param {'FULL'|'INCREMENTAL'} props.view
 * @param {(view: string) => void} props.onViewChange
 * @param {() => void} [props.onOpenChart] opens these channels on the Indicators Chart
 * @param {{channels: Array, viewInfo: Object|null, loading: boolean, error: string|null, stop, retry}} props.layer
 *   (hooks/useStrategyChannelLayer.js)
 */
const ChannelLayerControl = ({
  source, enabled, onToggle, view, onViewChange, layer,
  sources = null, selectedIndex = 0, onSelectSource = null, tradeChannels = null, tradeChannelsMissing = false, onOpenChart = null,
}) => {
  const several = Array.isArray(sources) && sources.length > 1 && onSelectSource;
  const constructed = isConstructedSource(source);
  const info = layer?.viewInfo || null;
  // Confirm bars / Confirm width of the picture, named when they are not the ones of older strategies
  const pair = confirmPairOfParams(source.structure);
  const confirmed = pair && !sameConfirm(pair, legacyConfirm()) ? `Channels confirmed from ${confirmText(pair)}` : '';
  const count = layer?.channels?.length ?? 0;
  const drafts = (layer?.channels || []).filter((c) => c.status === 'PROVISIONAL').length;
  return (
    <div className="channel-layer-row text-xs text-gray-700 border border-gray-200 rounded px-2 py-1 bg-white" data-testid="channel-layer-control">
      <div className="flex flex-wrap items-center gap-2">
        {tradeChannels && (
          <label
            className="inline-flex items-center gap-1 font-medium"
            title="On each buy or sell fired by a rule with a channel condition: the channel that condition read on that bar (as known at the previous bar). Off: click a signal to see only its own channel."
          >
            <input
              type="checkbox"
              checked={tradeChannels.on}
              onChange={(e) => tradeChannels.onToggle(e.target.checked)}
              data-testid="trade-channels-toggle"
            />
            Trade channels
          </label>
        )}
        <label
          className="inline-flex items-center gap-1 font-medium"
          title={constructed
            ? `Whole channel picture of ${source.label}: the channel history its channel conditions read. Off: click a candle to see only the channel of that bar.`
            : `Channel tree of ${source.label || source.strategy || 'the first channel strategy'} (its structural params and yield filter). Off: click a candle to see only the channel of that bar.`}
        >
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onToggle(e.target.checked)}
            data-testid="channel-layer-toggle"
          />
          Channels{!several && source.label ? ` (${source.label})` : ''}
        </label>
        {several && (
          <select
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-gray-700"
            value={selectedIndex}
            onChange={(e) => onSelectSource(Number(e.target.value))}
            aria-label="Channel source"
            title="Which channel picture to draw: one per channel strategy, and one per channel timeframe and detector settings of a constructed strategy. A click on a candle reads the channels of the picked strategy."
            data-testid="channel-layer-source"
          >
            {sources.map((s, i) => <option key={i} value={i}>{s.label}</option>)}
          </select>
        )}
        <div className="inline-flex" role="group" aria-label="Channels view">
          {VIEWS.map((v, i) => (
            <button
              key={v.value}
              type="button"
              disabled={!enabled}
              aria-pressed={view === v.value}
              title={v.title}
              onClick={() => onViewChange(v.value)}
              data-testid={`channel-layer-view-${v.value}`}
              className={`px-2 py-0.5 border ${i === 0 ? 'rounded-l' : 'rounded-r -ml-px'} ${view === v.value
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'} disabled:opacity-50`}
            >
              {v.label}
            </button>
          ))}
        </div>
        {confirmed && <span className="text-gray-500" data-testid="channel-layer-confirm">{confirmed}</span>}
        {onOpenChart && (
          <button type="button" className="underline text-blue-700" onClick={onOpenChart} data-testid="channel-layer-open-chart"
            title="Opens the Indicators Chart with this ticker, the channels' timeframe and the channel numbers this run used. Past channels are drawn there with hindsight: as they look today, not as the strategy saw them. Min age is not a number of that chart: the strategy skips younger channels, the chart draws them.">
            Open in Indicators Chart
          </button>
        )}
        {tradeChannelsMissing && (
          <span className="text-amber-700" data-testid="trade-channels-missing">Re-run to see the channels the trades used</span>
        )}
        {enabled && (
          <span className="text-gray-500" data-testid="channel-layer-status">
            {layer?.loading
              ? (
                <>
                  {view === CHANNEL_VIEW.INCREMENTAL ? 'replaying…' : 'detecting…'}<WaitingTime since={layer.startedAt} />{' '}
                  <button type="button" className="underline" onClick={layer.stop}>Stop waiting</button>
                </>
              )
              : layer?.error || layer?.stopped
                ? (
                  <>
                    {layer.error ? <span className="text-red-700">{layer.error}</span> : 'not loaded'}{' '}
                    <button type="button" className="underline" onClick={layer.retry}>Try again</button>
                  </>
                )
                : `${count} channel${count === 1 ? '' : 's'}${drafts ? `, ${drafts} draft` : ''}`}
          </span>
        )}
      </div>
      {enabled && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-gray-500">
          <span><Swatch /> confirmed</span>
          <span><Swatch dashed faint /> draft (redrawn every bar)</span>
          <span><Swatch thick /> current</span>
          {view === CHANNEL_VIEW.FULL && <span className="text-amber-700">A knows the future — the strategy saw B</span>}
          {view === CHANNEL_VIEW.INCREMENTAL && constructed && (
            <span>from the ticker&apos;s first bars, as the conditions read it</span>
          )}
          {view === CHANNEL_VIEW.INCREMENTAL && info?.lastProcessedBarDate && (
            <span>after {formatBarDate(info.lastProcessedBarDate)}{info.formingBarDate ? ` · forming bar ${formatBarDate(info.formingBarDate)} not processed` : ''}</span>
          )}
          {info?.message && <span className="text-amber-700">{info.message}</span>}
        </div>
      )}
    </div>
  );
};

export default ChannelLayerControl;
