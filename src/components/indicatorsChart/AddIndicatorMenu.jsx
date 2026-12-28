// src/components/indicatorsChart/AddIndicatorMenu.jsx
//
// "Add indicator" (TASK B2): every registry descriptor from GET /api/indicators/meta (no list of
// kinds in the frontend) plus the built-in Channels, Levels, Volume profile and Yield intervals overlays. A kind that does not run
// on the chart's timeframe is listed disabled with the reason; so is a kind that needs a benchmark
// when the ticker's market has none (CORR on a MOEX ticker: the benchmarks come from the meta).
// Descriptors with a `group` (interest rates) follow the others under its heading; the series that
// are for information only have a heading of their own.
import { Fragment, useEffect, useRef, useState } from 'react';
import { CHANNELS, INTERVALS, LEVELS, VOLUME_PROFILE } from './indicatorSet';
import { SHADING_HINT, US_ONLY_TEXT, hasIntervals } from '../../utils/intervals';
import { RATE_UNITS, benchmarkMarketIssue, unitLabel } from '../../api/indicatorCatalog';
import { timeframeLabel } from '../../api/timeframes';
import { INFO_ONLY_TEXT } from './rateSeries';

const unitText = (unit) => (RATE_UNITS.includes(unit) ? unitLabel(unit) : String(unit || '').toLowerCase().replace('_', ' '));

const INFO_GROUP = 'Rates (information only)';

/** `[{heading, title, items}]`: the plain indicators first (no heading), then each group in the registry's order. */
const menuGroups = (descriptors) => {
  const groups = new Map([[null, []]]);
  (descriptors || []).forEach((d) => {
    const heading = d.group || (d.infoOnly ? INFO_GROUP : null);
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading).push(d);
  });
  return [...groups].map(([heading, items]) => ({ heading, title: items[0]?.infoOnly ? INFO_ONLY_TEXT : undefined, items }));
};

/**
 * @param {Object} props
 * @param {Array} props.descriptors
 * @param {string} props.timeframe
 * @param {string|null} [props.ticker] - the chart's ticker (a kind with a benchmark needs one of its market)
 * @param {boolean} props.hasChannels
 * @param {boolean} props.hasLevels
 * @param {boolean} [props.hasVolumeProfile]
 * @param {boolean} [props.hasYieldIntervals]
 * @param {(kind: string) => void} props.onPick
 * @param {() => void} [props.onOpen] the menu is being opened
 */
export default function AddIndicatorMenu({
  descriptors, timeframe, ticker = null, hasChannels, hasLevels, hasVolumeProfile = false, hasYieldIntervals = false, onPick, onOpen,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const intervalsOffered = !ticker || hasIntervals(ticker);

  const pick = (kind) => { setOpen(false); onPick(kind); };

  return (
    <div className="ic-add" ref={rootRef}>
      <button
        type="button"
        className="ic-btn ic-btn--primary"
        onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!descriptors}
        data-testid="ic-add-indicator"
        title={descriptors ? 'Add an indicator to the chart' : 'Loading the indicator registry…'}
      >
        + Add indicator
      </button>
      {open && (
        <div className="ic-add__menu" role="menu" data-testid="ic-add-menu">
          {menuGroups(descriptors).map(({ heading, title, items }, g) => (
            <Fragment key={heading ?? ''}>
              {heading && g === 1 && <div className="ic-add__sep" />}
              {heading && <div className="ic-add__heading" title={title} data-testid="ic-add-heading">{heading}</div>}
              {items.map(d => {
                const supported = !timeframe || (d.runTimeframes || []).includes(timeframe);
                const marketIssue = supported ? benchmarkMarketIssue(d, ticker) : null;
                const ok = supported && !marketIssue;
                let why = null;
                if (!supported) why = `not supported on ${timeframeLabel(timeframe)} yet`;
                else if (marketIssue) why = 'no benchmark for this market';
                return (
                  <button
                    key={d.name}
                    type="button"
                    role="menuitem"
                    className="ic-add__item"
                    disabled={!ok}
                    onClick={() => pick(d.name)}
                    title={ok ? d.description : (marketIssue || `${d.displayName} is not supported on ${timeframeLabel(timeframe)} yet`)}
                    data-testid={`ic-add-${d.name}`}
                  >
                    <span>{(d.group && d.menuLabel) || d.displayName}</span>
                    <span className="ic-add__unit">{ok ? unitText(d.unit) : why}</span>
                  </button>
                );
              })}
            </Fragment>
          ))}
          <div className="ic-add__sep" />
          <button
            type="button" role="menuitem" className="ic-add__item" disabled={hasChannels}
            onClick={() => pick(CHANNELS)} data-testid="ic-add-CHANNELS"
            title={hasChannels ? 'Channels are already on the chart: edit their chip' : 'Recursive channel detection'}
          >
            <span>Channels</span><span className="ic-add__unit">{hasChannels ? 'added' : 'overlay'}</span>
          </button>
          <button
            type="button" role="menuitem" className="ic-add__item" disabled={hasLevels}
            onClick={() => pick(LEVELS)} data-testid="ic-add-LEVELS"
            title={hasLevels ? 'Levels are already on the chart: edit their chip' : 'Level zones: the zone map as of the To date, computed on load'}
          >
            <span>Levels</span><span className="ic-add__unit">{hasLevels ? 'added' : 'overlay'}</span>
          </button>
          <button
            type="button" role="menuitem" className="ic-add__item" disabled={hasVolumeProfile}
            onClick={() => pick(VOLUME_PROFILE)} data-testid="ic-add-VOLUME_PROFILE"
            title={hasVolumeProfile
              ? 'The volume profile is already on the chart: edit its chip'
              : 'Volume by price over the visible bars (like TradingView VRVP)'}
          >
            <span>Volume profile</span><span className="ic-add__unit">{hasVolumeProfile ? 'added' : 'overlay'}</span>
          </button>
          <button
            type="button" role="menuitem" className="ic-add__item" disabled={hasYieldIntervals || !intervalsOffered}
            onClick={() => pick(INTERVALS)} data-testid="ic-add-YIELD_INTERVALS"
            title={hasYieldIntervals ? 'Yield intervals are already on the chart: hide or remove them with their chip'
              : intervalsOffered ? SHADING_HINT : US_ONLY_TEXT}
          >
            <span>Yield intervals</span>
            <span className="ic-add__unit">{hasYieldIntervals ? 'added' : intervalsOffered ? 'overlay' : US_ONLY_TEXT}</span>
          </button>
        </div>
      )}
    </div>
  );
}
