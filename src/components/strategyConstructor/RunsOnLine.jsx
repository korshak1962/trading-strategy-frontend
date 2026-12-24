// src/components/strategyConstructor/RunsOnLine.jsx
//
// "Runs on Hour, Day. Why not Week, Month?" of a strategy's rules, with every cause behind the question.
import { useId, useState } from 'react';
import { timeframesList, timeframeCodes, useTimeframes } from '../../api/timeframes';
import { whereCanRun } from '../../utils/whereCanRun';

/**
 * @param {Object} props
 * @param {Array} props.rules the rules (draft or stored form)
 * @param {string} [props.testId]
 * @param {JSX.Element} [props.children] shown at the end of the line
 */
export default function RunsOnLine({ rules, testId, children = null }) {
  useTimeframes();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const { allowed, causes } = whereCanRun(rules);
  const excluded = timeframeCodes().filter((tf) => !allowed.includes(tf));
  const none = allowed.length === 0;
  const shown = none || (open && excluded.length > 0);
  return (
    <div className="text-sm text-gray-600" data-testid={testId}>
      <span className={none ? 'text-amber-700' : undefined}>
        {none ? 'Runs on no timeframe.' : excluded.length === 0 ? 'Runs on any timeframe.' : <>Runs on <b>{timeframesList(allowed)}</b>.</>}
      </span>
      {!none && excluded.length > 0 && (
        <button type="button" className="ml-1 border-0 bg-transparent p-0 text-xs text-blue-700 hover:bg-transparent hover:underline" aria-expanded={shown}
          aria-controls={listId} onClick={() => setOpen((v) => !v)} data-testid={testId ? `${testId}-why` : undefined}>
          Why not {timeframesList(excluded)}? <span aria-hidden="true">{shown ? '▴' : '▾'}</span>
        </button>
      )}
      {(rules || []).length === 0 && <span className="ml-1 text-xs text-gray-500">No rules yet: the rules decide.</span>}
      {children}
      {shown && (
        <ul id={listId} className={`mt-1 text-xs ${none ? 'text-amber-700' : 'text-gray-600'}`} data-testid={testId ? `${testId}-causes` : undefined}>
          {causes.map((c) => (
            <li key={`${c.ruleIndex}.${c.condIndex}.${c.text}`}>{timeframesList(c.timeframes)}: {c.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
