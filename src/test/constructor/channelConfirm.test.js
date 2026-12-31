// Confirm bars / Confirm width of a strategy (screener architect_channel_confirm_thresholds_v1.md §2, §8, §9).
// The backend is built against the same contract; nothing here was checked against a live server.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fromConstructedDTO, normalizeFilterConditions, normalizeMeta, normalizeUnpack, toConstructedRequest, unpackRequestOf,
} from '../../api/constructedApi';
import StrategyConfig from '../../components/StrategyConfig';
import ChannelConfirmField from '../../components/strategyConstructor/ChannelConfirmField';
import {
  confirmErrors, confirmParamLabel, confirmParamOf, linkedConfirmText, settingLeavesNoneText, startConfirmNote, stripLinkedConfirm,
  confirmFieldOfPath, wireConfirmText,
} from '../../components/strategyConstructor/channelConfirm';
import { rememberConfirmMeta } from '../../components/strategyConstructor/channelConfirmUnits';
import { definitionSignature, groupThresholds, newDraft, validateDraft } from '../../components/strategyConstructor/constructedFormat';
import { applyFilterImport } from '../../components/strategyConstructor/filterLinkFormat';
import { paramsToRun, refusedParam } from '../../components/strategyConstructor/runMinWidth';

const META = {
  start: { bars: 7, widthAtr: 3 }, legacy: { bars: 10, widthAtr: 5 }, minBars: 5, minWidthAtr: 1, barsStep: 1, widthStep: 0.5, maxPairs: 100,
};
const SPEC = (over = {}) => ({ coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0, ...over });
const metric = (channel = SPEC()) => ({ type: 'CHANNEL_METRIC', tf: 'DAY', level: 0, metric: 'POSITION', min: null, max: 0.25, channel });
const plainCond = { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'CONST', value: 1 }, tolerancePct: 0 };
const dto = (over = {}, cond = metric()) => ({
  id: 3, name: 'S', note: '', version: 2, rules: [{ id: 1, signalType: 'LongOpen', note: '', conditions: [{ id: 1, condition: cond }] }],
  channelMinWidth: { unit: 'PCT', value: 5 }, ...over,
});
const withoutChannel = () => dto({ channelMinWidth: undefined }, plainCond);

beforeEach(() => { rememberConfirmMeta({ channelConfirm: META }); });

describe('opening and saving', () => {
  it('an older strategy opens without numbers, sends none and is not changed by opening', () => {
    const d = fromConstructedDTO(dto());
    expect(d.channelConfirm).toBeNull();
    expect(toConstructedRequest(d)).not.toHaveProperty('channelConfirm');
    // the server writes 10 / 5 into its next version: the same strategy
    const stored = fromConstructedDTO(dto({ channelConfirm: { bars: 10, widthAtr: 5 } }));
    expect(definitionSignature(d)).toBe(definitionSignature(stored));
    expect(definitionSignature({ ...d, channelConfirm: { bars: '10', widthAtr: '5.0' } })).toBe(definitionSignature(d));
    expect(definitionSignature({ ...d, channelConfirm: { bars: 7, widthAtr: 3 } })).not.toBe(definitionSignature(d));
  });

  it('stored numbers travel as numbers', () => {
    const d = fromConstructedDTO(dto({ channelConfirm: { bars: 8, widthAtr: 2.5 } }));
    expect(d.channelConfirm).toEqual({ bars: 8, widthAtr: 2.5 });
    expect(toConstructedRequest({ ...d, channelConfirm: { bars: '9', widthAtr: '4' } }).channelConfirm).toEqual({ bars: 9, widthAtr: 4 });
  });

  it('a new strategy starts at 7 / 3; without an own channel nothing is sent', () => {
    expect(newDraft().channelConfirm).toEqual({ bars: 7, widthAtr: 3 });
    const none = fromConstructedDTO(withoutChannel());
    expect(none.channelConfirm).toEqual({ bars: 7, widthAtr: 3 }); // its first channel condition is new
    expect(toConstructedRequest(none)).not.toHaveProperty('channelConfirm');
    expect(definitionSignature(none)).toBe(definitionSignature({ ...none, channelConfirm: null }));
  });

  it('meta: the numbers come from the server; a server without them hides the setting', () => {
    expect(normalizeMeta({ channelConfirm: { ...META, start: { bars: 8, widthAtr: 4 } } }).channelConfirm.start).toEqual({ bars: 8, widthAtr: 4 });
    expect(normalizeMeta({}).channelConfirm).toBeNull();
    rememberConfirmMeta({ channelConfirm: { ...META, start: { bars: 8, widthAtr: 4 } } });
    expect(newDraft().channelConfirm).toEqual({ bars: 8, widthAtr: 4 });
  });

  it('a server that never sent the numbers: no field, nothing sent, no start pair', async () => {
    vi.resetModules();
    const units = await import('../../components/strategyConstructor/channelConfirmUnits');
    const lib = await import('../../components/strategyConstructor/channelConfirm');
    units.rememberConfirmMeta({ indicators: [] });
    expect(units.confirmMeta()).toBeNull();
    expect(units.startConfirm()).toBeNull();
    expect(lib.toChannelConfirmDTO({ bars: 7, widthAtr: 3 }, [{ conditions: [{ condition: metric() }] }])).toBeNull();
    vi.resetModules();
  });
});

