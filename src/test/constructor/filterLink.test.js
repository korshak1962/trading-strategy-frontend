// Stage 4c-2b LINK / COPY of a screener filter (screener logs/agents/architect_constructor_stage4c2b_v1.md
// §1 / §2 / §4.2, designer_constructor_stage4c2b_v1.md §2-§4, owner decisions 2026-11-28): the
// /filter-conditions API and normalizer, the filterLinks round trip, the dialog's pure parts, the
// linked group (status badges, Update into the draft, convert to copy, remove) and the display text.
// Fixtures in ../fixtures/filter_link follow the backend DTOs (screener-dev 1cf1d29 / 42edd63): the
// canonical snapshot of display_labels.json `filter-link-group`, labels / warnings / messages from
// pins/stage4c2/filter_link_validation.txt. F5: the snapshot round trip (no FILTER_LINK_SNAPSHOT on Save).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FILTER_MODE, FILTER_LINK_STATUS, filterConditions, filterConditionsRequestOf, normalizeFilterConditions,
  fromConstructedDTO, toConstructedRequest, toRuleRequest, fromRuleDTO, normalizeFilterLinkStatus,
} from '../../api/constructedApi';
import {
  definitionSignature, validateDraft, constructedErrorHint, REASON_ADVICE, FILTER_LINK_HINTS, runTfsOf, runTfsHint,
  linkedRunTfProblem, runTfError,
} from '../../components/strategyConstructor/constructedFormat';
import {
  appendNote, applyFilterImport, applyLinkUpdate, conditionCounterText, convertLinkToCopy, dialogRows, filterLinkErrors,
  filterOptionText, groupErrorOpen, isLinkBlocked, linkBadgeOf, linkGroupsOf, linkStatusOf, narrowedRunTfsText, NOTE_MAX,
  ownConditionIndexes, removeLink, roomLine, snapshotDiff, splitFilterWarnings, targetOptions, tooManyConditionsText,
  updateRoomProblem, worksOnText, filterReachable, linkHeaderInfo, filterUpdatePillTitle,
} from '../../components/strategyConstructor/filterLinkFormat';
import {
  displayOpts, EDITOR_MODE, ruleText, ruleBodyText, ruleConditionText, linkedFilterName, runMode, ruleCommentText,
  linkedPassedText, linkedSuffixText,
} from '../../utils/displayLabels';
import { locateRuleProblem, effectiveIds } from '../../utils/problemPath';

const fx = (name) => JSON.parse(readFileSync(new URL(`../fixtures/filter_link/${name}`, import.meta.url), 'utf8'));
const LINK = normalizeFilterConditions(fx('link_2v2.json'));
const COPY = normalizeFilterConditions(fx('copy_touches.json'));
const COPY_Y = normalizeFilterConditions(fx('copy_yield.json'));
const SHARED = JSON.parse(readFileSync(new URL('../fixtures/display_labels/display_labels.json', import.meta.url), 'utf8'));

/** JSON without null fields (the backend reads an absent field and a null one alike, then canonicalizes). */
const noNulls = (v) => {
  if (Array.isArray(v)) return v.map(noNulls);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, noNulls(x)]));
  }
  return v;
};
const STRATEGY = fromConstructedDTO(fx('strategy_linked.json'));

const compare = (id) => ({
  id, links: {},
  condition: { type: 'COMPARE', left: { kind: 'CLOSE', tf: 'RUN', offset: 0 }, op: 'GT', right: { kind: 'SMA', n: 50, tf: 'RUN', offset: 0 }, tolerancePct: 0 },
});
const ownRule = (id, n) => ({ id, signalType: 'LongOpen', note: '', conditions: Array.from({ length: n }, (_, i) => compare(i + 1)) });
const draftOf = (rules) => ({ id: null, name: 'x', note: '', rules, axes: [], constraints: [] });

describe('POST /filter-conditions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('builds the request: version only when given, mode LINK by default', () => {
    expect(filterConditionsRequestOf({ filterId: '2' })).toEqual({ filterId: 2, mode: 'LINK' });
    expect(filterConditionsRequestOf({ filterId: 2, version: 3, mode: 'COPY' })).toEqual({ filterId: 2, version: 3, mode: 'COPY' });
    expect(filterConditionsRequestOf({ filterId: 2, version: 0, mode: 'x' })).toEqual({ filterId: 2, mode: 'LINK' });
  });

  it('POSTs and normalizes', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(fx('link_2v2.json')), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const d = await filterConditions({ filterId: 2 });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/strategy/constructed/filter-conditions');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ filterId: 2, mode: 'LINK' });
    expect(d.conditions).toHaveLength(5);
  });

  it('a refused LINK carries the reason (Switch to Copy)', async () => {
    const message = 'The filter «Steep channels» v1 can\'t be linked: it limits the channel\'s annual yield (between 10 % and 50 %), which strategies don\'t have. Copy the filter instead: the limit becomes the condition “day current channel: slope (% per year) is between 10 and 50”.';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: 'INVALID_CONSTRUCTED_STRATEGY', code: 'INVALID_CONSTRUCTED_STRATEGY', message,
      path: 'filter.detectorParams.minAnnualYieldPct', reason: 'FILTER_LINK_YIELD_LIMIT',
    }), { status: 400 })));
    const err = await filterConditions({ filterId: 7 }).catch((e) => e);
    expect(err).toMatchObject({ status: 400, reason: 'FILTER_LINK_YIELD_LIMIT', message });
    expect(isLinkBlocked(err)).toBe(true);
    expect(isLinkBlocked({ status: 400, reason: 'FILTER_LINK_SOURCE' })).toBe(false);
    expect(isLinkBlocked({ status: 409, reason: 'CHANNEL_METRIC_B' })).toBe(false);
  });

  it('404 / 409 are thrown with their codes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'FILTER_NOT_FOUND', code: 'FILTER_NOT_FOUND', message: 'x' }), { status: 404 })));
    await expect(filterConditions({ filterId: 99 })).rejects.toMatchObject({ status: 404 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'FILTER_VERSION_UNREADABLE', code: 'FILTER_VERSION_UNREADABLE', message: 'x' }), { status: 409 })));
    await expect(filterConditions({ filterId: 2 })).rejects.toMatchObject({ status: 409, code: 'FILTER_VERSION_UNREADABLE' });
  });
});

