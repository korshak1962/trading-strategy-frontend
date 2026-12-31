// src/components/strategyConstructor/levelsChart.js
//
// The level zones drawn on a result's chart as a source for the Indicators Chart: whose they are, and the numbers of that run.
import { LEVELS_DEFAULTS, applyLinks, getAtPath, levelsOccurrences } from '../../api/constructedApi';
import { LEVEL_MIN_TOUCHES } from '../../utils/levelZones';
import { runParamValues } from '../../utils/barChannels';
import { constructedKeyOfParam, inSweep, isConstructedKey } from './constructedFormat';
import { numberAxis, numbersAtAxes } from './indicatorParams';

const numOf = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** `{key: {param: number}}` of the run, the best values of Optimize put in; null when it is not clear whose a best value is. */
const runNumbers = (config, paramsDTO) => {
  const byKey = config?.strategyNameToParams || {};
  const out = Object.fromEntries(Object.entries(byKey).map(([key, params]) => [key, runParamValues(params || {})]));
  for (const p of paramsDTO || []) {
    const v = numOf(p?.value);
    if (v == null) continue;
    const key = isConstructedKey(p.strategyClass) ? p.strategyClass : constructedKeyOfParam(p.paramName, byKey);
    if (out[key]) out[key][p.paramName] = v;
    else if (Object.entries(byKey).some(([k, params]) => isConstructedKey(k) && inSweep(params?.[p.paramName]))) return null;
  }
  return out;
};

/**
 * The chart shows the zones of the first strategy that reads levels, those of its first Levels settings.
 * @param {Object} x
 * @param {Object|null} x.config the request of the result
 * @param {Array|null} x.paramsDTO the best values of Optimize
 * @param {Object} x.versions {key: strategy version}
 * @param {Array} x.specs the described numbers of LEVELS
 * @returns {{numbers: Object, minStrength: number, runMinTouches: number|null}|null} null = not known (yet).
 *   `numbers`: every zone number of the run but Min touches, which that chart counts differently (levelZones.js);
 *   `runMinTouches`: the run's, when it is not the default
 */
export const runLevelsOf = ({ config, paramsDTO, versions, specs }) => {
  const runs = runNumbers(config, paramsDTO);
  if (!runs || !specs.length) return null;
  for (const key of Object.keys(runs).filter(isConstructedKey)) {
    const dto = versions[key];
    if (!dto) return null; // still loading: it may be the one
    const run = runs[key];
    const axes = (dto.axes || []).map((a) => ({ ...a, value: run[a.name] ?? a.value }));
    const settings = (dto.rules || []).flatMap((r) => r.conditions || []).flatMap(({ condition, links }) => {
      const c = applyLinks(condition, links, axes);
      return levelsOccurrences(c).map((o) => getAtPath(c, o.path));
    });
    if (settings.length) {
      const stored = numbersAtAxes(dto.indicatorParams, axes);
      const valueOf = (s) => (numberAxis(dto.indicatorParams, s.path) ? null : run[s.path]) ?? numOf(stored[s.path]) ?? s.start;
      const rows = specs.map((s) => [s, valueOf(s)]);
      const touches = rows.find(([s]) => s.path === LEVEL_MIN_TOUCHES);
      return {
        numbers: Object.fromEntries(rows.filter(([s, v]) => s.path !== LEVEL_MIN_TOUCHES && v != null).map(([s, v]) => [s.path, v])),
        minStrength: numOf(settings[0]?.minStrength) ?? LEVELS_DEFAULTS.minStrength,
        runMinTouches: touches && touches[1] !== touches[0].start ? touches[1] : null,
      };
    }
  }
  return null;
};
