// src/components/strategyConstructor/ChannelMinWidthField.jsx
//
// The strategy's Min channel width: one line between Attempts and Rules (designer_channel_min_width_v1 §2.1-§2.3,
// §2.5, §2.6, §3, §11). Stage 2: a unit select (% of price / × ATR) next to the number, when /meta offers both. Shown only while the strategy's own rules read a
// channel. Day and Week when both can be read ("same as Day" = an empty Week box); an older strategy shows "set in
// each condition (…)" and "Use one for the whole strategy" instead of the input.
import { useState } from 'react';
import FieldLabel from '../common/FieldLabel';
import { CMW_ATR, cmwUnitOf, mainFieldLabel, pctListText, unitOfSetting } from './channelMinWidth';

export const CMW_TEXTS = Object.freeze({
  tooltip: 'The narrowest channel this strategy may read, the same for entries and exits. If the newest channel is narrower, '
    + 'the rules read the wider channel around it, with another slope and position. The very first, widest channel is always '
    + 'kept. To get no signal instead, add a condition on the width with a higher number.',
  legacyTooltip: 'This strategy was saved before the setting existed. Every condition uses the Min width of its own Channel detector. ',
  weekTooltip: 'The number for channels built from weekly bars. Empty = the same as Day.',
  note: 'Channels narrower than this are skipped; the rules read the wider channel around them.',
  runNote: 'Run TF uses the number of the timeframe you run on.',
  useOne: 'Use one for the whole strategy',
  atrTooltip: 'A multiple of ATR 14 on the channel\'s own timeframe, measured on the channel\'s last bar; the newest channel until it is confirmed. '
    + '5 = every confirmed channel. Useful on Day: 6 to 8, on Week: 5 to 6.',
});

const num = 'p-1 border rounded text-sm w-20';

/**
 * @param {Object} props
 * @param {{unit, value, week}|null} props.setting the draft's setting (null = an older strategy)
 * @param {{any, day, week, both, weekOnly, run}} props.fields minWidthFields of the draft
 * @param {number[]} props.ownValues an older strategy: the widths of its own conditions (%)
 * @param {{value: string[], week: string[]}} props.errors client checks
 * @param {boolean} props.showErrors Save / Preview was pressed
 * @param {'value'|'week'|null} [props.serverField] a server error names this field
 * @param {string|null} [props.serverText] its message
 * @param {(setting: Object) => void} props.onChange
 * @param {() => void} props.onUseOne "Use one for the whole strategy"
 * @param {{text: string, kind: string}|null} props.note the green note under the field
 * @param {() => void} props.onUndo
 * @param {() => void} props.onDismiss
 * @param {boolean} [props.highlight] after "Use as" / "Change": outlined for about 2 s
 * @param {Object} props.inputRef the main number box (focus target)
 * @param {Object} props.weekRef the Week box
 * @param {Object} props.useOneRef the "Use one" button (focus after Undo)
 * @param {Array<{unit, label}>} [props.units] the units /meta offers (one → plain text, two → a select)
 * @param {(unit: string) => void} [props.onUnitChange] the unit select
 * @param {boolean} props.disabled
 */
