// src/components/common/ParamBlock.jsx
//
// Editor UX Stage A (screener logs/agents/architect.md §5.5, designer §2 / §4.6): a collapsible
// parameter block - "Levels: default settings · re-arm" / "Channel detector: Min age 30 bars" when
// collapsed; expanded: an optional top slot (the re-arm box), "Changed from defaults" (the changed
// fields, editable, with "(default x) ↺"; a field being edited stays listed until the focus leaves it,
// and an empty one then gets its default), "Show all N fields" (grouped), the FIXED line and an
// "Apply to all" button. An invalid field (client range check, or `errorOpen` from a server error
// naming the block) opens the block and marks the summary with a red "!". Read-only: greyed, the ⓘ
// still works. Pure logic in paramBlockFormat.js.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import InfoTooltip from './InfoTooltip';
import {
  anyHeld, blockSummary, fieldError, fillsDefault, inFieldUnit, listedFields, nextHeld,
} from './paramBlockFormat';
import { fmtNum } from '../universeScreener/conditionFormat';

const hasUnreadableText = (row) => [...row.querySelectorAll('input')].some((i) => i.validity?.badInput);

/**
 * The keys of the rows being edited (they hold the focus). A row is released only after the pointer is up:
 * releasing it on blur, between mouse down and mouse up, would shift the layout and swallow the click that took
 * the focus away. A field left empty gets its default: after the release, but before the click is handled, so a
 * Save button that took the focus already sees the default.
 * `bad`: the keys of the fields left with text that is not a number.
 */
function useHeldRows(fields, disabled) {
  const [held, setHeld] = useState([]);
  const pointerDown = useRef(false);
  const waiting = useRef(new Map()); // key -> row element, left while the pointer was down
  const left = useRef(new Map()); // key -> row element, left and not settled yet
  const [bad, setBad] = useState([]);
  const latest = useRef({ fields, disabled });
  useLayoutEffect(() => { latest.current = { fields, disabled }; });
  const timers = useRef(new Set());
  if (disabled && held.length) setHeld([]);

  // the focus came back, moved inside the row, or only the browser window lost it
  const stillInside = (row) => row.isConnected && row.contains(document.activeElement);

  const settle = (key, row) => {
    if (left.current.get(key) !== row) return;
    left.current.delete(key);
    // a row that is gone (its condition was deleted) must not write: the draft path may now be another condition's
    if (!row.isConnected || stillInside(row)) return;
    const badText = hasUnreadableText(row);
    const field = latest.current.fields.find((f) => f.key === key);
    if (badText) setBad((b) => (b.includes(key) ? b : [...b, key]));
    else if (fillsDefault(field, latest.current)) field.reset();
  };
  // the first render's settle stays valid: it reads only refs (`latest` has the current fields) and state setters
  const settleRef = useRef(settle);

  const releaseSoon = (key, row) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      settleRef.current(key, row);
      if (stillInside(row)) return;
      setHeld((h) => nextHeld(h, { type: 'leave', key }));
    }, 0);
    timers.current.add(timer);
  };
  const releaseRef = useRef(releaseSoon);

  useEffect(() => {
    const rows = waiting.current;
    const pending = timers.current;
    const leftRows = left.current;
    const down = () => { pointerDown.current = true; };
    const up = () => {
      pointerDown.current = false;
      rows.forEach((row, key) => releaseRef.current(key, row));
      rows.clear();
    };
    const click = () => [...leftRows].forEach(([key, row]) => settleRef.current(key, row));
    window.addEventListener('click', click, true);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('click', click, true);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      pending.forEach(clearTimeout);
      pending.clear();
      rows.clear();
      leftRows.clear();
    };
  }, []);

  return {
    held,
    bad,
    reset: (key) => setHeld((h) => nextHeld(h, { type: 'reset', key })),
    rowProps: (key) => ({
      onFocus: () => setHeld((h) => nextHeld(h, { type: 'focus', key })),
      onInput: () => setBad((b) => nextHeld(b, { type: 'leave', key })),
      onBlur: (e) => {
        left.current.set(key, e.currentTarget);
        if (pointerDown.current) waiting.current.set(key, e.currentTarget);
        else releaseSoon(key, e.currentTarget);
      },
    }),
  };
}

