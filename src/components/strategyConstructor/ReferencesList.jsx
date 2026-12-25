// src/components/strategyConstructor/ReferencesList.jsx
//
// The references of a constructed strategy as list items (cases, watches, parameter profiles and,
// stage 4d, screener filters with a strategy condition pinned to it):
// the delete-blocked banner of the editor and the "Where to save" box of the unpack dialog (4c-2a).
import { strategyLabel } from './constructedFormat';
import { timeframeLabel } from '../../api/timeframes';

/** @param {{references: {cases: Array, watches: Array, profiles: Array}, testId?: string}} props */
export default function ReferencesList({ references, testId }) {
  return (
    <ul className="mt-1 list-disc pl-5 text-sm" data-testid={testId}>
      {references.cases.map((c) => (
        <li key={`c${c.id}`}>case «{c.name || `#${c.id}`}»{c.version != null ? ` (v${c.version})` : ''}</li>
      ))}
      {references.watches.map((w) => (
        <li key={`w${w.id}`}>watch «{w.name || `#${w.id}`}»{w.status ? ` · ${w.status}` : ''}</li>
      ))}
      {references.profiles.map((p, i) => (
        <li key={`p${i}`}>parameter profile {p.ticker} {timeframeLabel(p.timeframe)}{p.strategyKey ? ` · ${String(p.strategyKey).split('+').map((x) => strategyLabel(x)).join(' + ')}` : ''}</li>
      ))}
      {(references.filters || []).map((f) => (
        <li key={`f${f.id}`} data-testid="reference-filter">
          screener filter «{f.name || `#${f.id}`}»{f.version != null ? ` (v${f.version})` : ''}{f.active === false ? ' · off' : ''}
        </li>
      ))}
    </ul>
  );
}
