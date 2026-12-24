// src/api/timeframesFallback.js
//
// TEMPORARY. The timeframes and their limits for a server that does not answer GET /api/timeframes yet:
// what that server accepts, in the format of the answer (timeframes.js). While this table is in use the
// selects show only the timeframes that are possible, as before.
// To remove it (every server in use answers the endpoint): delete this file, its import in timeframes.js
// and the code marked FALLBACK in timeframes.js, utils/whereCanRun.js and strategyConstructor/channelMinWidth.js.
// This is the only file of the app that lists timeframes.

const DAY_WEEK = Object.freeze(['DAY', 'WEEK']);
const ONLY_DAY_WEEK = 'only Day and Week runs can do this so far';

/**
 * The own Min channel widths such a server stores in a strategy, when its meta has no
 * `channelMinWidth.ownTimeframes`; it takes none that is added in a run (channelMinWidth.ownTimeframesOf).
 */
export const FALLBACK_OWN_WIDTH_TIMEFRAMES = Object.freeze(DAY_WEEK.slice(1));

export const FALLBACK_TIMEFRAMES = Object.freeze({
  timeframes: [
    { code: 'MIN5', label: '5 Min', rank: 0, intraday: true },
    { code: 'HOUR', label: 'Hour', rank: 1, intraday: true },
    { code: 'DAY', label: 'Day', rank: 2, intraday: false },
    { code: 'WEEK', label: 'Week', rank: 3, intraday: false },
    { code: 'MONTH', label: 'Month', rank: 4, intraday: false },
  ],
  rules: [
    // features only this table uses: a value on a fixed timeframe, a Run TF value of an earlier bar, a channel
    { id: 'OLD_FIXED', feature: 'FIXED_TIMEFRAME', runTimeframes: DAY_WEEK, operandTimeframes: DAY_WEEK, reason: `a value of a fixed timeframe: ${ONLY_DAY_WEEK}` },
    { id: 'OLD_BACK', feature: 'BARS_BACK', runTimeframes: DAY_WEEK, reason: `a value of an earlier bar: ${ONLY_DAY_WEEK}` },
    { id: 'OLD_CHANNEL', feature: 'CHANNEL', runTimeframes: DAY_WEEK, operandTimeframes: DAY_WEEK, reason: ONLY_DAY_WEEK },
    // the same features as the server's rules
    { id: 'OLD_FORMING', feature: 'POSITION_VALUE', runTimeframes: ['DAY'], operandTimeframes: ['WEEK', 'MONTH'], maxBarsBack: -1,
      reason: 'the period is still forming', advice: 'Set Bars back −1 or earlier.' },
    { id: 'OLD_FORMING', feature: 'POSITION_VALUE', runTimeframes: ['WEEK'], operandTimeframes: ['MONTH'], maxBarsBack: -1,
      reason: 'the period is still forming', advice: 'Set Bars back −1 or earlier.' },
    { id: 'OLD_POSITION', feature: 'POSITION', runTimeframes: DAY_WEEK, reason: ONLY_DAY_WEEK },
    { id: 'OLD_EVENTS', feature: 'EVENTS', runTimeframes: DAY_WEEK, reason: ONLY_DAY_WEEK },
    { id: 'OLD_LEVELS', feature: 'LEVELS', runTimeframes: DAY_WEEK, reason: ONLY_DAY_WEEK },
    { id: 'OLD_SCREENER', feature: 'SCREENER', runTimeframes: DAY_WEEK, reason: 'the screener works on Day and Week' },
    { id: 'OLD_WATCH', feature: 'WATCH', runTimeframes: DAY_WEEK, reason: 'watches work on Day and Week' },
  ],
});
