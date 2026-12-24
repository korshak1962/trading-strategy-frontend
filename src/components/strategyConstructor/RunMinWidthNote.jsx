// src/components/strategyConstructor/RunMinWidthNote.jsx
//
// The message under a parameter row about Min channel width (designer_channel_width_backtest_v1 §5, §6): the green note
// "something was changed for you" with Undo and ✕, or the grey line that explains, with its button. The texts come from
// runMinWidth.js; the note is announced by the permanent status element of StrategyConfig, not here.

export const RunMinWidthNote = ({ id, note, onUndo, onClose }) => (
  <div className="col-span-full text-xs text-green-700" id={id} data-testid="run-width-note" data-note={note.id}>
    <div>{note.text}</div>
    <div className="flex gap-3 mt-0.5">
      {note.undo && (
        <button type="button" className="run-note-btn text-blue-700 hover:underline" aria-label={note.undoLabel} onClick={onUndo}
          data-run-note-undo="" data-testid="run-width-undo">Undo</button>
      )}
      <button type="button" className="run-note-btn text-gray-600" aria-label="Close the note" onClick={onClose} data-testid="run-width-close">✕</button>
    </div>
  </div>
);

export const RunMinWidthLine = ({ id, line, onAction }) => (
  <div className="col-span-full text-xs text-gray-600" data-testid="run-width-line" data-line={line.id}>
    <div id={id}>{line.text}</div>
    {line.action && (
      <button type="button" className="run-line-btn mt-1 text-xs text-gray-700 hover:bg-gray-100" title={line.action.title}
        onClick={() => onAction(line.action)} data-testid="run-width-action" data-action={line.action.kind}>
        {line.action.label}
      </button>
    )}
  </div>
);
