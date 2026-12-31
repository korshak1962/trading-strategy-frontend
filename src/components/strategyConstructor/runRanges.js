// src/components/strategyConstructor/runRanges.js
//
// Min / Max / Step of the Optimize form: the one check of a parameter's range, for the red line at the field and for
// the run itself (Run Optimization and Screen parameters do not start with a wrong range). A number with limits of its
// own (an indicator's number, Confirm bars / width, Min channel width) is checked by its module; Min above Max and a
// Step that is not above 0 are wrong for every parameter. A fixed parameter (Min = Max) needs no Step.
import { minWidthAxesOf, minWidthParamLabel, minWidthParamOf, minWidthRangeProblem } from './channelMinWidth';
import { confirmAxesOf, confirmParamLabel, confirmParamOf, confirmRangeProblem } from './channelConfirm';
import { parseThresholdName, thresholdTextsOf } from './constructedFormat';
import { indicatorParamProblem, numberLabel, numbersOfAxis } from './indicatorParams';
import { fieldProblem, paramsWithFields, runWidthModel, widthFieldOf } from './runMinWidth';

const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Min above Max, or no Step in a range; null when fine or not both numbers are there. */
export const plainRangeProblem = (label, p) => {
  const [lo, hi] = [num(p?.min), num(p?.max)];
  if (lo == null || hi == null || lo === hi) return null;
  if (lo > hi) return `${label}: Min must not be above Max.`;
  return p.step == null || num(p.step) > 0 ? null : `${label}: Step must be above 0.`; // no Step = 1, as the box shows
};

/** What the check needs to know about a strategy; `dto` = its version (a constructed one), null while not loaded. */
export const rangeContext = (dto, model) => ({
  model, confirmAxes: confirmAxesOf(dto?.channelConfirm), minWidthAxes: minWidthAxesOf(dto?.channelMinWidth), texts: thresholdTextsOf(dto?.rules),
  numbers: dto?.indicatorParams ?? null, dto,
});

/** The problem of an axis that sets indicator numbers (their limits), null when fine or no such axis. */
export const numberAxisProblem = (numbers, name, p, mode) => numbersOfAxis(numbers, name)
  .map((path) => indicatorParamProblem(path, p, mode)).find(Boolean) || null;

/** The red text of one parameter's range in Optimize, null when fine. */
export const rangeProblem = ({ model, confirmAxes, minWidthAxes, texts, numbers, dto }, params, name, p = params?.[name]) => {
  const confirm = confirmParamOf(name) || confirmAxes[name];
  const width = minWidthParamOf(name) || minWidthAxes[name];
  const label = numberLabel(name, dto) || minWidthParamLabel(name) || confirmParamLabel(name) || parseThresholdName(name, texts)?.label || name;
  return indicatorParamProblem(name, p, 'optimize', dto)
    || numberAxisProblem(numbers, name, p, 'optimize')
    || (confirm && confirmRangeProblem(confirm, p)) // an axis can carry both settings
    || plainRangeProblem(label, p)
    || (widthFieldOf(model, name) ? fieldProblem(model, params, name, 'optimize')
      : width && minWidthRangeProblem(p, width.unit, { name: minWidthAxes[name] ? name : null, tf: width.tf, mode: 'optimize' }))
    || null;
};

/**
 * The first wrong range of the form: `{text, field: {strategyName, paramName}}`, null when Optimize can start. A number
 * without a field in this run (the width of a timeframe it does not read) is not checked: nobody could correct it.
 */
export const firstRangeProblem = (selectedStrategies, versions, timeFrame) => {
  for (const [strategyName, params] of Object.entries(selectedStrategies || {})) {
    const dto = versions?.[strategyName];
    const model = dto ? runWidthModel(dto, params, timeFrame) : null;
    const context = rangeContext(dto, model);
    const shown = paramsWithFields(model, params, 'optimize');
    for (const paramName of Object.keys(params || {})) {
      const text = paramName in shown ? rangeProblem(context, params, paramName) : null;
      if (text) return { text, field: { strategyName, paramName } };
    }
  }
  return null;
};
