// The zone numbers of Levels on the Indicators Chart: the request, the saved set, the address, and the way from a strategy's result.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { fromConstructedDTO } from '../../api/constructedApi';
import { fetchLevelMapAsOf } from '../../api/indicatorApi';
import IndicatorParamsDialog from '../../components/indicatorsChart/IndicatorParamsDialog';
import {
  itemsToStore, levelItemOfRequest, levelNumbersLine, levelNumbersToSend, levelPatchOfDialog, levelsRequestOf, sanitizeItems,
} from '../../components/indicatorsChart/indicatorSet';
import { levelDraftErrors, levelNumbersOfDraft } from '../../components/indicatorsChart/levelZoneDraft';
import { indicatorSpecs } from '../../components/strategyConstructor/indicatorParams';
import { runLevelsOf } from '../../components/strategyConstructor/levelsChart';
import { directChannelsRequest, formatHash, levelsRequestFromStrategy, normalizeChannelsRequest, parseHash, routeState } from '../../navigation/route';

const SWING = 'LEVELS.zones.swingBars';
const WEEK = 'LEVELS.zones.useWeekSwings';
const TOUCHES = 'LEVELS.zones.minTouches';
const param = (path, label, start, over = {}) => ({ path, label, help: `Help of ${label}.`, unit: 'BARS', whole: true, min: 1, max: 20, step: 1, start, scope: 'STRATEGY', ...over });
const SPECS = indicatorSpecs([{ name: 'ZONES', role: 'zones', title: 'Level zone settings', children: [], params: [
  param(SWING, 'Swing bars', 5, { min: 2 }), param(WEEK, 'Use week swings', 1, { kind: 'FLAG', unit: 'RATIO', min: 0, max: 1 }), param(TOUCHES, 'Min touches', 2, { unit: 'COUNT' }),
] }]);
const item = (params, over) => ({ id: 'a', kind: 'LEVELS', hidden: false, params: { minStrength: 0, nearestN: 2, allZones: false, variant: null, ...params }, ...over });
const dialog = (it) => renderToStaticMarkup(createElement(IndicatorParamsDialog, {
  kind: 'LEVELS', descriptor: null, item: it, defaultColor: '#000', meta: null, chartTf: 'DAY', zoneSpecs: SPECS, onSubmit: () => {}, onCancel: () => {},
}));

afterEach(() => vi.unstubAllGlobals());

it('an untouched form sends nothing; Min touches is sent and named also at its default', async () => {
  expect(levelNumbersOfDraft(SPECS, {})).toEqual({});
  expect(levelNumbersOfDraft(SPECS, { [SWING]: '5', [TOUCHES]: '2' })).toEqual({ [TOUCHES]: 2 });
  expect(levelNumbersOfDraft(SPECS, { [SWING]: '' }, { [SWING]: 4 })).toEqual({});
  expect(levelDraftErrors(SPECS, { [SWING]: '5e', [TOUCHES]: '2' })).toEqual({ [SWING]: 'Swing bars must be a whole number from 2 to 20 bars.' });
  expect(levelNumbersLine(item({ numbers: { [SWING]: 5, [WEEK]: 0, [TOUCHES]: 2 } }), SPECS)).toBe('Use week swings No, Min touches 2');
  expect(levelNumbersToSend({ numbers: { [SWING]: 4 } }, [])).toBeNull(); // a server without the numbers

  const urls = [];
  vi.stubGlobal('fetch', vi.fn((url) => { urls.push(String(url)); return Promise.resolve(new Response('{"zones":[]}', { status: 200 })); }));
  await fetchLevelMapAsOf('SPY', 'DAY', '2026-12-30');
  await fetchLevelMapAsOf('SPY', 'DAY', '2026-12-30', { numbers: { [SWING]: 4, [TOUCHES]: 2 } });
  expect(urls[0]).not.toContain('LEVELS');
  expect(urls[1]).toContain(`&${SWING}=4&${TOUCHES}=2`);
});

it('the dialog: one closed group from the description, none without it', () => {
  expect(dialog(item({ numbers: { [SWING]: 4 } }))).toContain('Level zone settings</span>: Swing bars 4</button>');
  const wrong = dialog(item({ numbers: { [SWING]: 1 } })); // an address can hold anything
  expect(wrong).toContain('aria-expanded="true"');
  expect(wrong).toMatch(/placeholder="any"/);
  expect(wrong).toContain('may hide a zone that a strategy trades');
  expect(wrong).toMatch(/<button type="submit"[^>]*disabled/);
  expect(renderToStaticMarkup(createElement(IndicatorParamsDialog, {
    kind: 'LEVELS', descriptor: null, item: null, defaultColor: '#000', meta: null, chartTf: 'DAY', zoneSpecs: [], onSubmit: () => {}, onCancel: () => {},
  }))).not.toContain('ic-level-numbers');
});