/**
 * @param {Object} props
 * @param {string} props.id test-id suffix (`paramblock-<id>`)
 * @param {string} props.title "Levels" / "Channel detector"
 * @param {string|null} [props.setLabel] replaces the title ("Levels set 2")
 * @param {string} props.tooltip the ⓘ of the summary
 * @param {string} props.defaultsText "default settings"
 * @param {string[]} [props.tail] summary parts after the fields (" · re-arm")
 * @param {Array} props.fields `{key, label, tooltip, group, value, defaultValue, min, max, minInclusive, maxExclusive,
 *   integer, linkedValue, link, display?(v), render(), reset?()}`; `display` = the text of a stored number in the
 *   unit of the input; `reset` writes the default
 * @param {Array<{name, label}>} [props.groups] the field groups of "Show all", in order
 * @param {Array<{name, label, value, tooltip}>} [props.fixed] the FIXED line
 * @param {(rowProps: (key: string) => Object) => JSX.Element} [props.topSlot] always shown when expanded (the re-arm
 *   box); it spreads `rowProps(key)` on the element around each of its fields
 * @param {Array} [props.slotFields] the fields of `topSlot`, shaped like `fields`
 * @param {boolean} [props.sameAsPrevious] the summary reads "same as above"
 * @param {boolean|string} [props.errorOpen] a server error names this block: open, red "!"; a string
 *   (editor UX Stage B3, from the error's `path`) names the field too: it is outlined and listed
 * @param {(() => void)|null} [props.onApplyToAll]
 * @param {string} [props.applyLabel]
 * @param {string} [props.applyTooltip]
 * @param {string} [props.changedTitle] "Changed from defaults"
 * @param {JSX.Element} [props.footer] a note under the block
 * @param {boolean} props.disabled
 * @param {string} [props.legacyTestId] the block's former test id (kept on the wrapper)
 * @param {{summary?: string, applyAll?: string}} [props.legacyIds] former test ids of the summary / apply button
 */