describe('checks', () => {
  it('lower limits only', () => {
    expect(confirmErrors({ bars: 5, widthAtr: 1 })).toEqual({ bars: [], widthAtr: [] });
    expect(confirmErrors({ bars: 5000, widthAtr: 300 })).toEqual({ bars: [], widthAtr: [] });
    expect(confirmErrors({ bars: 4, widthAtr: 0.5 })).toEqual({
      bars: ['Confirm bars must be a whole number, 5 or more.'], widthAtr: ['Confirm width must be 1 × ATR or more.'],
    });
    expect(confirmErrors({ bars: 7.5, widthAtr: '' })).toEqual({
      bars: ['Confirm bars must be a whole number, 5 or more.'], widthAtr: ['Enter Confirm width.'],
    });
    expect(confirmErrors({ bars: '', widthAtr: 'x' }).bars).toEqual(['Enter Confirm bars.']);
    expect(confirmErrors(null)).toEqual({ bars: [], widthAtr: [] });
  });

  it('a wrong number blocks saving, not when no rule reads a channel', () => {
    const d = { ...fromConstructedDTO(dto()), channelConfirm: { bars: 4, widthAtr: 3 } };
    expect(validateDraft(d).general).toContain('Confirm bars must be a whole number, 5 or more.');
    const none = { ...fromConstructedDTO(withoutChannel()), channelConfirm: { bars: 4, widthAtr: 3 } };
    expect(validateDraft(none).general.join()).not.toContain('Confirm bars');
  });

  it('Min channel width in × ATR up to Confirm width leaves out none', () => {
    const say = (value, pair) => settingLeavesNoneText({ unit: 'ATR', value }, { day: true }, pair);
    expect(say(3, { bars: 7, widthAtr: 3 })).toBe('Channels are confirmed from 3 × ATR, so 3 leaves out none of them.');
    expect(say(4, null)).toBe('Channels are confirmed from 5 × ATR, so 4 leaves out none of them.');
    expect(say(3.5, { bars: 7, widthAtr: 3 })).toBe('');
    expect(settingLeavesNoneText({ unit: 'PCT', value: 1 }, { day: true }, null)).toBe('');
  });

  it('a server error is shown at its field', () => {
    expect(confirmFieldOfPath('channelConfirm.bars')).toBe('bars');
    expect(confirmFieldOfPath('channelConfirm.widthAtr')).toBe('widthAtr');
    expect(confirmFieldOfPath('channelConfirm.atr')).toBe('widthAtr');
    expect(confirmFieldOfPath('channelMinWidth.pct')).toBeNull();
  });
});

