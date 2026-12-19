// src/components/downloader/usePortfolioEditor.js
//
// State and requests of the portfolio part of the Downloader form: the market's portfolios, the
// selected one, the tickers on screen (with the one being typed), save / create / delete.
// Rules (screener logs/agents/architect_editable_portfolios_v1.md §1, §5, §6):
// - `base` is the portfolio as it was when its tickers were put on screen. Its version goes with
//   a save or a delete, so a change made in another window is noticed and never overwritten;
// - reloading the list never touches the tickers on screen;
// - one request at a time (a ref, so a double click cannot start two).
import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortfolio, deletePortfolio, fetchPortfolios, updatePortfolio } from '../../api/downloaderApi';
import {
  addTickers, createdText, defaultPortfolio, deletedText, portfolioState, readLastPortfolio,
  rememberPortfolio, requestErrorText, savedText,
} from './portfolioEdit';

const sameEntry = (a, b) => (b.id != null ? a.id === b.id : a.name === b.name);

/**
 * @param {Object} p
 * @param {string} p.market the form's market
 * @param {() => void} p.onListChanged a portfolio was saved, created or deleted
 */
export default function usePortfolioEditor({ market, onListChanged }) {
  const [portfolios, setPortfolios] = useState([]);
  const [base, setBase] = useState(null);
  const [tickers, setTickers] = useState([]);
  const [draft, setDraft] = useState(''); // ticker text not yet turned into a chip
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(null); // 'save' | 'create' | 'delete' | 'load'
  const [message, setMessage] = useState(null); // { kind: 'info' | 'error', text }

  const busyRef = useRef(false);
  // Number of the latest list: an answer requested before it is dropped.
  const listSeq = useRef(0);

  const listed = base ? portfolios.find((p) => sameEntry(p, base)) || null : null;
  // What the user sees, the typed ticker included: Save, Save as new and Download all use it.
  const effective = useMemo(() => addTickers(tickers, draft), [tickers, draft]);
  const state = portfolioState({ base, listed, tickers: effective, conflict });

  const putList = useCallback((next) => {
    listSeq.current += 1;
    setPortfolios(next);
  }, []);

  /** Puts a portfolio's saved tickers on screen. */
  const show = useCallback((p) => {
    setBase(p);
    setTickers(p ? [...(p.tickers || [])] : []);
    setDraft('');
    setConflict(false);
  }, []);

  /** Shows the portfolio and remembers it as the market's last used one. */
  const select = (p) => {
    show(p);
    if (p) rememberPortfolio(p.market || market, p.name);
  };

  /** A freshly loaded market: its last used portfolio, else the first. Returns the choice. */
  const init = useCallback((list, forMarket) => {
    const p = defaultPortfolio(list, readLastPortfolio(forMarket));
    putList(list);
    show(p);
    return p;
  }, [putList, show]);

  /** Reloads the list only; a failure keeps the list already shown. */
  const refreshList = useCallback(async () => {
    const seq = ++listSeq.current;
    try {
      const list = await fetchPortfolios(market);
      if (seq === listSeq.current && Array.isArray(list)) setPortfolios(list);
    } catch (err) {
      console.error('Failed to refresh the portfolios:', err);
    }
  }, [market]);

  const changeTickers = (next) => {
    setTickers(next);
    setMessage(null);
  };

  const commitDraft = () => {
    setTickers(effective);
    setDraft('');
  };

  // Runs one request at a time; resolves to `fn`'s result, or false when one is already running.
  const exclusive = async (kind, fn) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(kind);
    setMessage(null);
    try {
      return await fn();
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  // After a change: the lists of this form and of the scheduled jobs.
  const reloadLists = () => {
    refreshList();
    onListChanged?.();
  };

  /** Save: replaces the stored list. Resolves to true when it is stored. */
  const save = () => exclusive('save', async () => {
    if (!state.canSave) return false;
    commitDraft();
    try {
      const saved = await updatePortfolio(base.id, { tickers: effective, version: base.version });
      const entry = { ...listed, ...saved };
      putList(portfolios.map((p) => (sameEntry(p, base) ? entry : p)));
      show(entry);
      setMessage({ kind: 'info', text: savedText(entry, base.tickers || [], state.usedBy) });
      reloadLists();
      return true;
    } catch (err) {
      if (err.code === 'PORTFOLIO_CHANGED') {
        setConflict(true);
        refreshList();
      } else if (err.status === 404) {
        // deleted in another window: the "no longer exists" line explains it
        putList(portfolios.filter((p) => !sameEntry(p, base)));
        reloadLists();
      } else {
        setMessage({ kind: 'error', text: requestErrorText(err, `Saving "${base.name}" failed`) });
      }
      return false;
    }
  });

  /**
   * Create: the new portfolio becomes the selected one.
   * @returns {Promise<false|{ok: boolean, error?: string}>} the error is shown in the "New portfolio" block
   */
  const create = (name, newTickers) => exclusive('create', async () => {
    try {
      const created = await createPortfolio({ name, market, tickers: newTickers });
      putList([...portfolios.filter((p) => !p.dynamic), created, ...portfolios.filter((p) => p.dynamic)]);
      select(created);
      setMessage({ kind: 'info', text: createdText(created) });
      reloadLists();
      return { ok: true };
    } catch (err) {
      if (err.code === 'NAME_EXISTS') refreshList();
      return { ok: false, error: requestErrorText(err, 'Creating the portfolio failed') };
    }
  });

  /** Delete. Resolves to the portfolio selected instead, or false when nothing was deleted. */
  const remove = () => exclusive('delete', async () => {
    const finish = (text) => {
      const rest = portfolios.filter((p) => !sameEntry(p, base));
      const next = defaultPortfolio(rest, null);
      putList(rest);
      select(next);
      setMessage({ kind: 'info', text });
      reloadLists();
      return next;
    };
    try {
      await deletePortfolio(base.id, base.version);
      return finish(deletedText(base.name));
    } catch (err) {
      if (err.status === 404) return finish(`"${base.name}" was already deleted in another window.`);
      if (err.code === 'PORTFOLIO_CHANGED') setConflict(true);
      else setMessage({ kind: 'error', text: requestErrorText(err, `Deleting "${base.name}" failed`) });
      // changed or in use: show what it looks like now
      if (err.status === 409) refreshList();
      return false;
    }
  });

  /** "Load saved list" after a change in another window: replaces the tickers on screen. */
  const loadSaved = () => exclusive('load', async () => {
    try {
      const list = await fetchPortfolios(market);
      putList(list);
      const p = list.find((x) => sameEntry(x, base));
      if (p) show(p); // else the "no longer exists" line appears
    } catch (err) {
      setMessage({ kind: 'error', text: requestErrorText(err, 'Loading the saved list failed') });
    }
  });

  /** "reset to portfolio": the saved tickers as last loaded. */
  const reset = () => {
    show(listed || base);
    setMessage(null);
  };

  return {
    portfolios, base, tickers, draft, effective, state, busy, message,
    setDraft, changeTickers, commitDraft, init, select, refreshList, save, create, remove, loadSaved, reset,
    clearMessage: () => setMessage(null),
  };
}
