// src/helper/markdown.js
//
// A small Markdown parser for the Helper's answers and the bundled user guide (screener
// logs/agents/architect.md helper §3.1 "minimal safe renderer", designer.md §4 "Markdown subset"):
// pure data out (blocks / inline tokens), rendered to React elements by
// components/helper/helperMarkdown.jsx - never to an HTML string, so raw HTML in the text is shown
// as text. No npm dependency.
//
// Blocks: paragraph, heading (#..######), list (ordered / bullet, nested by indentation), fenced
// code, table (GitHub pipes), blockquote, horizontal rule.
// Inline: `code`, **bold** / __bold__, *italic* / _italic_, [text](url), backslash escapes.

const FENCE_RE = /^\s{0,3}(```|~~~)/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const ANCHOR_RE = /^\s*<a\s+id="([\w-]+)"\s*>\s*<\/a>\s*$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const isBlank = (l) => !l || !l.trim();

const indentOf = (l) => {
  const m = /^(\s*)/.exec(l);
  return m ? m[1].replace(/\t/g, '    ').length : 0;
};

const splitRow = (line) => {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (c === '`') inCode = !inCode;
    if (c === '|' && !inCode) { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
};

const startsBlock = (line, next) => ANCHOR_RE.test(line) || FENCE_RE.test(line) || HEADING_RE.test(line) || HR_RE.test(line)
  || ITEM_RE.test(line) || QUOTE_RE.test(line) || (line.trim().startsWith('|') && TABLE_SEP_RE.test(next || ''));

/**
 * Parses Markdown into blocks:
 *   {type: 'paragraph', text} | {type: 'heading', level, text} | {type: 'code', text, lang}
 *   | {type: 'list', ordered, start, items: [{blocks}]} | {type: 'table', header: [text], rows: [[text]]}
 *   | {type: 'quote', blocks} | {type: 'hr'} | {type: 'anchor', id} (a line `<a id="x"></a>`)
 */
export const parseBlocks = (md) => {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      const lang = line.trim().slice(3).trim() || null;
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i++; // closing fence (or end)
      blocks.push({ type: 'code', text: body.join('\n'), lang });
      continue;
    }

    // `<a id="templates"></a>`: an explicit anchor of the guide (the only HTML the parser understands)
    const anchor = ANCHOR_RE.exec(line);
    if (anchor) {
      blocks.push({ type: 'anchor', id: anchor[1] });
      i++;
      continue;
    }

    const h = HEADING_RE.exec(line);
    if (h) {
      blocks.push({ type: 'heading', level: h[1].length, text: h[2] });
      i++;
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    if (line.trim().startsWith('|') && TABLE_SEP_RE.test(lines[i + 1] || '')) {
      const header = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(splitRow(lines[i++]));
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const inner = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) inner.push(QUOTE_RE.exec(lines[i++])[1]);
      blocks.push({ type: 'quote', blocks: parseBlocks(inner.join('\n')) });
      continue;
    }

    const item = ITEM_RE.exec(line);
    if (item) {
      const baseIndent = indentOf(line);
      const ordered = /\d/.test(item[2]);
      const list = { type: 'list', ordered, start: ordered ? parseInt(item[2], 10) : null, items: [] };
      let cur = null;
      while (i < lines.length) {
        const l = lines[i];
        const m = ITEM_RE.exec(l);
        if (m && indentOf(l) <= baseIndent + 1 && /\d/.test(m[2]) === ordered) {
          if (cur) list.items.push(cur);
          cur = { lines: [m[3]], contentIndent: indentOf(l) + m[2].length + 1 };
          i++;
          continue;
        }
        if (isBlank(l)) {
          // A blank line continues the list only if the next line is indented into the item or is a sibling item.
          const next = lines[i + 1];
          const nm = next != null ? ITEM_RE.exec(next) : null;
          if (next != null && !isBlank(next) && (indentOf(next) > baseIndent + 1
            || (nm && indentOf(next) <= baseIndent + 1 && /\d/.test(nm[2]) === ordered))) {
            cur.lines.push('');
            i++;
            continue;
          }
          break;
        }
        if (indentOf(l) > baseIndent) {
          cur.lines.push(l.slice(Math.min(indentOf(l), cur.contentIndent)));
          i++;
          continue;
        }
        if (m || startsBlock(l, lines[i + 1])) break;
        cur.lines.push(l.trim()); // lazy continuation of the item's paragraph
        i++;
      }
      if (cur) list.items.push(cur);
      list.items = list.items.map((it) => ({ blocks: parseBlocks(it.lines.join('\n')) }));
      blocks.push(list);
      continue;
    }

    const para = [line.trim()];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i], lines[i + 1])) para.push(lines[i++].trim());
    blocks.push({ type: 'paragraph', text: para.join('\n') });
  }
  return blocks;
};

