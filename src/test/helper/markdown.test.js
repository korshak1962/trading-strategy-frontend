// Helper F3 (screener architect.md helper §3.1): the Markdown subset of answers and the guide page.
import { describe, expect, it } from 'vitest';
import { inlinePlainText, parseBlocks, parseInline, slugify } from '../../helper/markdown';

describe('parseBlocks', () => {
  it('paragraphs, headings, ordered / bullet lists, code, hr', () => {
    const b = parseBlocks('Direct answer.\nSecond line.\n\n## Steps\n1. Open **Downloader**\n2. Press Download\n\n- a\n- b\n\n```\ncode <b>\n```\n---');
    expect(b.map((x) => x.type)).toEqual(['paragraph', 'heading', 'list', 'list', 'code', 'hr']);
    expect(b[0].text).toBe('Direct answer.\nSecond line.');
    expect(b[2]).toMatchObject({ ordered: true, start: 1 });
    expect(b[2].items).toHaveLength(2);
    expect(b[3].ordered).toBe(false);
    expect(b[4].text).toBe('code <b>');
  });

  it('nested list and an item continued after a blank line', () => {
    const b = parseBlocks('1. One\n   - sub a\n   - sub b\n2. Two\n\n   more of two\n3. Three');
    expect(b).toHaveLength(1);
    const items = b[0].items;
    expect(items).toHaveLength(3);
    expect(items[0].blocks.map((x) => x.type)).toEqual(['paragraph', 'list']);
    expect(items[1].blocks.map((x) => x.type)).toEqual(['paragraph', 'paragraph']);
  });

  it('a GitHub table with escaped pipes and code', () => {
    const b = parseBlocks('| Tab | What |\n|---|---|\n| **A** | x \\| y |\n| `a|b` | z |');
    expect(b[0]).toEqual({ type: 'table', header: ['Tab', 'What'], rows: [['**A**', 'x | y'], ['`a|b`', 'z']] });
  });

  it('blockquote', () => {
    expect(parseBlocks('> note\n> more')[0]).toEqual({ type: 'quote', blocks: [{ type: 'paragraph', text: 'note\nmore' }] });
  });
});

describe('parseInline', () => {
  it('bold, italic, code, links, escapes; HTML stays text', () => {
    expect(parseInline('Click **Run** in *Optimize mode*, see `SPY` and [x](backtest.md#a) \\*no\\* <b>hi</b>')).toEqual([
      { type: 'text', text: 'Click ' },
      { type: 'strong', children: [{ type: 'text', text: 'Run' }] },
      { type: 'text', text: ' in ' },
      { type: 'em', children: [{ type: 'text', text: 'Optimize mode' }] },
      { type: 'text', text: ', see ' },
      { type: 'code', text: 'SPY' },
      { type: 'text', text: ' and ' },
      { type: 'link', href: 'backtest.md#a', children: [{ type: 'text', text: 'x' }] },
      { type: 'text', text: ' *no* <b>hi</b>' },
    ]);
  });

  it('snake_case and a lone * are text', () => {
    expect(inlinePlainText('use DEFAULT_TIMEFRAME_X and 2 * 3')).toBe('use DEFAULT_TIMEFRAME_X and 2 * 3');
  });
});

describe('slugify (GitHub anchors, as the guide links them)', () => {
  it('matches the guide\'s own links', () => {
    expect(slugify('3.2 Download prices (manual download)')).toBe('32-download-prices-manual-download');
    expect(slugify('1. Loading a chart: the form')).toBe('1-loading-a-chart-the-form');
    expect(slugify('2.4 Session shading (HOUR and 5 min)')).toBe('24-session-shading-hour-and-5-min');
    expect(slugify('The "Watch this case" dialog')).toBe('the-watch-this-case-dialog');
  });
});
