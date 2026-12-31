// src/components/strategyConstructor/ChannelConfirmField.jsx
//
// Confirm bars and Confirm width of the strategy, right under Min channel width (screener
// architect_channel_confirm_thresholds_v1.md §8.1). Shown only while the strategy's own rules read a channel and the
// server knows the setting. A strategy saved before the setting existed shows its 10 and 5 with a line and the button
// "Use 7 bars, 3 × ATR"; nothing changes until the user types a number or presses it.
import { useState } from 'react';
import FieldLabel from '../common/FieldLabel';
import LinkPicker from './LinkPicker';
import {
  CONFIRM_TEXTS, confirmAtAxes, confirmAxisName, confirmMeta, effectiveConfirm, legacyConfirmText, startButtonText,
} from './channelConfirm';

const num = 'p-1 border rounded text-sm w-20';

/**
 * @param {Object} props
 * @param {{bars, widthAtr}|null} props.pair the draft's numbers as typed (null = an older strategy)
 * @param {boolean} props.visible an own rule reads a channel
 * @param {{bars: string[], widthAtr: string[]}} props.errors client checks
 * @param {boolean} props.showErrors Save / Preview was pressed
 * @param {string|null} [props.serverField] a server error names this field (bars / widthAtr)
 * @param {string|null} [props.serverText] its message
 * @param {(pair: {bars, widthAtr}) => void} props.onChange
 * @param {() => void} props.onUseStart "Use 7 bars, 3 × ATR"
 * @param {{text: string}|null} props.note the green note under the fields
 * @param {() => void} props.onUndo
 * @param {() => void} props.onDismiss
 * @param {Array} [props.axes] the draft's axes (a linked number shows its axis' value)
 * @param {(field: string, axis: string|null) => void} [props.onLink] link a number to an axis / unlink it
 * @param {(field: string) => string|null} [props.onCreateLinkAxis] creates and links a new axis; its name, null when it cannot
 * @param {boolean} props.disabled
 */
export default function ChannelConfirmField({
  pair, visible, errors = null, showErrors = false, serverField = null, serverText = null, onChange, onUseStart,
  note = null, onUndo, onDismiss, axes = [], onLink = null, onCreateLinkAxis = null, disabled = false,
}) {
  const [touched, setTouched] = useState({});
  if (!visible || !confirmMeta()) return null;
  const shown = pair || effectiveConfirm(null);
  const atAxes = confirmAtAxes(shown, axes);
  const errOf = (f) => {
    if (serverField === f && serverText) return serverText;
    return (showErrors || touched[f]) && errors?.[f]?.length ? errors[f][0] : null;
  };
  const field = (f, label, tooltip, unit) => {
    const err = errOf(f);
    const axis = confirmAxisName(pair, f);
    return (
      <div className="flex flex-col min-w-0 max-w-full">
        <FieldLabel label={label} tooltip={tooltip} testId={`info-confirm-${f}`} className="max-w-full min-w-0">
          <span className="inline-flex flex-wrap items-center gap-1 max-w-full min-w-0 text-sm text-gray-700">
            {axis ? (
              <span className="px-1.5 py-1 border rounded text-sm bg-indigo-50 border-indigo-300 text-indigo-900 font-mono"
                title="Linked: the number comes from the axes" aria-label={label} data-testid={`confirm-${f}-linked`}>{String(atAxes[f] ?? '')}</span>
            ) : <input type="text" inputMode="decimal" className={`${num} ${err ? 'border-red-600' : ''}`} value={shown[f] ?? ''} disabled={disabled}
              aria-label={label} aria-invalid={err ? 'true' : undefined}
              aria-describedby={['confirm-help', err ? `confirm-${f}-error` : null].filter(Boolean).join(' ')}
              onChange={(e) => onChange({ ...shown, [f]: e.target.value })} onBlur={() => setTouched((t) => ({ ...t, [f]: true }))}
              data-testid={`confirm-${f}`} />}
            {unit && <span>{unit}</span>}
            {onLink && (
              <LinkPicker suffix={`channelConfirm.${f}`} kind="CONST" terms={axis ? [{ sign: 1, axis }] : null} axes={axes} createNewFirst single
                title="Give this number a search range for Optimize." testId={`confirm-${f}`} disabled={disabled}
                onChange={(terms) => onLink(f, terms?.[0]?.axis ?? null)} onCreateAxis={() => onCreateLinkAxis?.(f) ?? null} />
            )}
          </span>
        </FieldLabel>
        {err && <span id={`confirm-${f}-error`} className="text-xs text-red-600" data-testid={`confirm-${f}-error`}>{err}</span>}
      </div>
    );
  };
  return (
    <div className="mt-4" data-testid="channel-confirm">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
        {field('bars', CONFIRM_TEXTS.barsLabel, CONFIRM_TEXTS.barsTooltip, null)}
        {field('widthAtr', CONFIRM_TEXTS.widthLabel, CONFIRM_TEXTS.widthTooltip, '× ATR')}
      </div>
      <p id="confirm-help" className="mt-1 mb-0 text-xs text-gray-500" data-testid="confirm-help">{CONFIRM_TEXTS.help}</p>
      {!pair && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500" data-testid="confirm-legacy">
          <span>{legacyConfirmText()}</span>
          <button type="button" onClick={onUseStart} disabled={disabled}
            className="py-0.5 px-2 border rounded text-xs text-gray-700 hover:bg-gray-100 disabled:text-gray-400"
            data-testid="confirm-use-start">{startButtonText()}</button>
        </div>
      )}
      {note && (
        <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-1 text-sm text-green-700" role="status" data-testid="confirm-message">
          <span className="flex-1 min-w-0">{note.text}</span>
          <span className="inline-flex flex-wrap gap-2">
            <button type="button" onClick={onUndo} className="cmw-text-btn text-sm text-blue-700 hover:underline" data-testid="confirm-undo">Undo</button>
            <button type="button" onClick={onDismiss} aria-label="Dismiss" className="cmw-text-btn text-gray-500" data-testid="confirm-dismiss">✕</button>
          </span>
        </div>
      )}
    </div>
  );
}