describe('normalizeFilterConditions', () => {
  it('LINK: the snapshot rows carry fromFilter, new ids, no axis links; the link entry', () => {
    expect(LINK.mode).toBe('LINK');
    expect(LINK.link).toEqual({ filterId: 2, version: 2, name: 'Rising channel, lower quarter' });
    expect(LINK.conditions.every((c) => c.fromFilter === 2 && c.id === null && Object.keys(c.links).length === 0)).toBe(true);
    expect(LINK.conditions[0].condition.channel).toEqual({ coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0 });
    expect(LINK.runTimeFrames).toEqual(['DAY']);
    expect(LINK.warningItems[0].code).toBe('FILTER_CHANNEL_SEMANTICS_B');
    expect(LINK.skipped).toEqual([]);
  });

  it('COPY: plain rows, skipped / converted / note, no link', () => {
    expect(COPY.link).toBeNull();
    expect(COPY.conditions.every((c) => c.fromFilter === undefined)).toBe(true);
    expect(COPY.skipped).toEqual([{ index: 1, label: 'day current channel: touches of the lower line is at least 2', reason: 'CHANNEL_METRIC_B' }]);
    expect(COPY.converted).toEqual([]);
    expect(COPY_Y.converted.map((c) => [c.from, c.value, c.index])).toEqual([
      ['detectorParams.minAnnualYieldPct', 0.1, 5], ['detectorParams.maxAnnualYieldPct', 0.5, 5]]);
    expect(COPY_Y.conditions[5].condition).toMatchObject({ metric: 'SLOPE_PCT_YEAR', min: 10, max: 50 });
    expect(COPY.noteSuggestion).toBe('copied from filter «Steep channels» v1');
    expect(COPY.filter.active).toBe(false);
  });

  it('COPY strips a stray fromFilter; LINK without a link entry builds it from the filter', () => {
    const c = normalizeFilterConditions({ mode: 'COPY', filter: { id: 2, version: 2, name: 'F' }, conditions: [{ fromFilter: 2, condition: compare(1).condition }] });
    expect(c.conditions[0].fromFilter).toBeUndefined();
    const l = normalizeFilterConditions({ mode: 'LINK', filter: { id: 2, version: 2, name: 'F' }, conditions: [{ condition: compare(1).condition }] });
    expect(l.link).toEqual({ filterId: 2, version: 2, name: 'F' });
    expect(l.conditions[0].fromFilter).toBe(2);
    expect(normalizeFilterConditions(null)).toBeNull();
  });
});

describe('filterLinks round trip and the strategy DTO', () => {
  it('fromConstructedDTO keeps filterLinks / fromFilter and the status', () => {
    const r1 = STRATEGY.rules[0];
    expect(r1.filterLinks).toEqual([{ filterId: 2, version: 2, name: 'Rising channel, lower quarter' }]);
    expect(r1.conditions.filter((c) => c.fromFilter === 2)).toHaveLength(5);
    expect(r1.conditions[5].fromFilter).toBeUndefined();
    expect(STRATEGY.filterLinkStatus.map((s) => [s.ruleId, s.filterId, s.status])).toEqual([[1, 2, 'NEWER'], [2, 9, 'DELETED'], [3, 11, 'FILTER_MISSING']]);
    // FILTER_MISSING: the backend leaves current* / flags out
    expect(STRATEGY.filterLinkStatus[2]).toMatchObject({ currentVersion: null, active: true, deleted: false });
  });

  it('toConstructedRequest writes them back (own conditions without fromFilter)', () => {
    const req = toConstructedRequest(STRATEGY, STRATEGY);
    const wire = fx('strategy_linked.json');
    expect(req.rules[0].filterLinks).toEqual(wire.rules[0].filterLinks);
    expect(req.rules[0].conditions.map((c) => c.fromFilter ?? null)).toEqual([2, 2, 2, 2, 2, null]);
    expect(req.rules[0].conditions[5]).not.toHaveProperty('fromFilter');
    expect(req.rules[0].conditions.slice(0, 5).every((c) => !c.links)).toBe(true);
  });

  it('a rule without links stays byte-identical on the wire (no filterLinks key)', () => {
    const r = fromRuleDTO({ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition: compare(1).condition }] });
    expect(r).not.toHaveProperty('filterLinks');
    const w = toRuleRequest(r);
    expect(w).not.toHaveProperty('filterLinks');
    expect(w.conditions[0]).not.toHaveProperty('fromFilter');
  });

  it('a linked condition never sends axis links (Q-C8)', () => {
    const r = { ...ownRule(1, 0), filterLinks: [{ filterId: 2, version: 2, name: 'F' }],
      conditions: [{ ...compare(1), fromFilter: 2, links: { tolerancePct: [{ sign: 1, axis: '$Gap' }] } }] };
    expect(toRuleRequest(r, [{ name: '$Gap', kind: 'TOLERANCE', value: 1 }]).conditions[0].links).toBeUndefined();
  });

  it('the signature sees a link change (convert to copy makes the draft dirty)', () => {
    const before = definitionSignature(STRATEGY);
    const conv = { ...STRATEGY, rules: STRATEGY.rules.map((r, i) => (i === 0 ? convertLinkToCopy(r, 2) : r)) };
    expect(definitionSignature(conv)).not.toBe(before);
    // and a draft with no links has the same signature as before 4c-2b (no `l`, 3-item rows)
    expect(definitionSignature(draftOf([ownRule(1, 1)]))).not.toMatch(/"l":/);
  });

  it('status normalizer: unknown status → null, unknown id → dropped', () => {
    expect(normalizeFilterLinkStatus({ rule: 'R3', filterId: 2, status: 'WHAT' }).status).toBeNull();
    expect(normalizeFilterLinkStatus({ rule: 'R3', filterId: null })).toBeNull();
    expect(Object.keys(FILTER_LINK_STATUS)).toHaveLength(6);
  });
});

