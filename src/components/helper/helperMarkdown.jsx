// src/components/helper/helperMarkdown.jsx
//
// React rendering of helper/markdown.js blocks (screener logs/agents/architect.md helper §3.1):
// React elements only, no dangerouslySetInnerHTML, so any HTML in the text is shown as text.
// Two uses: a Helper answer (compact: headings as bold paragraphs, code blocks max 8 lines) and the
// guide page (full: headings with GitHub anchors, tables). Bold text (UI labels), inline code and
// code blocks carry translate="no", so a browser-translated page keeps the labels as on screen.
import { Fragment } from 'react';
import { parseBlocks, parseInline, slugify } from '../../helper/markdown';

const renderInline = (tokens, opts, keyBase = 'i') => tokens.map((t, i) => {
  const key = `${keyBase}-${i}`;
  switch (t.type) {
    case 'text': return <Fragment key={key}>{t.text}</Fragment>;
    case 'br': return <br key={key} />;
    case 'code': return <code key={key} className="helper-md-code" translate="no">{t.text}</code>;
    // bold = a UI label (guide convention): kept in English when the browser translates the page
    case 'strong': return <strong key={key} translate="no">{renderInline(t.children, opts, key)}</strong>;
    case 'em': return <em key={key}>{renderInline(t.children, opts, key)}</em>;
    case 'link': {
      const href = opts.linkHref ? opts.linkHref(t.href) : null;
      const children = renderInline(t.children, opts, key);
      if (!href) return <Fragment key={key}>{children}</Fragment>;
      const external = /^https?:\/\//i.test(href) || opts.linksInNewTab;
      return (
        <a key={key} href={href} className="helper-md-link"
          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {children}
        </a>
      );
    }
    default: return null;
  }
});

const inline = (text, opts, key) => renderInline(parseInline(text), opts, key);

const renderBlocks = (blocks, opts, keyBase = 'b') => blocks.map((b, i) => {
  const key = `${keyBase}-${i}`;
  switch (b.type) {
    case 'paragraph':
      return <p key={key} className="helper-md-p">{inline(b.text, opts, key)}</p>;
    case 'heading': {
      if (opts.compact) return <p key={key} className="helper-md-p"><strong>{inline(b.text, opts, key)}</strong></p>;
      const Tag = `h${Math.min(6, b.level)}`;
      // a translated guide section keeps the English ids (citations and in-guide links point at them)
      const n = opts.headingCount.n++;
      const id = opts.headingIds && typeof opts.headingIds[n] === 'string' ? opts.headingIds[n] : slugify(b.text);
      return <Tag key={key} id={id} className={`helper-md-h helper-md-h${b.level}`}>{inline(b.text, opts, key)}</Tag>;
    }
    case 'code':
      return (
        <pre key={key} className={`helper-md-pre${opts.compact ? ' helper-md-pre--compact' : ''}`} translate="no">
          <code>{b.text}</code>
        </pre>
      );
    case 'list': {
      const items = b.items.map((it, j) => {
        const k = `${key}-${j}`;
        const only = it.blocks.length === 1 && it.blocks[0].type === 'paragraph';
        return <li key={k}>{only ? inline(it.blocks[0].text, opts, k) : renderBlocks(it.blocks, opts, k)}</li>;
      });
      return b.ordered
        ? <ol key={key} className="helper-md-ol" start={b.start && b.start !== 1 ? b.start : undefined}>{items}</ol>
        : <ul key={key} className="helper-md-ul">{items}</ul>;
    }
    case 'table':
      return (
        <div key={key} className="helper-md-table-wrap">
          <table className="helper-md-table">
            <thead><tr>{b.header.map((c, j) => <th key={j}>{inline(c, opts, `${key}-h${j}`)}</th>)}</tr></thead>
            <tbody>
              {b.rows.map((r, j) => (
                <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c, opts, `${key}-${j}-${k}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'quote':
      return <blockquote key={key} className="helper-md-quote">{renderBlocks(b.blocks, opts, key)}</blockquote>;
    case 'hr':
      return <hr key={key} className="helper-md-hr" />;
    case 'anchor':
      return opts.compact ? null : <span key={key} id={b.id} className="helper-md-anchor" />;
    default:
      return null;
  }
});

/**
 * @param {Object} props
 * @param {string} props.text Markdown
 * @param {boolean} [props.compact] answer mode (headings as bold paragraphs, short code blocks)
 * @param {(href: string) => (string|null)} [props.linkHref] the target of a link; null = shown as text
 * @param {boolean} [props.linksInNewTab]
 * @param {string} [props.className]
 * @param {string[]} [props.headingIds] the id of the n-th heading (document order), overriding its
 *   slug: a translated guide section keeps its English ids
 * @param {string} [props.lang] the language of the text (a translated guide section)
 */
export default function HelperMarkdown({
  text, compact = false, linkHref = null, linksInNewTab = false, className = '', headingIds = null, lang = undefined,
}) {
  const opts = { compact, linkHref, linksInNewTab, headingIds, headingCount: { n: 0 } };
  return <div className={`helper-md ${className}`.trim()} lang={lang}>{renderBlocks(parseBlocks(text), opts)}</div>;
}
