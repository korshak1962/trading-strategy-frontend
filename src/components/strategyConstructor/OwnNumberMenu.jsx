// src/components/strategyConstructor/OwnNumberMenu.jsx
//
// "+ Own number": gives one timeframe its own Min channel width, in the Constructor and in the run forms. A menu of the
// timeframes that can get one; with a single one left the button names it and adds it at once. The caller moves the
// focus into the new field after a pick.
import { useEffect, useRef, useState } from 'react';
import { timeframeLabel } from '../../api/timeframes';

const TOOLTIP = 'Give one timeframe its own Min channel width. The others keep the common number.';

/**
 * @param {Object} props
 * @param {string[]} props.timeframes the codes to offer, from short to long; none = nothing is shown
 * @param {(tf: string) => void} props.onPick
 * @param {Object} [props.buttonRef]
 * @param {boolean} [props.disabled]
 */
export default function OwnNumberMenu({ timeframes, onPick, buttonRef = null, disabled = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const items = () => [...(rootRef.current?.querySelectorAll('[role="menuitem"]') || [])];
  const button = () => rootRef.current?.querySelector('[data-own-number]');

  useEffect(() => {
    if (!open) return undefined;
    items()[0]?.focus();
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!timeframes.length) return null;
  const single = timeframes.length === 1;
  const pick = (tf) => { setOpen(false); onPick(tf); };
  const onMenuKey = (e) => {
    const list = items();
    const at = list.indexOf(document.activeElement);
    const to = { ArrowDown: (at + 1) % list.length, ArrowUp: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
    if (to != null) {
      e.preventDefault();
      list[to]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault(); // the editor's own Escape does not see it
      e.stopPropagation();
      setOpen(false);
      button()?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <span className="relative inline-block" ref={rootRef}>
      <button type="button" ref={buttonRef} disabled={disabled} title={TOOLTIP} data-own-number="" data-testid="own-number-add"
        className="own-number-btn text-xs text-gray-700 hover:bg-gray-100 disabled:text-gray-400"
        aria-haspopup={single ? undefined : 'menu'} aria-expanded={single ? undefined : open}
        onClick={() => (single ? pick(timeframes[0]) : setOpen((v) => !v))}
        onKeyDown={(e) => { if (!single && !open && e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } }}>
        {single ? `+ Own number for ${timeframeLabel(timeframes[0])}` : '+ Own number ▾'}
      </button>
      {open && !single && (
        <div role="menu" aria-label="Timeframe of the own number" onKeyDown={onMenuKey} data-testid="own-number-menu"
          className="absolute left-0 top-full z-20 mt-1 flex flex-col min-w-full p-1 border rounded bg-white shadow-lg">
          {timeframes.map((tf) => (
            <button key={tf} type="button" role="menuitem" tabIndex={-1} onClick={() => pick(tf)} data-testid={`own-number-${tf}`}
              className="own-number-item text-sm text-gray-700 hover:bg-gray-100">{timeframeLabel(tf)}</button>
          ))}
        </div>
      )}
    </span>
  );
}
