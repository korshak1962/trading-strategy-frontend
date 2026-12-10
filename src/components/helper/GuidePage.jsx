// src/components/helper/GuidePage.jsx
//
// The user guide as a page of the app (screener logs/agents/designer.md helper §4 "Guide
// citation", open question 6): `/?guide=<file>#<anchor>` renders docs/user-guide/<file>.md, bundled
// at build time (helper/guideFiles.js). Opened in a new browser tab from a Helper citation, so the
// chat stays visible next to it. A query parameter, not a hash route: the hash stays free for the
// section anchor, and the app's tab routes are untouched. main.jsx renders this page instead of
// the app when `?guide=` is present.
//
// Translation on demand (screener logs/agents/architect.md guide_translation §3): `&lang=ru`
// shows the opened section translated by AI, one section (unit, helper/guideSections.js) per
// request, cached on the server. The page renders unit by unit, English until a unit's translation
// arrives; **Show English** removes `lang`. Translated units keep the English heading ids, so
// citations and in-guide links work in both modes.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import './HelperPanel.css';
import HelperMarkdown from './helperMarkdown';
import { loadGuideFiles } from '../../helper/guideFiles';
import {
  baseLanguage, browserLanguage, dismissGuideTranslateNotice, guideTranslateNotice, isGuideTranslateNoticeDismissed,
} from '../../helper/guideTranslateNotice';
import { GUIDE_FILE_ORDER, GUIDE_FILE_TITLES, guideHref, guideLangOf, guideUrl } from '../../helper/guideIndex';
import { splitGuideUnits, splitHeadingLine, unitForAnchor, unitSourceHash, unitsToOpen } from '../../helper/guideSections';
import { canRetry, createTranslationQueue, unitStateText } from '../../helper/guideTranslation';
import { lastQuestionLanguage, translateLanguages, translateOffered } from '../../helper/questionLanguage';
import { fetchHelperStatus, translateGuideSection } from '../../api/helperApi';

const currentHash = () => decodeURIComponent(window.location.hash.replace(/^#/, ''));

const scrollToHash = () => {
  const id = currentHash();
  if (!id) { window.scrollTo(0, 0); return; }
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ block: 'start' });
};

const languageLabel = (l) => (l ? `${l.name}${l.nativeName && l.nativeName !== l.name ? ` (${l.nativeName})` : ''}` : '');

/**
 * The guide is English only for a language the app does not translate: for such a browser, a
 * dismissible hint to use the browser's Translate. translate="no" so the hint itself is not
 * translated away.
 */
export function GuideTranslateNotice({ notice, onDismiss }) {
  if (!notice) return null;
  return (
    <div className="helper-box helper-box--info guide-translate-notice" translate="no" lang="en"
      role="note" data-testid="guide-translate-notice">
      <span>
        The user guide is in English. UI labels in <strong>bold</strong> stay in English, as on screen.
        {' '}<span lang={notice.hintLang}>{notice.hint}</span>
      </span>
      <button type="button" className="helper-btn" onClick={onDismiss} aria-label="Dismiss">✕</button>
    </div>
  );
}

/**
 * The translate bar at the top of the article.
 * @param {Object} props
 * @param {'translated'|'unavailable'|'offer'} props.mode
 * @param {{code, name, nativeName}|null} props.language the page's language (translated) or the offered one
 * @param {Array<{code, name, nativeName}>} props.languages the allow-list (offer without a known language)
 */
