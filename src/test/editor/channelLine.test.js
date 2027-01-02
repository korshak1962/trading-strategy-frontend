// Channel line (screener architect_channel_line_margin_v1.md §3, §4, §6, §8, §10): an operand that reads a channel.
// The descriptor is the contract's (§3.2), added to the stored metadata.
import { firstRunCause } from '../../utils/whereCanRun';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyLinks, CHANNEL_DEFAULTS, fromConstructedDTO, fromRuleDTO, linkableSuffixes, linkSuffixKind, normalizeMeta, pruneLinks,
  setThreshold, sideParamOf, thresholdLiteral, toConstructedRequest, toRuleRequest,
} from '../../api/constructedApi';
import { fromConditionDTO, toConditionDTO } from '../../api/screenerApi';
import { descriptorOf, getIndicatorCatalog, setIndicatorCatalog } from '../../api/indicatorCatalog';
import {
  axisHintFor, channelBlockWarnings, constructedErrorHint, definitionSignature, groupThresholds, linkNotes, newChannelCondition,
  parseThresholdName, ruleConditionCaption, runTfsOf, validateDraft,
} from '../../components/strategyConstructor/constructedFormat';
import { sourceGroups, transition } from '../../components/strategyConstructor/operandSource';
import RuleEditor from '../../components/strategyConstructor/RuleEditor';
import ChannelConditionRow from '../../components/strategyConstructor/ChannelConditionRow';
import { CompareConditionRow } from '../../components/universeScreener/ConditionRows';
import { newCompareCondition, validateCondition } from '../../components/universeScreener/conditionFormat';
import { applyChannelToAll, positionWord } from '../../utils/channelOperand';
import { conditionText, EDITOR_MODE, runMode } from '../../utils/displayLabels';
import { getParamDescription } from '../../utils/paramDescriptions';

const CONSTRUCTED = JSON.parse(readFileSync(new URL('../fixtures/meta/constructed_meta_master.json', import.meta.url), 'utf8'));
const DESCRIPTOR = {
  name: 'CH_LINE', displayName: 'Channel line', description: 'The price of a line of the channel.', params: [], valueUnit: 'PRICE',
  operandTimeframes: ['RUN', 'DAY', 'WEEK'], runTimeframes: ['DAY', 'WEEK'],
  numberParams: [{ name: 'position', label: 'Position', description: '1 = upper line, 0 = lower line.', min: -10, max: 10, step: 0.1, defaultValue: 1 }],
  readsChannel: true,
};
const SPEC = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 };
const WIRE = { kind: 'CH_LINE', tf: 'DAY', offset: 0, params: { position: 1 }, level: 0, channel: SPEC };

const op = (kind, over = {}) => ({ kind, n: null, tf: 'RUN', offset: 0, value: '', ...over });
const close = op('CLOSE');
const line = (over = {}) => op('CH_LINE', { params: { position: 1 }, level: 0, channel: { ...SPEC }, ...over });
const cmp = (over = {}) => ({ type: 'COMPARE', left: close, op: 'GT', right: line(), tolerancePct: 0, ...over });
const exists = (over = {}) => ({ type: 'CHANNEL_METRIC', tf: 'RUN', level: 0, metric: 'EXISTS', min: 1, max: 1, channel: { ...SPEC }, ...over });
const rc = (condition, links = {}, over = {}) => ({ id: 1, condition, links, ...over });
const rule = (conditions, over = {}) => ({ id: 1, signalType: 'LongOpen', note: '', conditions, ...over });
const draft = (conditions, axes = []) => ({ id: 7, name: 'T', note: '', rules: [rule(conditions)], axes, constraints: [] });
const axis = (name, kind, value, over = {}) => ({ name, kind, value, min: value, max: value, step: 0.1, lo: '', hi: '', note: '', ...over });
const errorsOf = (d) => validateDraft(d).rules[0].conditions[0];
const POS = { 'right.position': [{ sign: 1, axis: '$Pos' }] };

beforeEach(() => setIndicatorCatalog({ indicators: [...CONSTRUCTED.indicators, DESCRIPTOR] }));

