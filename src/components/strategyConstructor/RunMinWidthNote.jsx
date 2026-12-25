// src/components/strategyConstructor/RunMinWidthNote.jsx
//
// The message under a parameter row about Min channel width (designer_channel_width_backtest_v1 §5, §6): the green note
// "something was changed for you" with Undo and ✕, or the grey line that explains, with its button. The texts come from
// runMinWidth.js, also the scope of a number ("For Day and Week channels.") and what this run does not use. The note is announced by the permanent status element of StrategyConfig, not here.

import { timeframeLabel } from '../../api/timeframes';
import OwnNumberMenu from './OwnNumberMenu';

export const RunMinWidthNote = ({ id, note, onUndo, onClose, onOnly }) => (
  <div className="col-span-full text-xs text-green-700" id={id} data-testid="run-width-note" data-note={note.id}>
    <div>{note.text}</div>
    <div className="flex flex-wrap gap-x-3 mt-0.5">
      {note.only && (
        <button type="button" className="run-note-btn text-blue-700 hover:underline" onClick={onOnly}
          aria-label={`Change Min channel width only for ${timeframeLabel(note.only.tf)} channels`} data-testid="run-width-only">
          Change only {timeframeLabel(note.only.tf)}
        </button>
      )}
      {note.undo && (
        <button type="button" className="run-note-btn text-blue-700 hover:underline" aria-label={note.undoLabel} onClick={onUndo}
          data-run-note-undo="" data-testid="run-width-undo">Undo</button>
      )}
      <button type="button" className="run-note-btn text-gray-600" aria-label="Close the note" onClick={onClose} data-testid="run-width-close">✕</button>
    </div>
  </div>
);

/** Under a Min channel width: what it serves, "Remove", and under the last one the unused numbers and "+ Own number". */
export const RunMinWidthScope = ({ id, scope, unused, addable, onAdd, onRemove, removeLabel }) => (
  <div className="col-span-full text-xs text-gray-600" data-testid="run-width-scope">
    {(scope || unused) && (
      <div id={id}>
        {scope && <div data-testid="run-width-serves">{scope}</div>}
        {unused && <div data-testid="run-width-unused">{unused}</div>}
      </div>
    )}
    {onRemove && (
      <button type="button" className="run-note-btn text-blue-700 hover:underline" aria-label={removeLabel} onClick={onRemove}
        data-testid="run-width-remove">Remove</button>
    )}
    {addable.length > 0 && <div className="mt-1"><OwnNumberMenu timeframes={addable} onPick={onAdd} /></div>}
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
