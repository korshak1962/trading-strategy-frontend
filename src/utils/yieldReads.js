// src/utils/yieldReads.js
//
// Does a run read the US 2Y yield? Then a day loaded later can change its trades, and only a new run tells; else the
// days change nothing but the division of the finished result by the side of the yield. No React.
import { RATE_SERIES_NAMES } from '../api/editorTexts';
import { isDailyKind } from '../api/indicatorCatalog';
import { isConstructedKey, parseConstructedKey } from '../components/strategyConstructor/constructedFormat';

/** A rate anywhere in a strategy's rules: an operand, the `of` of a margin, a condition taken from a filter. */
export const hasRateOperand = (node) => {
  if (!node || typeof node !== 'object') return false;
  if (typeof node.kind === 'string' && (node.kind in RATE_SERIES_NAMES || isDailyKind(node.kind))) return true;
  return Object.values(node).some(hasRateOperand);
};

/**
 * @param {{strategyNameToParams?: Object}|null} config the request of the run; null = not known here
 * @param {(id: number, version: number) => Promise<Object>} loadVersion the saved version of a strategy
 * @returns {Promise<boolean>} true as well when it cannot be told: a new run is then always right
 */
export const runReadsYield = async (config, loadVersion) => {
  const keys = Object.keys(config?.strategyNameToParams || {});
  if (!keys.length) return true;
  try {
    const reads = await Promise.all(keys.filter((k) => isConstructedKey(k)).map(async (key) => {
      const { id, version } = parseConstructedKey(key);
      const strategy = await loadVersion(id, version);
      return !strategy?.rules || hasRateOperand(strategy.rules);
    }));
    return reads.some(Boolean);
  } catch {
    return true;
  }
};