export default function ChannelMinWidthField({
  setting, fields, ownValues = [], errors = { value: [], week: [] }, showErrors = false, serverField = null, serverText = null,
  onChange, onUseOne, note = null, onUndo, onDismiss, highlight = false, inputRef, weekRef, useOneRef,
  units = null, onUnitChange = null, disabled = false,
}) {
  const [touched, setTouched] = useState({ value: false, week: false });
  if (!fields?.any) return null;
  const errOf = (f) => {
    if (serverField === f && serverText) return serverText;
    return (showErrors || touched[f]) && errors?.[f]?.length ? errors[f][0] : null;
  };
  const leave = (f) => setTouched((t) => (t[f] ? t : { ...t, [f]: true }));
  const valueErr = errOf('value');
  const weekErr = errOf('week');
  const noteId = 'cmw-note';
  const ring = highlight ? 'ring-2 ring-indigo-400 rounded' : '';

  if (!setting) { // an older strategy
    const values = ownValues.length ? pctListText(ownValues) : '';
    return (
      <div className="mt-4" data-testid="cmw">
        <FieldLabel label="Min channel width" tooltip={`${CMW_TEXTS.legacyTooltip}${CMW_TEXTS.tooltip}`} testId="info-cmw">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-sm text-gray-700" data-testid="cmw-legacy">set in each condition ({values} of price)</span>
            <button ref={useOneRef} type="button" onClick={onUseOne} disabled={disabled}
              className="py-0.5 px-2 border rounded text-xs text-gray-700 hover:bg-gray-100 disabled:text-gray-400"
              data-testid="cmw-use-one">{CMW_TEXTS.useOne}</button>
          </span>
        </FieldLabel>
        {note && <Note note={note} onUndo={onUndo} onDismiss={onDismiss} />}
      </div>
    );
  }

  const unit = unitOfSetting(setting);
  const unitList = Array.isArray(units) && units.length ? units : [cmwUnitOf(null, unit)];
  const unitLabel = cmwUnitOf({ units: unitList }, unit).label;
  const select = unitList.length > 1 && !!onUnitChange;
  const weekSuffix = unit === CMW_ATR ? '× ATR' : '%';
  const tooltip = `${fields.weekOnly ? `${CMW_TEXTS.tooltip} ${CMW_TEXTS.weekTooltip}` : CMW_TEXTS.tooltip}${unit === CMW_ATR ? ` ${CMW_TEXTS.atrTooltip}` : ''}`;
  const describedBy = (f) => [noteId, (f === 'value' ? valueErr : weekErr) ? `cmw-${f}-error` : null].filter(Boolean).join(' ');
  return (
    <div className="mt-4" data-testid="cmw">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
        <div className="flex flex-col">
          <FieldLabel label={mainFieldLabel(fields)} tooltip={tooltip} testId="info-cmw">
            <span className={`inline-flex items-center gap-1 whitespace-nowrap text-sm text-gray-700 ${ring}`}>
              <input ref={inputRef} type="text" inputMode="decimal" className={`${num} ${valueErr ? 'border-red-600' : ''}`}
                value={setting.value ?? ''} disabled={disabled}
                aria-label={fields.weekOnly ? 'Min channel width for Week channels' : 'Min channel width'}
                aria-invalid={valueErr ? 'true' : undefined} aria-describedby={describedBy('value')}
                onChange={(e) => onChange({ ...setting, value: e.target.value })} onBlur={() => leave('value')}
                data-testid="cmw-value" />
              {select ? (
                <select id="cmw-unit" className="p-1 border rounded text-sm bg-white" value={unit} disabled={disabled}
                  aria-label="Min channel width unit" onChange={(e) => onUnitChange(e.target.value)} data-testid="cmw-unit-select">
                  {unitList.map((u) => <option key={u.unit} value={u.unit}>{u.label}</option>)}
                </select>
              ) : <span data-testid="cmw-unit">{unitLabel}</span>}
            </span>
          </FieldLabel>
          {valueErr && <span id="cmw-value-error" className="text-xs text-red-600" data-testid="cmw-value-error">{valueErr}</span>}
        </div>
        {fields.both && (
          <div className="flex flex-col">
            <FieldLabel label="Week channels" tooltip={CMW_TEXTS.weekTooltip} testId="info-cmw-week">
              <span className={`inline-flex items-center gap-1 whitespace-nowrap text-sm text-gray-700 ${ring}`}>
                <input ref={weekRef} type="text" inputMode="decimal" className={`${num} w-28 ${weekErr ? 'border-red-600' : ''}`}
                  value={setting.week ?? ''} placeholder="same as Day" disabled={disabled}
                  aria-label="Min channel width for Week channels" aria-invalid={weekErr ? 'true' : undefined}
                  aria-describedby={describedBy('week')}
                  onChange={(e) => onChange({ ...setting, week: e.target.value })} onBlur={() => leave('week')}
                  data-testid="cmw-week" />
                <span data-testid="cmw-week-unit">{weekSuffix}</span>
              </span>
            </FieldLabel>
            {weekErr && <span id="cmw-week-error" className="text-xs text-red-600" data-testid="cmw-week-error">{weekErr}</span>}
          </div>
        )}
      </div>
      <p id={noteId} className="mt-1 mb-0 text-xs text-gray-500" data-testid="cmw-help">
        {CMW_TEXTS.note}
        {fields.run && <><br />{CMW_TEXTS.runNote}</>}
      </p>
      {note && <Note note={note} onUndo={onUndo} onDismiss={onDismiss} />}
    </div>
  );
}

function Note({ note, onUndo, onDismiss }) {
  return (
    <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-1 text-sm text-green-700" role="status" data-testid="cmw-message">
      <span className="flex-1 min-w-0">{note.text}</span>
      <span className="inline-flex gap-2">
        <button type="button" onClick={onUndo} className="text-sm text-blue-700 hover:underline" data-testid="cmw-undo">Undo</button>
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-gray-500" data-testid="cmw-dismiss">✕</button>
      </span>
    </div>
  );
}
