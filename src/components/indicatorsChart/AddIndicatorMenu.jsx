// src/components/indicatorsChart/AddIndicatorMenu.jsx
//
// "Add indicator" (TASK B2): every registry descriptor from GET /api/indicators/meta (no list of
// kinds in the frontend) plus the built-in Channels, Levels and Volume profile overlays. A kind that does not run
// on the chart's timeframe is listed disabled with the reason; so is a kind that needs a benchmark
// when the ticker's market has none (CORR on a MOEX ticker: the benchmarks come from the meta).
import { useEffect, useRef, useState } from 'react';
import { CHANNELS, LEVELS, VOLUME_PROFILE } from './indicatorSet';
import { RATE_UNITS, benchmarkMarketIssue, unitLabel } from '../../api/indicatorCatalog';
import { timeframeLabel } from '../../api/timeframes';

const unitText = (unit) => (RATE_UNITS.includes(unit) ? unitLabel(unit) : String(unit || '').toLowerCase().replace('_', ' '));

/**
 * @param {Object} props
 * @param {Array} props.descriptors
 * @param {string} props.timeframe
 * @param {string|null} [props.ticker] - the chart's ticker (a kind with a benchmark needs one of its market)
 * @param {boolean} props.hasChannels
 * @param {boolean} props.hasLevels
 * @param {boolean} [props.hasVolumeProfile]
 * @param {(kind: string) => void} props.onPick
 */
export default function AddIndicatorMenu({
  descriptors, timeframe, ticker = null, hasChannels, hasLevels, hasVolumeProfile = false, onPick,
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

  const pick = (kind) => { setOpen(false); onPick(kind); };

  return (
    <div className="ic-add" ref={rootRef}>
      <button
        type="button"
        className="ic-btn ic-btn--primary"
        onClick={() => setOpen(v => !v)}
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
          {(descriptors || []).map(d => {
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
                <span>{d.displayName}</span>
                <span className="ic-add__unit">{ok ? unitText(d.unit) : why}</span>
              </button>
            );
          })}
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
        </div>
      )}
    </div>
  );
}
