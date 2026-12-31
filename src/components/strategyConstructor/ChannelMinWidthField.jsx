// src/components/strategyConstructor/ChannelMinWidthField.jsx
//
// The strategy's Min channel width: one line between Attempts and Rules (designer_channel_min_width_v1 §2.1-§2.3,
// §2.5, §2.6, §3, §11). Stage 2: a unit select (% of price / × ATR) next to the number, when /meta offers both. Shown only while the strategy's own rules read a
// channel. One common number, and an own number for a timeframe the user picks in "+ Own number" (designer_any_timeframe_v1
// §2: an empty own box = the common number); the grey line says which timeframes use the common one. An older strategy shows "set in
// each condition (…)" and "Use one for the whole strategy" instead of the input. Stage 3 (§2.4): a **link** button
// per number (a new axis `$MinChannelWidth` / `$MinChannelWidth<Timeframe>`); a linked number is the indigo box with its chip.
import { useState } from 'react';
import FieldLabel from '../common/FieldLabel';
import LinkPicker from './LinkPicker';
import OwnNumberMenu from './OwnNumberMenu';
import { timeframeLabel, timeframesText } from '../../api/timeframes';
import {
  CMW_ATR, COMMON, COMMON_WIDTH_TOOLTIP, addableTimeframes, cmwUnitOf, commonTimeframes, effectiveMinWidth, minWidthLinkOf,
  minWidthName, ownWidthTooltip, pctListText, shownOwnKeys, timeframeOfKey, unitOfSetting,
} from './channelMinWidth';

export const CMW_TEXTS = Object.freeze({
  tooltip: 'The narrowest channel this strategy may read, the same for entries and exits. If the newest channel is narrower, '
    + 'the rules read the wider channel around it, with another slope and position. The very first, widest channel is always '
    + 'kept. To get no signal instead, add a condition on the width with a higher number.',
  legacyTooltip: 'This strategy was saved before the setting existed. Every condition uses the Min width of its own Channel detector. ',
  note: 'Narrower channels are skipped; the rules read the wider channel around them.',
  allOwn: 'Not used now: every timeframe has its own number.',
  runNote: 'Run TF uses the number of the timeframe you run on.',
  useOne: 'Use one for the whole strategy',
  linkTooltip: 'Give this number a search range for Optimize.',
  atrTooltip: 'A multiple of ATR 14 on the channel\'s own timeframe, measured on the channel\'s last bar; the newest channel until it is confirmed. '
    + 'A number up to Confirm width leaves out no channel. With Confirm bars 10 and Confirm width 5, useful numbers are 5 to 8, '
    + 'the smaller ones for longer timeframes.',
});

const num = 'p-1 border rounded text-sm w-20';

/**
 * @param {Object} props
 * @param {{unit, value, <own key>?}|null} props.setting the draft's setting (null = an older strategy)
 * @param {{any, tfs, several, run}} props.fields minWidthFields of the draft
 * @param {number[]} props.ownValues an older strategy: the widths of its own conditions (%)
 * @param {{value: string[], <own key>: string[]}} props.errors client checks
 * @param {boolean} props.showErrors Save / Preview was pressed
 * @param {string|null} [props.serverField] a server error names this field
 * @param {string|null} [props.serverText] its message
 * @param {(setting: Object) => void} props.onChange
 * @param {() => void} props.onUseOne "Use one for the whole strategy"
 * @param {{text: string, kind: string}|null} props.note the green note under the field
 * @param {() => void} props.onUndo
 * @param {() => void} props.onDismiss
 * @param {boolean} [props.highlight] after "Use as" / "Change": outlined for about 2 s
 * @param {Object} props.inputRef the main number box (focus target)
 * @param {{current: Object}} [props.ownRefs] the own boxes by key (`{hour: input}`)
 * @param {Object} [props.addRef] the "+ Own number" button
 * @param {Object} [props.undoRef] "Undo" of the note
 * @param {Object|null} [props.meta] meta.channelMinWidth (for which timeframes the server takes an own number)
 * @param {(tf: string) => void} [props.onAddOwn] "+ Own number" (absent = no button)
 * @param {(key: string) => void} [props.onRemoveOwn] ✕ at an own number
 * @param {() => void} [props.onOnly] "Change only {tf}" of the note (`note.only.tf`)
 * @param {Object} props.useOneRef the "Use one" button (focus after Undo)
 * @param {Array<{unit, label}>} [props.units] the units /meta offers (one → plain text, two → a select)
 * @param {(unit: string) => void} [props.onUnitChange] the unit select
 * @param {Array} [props.axes] the draft's axes (stage 3: a linked number shows its axis value)
 * @param {(field: string, terms: Array|null) => void} [props.onLink] stage 3: link / unlink a number
 * @param {(field: string) => string|null} [props.onCreateLinkAxis] stage 3: create the new axis of a number
 *   (and link it); returns its name, null when it cannot (the caller says why)
 * @param {string} [props.leavesNone] a grey line: the × ATR number is not above Confirm width
 * @param {boolean} props.disabled
 */
