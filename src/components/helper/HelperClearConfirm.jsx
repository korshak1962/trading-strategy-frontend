// "Clear this chat? [Clear] [Cancel]" shown where the user asked for a new chat (the header button,
// the long-chat note, a message's "↺ New chat"), so the question appears next to the click.
import { useEffect, useRef } from 'react';

/**
 * The inline confirmation. Focus moves to Clear when it appears (Esc in the panel cancels it).
 * @param {{onClear: Function, onCancel: Function, where?: string}} props
 */
export function ClearConfirm({ onClear, onCancel, where = 'head' }) {
  const clearRef = useRef(null);
  useEffect(() => { clearRef.current?.focus(); }, []);
  return (
    <span className="helper-confirm" role="group" aria-label="Clear this chat?" data-where={where}>
      Clear this chat?
      <button ref={clearRef} type="button" className="helper-btn helper-btn--small helper-btn--danger" onClick={onClear}
        data-testid="helper-clear-confirm">Clear</button>
      <button type="button" className="helper-btn helper-btn--small helper-btn--ghost" onClick={onCancel}
        data-testid="helper-clear-cancel">Cancel</button>
    </span>
  );
}

/**
 * The note at the foot of a long chat; its "↺ Start a new chat" turns into the confirmation in place.
 * @param {{lengthState: 'long'|'full', questionLimit: number, confirming: boolean, onAsk: Function,
 *   onClear: Function, onCancel: Function, buttonRef?: Object}} props
 */
export function LongChatNote({ lengthState, questionLimit, confirming, onAsk, onClear, onCancel, buttonRef }) {
  return (
    <div className="helper-muted helper-long" data-testid="helper-long-chat">
      {lengthState === 'full' ? `This chat reached ${questionLimit} questions. ` : ''}
      Long chats get slower and less precise.{' '}
      {confirming ? (
        <ClearConfirm onClear={onClear} onCancel={onCancel} where="long" />
      ) : (
        <button ref={buttonRef} type="button" className="helper-linkbtn" onClick={onAsk}
          data-testid="helper-long-new-chat">↺ Start a new chat</button>
      )}
    </div>
  );
}