export function GuideTranslateBar({ mode, language, languages = [], onTranslate, onShowEnglish }) {
  const [pick, setPick] = useState(languages[0]?.code || '');
  if (!mode) return null;
  const box = (body, kind = 'info') => (
    <div className={`helper-box helper-box--${kind} guide-translate-bar`} translate="no" lang="en" role="note"
      data-testid="guide-translate-bar" data-mode={mode}>
      {body}
    </div>
  );
  if (mode === 'translated') {
    return box(
      <>
        <span>🌐 Translated by AI into {languageLabel(language)}. Labels in <strong>bold</strong> stay in English.</span>
        <button type="button" className="helper-btn" onClick={onShowEnglish} data-testid="guide-show-english"
          title="Show the original English text of the guide">Show English</button>
      </>,
    );
  }
  if (mode === 'unavailable') {
    return box(
      <>
        <span>Translation is not available right now.</span>
        {onShowEnglish && (
          <button type="button" className="helper-btn" onClick={onShowEnglish} data-testid="guide-show-english">Show English</button>
        )}
      </>,
    );
  }
  if (language) {
    return box(
      <>
        <span>The user guide is in English.</span>
        <button type="button" className="helper-btn" onClick={() => onTranslate(language.code)} data-testid="guide-translate-to"
          title="Translate the sections you open, by AI. Labels in bold stay in English.">
          Translate to {languageLabel(language)}
        </button>
      </>,
    );
  }
  return box(
    <>
      <span>The user guide is in English.</span>
      <span className="guide-translate-pick">
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Language" data-testid="guide-translate-select">
          {languages.map((l) => <option key={l.code} value={l.code}>{languageLabel(l)}</option>)}
        </select>
        <button type="button" className="helper-btn" onClick={() => pick && onTranslate(pick)} disabled={!pick}
          data-testid="guide-translate-to" title="Translate the sections you open, by AI. Labels in bold stay in English.">
          Translate
        </button>
      </span>
    </>,
  );
}

const STATE_BADGE = {
  queued: '⟳ Queued',
  translating: '⟳ Translating…',
  translated: 'Translated by AI',
};

/**
 * One unit (section) of the guide page: English, or its translation, with its state.
 * @param {Object} props
 * @param {Object} props.unit a unit of splitGuideUnits
 * @param {Object|null} props.view the queue's view of the unit in the page's language; null = English mode
 * @param {string|null} props.lang the page's language (translated mode)
 * @param {string|null} props.localHash the unit's own sourceHash (null while unknown)
 */
export function GuideUnit({ unit, view, lang, localHash = null, linkHref, onTranslate, onRetry }) {
  const translatedMode = !!(lang && view);
  const state = translatedMode ? view.state : null;
  const res = state === 'translated' ? view.response : null;
  const md = res ? res.markdown : unit.source;
  const ids = res && Array.isArray(res.headingIds) && res.headingIds.length ? res.headingIds : unit.headingIds;
  const { pre, head, body } = splitHeadingLine(md);
  const note = translatedMode ? unitStateText(view) : null;
  const changed = res && localHash && res.sourceHash && res.sourceHash !== localHash;
  const noteKind = state === 'failed' || state === 'changed' || state === 'busy' ? 'error' : 'info';
  return (
    <section className={`guide-unit${state === 'translating' ? ' guide-unit--pending' : ''}`}
      lang={res ? lang : undefined} data-testid="guide-unit" data-unit={unit.key || 'preamble'} data-state={state || 'en'}>
      {pre.trim() && <HelperMarkdown text={pre} linkHref={linkHref} headingIds={[]} />}
      {head && (
        <div className="guide-unit-head">
          <HelperMarkdown text={head} linkHref={linkHref} headingIds={ids.slice(0, 1)} />
          {translatedMode && unit.key && (
            <span className="guide-unit-badge" translate="no" lang="en" data-testid="guide-unit-badge">
              {state === 'idle' && (
                <button type="button" className="helper-linkbtn" onClick={() => onTranslate(unit)}
                  title="Translate this section by AI" data-testid="guide-unit-translate">Translate</button>
              )}
              {STATE_BADGE[state] || null}
            </span>
          )}
        </div>
      )}
      {(note || changed) && (
        <div className={`helper-box helper-box--${noteKind} guide-unit-note`} translate="no" lang="en"
          role={noteKind === 'error' ? 'alert' : 'status'} data-testid="guide-unit-note">
          <span aria-hidden="true">{noteKind === 'error' ? '⚠' : 'ⓘ'}</span>{' '}
          {note || 'The English text of this section has changed; the translation may differ.'}
          {canRetry(view) && (
            <button type="button" className="helper-btn helper-btn--small" onClick={() => onRetry(unit)}
              data-testid="guide-unit-retry">Retry</button>
          )}
        </div>
      )}
      <HelperMarkdown text={body} linkHref={linkHref} headingIds={head ? ids.slice(1) : ids} />
    </section>
  );
}

