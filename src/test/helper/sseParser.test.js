// Helper F1 (screener architect.md helper §3.1): the SSE frame parser of the POST /ask stream.
import { describe, expect, it } from 'vitest';
import { createSseParser } from '../../utils/sseParser';

const feedAll = (chunks) => {
  const p = createSseParser();
  const out = chunks.flatMap((c) => p.push(c));
  return out.concat(p.flush());
};

describe('createSseParser', () => {
  it('parses whole frames', () => {
    const ev = feedAll(['event: start\ndata: {"requestId":"r1"}\n\nevent: delta\ndata: {"text":"Hi"}\n\n']);
    expect(ev).toEqual([
      { event: 'start', data: '{"requestId":"r1"}', id: null },
      { event: 'delta', data: '{"text":"Hi"}', id: null },
    ]);
  });

  it('splits anywhere: every single-char chunking gives the same events', () => {
    const src = 'event: delta\r\ndata: {"text":"a b"}\r\n\r\nevent: done\rdata: {}\r\r';
    const whole = feedAll([src]);
    const chars = feedAll(src.split(''));
    expect(whole).toEqual([
      { event: 'delta', data: '{"text":"a b"}', id: null },
      { event: 'done', data: '{}', id: null },
    ]);
    expect(chars).toEqual(whole);
  });

  it('\\r at the end of one chunk and \\n at the start of the next is one line end', () => {
    const p = createSseParser();
    expect(p.push('data: x\r')).toEqual([]);
    expect(p.push('\n\r\n')).toEqual([{ event: 'message', data: 'x', id: null }]);
  });

  it('joins multi-line data, ignores comments, keeps the space rule', () => {
    const ev = feedAll([': keep-alive\n', 'data:a\ndata:  b\n\n']);
    expect(ev).toEqual([{ event: 'message', data: 'a\n b', id: null }]);
  });

  it('an event with no data is not dispatched; a cut final event is flushed', () => {
    const p = createSseParser();
    expect(p.push('event: start\n\n')).toEqual([]);
    expect(p.push('event: delta\ndata: {"text":"x"}')).toEqual([]);
    expect(p.flush()).toEqual([{ event: 'delta', data: '{"text":"x"}', id: null }]);
  });
});
