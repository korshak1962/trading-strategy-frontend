// The drag of a pane border (paneSizer.js) with stubbed DOM: it ends when its pane goes away.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPaneSizer } from '../../components/charts/workspace/paneSizer';

const element = () => {
  const el = {
    style: {}, dataset: {}, children: [], on: {}, offsetHeight: 500, clientWidth: 800,
    classList: { add: vi.fn(), remove: vi.fn() },
    setAttribute() {}, focus() {}, setPointerCapture() {},
    getBoundingClientRect: () => ({ top: 0 }),
    appendChild(c) { el.children.push(c); c.parent = el; },
    remove() { el.parent.children = el.parent.children.filter((c) => c !== el); },
    addEventListener(type, fn) { el.on[type] = fn; },
    removeEventListener(type) { delete el.on[type]; },
  };
  return el;
};

describe('pane border drag', () => {
  let doc;
  beforeEach(() => {
    doc = { createElement: element, body: element(), documentElement: element() };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', { innerHeight: 900, scrollBy() {}, localStorage: { getItem: () => null, setItem: vi.fn() } });
    vi.stubGlobal('getComputedStyle', () => ({ paddingBottom: '0px' }));
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 7));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  const start = () => {
    let keys = ['price', 'RSI', 'ATR'];
    const host = element();
    const chart = {
      panes: () => keys.map(() => ({ setStretchFactor() {} })),
      timeScale: () => ({ height: () => 26 }), resize() {}, options: () => ({ width: 800 }), applyOptions() {},
    };
    const sizer = createPaneSizer({ plot: element(), host, container: element(), chart, groups: () => keys });
    sizer.layout();
    const border = (key) => host.children.find((c) => c.dataset.pane === key);
    const down = (key) => host.on.pointerdown({ button: 0, target: border(key), clientY: 100, pointerId: 1, preventDefault() {} });
    return { sizer, host, border, down, setKeys: (k) => { keys = k; } };
  };

  it('ends when its pane disappears, and another border can be dragged', () => {
    const { sizer, host, border, down, setKeys } = start();
    down('RSI');
    host.on.pointermove({ clientY: 140 });
    expect(doc.documentElement.style.overflowAnchor).toBe('none');
    setKeys(['price', 'ATR']);
    sizer.layout();
    expect(border('RSI')).toBeUndefined();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
    expect(doc.documentElement.style.overflowAnchor).toBe('');
    expect(doc.body.style.paddingBottom).toBe('');
    down('ATR');
    expect(border('ATR').classList.add).toHaveBeenCalledWith('ws-pane-border--active');
  });
  it('a pane that goes away during the move itself does not break the drag', () => {
    const { host, down, setKeys } = start();
    down('RSI');
    setKeys(['price', 'ATR']);
    expect(() => host.on.pointermove({ clientY: 160 })).not.toThrow();
    expect(doc.documentElement.style.overflowAnchor).toBe('');
  });
  it('goes on when another pane disappears', () => {
    const { sizer, down, setKeys } = start();
    down('RSI');
    setKeys(['price', 'RSI']);
    sizer.layout();
    expect(doc.documentElement.style.overflowAnchor).toBe('none');
  });
});
