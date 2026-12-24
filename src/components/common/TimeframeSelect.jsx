// src/components/common/TimeframeSelect.jsx
//
// A timeframe select with its reasons: every timeframe in one order, an impossible one disabled and marked
// "(not available)", the reasons in visible text under the select.
import { useId } from 'react';
import { getTimeframes, limitText, timeframeLabel, timeframesList, useTimeframes } from '../../api/timeframes';
import { reasonLines } from './timeframeReasons';

/**
 * @param {Object} props
 * @param {string} props.value the chosen code; one that is not possible stays chosen and enabled
 * @param {Array<{code: string, limit: Object|null, always?: boolean}>} props.options valueTimeframes()
 * @param {(tf: string) => void} props.onChange
 * @param {(select: JSX.Element) => JSX.Element} [props.wrap] the heading around the select; the line stays outside
 *   of it and takes its own row of a wrapping parent
 * @param {(tf: string) => string|undefined} [props.titleOf] the tooltip of an option
 */
export default function TimeframeSelect({
  value, options, onChange, wrap = (x) => x, titleOf = () => undefined, className = 'p-1 border rounded text-sm bg-white',
  disabled = false, ariaLabel, testId,
}) {
  useTimeframes();
  const lineId = useId();
  // FALLBACK: a server without the endpoint keeps the selects as they were, without the impossible ones
  const shown = getTimeframes().fromServer ? options : options.filter((o) => !o.limit || o.always || o.code === value);
  const chosen = options.find((o) => o.code === value);
  const lines = reasonLines(shown.filter((o) => o.code !== value));
  const lost = !chosen || chosen.limit
    ? `${timeframeLabel(value)} is not available here${limitText(chosen?.limit) ? `: ${limitText(chosen.limit)}` : '.'}` : null;
  const select = (
    <select className={className} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel} aria-describedby={lost || lines.length ? lineId : undefined} data-testid={testId} title={titleOf(value)}>
      {shown.map(({ code, limit }) => (
        <option key={code} value={code} disabled={!!limit && code !== value} title={titleOf(code)}>
          {timeframeLabel(code)}{limit ? ' (not available)' : ''}
        </option>
      ))}
      {!chosen && <option value={value ?? ''}>{timeframeLabel(value)} (not available)</option>}
    </select>
  );
  return (
    <>
      {wrap(select)}
      {(lost || lines.length > 0) && (
        <span id={lineId} className="basis-full order-last text-xs text-gray-500" data-testid={testId ? `${testId}-why` : undefined}>
          {lost && <span className="block text-amber-700">{lost}</span>}
          {lines.map((l) => <span key={l.text} className="block">{timeframesList(l.codes)}: {l.text}</span>)}
        </span>
      )}
    </>
  );
}
