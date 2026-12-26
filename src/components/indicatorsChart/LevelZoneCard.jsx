// src/components/indicatorsChart/LevelZoneCard.jsx
//
// The card of the level zone selected on the Indicators Chart (TASK_level_zone_hover_select §1.2):
// the zone's characteristics as of the map's date (GET /api/levels/{ticker}/as-of, LevelZoneDTO)
// and its touches, the touch list collapsed when it is long.
import { formatBarKey } from '../charts/workspace/bars';
import { levelZoneExtras } from '../../utils/levelZones';
import { isLongerTimeframe, timeframeLabel } from '../../api/timeframes';

/** Above this many touches the list starts collapsed. */
const TOUCHES_OPEN_MAX = 6;

const fmt = (v, digits = 2) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '–' : Number(v).toFixed(digits));

const SOURCE_HINT = "The timeframe of the touch: the chart's own or Week. For Week the date is the week's last bar.";

// The codes of a zone in words; a code of a newer server is shown in lower case without underscores
const WORDS = Object.freeze({
  ACTIVE: 'Active',
  FROM_BELOW: 'From below',
  FROM_ABOVE: 'From above',
  PIVOT: 'Swing',
  FLIP_SUPPORT: 'Held as support',
  REJECT_AT_RESISTANCE: 'Rejected at resistance',
});
const words = (code) => (code ? WORDS[code] || String(code).toLowerCase().replace(/_/g, ' ') : '–');

/** The timeframe a touch is shown with: a bar of the chart is never shorter than the chart's own timeframe. */
const touchTimeframe = (touch, chartTf) => (!touch.sourceTf || isLongerTimeframe(chartTf, touch.sourceTf) ? chartTf : touch.sourceTf);

/**
 * @param {Object} props
 * @param {Object} props.zone - LevelZoneDTO
 * @param {string} props.timeframe - the chart timeframe (date format)
 * @param {string|null} [props.asOf] - the bar the zone map is as of
 * @param {() => void} props.onClose
 */
export default function LevelZoneCard({ zone, timeframe, asOf = null, onClose }) {
  const touches = Array.isArray(zone.touches) ? zone.touches : [];
  const date = (d) => (d ? formatBarKey(d, timeframe) : '–');
  const hasDistance = zone.distanceAtr !== null && zone.distanceAtr !== undefined && Number.isFinite(Number(zone.distanceAtr));
  // Level range zones stage 2: pass-through crossings and the raw touch band, only when not default.
  const extras = levelZoneExtras(zone);
  return (
    <div className="ic-zone-card" data-testid="ic-zone-card">
      <div className="ic-zone-card__head">
        <strong>Selected level zone</strong>
        {asOf && <span data-testid="ic-zone-card-asof">· map as of {date(asOf)}</span>}
        <span className="ic-zone-card__range" data-testid="ic-zone-card-range">{fmt(zone.low)}–{fmt(zone.high)}</span>
        {zone.status && <span className="ta-ch-badge">{words(zone.status)}</span>}
        <button type="button" className="ic-chip__btn" onClick={onClose} title="Clear the selection (Esc)" aria-label="Clear the zone selection">×</button>
      </div>
      <div className="ic-zone-card__grid">
        <span>center <b>{fmt(zone.center)}</b></span>
        <span>strength <b>{fmt(zone.strength)}</b></span>
        <span>touches <b>{zone.touchCount ?? '–'}</b></span>
        <span>first touch <b>{date(zone.firstTouch)}</b></span>
        <span>last touch <b>{date(zone.lastTouch)}</b></span>
        {hasDistance && <span>distance <b>{fmt(zone.distanceAtr)} ATR</b></span>}
        <span>
          ATR <b>{fmt(zone.atrValue)}</b>
          {zone.atrDate && <> as of {date(zone.atrDate)}</>}
        </span>
        {extras.crossings && <span data-testid="ic-zone-card-crossings">{extras.crossings}</span>}
        {extras.rawBand && <span data-testid="ic-zone-card-rawband">{extras.rawBand}</span>}
      </div>
      {touches.length > 0 && (
        <details className="ic-zone-card__touches" open={touches.length <= TOUCHES_OPEN_MAX}>
          <summary>{touches.length} touch{touches.length === 1 ? '' : 'es'}</summary>
          <table>
            <thead>
              <tr><th>Date</th><th title={SOURCE_HINT}>Source</th><th>Side</th><th>Kind</th><th>Price</th><th>Bounce, ATR</th></tr>
            </thead>
            <tbody>
              {touches.map((t, i) => (
                <tr key={`${t.touchDate}|${t.sourceTf}|${i}`}>
                  <td>{t.touchDate ? formatBarKey(t.touchDate, touchTimeframe(t, timeframe)) : '–'}</td>
                  <td>{timeframeLabel(touchTimeframe(t, timeframe))}</td>
                  <td>{words(t.side)}</td>
                  <td>{words(t.kind)}</td>
                  <td>{fmt(t.price)}</td>
                  <td>{fmt(t.bounceAtr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
