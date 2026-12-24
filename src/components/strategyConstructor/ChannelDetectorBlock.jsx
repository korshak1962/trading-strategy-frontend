// src/components/strategyConstructor/ChannelDetectorBlock.jsx
//
// The collapsed "Channel detector" block (coverage, min length, min width, min age) of a + Channel condition and of
// an operand that reads a channel (Channel line). The settings are fixed, never linked to an axis.
import { useState } from 'react';
import { DEFAULT_CHANNEL_META, CHANNEL_KEYS } from '../../api/constructedApi';
import { CHANNEL_HELP, FILTER_CHANNEL_TEXTS } from '../../api/editorTexts';
import ParamBlock from '../common/ParamBlock';
import { channelSpecOf } from './constructedFormat';
import { useChannelMinWidth } from './ChannelMinWidthContext';
import { strategyMinWidthText } from './channelMinWidth';

const num = 'p-1 border rounded text-sm w-20';

const toPct = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? String(v ?? '') : String(Number((Number(v) * 100).toFixed(6))));
const fromPct = (t) => {
  if (t.trim() === '') return ''; // only spaces = empty, not 0
  return Number.isFinite(Number(t)) ? Number((Number(t) / 100).toFixed(10)) : t;
};
const pctText = (v) => String(Number((Number(v) * 100).toFixed(6)));

/** Summary words of the four detector params (Stage A, designer §4.6). */
const DETECTOR_FIELDS = Object.freeze({
  coveragePct: { summaryLabel: 'Coverage', percent: true, unitSuffix: ' %', aria: 'channel coverage %' },
  minBars: { summaryLabel: 'Min length', unitSuffix: ' bars', aria: 'channel min bars' },
  minWidthPct: { summaryLabel: 'Min width', percent: true, unitSuffix: ' %', aria: 'channel min width %' },
  minAgeBars: { summaryLabel: 'Min age', unitSuffix: ' bars', aria: 'channel min age bars' },
});

/** The closed line of a filter's value block: "min width 7 × ATR (filter)"; null outside a filter. */
const filterTail = (w) => {
  if (!w) return null;
  return [w.invalid ? 'min width: fix it in Detector params' : `min width ${w.text} (filter)`];
};

/**
 * A number box that shows a fraction as a percentage (0.95 ↔ 95) and keeps the typed text while
 * it is not a number yet ("95." on the way to "95.5").
 */
