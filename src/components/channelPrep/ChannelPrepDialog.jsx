// src/components/channelPrep/ChannelPrepDialog.jsx
//
// The question before a long channel calculation. The focus starts on Not now; Escape, ✕ and a click outside
// are Not now too, so Enter pressed twice in the form never starts a long run.
import { useEffect, useId, useRef } from 'react';
import { timeframeLabel } from '../../api/timeframes';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ESCAPE_LEVEL } from '../../utils/escapeStack';
import { useTabActive } from '../tabActive';
import { count, manyPairs, pairsTexts, PREP_KIND, questionTexts, questionTitle } from './channelPrepText';
import '../watch/watch.css';

/**
 * @param {Object} props
 * @param {{estimateSeconds: number, pairs?: number, maxPairs?: number, items: Array}} props.question more channel
 *   calculations (`pairs`) than `maxPairs`: the same dialog tells their number too
 * @param {string} props.kind PREP_KIND
 * @param {(yes: boolean) => void} props.onDecide
 */
export default function ChannelPrepDialog({ question, kind, onDecide }) {
  const id = useId();
  const boxRef = useRef(null);
  const notNowRef = useRef(null);
  const active = useTabActive(); // the tab may be hidden when the answer arrives
  const no = () => { onDecide(false); };

  useEscapeLayer(no, { enabled: active, level: ESCAPE_LEVEL.CONFIRM });
  useEffect(() => { if (active) notNowRef.current?.focus(); }, [active]);

  const onKeyDown = (e) => {
    // Enter still held down from the form answers nothing
    if (e.key === 'Enter' && e.repeat) { e.preventDefault(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(boxRef.current?.querySelectorAll('button, [tabindex="0"]') || []);
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const many = question.items.length > 5;
  const pairs = manyPairs(question);
  const goText = pairs ? `Run all ${count(question.pairs)} calculations` : kind === PREP_KIND.OPTIMIZE ? 'Calculate and optimize' : 'Calculate and run';
  return (
    <div className="watch-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) no(); }}>
      <div ref={boxRef} className="watch-modal" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`} onKeyDown={onKeyDown} data-testid="channel-prep-dialog">
        <div className="flex items-start justify-between gap-2 mb-3">
          <h2 id={`${id}-title`} className="text-lg font-bold">{questionTitle(question)}</h2>
          <button type="button" onClick={no} className="text-gray-500 hover:text-gray-800" aria-label={pairs ? 'Change the ranges' : 'Not now'}>✕</button>
        </div>
        <div id={`${id}-body`} className="text-sm text-gray-700 space-y-3">
          {pairsTexts(question).map((t) => <p key={t}>{t}</p>)}
          {question.items.length > 0 && (
            <>
              <p>This run needs channels that have not been calculated yet:</p>
              <div className={many ? 'max-h-36 overflow-y-auto' : undefined} tabIndex={many ? 0 : undefined}
                role={many ? 'group' : undefined} aria-label={many ? 'Channels to calculate' : undefined}>
                <table className="ml-4 tabular-nums" data-testid="channel-prep-items">
                  <tbody>
                    {question.items.map((i, n) => (
                      <tr key={n}>
                        <td className="pr-6 py-0.5">{[i.ticker, timeframeLabel(i.timeframe)].filter(Boolean).join(' · ')}</td>
                        <td className="py-0.5 text-right">{count(i.bars)} bars{i.widths > 1 ? ` · ${count(i.widths)} calculations` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {questionTexts(kind, question).map((t) => <p key={t}>{t}</p>)}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" ref={notNowRef} onClick={no}
            className="py-2 px-4 border rounded text-gray-700 hover:bg-gray-100" data-testid="channel-prep-not-now">
            {pairs ? 'Change the ranges' : 'Not now'}
          </button>
          <button type="button" onClick={() => onDecide(true)}
            className="py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700" data-testid="channel-prep-go">
            {goText}
          </button>
        </div>
      </div>
    </div>
  );
}
