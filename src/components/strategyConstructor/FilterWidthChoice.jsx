// src/components/strategyConstructor/FilterWidthChoice.jsx
//
// "Min channel width: one for the whole strategy" (screener designer_channel_min_width_filters_v1 §6.3): an × ATR
// filter's conditions become own conditions of an older strategy (own % per condition), which cannot hold × ATR, so
// the strategy gets one Min channel width for all its rules. Used by Copy from a filter and by "Turn into editable
// conditions" of a linked group. Same frame and radios as the unpack choice (UnpackDialog).
import { useState } from 'react';
import { filterWidthChoiceSetting, pctListText, unpackValueError, valueText } from './channelMinWidth';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ESCAPE_LEVEL } from '../../utils/escapeStack';

/**
 * @param {Object} props
 * @param {{filter: {unit, value}, strategy: {unit, value}|null, ownValues: number[]}} props.choose
 * @param {string} props.strategyName the strategy's name («…» in the texts)
 * @param {string|null} props.choice 'FILTER' | 'STRATEGY' | 'VALUE' | null
 * @param {string} props.typed the typed % of "one number for all"
 * @param {(choice: string) => void} props.onChoice
 * @param {(text: string) => void} props.onTyped
 */
export default function FilterWidthChoice({ choose, strategyName, choice, typed, onChoice, onTyped }) {
  const name = strategyName || 'this strategy';
  const own = pctListText(choose.ownValues);
  const err = choice === 'VALUE' ? unpackValueError(typed) : '';
  return (
    <fieldset className="mt-3 p-2 border rounded border-indigo-300 bg-indigo-50 text-sm text-indigo-900" data-testid="filter-width-choice">
      <legend className="px-1 font-medium">Min channel width: one for the whole strategy</legend>
      <p className="mb-1">
        «{name}» sets Min width in each condition ({own}). A condition cannot hold × ATR, so the strategy gets one Min channel
        width for all its rules.
      </p>
      <label className="flex items-start gap-2">
        <input type="radio" name="filter-width-choice" checked={choice === 'FILTER'} onChange={() => onChoice('FILTER')}
          data-testid="filter-width-choice-filter" />
        <span>{valueText(choose.filter.value, choose.filter.unit)}, as in the filter: your existing rules will read other channels</span>
      </label>
      {choose.strategy ? (
        <label className="flex items-start gap-2">
          <input type="radio" name="filter-width-choice" checked={choice === 'STRATEGY'} onChange={() => onChoice('STRATEGY')}
            data-testid="filter-width-choice-strategy" />
          <span>{valueText(choose.strategy.value, choose.strategy.unit)}, as in «{name}»: the copied conditions will read other channels</span>
        </label>
      ) : (
        <label className="flex flex-wrap items-center gap-2">
          <input type="radio" name="filter-width-choice" checked={choice === 'VALUE'} onChange={() => onChoice('VALUE')}
            data-testid="filter-width-choice-value-choice" />
          <span>one number for all:</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <input type="text" inputMode="decimal" className={`p-1 border rounded text-sm w-20 bg-white ${err ? 'border-red-600' : ''}`}
              value={typed} onChange={(e) => { onTyped(e.target.value); onChoice('VALUE'); }}
              aria-label="Min channel width for all rules" aria-invalid={err ? 'true' : undefined} data-testid="filter-width-choice-value" />
            %
          </span>
          <span className="text-xs text-indigo-800">({own}, set in each condition of «{name}»)</span>
        </label>
      )}
      {err && <div className="text-xs text-red-600" data-testid="filter-width-choice-error">{err}</div>}
    </fieldset>
  );
}

/**
 * The confirm dialog of "Turn into editable conditions" of an × ATR linked group in an older strategy
 * (designer_channel_min_width_filters_v1 §6.3, last bullet): the same choice, **Cancel** / **Turn into editable conditions**.
 * @param {Object} props
 * @param {Object} props.choose see FilterWidthChoice
 * @param {string} props.strategyName
 * @param {(setting: Object) => void} props.onConfirm the chosen Min channel width setting `{unit, value, <own key>?}`
 * @param {() => void} props.onCancel
 */
export function ConvertWidthDialog({ choose, strategyName, onConfirm, onCancel }) {
  const [choice, setChoice] = useState(null);
  const [typed, setTyped] = useState('');
  const setting = filterWidthChoiceSetting(choose, choice, typed);
  useEscapeLayer(() => { onCancel(); }, { level: ESCAPE_LEVEL.DIALOG });
  return (
    <div className="watch-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="watch-modal" role="dialog" aria-modal="true" aria-labelledby="convert-width-title" data-testid="convert-width-dialog">
        <h2 id="convert-width-title" className="text-lg font-bold mb-1">Turn into editable conditions</h2>
        <FilterWidthChoice choose={choose} strategyName={strategyName} choice={choice} typed={typed} onChoice={setChoice} onTyped={setTyped} />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="py-2 px-4 border rounded text-gray-700 hover:bg-gray-100">Cancel</button>
          <button type="button" onClick={() => setting && onConfirm(setting)} disabled={!setting}
            title={setting ? undefined : 'Choose Min channel width first'}
            className="py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400" data-testid="convert-width-confirm">
            Turn into editable conditions
          </button>
        </div>
      </div>
    </div>
  );
}
