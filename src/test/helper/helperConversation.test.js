// Helper F3 (screener architect.md helper §3.1, designer.md §6 / §7): chat storage, history, limits.
import { describe, expect, it } from 'vitest';
import {
  HISTORY_TURN_MAX_CHARS, STORAGE_KEY, STORAGE_MAX_CHARS, chatLengthState, historyForRequest, lastQuestion, loadConversation, saveConversation,
} from '../../helper/helperConversation';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m };
};

const u = (text) => ({ id: text, role: 'user', text });
const a = (text, status = 'done') => ({ id: `a-${text}`, role: 'assistant', text, status });

describe('historyForRequest', () => {
  it('completed pairs only, alternating from user, last 10 pairs', () => {
    const msgs = [u('q1'), a('a1'), u('q2'), a('', 'failed'), u('q3'), a('part', 'stopped')];
    expect(historyForRequest(msgs)).toEqual([
      { role: 'user', text: 'q1' }, { role: 'assistant', text: 'a1' },
      { role: 'user', text: 'q3' }, { role: 'assistant', text: 'part' },
    ]);
    const many = Array.from({ length: 12 }, (_, i) => [u(`q${i}`), a(`a${i}`)]).flat();
    const h = historyForRequest(many);
    expect(h).toHaveLength(20);
    expect(h[0]).toEqual({ role: 'user', text: 'q2' });
  });
});

describe('storage', () => {
  it('round trip; a streaming answer comes back stopped; garbage → empty chat', () => {
    const s = memStorage();
    saveConversation(s, { conversationId: 'c1', messages: [u('q'), a('x', 'streaming')] });
    const c = loadConversation(s);
    expect(c.conversationId).toBe('c1');
    expect(c.messages[1].status).toBe('stopped');
    s.setItem(STORAGE_KEY, '{not json');
    expect(loadConversation(s).messages).toEqual([]);
    expect(loadConversation(null).messages).toEqual([]);
  });

  it('drops the oldest pairs above the size cap; a throwing storage is ignored', () => {
    const s = memStorage();
    const big = 'x'.repeat(30_000);
    const msgs = Array.from({ length: 10 }, (_, i) => [u(`q${i}`), a(big)]).flat();
    saveConversation(s, { conversationId: 'c', messages: msgs });
    const raw = s.getItem(STORAGE_KEY);
    expect(raw.length).toBeLessThanOrEqual(STORAGE_MAX_CHARS);
    expect(JSON.parse(raw).messages[0].text).toMatch(/^q\d$/);
    expect(() => saveConversation({ setItem: () => { throw new Error('quota'); } }, { conversationId: 'c', messages: [] })).not.toThrow();
  });
});

describe('limits', () => {
  it('warn from 25 questions, full at 30', () => {
    const n = (k) => Array.from({ length: k }, (_, i) => [u(`q${i}`), a('a')]).flat();
    expect(chatLengthState(n(24))).toBe('ok');
    expect(chatLengthState(n(25))).toBe('warn');
    expect(chatLengthState(n(30))).toBe('full');
    expect(lastQuestion(n(3)).text).toBe('q2');
  });
});

describe('historyForRequest turn length', () => {
  it('cuts an answer over the turn limit, ending in …', () => {
    const long = 'x'.repeat(HISTORY_TURN_MAX_CHARS + 500);
    const h = historyForRequest([u('q'), { id: 'a', role: 'assistant', text: long }]);
    expect(h[1].text).toHaveLength(HISTORY_TURN_MAX_CHARS);
    expect(h[1].text.endsWith('…')).toBe(true);
    const ok = 'y'.repeat(HISTORY_TURN_MAX_CHARS);
    expect(historyForRequest([u('q'), { id: 'b', role: 'assistant', text: ok }])[1].text).toBe(ok);
  });
});