const setLangInUrl = (lang) => {
  const url = new URL(window.location.href);
  if (lang) url.searchParams.set('lang', lang); else url.searchParams.delete('lang');
  // `guide` first, then `lang` (guideUrl's order), so in-page links match the current query
  const guide = url.searchParams.get('guide');
  const q = `?guide=${encodeURIComponent(guide ?? '')}${lang ? `&lang=${encodeURIComponent(lang)}` : ''}`;
  window.history.replaceState(window.history.state, '', `${url.pathname}${q}${url.hash}`);
};

/** @param {{file: string}} props the guide file name without .md */
export default function GuidePage({ file }) {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);
  const [lang, setLang] = useState(() => guideLangOf());
  const [pageFlag, setPageFlag] = useState(null); // 'unavailable' | 'unsupported'
  const [hashes, setHashes] = useState({});
  const [, bump] = useReducer((n) => n + 1, 0);
  const [noticeDismissed, setNoticeDismissed] = useState(() => isGuideTranslateNoticeDismissed());
  const dismissNotice = () => { dismissGuideTranslateNotice(); setNoticeDismissed(true); };

  useEffect(() => {
    let cancelled = false;
    loadGuideFiles()
      .then((f) => { if (!cancelled) setFiles(f); })
      .catch((e) => { if (!cancelled) setError(e?.message || 'The user guide could not be loaded.'); });
    fetchHelperStatus()
      .then((s) => { if (!cancelled) setStatus(s || {}); })
      .catch(() => { if (!cancelled) setStatus({}); });
    return () => { cancelled = true; };
  }, []);

  const md = files && typeof file === 'string' && Object.hasOwn(files, file) ? files[file] ?? null : null;
  const title = GUIDE_FILE_TITLES[file] || file;
  const units = useMemo(() => (md != null ? splitGuideUnits(md) : []), [md]);

  useEffect(() => {
    document.title = `${title} — User guide`;
  }, [title]);

  // the page's own hash of every unit, to tell a translation of an older / newer English text
  useEffect(() => {
    let cancelled = false;
    Promise.all(units.filter((u) => u.key).map(async (u) => [u.key, await unitSourceHash(u.source)]))
      .then((entries) => { if (!cancelled) setHashes(Object.fromEntries(entries)); })
      .catch(() => { /* no hashes: no "changed" note */ });
    return () => { cancelled = true; };
  }, [units]);

  // --- translation state ---------------------------------------------------------------------
  const languages = useMemo(() => translateLanguages(status), [status]);
  const offered = !!status && translateOffered(status) && pageFlag !== 'unsupported';
  const language = languages.find((l) => l.code === lang) || null;
  const activeLang = offered && language ? lang : null;

  const queueRef = useRef(null);
  useEffect(() => {
    if (md == null) return undefined;
    const q = createTranslationQueue({
      file,
      translate: (req) => translateGuideSection(req),
      onChange: bump,
      onPage: (p) => setPageFlag(p),
    });
    queueRef.current = q;
    return () => { q.dispose(); if (queueRef.current === q) queueRef.current = null; };
  }, [file, md]);

  // the target unit: re-scrolled to once translated, unless the reader scrolled meanwhile
  const targetRef = useRef(null);
  const userScrolledRef = useRef(false);
  useEffect(() => {
    const mark = () => { userScrolledRef.current = true; };
    const onKey = (e) => { if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End', ' '].includes(e.key)) mark(); };
    window.addEventListener('wheel', mark, { passive: true });
    window.addEventListener('touchmove', mark, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', mark);
      window.removeEventListener('touchmove', mark);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const openForHash = useCallback((l) => {
    const q = queueRef.current;
    if (!q || !l) return;
    const target = unitForAnchor(units, currentHash());
    if (!target) return;
    targetRef.current = { unit: target, lang: l };
    userScrolledRef.current = false;
    q.enqueue(unitsToOpen(units, target), l);
  }, [units]);

  // auto-translate the opened section (a link with `&lang=`, or "Translate to …")
  useEffect(() => {
    if (activeLang && pageFlag !== 'unavailable') openForHash(activeLang);
  }, [activeLang, openForHash, pageFlag]);

  const q = queueRef.current;
  const target = targetRef.current;
  const targetState = target && q ? q.view(target.lang, target.unit).state : null;
  useEffect(() => {
    if (!targetState || targetState === 'queued' || targetState === 'translating' || targetState === 'busy') return;
    targetRef.current = null;
    if (targetState === 'translated' && !userScrolledRef.current) requestAnimationFrame(scrollToHash);
  }, [targetState]);

  // the section of the URL, after the page rendered; and on in-page anchor clicks
  useEffect(() => {
    if (!md) return undefined;
    requestAnimationFrame(scrollToHash);
    const onHash = () => {
      scrollToHash();
      if (activeLang && pageFlag !== 'unavailable') openForHash(activeLang);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [md, activeLang, openForHash, pageFlag]);

  const translateTo = (code) => {
    setLangInUrl(code);
    setLang(code);
  };
  const showEnglish = () => {
    queueRef.current?.cancelQueued();
    targetRef.current = null;
    setLangInUrl(null);
    setLang(null);
    if (pageFlag === 'unavailable') setPageFlag(null);
  };
  const translateUnit = (u) => {
    if (!activeLang || !queueRef.current) return;
    queueRef.current.enqueue(unitsToOpen(units, u), activeLang);
  };
  const retryUnit = (u) => {
    if (!activeLang || !queueRef.current) return;
    queueRef.current.enqueue([u], activeLang);
  };

  // the bar: translated / unavailable / an offer (the browser's or the last question's language first)
  const appCodes = offered ? languages.map((l) => l.code) : [];
  const preferred = [baseLanguage(browserLanguage()), lastQuestionLanguage()].find((c) => c && appCodes.includes(c));
  let barMode = null;
  if (activeLang) barMode = pageFlag === 'unavailable' ? 'unavailable' : 'translated';
  else if (offered) barMode = 'offer';
  const barLanguage = activeLang ? language : (languages.find((l) => l.code === preferred) || null);
  const notice = noticeDismissed || activeLang ? null : guideTranslateNotice(browserLanguage(), appCodes);
  const linkHref = (h) => guideHref(h, file, activeLang);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="header">
        <div className="container header-container">
          <div>
            <h1 className="header-title">User guide</h1>
            <p className="header-subtitle">Trading Strategy Backtester</p>
          </div>
          <nav className="header-nav" style={{ flexWrap: 'wrap' }}>
            {GUIDE_FILE_ORDER.filter((f) => !files || files[f] != null).map((f) => (
              <a key={f} href={guideUrl(f, null, activeLang)} className={`header-tab${f === file ? ' header-tab--active' : ''}`}>
                {GUIDE_FILE_TITLES[f]}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="container mx-auto px-4 py-8" style={{ maxWidth: 960 }}>
        <GuideTranslateNotice notice={notice} onDismiss={dismissNotice} />
        {error && <div className="error-banner">{error}</div>}
        {!error && !files && <p className="text-gray-500">Loading the user guide…</p>}
        {files && md == null && (
          <p>
            This page of the user guide does not exist. <a className="helper-link" href={guideUrl('README', null, activeLang)}>Open the start page</a>
          </p>
        )}
        {md != null && (
          <>
            {status && (
              <GuideTranslateBar key={barMode} mode={barMode} language={barLanguage} languages={languages}
                onTranslate={translateTo} onShowEnglish={showEnglish} />
            )}
            <article className="guide-page bg-white rounded shadow p-6" data-testid="guide-page" lang="en">
              {units.map((u, i) => (
                <GuideUnit key={u.key || `p${i}`} unit={u} lang={activeLang}
                  view={activeLang && q && u.key ? q.view(activeLang, u) : null}
                  localHash={u.key ? hashes[u.key] ?? null : null}
                  linkHref={linkHref} onTranslate={translateUnit} onRetry={retryUnit} />
              ))}
            </article>
          </>
        )}
      </main>
    </div>
  );
}
