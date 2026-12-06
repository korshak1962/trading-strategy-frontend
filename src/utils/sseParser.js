// src/utils/sseParser.js
//
// Incremental Server-Sent Events frame parser (screener logs/agents/architect.md, helper §3.1): the
// helper's POST /api/helper/ask streams `text/event-stream`, which EventSource cannot read (GET
// only), so the response body is read by hand and fed here chunk by chunk. Chunk boundaries may
// fall anywhere: inside a field, between `\r` and `\n`, inside a multi-byte character (the caller
// decodes with a streaming TextDecoder).
//
// Rules (WHATWG "event stream interpretation", the subset the backend uses):
//   - lines end with \n, \r\n or \r; a blank line dispatches the event being built;
//   - `event:` sets the type (default `message`), `data:` appends a line (joined with \n),
//     `id:` / `retry:` are kept / ignored, a line starting with `:` is a comment;
//   - one optional space after the colon is removed;
//   - an event with no data line is not dispatched.
// Pure module (no DOM).

/**
 * @returns {{push: (chunk: string) => Array<{event: string, data: string, id: string|null}>,
 *            flush: () => Array<{event: string, data: string, id: string|null}>}}
 *   push: feed decoded text, get the events completed by it; flush: end of stream (a final event
 *   without its blank line is dispatched, as browsers do not - but a cut stream is better shown).
 */
export const createSseParser = () => {
  let buffer = '';
  let type = '';
  let data = [];
  let id = null;
  let pendingCr = false;

  const dispatch = (out) => {
    if (data.length) out.push({ event: type || 'message', data: data.join('\n'), id });
    type = '';
    data = [];
  };

  const line = (text, out) => {
    if (text === '') { dispatch(out); return; }
    if (text.startsWith(':')) return;
    const colon = text.indexOf(':');
    const field = colon < 0 ? text : text.slice(0, colon);
    let value = colon < 0 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') type = value;
    else if (field === 'data') data.push(value);
    else if (field === 'id') id = value;
  };

  const push = (chunk) => {
    const out = [];
    let text = String(chunk ?? '');
    // A \r at the end of the previous chunk already ended its line: drop the \n that pairs with it.
    if (pendingCr && text.startsWith('\n')) text = text.slice(1);
    pendingCr = false;
    buffer += text;
    let start = 0;
    for (let i = 0; i < buffer.length; i++) {
      const c = buffer[i];
      if (c !== '\n' && c !== '\r') continue;
      line(buffer.slice(start, i), out);
      if (c === '\r') {
        if (i + 1 < buffer.length) {
          if (buffer[i + 1] === '\n') i++;
        } else {
          pendingCr = true;
        }
      }
      start = i + 1;
    }
    buffer = buffer.slice(start);
    return out;
  };

  const flush = () => {
    const out = [];
    if (buffer) line(buffer, out);
    buffer = '';
    dispatch(out);
    return out;
  };

  return { push, flush };
};

export default createSseParser;