describe('the field', () => {
  const html = (props) => renderToStaticMarkup(createElement(ChannelConfirmField, {
    visible: true, onChange: () => {}, onUseStart: () => {}, onUndo: () => {}, onDismiss: () => {}, ...props,
  }));
  it('older strategy: 10 and 5, the line and the button', () => {
    const h = html({ pair: null });
    expect(h).toMatch(/value="10"[^>]*data-testid="confirm-bars"|data-testid="confirm-bars"[^>]*value="10"/);
    expect(h).toContain('Saved before this setting existed: 10 bars, 5 × ATR.');
    expect(h).toContain('Use 7 bars, 3 × ATR');
  });
  it('its own numbers: no line; the note offers Undo; hidden without an own channel', () => {
    const h = html({ pair: { bars: 7, widthAtr: 3 }, note: { text: startConfirmNote({ bars: 7, widthAtr: 3 }) } });
    expect(h).not.toContain('confirm-legacy');
    expect(h).toContain('Confirm bars is now 7 and Confirm width 3 × ATR. Entries and exits will change.');
    expect(h).toContain('data-testid="confirm-undo"');
    expect(html({ pair: null, visible: false })).toBe('');
  });
  it('an error under its box', () => {
    const pair = { bars: 4, widthAtr: 3 };
    expect(html({ pair, errors: confirmErrors(pair), showErrors: true })).toContain('data-testid="confirm-bars-error"');
    expect(html({ pair, errors: confirmErrors(pair) })).not.toContain('confirm-bars-error');
  });
});

describe('linked and copied filters', () => {
  const answer = (mode, pair, channel) => normalizeFilterConditions({
    mode, filter: { id: 9, name: 'F', version: 1 }, conditions: [{ condition: metric(channel), fromFilter: mode === 'LINK' ? 9 : undefined }], channelConfirm: pair,
  });
  const linkedRule = (channel) => ({ id: 2, signalType: 'LongOpen', conditions: [{ id: 1, fromFilter: 9, links: {}, condition: metric(channel) }] });

  it('a linked condition keeps the filter\'s numbers through open and save', () => {
    const spec = SPEC({ confirmBars: 8, confirmWidthAtr: 4 });
    const d = dto();
    d.rules.push({ id: 2, signalType: 'LongOpen', note: '', filterLinks: [{ filterId: 9, version: 1, name: 'F' }],
      conditions: [{ id: 1, fromFilter: 9, condition: metric(spec) }] });
    const sent = toConstructedRequest(fromConstructedDTO(d));
    expect(sent.rules[1].conditions[0].condition.channel).toEqual(spec);
    expect(sent.rules[0].conditions[0].condition.channel).not.toHaveProperty('confirmBars');
  });

  it('the group says when the filter confirms with other numbers', () => {
    expect(linkedConfirmText(linkedRule(SPEC()), 9, { bars: 7, widthAtr: 3 }))
      .toBe('Confirmed from 10 bars, 5 × ATR, from the filter. This strategy\'s own rules: 7 bars, 3 × ATR.');
    expect(linkedConfirmText(linkedRule(SPEC()), 9, null)).toBe('');
    expect(linkedConfirmText(linkedRule(SPEC({ confirmBars: 7, confirmWidthAtr: 3 })), 9, { bars: 7, widthAtr: 3 })).toBe('');
    const stripped = stripLinkedConfirm(linkedRule(SPEC({ confirmBars: 7, confirmWidthAtr: 3 })), 9);
    expect(stripped.conditions[0].condition.channel).toEqual(SPEC());
  });

  it('Copy: the strategy keeps its numbers and says so; one without own channels takes the filter\'s', () => {
    const mine = { ...fromConstructedDTO(dto()), channelConfirm: { bars: 7, widthAtr: 3 } };
    const kept = applyFilterImport(mine, { signalType: 'LongOpen' }, answer('COPY', { bars: 10, widthAtr: 5 }));
    expect(kept.draft.channelConfirm).toEqual({ bars: 7, widthAtr: 3 });
    expect(kept.message).toContain('The copied conditions will use 7 bars, 3 × ATR.');
    const none = fromConstructedDTO(withoutChannel());
    const taken = applyFilterImport(none, { signalType: 'LongOpen' }, answer('COPY', { bars: 10, widthAtr: 5 }));
    expect(taken.draft.channelConfirm).toEqual({ bars: 10, widthAtr: 5 });
    expect(taken.message).toContain('become 10 bars, 5 × ATR, as in the filter.');
  });

  it('Link: the strategy\'s numbers stay', () => {
    const none = fromConstructedDTO(withoutChannel());
    expect(applyFilterImport(none, { signalType: 'LongOpen' }, answer('LINK', { bars: 10, widthAtr: 5 })).draft.channelConfirm)
      .toEqual(none.channelConfirm);
  });
});

