// Stage 4c-2a unpack (screener logs/agents/architect.md §1 / §2.4 / §7, designer.md §3-§5):
// the axis-name rule with "_", the API request / normalizer / error fields, the reason hints and
// the pure parts of UnpackDialog (sources, defaults, prefix check, D1 warning, hand-over, latest-wins).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AXIS_NAME_RE, isAxisName, constructedErrorHint, REASON_ADVICE, UNPACK_HINTS, validateDraft, newDraft,
} from '../../components/strategyConstructor/constructedFormat';
import { getParamDescription } from '../../utils/paramDescriptions';
import {
  UNPACK_MODE, UNPACK_PREFIX_RE, unpackRequestOf, normalizeUnpack, unpackConstructed,
} from '../../api/constructedApi';
import {
  strategySourceOptions, versionOptions, caseSourceGroups, unpackSourceOf, sourceFacts, defaultUnpackMode, showWhereToSave,
  prefixProblem, prefixNote, axisValueText, axisRowWhat, countsLine, tradesPerAxisWarning, narrowedTfText, addedRulesOf,
  applyUnpack, createRequestSequence, UNPACK_SOURCE_KIND, axesLimitOf, axesLimitLine, listedUnpackWarnings, hasWarningCode,
  unpackedFromText, isStarterRule, unpackTargetOf, templateNameOf, classCaseTitle, caseOptimizedCount, suggestedNewName,
} from '../../components/strategyConstructor/unpackFormat';

// a real UnpackDTO shape (#36 draft + #38 v1, backend ConstructedUnpackControllerWebMvcTest.ok)
const REAL = JSON.parse(readFileSync(new URL('../fixtures/unpack/unpack_36_plus_38.json', import.meta.url), 'utf8'));
// the backend's UNPACK_AXES_LIMIT message (ConstructedUnpacker, A23: #57 into #55 with fold off)
const LIMIT_MSG = 'The target has 14 axes and unpacking adds 12: 14 + 12 = 26 > 16. Fold the fixed axes, unpack from a case at its best values, or remove axes.';

const rule = (id, signalType = 'LongOpen', axis = null) => ({
  id, signalType, note: '',
  conditions: [{
    id: 1,
    condition: { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'SMA', n: 50, tf: 'RUN', offset: 0 }, tolerancePct: 0 },
    links: axis ? { 'right.n': [{ sign: 1, axis }] } : {},
  }],
});
const axis = (name, value = 50, min = 10, max = 100) => ({ name, kind: 'LENGTH', value, min, max, step: 10, lo: '', hi: '', note: '' });

const wireRule = (id, signalType, axisName) => ({
  id, signalType, note: 'n',
  conditions: [{
    id: 1,
    condition: { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'SMA', n: 50, tf: 'RUN', offset: 0 }, tolerancePct: 0 },
    ...(axisName ? { links: { 'right.n': { terms: [{ sign: 1, axis: axisName }] } } } : {}),
  }],
});

const DTO = {
  definition: {
    name: 'Price vs MA + Channel + higher high', note: 'n',
    rules: [wireRule(1, 'LongOpen', '$MaLength'), wireRule(null, 'LongClose', '$Chh_Len'), wireRule(null, 'ShortOpen', null)],
    axes: [{ name: '$MaLength', kind: 'LENGTH', value: 50, min: 10, max: 100, step: 10 }, { name: '$Chh_Len', kind: 'LENGTH', value: 20, min: 10, max: 30, step: 10 }],
    constraints: [],
  },
  source: { kind: 'STRATEGY', key: 'Constructed:38@1', name: 'Channel + higher high', version: 1, deleted: false },
  prefix: 'Chh',
  rules: [{ sourceRule: 'R1', newRule: 'R2', signalType: 'LongClose' }, { sourceRule: 'R2', newRule: 'R3', signalType: 'ShortOpen' }],
  axes: [
    { source: '$Len', name: '$Chh_Len', folded: false, value: 20, min: 10, max: 30, step: 10, swept: true },
    { source: '$StopPos', name: null, folded: true, value: -0.25 },
  ],
  constraints: [{ source: '$BuyLow < $BuyHigh', label: '$Chh_BuyLow < $Chh_BuyHigh', folded: false }],
  counts: { targetAxes: 1, sourceAxes: 2, foldedAxes: 1, addedAxes: 1, totalAxes: 2, maxAxes: 16, totalAxesWithoutFold: 3, rules: 3, maxRules: 20, constraints: 1, maxConstraints: 5, gridPoints: 30, sweptAxes: 2, levelsSpecs: 1 },
  runTimeFrames: { target: ['DAY', 'WEEK', 'HOUR'], result: ['DAY', 'WEEK'] },
  positionDependent: false,
  targetReferences: { cases: [{ id: 1, name: 'c', version: 1 }], watches: [], profiles: [] },
  warnings: ['UNPACK_TF_NARROWED: After unpacking the strategy no longer runs on Hour: the unpacked rules need Day or Week.'],
  warningItems: [{ code: 'UNPACK_TF_NARROWED', message: 'After unpacking the strategy no longer runs on Hour: the unpacked rules need Day or Week.' }],
};

