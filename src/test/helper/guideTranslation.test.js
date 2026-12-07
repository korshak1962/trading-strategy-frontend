// guide_translation §3.2 / §3.4 / §3.5: the guide page's per-section states and request queue, the
// API call, and the rendered states (react-dom/server; the API is mocked).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  canRetry, createTranslationQueue, sameUnit, translateErrorState, unitStateText,
} from '../../helper/guideTranslation';
import { splitGuideUnits } from '../../helper/guideSections';
import { guideTranslateNotice } from '../../helper/guideTranslateNotice';
import { translateGuideSection } from '../../api/helperApi';
import HelperMarkdown from '../../components/helper/helperMarkdown';
import { GuideTranslateBar, GuideUnit } from '../../components/helper/GuidePage';

const MD = '# Guide\n\nIntro.\n\n## 1. Mode\n\nClick **Run**.\n\n### 1.1 Fields\n\n#### Ticker\n\nx\n\n### 1.2 More\n\ny\n\n## 2. Other\n\nz';
const UNITS = splitGuideUnits(MD);
const U = Object.fromEntries(UNITS.map((u) => [u.key, u]));

const httpErr = (status, body = {}) => Object.assign(new Error('x'), {
  status, code: body.error ?? null, reason: body.reason ?? null, body,
});

const ok = (unit, extra = {}) => ({
  status: 'TRANSLATED', reason: null, section: unit.slug, occurrence: unit.occurrence, lang: 'ru',
  markdown: `${unit.source.split('\n')[0]} RU\n\nПеревод.`, headingIds: unit.headingIds, sourceHash: 'h', cached: false, ...extra,
});

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

/** A queue whose translate calls are held until resolved by the test. */
const heldQueue = (opts = {}) => {
  const calls = [];
  const translate = vi.fn((req) => new Promise((resolve, reject) => calls.push({ req, resolve, reject })));
  const timers = [];
  const onPage = vi.fn();
  const q = createTranslationQueue({
    file: 'backtest', translate, onChange: () => {}, onPage,
    setTimer: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
    clearTimer: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
    ...opts,
  });
  return { q, calls, translate, timers, onPage };
};

afterEach(() => vi.unstubAllGlobals());

describe('sameUnit', () => {
  const u = { slug: 'faq', occurrence: 2 };
  it('the response must name the unit asked for (missing fields → equal)', () => {
    expect(sameUnit({ section: 'faq', occurrence: 2 }, u)).toBe(true);
    expect(sameUnit({}, u)).toBe(true);
    expect(sameUnit({ section: 'faq', occurrence: 1 }, u)).toBe(false);
    expect(sameUnit({ section: 'other', occurrence: 2 }, u)).toBe(false);
  });
});

