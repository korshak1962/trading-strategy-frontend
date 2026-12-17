// Helper "Clear this chat?" shown where the user clicked: the long-chat note and a message's
// "↺ New chat" turn into the confirmation in place (the header keeps its own).
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClearConfirm, LongChatNote } from '../../components/helper/HelperClearConfirm';
import HelperBlocks from '../../components/helper/HelperBlocks';

const noop = () => {};
const note = (over = {}) => renderToStaticMarkup(createElement(LongChatNote, {
  lengthState: 'long', questionLimit: 30, confirming: false, onAsk: noop, onClear: noop, onCancel: noop, ...over,
}));

describe('long-chat note', () => {
  it('shows the "Start a new chat" link while not confirming', () => {
    const out = note();
    expect(out).toContain('data-testid="helper-long-chat"');
    expect(out).toContain('Long chats get slower and less precise.');
    expect(out).toContain('↺ Start a new chat');
    expect(out).not.toContain('Clear this chat?');
  });

  it('replaces the link by the inline confirmation in the note', () => {
    const out = note({ confirming: true });
    expect(out).not.toContain('↺ Start a new chat');
    expect(out).toContain('Clear this chat?');
    expect(out).toContain('data-where="long"');
    expect(out).toContain('data-testid="helper-clear-confirm"');
    expect(out).toContain('data-testid="helper-clear-cancel"');
    expect(out).toMatch(/helper-btn--danger[^>]*>Clear</);
  });

  it('full chat: the limit sentence stays in front of the confirmation', () => {
    const out = note({ lengthState: 'full', confirming: true });
    expect(out).toContain('This chat reached 30 questions. Long chats get slower and less precise.');
    expect(out).toContain('Clear this chat?');
  });
});

describe('ClearConfirm', () => {
  it('is a labelled group with Clear and Cancel', () => {
    const out = renderToStaticMarkup(createElement(ClearConfirm, { onClear: noop, onCancel: noop }));
    expect(out).toContain('role="group"');
    expect(out).toContain('aria-label="Clear this chat?"');
    expect(out).toContain('data-where="head"');
    expect(out).toContain('>Cancel<');
  });
});

describe('run-limit notice in a message', () => {
  const msg = { id: 'm1', status: 'done', blocks: [{ id: 'b1', type: 'notice', data: { kind: 'CHAT_RUN_LIMIT', message: 'Run limit reached.' } }] };
  const html = (ctx) => renderToStaticMarkup(createElement(HelperBlocks, { msg, ctx }));

  it('shows "↺ New chat" without a pending confirmation', () => {
    const out = html({ onNewChat: noop, newChatConfirm: null });
    expect(out).toContain('↺ New chat');
    expect(out).not.toContain('Clear this chat?');
  });

  it('shows the confirmation in place of the button when this message asked', () => {
    const out = html({ onNewChat: noop, newChatConfirm: { onClear: noop, onCancel: noop } });
    expect(out).not.toContain('↺ New chat');
    expect(out).toContain('Clear this chat?');
    expect(out).toContain('data-where="block"');
  });
});
