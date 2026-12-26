// src/components/charts/BarDecisionPanel.jsx
//
// The panel under the price chart for the selected bar (a click on a candle or a signal): why there
// was a signal, or why there was none - the signal's reason, the channel the strategy read on that
// bar and the rule checklist of the bar.

import { forwardRef } from 'react';
import { ChecklistSections, TradeChannelSections } from './ChartTooltip';
import WaitingTime from './WaitingTime';
import { timeframeLabel } from '../../api/timeframes';
import { channelFetchTimeFrame, isConstructedSource } from '../../utils/channelLayer';
import { channelTfName, isLongerChannel, levelName, lineEnd, panelDate, readsAfterBar } from '../../utils/barChannels';

const px = (v) => (v === null ? '–' : v.toFixed(2));

/** "Day channel · current channel: 398.20 – 431.75 on this bar, started 2025-04-08". */
const ChannelLine = ({ title, upper, lower, startDate, endDate, readDate, note, timeframe }) => (
  <div>
    {title}: {px(lineEnd(lower))} – {px(lineEnd(upper))} {endDate ? `at its end ${panelDate(endDate, timeframe)}` : readDate ? `on ${panelDate(readDate, timeframe)}` : 'on this bar'}
    {startDate && <span className="chart-tooltip-muted">, started {panelDate(startDate, timeframe)}</span>}
    {note && <span className="chart-tooltip-muted"> ({note})</span>}
  </div>
);

/** One channel source of the selected bar: waiting for a click, loading, error, or what was read. */
const SourceLines = ({ result, runTimeFrame, named, onAsk, onCancel }) => {
  const { source, key, loading, startedAt, idle, error, entries, asOf } = result;
  const title = channelTfName(source, runTimeFrame);
  const timeframe = channelFetchTimeFrame(source);
  return (
    <div data-testid="bar-channel-source">
      {named && <div className="chart-tooltip-muted">{source.label}</div>}
      {loading && (
        <div className="chart-tooltip-muted" data-testid="bar-channel-loading">
          {title}: loading…<WaitingTime since={startedAt} />{' '}
          <button type="button" className="zoom-reset-btn" onClick={() => onCancel(key)}>Stop waiting</button>
        </div>
      )}
      {idle && (
        <div data-testid="bar-channel-idle">
          {title}:{' '}
          <button
            type="button"
            className="zoom-reset-btn"
            title="This channel takes a while to calculate, so it is not loaded for every bar you click"
            onClick={() => onAsk(key)}
          >
            Show the channel of this bar
          </button>
        </div>
      )}
      {error && (
        <div className="text-red-700">
          {title}: {error} <button type="button" className="zoom-reset-btn" onClick={() => onAsk(key)}>Try again</button>
        </div>
      )}
      {(entries || []).map((e, i) => (e.channel ? (
        <ChannelLine
          key={i}
          title={`${title} · ${levelName(e.level)}${e.offset ? ` · Bars back −${-e.offset}` : ''}`}
          upper={e.upper}
          lower={e.lower}
          startDate={e.channel.startDate}
          readDate={e.readDate}
          timeframe={timeframe}
          note={e.deeperTooYoung ? 'a deeper channel was younger than the strategy’s minimum' : null}
        />
      ) : <div key={i}>{title}: {e.missing}{e.readDate ? ` (read on ${panelDate(e.readDate, timeframe)})` : ''}</div>))}
      {asOf && (
        <div className="chart-tooltip-muted">
          as known after the close of {isLongerChannel(source) ? `the ${timeframeLabel(timeframe).toLowerCase()} of ` : ''}{panelDate(asOf, timeframe)}
          {readsAfterBar(source) && !isConstructedSource(source) ? ' (this strategy reads the channels after the bar itself)' : ''}
        </div>
      )}
    </div>
  );
};

/**
 * @param {Object} props
 * @param {string} props.title the bar's date
 * @param {Array<{type, text}>} props.reasons the signals of the bar with their reason ([] = none)
 * @param {Array} props.tradeChannels the trade channels its rules read (notes without lines included)
 * @param {Array<{title, upper, lower, startDate, endDate}>} props.recorded channels a class strategy recorded
 * @param {Array} props.sources useBarChannels results
 * @param {(key) => void} props.onAskChannel loads a source that waits for a click
 * @param {(key) => void} props.onCancelChannel stops waiting for a source
 * @param {Array} props.checklist checklistAt(...) of the bar
 * @param {string|null} props.runTimeFrame
 * @param {() => void} props.onClear
 */
const BarDecisionPanel = forwardRef(function BarDecisionPanel({
  title, reasons, tradeChannels, recorded, sources, checklist, runTimeFrame, onClear, onAskChannel, onCancelChannel,
}, ref) {
  const hasChannels = tradeChannels.length > 0 || recorded.length > 0 || sources.length > 0;
  return (
    <div className="bar-decision-panel" ref={ref} data-testid="bar-decision-panel">
      <div className="bar-decision-panel__head">
        <strong>{title}</strong>
        {reasons.length === 0 && <span>no signal on this bar</span>}
        <span className="chart-tooltip-muted">← / → previous / next bar, Esc clears</span>
        <button type="button" className="zoom-reset-btn bar-decision-panel__clear" onClick={onClear}>Clear selection</button>
      </div>
      {reasons.length === 1 && (
        <div data-testid="signal-reason"><strong>Signal reason:</strong> {reasons[0].text}</div>
      )}
      {reasons.length > 1 && (
        <div data-testid="signal-reason">
          <strong>Signal reasons (reversal):</strong>
          {reasons.map(({ type, text }, i) => (
            <div key={i} className="signal-reason-line"><strong>{type}:</strong> {text}</div>
          ))}
        </div>
      )}
      <div className="bar-decision-panel__body">
        {hasChannels && (
          <div data-testid="bar-channels">
            {tradeChannels.length > 0
              ? <TradeChannelSections tradeChannels={tradeChannels} withStrategy />
              : <strong>{reasons.length > 0 && recorded.length > 0 ? 'Channel the signal read:' : 'Channel on this bar:'}</strong>}
            {recorded.map((r, i) => <ChannelLine key={i} {...r} timeframe={runTimeFrame} />)}
            {sources.map((r, i) => (
              <SourceLines
                key={i}
                result={r}
                runTimeFrame={runTimeFrame}
                named={sources.length > 1}
                onAsk={onAskChannel}
                onCancel={onCancelChannel}
              />
            ))}
          </div>
        )}
        <ChecklistSections checklist={checklist} />
      </div>
    </div>
  );
});

export default BarDecisionPanel;
