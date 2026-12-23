// src/components/strategyConstructor/channelMinWidthUnits.js
//
// The units of the strategy's Min channel width (architect_channel_min_width_v1 §2, §9 item 10): % of price (stage 1)
// and × ATR (stage 2). No imports: the API layer and channelMinWidth.js both read it at module load.
export const CMW_PCT = 'PCT';
export const CMW_ATR = 'ATR';
/** The % unit when /meta does not describe it. */
export const CMW_PCT_UNIT = Object.freeze({
  unit: CMW_PCT, label: '% of price', min: 0, max: 100, maxExclusive: true, step: 1, start: 5,
});
/** The × ATR unit when /meta does not describe it: 5 to 20 (a channel is confirmed only from 5 ATR). */
export const CMW_ATR_UNIT = Object.freeze({
  unit: CMW_ATR, label: '× ATR', min: 5, max: 20, maxExclusive: false, step: 0.5, start: 5,
});
export const CMW_UNITS = Object.freeze([CMW_PCT_UNIT, CMW_ATR_UNIT]);

/** The fallback description of a unit (PCT for anything unknown). */
export const cmwUnitFallback = (unit) => (unit === CMW_ATR ? CMW_ATR_UNIT : CMW_PCT_UNIT);

/**
 * The description of `unit` from the normalized meta (`{units}`), a single unit object, or the fallback.
 * @param {Object|null} meta normalizeChannelMinWidthMeta(...) or one unit `{unit, min, max, ...}`
 * @param {string} unit
 */
export const cmwUnitOf = (meta, unit) => {
  const u = unit === CMW_ATR ? CMW_ATR : CMW_PCT;
  if (Array.isArray(meta?.units)) return meta.units.find((x) => x.unit === u) || cmwUnitFallback(u);
  if (meta && meta.unit === u) return meta;
  return cmwUnitFallback(u);
};
