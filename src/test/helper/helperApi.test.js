// Helper F1 (screener architect.md helper §2.1, §3.1): askHelper over a mocked SSE stream.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askHelper, helperErrorState, helperUnavailableText, sendHelperFeedback } from '../../api/helperApi';
import { buildHelperContext, resetHelperContextStore, setHelperActiveTab } from '../../helper/helperContextStore';

const enc = new TextEncoder();

/** A Response whose body yields the given string chunks (and then `endWith`: 'close' | Error). */
const streamResponse = (chunks, { endWith = 'close', status = 200 } = {}) => {
  let i = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(enc.encode(chunks[i++]));
      } else if (endWith === 'close') {
        controller.close();
      } else {
        controller.error(endWith);
      }
    },
  });
  return new Response(body, { status, headers: { 'Content-Type': 'text/event-stream' } });
};

const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

afterEach(() => {
  vi.unstubAllGlobals();
  resetHelperContextStore();
});

describe('askHelper', () => {
  it('streams start / delta / done; split chunks; sends the contract body', async () => {
    const all = frame('start', { requestId: 'r1', model: 'm', guideVersion: 'g', historyTrimmed: false })
      + frame('delta', { text: 'Open ' }) + frame('delta', { text: '**Downloader**.' })
      + frame('done', { requestId: 'r1', stopReason: 'END_TURN', usage: { input: 1 }, costUsd: 0.01 });
    const chunks = [all.slice(0, 7), all.slice(7, 60), all.slice(60, 61), all.slice(61)];
    const fetchMock = vi.fn(async () => streamResponse(chunks));
    vi.stubGlobal('fetch', fetchMock);
    const deltas = [];
    const onStart = vi.fn();
    const r = await askHelper({
      question: 'Q?', history: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }],
      context: { tab: 'downloader' }, conversationId: 'c1', onStart, onDelta: (t) => deltas.push(t),
    });
    expect(r.outcome).toBe('done');
    expect(r.text).toBe('Open **Downloader**.');
    expect(r.done.stopReason).toBe('END_TURN');
    expect(deltas).toEqual(['Open ', '**Downloader**.']);
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'r1' }));
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/helper/ask');
    expect(opts.method).toBe('POST');
    expect(opts.headers.Accept).toBe('text/event-stream');
    expect(JSON.parse(opts.body)).toEqual({
      conversationId: 'c1', question: 'Q?',
      history: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }], context: { tab: 'downloader' },
    });
  });

  it('an error event ends the answer with its code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
      frame('start', { requestId: 'r2' }), frame('delta', { text: 'Part' }),
      frame('error', { requestId: 'r2', code: 'OVERLOADED', message: 'busy' }),
    ])));
    const r = await askHelper({ question: 'Q', conversationId: 'c' });
    expect(r).toMatchObject({ outcome: 'error', text: 'Part', error: { code: 'OVERLOADED' } });
  });

  it('a broken connection mid-stream keeps the partial text as interrupted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([frame('delta', { text: 'Half' })], { endWith: new Error('reset') })));
    const r = await askHelper({ question: 'Q', conversationId: 'c' });
    expect(r.outcome).toBe('interrupted');
    expect(r.text).toBe('Half');
  });

  it('a stream that ends without done / error is interrupted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([frame('delta', { text: 'x' })])));
    const r = await askHelper({ question: 'Q', conversationId: 'c' });
    expect(r).toMatchObject({ outcome: 'interrupted', text: 'x' });
  });

  it('abort → aborted', async () => {
    const ctrl = new AbortController();
    vi.stubGlobal('fetch', vi.fn(async (_u, opts) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(enc.encode(frame('delta', { text: 'a' })));
          opts.signal.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
        },
      });
      return new Response(body, { status: 200 });
    }));
    const p = askHelper({ question: 'Q', conversationId: 'c', signal: ctrl.signal, onDelta: () => ctrl.abort() });
    const r = await p;
    expect(r.outcome).toBe('aborted');
  });

  it('429 daily cap throws the httpClient shape and is not recorded as the screen problem', async () => {
    setHelperActiveTab('backtest');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ error: 'HELPER_DAILY_CAP', message: 'Daily cap', resetsAt: '2026-12-07T00:00:00-05:00' }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    )));
    const err = await askHelper({ question: 'Q', conversationId: 'c' }).catch((e) => e);
    expect(err.status).toBe(429);
    expect(err.code).toBe('HELPER_DAILY_CAP');
    expect(helperErrorState(err)).toMatchObject({ kind: 'cap', resetsAt: '2026-12-07T00:00:00-05:00' });
    expect(buildHelperContext({ route: '#/backtest' }).lastProblem).toBeUndefined();
  });

  it('network failure → offline state with Retry', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const err = await askHelper({ question: 'Q', conversationId: 'c' }).catch((e) => e);
    expect(err.status).toBeUndefined();
    expect(helperErrorState(err)).toMatchObject({ kind: 'offline', retry: true });
  });
});

describe('helperErrorState', () => {
  it('maps the contract codes', () => {
    expect(helperErrorState({ status: 503, code: 'HELPER_UNAVAILABLE', body: { reason: 'NO_API_KEY' } }))
      .toMatchObject({ kind: 'unavailable', retry: false, reason: 'NO_API_KEY' });
    expect(helperErrorState({ status: 429, code: 'HELPER_BUSY' })).toMatchObject({ kind: 'busy' });
    expect(helperErrorState({ status: 400, reason: 'HELPER_TOO_LONG' })).toMatchObject({ kind: 'invalid' });
    expect(helperErrorState({ status: 400, reason: 'HELPER_TOO_LONG' }).text).toContain("Don't share screen info");
  });

  it('503 text follows the reason', () => {
    const t = (reason) => helperErrorState({ status: 503, code: 'HELPER_UNAVAILABLE', body: { reason } }).text;
    expect(t('NO_API_KEY')).toContain('needs an API key');
    expect(t('GUIDE_MISSING')).toContain('help content is missing on the server');
    expect(t('DISABLED')).toContain('turned off on this server');
    expect(helperUnavailableText(null)).toContain('needs an API key');
  });
});

describe('sendHelperFeedback', () => {
  it('posts the stateless feedback body; omits an empty comment', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendHelperFeedback({ requestId: 'r', conversationId: 'c', rating: 'DOWN', question: 'q', answer: 'a', comment: '' });
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/helper/feedback');
    expect(JSON.parse(opts.body)).toEqual({ requestId: 'r', conversationId: 'c', rating: 'DOWN', question: 'q', answer: 'a' });
  });
});