/**
 * Parses inline Markdown into tokens:
 *   {type: 'text', text} | {type: 'code', text} | {type: 'strong', children}
 *   | {type: 'em', children} | {type: 'link', href, children} | {type: 'br'}
 */
export const parseInline = (text) => {
  const s = String(text ?? '');
  const out = [];
  let buf = '';
  const flush = () => { if (buf) { out.push({ type: 'text', text: buf }); buf = ''; } };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && /[\\`*_[\]()#+\-.!|>]/.test(s[i + 1])) {
      buf += s[i + 1];
      i += 2;
      continue;
    }
    if (c === '\n') {
      flush();
      out.push({ type: 'br' });
      i++;
      continue;
    }
    if (c === '`') {
      let ticks = 1;
      while (s[i + ticks] === '`') ticks++;
      const fence = '`'.repeat(ticks);
      const end = s.indexOf(fence, i + ticks);
      if (end > i) {
        flush();
        out.push({ type: 'code', text: s.slice(i + ticks, end).replace(/^ (.*) $/, '$1') });
        i = end + ticks;
        continue;
      }
    }
    if ((c === '*' || c === '_') && s[i + 1] === c) {
      const end = s.indexOf(c + c, i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'strong', children: parseInline(s.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (c === '*' || c === '_') {
      // _ inside a word (snake_case) is text
      const wordBefore = i > 0 && /[A-Za-z0-9]/.test(s[i - 1]);
      if (!(c === '_' && wordBefore) && s[i + 1] && !/\s/.test(s[i + 1])) {
        let end = i + 1;
        for (;;) {
          end = s.indexOf(c, end);
          if (end < 0) break;
          if (s[end + 1] === c && c === '*') { end += 2; continue; }
          if (!/\s/.test(s[end - 1]) && !(c === '_' && /[A-Za-z0-9]/.test(s[end + 1] || ''))) break;
          end++;
        }
        if (end > i + 1) {
          flush();
          out.push({ type: 'em', children: parseInline(s.slice(i + 1, end)) });
          i = end + 1;
          continue;
        }
      }
    }
    if (c === '[') {
      const close = s.indexOf(']', i + 1);
      if (close > i && s[close + 1] === '(') {
        const end = s.indexOf(')', close + 2);
        if (end > close) {
          flush();
          out.push({ type: 'link', href: s.slice(close + 2, end).trim(), children: parseInline(s.slice(i + 1, close)) });
          i = end + 1;
          continue;
        }
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
};

/** The plain text of inline Markdown (no marks). */
export const inlinePlainText = (text) => {
  const walk = (tokens) => tokens.map((t) => {
    if (t.type === 'text' || t.type === 'code') return t.text;
    if (t.type === 'br') return ' ';
    return walk(t.children || []);
  }).join('');
  return walk(parseInline(text));
};

/**
 * GitHub's heading anchor: lower case, punctuation removed (letters, digits, spaces, `-`, `_`
 * kept), spaces → `-`. `### 3.2 Download prices (manual download)` → `32-download-prices-manual-download`.
 */
export const slugify = (heading) => inlinePlainText(heading)
  .trim()
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\s_-]/gu, '')
  .replace(/\s/g, '-');
