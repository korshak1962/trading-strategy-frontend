// Editor UX Stage A F4: the collapsed "defaults / changed / show all" block (ParamBlock) logic.
import { describe, expect, it } from 'vitest';
import {
  blockSummary, changedFields, effectiveValue, fieldError, fieldSummary, isChanged, levelsBlockInfo, linkInfoOf,
  anyHeld, fillsDefault, hasBadText, inFieldUnit, listedFields, nextHeld,
} from '../../components/common/paramBlockFormat';
import { LEVELS_DEFAULTS, fromConstructedDTO } from '../../api/constructedApi';
import { fixture } from './baselines';

const f = (over) => ({ key: 'k', label: 'Stop buffer, ATR', value: '', defaultValue: 0.5, min: 0, max: 5, minInclusive: true, integer: false, linkedValue: null, link: null, ...over });

describe('changed / summary', () => {
  it('a typed value differing from the default is changed; empty = default', () => {
    expect(isChanged(f({ value: '' }))).toBe(false);
    expect(isChanged(f({ value: 0.5 }))).toBe(false);
    expect(isChanged(f({ value: '1' }))).toBe(true);
    expect(effectiveValue(f({ value: '' }))).toBe(0.5);
  });

  it('a link fixed at the default is default; a swept axis is changed and shows its range', () => {
    const fixedLink = f({ value: 7, linkedValue: 0.5, link: { axes: [{ name: '$StopBuffer', min: 0.5, max: 0.5 }] } });
    expect(isChanged(fixedLink)).toBe(false);
    const swept = f({ linkedValue: 1, link: { axes: [{ name: '$StopBuffer', min: 0.5, max: 1.5 }] } });
    expect(isChanged(swept)).toBe(true);
    expect(fieldSummary(swept)).toBe('Stop buffer, ATR 1 (axis $StopBuffer 0.5…1.5)');
    const sweptAtDefault = f({ linkedValue: 0.5, link: { axes: [{ name: '$S', min: 0.25, max: 1 }] } });
    expect(isChanged(sweptAtDefault)).toBe(true);
  });

  it('summary text forms', () => {
    const fields = [f({ key: 'a', label: 'Min zone strength', defaultValue: 3, value: 2 }), f({ key: 'b' })];
    expect(blockSummary({ fields, defaultsText: 'default settings', tail: ['re-arm'] })).toBe('Min zone strength 2 · re-arm');
    expect(blockSummary({ fields: [f({})], defaultsText: 'default settings', tail: ['re-arm', 'take-profit 4'] }))
      .toBe('default settings · re-arm · take-profit 4');
    expect(blockSummary({ fields, defaultsText: 'x', sameAsPrevious: true })).toBe('same as above');
    expect(blockSummary({ fields: [f({})], defaultsText: 'default settings' })).toBe('default settings');
    const age = f({ label: 'Min age, bars', summaryLabel: 'Min age', unitSuffix: ' bars', defaultValue: 0, value: 30 });
    expect(blockSummary({ fields: [age], defaultsText: 'default settings' })).toBe('Min age 30 bars');
    const cov = f({ summaryLabel: 'Coverage', unitSuffix: ' %', defaultValue: 0.95, value: 0.9, display: (v) => String(v * 100) });
    expect(fieldSummary(cov)).toBe('Coverage 90 %');
    expect(changedFields(fields).map((x) => x.key)).toEqual(['a']);
  });

  it('client range errors', () => {
    expect(fieldError(f({ value: '6' }))).toBeTruthy();
    expect(fieldError(f({ value: 'x' }))).toBeTruthy();
    expect(fieldError(f({ value: '2' }))).toBeNull();
    expect(fieldError(f({ value: '0', minInclusive: false }))).toBeTruthy();
    expect(fieldError(f({ value: '1.5', integer: true }))).toBeTruthy();
    expect(fieldError(f({ value: '1', max: 1, maxExclusive: true }))).toBeTruthy();
    expect(fieldError(f({ value: '99', linkedValue: 1 }))).toBeNull();
  });

  it('linkInfoOf', () => {
    expect(linkInfoOf(null, [])).toBeNull();
    expect(linkInfoOf([{ sign: 1, axis: '$A' }], [{ name: '$A', min: 1, max: 3 }])).toEqual({ axes: [{ name: '$A', min: 1, max: 3 }] });
  });
});

