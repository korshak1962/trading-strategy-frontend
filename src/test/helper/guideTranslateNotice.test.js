// Guide page in the browser's language (owner 2026-12-07): the "use your browser's Translate"
// notice and translate="no" on UI labels / code of the rendered guide markdown.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  GUIDE_TRANSLATE_NOTICE_KEY, browserLanguage, dismissGuideTranslateNotice, guideTranslateNotice,
  isGuideTranslateNoticeDismissed,
} from '../../helper/guideTranslateNotice';
import HelperMarkdown from '../../components/helper/helperMarkdown';
import { GuideTranslateNotice } from '../../components/helper/GuidePage';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

describe('guideTranslateNotice', () => {
  it('no notice for English or an unknown language', () => {
    expect(guideTranslateNotice('en')).toBeNull();
    expect(guideTranslateNotice('en-US')).toBeNull();
    expect(guideTranslateNotice('EN_gb')).toBeNull();
    expect(guideTranslateNotice('')).toBeNull();
    expect(guideTranslateNotice(undefined)).toBeNull();
  });

  it('Russian gets a Russian hint', () => {
    const n = guideTranslateNotice('ru-RU');
    expect(n).toMatchObject({ lang: 'ru', hintLang: 'ru' });
    expect(n.hint).toContain('Перевести на русский');
  });

  it('other languages get the generic English hint', () => {
    const n = guideTranslateNotice('de-DE');
    expect(n).toMatchObject({ lang: 'de', hintLang: 'en' });
    expect(n.hint).toMatch(/Translate/);
  });

  it('browserLanguage prefers languages[0], falls back to language', () => {
    expect(browserLanguage({ languages: ['ru-RU', 'en'], language: 'en-US' })).toBe('ru-ru');
    expect(browserLanguage({ languages: [], language: 'de' })).toBe('de');
    expect(browserLanguage({})).toBe('');
  });

  it('dismissal is remembered in storage', () => {
    const s = memoryStorage();
    expect(isGuideTranslateNoticeDismissed(s)).toBe(false);
    dismissGuideTranslateNotice(s);
    expect(s.getItem(GUIDE_TRANSLATE_NOTICE_KEY)).toBe('1');
    expect(isGuideTranslateNoticeDismissed(s)).toBe(true);
  });

  it('a throwing storage is ignored', () => {
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(isGuideTranslateNoticeDismissed(bad)).toBe(false);
    expect(() => dismissGuideTranslateNotice(bad)).not.toThrow();
    expect(isGuideTranslateNoticeDismissed(null)).toBe(false);
  });
});

describe('GuideTranslateNotice', () => {
  it('renders nothing without a notice', () => {
    expect(renderToStaticMarkup(createElement(GuideTranslateNotice, { notice: null, onDismiss: () => {} }))).toBe('');
  });

  it('is translate="no" and carries the hint in its language', () => {
    const html = renderToStaticMarkup(createElement(GuideTranslateNotice, {
      notice: guideTranslateNotice('ru'), onDismiss: () => {},
    }));
    expect(html).toMatch(/^<div[^>]*translate="no"/);
    expect(html).toContain('The user guide is in English');
    expect(html).toContain('<span lang="ru">');
    expect(html).toContain('Перевести на русский');
  });
});

describe('HelperMarkdown translate="no"', () => {
  const html = renderToStaticMarkup(createElement(HelperMarkdown, {
    text: 'Click **Download** and see `DAY`.\n\n```\nGET x\n```',
  }));

  it('bold (UI labels), inline code and code blocks are not translated', () => {
    expect(html).toContain('<strong translate="no">Download</strong>');
    expect(html).toContain('<code class="helper-md-code" translate="no">DAY</code>');
    expect(html).toMatch(/<pre class="helper-md-pre" translate="no"><code>GET x<\/code><\/pre>/);
  });

  it('plain text stays translatable', () => {
    expect(html).toMatch(/<p class="helper-md-p">Click /);
  });
});
