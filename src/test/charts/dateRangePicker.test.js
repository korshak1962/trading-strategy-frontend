// Date fields of the Backtest form: typing the year with the keyboard. The browser reports every
// digit as a full date (0002, 0020, 0202, 2020); only the complete date may reach the form, and the
// field must show the browser's own text meanwhile (else its typing buffer resets: 2020 became 1902).
// No DOM here: the field runs on a minimal useState. The segment typing itself is a browser check.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hooks = vi.hoisted(() => ({ states: [], at: 0, dirty: false }));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal()),
  useState: (initial) => {
    const i = hooks.at++;
    if (!(i in hooks.states)) hooks.states[i] = initial;
    return [hooks.states[i], (next) => {
      if (Object.is(hooks.states[i], next)) return;
      hooks.states[i] = next;
      hooks.dirty = true;
    }];
  },
}));

const { default: DateRangePicker } = await import('../../components/DateRangePicker');

const elements = (node) => {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object') return [];
  return [node, ...elements(node.props?.children)];
};

const START = 0;
const END = 1;
const TRADE_START = 2;

// The form as App.jsx holds it, with one of its three fields rendered.
const mountField = (index, dates = {}) => {
  const form = {
    startDate: new Date(2023, 0, 5), endDate: new Date(2026, 11, 28), tradeStart: new Date(2024, 2, 7), ...dates,
  };
  const calls = [];
  const commit = (key) => (d) => { calls.push(d); form[key] = d; };
  const input = () => {
    const fields = elements(DateRangePicker({
      ...form,
      onStartDateChange: commit('startDate'),
      onEndDateChange: commit('endDate'),
      onTradeStartChange: commit('tradeStart'),
    })).filter((el) => typeof el.type === 'function');
    expect(fields).toHaveLength(3);
    let out;
    do {
      hooks.at = 0;
      hooks.dirty = false;
      out = fields[index].type(fields[index].props);
    } while (hooks.dirty);
    return out.props;
  };
  return {
    form, calls, input,
    type: (value) => input().onChange({ target: { value } }),
    blur: () => input().onBlur(),
  };
};

beforeEach(() => { hooks.states = []; });

describe('DateRangePicker: typing a date', () => {
  it.each([
    ['Start Date', START, '01-05'], ['End Date', END, '12-28'], ['Trade start', TRADE_START, '03-07'],
  ])('%s: the year 2020 is committed once, as a local date', (_, index, day) => {
    const field = mountField(index);
    for (const year of ['0002', '0020', '0202']) {
      field.type(`${year}-${day}`);
      expect(field.calls).toEqual([]);
      expect(field.input().value).toBe(`${year}-${day}`);
    }
    field.type(`2020-${day}`);
    const [m, d] = day.split('-').map(Number);
    expect(field.calls).toEqual([new Date(2020, m - 1, d)]);
    expect(field.input().value).toBe(`2020-${day}`);
  });

  it('an unfinished year is dropped on blur', () => {
    const field = mountField(START);
    field.type('0202-01-05');
    field.blur();
    expect(field.input().value).toBe('2023-01-05');
    expect(field.calls).toEqual([]);
  });

  it('an empty value is not committed, and blur restores the date', () => {
    const field = mountField(START);
    field.type('');
    expect(field.input().value).toBe('');
    field.blur();
    expect(field.input().value).toBe('2023-01-05');
    expect(field.calls).toEqual([]);
  });

  it('a date set from outside replaces the draft, and the draft does not come back', () => {
    const field = mountField(START);
    field.type('0020-01-05');
    field.form.startDate = new Date(2025, 5, 1);
    expect(field.input().value).toBe('2025-06-01');
    field.form.startDate = new Date(2023, 0, 5);
    expect(field.input().value).toBe('2023-01-05');
  });

  it('a committed date the form moves elsewhere is shown as moved', () => {
    const field = mountField(TRADE_START);
    field.type('0202-03-07');
    field.type('2020-03-07');
    field.form.tradeStart = field.form.startDate; // the clamp of App.jsx
    expect(field.input().value).toBe('2023-01-05');
  });

  it('years outside 1950..2100 are not committed (2020 typed over 2018 passes 0182, 1820, 8202)', () => {
    const field = mountField(END);
    for (const year of ['0182', '1820', '8202', '1949', '2101']) field.type(`${year}-12-28`);
    field.type('20201-12-28');
    expect(field.calls).toEqual([]);
    field.type('1950-12-28');
    expect(field.calls).toEqual([new Date(1950, 11, 28)]);
  });

  it('2020 typed over 2019 in the same field commits only 2020, not the passing 1920', () => {
    const field = mountField(END, { endDate: new Date(2019, 11, 28) });
    for (const year of ['0192', '1920', '9202', '2020']) {
      field.type(`${year}-12-28`);
      expect(field.input().value).toBe(`${year}-12-28`);
    }
    expect(field.calls).toEqual([new Date(2020, 11, 28)]);
  });

  it('a committed date before 1950 (a loaded case) is shown, also after an unfinished edit', () => {
    const field = mountField(START, { startDate: new Date(1930, 0, 2) });
    expect(field.input().value).toBe('1930-01-02');
    field.type('0002-01-02');
    field.blur();
    expect(field.input().value).toBe('1930-01-02');
    expect(field.calls).toEqual([]);
  });

  it('keeps the bounds, the ids and Enter not submitting', () => {
    expect(mountField(START).input()).toMatchObject({ type: 'date', max: '2026-12-28' });
    hooks.states = [];
    expect(mountField(END).input()).toMatchObject({ min: '2023-01-05', max: '9999-12-31' });
    hooks.states = [];
    const props = mountField(TRADE_START).input();
    expect(props).toMatchObject({
      id: 'trade-start-input', 'data-testid': 'trade-start-input', min: '2023-01-05', max: '2026-12-28',
    });
    const preventDefault = vi.fn();
    props.onKeyDown({ key: 'Enter', preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    props.onKeyDown({ key: '2', preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });
});