describe('JSON', () => {
  it('keeps params, level and channel through a load and a save', () => {
    const dto = toConditionDTO(cmp({ right: line({ tf: 'DAY', params: { position: '1' } }) }));
    expect(dto.right).toEqual(WIRE);
    expect(toConditionDTO(fromConditionDTO(dto))).toEqual(dto);
    const d = { ...draft([rc(cmp({ right: line({ params: { position: 0.5 }, level: 2, offset: -1 }) }))]) };
    const req = toConstructedRequest(d);
    expect(toConstructedRequest(fromConstructedDTO({ ...req, id: 7 })).rules).toEqual(req.rules);
  });

  it('an unchanged definition without a channel line is sent as before', () => {
    const plain = toConditionDTO(cmp({ right: op('SMA', { n: 50 }) }));
    expect(JSON.stringify(plain)).toBe('{"type":"COMPARE","left":{"kind":"CLOSE","tf":"RUN","offset":0},"op":"GT",'
      + '"right":{"kind":"SMA","tf":"RUN","offset":0,"n":50},"tolerancePct":0}');
  });

  it('is read and written without loss while the metadata does not know the kind', () => {
    const dto = toConditionDTO(cmp());
    setIndicatorCatalog({ indicators: CONSTRUCTED.indicators });
    expect(descriptorOf('CH_LINE')).toBeNull();
    expect(toConditionDTO(fromConditionDTO(dto)).right).toEqual(dto.right);
  });

  it('a Helper draft without params, level and channel opens with the defaults', () => {
    const open = (right) => fromRuleDTO({
      signalType: 'LongOpen', conditions: [{ condition: { ...toConditionDTO(cmp()), right } }],
    }).conditions[0].condition;
    const c = open({ kind: 'CH_LINE', tf: 'DAY' });
    expect(toConditionDTO(c).right).toEqual(WIRE);
    expect(errorsOf(draft([rc(c)]))).toEqual(errorsOf(draft([rc(cmp({ right: line({ tf: 'DAY' }) }))])));
    const partial = open({ kind: 'CH_LINE', tf: 'DAY', level: 1, params: { position: 0 }, channel: { minBars: 8 } });
    expect(toConditionDTO(partial).right).toEqual({ ...WIRE, level: 1, params: { position: 0 }, channel: { ...SPEC, minBars: 8 } });
  });

  it('a value inside an event and inside "at entry" keeps it too', () => {
    const c = cmp({ left: op('AT_ENTRY', { x: line({ level: 1 }) }), right: op('AT_LAST', { x: line(), a: cmp() }) });
    const req = toRuleRequest(rule([rc(c)]), []);
    const back = toRuleRequest(fromRuleDTO(req), []);
    expect(back.conditions).toEqual(req.conditions);
    const wired = JSON.stringify(req);
    expect(wired.match(/"position":1/g)).toHaveLength(3);
    expect(wired).toContain('"level":1');
  });
});

describe('source menu', () => {
  const itemOf = (ctx) => sourceGroups(ctx).flatMap((g) => g.items).find((i) => i.source === 'CH_LINE');

  it('is offered to strategies, not to a filter whose metadata does not list it', () => {
    expect(itemOf({ side: 'right', runTf: 'DAY', levels: true })).toMatchObject({ label: 'Channel line' });
    expect(itemOf({ side: 'right', runTf: 'DAY', levels: true }).disabledReason).toBeNull();
    expect(itemOf({ side: 'right', runTf: 'DAY', filter: true })).toBeUndefined();
    const filter = { ...newCompareCondition(), right: line({ tf: 'DAY' }) };
    expect(validateCondition(filter).join()).toContain('Channel line is for strategies');
  });

  it.each(['HOUR', 'MIN5', 'MONTH'])('is offered with the preview on %s, and the strategy runs there', (runTf) => {
    expect(itemOf({ side: 'right', runTf, levels: true }).disabledReason).toBeNull();
    expect(firstRunCause([rule([rc(cmp())])], runTf)).toBeNull();
    expect(runTfsOf([rule([rc(cmp())])])).toContain(runTf);
  });

  it('survives the screener metadata, which does not list it', () => {
    setIndicatorCatalog({ indicators: CONSTRUCTED.indicators, operandKinds: ['CLOSE', 'CONST', 'SMA'] });
    expect(descriptorOf('CH_LINE')).not.toBeNull();
    expect(getIndicatorCatalog().kinds).toContain('CH_LINE');
  });

  it('a new line starts at the upper line of the current channel with the last detector settings', () => {
    const ctx = { allowRun: true };
    expect(transition(close, 'CH_LINE', null, ctx)).toMatchObject({ kind: 'CH_LINE', params: { position: 1 }, level: 0, channel: CHANNEL_DEFAULTS });
    const other = { ...SPEC, minBars: 20 };
    expect(transition(close, 'CH_LINE', null, { ...ctx, channelSpec: other }).channel).toEqual(other);
    expect(newChannelCondition([rule([rc(cmp({ right: line({ channel: other }) }))])]).channel).toEqual(other);
    for (const kind of ['SMA', 'CONST']) {
      const back = transition(line(), kind, null, ctx);
      for (const k of ['params', 'level', 'channel']) expect(k in back, `${kind} ${k}`).toBe(false);
    }
  });
});