it('saved with the set and in the address; an old set and an old link stay as they were', () => {
  const old = item({});
  expect(sanitizeItems([old], null).items).toEqual([old]);
  const own = item({ numbers: { [SWING]: 4 } });
  expect(sanitizeItems(JSON.parse(JSON.stringify(itemsToStore([own]))), null).items).toEqual([own]);

  const base = { ticker: 'SPY', from: '2024-01-01', to: '2024-06-01', timeframes: ['DAY'] };
  const plain = '#/channels?ticker=SPY&tf=DAY&from=2024-01-01&to=2024-06-01';
  expect(formatHash({ tab: 'channels', channels: { ...base, levels: levelsRequestOf(old) } })).toBe(plain);
  expect(parseHash(plain).channels).not.toHaveProperty('levels');
  const route = { tab: 'channels', channels: { ...base, levels: levelsRequestOf(own) } };
  const hash = formatHash(route);
  expect(hash).toBe(`${plain}&${SWING}=4`);
  expect(parseHash(hash, routeState(route)).channels.levels).toEqual({ numbers: { [SWING]: 4 } }); // a reload: one's own
  expect(parseHash(hash).channels.levels).toMatchObject({ numbers: { [SWING]: 4 }, view: true }); // a pasted link
  expect(levelItemOfRequest(own, null)).toBe(own);
});

it('numbers of a run are for this view: one\'s own are stored and come back, a number typed there is one\'s own', () => {
  const own = item({ minStrength: 1, variant: 'PT_A' }, { hidden: true });
  const asked = { numbers: { [SWING]: 5 }, view: true, minStrength: 4, runMinTouches: 3 };
  const seen = levelItemOfRequest(own, asked);
  expect(seen).toMatchObject({ id: 'a', hidden: false, params: { minStrength: 4, variant: null, numbers: { [SWING]: 5 } } });
  expect(levelNumbersLine(seen, SPECS)).toBe('for this view only · Min touches 3 of the run is not applied on this chart');
  expect(sanitizeItems([seen], []).items).toEqual([seen]);
  expect(itemsToStore([seen])).toEqual([own]);
  expect(itemsToStore([levelItemOfRequest(null, asked)])).toEqual([]);
  expect(levelItemOfRequest(seen, null)).toEqual(own);
  expect(levelsRequestOf(seen)).toEqual(asked);

  const nearest = { ...seen, ...levelPatchOfDialog(seen, { ...seen.params, nearestN: 9 }) };
  expect(itemsToStore([nearest])[0].params).toEqual({ ...own.params, nearestN: 9 });
  const typed = { ...seen, ...levelPatchOfDialog(seen, { ...seen.params, numbers: { [SWING]: 7 } }) };
  expect(itemsToStore([typed])[0].params).toMatchObject({ minStrength: 4, numbers: { [SWING]: 7 } });
});

it('from a strategy\'s result: the run\'s numbers without Min touches, its strength, the best values of Optimize', () => {
  const KEY = 'Constructed:7@2';
  const dto = fromConstructedDTO({
    id: 7, version: 2, name: 'S', axes: [{ name: '$Swing', kind: 'CONST', value: 6, min: 6, max: 9, step: 1 }, { name: '$Str', kind: 'CONST', value: 4, min: 4, max: 4, step: 1 }],
    rules: [{ id: 1, signalType: 'LongOpen', conditions: [{ id: 1, condition: { type: 'LEVEL_EVENT', event: 'CONFIRMED_ANY', levels: { minStrength: 4 } },
      links: { 'levels.minStrength': { terms: [{ sign: 1, axis: '$Str' }] } } }] }],
    indicatorParams: { values: { [SWING]: 6, [TOUCHES]: 3 }, links: { [SWING]: { terms: [{ sign: 1, axis: '$Swing' }] } } },
  });
  const run = (params, paramsDTO = null, versions = { [KEY]: dto }) => runLevelsOf({ config: { strategyNameToParams: { [KEY]: params } }, paramsDTO, versions, specs: SPECS });
  expect(run({})).toEqual({ numbers: { [SWING]: 6, [WEEK]: 1 }, minStrength: 4, runMinTouches: 3 });
  const best = run({ $Swing: { value: 6, min: 6, max: 9 }, $Str: { value: 5 }, [WEEK]: { value: 0 }, [TOUCHES]: { value: 2 } },
    [{ strategyClass: 'ConstructedStrategy', paramName: '$Swing', value: 8 }]);
  expect(best).toEqual({ numbers: { [SWING]: 8, [WEEK]: 0 }, minStrength: 5, runMinTouches: null });
  expect(run({}, null, {})).toBeNull(); // the version is still loading

  const req = levelsRequestFromStrategy({ ...best, ticker: 'SPY', timeFrame: 'HOUR', startDate: '2024-01-02T09:30:00', endDate: '2024-06-03T15:30:00' });
  expect(req).toMatchObject({ ticker: 'SPY', from: '2024-01-02', to: '2024-06-03T23:59:59', timeframes: ['HOUR'], withChannels: false,
    levels: { numbers: { [SWING]: 8, [WEEK]: 0 }, view: true, minStrength: 5 } });
  const route = { tab: 'channels', channels: req };
  expect(parseHash(formatHash(route), routeState(route)).channels).toEqual(req);
  expect(normalizeChannelsRequest(directChannelsRequest(req))).not.toHaveProperty('levels');
});
