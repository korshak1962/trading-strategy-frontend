// src/components/downloader/portfolioEdit.js
//
// Pure logic of the editable portfolios in the Downloader (screener
// logs/agents/architect_editable_portfolios_v1.md §1, §6): ticker lists, what "changed" means,
// which buttons are enabled, the texts, and the portfolio selected by default.
// State and requests: usePortfolioEditor.js. Markup: PortfolioActions.jsx.

/** "nvda, amd spy" → ['NVDA', 'AMD', 'SPY'] (upper case, no duplicates, order kept). */
export const parseTickers = (text) => [...new Set(
  String(text ?? '').split(/[\s,;]+/).map((t) => t.toUpperCase()).filter(Boolean),
)];

/** The list plus the tickers typed in `text` that it does not contain yet. */
export const addTickers = (tickers, text) => {
  const added = parseTickers(text).filter((t) => !tickers.includes(t));
  return added.length ? [...tickers, ...added] : tickers;
};

/** Same tickers in the same order (repeats ignored): the order is saved too, so a reorder is a change. */
export const sameTickers = (a = [], b = []) => {
  const x = [...new Set(a)];
  const y = [...new Set(b)];
  return x.length === y.length && x.every((t, i) => t === y[i]);
};

/** An ordinary (stored) portfolio; the auto ones have no id and cannot be saved or deleted. */
export const isStored = (p) => !!p && !p.dynamic && p.id != null;

// For onMouseDown of a button: a press must not blur the ticker field first. The typed ticker would
// become a chip, the buttons could move down and the click would be lost. The click handlers count
// the typed ticker themselves.
export const keepFocus = (e) => e.preventDefault();

const STORAGE_PREFIX = 'downloader.portfolio.';

export const readLastPortfolio = (market) => {
  try { return window.localStorage.getItem(STORAGE_PREFIX + market); } catch { return null; }
};

export const rememberPortfolio = (market, name) => {
  try { window.localStorage.setItem(STORAGE_PREFIX + market, name); } catch { /* not remembered */ }
};

/** The portfolio used last in this market, else the first one (it may have been deleted). */
export const defaultPortfolio = (portfolios, lastName) =>
  portfolios.find((p) => p.name === lastName) || portfolios[0] || null;

/**
 * State of the selected portfolio and its buttons.
 * @param {Object} s
 * @param {Object|null} s.base the portfolio as it was when its tickers were put on screen
 * @param {Object|null} s.listed the same portfolio in the latest list (null = no longer there)
 * @param {string[]} s.tickers the tickers on screen, a typed one included
 * @param {boolean} [s.conflict] the backend refused a save / delete with PORTFOLIO_CHANGED
 */
export const portfolioState = ({ base, listed, tickers, conflict = false }) => {
  const stored = isStored(base);
  const missing = stored && !listed;
  // Changed in another window since its tickers were put on screen: a save or a delete would be refused
  const changedElsewhere = stored && !missing && (conflict || listed.version > base.version);
  const differs = !sameTickers(tickers, base?.tickers || []);
  const usedBy = Array.isArray(listed?.usedBy) ? listed.usedBy : [];
  const editable = stored && !missing && !changedElsewhere;
  return {
    auto: !!base?.dynamic,
    missing,
    changedElsewhere,
    // a list whose portfolio is gone exists only on this screen
    dirty: missing ? tickers.length > 0 : differs,
    usedBy,
    canSave: editable && differs && tickers.length > 0,
    canSaveAs: tickers.length > 0,
    canDelete: editable && usedBy.length === 0,
  };
};

const count = (n) => `${n} ticker${n === 1 ? '' : 's'}`;
const quoted = (names) => names.map((n) => `"${n}"`).join(', ');

export const usedByText = (usedBy) => {
  if (!usedBy.length) return null;
  return usedBy.length === 1
    ? `Used by the scheduled job ${quoted(usedBy)}. To delete the portfolio, delete that job first.`
    : `Used by the scheduled jobs ${quoted(usedBy)}. To delete the portfolio, delete those jobs first.`;
};

/** After Save; the part about new tickers only when some were added. */
export const savedText = (saved, previousTickers, usedBy = []) => {
  const text = `Saved "${saved.name}" (${count(saved.tickers.length)}).`;
  if (!usedBy.length) return text;
  const jobs = usedBy.length === 1
    ? `The scheduled job ${quoted(usedBy)} uses the new list from its next run.`
    : `The scheduled jobs ${quoted(usedBy)} use the new list from their next run.`;
  const added = saved.tickers.some((t) => !previousTickers.includes(t));
  return `${text} ${jobs}${added
    ? ' A new ticker without history is skipped there: press Download once to load it.' : ''}`;
};

export const createdText = (p) => `Created "${p.name}" (${count(p.tickers.length)}).`;
export const deletedText = (name) => `Deleted "${name}". Downloaded prices are kept.`;
export const deleteQuestion = (p) =>
  `Delete the portfolio "${p.name}" (${count((p.tickers || []).length)})? This cannot be undone. Downloaded prices are kept.`;
export const changedElsewhereText = (name) =>
  `"${name}" was changed in another window. Your list is still on screen.`;
export const missingText = (name) =>
  `"${name}" no longer exists: it was deleted in another window. Your list is still on screen; use Save as new to keep it.`;

/**
 * Text of a failed save / create / delete: the backend's own text when there is one.
 * @param {Error} err `status` is absent when no answer came at all
 * @param {string} what for example: Saving "EM" failed
 */
export const requestErrorText = (err, what) => {
  if (err?.status == null) return `${what}: the backend did not answer. Your tickers are still on screen; try again.`;
  if (!err.hasMessage) {
    if (err.code === 'PORTFOLIO_IN_USE') return `${what}. ${usedByText(err.schedules || []) || 'A scheduled job uses it.'}`;
    if (err.code === 'NAME_EXISTS') return `${what}: a portfolio with this name already exists.`;
  }
  return err.detail || err.message;
};