describe('unpack', () => {
  it('the answer and the choice', () => {
    const u = normalizeUnpack({ definition: dto(), channelConfirm: { state: 'CHOOSE', target: { bars: 7, widthAtr: 3 }, source: { bars: 10, widthAtr: 5 } } });
    expect(u.channelConfirm).toEqual({ state: 'CHOOSE', target: { bars: 7, widthAtr: 3 }, source: { bars: 10, widthAtr: 5 } });
    expect(normalizeUnpack({ definition: dto() }).channelConfirm).toBeNull();
    const req = (channelConfirm) => unpackRequestOf({ draft: fromConstructedDTO(dto()), source: { key: 'Constructed:4@1' }, channelConfirm });
    expect(req({ choice: 'SOURCE' }).channelConfirm).toEqual({ choice: 'SOURCE' });
    expect(req(null)).not.toHaveProperty('channelConfirm');
  });
});

describe('run parameters', () => {
  const KEY = 'Constructed:7@1';
  const fixed = (value, step = 1) => ({ value, min: value, max: value, step });
  const PARAMS = { 'channelConfirm.atr': fixed(3, 0.5), 'channelConfirm.bars': fixed(7), 'channelMinWidth.pct': { value: 5, min: 1, max: 9, step: 1 } };
  const form = (mode, params = PARAMS, refused = null) => renderToStaticMarkup(createElement(StrategyConfig, {
    selectedStrategies: { [KEY]: params }, onRemoveStrategy: () => {}, onUpdateParam: () => {}, onReplaceParams: () => {},
    mode, timeFrame: 'DAY', ticker: 'SPY', refused,
  }));

  it('names, order: after Min channel width, bars first', () => {
    expect(['channelConfirm.bars', 'channelConfirm.atr', 'R1.C1.max'].map(confirmParamLabel)).toEqual(['Confirm bars', 'Confirm width (× ATR)', null]);
    expect(confirmParamOf('toString')).toBeNull();
    const names = groupThresholds(PARAMS).flatMap((g) => (g.entries || g.params || []).map((e) => (Array.isArray(e) ? e[0] : e.name ?? e)));
    expect(names).toEqual(['channelMinWidth.pct', 'channelConfirm.bars', 'channelConfirm.atr']);
    expect(wireConfirmText({ bars: 7, widthAtr: 3 })).toBe('Confirm bars 7, Confirm width 3 × ATR');
  });

  it('Backtest: two boxes; a number below the limit is named', () => {
    const h = form('backtest');
    expect(h).toContain('Confirm bars');
    expect(h).toContain('Confirm width (× ATR)');
    expect(form('backtest', { ...PARAMS, 'channelConfirm.bars': fixed(4) })).toContain('Confirm bars must be a whole number, 5 or more.');
  });

  it('Optimize: a fixed number without Min / Max / Step', () => {
    const h = form('optimize', PARAMS, { strategyName: KEY, paramName: 'channelConfirm.bars', text: 'REFUSED' });
    const list = h.slice(h.indexOf('data-testid="fixed-thresholds-list"'));
    expect(list).toContain('REFUSED');
    expect(list).toContain('Confirm bars');
    expect(list).toContain('>Value<');
    expect(list).not.toMatch(/>Min<|>Max<|>Step</);
  });

  it('a run never sends a range for them', () => {
    const sent = paramsToRun({ [KEY]: { 'channelConfirm.bars': { value: 8, min: 7, max: 12, step: 1 }, R: fixed(1) } }, {}, 'DAY', 'optimize');
    expect(sent[KEY]['channelConfirm.bars']).toEqual({ value: 8, min: 8, max: 8, step: 1 });
    const same = { [KEY]: PARAMS };
    expect(paramsToRun(same, {}, 'DAY', 'backtest')[KEY]).toEqual(PARAMS);
  });

  it('a refused number is marked in its row', () => {
    expect(refusedParam({ path: 'channelConfirm.atr', text: 'Backtest failed: too low' }, { [KEY]: PARAMS }))
      .toEqual({ strategyName: KEY, paramName: 'channelConfirm.atr', text: 'too low' });
  });
});
