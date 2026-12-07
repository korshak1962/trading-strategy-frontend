// src/components/helper/GuidePage.jsx
//
// The user guide as a page of the app (screener logs/agents/designer.md helper §4 "Guide
// citation", open question 6): `/?guide=<file>#<anchor>` renders docs/user-guide/<file>.md, bundled
// at build time (helper/guideFiles.js). Opened in a new browser tab from a Helper citation, so the
// chat stays visible next to it. A query parameter, not a hash route: the hash stays free for the
// section anchor, and the app's tab routes are untouched. main.jsx renders this page instead of
// the app when `?guide=` is present.
import { useEffect, useState } from 'react';
import './HelperPanel.css';
import HelperMarkdown from './helperMarkdown';
import { loadGuideFiles } from '../../helper/guideFiles';
import {
  browserLanguage, dismissGuideTranslateNotice, guideTranslateNotice, isGuideTranslateNoticeDismissed,
} from '../../helper/guideTranslateNotice';
import { GUIDE_FILE_ORDER, GUIDE_FILE_TITLES, guideHref, guideUrl } from '../../helper/guideIndex';

const scrollToHash = () => {
  const id = decodeURIComponent(window.location.hash.replace(/^#/, ''));
  if (!id) { window.scrollTo(0, 0); return; }
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ block: 'start' });
};

/**
 * The guide is English only: for a non-English browser, a dismissible hint to use the browser's
 * Translate. translate="no" so the hint itself is not translated away.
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

/** @param {{file: string}} props the guide file name without .md */
export default function GuidePage({ file }) {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(() => (
    isGuideTranslateNoticeDismissed() ? null : guideTranslateNotice(browserLanguage())
  ));
  const dismissNotice = () => { dismissGuideTranslateNotice(); setNotice(null); };

  useEffect(() => {
    let cancelled = false;
    loadGuideFiles()
      .then((f) => { if (!cancelled) setFiles(f); })
      .catch((e) => { if (!cancelled) setError(e?.message || 'The user guide could not be loaded.'); });
    return () => { cancelled = true; };
  }, []);

  const md = files && typeof file === 'string' && Object.hasOwn(files, file) ? files[file] ?? null : null;
  const title = GUIDE_FILE_TITLES[file] || file;

  useEffect(() => {
    document.title = `${title} — User guide`;
  }, [title]);

  // the section of the URL, after the page rendered; and on in-page anchor clicks
  useEffect(() => {
    if (!md) return undefined;
    requestAnimationFrame(scrollToHash);
    window.addEventListener('hashchange', scrollToHash);
    return () => window.removeEventListener('hashchange', scrollToHash);
  }, [md]);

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
              <a key={f} href={guideUrl(f)} className={`header-tab${f === file ? ' header-tab--active' : ''}`}>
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
            This page of the user guide does not exist. <a className="helper-link" href={guideUrl('README')}>Open the start page</a>
          </p>
        )}
        {md != null && (
          <article className="guide-page bg-white rounded shadow p-6" data-testid="guide-page" lang="en">
            <HelperMarkdown text={md} linkHref={(h) => guideHref(h, file)} />
          </article>
        )}
      </main>
    </div>
  );
}
