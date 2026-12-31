// src/components/StrategyResults.jsx
import { useMemo, useState } from 'react';
import TradesTable from './TradesTable';
import NextBarCard from './nextTriggers/NextBarCard';
import { adaptNextTriggers } from './nextTriggers/nextTriggersAdapter';
import PerformanceMetricsTable from './PerformanceMetricsTable';
import TradeStatisticsTable from './TradeStatisticsTable';
import ChannelStabilityView from './stability/ChannelStabilityView';
import ConstructedResultInfo from './strategyConstructor/ConstructedResultInfo';
import {
  CONSTRUCTED_CLASS, constructedKeyOfParam, inSweep, orderMinBeforeMax, parseThresholdName, strategyLabel, thresholdTextsOf,
} from './strategyConstructor/constructedFormat';
import useConstructedVersions from './strategyConstructor/useConstructedVersions';
import {
  MIN_WIDTH_SEARCHED_TEXT, isMinWidthParam, minWidthAxesOf, minWidthParamLabel,
} from './strategyConstructor/channelMinWidth';
import { CONFIRM_SEARCHED_TEXT, confirmAxesOf, confirmParamLabel, isConfirmParam } from './strategyConstructor/channelConfirm';
import { flagText, isIndicatorParam, numberLabel, numbersOfAxis, searchedText } from './strategyConstructor/indicatorParams';
import { formatNumber, formatPercent, formatSigned, formatSignedPercent } from '../utils/formatters';
import { hasIntervals, readIntervals } from '../utils/intervals';
import IntervalResults from './intervals/IntervalResults';
import '../ResultsTabs.css';

// stability (Optimize only, when results.channelStability is present): {baseConfig, onApplyParams,
// busy, totalCombinations} for the Channels tab (ChannelStabilityView).
// constructed: {config, availableStrategies, refreshKey} - the Summary card of constructed
// strategies (thresholds in sweep / trades, attempt counter); shown only when the config has one.
// extraTabs: [{id, label, render, testId?, title?}] - tabs appended after the built-in ones (the
// constructor preview's "Rules"); default none, Backtest / Optimize unchanged. `label` may be a node.
// Strategy column of Best Parameters (minor #11): a constructed strategy's params carry only the
// class ConstructedStrategy - the run's config tells which constructed strategy has that param.
const bestParamStrategy = (p, constructed) => {
  const avail = constructed?.availableStrategies || [];
  if (p.strategy) return strategyLabel(p.strategy, avail);
  if (p.strategyClass === CONSTRUCTED_CLASS) {
    const key = constructedKeyOfParam(p.paramName, constructed?.config?.strategyNameToParams);
    return strategyLabel(key || CONSTRUCTED_CLASS, avail);
  }
  return p.strategyClass || '';
};

// The constructed strategy key of a Best Parameters row (null for a class strategy).
const constructedKeyOfRow = (p, constructed) => (p.strategy
  || (p.strategyClass === CONSTRUCTED_CLASS
    ? constructedKeyOfParam(p.paramName, constructed?.config?.strategyNameToParams) : null));

// rerun: {key, againLabel, onAgain, disabled} - what "Load rates" of the Intervals tab offers after a load.
const NO_EXTRA_TABS = [];