export default function ChannelMinWidthField({
  setting, fields, ownValues = [], errors = null, showErrors = false, serverField = null, serverText = null,
  onChange, onUseOne, note = null, onUndo, onDismiss, highlight = false, inputRef, useOneRef,
  ownRefs = null, addRef = null, undoRef = null, meta = null, onAddOwn = null, onRemoveOwn = null, onOnly = null,
  units = null, onUnitChange = null, disabled = false, axes = [], onLink = null, onCreateLinkAxis = null,
  leavesNone = '',
}) {
  const [touched, setTouched] = useState({});
  if (!fields?.any) return null;
  const errOf = (f) => {
    if (serverField === f && serverText) return serverText;
    return (showErrors || touched[f]) && errors?.[f]?.length ? errors[f][0] : null;
  };
  const leave = (f) => setTouched((t) => (t[f] ? t : { ...t, [f]: true }));
  const valueErr = errOf('value');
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
  const unitSuffix = unit === CMW_ATR ? '× ATR' : '%';
  const shown = effectiveMinWidth(setting, axes);
  const linkOf = (f) => minWidthLinkOf(setting, f);
  const fmt = (v) => (v === '' || v == null ? '' : String(Number(Number(v).toFixed(6))));
  // the indigo box of a linked number (as a linked threshold), or the input
  const linkedBox = (f, label) => (
    <span className="px-1.5 py-1 border rounded text-sm bg-indigo-50 border-indigo-300 text-indigo-900 font-mono"
      title="Linked: the number comes from the axes" aria-label={label} data-testid={`cmw-${f}-linked`}>{fmt(shown[f])}</span>
  );
  const linkButton = (f) => (onLink ? (
    <LinkPicker suffix={`channelMinWidth.${f}`} kind="CONST" terms={linkOf(f)} axes={axes} createNewFirst single
      title={CMW_TEXTS.linkTooltip} testId={`cmw-${f}`} disabled={disabled}
      onChange={(terms) => onLink(f, terms)} onCreateAxis={() => onCreateLinkAxis?.(f) ?? null} />
  ) : null);
  const ownKeys = shownOwnKeys(setting, fields);
  const addable = onAddOwn ? addableTimeframes(setting, fields, meta) : [];
  const tooltip = [CMW_TEXTS.tooltip, (ownKeys.length > 0 || addable.length > 0) && COMMON_WIDTH_TOOLTIP, unit === CMW_ATR && CMW_TEXTS.atrTooltip]
    .filter(Boolean).join(' ');
  const common = commonTimeframes(setting, fields);
  const scope = common.length ? `Used for ${timeframesText(common)} channels. ` : fields.tfs.length ? `${CMW_TEXTS.allOwn} ` : '';
  const hasOwnNumber = common.length < fields.tfs.length;
  const describedBy = (f, err) => [noteId, err ? `cmw-${f}-error` : null].filter(Boolean).join(' ');
  return (
    <div className="mt-4" data-testid="cmw">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
        <div className="flex flex-col min-w-0 max-w-full">
          <FieldLabel label="Min channel width" tooltip={tooltip} testId="info-cmw" className="max-w-full min-w-0">
            {/* fix round 2: wraps on a narrow screen; a long chip ellipsizes (its title has the full link) */}
            <span className={`inline-flex flex-wrap items-center gap-1 max-w-full min-w-0 text-sm text-gray-700 ${ring}`}>
              {linkOf('value') ? linkedBox(COMMON, 'Min channel width') : (
                <input ref={inputRef} type="text" inputMode="decimal" className={`${num} ${valueErr ? 'border-red-600' : ''}`}
                  value={setting.value ?? ''} disabled={disabled}
                  aria-label="Min channel width"
                  aria-invalid={valueErr ? 'true' : undefined} aria-describedby={describedBy(COMMON, valueErr)}
                  onChange={(e) => onChange({ ...setting, value: e.target.value })} onBlur={() => leave('value')}
                  data-testid="cmw-value" />
              )}
              {select ? (
                <select id="cmw-unit" className="p-1 border rounded text-sm bg-white" value={unit} disabled={disabled}
                  aria-label="Min channel width unit" onChange={(e) => onUnitChange(e.target.value)} data-testid="cmw-unit-select">
                  {unitList.map((u) => <option key={u.unit} value={u.unit}>{u.label}</option>)}
                </select>
              ) : <span data-testid="cmw-unit">{unitLabel}</span>}
              {linkButton('value')}
            </span>
          </FieldLabel>
          {valueErr && <span id="cmw-value-error" className="text-xs text-red-600" data-testid="cmw-value-error">{valueErr}</span>}
        </div>
        {ownKeys.map((key) => {
          const tf = timeframeOfKey(key);
          const err = errOf(key);
          const name = minWidthName(tf);
          return (
            <div key={key} className="flex flex-col min-w-0 max-w-full">
              <FieldLabel label={`${timeframeLabel(tf)} channels`} tooltip={ownWidthTooltip(tf)} testId={`info-cmw-${key}`} className="max-w-full min-w-0">
                <span className={`inline-flex flex-wrap items-center gap-1 max-w-full min-w-0 text-sm text-gray-700 ${ring}`}>
                  {linkOf(key) ? linkedBox(key, name) : (
                    <input ref={(el) => { if (ownRefs) ownRefs.current[key] = el; }} type="text" inputMode="decimal"
                      className={`${num} ${err ? 'border-red-600' : ''}`} value={setting[key] ?? ''} placeholder={fmt(shown.value)} disabled={disabled}
                      aria-label={name} aria-invalid={err ? 'true' : undefined} aria-describedby={describedBy(key, err)}
                      onChange={(e) => onChange({ ...setting, [key]: e.target.value })} onBlur={() => leave(key)}
                      data-testid={`cmw-${key}`} />
                  )}
                  <span data-testid={`cmw-${key}-unit`}>{unitSuffix}</span>
                  {/* an empty own box follows the common number, also through a sweep: no link for it (designer §2.4) */}
                  {(linkOf(key) || String(setting[key] ?? '').trim() !== '') && linkButton(key)}
                  {onRemoveOwn && (
                    <button type="button" className="cmw-text-btn text-gray-500 hover:text-gray-800" disabled={disabled} onClick={() => onRemoveOwn(key)}
                      aria-label={`Remove the own number for ${timeframeLabel(tf)} channels`} data-testid={`cmw-${key}-remove`}>✕</button>
                  )}
                </span>
              </FieldLabel>
              {err && <span id={`cmw-${key}-error`} className="text-xs text-red-600" data-testid={`cmw-${key}-error`}>{err}</span>}
            </div>
          );
        })}
        {addable.length > 0 && (
          <div className="pt-5"><OwnNumberMenu timeframes={addable} onPick={onAddOwn} buttonRef={addRef} disabled={disabled} /></div>
        )}
      </div>
      <p id={noteId} className="mt-1 mb-0 text-xs text-gray-500" data-testid="cmw-help">
        {scope}{CMW_TEXTS.note}
        {fields.run && hasOwnNumber && <><br />{CMW_TEXTS.runNote}</>}
      </p>
      {leavesNone && <p className="mt-1 mb-0 text-xs text-gray-500" data-testid="cmw-leaves-none">{leavesNone}</p>}
      {note && <Note note={note} onUndo={onUndo} onDismiss={onDismiss} onOnly={onOnly} undoRef={undoRef} />}
    </div>
  );
}

function Note({ note, onUndo, onDismiss, onOnly = null, undoRef = null }) {
  return (
    <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-1 text-sm text-green-700" role="status" data-testid="cmw-message">
      <span className="flex-1 min-w-0">{note.text}</span>
      <span className="inline-flex flex-wrap gap-2">
        {note.only && onOnly && (
          <button type="button" onClick={onOnly} className="cmw-text-btn text-sm text-blue-700 hover:underline"
            aria-label={`Change Min channel width only for ${timeframeLabel(note.only.tf)} channels`} data-testid="cmw-only">
            Change only {timeframeLabel(note.only.tf)}
          </button>
        )}
        <button ref={undoRef} type="button" onClick={onUndo} className="cmw-text-btn text-sm text-blue-700 hover:underline" data-testid="cmw-undo">Undo</button>
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="cmw-text-btn text-gray-500" data-testid="cmw-dismiss">✕</button>
      </span>
    </div>
  );
}
