// src/components/strategyConstructor/ChannelConditionRow.jsx
//
// A channel condition of a constructed strategy's rule (stage 4a, screener architect.md "этап 4a"
// §6, K1): channel TF (RUN = the run's TF, or a fixed one), level (0 current / 1 parent /
// 2 grandparent), a semantics-B metric (meta.channel.metrics: Position, Slope %/year, Width %,
// Width, Age, Exists), min / max - each linkable to a CONST axis (`R<r>.C<c>.min` / `.max`) - and
// the folded "Channel detector" block (coverage, min bars, min width, min age). Semantics B: on bar
// t the channel tree after bar t−1, replayed from the ticker's first bars - no look-ahead.
// Frame and style: the screener's RowShell (ConditionRows.jsx).
// Editor UX Stage A (architect §3.2, §5.5; designer §4.6): headings Source "Channel" · Timeframe ·
// Channel (Current (0) / Parent (1) / Grandparent (2)) · Metric · Min · Max with ⓘ; the detector is a
// collapsed ChannelDetectorBlock ("Channel detector: default settings" / "Min age 30 bars"), not linkable.
import { useContext } from 'react';
import { RowShell } from '../universeScreener/ConditionRows';
import { fmtNum } from '../universeScreener/conditionFormat';
import { DEFAULT_CHANNEL_META } from '../../api/constructedApi';
import { CHANNEL_HELP, firstSentence, RULE_TEXTS } from '../../api/editorTexts';
import FieldLabel from '../common/FieldLabel';
import TimeframeSelect from '../common/TimeframeSelect';
import { ValuePlaceContext } from '../common/ValuePlaceContext';
import { valueTimeframes } from '../../utils/whereCanRun';
import ChannelDetectorBlock from './ChannelDetectorBlock';
import { CHANNEL_LEVEL_LABEL, channelMetricOf } from './constructedFormat';

const sel = 'p-1 border rounded text-sm bg-white';
const num = 'p-1 border rounded text-sm w-20';
const UNIT_TEXT = Object.freeze({ RATIO: '', PERCENT: '%', BARS: 'bars', PRICE_RANGE: 'price', PRICE: 'price' });

/**
 * @param {Object} props
 * @param {Object} props.condition editor channel condition {type: 'CHANNEL_METRIC', tf, level, metric, min, max, channel}
 * @param {(c: Object) => void} props.onChange
 * @param {Object} [props.channelMeta] meta.channel (metrics, levels, defaults, ranges)
 * @param {(suffix: 'min'|'max') => JSX.Element|null} [props.renderLink] the LinkPicker of a bound
 * @param {(suffix: 'min'|'max') => number|null} [props.linkedValue] the linked value of a bound, null when not linked
 * @param {string} props.caption the condition's caption with link notes
 * @param {boolean} [props.sameAsPrevious] its detector params equal the previous channel condition's (Stage A)
 * @param {boolean} [props.errorOpen] a server error names the channel params (Stage A)
 * @param {(() => void)|null} [props.onApplyToAll] copy the detector params into every channel condition (Stage A)
 * @param {number} props.index
 * @param {number} props.count
 * @param {boolean} props.disabled
 * @param {string[]} props.errors
 * @param {() => void} props.onRemove
 * @param {(delta: number) => void} props.onMove
 */
