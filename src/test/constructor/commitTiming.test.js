// When a committed number box draws its messages: at once from the keyboard, after the click from the mouse.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitOnKey } from '../../components/common/commitKey';
import { RELEASE_DELAY_MS, trackPress } from '../../utils/pressTracker';

describe('commitOnKey', () => {
  const press = (init) => {
    const log = [];
    const e = { target: 'box', preventDefault: () => log.push('prevented'), ...init };
    commitOnKey(e, (t) => log.push(`commit ${t}`), (fn) => { log.push('flush'); fn(); log.push('drawn'); });
    return log;
  };
  it('Tab and Shift+Tab commit and draw before the handler returns, and leave the focus to the browser', () => {
    expect(press({ key: 'Tab' })).toEqual(['flush', 'commit box', 'drawn']);
    expect(press({ key: 'Tab', shiftKey: true })).toEqual(['flush', 'commit box', 'drawn']);
  });
  it('Enter commits; other keys and Ctrl / Alt + Tab do not', () => {
    expect(press({ key: 'Enter' })).toEqual(['commit box']);
    expect(press({ key: '5' })).toEqual([]);
    expect(press({ key: 'Tab', ctrlKey: true })).toEqual([]);
    expect(press({ key: 'Tab', altKey: true })).toEqual([]);
  });
});

describe('trackPress', () => {
  let target;
  let released;
  let tracker;
  const fire = (type, props = {}) => target.dispatchEvent(Object.assign(new Event(type), props));
  beforeEach(() => {
    vi.useFakeTimers();
    target = new EventTarget();
    released = vi.fn();
    tracker = trackPress(target, released);
  });
  afterEach(() => {
    tracker.dispose();
    vi.useRealTimers();
  });

  it('tells the release only after the click', () => {
    expect(tracker.isDown()).toBe(false);
    fire('pointerdown');
    expect(tracker.isDown()).toBe(true);
    fire('pointerup');
    expect(tracker.isDown()).toBe(false);
    vi.advanceTimersByTime(RELEASE_DELAY_MS - 1);
    expect(released).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(released).toHaveBeenCalledTimes(1);
  });
  it('a press right after a release: nothing is released until that press is over too', () => {
    fire('pointerdown');
    fire('pointerup');
    vi.advanceTimersByTime(5);
    fire('pointerdown');
    vi.advanceTimersByTime(1000);
    expect(released).not.toHaveBeenCalled();
    fire('pointerup');
    vi.advanceTimersByTime(RELEASE_DELAY_MS);
    expect(released).toHaveBeenCalledTimes(1);
  });
  it('a move without buttons ends a press whose pointerup was lost; without a press it does nothing', () => {
    fire('pointermove', { buttons: 0 });
    vi.advanceTimersByTime(1000);
    expect(released).not.toHaveBeenCalled();
    fire('pointerdown');
    fire('pointermove', { buttons: 1 });
    expect(tracker.isDown()).toBe(true);
    fire('pointermove', { buttons: 0 });
    vi.advanceTimersByTime(RELEASE_DELAY_MS);
    expect(released).toHaveBeenCalledTimes(1);
  });
  it('dispose clears the pending release and the listeners', () => {
    fire('pointerdown');
    fire('pointerup');
    tracker.dispose();
    vi.advanceTimersByTime(1000);
    fire('pointerdown');
    expect(released).not.toHaveBeenCalled();
    expect(tracker.isDown()).toBe(false);
  });
});
