// src/components/indicatorsChart/IndicatorChips.jsx
//
// One chip per displayed indicator (TASK B2): colour, label, edit, hide / show, remove, and its
// state: an error (issue.message), a stale SMA tail (warning + "Calculate tail"), inactive on this
// timeframe (with the reason). Levels carry the date of their zone map ("map as of <bar>"); the volume profile what it covers.
import { INTERVALS, LEVELS, VOLUME_PROFILE, isBuiltIn } from './indicatorSet';

/**
 * @param {Object} props
 * @param {Array<{item: Object, label: string, color: ?string, state: string, message: ?string,
 *   topUpLength: ?number, sub?: string, title?: string, load?: Object}>} props.chips - state: ok | loading | error |
 *   stale | inactive; Levels: `sub` is the date of the zone map (or what is being computed) and
 *   replaces "loading…"; Volume profile: `sub` says what it covers; `title` is the hover text
 *   (default: the message); an interest rate: `sub` is a muted remark ("info only", "from <date>"), `load`
 *   (what to load) shows "Load rates"; Yield intervals: `swatches` = the colours of both sides, `sub` = the
 *   settings, `onRetry` after a failed request; they have nothing to edit
 * @param {(id: string) => void} props.onEdit
 * @param {(id: string) => void} props.onToggleHidden
 * @param {(id: string) => void} props.onRemove
 * @param {(length: number) => void} props.onTopUp
 * @param {boolean} props.topUpBusy
 * @param {(load: Object) => void} [props.onLoadRates]
 * @param {boolean} [props.ratesBusy]
 */
export default function IndicatorChips({ chips, onEdit, onToggleHidden, onRemove, onTopUp, topUpBusy, onLoadRates, ratesBusy = false }) {
  if (chips.length === 0) return null;
  return (
    <div className="ic-chips" data-testid="ic-chips">
      {chips.map(({ item, label, color, state, message, topUpLength, sub, title, note, noteTitle, load, swatches, onRetry }) => (
        <div
          key={item.id}
          className={`ic-chip ic-chip--${state}${item.hidden ? ' ic-chip--hidden' : ''}`}
          data-testid="ic-chip"
          data-kind={item.kind}
          data-state={state}
          title={title || message || undefined}
        >
          {color && <span className="ic-chip__swatch" style={{ background: color }} />}
          {swatches?.map((c) => <span key={c} className="ic-chip__swatch ic-chip__swatch--side" style={{ background: c }} />)}
          <span className="ic-chip__label">{label}</span>
          {item.kind === LEVELS && sub && <span className="ic-chip__sub" data-testid="ic-levels-asof">{sub}</span>}
          {note && <span className="ic-chip__sub ic-chip__note" title={noteTitle || undefined} data-testid="ic-chip-note">{note}</span>}
          {item.kind === VOLUME_PROFILE && sub && <span className="ic-chip__sub" data-testid="ic-vp-sub">{sub}</span>}
          {item.kind === INTERVALS && sub && <span className="ic-chip__sub" data-testid="ic-intervals-sub">{sub}</span>}
          {!isBuiltIn(item.kind) && sub && <span className="ic-chip__sub" data-testid="ic-chip-sub">{sub}</span>}
          {state === 'loading' && !(item.kind === LEVELS && sub) && <span className="ic-chip__sub">loading…</span>}
          {(state === 'error' || state === 'stale' || state === 'inactive') && message && (
            <span className={`ic-chip__msg ic-chip__msg--${state}`} data-testid="ic-chip-msg">
              {state === 'stale' ? '⚠ ' : state === 'error' ? '✕ ' : ''}{message}
            </span>
          )}
          {state === 'stale' && topUpLength !== null && topUpLength !== undefined && (
            <button
              type="button"
              className="ic-chip__btn ic-chip__btn--text"
              onClick={() => onTopUp(topUpLength)}
              disabled={topUpBusy}
              data-testid="ic-chip-topup"
              title="Calculate the missing SMA rows of this length (written to the database)"
            >
              Calculate tail
            </button>
          )}
          {load && (
            <button type="button" className="ic-chip__btn ic-chip__btn--text" onClick={() => onLoadRates(load)} disabled={ratesBusy}
              data-testid="ic-chip-load-rates">
              Load rates
            </button>
          )}
          {onRetry && <button type="button" className="ic-chip__btn ic-chip__btn--text" onClick={onRetry} data-testid="ic-chip-retry">Retry</button>}
          {item.kind !== INTERVALS && (
            <button type="button" className="ic-chip__btn" onClick={() => onEdit(item.id)} title="Edit parameters" aria-label={`Edit ${label}`} data-testid="ic-chip-edit">✎</button>
          )}
          <button
            type="button"
            className="ic-chip__btn"
            onClick={() => onToggleHidden(item.id)}
            title={item.hidden ? 'Show' : 'Hide'}
            aria-label={`${item.hidden ? 'Show' : 'Hide'} ${label}`}
            aria-pressed={item.hidden}
            data-testid="ic-chip-hide"
          >
            {item.hidden ? '◌' : '●'}
          </button>
          <button type="button" className="ic-chip__btn" onClick={() => onRemove(item.id)} title={item.view?.own ? 'End this view: your own Levels settings come back' : 'Remove'} aria-label={`Remove ${label}`} data-testid="ic-chip-remove">×</button>
        </div>
      ))}
    </div>
  );
}