describe('Changed from defaults: the listed rows', () => {
  const fieldsOf = (width, age = '30', cover = 0.95) => [
    f({ key: 'cover', defaultValue: 0.95, value: cover }),
    f({ key: 'width', defaultValue: 0.05, value: width, max: 1 }),
    f({ key: 'age', defaultValue: 0, value: age, max: 500 }),
  ];
  const keys = (fields, opts) => listedFields(fields, opts).map((x) => x.key);
  const focus = (held, key) => nextHeld(held, { type: 'focus', key });
  const leave = (held, key) => nextHeld(held, { type: 'leave', key });

  it('a cleared field stays in its place while edited and leaves after the focus has left', () => {
    const held = focus([], 'width');
    expect(keys(fieldsOf(0.1), { held })).toEqual(['width', 'age']);
    expect(keys(fieldsOf(''), { held })).toEqual(['width', 'age']);
    expect(keys(fieldsOf(''), { held: leave(held, 'width') })).toEqual(['age']);
    // the meaning of an empty value is unchanged: the default, not in the summary
    expect(blockSummary({ fields: fieldsOf('', 0), defaultsText: 'default settings' })).toBe('default settings');
  });

  it('typing through the default ("5" on the way to "50") keeps the row; the new value stays listed', () => {
    const held = focus([], 'width');
    ['', 0.05, 0.5].forEach((v) => expect(keys(fieldsOf(v), { held })).toEqual(['width', 'age']));
    expect(keys(fieldsOf(0.5), { held: leave(held, 'width') })).toEqual(['width', 'age']);
  });

  it('focus moved to another row: both are held until the first one is released', () => {
    const both = focus(focus([], 'width'), 'age');
    expect(keys(fieldsOf('', ''), { held: both })).toEqual(['width', 'age']);
    const after = leave(both, 'width');
    expect(after).toEqual(['age']);
    expect(keys(fieldsOf('', ''), { held: after })).toEqual(['age']);
  });

  it('reset releases the row at once', () => {
    const held = nextHeld(focus([], 'width'), { type: 'reset', key: 'width' });
    expect(keys(fieldsOf(0.05), { held })).toEqual(['age']);
  });

  it('the field a server error names is listed at its default, in field order, with or without focus', () => {
    expect(keys(fieldsOf(0.05), { errorKey: 'cover' })).toEqual(['cover', 'age']);
    expect(keys(fieldsOf(0.05), { errorKey: 'cover', held: ['cover'] })).toEqual(['cover', 'age']);
    expect(keys(fieldsOf(0.05), { errorKey: null })).toEqual(['age']);
  });

  it('nothing to change → the same array (no extra render)', () => {
    const held = ['width'];
    expect(focus(held, 'width')).toBe(held);
    expect(leave(held, 'age')).toBe(held);
  });
});

describe('Levels occurrences', () => {
  it('R2 of the bricks template: the anchor event reads "same as above"; one spec → no set label', () => {
    const e = fixture().constructed.find((x) => x.id.startsWith('template:level-breakout-bricks{entryAnchor=false'));
    const d = fromConstructedDTO(e.dto);
    const rc = d.rules.find((r) => r.conditions.some((c) => c.condition.right?.kind === 'AT_LAST')).conditions[0];
    const info = levelsBlockInfo(rc, d.axes, d.rules);
    const prefixes = Object.keys(info);
    expect(prefixes.length).toBe(2);
    expect(info[prefixes[0]].sameAsPrevious).toBe(false);
    expect(info[prefixes[1]].sameAsPrevious).toBe(true);
    expect(info[prefixes[0]].setLabel).toBeNull();
  });

  it('two different specs → "Levels set n"', () => {
    const lv = (minStrength) => ({ type: 'LEVEL_EVENT', tf: 'RUN', event: 'CONFIRMED_ANY', strength: '', levels: { ...LEVELS_DEFAULTS, minStrength } });
    const rules = [
      { id: 1, conditions: [{ id: 1, condition: lv(3), links: {} }] },
      { id: 2, conditions: [{ id: 1, condition: lv(5), links: {} }] },
    ];
    expect(levelsBlockInfo(rules[0].conditions[0], [], rules)[''].setLabel).toBe('Levels set 1');
    expect(levelsBlockInfo(rules[1].conditions[0], [], rules)[''].setLabel).toBe('Levels set 2');
  });
});

