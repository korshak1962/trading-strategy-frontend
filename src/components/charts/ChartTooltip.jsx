// src/components/charts/ChartTooltip.jsx
import { useLayoutEffect, useRef } from 'react';
import { formatDate, formatSigned, formatSignedPercent } from '../../utils/formatters';
import { fmtExchangeIntl } from '../../utils/dates';
import { voteText, VOTE_COLORS, blockedByText } from '../signals/signalPanes';
import { truncateLabel } from '../../utils/indicatorSeries';
import { readsPeriodBefore, tradeChannelTitle } from '../../utils/channelLayer';
import { panelDate } from '../../utils/barChannels';
import { periodSoFar } from '../../api/timeframes';
import { conditionLine, ruleHead, ruleSummary } from '../../utils/ruleChecklist';
import { toneColor } from '../../utils/intervals';
import { placeTooltip, TOOLTIP_MARGIN_PX } from '../../utils/tooltipPlacement';

// m7: a signal comment (a constructed rule's text) is cut to this many characters in the tooltip.
const COMMENT_MAX = 160;

// Bar timestamp in the exchange wall clock (decision 0.18): price.date is a UTC-faked Date.
const TOOLTIP_TS_FORMAT = { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' };

const pnlClass = (value) => (value >= 0 ? 'chart-tooltip-positive' : 'chart-tooltip-negative');
const shortDate = (date) => formatDate(date, false);

/**
 * Tooltip body for the Individual Trade PnL pane: the trade(s) whose bar is under the cursor.
 */
const TradeTooltipBody = ({ date, trades, legLabel }) => (
  <>
    <div style={{ fontWeight: 'bold', marginBottom: '5px' }}>{shortDate(date)}</div>
    {trades.length === 0 && <div className="chart-tooltip-muted">No trade at this date{legLabel}</div>}
    {trades.map((trade, index) => {
      const pct = trade.openPrice ? trade.pnl / trade.openPrice : null;
      return (
        <div key={index} className={index > 0 ? 'chart-tooltip-section' : undefined}>
          <div>
            {trade.type} trade PnL:{' '}
            <span className={pnlClass(trade.pnl)} style={{ fontWeight: 'bold' }}>
              {formatSigned(trade.pnl)}{pct !== null && ` (${formatSignedPercent(pct)})`}
            </span>
          </div>
          <div className="chart-tooltip-muted">
            {shortDate(trade.openDate)} @ {trade.openPrice.toFixed(2)} → {shortDate(trade.closeDate)} @ {trade.closePrice.toFixed(2)}
          </div>
        </div>
      );
    })}
  </>
);

/**
 * Tooltip body for the Cumulative PnL pane: realized total at the bar under the cursor.
 */
const CumulativeTooltipBody = ({ date, value, closedCount, legLabel }) => (
  <>
    <div style={{ fontWeight: 'bold', marginBottom: '5px' }}>{shortDate(date)}</div>
    <div>
      Cumulative PnL:{' '}
      <span className={pnlClass(value)} style={{ fontWeight: 'bold' }}>{formatSigned(value)}</span>
    </div>
    <div className="chart-tooltip-muted">
      {closedCount} closed trade{closedCount === 1 ? '' : 's'} so far{legLabel}
    </div>
  </>
);

// --- Shared row helpers ---
const fmtPx = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const fmtBarDate = (ms) => (Number.isFinite(ms) ? fmtExchangeIntl(ms, TOOLTIP_TS_FORMAT) : '–');
const fmtBand = (low, high) => (Number.isFinite(low) && Number.isFinite(high) ? `${fmtPx(low)}–${fmtPx(high)}` : '–');
const Row = ({ label, children, testId }) => (
  <div data-testid={testId}>{label}: <span style={{ float: 'right', marginLeft: 12 }}>{children}</span></div>
);

// --- Level zone details (utils/levelZones.js describeZone), screener
// TASK_level_lines_always_zone_hover_fullscreen.md §F2 ---
// At most this many zone blocks per tooltip; the rest are counted ("+N more zones").
const ZONE_TOOLTIP_MAX = 2;
const fmtFixed = (v, digits = 2) => (Number.isFinite(v) ? v.toFixed(digits) : '–');
const fmtSignedFixed = (v, digits) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;

const zonePositionText = (position) => {
  if (!position) return '–';
  if (position.side === 'contains') return 'contains previous close';
  const atr = Number.isFinite(position.atr) ? `${fmtSignedFixed(position.atr, 1)} ATR ` : '';
  const pct = Number.isFinite(position.pct) ? `(${fmtSignedFixed(position.pct * 100, 1)}%)` : '';
  return `${position.side}, ${atr}${pct}`.trim();
};

const zoneStrengthText = (zone) => {
  if (!Number.isFinite(zone.strength)) return '–';
  const gate = Number.isFinite(zone.strengthGate) ? ` (gate ${zone.strengthGate})` : '';
  return `${zone.strength.toFixed(2)}${zone.strengthExact ? '' : ' at segment start'}${gate}`;
};

const zoneTouchesText = (zone) => {
  if (!Number.isFinite(zone.touchCount)) return '–';
  const min = Number.isFinite(zone.minTouches) ? ` (min ${zone.minTouches})` : '';
  const flips = Number.isFinite(zone.flipCount) ? `, flips ${zone.flipCount}` : '';
  return `${zone.touchCount}${min}${flips}`;
};

const zoneTrackerText = (armed) => {
  if (armed === true) return 'armed (can break out)';
  if (armed === false) return 'not armed (waiting / traded)';
  return '–';
};

/**
 * '250 bars to 2023-11-02: up 2 / down 1 / failed 0, last 2023-10-05' - the zone's breakout history
 * over the 250 bars up to the segment's `from` (level range zones stage 2; absent when the
 * strategy keeps none, and then not shown).
 */
const zoneBreakoutsText = (zone) => {
  const b = zone.breakouts;
  const last = Number.isFinite(b.lastMs) ? `, last ${fmtBarDate(b.lastMs)}` : '';
  return `250 bars to ${fmtBarDate(zone.fromMs)}: up ${b.up} / down ${b.down} / failed ${b.failed}${last}`;
};

/** One hovered level zone: every characteristic the backend sends plus the derived values. */
const ZoneSection = ({ zone }) => {
  const kind = zone.strong === true ? 'strong' : zone.strong === false ? 'weak' : null;
  return (
    <div className="chart-tooltip-section chart-tooltip-zone" data-testid="zone-tooltip-section">
      <div style={{ fontWeight: 'bold' }}>
        Zone #{zone.zoneId ?? '–'}{kind ? `, ${kind}` : ''}
      </div>
      <Row label="Band">{fmtBand(zone.low, zone.high)}</Row>
      <Row label="Width">
        {fmtPx(zone.width)}{Number.isFinite(zone.widthAtr) ? ` (${zone.widthAtr.toFixed(2)} ATR)` : ''}
      </Row>
      <Row label="Center">{fmtPx(zone.center)}</Row>
      <Row label="Position">{zonePositionText(zone.position)}</Row>
      <Row label="Strength">{zoneStrengthText(zone)}</Row>
      <Row label="Touches">{zoneTouchesText(zone)}</Row>
      <Row label="First touch">{fmtBarDate(zone.firstTouchMs)}</Row>
      <Row label="Last touch">{fmtBarDate(zone.lastTouchMs)}</Row>
      <Row label="Breakout tracker">{zoneTrackerText(zone.armed)}</Row>
      {zone.breakouts && (
        <Row label="Breakouts" testId="zone-tooltip-breakouts">{zoneBreakoutsText(zone)}</Row>
      )}
      {zone.trigger === true && (
        <Row label="Breakout line">this zone sets it: {fmtFixed(zone.breakoutLine)}</Row>
      )}
      <Row label="Fail / support line">{fmtPx(zone.failLine)}</Row>
      <Row label="State valid">
        {Number.isFinite(zone.fromMs)
          ? `${fmtBarDate(zone.fromMs)} – ${Number.isFinite(zone.toMs) ? fmtBarDate(zone.toMs) : 'last bar'}`
          : '–'}
      </Row>
    </div>
  );
};

/** The hovered zones, lowest first (already sorted by the caller), capped at ZONE_TOOLTIP_MAX. */
const ZoneSections = ({ zones }) => {
  if (!zones || zones.length === 0) return null;
  const shown = zones.slice(0, ZONE_TOOLTIP_MAX);
  const more = zones.length - shown.length;
  return (
    <>
      {shown.map((zone, index) => <ZoneSection key={`${zone.zoneId}-${index}`} zone={zone} />)}
      {more > 0 && <div className="chart-tooltip-muted">+{more} more zone{more === 1 ? '' : 's'} here</div>}
    </>
  );
};

// Constructed chart layers: "Entry" / "Exit" of a trade channel, by leg.
const TRADE_CHANNEL_SIDE = Object.freeze({ ENTRY: 'Entry', EXIT: 'Exit' });

/**
 * The trade channels read on the hovered bar (chartDataDTO.tradeChannels): per entry the side and
 * rules, the channel (TF, level, start), every value the rule compared with its bound (the
 * backend's displayText, exactly as evaluated) and the note (no channel condition / no channel).
 */
const tradeChannelHead = (tc) => {
  const side = TRADE_CHANNEL_SIDE[tc.side] || tc.side || '';
  const leg = tc.leg === 'SHORT' ? ' short' : '';
  const rules = Array.isArray(tc.rules) && tc.rules.length > 0 ? ` · ${tc.rules.join(', ')}` : '';
  return `${side}${leg}${rules}`;
};

// A reversal bar carries the same channel twice (long exit + short entry, or the mirror): one
// block, both heads.
const sameChannelRead = (a, b) => a.strategyKey === b.strategyKey && a.channelTf === b.channelTf
  && a.depth === b.depth && a.startDate === b.startDate && a.note?.code === b.note?.code
  && JSON.stringify((a.values || []).map((v) => v.displayText)) === JSON.stringify((b.values || []).map((v) => v.displayText));

export const TradeChannelSections = ({ tradeChannels, withStrategy }) => {
  if (!tradeChannels || tradeChannels.length === 0) return null;
  const groups = [];
  tradeChannels.forEach((tc) => {
    const g = groups.find((x) => sameChannelRead(x.tc, tc));
    if (g) g.heads.push(tradeChannelHead(tc));
    else groups.push({ tc, heads: [tradeChannelHead(tc)] });
  });
  return groups.map(({ tc, heads }, index) => {
    const hasLines = Array.isArray(tc.upper) && tc.upper.length > 1;
    return (
      <div key={`tc-${index}`} className="chart-tooltip-section" data-testid="tooltip-trade-channel">
        <div style={{ fontWeight: 'bold' }}>
          Trade channel: {heads.join(' / ')}
        </div>
        {withStrategy && tc.strategyName && <div className="chart-tooltip-muted">{tc.strategyName}</div>}
        {hasLines && <div>{tradeChannelTitle(tc)}</div>}
        {hasLines && tc.parentUsed && (
          <div className="chart-tooltip-muted">a deeper channel was younger than Min age</div>
        )}
        {hasLines && tc.startDate && (
          <div className="chart-tooltip-muted">
            started {panelDate(tc.startDate, tc.channelTf)}{tc.startedBeforeWindow ? ' (before the window)' : ''}
          </div>
        )}
        {(tc.values || []).map((v, i) => (
          <div key={`v-${i}`}>
            {(tc.rules || []).length > 1 && v.rule ? `${v.rule}: ` : ''}{v.displayText} ✓
            {v.provisional && <span className="chart-tooltip-muted"> ({readsPeriodBefore(tc) ? periodSoFar(tc.channelTf) : 'bar not closed yet'})</span>}
          </div>
        ))}
        {tc.note?.text && <div className="chart-tooltip-muted">{tc.note.text}</div>}
      </div>
    );
  });
};

/** Signals mode vote strip: the vote run under the cursor and its bar range. */
const VoteTooltipBody = ({ vote, longOnly }) => {
  if (!vote) return <div className="chart-tooltip-muted">No vote here (warm-up)</div>;
  return (
    <>
      <div style={{ fontWeight: 'bold', marginBottom: '5px' }}>
        <span className="vote-swatch" style={{ backgroundColor: VOTE_COLORS[vote.type] || 'var(--chart-vote-missing)' }} />
        Vote: {voteText(vote.type, longOnly)}
      </div>
      <div className="chart-tooltip-muted">
        {fmtBarDate(vote.barStartMs ?? vote.startMs)} – {fmtBarDate(vote.barEndMs ?? vote.endMs)}
      </div>
    </>
  );
};

/**
 * Rule checklist of the hovered bar (constructed strategies, utils/ruleChecklist.js checklistAt):
 * per strategy (named when there are several), per rule "R1 Buy: pass · fired", then per condition
 * "✓ Close is above SMA 50: 412.30 vs 401.80" / "– …: not evaluated: warming up".
 */
export const ChecklistSections = ({ checklist }) => {
  if (!Array.isArray(checklist) || checklist.length === 0) return null;
  const named = checklist.length > 1;
  return (
    <div className="chart-tooltip-checklist" data-testid="rule-checklist">
      <div style={{ fontWeight: 'bold' }}>Rule checklist:</div>
      {checklist.map((s) => (
        <div key={s.strategyKey}>
          {named && <div className="chart-tooltip-checklist__strategy">{s.strategyName}</div>}
          {s.channelWidthText && <div className="chart-tooltip-muted" data-testid="checklist-channel-width">{s.channelWidthText}</div>}
          {s.rules.map((r) => (
            <div key={r.rule} className={`chart-tooltip-checklist__rule${r.fired ? ' chart-tooltip-checklist__rule--fired' : ''}`}>
              <div className={`chart-tooltip-checklist__head chart-tooltip-checklist--${r.code || 'none'}`}>{ruleHead(r)}</div>
              {r.conditions.map((c) => (
                <div key={c.index} className={`chart-tooltip-checklist__cond chart-tooltip-checklist--${c.code || 'none'}`}>
                  {conditionLine(c)}
                  {c.fromFilter && <span className="chart-tooltip-muted"> (from filter {c.fromFilter})</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

/** The checklist of a tooltip without room for the conditions: one line per rule. */
const ChecklistSummary = ({ checklist }) => (
  <div className="chart-tooltip-checklist chart-tooltip-brief-only" data-testid="rule-checklist-summary">
    <div style={{ fontWeight: 'bold' }}>Rule checklist:</div>
    {checklist.map((s) => (
      <div key={s.strategyKey} className="chart-tooltip-checklist__summary">
        {checklist.length > 1 && <div className="chart-tooltip-checklist__strategy">{s.strategyName}</div>}
        {s.rules.map((r) => (
          <div key={r.rule} className={`chart-tooltip-checklist__rule${r.fired ? ' chart-tooltip-checklist__rule--fired' : ''}`}>
            <div className={`chart-tooltip-checklist__head chart-tooltip-checklist--${r.code || 'none'}`}>{ruleSummary(r)}</div>
          </div>
        ))}
      </div>
    ))}
  </div>
);

// Gap between the cursor and the tooltip, px.
const TOOLTIP_OFFSET_PX = 15;
// How much the docked tooltip shows (data-fit, ReporterStyleChart.css): everything; one line per rule and
// no signal texts; also no trade channel blocks. What is left out is in the panel a click opens.
const FITS = ['full', 'brief', 'briefest'];
// A fuller tooltip comes back only with this much room to spare, so it does not alternate bar by bar
const FIT_SLACK_PX = 30;

/** Sets the fullest content that fits the pane's height; returns its index in FITS. */
const fitToPane = (el, area, previousFit, hasChecklist) => {
  const roomY = area.bottom - area.top - 2 * TOOLTIP_MARGIN_PX;
  // Wider than this it could not stay clear of a cursor in the middle of the pane
  const roomX = (area.right - area.left) / 2 - 3 * TOOLTIP_MARGIN_PX;
  let fit = 0;
  for (; fit < FITS.length; fit += 1) {
    el.dataset.fit = FITS[fit];
    const slack = fit < previousFit ? FIT_SLACK_PX : 0;
    const wide = fit === 0 && hasChecklist && el.offsetWidth > roomX;
    if (!wide && el.offsetHeight <= roomY - slack) return fit;
  }
  return FITS.length - 1;
};

/**
 * ChartTooltip component for displaying data on hover. The body depends on the pane under the
 * cursor (`tooltipData.kind`): 'trade' -> trade PnL, 'cumulative' -> cumulative PnL, 'vote' ->
 * a Signals mode vote, anything else -> the bar's OHLCV + hovered level zones + indicators + signals.
 * @param {Object} props - Component props
 * @param {Object} props.tooltipData - Data to display in tooltip
 * @param {string} [props.tooltipData.kind] - 'price' (default) | 'trade' | 'cumulative' | 'vote'
 * @param {Object} props.tooltipData.price - Price data ('price' kind)
 * @param {Array} props.tooltipData.signals - Signals at this point ('price' kind)
 * @param {Array<{name: string, value: number, color: string}>} props.tooltipData.indicators -
 *   visible indicator values at this point, in picker order ('price' kind)
 * @param {Object} props.tooltipData.position - {x, y} cursor position relative to the container
 * @param {boolean} [props.tooltipData.flip] - place the tooltip left of the cursor (right edge)
 * @param {Array<Object>} [props.tooltipData.zones] - hovered level zones (levelZones.js describeZone),
 *   appended as zone blocks ('price' kind)
 * @param {Object} [props.tooltipData.dock] - price pane: the tooltip goes to the pane corner with the
 *   fewest candles under it instead of beside the cursor (utils/tooltipPlacement.js): {origin: {x, y} of
 *   the pane in the container, area, candles, cursor}
 *   Docked, it shows less (data-fit) when all of it would be taller than the pane, and says so.
 * @param {boolean} [props.priceOnly] - the price-only view: a click opens no panel there
 * Near the bottom edge (of the chart container or the viewport, whichever is higher) the tooltip
 * opens above the cursor instead, so it never runs off-screen (matters most in fullscreen).
 * @returns {JSX.Element|null}
 */
const ChartTooltip = ({ tooltipData, priceOnly = false }) => {
  const tooltipRef = useRef(null);
  // The pane corner used last (kept while it stays about as good, also across a short mouse-out)
  const cornerRef = useRef(null);
  const fitRef = useRef(0);
  // The smallest size (an ordinary bar's) and the largest width seen in this pane with the same kind of content
  const usualRef = useRef({ key: null, width: 0, height: 0, widest: 0 });
  // After every render: flip up when the tooltip would pass the bottom edge. Written straight to
  // the DOM (not state) so a mouse move costs no second render; it runs after React applied
  // `top`, so it always overrides it with the right value.
  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!el || !tooltipData) return;
    const parent = el.offsetParent;
    if (!parent) return;
    const { dock } = tooltipData;
    const y = tooltipData.position.y;
    const parentRect = parent.getBoundingClientRect();
    el.style.maxHeight = ''; // measure the natural height (the cap below is from the previous move)
    delete el.dataset.clipped;
    if (dock) fitRef.current = fitToPane(el, dock.area, fitRef.current, tooltipData.checklist?.length > 0);
    else delete el.dataset.fit;
    const height = el.offsetHeight;
    const bottomLimit = Math.min(parentRect.bottom, window.innerHeight) - parentRect.top;
    const topLimit = Math.max(0, -parentRect.top); // keep the head on screen / inside the chart too
    let top = y + TOOLTIP_OFFSET_PX;
    if (dock) {
      const { area } = dock;
      const width = el.offsetWidth;
      const key = [tooltipData.checklist?.length > 0, ...[area.left, area.top, area.right, area.bottom].map(Math.round)].join();
      const seen = usualRef.current;
      usualRef.current = seen.key === key
        ? { key, width: Math.min(seen.width, width), height: Math.min(seen.height, height), widest: Math.max(seen.widest, width) }
        : { key, width, height, widest: width };
      const place = placeTooltip({
        area, usualSize: usualRef.current, widest: usualRef.current.widest, candles: dock.candles, cursor: dock.cursor, previous: cornerRef.current,
        size: { width, height },
      });
      cornerRef.current = place.corner;
      el.style.left = `${Math.max(0, dock.origin.x + place.left)}px`;
      top = Math.max(topLimit, Math.min(dock.origin.y + place.top, bottomLimit - height));
    } else if (top + height > bottomLimit) {
      top = Math.max(topLimit, y - TOOLTIP_OFFSET_PX - height);
    }
    el.style.top = `${top}px`;
    // m7: a tooltip taller than the chart (long rule texts) never runs past its top or bottom edge
    const room = bottomLimit - top;
    el.style.maxHeight = room > 0 ? `${room}px` : '';
    const clipped = room > 0 && height > room;
    el.style.overflow = clipped ? 'hidden' : '';
    if (clipped) el.dataset.clipped = 'true';
  });

  if (!tooltipData) return null;

  const { kind = 'price', position, flip, zones } = tooltipData;
  const { x, y } = position;
  // Docked: placed by the effect above, from the tooltip's measured size
  const style = tooltipData.dock ? { position: 'absolute', left: 0, top: 0 } : {
    position: 'absolute',
    left: flip ? x - TOOLTIP_OFFSET_PX : x + TOOLTIP_OFFSET_PX,
    top: y + TOOLTIP_OFFSET_PX,
    transform: flip ? 'translateX(-100%)' : undefined
  };
  const hasZones = Array.isArray(zones) && zones.length > 0;
  const hasTradeChannels = Array.isArray(tooltipData.tradeChannels) && tooltipData.tradeChannels.length > 0;
  const hasChecklist = Array.isArray(tooltipData.checklist) && tooltipData.checklist.length > 0;
  const className = `chart-tooltip${hasZones || hasTradeChannels || hasChecklist ? ' chart-tooltip--zones' : ''}${hasChecklist ? ' chart-tooltip--checklist' : ''}`;

  if (kind === 'trade') {
    return (
      <div ref={tooltipRef} className="chart-tooltip" style={style}>
        <TradeTooltipBody date={tooltipData.date} trades={tooltipData.trades} legLabel={tooltipData.legLabel} />
      </div>
    );
  }

  if (kind === 'cumulative') {
    return (
      <div ref={tooltipRef} className="chart-tooltip" style={style}>
        <CumulativeTooltipBody
          date={tooltipData.date}
          value={tooltipData.value}
          closedCount={tooltipData.closedCount}
          legLabel={tooltipData.legLabel}
        />
      </div>
    );
  }

  if (kind === 'vote') {
    return (
      <div ref={tooltipRef} className="chart-tooltip" style={style}>
        <VoteTooltipBody vote={tooltipData.vote} longOnly={tooltipData.longOnly} />
      </div>
    );
  }

  const { price, signals, indicators } = tooltipData;
  // Something a shorter tooltip leaves out
  const hasDetails = hasChecklist || hasTradeChannels || signals.some((s) => s.displayComment || s.comment);
  return (
    <div ref={tooltipRef} className={className} style={style}>
      <div style={{ fontWeight: 'bold', marginBottom: '5px' }}>
        {fmtExchangeIntl(price.date, TOOLTIP_TS_FORMAT)}
      </div>
      <div className="chart-tooltip-ohlc">
        <div>Open: <span style={{ float: 'right' }}>{price.open.toFixed(2)}</span></div>
        <div>High: <span style={{ float: 'right' }}>{price.high.toFixed(2)}</span></div>
        <div>Low: <span style={{ float: 'right' }}>{price.low.toFixed(2)}</span></div>
        <div>Close: <span style={{ float: 'right' }}>{price.close.toFixed(2)}</span></div>
        <div>Volume: <span style={{ float: 'right' }}>{price.volume.toLocaleString()}</span></div>
      </div>

      {/* Yield interval of the bar, while the shading is on */}
      {tooltipData.interval && (
        <div className="chart-tooltip-section" data-testid="tooltip-interval">
          <div>
            {tooltipData.interval.tone && <span className="vote-swatch" style={{ backgroundColor: toneColor(tooltipData.interval.tone) }} />}
            {tooltipData.interval.label}
            {tooltipData.interval.value && <span style={{ float: 'right', marginLeft: 12 }}>{tooltipData.interval.value}</span>}
          </div>
          {tooltipData.interval.note && <div className="chart-tooltip-muted">{tooltipData.interval.note}</div>}
        </div>
      )}

      {/* Hovered level zones (before the indicators) */}
      <ZoneSections zones={zones} />

      {/* Visible indicator values, each with the same colour dot as its line / picker chip */}
      {(indicators || []).map(({ name, value, text, color, note, title }, index) => (
        <div key={`${name}-${index}`}>
          <span
            style={{
              display: 'inline-block',
              width: 8,
              height: 8,
              borderRadius: 2,
              backgroundColor: color,
              marginRight: 5,
              verticalAlign: 'middle'
            }}
          />
          <span title={title || name}>{truncateLabel(name)}</span>: <span style={{ float: 'right' }}>{text ?? Number(value).toFixed(2)}</span>
          {/* Constructed rule value: week so far / not closed yet */}
          {note && <div className="chart-tooltip-muted" style={{ paddingLeft: 13 }}>{note}</div>}
        </div>
      ))}

      {/* Show signals if available */}
      {signals.length > 0 && (
        <div style={{ marginTop: '5px', paddingTop: '5px', borderTop: '1px solid var(--chart-divider)' }}>
          <div className="chart-tooltip-full-only" style={{ fontWeight: 'bold' }}>Signals:</div>
          {signals.map((signal, index) => (
            <div key={index} style={{
              color: signal.type === 'LongBlock'
                ? 'var(--chart-signal-muted-text)'
                : signal.type.includes('Long')
                  ? (signal.type === 'LongOpen' ? 'var(--chart-long-open-text)' : 'var(--chart-long-close-text)')
                  : (signal.type === 'ShortOpen' ? 'var(--chart-short-open-text)' : 'var(--chart-short-close-text)')
            }}>
              {signal.type} @ {signal.price.toFixed(2)}
              {/* Signals mode: a strategy signal the merge did not execute / the merged trade's sources */}
              {signal.reason === 'OUTSIDE_WINDOW'
                ? <span className="chart-tooltip-muted"> (not executed — before trade start)</span>
                : signal.executed === false && (
                  <span className="chart-tooltip-muted">
                    {/* a PD LongOpen that lost the bar to a constructed strategy's LongBlock */}
                    {blockedByText(signal.blockedBy) ? ` (${blockedByText(signal.blockedBy)})` : ' (not executed in the merge)'}
                  </span>
                )}
              {Array.isArray(signal.sources) && signal.sources.length > 0 && (
                <div className="chart-tooltip-muted">from: {signal.sources.join(', ')}</div>
              )}
              {/* Stage B: the plain-English twin when the backend sends one, else the code comment */}
              {(signal.displayComment || signal.comment) && (
                <div className="chart-tooltip-full-only" style={{ fontSize: '0.8em' }}>{truncateLabel(signal.displayComment || signal.comment, COMMENT_MAX)}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Rule checklist of the constructed strategies on this bar */}
      <div className="chart-tooltip-full-only"><ChecklistSections checklist={tooltipData.checklist} /></div>
      {hasChecklist && <ChecklistSummary checklist={tooltipData.checklist} />}

      {/* Trade channels read on this bar (constructed strategy with channel conditions) */}
      <div className="chart-tooltip-trade-channels">
        <TradeChannelSections tradeChannels={tooltipData.tradeChannels} withStrategy={tooltipData.tradeChannelStrategyNames} />
      </div>

      {hasDetails && (
        <div className="chart-tooltip-muted chart-tooltip-brief-only" data-testid="tooltip-more">
          {priceOnly ? 'For all details, leave this view and click the candle' : 'Click the candle for all details'}
        </div>
      )}
      <div className="chart-tooltip-clip-note">… more values than fit here</div>
    </div>
  );
};

export default ChartTooltip;
