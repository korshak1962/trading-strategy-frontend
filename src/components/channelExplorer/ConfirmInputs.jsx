// src/components/channelExplorer/ConfirmInputs.jsx
//
// Confirm bars and Confirm width of the detector panel (Indicators Chart dialog, Screener filter editor): how long and
// how wide a new channel must be before it is confirmed (screener architect_channel_confirm_thresholds_v1.md §8.2).
// The boxes hand on what is typed ('' when empty), the owner's validation reports it; the error shows on leaving a box
// or with `showErrors`. A filter saved before the setting existed has no numbers: it shows 10 and 5 with the grey line
// and a button; nothing changes until a number is typed or the button is pressed.
import { useState } from 'react';
import {
  CONFIRM_TEXTS, confirmErrors, confirmMeta, confirmPairOf, legacyConfirm, legacyConfirmText, sameConfirm, startConfirm,
  startButtonText, startConfirmNote,
} from '../strategyConstructor/channelConfirm';

const typed = (t) => (t.trim() !== '' && Number.isFinite(Number(t)) ? Number(t) : t.trim() === '' ? '' : t);

/**
 * @param {Object} props
 * @param {{bars, widthAtr}|null} props.pair the numbers as typed; null = saved before the setting existed
 * @param {(pair: {bars, widthAtr}|null) => void} props.onChange null = back to "saved before" (Undo)
 * @param {boolean} [props.legacyLine] show the "Saved before ..." line while `pair` is null
 * @param {boolean} [props.showErrors]
 * @param {boolean} [props.disabled]
 */
export default function ConfirmInputs({ pair, onChange, legacyLine = false, showErrors = false, disabled = false }) {
  const [touched, setTouched] = useState({});
  const [texts, setTexts] = useState({}); // what is being typed ("3." is not yet the number 3)
  const [used, setUsed] = useState(false); // the button was pressed: the green note
  if (!confirmMeta()) return null;
  const shown = pair || (legacyLine ? legacyConfirm() : startConfirm());
  const errors = confirmErrors(pair);
  const textOf = (f) => (texts[f] != null && typed(texts[f]) === shown[f] ? texts[f] : String(shown[f] ?? ''));
  const input = (f, label, tooltip, unit) => {
    const err = (touched[f] || showErrors) && errors[f][0];
    const id = `ce-confirm-${f}`;
    return (
      <div className="ta-param-item">
        <label className="ta-param-label" htmlFor={id}>
          {label}
          <span className="ta-tooltip-anchor" data-tooltip={tooltip}>?</span>
        </label>
        <div className="ta-param-row">
          <input id={id} type="text" inputMode="decimal" className={`ta-param-input${err ? ' ta-param-input--invalid' : ''}`}
            value={textOf(f)} disabled={disabled} aria-invalid={err ? 'true' : undefined}
            aria-describedby={err ? `${id}-error` : undefined} data-testid={id}
            onChange={(e) => {
              setTexts((t) => ({ ...t, [f]: e.target.value }));
              setUsed(false);
              onChange({ ...shown, [f]: typed(e.target.value) });
            }}
            onBlur={() => setTouched((t) => ({ ...t, [f]: true }))} />
          {unit && <span>{unit}</span>}
        </div>
        {err && <div id={`${id}-error`} className="ta-param-error" data-testid={`${id}-error`}>{err}</div>}
      </div>
    );
  };
  return (
    <>
      {input('bars', CONFIRM_TEXTS.barsLabel, CONFIRM_TEXTS.barsTooltip, null)}
      {input('widthAtr', CONFIRM_TEXTS.widthLabel, CONFIRM_TEXTS.widthTooltip, '× ATR')}
      {legacyLine && !pair && (
        <p className="ta-params-note" style={{ gridColumn: '1 / -1' }} data-testid="ce-confirm-legacy">
          {legacyConfirmText()}{' '}
          <button type="button" className="ta-params-reset" disabled={disabled} data-testid="ce-confirm-use-start"
            onClick={() => { setUsed(true); onChange(startConfirm()); }}>{startButtonText()}</button>
        </p>
      )}
      {used && confirmPairOf(pair) && sameConfirm(pair, startConfirm()) && (
        <p className="ta-params-note" role="status" style={{ gridColumn: '1 / -1' }} data-testid="ce-confirm-note">
          {startConfirmNote(pair, 'The filter may pass other tickers.')}{' '}
          <button type="button" className="ta-params-reset" onClick={() => { setUsed(false); onChange(null); }} data-testid="ce-confirm-undo">Undo</button>{' '}
          <button type="button" className="ta-params-reset" onClick={() => setUsed(false)} aria-label="Dismiss" data-testid="ce-confirm-dismiss">✕</button>
        </p>
      )}
    </>
  );
}