describe('translateErrorState', () => {
  it('maps the contract codes', () => {
    expect(translateErrorState(httpErr(429, { error: 'HELPER_DAILY_CAP', resetsAt: '2026-12-08T00:00:00-05:00' })))
      .toEqual({ state: 'cap', resetsAt: '2026-12-08T00:00:00-05:00' });
    expect(translateErrorState(httpErr(429, { error: 'HELPER_BUSY' }))).toEqual({ state: 'busy' });
    expect(translateErrorState(httpErr(503, { error: 'HELPER_UNAVAILABLE', reason: 'NO_API_KEY' })))
      .toEqual({ state: 'unavailable', page: 'unavailable' });
    expect(translateErrorState(httpErr(404, { error: 'HELPER_SECTION_NOT_FOUND' }))).toEqual({ state: 'changed' });
    expect(translateErrorState(httpErr(400, { reason: 'HELPER_LANG_UNSUPPORTED' }))).toEqual({ state: 'idle', page: 'unsupported' });
    expect(translateErrorState(httpErr(502, { error: 'HELPER_TRANSLATE_FAILED', code: 'TIMEOUT' }))).toEqual({ state: 'failed' });
    expect(translateErrorState(Object.assign(new Error('net'), { status: undefined }))).toEqual({ state: 'failed' });
  });

  it('texts and Retry', () => {
    expect(unitStateText({ state: 'fallback' })).toMatch(/could not be translated reliably; shown in English/);
    expect(unitStateText({ state: 'cap', resetsAt: null })).toMatch(/Today's AI limit is reached/);
    expect(unitStateText({ state: 'changed' })).toBe('This section changed; reload the page.');
    expect(unitStateText({ state: 'translated' })).toBeNull();
    expect(canRetry({ state: 'failed' })).toBe(true);
    expect(canRetry({ state: 'busy', retrying: true })).toBe(false);
    expect(canRetry({ state: 'busy', retrying: false })).toBe(true);
    expect(canRetry({ state: 'fallback' })).toBe(false);
    expect(canRetry({ state: 'cap' })).toBe(false);
  });
});

describe('createTranslationQueue', () => {
  it('max 2 in flight, target first, then the opened section in order', async () => {
    const { q, calls } = heldQueue();
    q.enqueue([U['1-mode~1'], U['11-fields~1'], U['12-more~1']], 'ru');
    await flush();
    expect(calls.map((c) => c.req)).toEqual([
      { file: 'backtest', section: '1-mode', occurrence: 1, lang: 'ru' },
      { file: 'backtest', section: '11-fields', occurrence: 1, lang: 'ru' },
    ]);
    expect(q.view('ru', U['1-mode~1']).state).toBe('translating');
    expect(q.view('ru', U['12-more~1']).state).toBe('queued');
    calls[0].resolve(ok(U['1-mode~1']));
    await flush();
    expect(q.view('ru', U['1-mode~1']).state).toBe('translated');
    expect(calls).toHaveLength(3);
    expect(calls[2].req.section).toBe('12-more');
  });

  it('a newly opened section goes ahead of the queue; done / in-flight sections are not requested again', async () => {
    const { q, calls } = heldQueue({ maxInFlight: 1 });
    q.enqueue([U['1-mode~1'], U['11-fields~1']], 'ru');
    await flush();
    q.enqueue([U['2-other~1'], U['1-mode~1']], 'ru');
    calls[0].resolve(ok(U['1-mode~1']));
    await flush();
    expect(calls.map((c) => c.req.section)).toEqual(['1-mode', '2-other']);
  });

  it('FALLBACK is a final state (no retry loop)', async () => {
    const { q, calls } = heldQueue();
    q.enqueue([U['2-other~1']], 'ru');
    await flush();
    calls[0].resolve({ status: 'FALLBACK', reason: 'GUARD', markdown: null });
    await flush();
    expect(q.view('ru', U['2-other~1']).state).toBe('fallback');
    q.enqueue([U['2-other~1']], 'ru');
    await flush();
    expect(calls).toHaveLength(1);
  });

  it('cap stops the section and everything queued', async () => {
    const { q, calls } = heldQueue({ maxInFlight: 1 });
    q.enqueue([U['1-mode~1'], U['11-fields~1'], U['12-more~1']], 'ru');
    await flush();
    calls[0].reject(httpErr(429, { error: 'HELPER_DAILY_CAP', resetsAt: 'R' }));
    await flush();
    expect(['1-mode~1', '11-fields~1', '12-more~1'].map((k) => q.view('ru', U[k]))).toEqual([
      expect.objectContaining({ state: 'cap', resetsAt: 'R' }),
      expect.objectContaining({ state: 'cap', resetsAt: 'R' }),
      expect.objectContaining({ state: 'cap', resetsAt: 'R' }),
    ]);
    expect(calls).toHaveLength(1);
  });

  it('busy retries once after 5 s, then offers Retry', async () => {
    const { q, calls, timers } = heldQueue();
    q.enqueue([U['2-other~1']], 'ru');
    await flush();
    calls[0].reject(httpErr(429, { error: 'HELPER_BUSY' }));
    await flush();
    expect(q.view('ru', U['2-other~1'])).toMatchObject({ state: 'busy', retrying: true });
    expect(timers.map((t) => t.ms)).toEqual([5000]);
    timers.shift().fn();
    await flush();
    expect(calls).toHaveLength(2);
    calls[1].reject(httpErr(429, { error: 'HELPER_BUSY' }));
    await flush();
    expect(q.view('ru', U['2-other~1'])).toMatchObject({ state: 'busy', retrying: false });
    expect(timers).toHaveLength(0);
    q.enqueue([U['2-other~1']], 'ru'); // Retry
    await flush();
    expect(calls).toHaveLength(3);
  });

  it('502 / network → failed, Retry requests again', async () => {
    const { q, calls } = heldQueue();
    q.enqueue([U['2-other~1']], 'ru');
    await flush();
    calls[0].reject(httpErr(502, { error: 'HELPER_TRANSLATE_FAILED', code: 'OVERLOADED' }));
    await flush();
    expect(q.view('ru', U['2-other~1']).state).toBe('failed');
    q.enqueue([U['2-other~1']], 'ru');
    await flush();
    calls[1].resolve(ok(U['2-other~1']));
    await flush();
    expect(q.view('ru', U['2-other~1']).state).toBe('translated');
  });

  it('503 / unsupported language affect the whole page and clear the queue', async () => {
    const { q, calls, onPage } = heldQueue({ maxInFlight: 1 });
    q.enqueue([U['1-mode~1'], U['11-fields~1']], 'ru');
    await flush();
    calls[0].reject(httpErr(503, { error: 'HELPER_UNAVAILABLE', reason: 'NO_API_KEY' }));
    await flush();
    expect(onPage).toHaveBeenCalledWith('unavailable');
    expect(q.view('ru', U['1-mode~1']).state).toBe('unavailable');
    expect(q.view('ru', U['11-fields~1']).state).toBe('idle');
    expect(calls).toHaveLength(1);
  });

  it('cancelQueued (Show English) returns queued sections to idle; in-flight results are kept', async () => {
    const { q, calls } = heldQueue({ maxInFlight: 1 });
    q.enqueue([U['1-mode~1'], U['11-fields~1']], 'ru');
    await flush();
    q.cancelQueued();
    calls[0].resolve(ok(U['1-mode~1']));
    await flush();
    expect(q.view('ru', U['1-mode~1']).state).toBe('translated');
    expect(q.view('ru', U['11-fields~1']).state).toBe('idle');
    expect(calls).toHaveLength(1);
  });
});

describe('translateGuideSection', () => {
  it('POSTs the contract body and returns the JSON', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: 'TRANSLATED', markdown: '## x' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await translateGuideSection({ file: 'backtest', section: '3-optimize-mode', occurrence: 1, lang: 'ru' });
    expect(r).toEqual({ status: 'TRANSLATED', markdown: '## x' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/helper/translate');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ file: 'backtest', section: '3-optimize-mode', occurrence: 1, lang: 'ru' });
  });

  it('throws the error shape with code / resetsAt', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ error: 'HELPER_DAILY_CAP', message: 'cap', resetsAt: 'R' }), { status: 429 },
    )));
    const e = await translateGuideSection({ file: 'f', section: 's', lang: 'ru' }).catch((x) => x);
    expect(e).toMatchObject({ status: 429, code: 'HELPER_DAILY_CAP' });
    expect(translateErrorState(e)).toEqual({ state: 'cap', resetsAt: 'R' });
  });
});

