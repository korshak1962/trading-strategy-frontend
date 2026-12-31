// src/components/strategyConstructor/StrategyNumbersField.jsx
//
// The strategy's own numbers of the indicators its rules read, under Confirm bars and Confirm width: one box each, drawn
// from the server's description (indicatorParams.js). Empty = every condition uses its own number; the server
// fills Coverage and Min channel length on Save when the conditions agree.
import CommitNumberInput from '../common/CommitNumberInput';
import FieldLabel from '../common/FieldLabel';
import LinkPicker from './LinkPicker';
import { numberAxis, numbersAtAxes, strategyNumberLine, strategyNumberTooltip, useIndicatorSpecs } from './indicatorParams';
import { conditionNumbersOf, numberFieldId, shownNumbers } from './strategyNumbers';

/**
 * @param {Object} props
 * @param {Object} props.draft {rules, axes, indicatorParams}
 * @param {Object<string, string>} [props.errors] client checks by number
 * @param {string|null} [props.serverPath] the number a server error names
 * @param {string|null} [props.serverText] its message
 * @param {(path: string, x: number|null) => void} props.onChange null = cleared
 * @param {(path: string, axis: string|null) => void} props.onLink
 * @param {(path: string) => string|null} props.onCreateAxis creates and links a new axis; its name, null when it cannot
 * @param {{text: string}|null} [props.note] the green note
 * @param {() => void} [props.onUndo]
 * @param {() => void} [props.onDismiss]
 * @param {boolean} [props.disabled]
 */
export default function StrategyNumbersField({
  draft, errors = {}, serverPath = null, serverText = null, onChange, onLink, onCreateAxis, note = null, onUndo, onDismiss, disabled = false,
}) {
  const specs = shownNumbers(useIndicatorSpecs(), draft);
  if (!specs.length) return null;
  const values = numbersAtAxes(draft.indicatorParams, draft.axes);
  return (
    <div className="mt-4" data-testid="strategy-numbers">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
        {specs.map(({ path, label }) => {
          const axis = numberAxis(draft.indicatorParams, path);
          const err = (serverPath === path && serverText) || errors[path];
          const line = err || strategyNumberLine(path, values[path], conditionNumbersOf(draft.rules, path));
          const id = numberFieldId(path);
          return (
            <div key={path} className="flex flex-col min-w-0 max-w-xs">
              <FieldLabel label={label} tooltip={strategyNumberTooltip(path)} testId={`info-${id}`} className="max-w-full min-w-0">
                <span id={id} className="inline-flex flex-wrap items-center gap-1 max-w-full min-w-0 text-sm text-gray-700">
                  {axis ? (
                    <span className="px-1.5 py-1 border rounded text-sm bg-indigo-50 border-indigo-300 text-indigo-900 font-mono"
                      title="Linked: the number comes from the axes" data-testid={`${id}-linked`}>{String(values[path] ?? '')}</span>
                  ) : (
                    <CommitNumberInput value={values[path] ?? null} allowEmpty onCommit={(x) => onChange(path, x)} disabled={disabled}
                      className={`p-1 border rounded text-sm w-20 ${err ? 'border-red-600' : ''}`} aria-label={label}
                      aria-invalid={err ? true : undefined} aria-describedby={line ? `${id}-line` : undefined} data-testid={id} />
                  )}
                  <LinkPicker suffix={path} kind="CONST" terms={axis ? [{ sign: 1, axis }] : null} axes={draft.axes} createNewFirst single
                    title="Give this number a search range for Optimize." testId={id} disabled={disabled}
                    onChange={(terms) => onLink(path, terms?.[0]?.axis ?? null)} onCreateAxis={() => onCreateAxis(path)} />
                </span>
              </FieldLabel>
              {line && (
                <span id={`${id}-line`} className={`text-xs ${err ? 'text-red-600' : 'text-gray-500'}`} data-testid={`${id}-${err ? 'error' : 'line'}`}>{line}</span>
              )}
            </div>
          );
        })}
      </div>
      {note && (
        <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-1 text-sm text-green-700" role="status" data-testid="strategy-numbers-message">
          <span className="flex-1 min-w-0">{note.text}</span>
          <span className="inline-flex flex-wrap gap-2">
            <button type="button" onClick={onUndo} className="cmw-text-btn text-sm text-blue-700 hover:underline">Undo</button>
            <button type="button" onClick={onDismiss} aria-label="Dismiss" className="cmw-text-btn text-gray-500">✕</button>
          </span>
        </div>
      )}
    </div>
  );
}