export default function ChannelConditionRow({
  condition, onChange, channelMeta = DEFAULT_CHANNEL_META, renderLink = null, linkedValue = null, caption,
  sameAsPrevious = false, errorOpen = false, onApplyToAll = null, ...shell
}) {
  const place = useContext(ValuePlaceContext);
  const meta = channelMeta || DEFAULT_CHANNEL_META;
  const help = meta.help || CHANNEL_HELP;
  const tfHint = (tf) => help[`tf.${tf}`] || undefined;
  const set = (patch) => onChange({ ...condition, ...patch });
  const metric = channelMetricOf(condition.metric, meta.metrics);
  const metrics = meta.metrics.some((m) => m.name === condition.metric)
    ? meta.metrics
    : [...meta.metrics, { name: condition.metric, label: `${condition.metric} (not in semantics B)`, unit: null, tooltip: '' }];
  const unit = UNIT_TEXT[metric?.unit] ?? '';

  // with the errors shown, a wrong pair of bounds marks its boxes: the "Not saved" line goes to them
  const [min, max] = ['min', 'max'].map((s) => linkedValue?.(s) ?? condition[s] ?? '');
  const wrongBounds = shell.errors?.length > 0
    && (min === '' || max === '' ? min === max : Number(min) > Number(max));

  const bound = (suffix) => {
    const linked = linkedValue ? linkedValue(suffix) : null;
    return (
      <FieldLabel label={suffix === 'min' ? 'Min' : 'Max'} tooltip={help[suffix]} testId={`info-channel-${suffix}`}>
        <span className="inline-flex items-center gap-1 text-xs text-gray-600">
          {linked != null ? (
            <span className="px-1.5 py-1 border rounded text-sm bg-indigo-50 border-indigo-300 text-indigo-900 font-mono"
              title="Linked: the bound comes from the axes" data-testid={`linked-${suffix}`}>{fmtNum(linked)}</span>
          ) : (
            <input type="number" step="any" className={num} value={condition[suffix] ?? ''}
              disabled={shell.disabled} onChange={(e) => set({ [suffix]: e.target.value })} aria-label={`channel ${suffix}`}
              aria-invalid={wrongBounds ? 'true' : undefined}
              placeholder="none" data-testid={`channel-${suffix}`} />
          )}
          {renderLink?.(suffix)}
        </span>
      </FieldLabel>
    );
  };

  return (
    <RowShell {...shell} caption={caption} testId="channel-condition"
      heading={{ text: 'Channel', tooltip: RULE_TEXTS.rowChannel, className: 'text-indigo-700' }}
      help={firstSentence(metric?.tooltip)}>
      <FieldLabel label="Source" tooltip={help.source}>
        <span className="px-1 py-1 text-sm text-gray-500"
          title="Semantics B: on bar t the channel tree after bar t−1 (no look-ahead), replayed from the ticker's first bars">
          Channel
        </span>
      </FieldLabel>
      <TimeframeSelect value={condition.tf} options={valueTimeframes(null, { inside: place })} disabled={shell.disabled} onChange={(tf) => set({ tf })}
        ariaLabel="channel timeframe" testId="channel-tf" titleOf={tfHint}
        wrap={(select) => <FieldLabel label="Timeframe" tooltip={help.tf} testId="info-channel-tf">{select}</FieldLabel>} />
      <FieldLabel label="Channel" tooltip={help.level} testId="info-channel-level">
        <select className={sel} value={condition.level} disabled={shell.disabled}
          onChange={(e) => set({ level: parseInt(e.target.value, 10) })} aria-label="channel level" data-testid="channel-level">
          {meta.levels.map((l) => <option key={l} value={l}>{help[`level.${l}`] || CHANNEL_LEVEL_LABEL[l] || l}</option>)}
        </select>
      </FieldLabel>
      <FieldLabel label="Metric" tooltip={help.metric} code={condition.metric || null} testId="info-channel-metric">
        <select className={sel} value={condition.metric} disabled={shell.disabled} onChange={(e) => set({ metric: e.target.value })}
          aria-label="channel metric" title={metric?.tooltip} data-testid="channel-metric">
          {metrics.map((m) => <option key={m.name} value={m.name} title={m.tooltip}>{m.label || m.name}</option>)}
        </select>
      </FieldLabel>
      {bound('min')}
      {bound('max')}
      {unit && <span className="text-xs text-gray-500 pb-1">{unit}</span>}
      {condition.metric === 'EXISTS' && (
        <span className="text-xs text-gray-500 pb-1">0 = no channel, 1 = exists; Min 0 / Max 0 = “no channel”</span>
      )}

      <ChannelDetectorBlock channel={condition.channel} onChange={(channel) => set({ channel })} channelMeta={meta}
        sameAsPrevious={sameAsPrevious} errorOpen={errorOpen} onApplyToAll={onApplyToAll} tf={condition.tf} disabled={shell.disabled} />
    </RowShell>
  );
}
