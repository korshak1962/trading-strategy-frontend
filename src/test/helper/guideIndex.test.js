// Helper F3 (screener designer.md helper §4 "Guide citation"): the guide index over the real
// docs/user-guide files, citations found in an answer, guide links.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import {
  answerHref, buildGuideIndex, findCitations, guideHref, guideLangOf, guideUrl, normalizeHeading,
} from '../../helper/guideIndex';
import { parseBlocks, parseInline, slugify } from '../../helper/markdown';

const DIR = join(process.cwd(), 'docs', 'user-guide');
const FILES = Object.fromEntries(readdirSync(DIR).filter((f) => f.endsWith('.md'))
  .map((f) => [f.replace(/\.md$/, ''), readFileSync(join(DIR, f), 'utf8')]));
const INDEX = buildGuideIndex(FILES);

describe('buildGuideIndex (real guide)', () => {
  it('every internal link with an anchor resolves to a heading of its file', () => {
    const broken = [];
    Object.entries(FILES).forEach(([file, md]) => {
      const links = [];
      const walk = (tokens) => tokens.forEach((t) => {
        if (t.type === 'link') links.push(t.href);
        if (t.children) walk(t.children);
      });
      md.split('\n').forEach((l) => walk(parseInline(l)));
      links.forEach((href) => {
        const m = /^(?:([\w-]+)\.md)?#(.+)$/.exec(href);
        if (!m) return;
        const target = m[1] || file;
        const blocks = parseBlocks(FILES[target] || '');
        const all = new Set([
          ...blocks.filter((b) => b.type === 'heading').map((b) => slugify(b.text)),
          ...blocks.filter((b) => b.type === 'anchor').map((b) => b.id),
        ]);
        if (!all.has(m[2])) broken.push(`${file}: ${href}`);
      });
    });
    expect(broken).toEqual([]);
  });

  it('indexes the Downloader and the Help assistant sections', () => {
    expect(INDEX.find((s) => s.file === 'watchlist-and-data' && s.key === 'download prices (manual download)')).toBeTruthy();
    expect(INDEX.find((s) => s.file === 'watchlist-and-data' && s.key.startsWith('help assistant'))).toBeTruthy();
  });
});

describe('findCitations', () => {
  it('an italic / quoted heading name → the section, numbering ignored, max 3, no duplicates', () => {
    const c = findCitations(
      'See *Download prices (manual download)* and "Download job panel"; again *Download prices (manual download)*.',
      INDEX,
    );
    expect(c.map((x) => `${x.file}#${x.anchor}`)).toEqual([
      'watchlist-and-data#32-download-prices-manual-download',
      'watchlist-and-data#33-download-job-panel',
    ]);
    expect(c[0].fileTitle).toBe('Watchlist & data');
  });

  it('bold UI labels are not citations; unknown names give nothing', () => {
    expect(findCitations('Open **Downloader** and press **Download**.', INDEX)).toEqual([]);
    expect(findCitations('see *No such section here*', INDEX)).toEqual([]);
  });

  it('normalizeHeading strips the numbering', () => {
    expect(normalizeHeading('3.2 Download prices')).toBe('download prices');
    expect(normalizeHeading('3. Optimize mode')).toBe('optimize mode');
  });
});

describe('guideHref', () => {
  it('guide links → guide page URLs; http kept; others text', () => {
    expect(guideHref('backtest.md#3-optimize-mode')).toBe('/?guide=backtest#3-optimize-mode');
    expect(guideHref('glossary.md')).toBe('/?guide=glossary');
    expect(guideHref('#faq', 'screener')).toBe('/?guide=screener#faq');
    expect(guideHref('https://example.com/x')).toBe('https://example.com/x');
    expect(guideHref('javascript:alert(1)')).toBeNull();
  });

  it('keeps the page language (guide_translation T2): guide first, then lang', () => {
    expect(guideUrl('backtest', '3-optimize-mode', 'ru')).toBe('/?guide=backtest&lang=ru#3-optimize-mode');
    expect(guideUrl('README', null, 'ru')).toBe('/?guide=README&lang=ru');
    expect(guideUrl('README', null, null)).toBe('/?guide=README');
    expect(guideHref('backtest.md#x', 'screener', 'ru')).toBe('/?guide=backtest&lang=ru#x');
    expect(guideHref('#faq', 'screener', 'ru')).toBe('/?guide=screener&lang=ru#faq');
    expect(guideHref('https://example.com/x', 'screener', 'ru')).toBe('https://example.com/x');
  });

  it('guideLangOf reads a well-formed lang only', () => {
    expect(guideLangOf('?guide=backtest&lang=ru')).toBe('ru');
    expect(guideLangOf('?guide=backtest&lang=RU')).toBe('ru');
    expect(guideLangOf('?guide=backtest')).toBeNull();
    expect(guideLangOf('?guide=backtest&lang=<x>')).toBeNull();
    expect(guideLangOf('')).toBeNull();
  });
});

describe('answerHref', () => {
  it('links only guide-internal targets in answers', () => {
    expect(answerHref('backtest.md#3-optimize-mode')).toContain('?guide=backtest#3-optimize-mode');
    expect(answerHref('./glossary.md')).toContain('?guide=glossary');
    expect(answerHref('https://example.com/x.md')).toBeNull();
    expect(answerHref('//example.com/backtest.md')).toBeNull();
    expect(answerHref('javascript:alert(1)')).toBeNull();
    expect(answerHref('#faq')).toBeNull();
  });
});
