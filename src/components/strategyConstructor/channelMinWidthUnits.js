// src/components/strategyConstructor/channelMinWidthUnits.js
//
// The units of the strategy's Min channel width (architect_channel_min_width_v1 §9 item 10). No imports: the API layer
// and channelMinWidth.js both read it at module load.
export const CMW_PCT = 'PCT';
/** The % unit when /meta does not describe it. */
export const CMW_PCT_UNIT = Object.freeze({
  unit: CMW_PCT, label: '% of price', min: 0, max: 100, maxExclusive: true, step: 1, start: 5,
});
