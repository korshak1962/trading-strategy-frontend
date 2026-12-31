// src/utils/paramRange.js
//
// Value and range (Min / Max) of a run parameter. A parameter with Min = Max is fixed: it is one number, so the number
// typed in Backtest is also the one Optimize runs with. A range is the user's: a new Value never moves it.

const same = (a, b) => a != null && b != null && a !== '' && b !== '' && Number(a) === Number(b);

/** Is the parameter fixed: Min and Max are there and equal. */
export const isFixedParam = (p) => same(p?.min, p?.max);

/** The parameter with a new Value: a fixed one stays fixed, at that number. */
export const withParamValue = (p, value) => (isFixedParam(p) ? { ...p, value, min: value, max: value } : { ...p, value });