describe('HelperMarkdown headingIds', () => {
  it('overrides the ids of the headings in document order; the rest keep their slugs', () => {
    const html = renderToStaticMarkup(createElement(HelperMarkdown, {
      text: '## 3. Режим Optimize\n\n> ### Вложенный\n\n#### Ещё', headingIds: ['3-optimize-mode', 'nested'],
    }));
    expect(html).toContain('<h2 id="3-optimize-mode"');
    expect(html).toContain('<h3 id="nested"');
    expect(html).toContain('<h4 id="ещё"');
  });
});

describe('GuideUnit', () => {
  const unit = U['1-mode~1'];
  const render = (props) => renderToStaticMarkup(createElement(GuideUnit, {
    unit, lang: 'ru', linkHref: () => null, onTranslate: () => {}, onRetry: () => {}, ...props,
  }));

  it('English mode: the source, no badge', () => {
    const html = render({ lang: null, view: null });
    expect(html).toContain('data-state="en"');
    expect(html).toContain('<h2 id="1-mode"');
    expect(html).not.toContain('guide-unit-badge');
  });

  it('translated: lang on the section, English heading ids, badge, bold labels stay translate="no"', () => {
    const res = ok(unit, { markdown: '## 1. Режим\n\nНажмите **Run**.', headingIds: ['1-mode'], sourceHash: 'abc' });
    const html = render({ view: { state: 'translated', response: res }, localHash: 'abc' });
    expect(html).toMatch(/<section[^>]*lang="ru"/);
    expect(html).toContain('<h2 id="1-mode"');
    expect(html).toContain('1. Режим');
    expect(html).toContain('<strong translate="no">Run</strong>');
    expect(html).toContain('Translated by AI');
    expect(html).not.toContain('guide-unit-note');
  });

  it('an <a id> line opening the unit renders before the heading', () => {
    const [, led] = splitGuideUnits('# A\n\nx\n\n<a id="tpl"></a>\n## B\n\ny');
    const html = render({ unit: led, lang: null, view: null });
    expect(html.indexOf('id="tpl"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="tpl"')).toBeLessThan(html.indexOf('<h2 id="b"'));
  });

  it('translated from another English text → the "changed" note', () => {
    const res = ok(unit, { sourceHash: 'old' });
    expect(render({ view: { state: 'translated', response: res }, localHash: 'new' }))
      .toContain('The English text of this section has changed; the translation may differ.');
  });

  it('idle shows Translate; translating dims the English text', () => {
    expect(render({ view: { state: 'idle' } })).toContain('data-testid="guide-unit-translate"');
    const html = render({ view: { state: 'translating' } });
    expect(html).toContain('guide-unit--pending');
    expect(html).toContain('Translating…');
    expect(html).not.toMatch(/<section[^>]*lang=/);
  });

  it('fallback / cap / failed notes; Retry only for failed', () => {
    const fb = render({ view: { state: 'fallback', response: { status: 'FALLBACK' } } });
    expect(fb).toContain('could not be translated reliably; shown in English.');
    expect(fb).toContain('Click ');
    expect(fb).not.toContain('guide-unit-retry');
    expect(render({ view: { state: 'cap', resetsAt: null } })).toMatch(/Today.{1,6}s AI limit is reached/);
    const failed = render({ view: { state: 'failed' } });
    expect(failed).toContain('Translation failed.');
    expect(failed).toContain('data-testid="guide-unit-retry"');
  });
});