describe('a field left empty gets its default', () => {
  const e = (over) => f({ value: '', reset: () => {}, ...over });

  it('only a truly empty, editable, unlinked value', () => {
    expect(fillsDefault(e())).toBe(true);
    expect(fillsDefault(e({ defaultValue: 0 }))).toBe(true);
    expect(fillsDefault(e({ value: 'abc' }))).toBe(false);
    expect(fillsDefault(e({ value: 0 }))).toBe(false);
    expect(fillsDefault(e({ value: '0' }))).toBe(false);
    expect(fillsDefault(e({ linkedValue: 1 }))).toBe(false);
    expect(fillsDefault(e(), { disabled: true })).toBe(false);
    expect(fillsDefault(e(), { badText: true })).toBe(false);
  });

  it('nothing to fill: a value the draft does not hold (shown as the default), no default, no field', () => {
    expect(fillsDefault(e({ value: undefined }))).toBe(false);
    expect(fillsDefault(e({ defaultValue: undefined }))).toBe(false);
    expect(fillsDefault(undefined)).toBe(false);
  });

  it('unreadable text in a number box: listed with an error until a number or a link replaces it', () => {
    const bad = e({ badText: true });
    expect(fieldError(bad)).toBe('Stop buffer, ATR: not a number');
    expect(listedFields([bad])).toEqual([bad]);
    expect(hasBadText({ ...bad, value: '1' })).toBe(false);
    expect(fieldError({ ...bad, value: '1' })).toBeNull();
    expect(fieldError({ ...bad, linkedValue: 1 })).toBeNull();
    expect(listedFields([{ ...bad, linkedValue: 0.5 }])).toEqual([]);
  });

  it('text kept as the value ("abc" in a % box): listed with one error, the summary and the default untouched', () => {
    const bad = e({ value: 'abc' });
    expect(hasBadText(bad)).toBe(true);
    expect(listedFields([bad])).toEqual([bad]);
    expect(fieldError(bad)).toBe('Stop buffer, ATR: not a number');
    expect(fieldError({ ...bad, badText: true })).toBe('Stop buffer, ATR: not a number');
    expect(blockSummary({ fields: [bad], defaultsText: 'default settings' })).toBe('default settings');
    expect(fillsDefault(bad)).toBe(false);
    expect(hasBadText({ ...bad, linkedValue: 0.5 })).toBe(false);
    expect(listedFields([{ ...bad, linkedValue: 0.5 }])).toEqual([]);
    ['', ' ', undefined, null, 0.5, '0.5'].forEach((value) => expect(hasBadText(e({ value }))).toBe(false));
  });

  it('a number out of range or not whole stays listed with its error', () => {
    const wide = e({ value: 1.2, max: 1, maxExclusive: true });
    const half = e({ value: '5.5', defaultValue: 5, max: 10, integer: true });
    expect(listedFields([wide, half])).toEqual([wide, half]);
    [wide, half].forEach((x) => {
      expect(hasBadText(x)).toBe(false);
      expect(fieldError(x)).toBeTruthy();
      expect(fillsDefault(x)).toBe(false);
    });
  });

  it('a held key without a field does not count', () => {
    expect(anyHeld(['k'], [e()])).toBe(true);
    expect(anyHeld(['gone'], [e()])).toBe(false);
    expect(anyHeld([], [e()])).toBe(false);
  });
});

describe('the unit of the input', () => {
  const pct = (v) => String(Number((Number(v) * 100).toFixed(6)));
  const width = f({ label: 'Min width, %', defaultValue: 0.05, min: 0, max: 1, maxExclusive: true, display: pct });

  it('default and range of a share edited in %', () => {
    expect(inFieldUnit(width, 0.05)).toBe('5');
    expect(inFieldUnit(width, 0.95)).toBe('95');
    expect(fieldError({ ...width, value: 1.2 })).toBe('Min width, %: [0, 100)');
    expect(fieldError({ ...width, value: 0.5, min: 0.5, max: 1, minInclusive: false, maxExclusive: false })).toBe('Min width, %: (50, 100]');
  });

  it('other fields keep their number', () => {
    expect(inFieldUnit(f({}), 0.5)).toBe('0.5');
    expect(fieldError(f({ value: '6' }))).toBe('Stop buffer, ATR: [0, 5]');
  });
});
