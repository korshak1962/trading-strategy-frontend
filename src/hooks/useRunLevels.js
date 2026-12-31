// src/hooks/useRunLevels.js
//
// The level zones of a result as a source for the Indicators Chart (navigation/route.js levelsRequestFromStrategy);
// null = none, or their numbers are not known.
import { useMemo } from 'react';
import useConstructedVersions from '../components/strategyConstructor/useConstructedVersions';
import { specsOfIndicator, useIndicatorSpecs } from '../components/strategyConstructor/indicatorParams';
import { runLevelsOf } from '../components/strategyConstructor/levelsChart';
import { hasLevelZones } from '../utils/levelZones';

/**
 * @param {Object|null} results
 * @param {Object|null} config the request of the result
 * @param {string} ticker
 * @param {string} timeFrame
 */
export function useRunLevels(results, config, ticker, timeFrame) {
  const shown = hasLevelZones(results?.chartDataDTO);
  const versions = useConstructedVersions(shown ? Object.keys(config?.strategyNameToParams || {}) : []);
  const described = useIndicatorSpecs();
  return useMemo(() => {
    const prices = results?.chartDataDTO?.prices;
    if (!shown || !prices?.length || !described.length) return null;
    const run = runLevelsOf({ config, paramsDTO: results.paramsDTO, versions, specs: specsOfIndicator('LEVELS') });
    return run && { ...run, ticker, timeFrame, startDate: prices[0].date, endDate: prices[prices.length - 1].date };
  }, [shown, results, config, versions, described, ticker, timeFrame]);
}