describe('GuideTranslateBar', () => {
  const RU = { code: 'ru', name: 'Russian', nativeName: 'Русский' };
  const render = (props) => renderToStaticMarkup(createElement(GuideTranslateBar, {
    languages: [RU], onTranslate: () => {}, onShowEnglish: () => {}, ...props,
  }));

  it('translated mode: AI note and Show English, not translatable itself', () => {
    const html = render({ mode: 'translated', language: RU });
    expect(html).toMatch(/^<div[^>]*translate="no"/);
    expect(html).toContain('Translated by AI into Russian (Русский). Labels in <strong>bold</strong> stay in English.');
    expect(html).toContain('Show English');
  });

  it('offer with a known language, or a select of the allow-list', () => {
    expect(render({ mode: 'offer', language: RU })).toContain('Translate to Russian (Русский)');
    const sel = render({ mode: 'offer', language: null });
    expect(sel).toContain('<select');
    expect(sel).toContain('Russian (Русский)');
  });

  it('unavailable / none', () => {
    expect(render({ mode: 'unavailable', language: RU })).toContain('Translation is not available right now.');
    expect(render({ mode: null })).toBe('');
  });
});

describe('browser-translate hint (owner decision 6)', () => {
  it('none for a language the app translates; kept for the others', () => {
    expect(guideTranslateNotice('ru-RU', ['ru'])).toBeNull();
    expect(guideTranslateNotice('ru-RU', [])).toMatchObject({ lang: 'ru' });
    expect(guideTranslateNotice('de-DE', ['ru'])).toMatchObject({ lang: 'de' });
  });
});
