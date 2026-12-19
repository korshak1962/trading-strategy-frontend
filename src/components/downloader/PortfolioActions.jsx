// src/components/downloader/PortfolioActions.jsx
//
// Under the Downloader's ticker list: Save / Save as new... / Delete of the selected portfolio, its
// messages, the delete confirmation and the "New portfolio" block
// (screener logs/agents/architect_editable_portfolios_v1.md §6). It sits inside the Download form,
// so no button submits it and Enter in the name field creates the portfolio.
import { useEffect, useRef, useState } from 'react';
import AskHelperLink from '../helper/AskHelperLink';
import TickerChips from './TickerChips';
import {
  addTickers, changedElsewhereText, deleteQuestion, keepFocus, missingText, usedByText,
} from './portfolioEdit';

const PLAIN = 'py-1 px-3 rounded border border-gray-300 bg-white text-gray-700 text-sm hover:bg-gray-50 disabled:text-gray-400 disabled:hover:bg-transparent';
const PRIMARY = 'py-1 px-3 rounded bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:bg-gray-400';

/**
 * "New portfolio": name + tickers. What is typed stays there when the request fails.
 * @param {Object} props
 * @param {string} props.market
 * @param {string[]} props.initialTickers
 * @param {boolean} props.creating the request is running
 * @param {boolean} props.disabled the form is locked (creating, or a download runs)
 * @param {(name: string, tickers: string[]) => Promise<false|{ok: boolean, error?: string}>} props.onCreate
 * @param {() => void} props.onCancel
 */
export function NewPortfolioBlock({ market, initialTickers, creating, disabled, onCreate, onCancel }) {
  const [name, setName] = useState('');
  const [tickers, setTickers] = useState(initialTickers);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(null);
  const nameRef = useRef(null);

  useEffect(() => { nameRef.current?.focus(); }, []);

  const effective = addTickers(tickers, draft);

  const submit = async () => {
    if (!name.trim()) { setError('Enter a name'); return; }
    if (effective.length === 0) { setError('Add at least one ticker'); return; }
    setError(null);
    setTickers(effective);
    setDraft('');
    const res = await onCreate(name.trim(), effective);
    if (res && !res.ok) setError(res.error);
  };

  return (
    <div className="mt-3 p-3 rounded border border-gray-300 bg-gray-50" role="group" aria-label="New portfolio" data-testid="new-portfolio">
      <p className="font-medium text-sm mb-2">New portfolio ({market})</p>
      <label htmlFor="dl-new-name" className="block text-sm text-gray-700 mb-1">Name</label>
      <input
        id="dl-new-name"
        ref={nameRef}
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          submit();
        }}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        className="w-full p-2 border rounded bg-white uppercase"
      />
      <p className="mt-1 mb-2 text-xs text-gray-500">Up to 40 letters, digits, _ and -. Spaces become _.</p>
      <span className="block text-sm text-gray-700 mb-1">Tickers</span>
      <TickerChips tickers={tickers} onChange={setTickers} draft={draft} onDraftChange={setDraft} disabled={disabled} />
      {error && <div className="form-error" role="alert">{error} <AskHelperLink text={error} source="New portfolio" /></div>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onMouseDown={keepFocus} onClick={onCancel} disabled={disabled} className={PLAIN}>Cancel</button>
        <button type="button" onMouseDown={keepFocus} onClick={submit} disabled={disabled} className={PRIMARY}>
          {creating ? 'Creating…' : 'Create'}
        </button>
      </div>
    </div>
  );
}

/**
 * Give it the portfolio's name as `key`: another selection closes the delete question.
 * @param {Object} props
 * @param {Object} props.editor the usePortfolioEditor result
 * @param {boolean} props.disabled the portfolio part of the form is locked
 * @param {() => void} props.onSaveAs open the "New portfolio" block with the tickers on screen
 * @param {(next: Object|null) => void} props.onDeleted `next` is selected instead
 */
export default function PortfolioActions({ editor, disabled, onSaveAs, onDeleted }) {
  const { base, state, busy, message } = editor;
  const [asked, setAsked] = useState(false);
  const confirming = asked && state.canDelete;

  if (!base) return null;

  const confirmDelete = async () => {
    const next = await editor.remove();
    setAsked(false);
    if (next !== false) onDeleted(next);
  };

  return (
    <div className="mt-2" data-testid="portfolio-actions">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => editor.save()}
          disabled={disabled || !state.canSave}
          title={state.auto ? 'An auto portfolio cannot be changed' : 'Replace the saved list of this portfolio'}
          className={PRIMARY}
        >
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={onSaveAs}
          disabled={disabled || !state.canSaveAs}
          title="Store these tickers as another portfolio"
          className={PLAIN}
        >
          Save as new…
        </button>
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => { editor.clearMessage(); setAsked(true); }}
          disabled={disabled || !state.canDelete || confirming}
          className="ml-auto py-1 px-3 rounded border border-red-600 text-red-600 text-sm hover:bg-red-50 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
        >
          Delete
        </button>
      </div>

      {state.auto && (
        <p className="mt-2 text-xs text-gray-500">Built automatically. Use Save as new to keep your own copy.</p>
      )}
      {state.usedBy.length > 0 && !state.auto && (
        <p className="mt-2 text-xs text-gray-500">{usedByText(state.usedBy)}</p>
      )}

      {confirming && (
        <div className="mt-2 p-3 rounded bg-red-50 border border-red-300 text-red-800 text-sm" role="alertdialog" aria-label="Confirm delete">
          <p>{deleteQuestion(base)}</p>
          {state.dirty && <p className="mt-1">The unsaved changes on screen are lost too.</p>}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={confirmDelete}
              disabled={disabled}
              className="px-3 py-1 rounded bg-red-600 text-white hover:bg-red-700 disabled:bg-gray-400"
            >
              {busy === 'delete' ? 'Deleting…' : 'Confirm delete'}
            </button>
            <button type="button" onClick={() => setAsked(false)} disabled={disabled} className={PLAIN}>Cancel</button>
          </div>
        </div>
      )}

      {state.changedElsewhere && (
        <div className="mt-2 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="alert">
          <p>{changedElsewhereText(base.name)}</p>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => editor.loadSaved()}
            disabled={disabled}
            className="mt-2 px-2 py-1 rounded border border-amber-400 bg-white text-amber-800 hover:bg-amber-100 text-xs font-medium"
          >
            Load saved list
          </button>
        </div>
      )}
      {state.missing && (
        <div className="mt-2 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="alert">
          {missingText(base.name)}
        </div>
      )}
      {message?.kind === 'error' && (
        <div className="form-error" role="alert">{message.text} <AskHelperLink text={message.text} source="Portfolio" /></div>
      )}
      {message?.kind === 'info' && (
        <div className="mt-2 p-2 rounded bg-blue-50 border border-blue-200 text-blue-800 text-sm" role="status">{message.text}</div>
      )}
    </div>
  );
}
