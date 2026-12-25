// A detection nobody waits for any more is stopped on the server too (api/channelApi.js).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectChannels, CHANNEL_VIEW } from '../../api/channelApi';

afterEach(() => { vi.unstubAllGlobals(); });

/** A server that answers a detection only on `answer()`. */
const server = () => {
  const s = {};
  s.fetch = vi.fn((url, { signal } = {}) => (url.endsWith('/cancel') ? Promise.reject(new Error('down'))
    : new Promise((resolve, reject) => {
      s.answer = () => resolve(new Response('{}', { status: 200 }));
      signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })));
  vi.stubGlobal('fetch', s.fetch);
  s.urls = () => s.fetch.mock.calls.map((c) => c[0]);
  s.body = (i) => JSON.parse(s.fetch.mock.calls[i][1].body);
  return s;
};
const ask = (options) => detectChannels('SPY', '2024-01-01', '2024-06-03', ['HOUR'], null, true, CHANNEL_VIEW.INCREMENTAL, options);

describe('stop a detection', () => {
  it('abandoned: cancelled by the id it was sent with', async () => {
    const s = server();
    const controller = new AbortController();
    const got = ask({ barSet: 'CONSTRUCTED', signal: controller.signal });
    const { requestId } = s.body(0);
    expect(requestId).toMatch(/^[\w-]+$/);
    controller.abort();
    await expect(got).rejects.toThrow('aborted');
    expect(s.urls()).toEqual(['/api/channels/detect', `/api/channels/detect/${requestId}/cancel`]);
    ask({ barSet: 'CONSTRUCTED', signal: new AbortController().signal });
    expect(s.body(2).requestId).not.toBe(requestId);
  });

  it('answered, or not on a strategy\'s own bars: nothing is cancelled', async () => {
    const s = server();
    const controller = new AbortController();
    const got = ask({ barSet: 'CONSTRUCTED', signal: controller.signal });
    s.answer();
    await got;
    const other = ask({ signal: controller.signal });
    controller.abort();
    await expect(other).rejects.toThrow('aborted');
    expect(s.body(1)).not.toHaveProperty('requestId');
    expect(s.urls()).toEqual(['/api/channels/detect', '/api/channels/detect']);
  });
});