describe('axis names with "_" (architect §2.4)', () => {
  it.each([
    ['$Gap', true], ['$Chh_BuyLow', true], ['$X_Chh_BuyLow', true], ['$A1_2b', true], [`$${'A'.repeat(32)}`, true],
    ['$_A', false], ['$A_', false], ['$A__B', false], ['$1A', false], ['$A-B', false], [`$${'A'.repeat(33)}`, false],
    [`$${'A'.repeat(16)}_${'B'.repeat(16)}`, false], [`$${'A'.repeat(15)}_${'B'.repeat(16)}`, true],
  ])('%s → %s', (name, ok) => {
    expect(AXIS_NAME_RE.test(name)).toBe(ok);
    expect(isAxisName(name)).toBe(ok);
  });

  it('the Optimize tooltip treats underscore names as axes', () => {
    expect(getParamDescription('Constructed:1@1', '$Chh_BuyLow')).toMatch(/^Axis \(linked parameter\)/);
  });

  it('the client validation accepts an unpacked axis name and explains the rule otherwise', () => {
    const ok = validateDraft({ ...newDraft(), name: 'x', rules: [rule(null, 'LongOpen', '$Chh_Len')], axes: [axis('$Chh_Len')] });
    expect(ok.axes[0] || []).toEqual([]);
    const bad = validateDraft({ ...newDraft(), name: 'x', rules: [rule(null, 'LongOpen', '$Chh__Len')], axes: [axis('$Chh__Len')] });
    expect(bad.axes[0].join(' ')).toMatch(/“_” only between parts/);
  });

  it('the linked-value hint regexes read underscore axes', () => {
    expect(constructedErrorHint('$Chh_Len must be >= 5, got 1')).toBe(constructedErrorHint('$Len must be >= 5, got 1'));
  });
});

describe('unpack reasons → hints', () => {
  it('maps the five UNPACK_* reasons (null = the message says it all)', () => {
    expect(constructedErrorHint('The target has 14 axes and unpacking adds 3: 14 + 3 = 17 > 16. Unpack from a case at its best values, fix and fold source axes, or remove axes from the target.', 'UNPACK_AXES_LIMIT')).toBeNull();
    expect(constructedErrorHint('…', 'UNPACK_AXIS_NAME')).toBe(UNPACK_HINTS.axisName);
    expect(constructedErrorHint('…', 'UNPACK_TARGET')).toBe(UNPACK_HINTS.target);
    expect(constructedErrorHint('Only constructed strategies can be unpacked. \'TiltStrategy\' is a class strategy. Create a strategy from the template «SMA tilt» first, then unpack it.', 'UNPACK_SOURCE')).toBeNull();
    expect(constructedErrorHint('The prefix is a letter, then up to 12 letters or digits.', 'UNPACK_PREFIX')).toBeNull();
    ['UNPACK_SOURCE', 'UNPACK_PREFIX', 'UNPACK_AXES_LIMIT', 'UNPACK_AXIS_NAME', 'UNPACK_TARGET']
      .forEach((r) => expect(Object.prototype.hasOwnProperty.call(REASON_ADVICE, r)).toBe(true));
  });
});