function PercentInput({ value, onChange, disabled, label, testId }) {
  const [text, setText] = useState(toPct(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) { // the value changed from outside (another condition copied, an undo): show it
    setSeen(value);
    setText(toPct(value));
  }
  return (
    <input type="text" inputMode="decimal" className={num} value={text} disabled={disabled} aria-label={label} data-testid={testId}
      onChange={(e) => {
        const next = fromPct(e.target.value);
        setText(e.target.value);
        setSeen(next);
        onChange(next);
      }} />
  );
}

/**
 * @param {Object} props
 * @param {Object|null} props.channel the detector settings {coveragePct, minBars, minWidthPct, minAgeBars}
 * @param {(channel: Object) => void} props.onChange
 * @param {Object} [props.channelMeta] meta.channel (defaults, ranges, help)
 * @param {string} [props.side] '' for a + Channel condition, 'left' / 'right' … for an operand (labels, test ids)
 * @param {boolean} [props.sameAsPrevious] equal to the previous channel settings of the strategy
 * @param {boolean|string} [props.errorOpen] a server error names the block (or its field)
 * @param {(() => void)|null} [props.onApplyToAll] copy the settings into every channel condition
 * @param {boolean} [props.inFilter] an operand of a screener filter: its settings are not the filter's
 * @param {string} [props.tf] the channel's timeframe (RUN / DAY / WEEK): which number of the strategy it uses
 * @param {boolean} props.disabled
 */
export default function ChannelDetectorBlock({
  channel, onChange, channelMeta = DEFAULT_CHANNEL_META, side = '', sameAsPrevious = false, errorOpen = false,
  onApplyToAll = null, inFilter = false, tf = 'RUN', disabled = false,
}) {
  // one Min channel width per strategy: the strategy decides, the block only shows its number (designer §4)
  const minWidth = useChannelMinWidth();
  const strategyText = !inFilter && minWidth?.decides ? strategyMinWidthText(minWidth, tf) : '';
  // a screener filter (stage 4, designer_channel_min_width_filters_v1 §3): the filter's Min Width, read-only here
  const filterWidth = inFilter && minWidth?.source === 'filter' ? minWidth : null;
  const sharedWidth = !!strategyText || !!filterWidth;
  const meta = channelMeta || DEFAULT_CHANNEL_META;
  const help = meta.help || CHANNEL_HELP;
  const ch = channel || {};
  const spec = channelSpecOf({ channel }, meta.defaults);
  const setSpec = (k, v) => onChange({ ...spec, ...ch, [k]: v });
  const idOf = (s) => (side ? `${side}-${s}` : s);
  const ariaOf = (s) => (side ? `${side} ${s}` : s);

  const fields = CHANNEL_KEYS.filter((k) => !(sharedWidth && k === 'minWidthPct')).map((k) => {
    const d = DETECTOR_FIELDS[k];
    const r = meta.ranges?.[k] || {};
    const control = d.percent ? (
      <span className="inline-flex items-center gap-1">
        <PercentInput value={ch[k] ?? spec[k]} disabled={disabled} label={ariaOf(d.aria)} onChange={(v) => setSpec(k, v)}
          testId={idOf(`channel-${k}`)} />
        %
      </span>
    ) : (
      <input type="number" step="1" min="0" className={num} value={ch[k] ?? spec[k]} disabled={disabled}
        onChange={(e) => setSpec(k, e.target.value)} aria-label={ariaOf(d.aria)} data-testid={idOf(`channel-${k}`)} />
    );
    return {
      key: k,
      label: help[`field.${k}`] || k,
      summaryLabel: d.summaryLabel,
      unitSuffix: d.unitSuffix,
      display: d.percent ? pctText : undefined,
      tooltip: help[k],
      value: ch[k] ?? spec[k],
      defaultValue: meta.defaults?.[k],
      min: r.min,
      max: r.max,
      minInclusive: !r.minExclusive,
      maxExclusive: !!r.maxExclusive,
      integer: !!r.integer,
      linkedValue: null,
      link: null,
      render: () => control,
      reset: () => setSpec(k, meta.defaults?.[k]),
    };
  });

  return (
    <ParamBlock
      id={idOf('channel-detector')}
      legacyTestId={idOf('channel-detector')}
      title="Channel detector"
      tooltip={inFilter ? FILTER_CHANNEL_TEXTS.detector : help.detector}
      defaultsText="default settings"
      changedTitle="Changed from defaults"
      fields={fields}
      sameAsPrevious={sameAsPrevious}
      errorOpen={errorOpen}
      tail={filterTail(filterWidth) || (strategyText ? [`min width ${strategyText} (strategy)`] : [])}
      topSlot={filterWidth ? () => (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600" data-testid={idOf('channel-filter-width')}>
          {filterWidth.invalid ? (
            <span className="text-red-600" data-testid={idOf('channel-filter-width-invalid')}>Min width: fix it in Detector params</span>
          ) : (
            <>
              <span>Min width <b className="font-medium text-gray-800">{filterWidth.text}</b></span>
              <span className="text-gray-500">set in Detector params</span>
            </>
          )}
          <button type="button" className="text-xs text-blue-700 hover:underline" onClick={() => filterWidth.focusSetting?.()}
            data-testid={idOf('channel-filter-width-change')}>Change</button>
        </div>
      ) : strategyText ? () => (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600" data-testid={idOf('channel-strategy-width')}>
          <span>Min width <b className="font-medium text-gray-800">{strategyText}</b></span>
          <span className="text-gray-500">set for the whole strategy</span>
          <button type="button" className="text-xs text-blue-700 hover:underline" onClick={() => minWidth.focusSetting(tf)}
            data-testid={idOf('channel-strategy-width-change')}>Change</button>
        </div>
      ) : null}
      onApplyToAll={onApplyToAll}
      applyLabel="Apply to all channel conditions in this strategy"
      applyTooltip={strategyText ? 'Copy coverage, min length and min age into every channel condition of this strategy.' : help.applyToAll}
      disabled={disabled}
      footer={(
        <span className="text-xs text-gray-500">
          {inFilter ? FILTER_CHANNEL_TEXTS.footer : (
            <>
              Not a threshold: these params are fixed, never swept. Bar t sees the channel tree built up to bar t−1, replayed from
              the ticker&apos;s first stored DAY bar, so the strategy may show other channels than the Channel Explorer / screener on a short window.
            </>
          )}
        </span>
      )}
    />
  );
}
