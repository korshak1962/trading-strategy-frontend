// src/components/strategyConstructor/IndicatorNumbersGroup.jsx
//
// A folded group of indicator numbers ("Level zone settings"), in the editor and in the run form. The title comes from
// the server's description; the closed line names the numbers that are not the defaults.
import { useState } from 'react';

/**
 * @param {Object} props
 * @param {string} props.id the id of the line that opens it
 * @param {string} props.title
 * @param {string} props.changed "Swing bars 4, Min touches 3"; '' = none
 * @param {string} [props.unchanged] what the closed line says when none is changed
 * @param {string|null} [props.openKey] opens the group: a wrong number, a search. Another key opens it again after the user closed it
 * @param {React.ReactNode} props.children the fields
 */
export default function IndicatorNumbersGroup({ id, title, changed, unchanged = 'default settings', openKey = null, children }) {
  const [open, setOpen] = useState(openKey != null);
  const [seenKey, setSeenKey] = useState(openKey);
  if (openKey !== seenKey) {
    setSeenKey(openKey);
    if (openKey != null) setOpen(true);
  }
  return (
    <div className="mt-2 mb-1" data-testid="indicator-numbers-group">
      <button type="button" id={id} aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="text-xs text-gray-600 text-left bg-transparent border-0 p-0 shadow-none hover:text-gray-900">
        <span className="inline-block w-3">{open ? '▾' : '▸'}</span>
        <span className="font-semibold">{title}</span>: {changed || unchanged}
      </button>
      {open && <div className="mt-1 ml-3">{children}</div>}
    </div>
  );
}