describe('unpackRequestOf', () => {
  const draft = { id: 4, name: ' Price vs MA ', note: '', rules: [rule(1, 'LongOpen', '$MaLength')], axes: [axis('$MaLength')], constraints: [] };

  it('a strategy source: the draft with its id, key, mode, fold; no caseRanges, no prefix when null', () => {
    const b = unpackRequestOf({ draft, saved: null, source: { key: 'Constructed:38@1' }, mode: UNPACK_MODE.NEW_VERSION, prefix: null });
    expect(b.target.id).toBe(4);
    expect(b.target.name).toBe('Price vs MA');
    expect(b.target.rules[0].conditions[0].links).toEqual({ 'right.n': { terms: [{ sign: 1, axis: '$MaLength' }] } });
    expect(b.source).toEqual({ key: 'Constructed:38@1' });
    expect(b).toMatchObject({ mode: 'NEW_VERSION', foldFixedAxes: true });
    expect('prefix' in b).toBe(false);
    expect('caseRanges' in b).toBe(false);
  });

  it('a case source: caseId + strategyKey, caseRanges; a trimmed prefix; an unsaved target has no id', () => {
    const b = unpackRequestOf({ draft: { ...draft, id: null }, source: { caseId: 321, strategyKey: 'Constructed:54@1' },
      prefix: ' Lbb ', foldFixedAxes: false, caseRanges: true });
    expect(b.target.id).toBeUndefined();
    expect(b.source).toEqual({ caseId: 321, strategyKey: 'Constructed:54@1' });
    expect(b).toMatchObject({ mode: 'NEW_STRATEGY', prefix: 'Lbb', foldFixedAxes: false, caseRanges: true });
  });

  it('a PUT-style target keeps the stored constraints\' removal (constraints: [])', () => {
    const b = unpackRequestOf({ draft, saved: { constraints: [{ left: '$A', op: 'LE', right: '$B' }] }, source: { key: 'k' } });
    expect(b.target.constraints).toEqual([]);
  });

  it('the prefix rule of the backend', () => {
    ['Chh', 'A', 'Lbbb2', 'A'.repeat(13)].forEach((p) => expect(UNPACK_PREFIX_RE.test(p)).toBe(true));
    ['', '1A', 'A_B', 'A b', 'A'.repeat(14)].forEach((p) => expect(UNPACK_PREFIX_RE.test(p)).toBe(false));
  });
});

describe('normalizeUnpack', () => {
  it('editor shapes, mapping rows, counts, references and warning entries', () => {
    const u = normalizeUnpack(DTO);
    expect(u.definition.rules.map((r) => r.id)).toEqual([1, null, null]);
    expect(u.definition.rules[1].conditions[0].links).toEqual({ 'right.n': [{ sign: 1, axis: '$Chh_Len' }] });
    expect(u.definition.axes.map((a) => a.name)).toEqual(['$MaLength', '$Chh_Len']);
    expect(u.rules.map((r) => r.newRuleId)).toEqual([2, 3]);
    expect(u.axes[1]).toMatchObject({ folded: true, name: null, value: -0.25, min: null });
    expect(u.counts).toMatchObject({ totalAxes: 2, maxAxes: 16, tradesPerSweptAxis: null, levelsSpecs: 1 });
    expect(u.targetReferences.cases).toHaveLength(1);
    expect(u.warningItems).toEqual([{ text: DTO.warnings[0], message: DTO.warningItems[0].message, code: 'UNPACK_TF_NARROWED' }]);
    expect(u.counts.totalAxesWithoutFold).toBe(3);
    expect(u.constraints[0].folded).toBe(false);
    expect(u.source.kind).toBe('STRATEGY');
  });

  it('defaults a sparse body', () => {
    const u = normalizeUnpack({});
    expect(u.definition.rules).toEqual([]);
    expect(u.counts.maxAxes).toBe(16);
    expect(u.counts.maxRules).toBe(20);
    expect(u.targetReferences).toBeNull();
    expect(u.runTimeFrames).toEqual({ target: [], result: [] });
    expect(normalizeUnpack(null)).toBeNull();
  });
});

describe('unpackConstructed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('POSTs to /unpack and normalizes', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(DTO), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const u = await unpackConstructed({ source: { key: 'k' } });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/strategy/constructed/unpack');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(u.prefix).toBe('Chh');
  });

  it('a 400 carries path / reason / code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: 'INVALID_CONSTRUCTED_STRATEGY', code: 'INVALID_CONSTRUCTED_STRATEGY', message: LIMIT_MSG, path: 'axes', reason: 'UNPACK_AXES_LIMIT',
    }), { status: 400 })));
    await expect(unpackConstructed({})).rejects.toMatchObject({
      status: 400, code: 'INVALID_CONSTRUCTED_STRATEGY', path: 'axes', reason: 'UNPACK_AXES_LIMIT', message: LIMIT_MSG,
    });
  });
});