export default function ParamBlock({
  id, title, setLabel = null, tooltip = '', defaultsText, tail = [], fields: givenFields, groups = [], fixed = [], topSlot = null, slotFields = [],
  sameAsPrevious = false, errorOpen = false, onApplyToAll = null, applyLabel = 'Apply to all', applyTooltip = '',
  changedTitle = 'Changed from defaults', footer = null, disabled = false, legacyTestId, legacyIds = {},
}) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { held, bad, reset: releaseOnReset, rowProps } = useHeldRows([...givenFields, ...slotFields], disabled);
  const fields = givenFields.map((f) => (bad.includes(f.key) ? { ...f, badText: true } : f));
  const errors = fields.map((f) => fieldError(f)).filter(Boolean);
  const errorKey = typeof errorOpen === 'string' && errorOpen ? errorOpen : null;
  const invalid = errors.length > 0 || !!errorOpen;
  const serverField = (f) => errorKey != null && f.key === errorKey;
  // a block opened by an error stays open while its field is being corrected
  const expanded = open || invalid || anyHeld(held, [...fields, ...slotFields]);
  const summary = blockSummary({ fields, defaultsText, tail, sameAsPrevious });
  // also the field being edited and the field a server error names, even at the default
  const listed = listedFields(fields, { held, errorKey });
  const total = fields.length + fixed.length + slotFields.length;
  const tid = `paramblock-${id}`;
  const groupOf = (name) => fields.filter((f) => (f.group || '') === name);
  const ungrouped = fields.filter((f) => !groups.some((g) => g.name === f.group));

  const fieldRow = (f, withDefault) => (
    <span key={f.key} className={`inline-flex items-center gap-1 text-xs ${disabled ? 'text-gray-400' : 'text-gray-600'}`}
      {...rowProps(f.key)}>
      <span className={`shrink-0 ${fieldError(f) || serverField(f) ? 'text-red-700' : ''}`}>
        {f.label}
        <InfoTooltip text={f.tooltip} code={f.code || null} editor align="left" />
      </span>
      <span className={fieldError(f) || serverField(f) ? 'rounded ring-1 ring-red-400' : ''}
        data-server-error={serverField(f) ? 'true' : undefined}>{f.render()}</span>
      {withDefault && (
        <span className="text-[11px] text-gray-500">
          (default {inFieldUnit(f, f.defaultValue)})
          {f.reset && f.linkedValue == null && (
            <button type="button" disabled={disabled} onClick={() => { f.reset(); releaseOnReset(f.key); }} className="ml-1 text-indigo-700 disabled:text-gray-400"
              title="Back to the default" aria-label={`Reset ${f.label}`} data-testid={`${tid}-reset-${f.key}`}>↺</button>
          )}
        </span>
      )}
    </span>
  );

  return (
    <div className="basis-full w-full mt-1" data-testid={legacyTestId}>
      <div data-testid={tid}>
        <button type="button" className="text-xs text-gray-600 text-left bg-transparent border-0 p-0 shadow-none hover:text-gray-900" onClick={() => setOpen((o) => !o)}
          aria-expanded={expanded} data-testid={`${tid}-toggle`}>
          <span className="inline-block w-3">{expanded ? '▾' : '▸'}</span>
          {setLabel || title}:{' '}
          <span className="font-mono" data-testid={`${tid}-summary`}>
            <span data-testid={legacyIds.summary}>{summary}</span>
          </span>
          {invalid && <span className="ml-1 font-bold text-red-600" title={errors.join('; ') || 'A server error names this block'}>!</span>}
        </button>
        <InfoTooltip text={tooltip} editor align="left" testId={`info-${tid}`} />
        {expanded && (
          <div className={`mt-1 ml-3 flex flex-col gap-2 ${disabled ? 'opacity-80' : ''}`}>
            {topSlot?.(rowProps)}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-gray-600">
                {changedTitle}: {listed.length ? '' : <span className="text-gray-500">none</span>}
              </span>
              <button type="button" className="ml-auto text-xs text-indigo-700" onClick={() => setShowAll(!showAll)}
                aria-expanded={showAll} data-testid={`${tid}-showall`}>
                {showAll ? `Hide fields ▴` : `Show all ${total} fields ▾`}
              </button>
            </div>
            {listed.length > 0 && !showAll && (
              <div className="flex flex-wrap gap-x-4 gap-y-1" data-testid={`${tid}-changed`}>
                {listed.map((f) => fieldRow(f, true))}
              </div>
            )}
            {errors.length > 0 && (
              <ul className="text-xs text-red-600 list-disc list-inside">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
            )}
            {showAll && (
              <div className="grid gap-x-4 gap-y-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(17rem, 1fr))' }}
                data-testid={`${tid}-all`}>
                {groups.filter((g) => groupOf(g.name).length).map((g) => (
                  <div key={g.name} className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{g.label}</span>
                    {groupOf(g.name).map((f) => fieldRow(f, false))}
                  </div>
                ))}
                {ungrouped.length > 0 && (
                  <div className="flex flex-col gap-1">{ungrouped.map((f) => fieldRow(f, false))}</div>
                )}
              </div>
            )}
            {fixed.length > 0 && (
              <div className="text-xs text-gray-500" data-testid={`${tid}-fixed`}>
                <span className="font-semibold uppercase tracking-wide mr-2">Fixed</span>
                {fixed.map((x, i) => (
                  <span key={x.name}>
                    {i > 0 && ' · '}
                    {x.label} {fmtNum(x.value)}
                    <InfoTooltip text={x.tooltip} editor align="left" />
                  </span>
                ))}
              </div>
            )}
            {(onApplyToAll || footer) && (
              <div className="flex flex-wrap items-center gap-2">
                {onApplyToAll && (
                  <>
                    <button type="button" disabled={disabled} onClick={onApplyToAll}
                      className="py-0.5 px-2 border rounded text-xs text-indigo-700 border-indigo-300 hover:bg-indigo-50 disabled:text-gray-400"
                      data-testid={legacyIds.applyAll || `${tid}-apply-all`}>
                      {applyLabel}
                    </button>
                    <InfoTooltip text={applyTooltip} editor align="left" />
                  </>
                )}
                {footer}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