const StrategyResults = ({ results, mode, fileContext, stability = null, constructed = null, extraTabs = NO_EXTRA_TABS, rerun = null }) => {
  const firstTab = mode === 'optimize' ? 'best-params' : 'summary';
  const [pickedTab, setActiveTab] = useState(firstTab);
  // Results by the side of the US 2Y yield: always there for a US ticker, also while the shading is off
  const withIntervals = hasIntervals(results.ticker ?? fileContext?.ticker);
  const intervals = useMemo(() => readIntervals(results.intervals), [results.intervals]);
  const activeTab = pickedTab === 'intervals' && !withIntervals ? firstTab : pickedTab;
  const hasParams = results.paramsDTO && results.paramsDTO.length > 0;
  // Best Parameters: a channel condition's bounds min before max; the names are those of the form
  const versions = useConstructedVersions(Object.keys(constructed?.config?.strategyNameToParams || {}));
  const bestParams = useMemo(() => orderMinBeforeMax(results.paramsDTO || [], (p) => p.paramName,
    (p) => p.strategy || p.strategyClass || ''), [results.paramsDTO]);
  // stage 3 (designer §8): the Min channel width row, and a grey line under the table when it was searched
  const minWidthSearched = useMemo(() => (results.paramsDTO || []).some((p) => {
    const key = constructedKeyOfRow(p, constructed);
    if (!key) return false;
    const isCmw = isMinWidthParam(p.paramName) || !!minWidthAxesOf(versions[key]?.channelMinWidth)[p.paramName];
    return isCmw && inSweep(constructed?.config?.strategyNameToParams?.[key]?.[p.paramName]);
  }), [results.paramsDTO, constructed, versions]);
  const confirmSearched = useMemo(() => (results.paramsDTO || []).some((p) => {
    const key = constructedKeyOfRow(p, constructed);
    return !!key && (isConfirmParam(p.paramName) || !!confirmAxesOf(versions[key]?.channelConfirm)[p.paramName])
      && inSweep(constructed?.config?.strategyNameToParams?.[key]?.[p.paramName]);
  }), [results.paramsDTO, constructed, versions]);
  // a searched indicator number: the parameter itself, or the axis it is linked to
  const indicatorSearched = searchedText([...new Set((results.paramsDTO || []).flatMap((p) => {
    const key = constructedKeyOfRow(p, constructed);
    if (!inSweep(constructed?.config?.strategyNameToParams?.[key]?.[p.paramName])) return [];
    return isIndicatorParam(p.paramName) ? [p.paramName] : numbersOfAxis(versions[key]?.indicatorParams, p.paramName);
  }))]);
  const bestParamLabel = (p) => {
    if (isMinWidthParam(p.paramName)) return minWidthParamLabel(p.paramName);
    if (isConfirmParam(p.paramName)) return confirmParamLabel(p.paramName);
    const key = constructedKeyOfRow(p, constructed);
    const described = numberLabel(p.paramName, versions[key]);
    if (described) return described;
    const texts = key ? thresholdTextsOf(versions[key]?.rules) : {};
    return (key && parseThresholdName(p.paramName, texts)?.label) || texts[p.paramName] || p.paramName;
  };
  // Parameter stability by channel: present only on Optimize results of a request with channelStability
  const hasChannels = mode === 'optimize' && !!results.channelStability;
  // Mounted on the first visit of the tab and kept mounted (hidden) afterwards, so the selected level
  // and the per-level Backtest cache survive switching tabs.
  const [channelsVisited, setChannelsVisited] = useState(false);
  const openTab = (tab) => {
    if (tab === 'channels') setChannelsVisited(true);
    setActiveTab(tab);
  };
  // Next-bar trigger prices (absent on an older backend and always null in Optimize results)
  const nextTriggers = useMemo(() => adaptNextTriggers(results.nextTriggers), [results]);

  // Summary-card values. `?? 0` keeps older responses (without the short-side fields) rendering.
  // `longOnly` comes from the response itself so a stale result is never shown against a toggled checkbox.
  const isLongOnly = results.longOnly === true;
  // A newer backend merges the short leg's signals into chartDataDTO.signals and says so with
  // includesShortSignals; an older one (flag absent) sends the long leg only. Only then do the
  // trade views carry "(long leg)" labels. Drawdown stays long-only on the backend either way.
  const includesShortSignals = results.chartDataDTO?.includesShortSignals === true;
  const longLegOnly = !isLongOnly && !includesShortSignals;
  const longPnL = results.longPnL ?? 0;
  const shortPnL = results.shortPnL ?? 0;
  const actualYield = results.actualYield ?? 0;
  const actualYieldShort = results.actualYieldShort ?? 0;
  const complexYield = results.complexYield ?? 0;
  const buyAndHoldPnL = results.buyAndHoldPnL ?? 0;
  const profitableShort = results.profitableShortTradesCount ?? 0;
  const shortTrades = profitableShort + (results.lostShortTradesCount ?? 0);
  const winRateLabel = (wins, total) => (total > 0 ? `${Math.round((wins / total) * 100)}%` : '0%');
  // Open position is excluded from the win/loss counts (closed trades only) and shown separately.
  const hasOpenPosition = results.hasOpenPosition === true;
  const openPositionPnL = results.openPositionPnL ?? 0;
  const hasOpenShortPosition = results.hasOpenShortPosition === true;
  const openShortPositionPnL = results.openShortPositionPnL ?? 0;
  // Percent fields (percent units, 8.47 = 8.47%). When an older backend omits a field the
  // % part is simply not rendered, so these stay undefined rather than defaulting to 0.
  const longPnLPercent = results.longPnLPercent;
  const shortPnLPercent = results.shortPnLPercent;
  const openPositionPnLPercent = results.openPositionPnLPercent;
  const openShortPositionPnLPercent = results.openShortPositionPnLPercent;
  const buyAndHoldPnLPercent = results.buyAndHoldPnLPercent;
  const maxDrawdown = results.maxDrawdown ?? 0;
  const buyAndHoldMaxDrawdown = results.buyAndHoldMaxDrawdown ?? 0;
  const maxDrawdownPercent = results.maxDrawdownPercent;
  const buyAndHoldMaxDrawdownPercent = results.buyAndHoldMaxDrawdownPercent;
  const hasNum = (v) => typeof v === 'number' && Number.isFinite(v);
  // Signed "% of first entry" line / "(+x%)" suffix; empty when the field is absent.
  const pctSuffix = (pct) => (hasNum(pct) ? `, ${formatSignedPercent(pct / 100)}` : '');
  const openLabel = (pnl, pct) => ` · 1 open (${formatSigned(pnl)}${pctSuffix(pct)})`;
  // Drawdowns are always <= 0 and carry their own "-": not signed (rule D6).
  // Same formatting as the Performance tab: "-1,234.56 (-4.63%)", 0 shows as "0.00".
  const ddValue = (dd) => formatNumber(dd);
  const ddPct = (pct) => (hasNum(pct) ? ` (${formatPercent(pct / 100)})` : '');

  const tabClass = (tab) => `chart-view-tab${activeTab === tab ? ' chart-view-tab--active' : ''}`;

  return (
    <div>
      {/* Tabs */}
      <div>
        <nav className="results-tab-strip">
          {mode === 'optimize' && hasParams && (
            <button className={tabClass('best-params')} onClick={() => setActiveTab('best-params')}>
              Best Parameters
            </button>
          )}
          <button className={tabClass('summary')} onClick={() => setActiveTab('summary')}>
            Summary
          </button>
          <button className={tabClass('performance')} onClick={() => setActiveTab('performance')}>
            Performance
          </button>
          <button className={tabClass('trades')} onClick={() => setActiveTab('trades')}>
            Trades
          </button>
          {withIntervals && (
            <button className={tabClass('intervals')} onClick={() => setActiveTab('intervals')} data-testid="tab-intervals">
              Intervals
            </button>
          )}
          {hasChannels && (
            <button className={tabClass('channels')} onClick={() => openTab('channels')} data-testid="tab-channels">
              Channels
            </button>
          )}
          {extraTabs.map((t) => (
            <button key={t.id} className={tabClass(t.id)} onClick={() => setActiveTab(t.id)} title={t.title}
              data-testid={t.testId}>
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Best Parameters Tab - Optimize mode only */}
      {activeTab === 'best-params' && hasParams && (
        <div className="bg-white p-4 rounded-lg shadow">
          <h3 className="text-lg font-medium text-gray-900 mb-3">Best Parameters Found</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 px-3 text-gray-500 font-medium">Strategy</th>
                <th className="text-left py-2 px-3 text-gray-500 font-medium">Parameter</th>
                <th className="text-right py-2 px-3 text-gray-500 font-medium">Value</th>
              </tr>
            </thead>
            <tbody>
              {bestParams.map((p, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2 px-3 text-gray-600">{bestParamStrategy(p, constructed)}</td>
                  <td className="py-2 px-3" title={p.paramName}>{bestParamLabel(p)}</td>
                  <td className="py-2 px-3 text-right font-bold text-blue-700">
                    {flagText(p.paramName, p.value) ?? (typeof p.value === 'number' ? p.value.toFixed(4) : p.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {minWidthSearched && (
            <p className="mt-2 mb-0 text-xs text-gray-500" data-testid="cmw-searched-note">{MIN_WIDTH_SEARCHED_TEXT}</p>
          )}
          {confirmSearched && (
            <p className="mt-2 mb-0 text-xs text-gray-500" data-testid="confirm-searched-note">{CONFIRM_SEARCHED_TEXT}</p>
          )}
          {indicatorSearched && (
            <p className="mt-2 mb-0 text-xs text-gray-500" data-testid="indicator-searched-note">{indicatorSearched}</p>
          )}
        </div>
      )}

      {/* Summary Tab - Quick overview */}
      {activeTab === 'summary' && (
        <div className="grid grid-cols-1 gap-4">
          {nextTriggers && <NextBarCard nt={nextTriggers} />}
          {constructed?.config && (
            <ConstructedResultInfo
              results={results}
              config={constructed.config}
              availableStrategies={constructed.availableStrategies || []}
              refreshKey={constructed.refreshKey}
            />
          )}
          {!nextTriggers && mode === 'optimize' && (
            <div className="text-sm text-gray-500" data-testid="next-bar-optimize-hint">
              Next-bar trigger prices: run the best combination as a Backtest to see them.
            </div>
          )}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium text-gray-900 mb-3">Strategy Performance Summary</h3>
            
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {/* Long side */}
              <div className="bg-blue-50 p-3 rounded">
                <div className="text-sm text-blue-700 font-medium">Long PnL</div>
                <div className={`text-xl font-bold ${longPnL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatSigned(longPnL)}
                </div>
                {hasNum(longPnLPercent) && (
                  <div className="text-xs text-blue-400 mt-1">
                    {formatSignedPercent(longPnLPercent / 100)} of first entry
                  </div>
                )}
                {/* Open long position (excluded from closed-trade counts); moved here from the
                    former Long Trades card. */}
                {hasOpenPosition && (
                  <div className="text-xs text-blue-400 mt-1">
                    1 open position ({formatSigned(openPositionPnL)}{pctSuffix(openPositionPnLPercent)})
                  </div>
                )}
              </div>

              <div className="bg-blue-50 p-3 rounded">
                <div className="text-sm text-blue-700 font-medium">Buy &amp; Hold PnL</div>
                <div className={`text-xl font-bold ${buyAndHoldPnL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatSigned(buyAndHoldPnL)}
                </div>
                {hasNum(buyAndHoldPnLPercent) && (
                  <div className="text-xs text-blue-400 mt-1">
                    {formatSignedPercent(buyAndHoldPnLPercent / 100)} of first close · 1 share
                  </div>
                )}
              </div>

              <div className="bg-blue-50 p-3 rounded">
                <div className="text-sm text-blue-700 font-medium">Long Yield</div>
                <div className={`text-xl font-bold ${actualYield >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {actualYield.toFixed(2)}%
                </div>
                <div className="text-xs text-blue-400 mt-1">annualized over time in long position · simple, not compounded</div>
              </div>

              <div className="bg-blue-50 p-3 rounded">
                <div className="text-sm text-blue-700 font-medium">Complex Yield</div>
                <div className={`text-xl font-bold ${complexYield >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {complexYield.toFixed(2)}%
                </div>
                <div className="text-xs text-blue-400 mt-1">long-only view; 4%/yr treasury while out of market · simple, not compounded</div>
              </div>

              {/* Short side — omitted entirely when the result was evaluated long-only */}
              {!isLongOnly && (
                <>
                  <div className="bg-purple-50 p-3 rounded">
                    <div className="text-sm text-purple-700 font-medium">Short PnL</div>
                    <div className={`text-xl font-bold ${shortPnL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {formatSigned(shortPnL)}
                    </div>
                    {hasNum(shortPnLPercent) && (
                      <div className="text-xs text-purple-400 mt-1">
                        {formatSignedPercent(shortPnLPercent / 100)} of first entry
                      </div>
                    )}
                  </div>

                  <div className="bg-purple-50 p-3 rounded">
                    <div className="text-sm text-purple-700 font-medium">Short Trades</div>
                    <div className="text-xl font-bold">{shortTrades}</div>
                    <div className="text-xs text-purple-400 mt-1">
                      win rate {winRateLabel(profitableShort, shortTrades)}
                      {hasOpenShortPosition && openLabel(openShortPositionPnL, openShortPositionPnLPercent)}
                    </div>
                  </div>

                  <div className="bg-purple-50 p-3 rounded">
                    <div className="text-sm text-purple-700 font-medium">Short Yield</div>
                    <div className={`text-xl font-bold ${actualYieldShort >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {actualYieldShort.toFixed(2)}%
                    </div>
                    <div className="text-xs text-purple-400 mt-1">annualized over time in short position · simple, not compounded</div>
                  </div>
                </>
              )}
            </div>

            {/* Drawdown comparison */}
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div className="bg-red-50 border border-red-100 p-3 rounded">
                <div className="text-sm text-red-700 font-medium">
                  Strategy Max Drawdown{!isLongOnly && ' (long leg)'}
                </div>
                <div className="text-xl font-bold text-red-600">
                  {ddValue(maxDrawdown)}{ddPct(maxDrawdownPercent)}
                </div>
                <div className="text-xs text-red-400 mt-1">
                  peak-to-trough, marked to market · $/share and % of account at peak
                  {!isLongOnly && ' · short leg not included'}
                </div>
              </div>
              <div className="bg-orange-50 border border-orange-100 p-3 rounded">
                <div className="text-sm text-orange-700 font-medium">Buy &amp; Hold Max Drawdown</div>
                <div className="text-xl font-bold text-orange-600">
                  {ddValue(buyAndHoldMaxDrawdown)}{ddPct(buyAndHoldMaxDrawdownPercent)}
                </div>
                <div className="text-xs text-orange-400 mt-1">peak-to-trough, marked to market · $/share and % of account at peak</div>
              </div>
            </div>

            <div className="mt-3 text-sm text-gray-600">
              Click on the Performance or Trades tabs to see more detailed analysis.
            </div>
          </div>
        </div>
      )}

      {/* Performance Tab - Detailed metrics */}
      {activeTab === 'performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <PerformanceMetricsTable results={results} />
          <TradeStatisticsTable results={results} longLegOnly={longLegOnly} />
        </div>
      )}

      {/* Channels Tab - parameter stability along the current channel chain */}
      {hasChannels && channelsVisited && (
        <div hidden={activeTab !== 'channels'}>
        <ChannelStabilityView
          key={results.channelStability?.snapshot?.detectedAt || 'stability'}
          stability={results.channelStability}
          baseConfig={stability?.baseConfig ?? null}
          onApplyParams={stability?.onApplyParams ?? (() => {})}
          busy={!!stability?.busy}
          totalCombinations={stability?.totalCombinations ?? null}
        />
        </div>
      )}

      {/* Trades Tab - Table of all trades */}
      {activeTab === 'trades' && (
        <TradesTable
          data={results.chartDataDTO}
          fileContext={fileContext}
          hasOpenPosition={hasOpenPosition}
          openPositionPnL={openPositionPnL}
          openPositionPnLPercent={openPositionPnLPercent}
          hasOpenShortPosition={!isLongOnly && includesShortSignals && hasOpenShortPosition}
          openShortPositionPnL={openShortPositionPnL}
          openShortPositionPnLPercent={openShortPositionPnLPercent}
          longLegOnly={longLegOnly}
          seededEntry={results.seededEntry ?? null}
        />
      )}

      {/* Intervals Tab - the run divided by the side of the US 2Y yield */}
      {activeTab === 'intervals' && (
        <IntervalResults intervals={intervals} longOnly={isLongOnly} optimize={mode === 'optimize'} rerun={rerun} />
      )}

      {/* Extra tabs of the caller (the constructor preview's Rules) */}
      {extraTabs.map((t) => (activeTab === t.id ? <div key={t.id}>{t.render()}</div> : null))}
    </div>
  );
};

export default StrategyResults;