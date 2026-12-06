// src/components/helper/AskHelperLink.jsx
//
// "Ask helper" at the end of an error / warning line (screener logs/agents/designer.md §5): opens
// the Helper with a pre-filled question (never sent by itself). While it is on screen, the error it
// sits next to is the Helper's "last problem" (helper/helperContextStore.js); it is forgotten when
// the error disappears.
import { useEffect } from 'react';
import { askQuestionFor, clearProblem, openHelper, recordProblem } from '../../helper/helperContextStore';
import './HelperPanel.css';

/**
 * @param {Object} props
 * @param {string} props.text the error / warning text as shown
 * @param {'error'|'warning'} [props.kind]
 * @param {string|null} [props.reason] the backend's problem reason (`withProblem` / errorReason)
 * @param {string|null} [props.code] an error / warning code
 * @param {string|null} [props.path] the problem locator
 * @param {string|null} [props.source] what failed ("Optimize", "Download")
 * @param {boolean} [props.record] false: do not make it the "last problem" (warnings are recorded as warnings)
 */
export default function AskHelperLink({
  text, kind = 'error', reason = null, code = null, path = null, source = null, record = kind === 'error',
}) {
  const message = typeof text === 'string' ? text : '';
  useEffect(() => {
    if (!record || !message) return undefined;
    const token = recordProblem({ source, message, reason, code, path });
    return () => clearProblem(token);
  }, [record, message, reason, code, path, source]);

  if (!message) return null;
  return (
    <button
      type="button"
      className="helper-ask-link"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openHelper({ prefill: askQuestionFor(message, kind) });
      }}
      title={kind === 'warning'
        ? 'Ask the helper what this warning means'
        : 'Ask the helper what this error means and how to fix it'}
      data-testid="helper-ask-link"
    >
      <span aria-hidden="true">?</span> Ask helper
    </button>
  );
}