describe('import dialog parts', () => {
  it('rows: Link = all used; Copy = used + added (yield) with the touch row skipped at its place', () => {
    expect(dialogRows(LINK).map((r) => r.kind)).toEqual(['used', 'used', 'used', 'used', 'used']);
    const copy = dialogRows(COPY);
    expect(copy.map((r) => r.kind)).toEqual(['used', 'skipped', 'used', 'used', 'used', 'used']);
    expect(copy[1].label).toMatch(/touches of the lower line/);
    expect(dialogRows(COPY_Y).map((r) => r.kind)).toEqual(['used', 'used', 'used', 'used', 'used', 'added']);
  });

  it('a refused Link shows Copy\'s rows with the refusing ones blocked', () => {
    expect(dialogRows(COPY, { blocked: true }).map((r) => r.kind)).toEqual(['used', 'blocked', 'used', 'used', 'used', 'used']);
    expect(dialogRows(COPY_Y, { blocked: true }).map((r) => r.kind).at(-1)).toBe('blocked');
  });

  it('a missing display label falls back to textOf', () => {
    const d = { ...LINK, displayLabels: [] };
    expect(dialogRows(d, { textOf: () => 'fallback' })[0].label).toBe('fallback');
  });

  it('filter options: name · version · count; off / unreadable', () => {
    expect(filterOptionText({ id: 2, name: 'F', version: 2, conditions: [1, 2, 3, 4, 5], active: true })).toBe('F · v2 · 5 conditions');
    expect(filterOptionText({ id: 3, name: 'G', version: 1, conditions: [1], active: false })).toBe('G · v1 · 1 condition (off in the Screener)');
    expect(filterOptionText({ id: 4, name: 'U', unreadable: 'newer', conditions: [] })).toMatch(/not readable by this server$/);
  });

  it('targets: a full rule and (Link) a rule already linking the filter are disabled', () => {
    const rules = [ownRule(1, 6), { ...ownRule(2, 0), filterLinks: [{ filterId: 2, version: 2, name: 'F' }], conditions: [{ ...compare(1), fromFilter: 2 }] }, ownRule(3, 2)];
    const link = targetOptions(rules, { mode: FILTER_MODE.LINK, filterId: 2, needed: 5, maxConditions: 10 });
    expect(link.map((o) => o.disabled)).toEqual([false, true, true, false]);
    expect(link[1].label).toBe('rule R1 · LongOpen — full (6 of 10, the filter needs 5)');
    expect(link[2].label).toMatch(/already linked to this filter/);
    const copy = targetOptions(rules, { mode: FILTER_MODE.COPY, filterId: 2, needed: 5, maxConditions: 10 });
    expect(copy[2].disabled).toBe(false); // a copy may go beside a link of the same filter
  });

  it('room (A29): 6 own + 5 → 11 of 10, red with the advice', () => {
    const r = roomLine(ownRule(1, 6), 5, { mode: FILTER_MODE.LINK, maxConditions: 10 });
    expect(r.over).toBe(true);
    expect(r.text).toBe('R1 has 6 conditions · 6 + 5 = 11 of 10');
    expect(r.advice).toMatch(/R1 can take 4 more/);
    const linked = { ...ownRule(2, 4), filterLinks: [{ filterId: 3, version: 1, name: 'G' }] };
    linked.conditions = [{ ...compare(9), fromFilter: 3 }, { ...compare(10), fromFilter: 3 }, ...linked.conditions];
    expect(roomLine(linked, 5, { maxConditions: 10 }).text).toBe('R2 has 6 conditions (4 own + 2 from linked filters) · 6 + 5 = 11 of 10');
    expect(roomLine(null, 5, { mode: FILTER_MODE.LINK }).text).toBe('5 of 10 conditions used by the filter · 5 left for the rule\'s own');
  });

  it('works on / narrowed run TFs', () => {
    expect(worksOnText(['DAY'])).toBe('DAY only');
    expect(worksOnText(['DAY', 'WEEK'])).toBe('DAY or WEEK');
    expect(narrowedRunTfsText(['DAY', 'WEEK'], ['DAY'])).toBe('This strategy runs on DAY or WEEK now; with this filter it will run on DAY only.');
    expect(narrowedRunTfsText(['DAY'], ['DAY', 'WEEK'])).toBeNull();
    expect(narrowedRunTfsText(['HOUR'], ['DAY'])).toMatch(/no timeframe would be left/);
  });

  it('warnings: semantics B / inactive are info, the rest amber', () => {
    const { info, warn } = splitFilterWarnings([...LINK.warningItems, ...COPY_Y.warningItems, ...COPY.warningItems,
      { code: 'FILTER_LINK_OLD_VERSION' }, { code: 'FILTER_LINK_INACTIVE' }, { code: 'FILTER_YIELD_LIMIT_INERT' }]);
    expect(info.map((w) => w.code)).toEqual(['FILTER_CHANNEL_SEMANTICS_B', 'FILTER_CHANNEL_SEMANTICS_B', 'FILTER_CHANNEL_SEMANTICS_B', 'FILTER_LINK_INACTIVE']);
    expect(warn.map((w) => w.code)).toEqual(['FILTER_COPY_YIELD_AS_SLOPE', 'FILTER_COPY_TOUCHES_SKIPPED', 'FILTER_LINK_OLD_VERSION', 'FILTER_YIELD_LIMIT_INERT']);
    expect(LINK.warnings[0]).toMatch(/^FILTER_CHANNEL_SEMANTICS_B: /);
    expect(LINK.warningItems[0].message).toMatch(/^In a strategy the filter's channel conditions/);
  });
});

describe('applyFilterImport (into the draft; Save writes)', () => {
  it('LINK into a new rule: the snapshot + the link entry, no note', () => {
    const { draft, ruleIndex, message, tone } = applyFilterImport(draftOf([]), { ruleIndex: null, signalType: 'LongOpen' }, LINK);
    const r = draft.rules[0];
    expect(ruleIndex).toBe(0);
    expect(r.filterLinks).toEqual([LINK.link]);
    expect(r.conditions).toHaveLength(5);
    expect(r.note).toBe('');
    expect(message).toBe('Linked «Rising channel, lower quarter» v2 (5 conditions) into a new rule. Save to keep it.');
    expect(tone).toBe('ok');
  });

  it('LINK into an existing rule: after its linked groups, before its own conditions', () => {
    const base = { ...ownRule(1, 2), filterLinks: [{ filterId: 3, version: 1, name: 'G' }] };
    base.conditions = [{ ...compare(5), fromFilter: 3 }, ...base.conditions];
    const { draft } = applyFilterImport(draftOf([base]), { ruleIndex: 0 }, LINK);
    const r = draft.rules[0];
    expect(r.conditions.map((c) => c.fromFilter ?? null)).toEqual([3, 2, 2, 2, 2, 2, null, null]);
    expect(r.filterLinks.map((l) => l.filterId)).toEqual([3, 2]);
    expect(filterLinkErrors(r)).toEqual([]);
  });

  it('COPY: note on a new rule and appended on an existing one; amber with conversions / skipped', () => {
    const fresh = applyFilterImport(draftOf([]), { ruleIndex: null, signalType: 'LongClose' }, { ...COPY, converted: COPY_Y.converted });
    expect(fresh.draft.rules[0].note).toBe('copied from filter «Steep channels» v1');
    expect(fresh.draft.rules[0].signalType).toBe('LongClose');
    expect(fresh.draft.rules[0]).not.toHaveProperty('filterLinks');
    expect(fresh.tone).toBe('warn');
    expect(fresh.message).toMatch(/^Copied 5 conditions from «Steep channels» v1 into a new rule\. The yield limit became “day current channel: slope/);
    expect(fresh.message).toMatch(/1 touch condition skipped\.$/);
    const existing = applyFilterImport(draftOf([{ ...ownRule(4, 1), note: 'my note' }]), { ruleIndex: 0 }, COPY);
    expect(existing.draft.rules[0].note).toBe('my note · copied from filter «Steep channels» v1');
    expect(existing.draft.rules[0].conditions).toHaveLength(6);
    expect(existing.message).toMatch(/into R4\./);
  });

  it('appendNote: never replaces, no duplicate, cut to 200', () => {
    expect(appendNote('', 'a')).toBe('a');
    expect(appendNote('x · a', 'a')).toBe('x · a');
    expect(appendNote('x'.repeat(199), 'copied')).toHaveLength(NOTE_MAX);
  });
});

describe('the linked group', () => {
  const r1 = STRATEGY.rules[0];
  const r2 = STRATEGY.rules[1];

  it('groups and own indexes; the counter', () => {
    expect(linkGroupsOf(r1)).toEqual([{ link: r1.filterLinks[0], linkIndex: 0, condIndexes: [0, 1, 2, 3, 4] }]);
    expect(ownConditionIndexes(r1)).toEqual([5]);
    expect(conditionCounterText(r1, 10)).toBe('6 of 10 (5 from the filter)');
    expect(conditionCounterText(r2, 10)).toBe('1 of 10 (1 from the filter, none of its own)');
    expect(conditionCounterText(ownRule(1, 3), 10)).toBe('3 of 10');
  });

  it('badges by status (one at a time); Update only when NEWER', () => {
    const s1 = linkStatusOf(r1, r1.filterLinks[0], STRATEGY.filterLinkStatus);
    expect(linkBadgeOf(s1, r1.filterLinks[0])).toMatchObject({ text: 'v3 available · Update', canUpdate: true, style: 'update' });
    const s2 = linkStatusOf(r2, r2.filterLinks[0], STRATEGY.filterLinkStatus);
    expect(linkBadgeOf(s2, r2.filterLinks[0])).toMatchObject({ text: 'filter deleted', canUpdate: false, style: 'gray' });
    expect(filterReachable(s2)).toBe(false);
    const st = (status) => ({ ...s1, status });
    expect(linkBadgeOf(st('NEWER_UNREADABLE'), r1.filterLinks[0])).toMatchObject({ text: 'v3 can\'t be read here', canUpdate: false });
    expect(linkBadgeOf(st('VERSION_MISSING'), r1.filterLinks[0]).text).toBe('version not found');
    expect(linkBadgeOf(st('FILTER_MISSING'), r1.filterLinks[0]).text).toBe('filter not found');
    expect(linkBadgeOf(st('CURRENT'), r1.filterLinks[0])).toBeNull();
    expect(linkBadgeOf(null, r1.filterLinks[0])).toBeNull(); // an older backend / unsaved rule
    expect(linkStatusOf({ ...r1, id: null }, r1.filterLinks[0], STRATEGY.filterLinkStatus)).toBeNull();
    expect(linkHeaderInfo(r1.filterLinks[0], { ...s1, active: false })).toMatch(/switched off in the Screener/);
  });

  it('Update (draft only): the group replaced in place with new ids, the entry on v3, the badge gone', () => {
    const v3 = normalizeFilterConditions({
      ...fx('link_2v2.json'),
      filter: { id: 2, name: 'Rising channel, lower quarter', version: 3, currentVersion: 3 },
      link: { filterId: 2, version: 3, name: 'Rising channel, lower quarter' },
      conditions: fx('link_2v2.json').conditions.slice(0, 4),
    });
    const next = applyLinkUpdate(r1, 2, v3);
    expect(next.filterLinks).toEqual([{ filterId: 2, version: 3, name: 'Rising channel, lower quarter' }]);
    expect(next.conditions.map((c) => [c.id, c.fromFilter ?? null])).toEqual([[null, 2], [null, 2], [null, 2], [null, 2], [6, null]]);
    const s = linkStatusOf(next, next.filterLinks[0], STRATEGY.filterLinkStatus);
    expect(s.status).toBe('CURRENT');
    expect(linkBadgeOf(s, next.filterLinks[0])).toBeNull();
    // the PUT body of the next Save carries the v3 snapshot
    const body = toConstructedRequest({ ...STRATEGY, rules: [next, r2] }, STRATEGY);
    expect(body.rules[0].filterLinks[0].version).toBe(3);
    expect(body.rules[0].conditions.filter((c) => c.fromFilter === 2)).toHaveLength(4);
  });

  it('Update room: v3 with 7 conditions and 4 others → 11 of 10', () => {
    const rule = { ...ownRule(1, 4), filterLinks: [{ filterId: 2, version: 2, name: 'F' }] };
    rule.conditions = [{ ...compare(8), fromFilter: 2 }, ...rule.conditions];
    const v3 = { filter: { version: 3 }, conditions: Array.from({ length: 7 }, () => ({})) };
    expect(updateRoomProblem(rule, 2, v3, 10)).toBe('v3 has 7 conditions; with R1\'s 4 others that is 11 of 10. Remove an own condition first.');
    expect(updateRoomProblem(rule, 2, { filter: { version: 3 }, conditions: [{}] }, 10)).toBeNull();
  });

  it('snapshot diff: same / changed / added / removed', () => {
    const t = (c) => `${c.metric || c.type}:${c.min ?? ''}`;
    const a = [{ type: 'CHANNEL_METRIC', metric: 'POSITION', level: 0, tf: 'DAY', min: -0.1 }, { type: 'COMPARE', min: 1 }];
    const b = [{ type: 'CHANNEL_METRIC', metric: 'POSITION', level: 0, tf: 'DAY', min: -0.2 }, { type: 'COMPARE', min: 1 }, { type: 'COMPARE', min: 2 }];
    expect(snapshotDiff(a, b, t).map((d) => d.kind)).toEqual(['changed', 'same', 'added']);
    expect(snapshotDiff(b, [{ type: 'COMPARE' }], t).map((d) => d.kind)).toEqual(['removed', 'added', 'removed', 'removed']);
  });

  it('Turn into editable conditions: same conditions and ids, no markers, the note', () => {
    const c = convertLinkToCopy(r1, 2);
    expect(c).not.toHaveProperty('filterLinks');
    expect(c.conditions.map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(c.conditions.every((x) => x.fromFilter === undefined)).toBe(true);
    expect(c.note).toBe('copied from filter «Rising channel, lower quarter» v2');
    expect(c.conditions[0].condition).toEqual(r1.conditions[0].condition);
  });

  it('Remove link: its conditions go, own stay', () => {
    const r = removeLink(r1, 2);
    expect(r).not.toHaveProperty('filterLinks');
    expect(r.conditions.map((x) => x.id)).toEqual([6]);
  });

  it('auto-expand (D-L5): an error path inside the group opens it', () => {
    const g = linkGroupsOf(r1)[0];
    expect(groupErrorOpen(g, { condIndex: 2, rest: '' })).toBe(true);
    expect(groupErrorOpen(g, { condIndex: 5, rest: '' })).toBe(false);
    expect(groupErrorOpen(g, { condIndex: null, rest: 'filterLinks[0]' })).toBe(true);
    expect(groupErrorOpen(g, { condIndex: null, rest: 'filterLinks[1]' })).toBe(false);
    expect(groupErrorOpen(g, null, [[], ['bad']])).toBe(true);
    expect(groupErrorOpen(g, null, [])).toBe(false);
  });

  it('list pill title', () => {
    expect(filterUpdatePillTitle(1)).toMatch(/^A linked filter has a newer version/);
    expect(filterUpdatePillTitle(2)).toMatch(/^2 linked filters have/);
  });
});

describe('client validation of links (mirror of architect §1.2)', () => {
  const link = { filterId: 2, version: 2, name: 'Rising channel, lower quarter' };

  it('the 10-condition message counts the linked ones (A29: 6 + 5 = 11)', () => {
    const rule = { ...ownRule(1, 6), filterLinks: [link] };
    rule.conditions = [...LINK.conditions.map((c, i) => ({ ...c, id: 10 + i })), ...rule.conditions];
    // = the backend's LIMITS message (pins/stage4c2/filter_link_validation.txt "A29", "two links")
    expect(tooManyConditionsText(rule, 10)).toBe('A rule has at most 10 conditions: R1 has 6 of its own and 5 from filter «Rising channel, lower quarter» v2 = 11. Remove an own condition or put the filter in a new rule.');
    const two = { ...ownRule(1, 1), filterLinks: [link, { filterId: 3, version: 2, name: 'Rising channel, lower quarter week' }] };
    two.conditions = [...LINK.conditions.map((c, i) => ({ ...c, id: 10 + i })),
      ...LINK.conditions.map((c, i) => ({ ...c, id: 20 + i, fromFilter: 3 })), ...two.conditions];
    expect(tooManyConditionsText(two, 10)).toBe('A rule has at most 10 conditions: R1 has 1 of its own, 5 from filter «Rising channel, lower quarter» v2 and 5 from filter «Rising channel, lower quarter week» v2 = 11. Remove an own condition or put the filter in a new rule.');
    const v = validateDraft(draftOf([rule]), { maxConditions: 10 });
    expect(v.ok).toBe(false);
    expect(v.rules[0].general).toContain(tooManyConditionsText(rule, 10));
  });

  it('duplicates, an unknown link, an empty link and a split group are errors', () => {
    const dup = { ...ownRule(1, 0), filterLinks: [link, link], conditions: [{ ...compare(1), fromFilter: 2 }] };
    expect(filterLinkErrors(dup)[0]).toMatch(/already linked in this rule/);
    expect(filterLinkErrors({ ...ownRule(1, 0), conditions: [{ ...compare(1), fromFilter: 5 }] })[0]).toMatch(/does not link/);
    expect(filterLinkErrors({ ...ownRule(1, 1), filterLinks: [link] })[0]).toMatch(/has no conditions in this rule/);
    const split = { ...ownRule(1, 0), filterLinks: [link], conditions: [{ ...compare(1), fromFilter: 2 }, compare(2), { ...compare(3), fromFilter: 2 }] };
    expect(filterLinkErrors(split)).toEqual(['The conditions of filter «Rising channel, lower quarter» v2 must stay together.']);
  });

  it('a well-formed linked draft validates (the conditions themselves are checked as usual)', () => {
    const { draft } = applyFilterImport(draftOf([]), { ruleIndex: null, signalType: 'LongOpen' }, LINK);
    expect(validateDraft(draft, { maxConditions: 10 }).ok).toBe(true);
    expect(runTfsOf(draft.rules)).toEqual(['DAY']);
    expect(runTfsHint(['DAY'], draft.rules)).toBe('(rule (new)\'s linked filter «Rising channel, lower quarter» uses fixed timeframes)');
  });
});

describe('reason hints and display texts', () => {
  it('every FILTER_* reason is known; the advice ones give their hint', () => {
    ['FILTER_LINK_INVALID', 'FILTER_LINK_DUPLICATE', 'FILTER_LINK_AXIS', 'FILTER_LINK_SNAPSHOT', 'FILTER_LINK_YIELD_LIMIT', 'FILTER_LINK_SOURCE']
      .forEach((r) => expect(Object.prototype.hasOwnProperty.call(REASON_ADVICE, r)).toBe(true));
    expect(constructedErrorHint('x', 'FILTER_LINK_SNAPSHOT')).toBe(FILTER_LINK_HINTS.snapshot);
    expect(constructedErrorHint('x', 'FILTER_LINK_AXIS')).toBe(FILTER_LINK_HINTS.axis);
    expect(constructedErrorHint('x', 'FILTER_LINK_DUPLICATE')).toBeNull();
  });

  it('the rule text reads a linked group as one clause, in full (owner Q3)', () => {
    const r1 = STRATEGY.rules[0];
    const opts = displayOpts(STRATEGY.rules, [], EDITOR_MODE);
    const inner = r1.conditions.slice(0, 5).map((rc) => ruleConditionText(rc, [], opts, false)).join(' and ');
    const own = ruleConditionText(r1.conditions[5], [], opts, false);
    expect(linkedFilterName(r1.filterLinks[0])).toBe('filter «Rising channel, lower quarter» v2');
    expect(ruleBodyText(r1, [], opts)).toBe(`filter «Rising channel, lower quarter» v2 (${inner}) and ${own}`);
    expect(ruleText(r1, [], opts)).toBe(`R1 Buy: filter «Rising channel, lower quarter» v2 (${inner}) and ${own}`);
  });

  it('backend-only twins of the shared fixture: the collapsed display comment, the next-bar suffix', () => {
    const cases = SHARED.cases.filter((c) => String(c.id).startsWith('filter-link'));
    expect(cases.map((c) => c.id)).toEqual(['filter-link-group', 'filter-link-two-and-own', 'filter-link-only']);
    let checked = 0;
    cases.forEach((c) => {
      const d = fromConstructedDTO({ id: 1, name: c.id, version: 1, ...c.definition });
      (c.backendOnly?.comments || []).filter((x) => !x.notes.length && !x.also.length).forEach((x) => {
        const opts = displayOpts(d.rules, d.axes, runMode(x.runTf));
        expect(ruleCommentText(d.rules[x.rule - 1], d.axes, opts)).toBe(x.expect);
        checked += 1;
      });
    });
    expect(checked).toBeGreaterThan(0);
    expect(linkedPassedText({ name: 'X', version: 2 })).toBe('filter «X» v2 passed');
    expect(linkedSuffixText(STRATEGY.rules[0], 0)).toBe(' (filter «Rising channel, lower quarter» v2)');
    expect(linkedSuffixText(STRATEGY.rules[0], 5)).toBe('');
  });

  it('a rule without links reads exactly as before', () => {
    const rule = ownRule(1, 2);
    const opts = displayOpts([rule], [], EDITOR_MODE);
    const t = (i) => ruleConditionText(rule.conditions[i], [], opts, i === 0);
    expect(ruleBodyText(rule, [], opts)).toBe(`${t(0)} and ${t(1)}`);
  });
});

describe('F5: the backend snapshot survives the editor unchanged (Save passes verify, architect §4.4)', () => {
  // verify compares ScreenDtos.json of the canonical saved group with FilterSnapshots.linkConditions:
  // the editor must send every field back (nulls aside, the backend reads them alike).
  const linkedRules = () => {
    const out = [];
    SHARED.cases.filter((c) => c.definition).forEach((c) => (c.definition.rules || []).forEach((r) => {
      if ((r.conditions || []).some((x) => x.fromFilter != null)) out.push([c.id, r]);
    }));
    out.push(['strategy_linked', ...fx('strategy_linked.json').rules.slice(0, 1)]);
    return out;
  };

  it('every linked condition of the shared fixture round-trips field for field', () => {
    const rules = linkedRules();
    expect(rules.length).toBeGreaterThanOrEqual(4);
    let n = 0;
    rules.forEach(([id, wire]) => {
      const back = toRuleRequest(fromRuleDTO(wire), []);
      wire.conditions.forEach((c, i) => {
        // the strategy's own comparison without a tolerance is sent with 0, the same condition (a linked one is verified)
        const own = c.fromFilter == null && c.condition.type === 'COMPARE' ? { tolerancePct: 0 } : {};
        expect(noNulls(back.conditions[i].condition), `${id} C${i + 1}`).toEqual({ ...own, ...noNulls(c.condition) });
        expect(back.conditions[i].fromFilter ?? null).toBe(c.fromFilter ?? null);
        if (c.fromFilter != null) n += 1;
      });
      expect(back.filterLinks).toEqual(wire.filterLinks);
    });
    expect(n).toBeGreaterThanOrEqual(14);
  });

  it('the endpoint answer (LINK and COPY) goes into the draft and out on Save unchanged', () => {
    [fx('link_2v2.json'), fx('copy_yield.json'), fx('copy_touches.json')].forEach((body) => {
      const dto = normalizeFilterConditions(body);
      const { draft } = applyFilterImport(draftOf([]), { ruleIndex: null, signalType: 'LongOpen' }, dto);
      const sent = toConstructedRequest(draft).rules[0];
      expect(sent.conditions.map((c) => noNulls(c.condition))).toEqual(body.conditions.map((c) => noNulls(c.condition)));
      expect(sent.conditions.every((c) => c.id === null)).toBe(true);
      if (body.mode === 'LINK') {
        expect(sent.filterLinks).toEqual([body.link]);
        expect(sent.conditions.every((c) => c.fromFilter === 2 && !c.links)).toBe(true);
      } else {
        expect(sent).not.toHaveProperty('filterLinks');
        expect(sent.conditions.some((c) => 'fromFilter' in c)).toBe(false);
      }
    });
  });

  it('an unchanged stored linked strategy is not dirty after loading', () => {
    const wire = fx('strategy_linked.json');
    const back = fromConstructedDTO({ ...wire, rules: toConstructedRequest(STRATEGY, STRATEGY).rules });
    expect(definitionSignature(back)).toBe(definitionSignature(STRATEGY));
  });
});

describe('F5: backend error paths open the linked group', () => {
  const r1 = STRATEGY.rules[0];
  const g = linkGroupsOf(r1)[0];

  it('R1.C<id> of a linked condition (run TF / snapshot errors) → that condition, the group opens', () => {
    // pins: "A22 #2 v2 on WEEK" → 400 CONSTRUCTED_TIMEFRAME R1.C1 TF_NOT_ALLOWED; HOUR / MIN5 / MONTH → CHANNEL_RUN_TF
    const p = locateRuleProblem('R1.C1', STRATEGY.rules, STRATEGY);
    expect(p).toEqual({ ruleIndex: 0, condIndex: 0, rest: '' });
    expect(groupErrorOpen(g, p)).toBe(true);
    const split = locateRuleProblem('R1.C4', STRATEGY.rules, STRATEGY); // "split group" pin path
    expect(groupErrorOpen(g, split)).toBe(true);
    expect(groupErrorOpen(g, locateRuleProblem('R1.C6', STRATEGY.rules, STRATEGY))).toBe(false); // own
  });

  it('R1.filterLinks[j] (DUPLICATE / INVALID / SNAPSHOT) → the rule, the group j opens', () => {
    const p = locateRuleProblem('R1.filterLinks[0]', STRATEGY.rules, STRATEGY);
    expect(p).toEqual({ ruleIndex: 0, condIndex: null, rest: 'filterLinks[0]' });
    expect(groupErrorOpen(g, p)).toBe(true);
  });

  it('the run-TF reasons of a linked filter have their hints; CHANNEL_RUN_TF too', () => {
    expect(constructedErrorHint('x', 'CHANNEL_RUN_TF')).toBe(REASON_ADVICE.CHANNEL_RUN_TF);
    expect(Object.prototype.hasOwnProperty.call(REASON_ADVICE, 'TF_NOT_ALLOWED')).toBe(true);
  });
});

describe('F6: tester findings', () => {
  const linkedDraft = () => applyFilterImport(draftOf([]), { ruleIndex: null, signalType: 'LongOpen' }, LINK).draft;

  it('the WEEK precheck names the linked filter condition as the backend does (pin A22 WEEK)', () => {
    const d = linkedDraft();
    const p = linkedRunTfProblem(d.rules, 'WEEK');
    expect(p).toMatchObject({ ruleIndex: 0, condIndex: 0, reason: 'TF_NOT_ALLOWED' });
    expect(p.text).toBe('Rule (new) (Buy), condition 1 of filter «Rising channel, lower quarter» v2: the condition reads day values, which are finer than the week bars of this run. Use week or “Run TF” values. Condition: “day current channel: width (% of price) is between 10 and 100”.');
    expect(runTfError(d.rules, 'WEEK')).toBe(p.text);
    expect(runTfError(d.rules, 'DAY')).toBeNull();
  });

  it('HOUR / MIN5 / MONTH: the channel run-TF text of the backend (pin A22 HOUR)', () => {
    const d = { ...STRATEGY, rules: [STRATEGY.rules[0]] };
    const p = linkedRunTfProblem(d.rules, 'HOUR');
    expect(p.reason).toBe('CHANNEL_RUN_TF');
    expect(p.text).toBe('Rule R1 (Buy), condition 1 of filter «Rising channel, lower quarter» v2: channel conditions run on Day or Week only, not on Hour. Run on Day or Week. Condition: “day current channel: width (% of price) is between 10 and 100”.');
    expect(linkedRunTfProblem(d.rules, 'MONTH').text).toMatch(/not on Month\./);
  });

  it('the precheck gives the editor a path into the group (it opens)', () => {
    const d = linkedDraft();
    const p = linkedRunTfProblem(d.rules, 'WEEK');
    const ids = effectiveIds(d.rules, null)[p.ruleIndex];
    const at = locateRuleProblem(`R${ids.ruleId}.C${ids.condIds[p.condIndex]}`, d.rules, null);
    expect(at).toMatchObject({ ruleIndex: 0, condIndex: 0 });
    expect(groupErrorOpen(linkGroupsOf(d.rules[0])[0], at)).toBe(true);
  });

  it('own conditions keep the old precheck text', () => {
    const own = { id: 1, signalType: 'LongOpen', note: '', conditions: [{ ...LINK.conditions[3], fromFilter: undefined }] };
    delete own.conditions[0].fromFilter;
    expect(linkedRunTfProblem([own], 'HOUR')).toBeNull();
  });

  it('Into: no "rule rule"; signal types as the editor labels them', () => {
    const o = targetOptions([{ id: null, signalType: 'LongOpen', conditions: [] }, ownRule(4, 1)],
      { mode: FILTER_MODE.LINK, needed: 5, typeLabel: (t) => (t === 'LongOpen' ? 'Buy (open long)' : t) });
    expect(o[1].label).toBe('new rule #1 · Buy (open long) (add)');
    expect(o[2].label).toBe('rule R4 · Buy (open long) (add)');
  });
});