describe('unpackConstructed error bodies of the backend', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status, body) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it('a class source: UNPACK_SOURCE at `source`, the template named in the message', async () => {
    const message = "Only constructed strategies can be unpacked. 'TiltStrategy' is a class strategy. Create a strategy from the template «SMA tilt» first, then unpack it.";
    reply(400, { error: 'INVALID_CONSTRUCTED_STRATEGY', code: 'INVALID_CONSTRUCTED_STRATEGY', message, path: 'source', reason: 'UNPACK_SOURCE' });
    await expect(unpackConstructed({})).rejects.toMatchObject({ status: 400, path: 'source', reason: 'UNPACK_SOURCE', message });
  });

  it('an unreadable version: 409 with the code', async () => {
    reply(409, { error: 'CONSTRUCTED_VERSION_UNREADABLE', code: 'CONSTRUCTED_VERSION_UNREADABLE', message: 'x', path: 'source' });
    await expect(unpackConstructed({})).rejects.toMatchObject({ status: 409, code: 'CONSTRUCTED_VERSION_UNREADABLE' });
  });
});

describe('UnpackDialog pure parts', () => {
  it('strategy options: the target last as a copy, unreadable kept', () => {
    const o = strategySourceOptions([{ id: 4, name: 'T', version: 2 }, { id: 38, name: 'S', version: 1 }, { id: 9, name: 'U', unreadable: 'newer' }], 4);
    expect(o.map((x) => [x.id, x.self])).toEqual([[38, false], [9, false], [4, true]]);
    expect(o[1].unreadable).toBe('newer');
    expect(versionOptions(3)).toEqual([3, 2, 1]);
    expect(versionOptions(null)).toEqual([]);
  });

  it('case groups: OPTIMIZATION only, class cases disabled, deleted strategies named', () => {
    const g = caseSourceGroups([
      { id: 321, source: 'OPTIMIZATION', ticker: 'QQQ', timeframe: 'DAY', startDate: '2020-01-01T00:00:00', endDate: '2026-11-02T23:59:59', trades: 24, longPnlPercent: 191.2063, strategyKeys: ['Constructed:54@1'] },
      { id: 200, source: 'OPTIMIZATION', strategyKeys: ['PriceAboveMa'] },
      { id: 201, source: 'MANUAL', strategyKeys: ['Constructed:4@1'] },
      { id: 202, source: 'WATCH', strategyKeys: ['Constructed:4@1'] },
      { id: 203, source: 'OPTIMIZATION', strategyKeys: ['Constructed:77@2'] },
    ], [{ id: 54, name: 'Lbb base' }]);
    const opts = g.flatMap((x) => x.options);
    expect(opts.map((o) => o.caseId).sort()).toEqual([200, 203, 321]);
    expect(opts.find((o) => o.caseId === 321).label).toBe('#321 QQQ DAY 2020-01-01…2026-11-02 · 24 trades · +191.2 % · Lbb base v1');
    expect(opts.find((o) => o.caseId === 200).disabled).toBe(true);
    expect(opts.find((o) => o.caseId === 203).label).toMatch(/strategy deleted/);
    expect(g[g.length - 1].label).toMatch(/^Class/);
  });

  it('the request source of the selection', () => {
    expect(unpackSourceOf({ kind: UNPACK_SOURCE_KIND.STRATEGY, strategyId: 38, version: 1 })).toEqual({ key: 'Constructed:38@1' });
    expect(unpackSourceOf({ kind: UNPACK_SOURCE_KIND.STRATEGY, strategyId: '', version: 1 })).toBeNull();
    expect(unpackSourceOf({ kind: UNPACK_SOURCE_KIND.CASE, caseOption: { caseId: 3, strategyKey: 'Constructed:1@1' } }))
      .toEqual({ caseId: 3, strategyKey: 'Constructed:1@1' });
    expect(unpackSourceOf({ kind: UNPACK_SOURCE_KIND.CASE, caseOption: { caseId: 3, disabled: true } })).toBeNull();
  });

  it('source facts', () => {
    const f = sourceFacts({ rules: [rule(1), rule(2, 'ShortOpen')], axes: [axis('$A'), axis('$B', 5, 5, 5)] });
    expect(f).toMatchObject({ rules: 2, axes: 2, fixed: 1, hasShort: true, usesLevels: false, usesChannel: false });
  });

  it('Q-U4 default: unsaved / referenced → new strategy; stored, unreferenced → new version', () => {
    const none = { cases: [], watches: [], profiles: [] };
    const some = { cases: [{ id: 1 }], watches: [], profiles: [] };
    expect(defaultUnpackMode({ targetId: null, references: some })).toBe('NEW_STRATEGY');
    expect(defaultUnpackMode({ targetId: 4, references: some })).toBe('NEW_STRATEGY');
    expect(defaultUnpackMode({ targetId: 4, references: none })).toBe('NEW_VERSION');
    expect(showWhereToSave({ targetId: 4, references: some })).toBe(true);
    expect(showWhereToSave({ targetId: 4, references: none })).toBe(false);
    expect(showWhereToSave({ targetId: null, references: some })).toBe(false);
  });

  it('the live prefix check', () => {
    expect(prefixProblem('')).toBeNull();
    expect(prefixProblem('Chh', ['$BuyLow'])).toBeNull();
    expect(prefixProblem('A_b')).toMatch(/Letters and digits only/);
    expect(prefixProblem('A'.repeat(14))).toMatch(/At most 13/);
    expect(prefixProblem('Lbbbbbbbbbbbb', ['$UpgradeMinTouchesXYZ'])).toMatch(/would be 34 of 32 .* at most 11 characters/);
    expect(prefixNote('Chh', DTO.axes.map((a) => ({ ...a })))).toBe('parameters become $Chh_Len (longest: $Chh_Len, 7 of 32)');
    expect(prefixNote('Chh', [{ folded: true }])).toMatch(/not used/);
  });

  it('table texts and counters', () => {
    expect(axisValueText({ min: -0.2, max: 0, step: 0.1, value: -0.1 })).toBe('−0.2..0 step 0.1 (−0.1)');
    expect(axisValueText({ value: -0.25, min: -0.25, max: -0.25 })).toBe('−0.25');
    expect(axisRowWhat({ folded: true })).toBe('turned into a number');
    expect(axisRowWhat({ source: '$A', name: '$C_A', swept: true }, { caseSource: true, caseRanges: true })).toBe('renamed, case range');
    expect(axisRowWhat({ source: '$A', name: '$C_A', swept: true }, { caseSource: true })).toBe('renamed, pinned at the best value');
    expect(countsLine({ targetAxes: 2, addedAxes: 3, totalAxes: 5, maxAxes: 16, foldedAxes: 1, gridPoints: 6600, rules: 6, maxRules: 20 }))
      .toBe('Parameters 2 + 3 = 5 of 16 (1 turned into a number) · Optimize grid 6,600 points · Rules 6 of 20');
  });

  it('D1: fewer than 10 trades per swept parameter on a grid of 100+ points, case ranges only', () => {
    const c = { tradesPerSweptAxis: 4.8, sweptAxes: 5, gridPoints: 432 };
    expect(tradesPerAxisWarning(c, { caseSource: true, caseRanges: true, caseTrades: 24 }))
      .toMatch(/^24 trades over 5 optimized parameters = 4.8 trades per parameter \(fewer than 10\) on a 432-point grid/);
    expect(tradesPerAxisWarning(c, { caseSource: true, caseRanges: false })).toBeNull();
    expect(tradesPerAxisWarning(c, { caseSource: false, caseRanges: true })).toBeNull();
    expect(tradesPerAxisWarning({ ...c, gridPoints: 99 }, { caseSource: true, caseRanges: true })).toBeNull();
    expect(tradesPerAxisWarning({ ...c, tradesPerSweptAxis: 10 }, { caseSource: true, caseRanges: true })).toBeNull();
  });

  it('narrowed TFs', () => {
    expect(narrowedTfText({ target: ['DAY', 'WEEK', 'HOUR'], result: ['DAY', 'WEEK'] })).toMatch(/runs on DAY \/ WEEK only/);
    expect(narrowedTfText({ target: ['DAY', 'WEEK'], result: ['WEEK', 'DAY'] })).toBeNull();
  });

  it('added rules carry the predicted ids', () => {
    const u = normalizeUnpack(DTO);
    expect(addedRulesOf(u, 1).map((r) => r.id)).toEqual([2, 3]);
  });

  describe('applyUnpack (Q-U4, D3)', () => {
    const u = normalizeUnpack(DTO);
    const saved = { id: 4, name: 'Price vs MA', version: 1 };
    const draft = { id: 4, name: 'Price vs MA', note: 'mine', rules: [rule(1, 'LongOpen', '$MaLength')], axes: [axis('$MaLength')], constraints: [] };

    it('NEW_VERSION: the same strategy, merged rules / axes, name kept', () => {
      const r = applyUnpack({ draft, saved, dto: u, mode: UNPACK_MODE.NEW_VERSION });
      expect(r.draft.id).toBe(4);
      expect(r.draft.name).toBe('Price vs MA');
      expect(r.draft.rules).toHaveLength(3);
      expect(r.saved).toBe(saved);
      expect(r.notice).toBe('Unpacked 2 rules from «Channel + higher high» v1. Review them, then Save (creates v2).');
    });

    it('NEW_STRATEGY from a stored target: an unsaved copy, the given name, carried edits noted', () => {
      const r = applyUnpack({ draft, saved, dto: u, mode: UNPACK_MODE.NEW_STRATEGY, name: 'Copy', dirty: true });
      expect(r.draft).toMatchObject({ id: null, name: 'Copy', note: 'mine' });
      expect(r.saved).toBeNull();
      expect(r.notice).toMatch(/«Price vs MA» itself is unchanged/);
      expect(r.notice).toMatch(/unsaved changes of «Price vs MA» went into the new strategy/);
      // designer §2.5: `<target name> + <Prefix>` by default
      expect(applyUnpack({ draft, saved, dto: u, mode: UNPACK_MODE.NEW_STRATEGY }).draft.name).toBe('Price vs MA + Chh');
    });

    it('an unsaved target keeps its typed name, else takes the suggestion', () => {
      const fresh = { ...newDraft(), name: '' };
      expect(applyUnpack({ draft: fresh, saved: null, dto: u, mode: UNPACK_MODE.NEW_STRATEGY }).draft.name).toBe(DTO.definition.name);
      expect(applyUnpack({ draft: { ...fresh, name: 'Mine' }, saved: null, dto: u, mode: UNPACK_MODE.NEW_STRATEGY }).draft.name).toBe('Mine');
      // NEW_VERSION without an id falls back to a new strategy
      expect(applyUnpack({ draft: fresh, saved: null, dto: u, mode: UNPACK_MODE.NEW_VERSION }).draft.id).toBeNull();
    });
  });

  it('the over-limit counters from the 400 message (the body has no counts)', () => {
    const l = axesLimitOf(LIMIT_MSG);
    expect(l).toEqual({ targetAxes: 14, addedAxes: 12, totalAxes: 26, maxAxes: 16, over: 10 });
    expect(axesLimitLine(l)).toBe('Parameters 14 + 12 = 26 of 16 · 10 over');
    expect(axesLimitOf('The target has 14 axes and unpacking adds 3 (1 more folded): 14 + 3 = 17 > 16. …'))
      .toMatchObject({ addedAxes: 3, over: 1 });
    expect(axesLimitOf('something else')).toBeNull();
    expect(axesLimitLine(null)).toBeNull();
  });

  it('counters name the limit folding avoids (totalAxesWithoutFold)', () => {
    const c = { targetAxes: 14, addedAxes: 0, totalAxes: 14, maxAxes: 16, foldedAxes: 12, totalAxesWithoutFold: 26, gridPoints: 1, rules: 9, maxRules: 20 };
    expect(countsLine(c)).toBe('Parameters 14 + 0 = 14 of 16 (12 turned into numbers; 26 without that, over the limit) · Optimize grid 1 point · Rules 9 of 20');
    expect(countsLine({ ...c, totalAxesWithoutFold: 16 })).toMatch(/\(12 turned into numbers\)/);
  });

  it('server warnings: the ones the dialog words itself are not listed twice', () => {
    const items = [
      { code: 'UNPACK_LEVELS_L1_ONLY', message: 'a' }, { code: 'UNPACK_CASE_RANGES', message: 'b' },
      { code: 'UNPACK_THRESHOLD_FIXED', message: 'c' }, { code: 'UNPACK_POSITION_DEPENDENT', message: 'd' },
    ];
    expect(listedUnpackWarnings(items).map((w) => w.code)).toEqual(['UNPACK_CASE_RANGES', 'UNPACK_THRESHOLD_FIXED', 'UNPACK_POSITION_DEPENDENT']);
    expect(listedUnpackWarnings(items, { d1: true }).map((w) => w.code)).toEqual(['UNPACK_THRESHOLD_FIXED', 'UNPACK_POSITION_DEPENDENT']);
    expect(hasWarningCode(items, 'UNPACK_POSITION_DEPENDENT')).toBe(true);
    expect(hasWarningCode(null, 'UNPACK_TF_NARROWED')).toBe(false);
  });

  it('the rule note of the backend', () => {
    expect(unpackedFromText({ kind: 'STRATEGY', name: 'Channel + higher high', version: 1 })).toBe('from «Channel + higher high» v1');
    expect(unpackedFromText({ kind: 'CASE', caseId: 321, caseName: 'QQQ best', name: 'Lbb', version: 1 })).toBe('from case #321 «QQQ best» (Lbb v1)');
  });

  describe('the real UnpackDTO shape (#36 draft + #38 v1)', () => {
    const u = normalizeUnpack(REAL);
    const target = { ...newDraft(), name: 'Higher prev high', rules: u.definition.rules.slice(0, 2) };

    it('definition, mapping rows and counts as the backend sends them', () => {
      expect(u.definition.name).toBe('Higher prev high + Channel + higher high');
      expect(u.definition.rules.map((r) => r.id)).toEqual([1, 2, null, null, null, null]);
      expect(u.definition.axes.map((a) => a.name)).toEqual(['$Chh_BuyLow', '$Chh_BuyHigh', '$Chh_SellLow']);
      expect(u.definition.constraints).toEqual([{ left: '$Chh_BuyLow', op: 'LT', right: '$Chh_BuyHigh' }]);
      expect(u.definition.rules[2].conditions[1].links).toEqual({
        max: [{ sign: 1, axis: '$Chh_BuyHigh' }], min: [{ sign: 1, axis: '$Chh_BuyLow' }],
      });
      expect(u.definition.rules[4].conditions[0].links).toEqual({}); // $StopPos folded: the literal −0.25 stays
      expect(u.rules.map((r) => r.newRuleId)).toEqual([3, 4, 5, 6]);
      expect(u.axes[3]).toMatchObject({ source: '$StopPos', name: null, folded: true, value: -0.25, swept: false });
      expect(u.counts).toMatchObject({ targetAxes: 0, sourceAxes: 4, foldedAxes: 1, addedAxes: 3, totalAxes: 3, totalAxesWithoutFold: 4, gridPoints: 60, tradesPerSweptAxis: null });
      expect(u.targetReferences).toBeNull();
      expect(u.warningItems).toEqual([]);
      expect(countsLine(u.counts)).toBe('Parameters 0 + 3 = 3 of 16 (1 turned into a number) · Optimize grid 60 points · Rules 6 of 20');
    });

    it('added rules carry the ids the save assigns; the hand-over keeps the typed name', () => {
      expect(addedRulesOf(u, 2).map((r) => r.id)).toEqual([3, 4, 5, 6]);
      const r = applyUnpack({ draft: target, saved: null, dto: u, mode: UNPACK_MODE.NEW_STRATEGY });
      expect(r.draft).toMatchObject({ id: null, name: 'Higher prev high' });
      expect(r.draft.rules.map((x) => x.id)).toEqual([1, 2, null, null, null, null]);
      expect(r.notice).toBe('Unpacked 4 rules from «Channel + higher high» v1. Review them, then Save (creates the new strategy).');
    });
  });

  describe('F7: tester findings', () => {
    it('a class case names its template from the row\'s blockedReason, else the generic advice', () => {
      const why = "Strategy class 'TiltStrategy' was removed; create it from the template 'SMA tilt' (tilt -> $Tilt); the case cannot run";
      expect(templateNameOf(why)).toBe('SMA tilt');
      expect(templateNameOf('… Create a strategy from the template «Price vs MA» first, then unpack it.')).toBe('Price vs MA');
      expect(templateNameOf('no template here')).toBeNull();
      const g = caseSourceGroups([{ id: 200, source: 'OPTIMIZATION', strategyKeys: ['TiltStrategy'], blockedReason: why },
        { id: 201, source: 'OPTIMIZATION', strategyKeys: ['OldThing'] }]);
      const opts = g.flatMap((x) => x.options);
      expect(opts.find((o) => o.caseId === 200).title).toBe(classCaseTitle('SMA tilt'));
      expect(opts.find((o) => o.caseId === 200).title).toMatch(/the template «SMA tilt» first/);
      expect(opts.find((o) => o.caseId === 201).title).toMatch(/from its template first/);
    });

    it('"N were optimized" comes from the case\'s own ranges, not from the ranges option', () => {
      const caseDto = { config: { strategyNameToParams: { 'Constructed:54@1': {
        $A: { value: 1, min: 1, max: 5, step: 1 }, $B: { value: 2, min: 2, max: 2, step: 1 },
        $C: { value: 0.5, min: 0.1, max: 0.9, step: 0.1 }, $D: { value: 3, min: 1, max: 5, step: 0 },
      } } } };
      // with "use the case's search ranges" off every row is pinned (swept false), the count stays 2
      expect(caseOptimizedCount(caseDto, 'Constructed:54@1', ['$A', '$B', '$C', '$D', '$E'])).toBe(2);
      expect(caseOptimizedCount(caseDto, 'Constructed:1@1', ['$A'])).toBeNull();
      expect(caseOptimizedCount(null, 'Constructed:54@1', ['$A'])).toBeNull();
    });

    it('the default new-strategy name is "<target> + <Prefix>" (designer §2.5)', () => {
      const u = normalizeUnpack(REAL);
      expect(suggestedNewName(u, 'Higher prev high', 2)).toBe('Higher prev high + Chh');
      expect(suggestedNewName(u, '', 2)).toBe(u.definition.name); // no name: the server's suggestion
      expect(suggestedNewName(u, 'X', 0)).toBe(u.definition.name); // empty target: «<source> (unpacked)»
    });
  });

  describe('F6: a new strategy with the untouched starter rule unpacks as empty (BA A-U0)', () => {
    const src = { key: 'Constructed:38@1' };

    it('untouched starter → rules: []', () => {
      const fresh = newDraft();
      expect(isStarterRule(fresh.rules[0])).toBe(true);
      expect(unpackTargetOf(fresh).rules).toEqual([]);
      expect(unpackRequestOf({ draft: unpackTargetOf(fresh), source: src }).target.rules).toEqual([]);
      expect(unpackTargetOf({ ...fresh, name: 'Typed name' }).rules).toEqual([]); // the name is not the rule
    });

    it('an edited starter, a second rule or a stored strategy → kept', () => {
      const fresh = newDraft();
      const r = fresh.rules[0];
      const edits = [
        { ...r, signalType: 'LongClose' },
        { ...r, note: 'mine' },
        { ...r, conditions: [{ ...r.conditions[0], condition: { ...r.conditions[0].condition, op: 'LT' } }] },
        { ...r, conditions: [{ ...r.conditions[0], condition: { ...r.conditions[0].condition, right: { ...r.conditions[0].condition.right, n: 20 } } }] },
      ];
      edits.forEach((e) => expect(unpackTargetOf({ ...fresh, rules: [e] }).rules).toEqual([e]));
      expect(unpackTargetOf({ ...fresh, rules: [r, newDraft().rules[0]] }).rules).toHaveLength(2);
      expect(unpackTargetOf({ ...fresh, id: 7 }).rules).toHaveLength(1);
    });

    it('the hand-over holds exactly the source rules', () => {
      const u = normalizeUnpack({ ...REAL, definition: { ...REAL.definition, rules: REAL.definition.rules.slice(2) } });
      const r = applyUnpack({ draft: newDraft(), saved: null, dto: u, mode: UNPACK_MODE.NEW_STRATEGY });
      expect(r.draft.rules).toHaveLength(4);
      expect(r.notice).toMatch(/^Unpacked 4 rules from/);
      expect(addedRulesOf(u, unpackTargetOf(newDraft()).rules.length)).toHaveLength(4);
    });
  });

  it('latest wins: an older answer is dropped', () => {
    const s = createRequestSequence();
    const a = s.next();
    const b = s.next();
    expect(s.isCurrent(a)).toBe(false);
    expect(s.isCurrent(b)).toBe(true);
    s.cancel();
    expect(s.isCurrent(b)).toBe(false);
  });
});