describe('links, axes, parameters', () => {
  const axes = [axis('$Pos', 'CONST', 0.8, { min: 0.5, max: 1.5 })];

  it('the position is a constant of a side or of a value X, of no other place', () => {
    expect(sideParamOf('left.position')).toEqual({ side: 'left', name: 'position' });
    for (const s of ['left.n', 'right.const', 'left.x.n', 'left.channel', 'margin.k']) expect(sideParamOf(s), s).toBeNull();
    expect(linkSuffixKind('right.position')).toBe('CONST');
    expect(linkableSuffixes(cmp({ left: line() }))).toEqual(['left.position', 'right.position', 'tolerancePct']);
    expect(sideParamOf('right.x.position')).toEqual({ side: 'right.x', name: 'position' });
    for (const s of ['right.x.x.n', 'right.x.levels', 'right.a.left.position', 'right.x.x.x.position', 'x.position']) expect(sideParamOf(s), s).toBeNull();
    const event = op('AT_LAST', { x: line(), a: cmp() });
    expect(linkableSuffixes(cmp({ right: event }))).toEqual(['tolerancePct', 'right.x.position']);
    expect(linkableSuffixes(cmp({ right: op('MAX_SINCE_ENTRY', { x: line(), lag: 0 }) }))).toEqual(['tolerancePct', 'right.x.position']);
    expect(linkableSuffixes(cmp({ right: op('AT_ENTRY', { x: event }) }))).toEqual(['tolerancePct', 'right.x.x.position']);
    expect(linkableSuffixes(cmp({ right: op('AT_ENTRY', { x: op('SMA', { n: 5 }) }) }))).toEqual(['tolerancePct', 'right.x.n']);
    expect(pruneLinks(cmp({ right: op('SMA', { n: 5 }) }), POS)).toEqual({});
  });

  it('a link writes its value and is saved', () => {
    expect(applyLinks(cmp(), POS, axes).right.params).toEqual({ position: 0.8 });
    expect(thresholdLiteral(cmp(), 'right.position')).toBe(1);
    expect(setThreshold(cmp(), 'right.position', 0).right.params.position).toBe(0);
    const req = toRuleRequest(rule([rc(cmp(), POS)]), axes);
    expect(req.conditions[0].links).toHaveProperty(['right.position']);
    expect(req.conditions[0].condition.right.params).toEqual({ position: 0.8 });
    expect(fromRuleDTO(req).conditions[0].links).toEqual(POS);
  });

  it('one axis moves a line read now, at the entry and since the entry', () => {
    const stop = [axis('$StopPos', 'CONST', -0.1)];
    const t = [{ sign: 1, axis: '$StopPos' }];
    const d = draft([rc(cmp(), { 'right.position': t }), rc(cmp({ right: op('AT_ENTRY', { x: line() }) }), { 'right.x.position': t }),
      rc(cmp({ right: op('MAX_SINCE_ENTRY', { x: line(), lag: 0 }) }), { 'right.x.position': t })], stop);
    const req = toConstructedRequest(d);
    const [now, entry, since] = req.rules[0].conditions.map((c) => c.condition.right);
    expect([now, entry.x, since.x].map((o) => o.params)).toEqual(Array(3).fill({ position: -0.1 }));
    expect(req.rules[0].conditions[1].links).toHaveProperty(['right.x.position']);
    expect(toConstructedRequest(fromConstructedDTO({ ...req, id: 7 })).rules).toEqual(req.rules);
    expect(thresholdLiteral(d.rules[0].conditions[1].condition, 'right.x.position')).toBe(1);
    expect(pruneLinks(cmp({ right: op('AT_ENTRY', { x: close }) }), { 'right.x.position': t })).toEqual({});
    expect(axisHintFor('right.x.position')).toEqual({ base: 'Position', step: 0.1 });
  });

  it('every grid point is checked', () => {
    expect(validateDraft(draft([rc(cmp(), POS)], axes)).ok).toBe(true);
    const wide = [axis('$Pos', 'CONST', 9, { min: 9, max: 11, step: 1 })];
    expect(errorsOf(draft([rc(cmp(), POS)], wide)).join()).toMatch(/Right value, Position: .*11.*from −10 to 10/);
    const atEntry = rc(cmp({ right: op('AT_ENTRY', { x: line() }) }), { 'right.x.position': POS['right.position'] });
    expect(errorsOf(draft([atEntry], wide)).join()).toMatch(/Right value, Value X, Position: .*11.*from −10 to 10/);
  });

  it('has a name, an order, a step and a description', () => {
    expect(parseThresholdName('R1.C2.left.position').label).toBe('R1 · 2 · left position');
    const p = Object.fromEntries(['R1.C1.margin.k', 'R1.C1.right.position', 'R1.C1.left.n', 'R1.C1.left.position'].map((n) => [n, {}]));
    expect(groupThresholds(p)[0].entries.map(([n]) => n)).toEqual(['R1.C1.left.n', 'R1.C1.left.position', 'R1.C1.right.position', 'R1.C1.margin.k']);
    expect(axisHintFor('left.position')).toEqual({ base: 'Position', step: 0.1 });
    expect(getParamDescription('Constructed:1@1', 'R1.C1.right.position')).toMatch(/1 = upper line.*unless you set a range/);
    expect(linkNotes({ tolerancePct: POS['right.position'], ...POS }, axes)).toBe('$Pos = 0.8, $Pos = 0.8');
    expect(constructedErrorHint('x', 'PARAM_RANGE')).toBeNull();
    expect(constructedErrorHint('$Pos=11: too large', 'PARAM_RANGE')).toMatch(/linked threshold/);
  });
});

