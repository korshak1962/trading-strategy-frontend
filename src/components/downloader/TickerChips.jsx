// src/components/downloader/TickerChips.jsx
import { addTickers, keepFocus } from './portfolioEdit';

/**
 * Editable ticker list: removable chips, an input (Enter or comma adds; uppercased,
 * deduplicated) and, with `onReset`, a "reset to portfolio" link. The text being typed (`draft`)
 * belongs to the parent, so a button pressed right after typing counts that ticker too.
 * `note` is shown after the ticker count.
 */
const TickerChips = ({ tickers, onChange, draft, onDraftChange, onReset = null, note = null, disabled = false }) => {
  const addDraft = () => {
    const next = addTickers(tickers, draft);
    if (next !== tickers) onChange(next);
    if (draft !== '') onDraftChange('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addDraft();
    } else if (e.key === 'Backspace' && draft === '' && tickers.length > 0) {
      onChange(tickers.slice(0, -1));
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1 p-2 border rounded bg-white min-h-[42px]">
        {tickers.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-sm"
          >
            {t}
            {!disabled && (
              <button
                type="button"
                className="text-blue-600 hover:text-red-600 leading-none"
                onClick={() => onChange(tickers.filter((x) => x !== t))}
                aria-label={`Remove ${t}`}
                title={`Remove ${t}`}
              >
                ×
              </button>
            )}
          </span>
        ))}
        <input
          type="text"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={addDraft}
          disabled={disabled}
          placeholder={tickers.length ? 'Add…' : 'Add ticker, Enter'}
          className="flex-1 min-w-[80px] outline-none text-sm py-0.5"
          aria-label="Add ticker"
        />
      </div>
      <div className="mt-1 flex justify-between text-xs text-gray-500">
        <span>
          {tickers.length} ticker{tickers.length === 1 ? '' : 's'}
          {note && <> - <span className="text-amber-700">{note}</span></>}
        </span>
        {onReset && (
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={onReset}
            disabled={disabled}
            className="text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
          >
            reset to portfolio
          </button>
        )}
      </div>
    </div>
  );
};

export default TickerChips;