describe('checks', () => {
  it('position, depth and detector settings', () => {
    expect(errorsOf(draft([rc(cmp())]))).toEqual([]);
    const bad = (over) => errorsOf(draft([rc(cmp({ right: line(over) }))])).join();
    expect(bad({ params: { position: 11 } })).toContain('Position must be a number from −10 to 10');
    expect(bad({ params: { position: '' } })).toContain('Position must be a number');
    expect(bad({ level: 3 })).toContain('depth');
    expect(bad({ channel: { ...SPEC, minBars: 1 } })).toBe('Channel line: Min channel length, bars must be a whole number from 2 to 1000');
  });

  it('an edit of any field is a change of the definition', () => {
    const sig = (over) => definitionSignature(draft([rc(cmp({ right: line(over) }))]));
    expect(new Set([sig({}), sig({ params: { position: 0 } }), sig({ level: 1 }), sig({ channel: { ...SPEC, minBars: 9 } })]).size).toBe(4);
  });

  it('a block rule without a "no channel" rule is warned about, with it is not', () => {
    const block = (...cs) => channelBlockWarnings(cs.map((c) => rule([rc(c)], { signalType: 'LongBlock' })));
    const none = exists({ min: 0, max: 0 });
    expect(block(cmp())).toHaveLength(1);
    expect(block(cmp(), none)).toEqual([]);
    expect(block(cmp({ right: line({ level: 1 }) }), none)).toHaveLength(1);
    expect(block(cmp({ right: op('SMA', { n: 5 }) }))).toEqual([]);
  });

  it('"Apply to all" writes every place that reads a channel, but not a linked filter', () => {
    const spec = { ...SPEC, minBars: 30 };
    const d = draft([rc(cmp()), rc(exists()), rc(exists(), {}, { fromFilter: 4 }),
      rc({ type: 'WITHIN', bars: 5, of: cmp({ left: line() }) }), rc(cmp({ right: op('AT_ENTRY', { x: line() }) }))]);
    const { draft: next, count } = applyChannelToAll(d, spec);
    expect(count).toBe(5);
    const cs = next.rules[0].conditions.map((c) => c.condition);
    expect([cs[0].right, cs[1], cs[3].of.left, cs[3].of.right, cs[4].right.x].map((x) => x.channel)).toEqual(Array(5).fill(spec));
    expect(cs[2].channel).toEqual(SPEC);
    expect(d.rules[0].conditions[0].condition.right.channel).toEqual(SPEC);
  });
});

describe('texts', () => {
  const t = (over, mode = EDITOR_MODE, c = {}) => conditionText(cmp({ ...c, right: line(over) }), { mode });

  it('the word of a position', () => {
    expect([1, 0, 0.5, 1.2, -0.1, 0.3, ''].map(positionWord)).toEqual(['upper line', 'lower line', 'middle',
      '20 % above the upper line', '10 % below the lower line', '30 % above the lower line', '']);
  });

  it('the sentence', () => {
    const margin = { sign: 'PLUS', k: 1, of: op('ATR', { n: 14, offset: -1 }) };
    expect(t({}, EDITOR_MODE, { margin })).toBe('close is above the upper line of the current channel + 1 × ATR 14 of the previous bar');
    expect(t({ params: { position: 0 }, level: 1 })).toBe('close is above the lower line of the parent channel');
    expect(t({ params: { position: 1.2 } })).toBe('close is above the line 20 % above the upper line of the current channel');
    expect(t({ offset: -1 })).toBe('close is above the upper line of the current channel on the previous bar');
    expect(t({ tf: 'WEEK' }, runMode('DAY'))).toBe("the bar's close is above the upper line of the current week channel");
    expect(t({ channel: { ...SPEC, minBars: 20 } })).toBe('close is above the upper line of the current channel (min length 20 bars)');
  });

  it('the code caption', () => {
    expect(ruleConditionCaption(rc(cmp({ right: line({ offset: -1, channel: { ...SPEC, minBars: 20 } }) })), []))
      .toContain('RUN CH_LINE(position=1, L0)[−1] {0.95/20/0.05}');
  });
});

describe('the editor', () => {
  const row = (condition, props = {}) => renderToStaticMarkup(createElement(CompareConditionRow, {
    condition, onChange: () => {}, evalTf: 'DAY', allowRun: true, runTf: 'DAY', index: 0, count: 1, errors: [], ...props,
  }));

  it('the row: channel, position with its word, detector block', () => {
    const out = row(cmp());
    for (const id of ['level', 'position', 'position-word']) expect(out, id).toContain(`data-testid="operand-right-${id}"`);
    expect(out).toContain('upper line</span>');
    expect(out).toContain('data-testid="right-channel-detector"');
    expect(out).toContain('Current (0)');
    const linked = row(cmp(), { linkedValue: (s) => (s === 'right.position' ? 0.5 : null) });
    expect(linked).toContain('linked-right-position');
    expect(linked).toContain('middle</span>');
    expect(row(cmp({ right: op('SMA', { n: 50 }) }))).not.toContain('channel-detector');
  });

  const meta = normalizeMeta(CONSTRUCTED);
  const editor = (conditions, props = {}) => renderToStaticMarkup(createElement(RuleEditor, {
    rule: rule(conditions), index: 0, count: 1, axes: [], onChange: () => {}, onRemove: () => {}, onMove: () => {}, stats: null, errors: null,
    disabled: false, signalTypes: ['LongOpen', 'LongClose'], maxConditions: 10, evalTf: 'DAY', channelMeta: meta.channel, levelsMeta: meta.levels, bricksMeta: meta.bricks,
    positionMeta: meta.position, onApplyChannelToAll: vi.fn(), ...props,
  }));

  it('a whole rule: plain, in an event, at entry', () => {
    const out = editor([rc(cmp()), rc(cmp({ right: op('AT_LAST', { x: line(), a: cmp() }) })), rc(cmp({ right: op('AT_ENTRY', { x: line() }) }))]);
    expect(out.match(/data-testid="[^"]*-channel-detector"/g).length).toBeGreaterThanOrEqual(4);
    const links = (c) => (editor([rc(c)]).match(/data-testid="link-[^"]*position"/g) || []).length;
    expect(links(cmp())).toBe(1);
    expect(links(cmp({ right: op('AT_LAST', { x: line(), a: cmp({ left: line() }) }) }))).toBe(1); // X, not the event
    expect(links(cmp({ right: op('AT_ENTRY', { x: line() }) }))).toBe(1);
    expect(out.match(/Apply to all channel conditions/g)).toBeNull(); // collapsed and at the defaults
    const changed = exists({ channel: { ...SPEC, minBars: 20 } });
    const problem = { condIndex: 0, rest: 'channel.minBars' };
    expect(editor([rc(changed), rc(cmp())], { problem })).toContain('Apply to all channel conditions');
    expect(editor([rc(changed)], { problem })).not.toContain('Apply to all channel conditions');
    const onLine = editor([rc(cmp())], { problem: { condIndex: 0, rest: 'right.channel.minBars' } });
    expect(onLine).toContain('data-testid="right-channel-minBars"');
    expect(onLine).toContain('data-server-error="true"');
  });

  it('+ Channel looks as before; a strategy with a channel line adds "Apply to all"', () => {
    const changed = exists({ channel: { ...SPEC, minBars: 20 } });
    const apply = 'Apply to all channel conditions';
    const open = (c, props) => renderToStaticMarkup(createElement(ChannelConditionRow, {
      condition: c, onChange: () => {}, caption: '', index: 0, count: 1, disabled: false, errors: [], onRemove: () => {}, onMove: () => {}, errorOpen: true, ...props,
    }));
    const html = open(changed, {});
    for (const id of ['channel-detector', 'channel-minBars']) expect(html, id).toContain(`data-testid="${id}"`); // the changed field is listed
    expect(html).not.toContain(apply);
    expect(open(changed, { onApplyToAll: () => {} })).toContain(apply);
  });
});
