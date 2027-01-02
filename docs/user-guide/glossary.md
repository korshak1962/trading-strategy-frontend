# Glossary

Terms used in the app and in this guide, in alphabetical order. Each entry links to the section that explains it in full. UI labels are in **bold**; times are exchange-local (ET for US tickers, MSK for MOEX tickers).

## A

- **Attempts (attempts counter)** — How many times a constructed strategy was backtested or optimized, counted per version, ticker and timeframe. Previews are not counted, except that the previews of a Helper draft count for the version you save it as; the Helper's backtests count too (shown "by Helper"). A high count on one ticker is a warning sign of overfitting. → [constructor.md](constructor.md#saving-versions-deleting), [backtest.md](backtest.md#25-constructed-strategies-in-the-backtest-form)
- **ATR (average true range)** — Wilder-smoothed average of the true range (the largest of high − low, |high − previous close|, |low − previous close|) over n bars; a distance in price units. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **ATR %** — ATR as a percentage of the bar's close. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Average of N bars** — The average of Volume or ATR % over the last n bars of a timeframe; in a comparison it usually leaves out the current bar (**Bars back** −1). → [constructor.md](constructor.md#average-of-n-bars)
- **Axis (linked parameter)** — A named parameter such as `$Gap`, shared by several thresholds of the same kind in a constructed strategy, with a value and a default sweep range for Optimize. Min = Max means it is fixed. → [constructor.md](constructor.md#axes)
- **Axis constraint** — A required relation between two axes of one kind (for example `$TiltSell ≤ $TiltBuy`); every run and every optimizer grid point must satisfy it. → [constructor.md](constructor.md#constraints-between-axes)

## B

- **Backfill** — Downloading older history in front of the stored bars, back to the **From** date. → [watchlist-and-data.md](watchlist-and-data.md#32-download-prices-manual-download)
- **Backtest** — One run of the selected strategies with fixed parameter values over a ticker's history, showing trades, P&L and drawdown. → [backtest.md](backtest.md#21-mode-switch-backtest--optimize--signals)
- **Bars back** — Offset of an operand: 0 = this bar, −1 = the bar before, counted on the operand's own timeframe. → [constructor.md](constructor.md#timeframes)
- **Baseline signal** — A watch signal that was already visible when the watch was created; recorded silently and never notified. → [watchlist-and-data.md](watchlist-and-data.md#23-when-a-watch-checks-and-what-it-checks)
- **Basis bar** — The last closed bar from whose close something is evaluated: the screener evaluates a filter on it, and the next-bar estimate is made from it. → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)
- **Basis day** — The day a screener run is about: the last closed daily bar at the moment of the run. No bar after it is read. → [screener.md](screener.md#key-ideas)
- **Basis week** — The last week that is closed as of the basis day (a US week closes on its last trading day). → [screener.md](screener.md#key-ideas)
- **Benchmark** — The ETF a ticker is compared with by the correlation indicator: S&P 500 (SPY) or Nasdaq-100 (QQQ). → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Block long entry (LongBlock)** — A signal that forbids a long entry on the bar without opening or closing anything; it loses to exits and beats entries. Use it, not a Sell rule, to forbid entries in a regime. → [constructor.md](constructor.md#rules)
- **Bounce cap** — A level zone setting: a bounce from a zone larger than this adds no more strength than this, as a multiple of ATR. → [constructor.md](constructor.md#level-zone-settings)
- **Buy & Hold PnL** — Profit of buying one share at the first close of the trading window and holding it to the end; the reference result. → [backtest.md](backtest.md#42-summary-tab)

## C

- **Calmar** — Long P&L divided by maximum drawdown (drawdown floored at 1 % of the first entry price). An **Optimize for** choice. → [backtest.md](backtest.md#32-optimize-for-objective)
- **Case ticker** — Flag on a screener result row whose ticker the saved case's values were optimized on: its result there is in-sample (too optimistic). → [screener.md](screener.md#results)
- **Channel** — A pair of parallel sloped lines that contain most of the price action of a stretch of bars: a trend corridor found automatically by the app. Channels are nested inside each other. → [indicators-chart.md](indicators-chart.md#51-what-a-channel-is)
- **Channel condition** — A condition on a ticker's price channel (position, slope, width, age, touches in the screener, exists in strategies) at a chosen depth. In a strategy it runs on any timeframe, in the screener on Day, Week and Month. In a strategy it sees the channels as known at the previous bar; in the screener it measures the channel picture as of the basis day. → [constructor.md](constructor.md#channel), [screener.md](screener.md#channel-conditions--channel-metric)
- **Channel Coverage** — Share of the bars' highs and lows a channel must contain. Lower gives narrower channels with more bars poking out; higher gives wider channels. A number of a strategy too: it can be changed for a run (**Coverage, %**), see [backtest.md](backtest.md#251-indicator-settings-coverage-min-channel-length-min-age). → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)
- **Channel depth** — The nesting level of a channel. Counted two ways: on the Indicators Chart from the outside in (**d0** = outermost, d1 inside it, …); in channel conditions of the Screener and Constructor from the inside out (**Current (0)** = the current channel, **Parent (1)**, **Grandparent (2)**). → [indicators-chart.md](indicators-chart.md#51-what-a-channel-is)
- **Channel exit** — The bar where a close broke out of a confirmed channel by more than the exit tolerance. → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)
- **Channel line (upper / lower)** — The upper or lower edge of a price channel, extended to the bar you look at and read as a price. In comparisons of strategies and screener filters any line between, above or below them can be used too; it is read from the channel known on the bar before. → [constructor.md](constructor.md#channel-line), [screener.md](screener.md#channel-values)
- **Channel position** — Where the close sits in a channel: 0 = on the lower line, 1 = on the upper line; below 0 or above 1 = outside the channel (not clipped). → [screener.md](screener.md#channel-conditions--channel-metric)
- **Channel width** — The distance between the upper and lower line of a price channel, in price or in % of price. In strategies and screener filters it can be compared with a multiple of an indicator, for example 7 × ATR. → [constructor.md](constructor.md#channel-width), [screener.md](screener.md#channel-values)
- **Channel window start** — The first day of the history on which the screener finds channels for a filter; also the default **Run from** of its strategy conditions. → [screener.md](screener.md#filter-editor)
- **Close-based line** — A next-bar trigger that fires only if the bar closes beyond the price; act near the close, not with a stop order. → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)
- **Closed bar** — A bar whose period is over and whose data has settled: a US DAY bar at 16:30 ET; a MOEX weekday bar after 00:10 MSK, a weekend one at 19:20 MSK; a week or month after its last trading day. Signals count only on closed bars. → [watchlist-and-data.md](watchlist-and-data.md#17-markets-timeframes-and-trading-sessions)
- **Combination** — One set of parameter values tried by the optimizer. → [backtest.md](backtest.md#31-how-the-optimizer-searches)
- **Common bars** — Dates on which both the ticker and the benchmark have a bar; only these are used by the correlation. → [constructor.md](constructor.md#indicators)
- **Comparison tolerance (Tolerance %)** — Multiplies the right side of a comparison by (1 + t / 100): +1 with "is above" means at least 1 % above; positive makes "is above" stricter, negative looser. → [constructor.md](constructor.md#comparison), [screener.md](screener.md#comparison-conditions--comparison)
- **Complex Yield** — Long P&L annualised over the whole period plus 4 % a year for the time out of the market; simple, not compounded. → [backtest.md](backtest.md#42-summary-tab)
- **Condition** — One test inside a strategy rule or a screener filter: a comparison, a channel condition, a Levels event, a Within, or (screener only) a strategy condition. Conditions are AND-ed. → [constructor.md](constructor.md#rules)
- **Confirm bars / Confirm width** — The length in bars and the width in ATR from which a new channel is confirmed. A setting of a strategy, a screener filter and the Indicators Chart: new ones start with 7 bars and 3 × ATR, those saved before the setting existed use 10 bars and 5 × ATR. Optimize can search them for a strategy; every pair is a calculation of its own. → [constructor.md](constructor.md#confirm-bars-and-confirm-width)
- **Confirmed channel** — A channel long and wide enough for rules to read (**Confirm bars**, **Confirm width**); its lines no longer change, and it ends when a close goes beyond a line by more than the exit tolerance. → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)
- **Confirmed signal** — A watch signal on a closed bar that appeared after the watch was created; it is notified. → [watchlist-and-data.md](watchlist-and-data.md#211-signal-feed)
- **Constructed strategy** — A strategy you build in the Strategy Constructor from rules "conditions → signal type". It is versioned and runs in Backtest, Optimize, cases, watches and screener filters like any built-in strategy. → [constructor.md](constructor.md)
- **Copy (of a filter)** — Puts a screener filter's conditions into a strategy rule as ordinary, editable conditions with no further connection to the filter. → [constructor.md](constructor.md#filter-link)
- **Correlation (Corr)** — Pearson correlation of the ticker's close-to-close returns with a benchmark ETF (SPY or QQQ) over n common bars; −1 to 1. US tickers; Day, Week and Month bars. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Current channel** — The deepest confirmed channel that is visible on the last bar, i.e. the channel the price is in now; drawn with a thicker line. Its parent and grandparent are the channels it sits in. → [indicators-chart.md](indicators-chart.md#55-working-with-channels-on-the-chart)

## D

- **Data window** — The **Start Date** .. **End Date** range: all bars the strategies walk and learn from. → [backtest.md](backtest.md#15-data-window-trade-start-warm-up)
- **Dead band** — A zone around zero in which the side of the yield does not change: 0.005 percentage points per day up or down. Without it every small move would start a new interval. → [indicators-chart.md](indicators-chart.md#yield-intervals)
- **Detection variant (levels)** — An alternative, experimental way of building the level zone map, for comparison on the chart only; strategies use the one marked "used by strategies". → [indicators-chart.md](indicators-chart.md#62-adding-levels-and-the-options)
- **Download job** — One run of the downloader over a list of tickers; only one runs at a time. → [watchlist-and-data.md](watchlist-and-data.md#33-download-job-panel)
- **Draft channel** — A channel not yet long and wide enough to be confirmed (**Confirm bars**, **Confirm width**); no rule reads it; drawn dashed and faded, it may still change. → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)

## E

- **Efficiency ratio (ER)** — Kaufman's ratio |close − close n bars ago| / sum of the absolute bar-to-bar close changes over n bars; 1 = a straight move, 0 = chop. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Evaluation timeframe (Eval TF)** — The timeframe a screener filter is evaluated on: the shortest timeframe of its conditions (Day, Week or Month); always Day when the filter has a strategy condition. → [screener.md](screener.md#key-ideas)
- **Event rule** — A rule that fires only on the bar where something changes, usually by comparing this bar with the previous one (**Bars back** −1). Compare *State rule*. → [constructor.md](constructor.md#rules)
- **Exchange-local time (ET / MSK)** — Every time in the app is shown in the exchange's own clock: New York for US tickers, Moscow for MOEX tickers, never converted to your time zone. → [watchlist-and-data.md](watchlist-and-data.md#16-time-zones-you-see)
- **Executed / not executed signal** — A signal that changed the merged position, versus one vetoed by a stronger signal or one that changed nothing (an entry while already long). → [backtest.md](backtest.md#5-signals-mode)
- **Exit proposed by Helper** — The sell rule the Helper offers for a draft built from a screener filter when you did not name one: a trailing stop at 1.2 × the daily ATR (14 days) below the highest close since the buy. Used only if you accept it; ask to change it at any time. → [watchlist-and-data.md](watchlist-and-data.md#18-help-assistant-helper)

## F

- **Fill at the close of the signal bar** — A signal decided on a bar is filled at that bar's close; the exception is an intrabar stop, filled at the stop line. One share, no commission or slippage. → [backtest.md](backtest.md#11-one-share-filled-at-the-close-of-the-signal-bar)
- **Fired / Not met / Not evaluated (preview)** — Per-rule preview counts: the rule passed; a condition was false; a value could not be computed (the rule is silent). → [constructor.md](constructor.md#preview)
- **Fit half / Check half** — The first and second half (by bars) of a channel in **Parameter stability by channel**: parameters are chosen on the Fit half and checked on the Check half. → [backtest.md](backtest.md#36-parameter-stability-by-channel-optimize-only)
- **Fixed parameter** — A parameter with Min = Max; the optimizer does not sweep it. → [backtest.md](backtest.md#24-strategies-and-parameters)
- **Forward-only update** — A scheduled download that only adds new bars after the stored history and never backfills. → [watchlist-and-data.md](watchlist-and-data.md#34-scheduled-jobs)
- **From my open long (position operands)** — **Value at entry**, **Highest / Lowest since entry**, **Sticky support since entry**, **Trailing ATR stop**: values taken from your open long. LONG only; false while flat or short. → [constructor.md](constructor.md#position)
- **From the last event** — **Value at last event**, **Highest / Lowest since event**, **Bars since event**: values remembered since a market event last happened (not your trade). → [constructor.md](constructor.md#within-and-from-the-last-event)
- **Frozen setup (watch snapshot)** — The copy of a case taken when a watch is created; later edits or deletion of the case do not change the watch. → [watchlist-and-data.md](watchlist-and-data.md#22-the-watch-this-case-dialog)

## G

- **Gap (data gap)** — A run of trading days on which the market's reference ticker has bars and this ticker has none. → [watchlist-and-data.md](watchlist-and-data.md#35-data-check-gaps-delete-refill)

## H

- **Helper (help assistant)** — The AI assistant of the app, opened with **? Help** in the header or Ctrl+/. It answers questions about the app from this user guide, can run backtests and sketch unsaved strategy drafts for you (saving or downloading only after your click), can be wrong and gives no investment advice. → [watchlist-and-data.md](watchlist-and-data.md#18-help-assistant-helper)
- **Helper draft** — A constructed strategy sketched by the Helper and not saved; it becomes yours only when you save it in the Constructor (or click **Save as …** in the chat). → [watchlist-and-data.md](watchlist-and-data.md#runs-made-by-the-helper)
- **Helper run** — A backtest or draft preview the Helper ran, shown as a card with a run id (**AR-…**); **Open in Backtest** re-opens it on the Backtest tab. Kept 90 days. → [watchlist-and-data.md](watchlist-and-data.md#runs-made-by-the-helper)
- **Screen info shared** — The short description of the current screen (tab, visible fields, the last error and warnings) sent to the Helper (an external AI service) with a question; shown above its input, can be turned off per chat. → [watchlist-and-data.md](watchlist-and-data.md#18-help-assistant-helper)
- **Translated by AI** — The mark of a user-guide section shown translated by the app's AI (today into Russian). Labels in bold stay in English; the English text is the reference (**Show English**). → [watchlist-and-data.md](watchlist-and-data.md#translated-guide-pages)

## I

- **IBS (internal bar strength)** — (close − low) / (high − low) of a bar; 0 = closed at the low, 1 = closed at the high. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Importance (η²)** — In parameter screening, the share of the objective's variation explained by one parameter's values. → [backtest.md](backtest.md#37-parameter-screening-and-parameter-profiles-optimize-only)
- **Index duplicate** — A universe member that moves almost exactly like another member (daily return correlation at least 0.995 over a year). It is evaluated but folded under its primary member in results ("dup of") and counted once in run comparisons. → [screener.md](screener.md#how-the-universe-is-built)
- **Indicator chip** — The small box in the Indicators Chart toolbar for one drawn item, with buttons to edit, hide / show and remove it; it also shows the item's state (loading, error, stale, inactive). → [indicators-chart.md](indicators-chart.md#35-indicator-chips)
- **Indicator settings** — The numbers an indicator is calculated with, for example the coverage of a channel. A strategy can set one number for all its rules, and a run can change it. → [constructor.md](constructor.md#indicator-settings), [backtest.md](backtest.md#251-indicator-settings-coverage-min-channel-length-min-age)
- **Indicators Chart** — The tab that draws one ticker's candles for one timeframe and period with indicators, channels, level zones and a volume profile on top. → [indicators-chart.md](indicators-chart.md)
- **Intrabar stop** — A trigger or exit that fires when the price touches its line during the bar and is filled at the line in the backtest; it can be placed as a stop order, but a gap through it fills worse. → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)

## K

- **k × indicator** — A right value of a comparison: a multiple of an indicator of the same kind as the left value: of a distance in price such as ATR or Channel width, of an average volume, or of ATR %. → [constructor.md](constructor.md#k-indicator)
- **Kairi** — Distance of the close from its SMA(n): in % of the SMA (default), as close / SMA, or in ATR(14) multiples. It has no next-bar estimate. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)

## L

- **Late (flag)** — A watch signal that appeared on a bar that was already closed at the previous check: the past was repainted, usually by a data correction or a split. → [watchlist-and-data.md](watchlist-and-data.md#211-signal-feed)
- **Level zone** — A horizontal price band where price has repeatedly reacted: support below the price, resistance above it. → [indicators-chart.md](indicators-chart.md#61-what-a-level-zone-is)
- **Level zone settings** — The numbers that decide which level zones exist, one set per strategy; a run can change them, and the Indicators Chart has its own. → [constructor.md](constructor.md#level-zone-settings)
- **Levels** — The support / resistance zone tracker used by strategies: zones, breakouts, confirmations (retest, runaway, base), failures, support breaks, resistance reached. Runs on any timeframe, on the bars of the run. → [constructor.md](constructor.md#levels)
- **Levels settings** — The numbers of Levels conditions (break buffer, retest, runaway, base, stop buffer, …). Conditions with the same settings share one set; a run can change it. → [backtest.md](backtest.md#253-levels-settings-of-the-conditions)
- **Link (of a filter)** — Uses a screener filter in a strategy rule as a read-only stored copy of one filter version; the rule offers **Update** when the filter gets a newer version. → [constructor.md](constructor.md#filter-link)
- **Link status** — The state of a linked filter: current, newer version available (Update), newer version unreadable, filter deleted, version not found, filter not found. → [constructor.md](constructor.md#link-status)
- **Linked (watch)** — The exchange-local date and time a watch was created. → [watchlist-and-data.md](watchlist-and-data.md#24-the-watchlist-tab)
- **Long leg / short leg** — The long trades and the short trades of a run; P&L and statistics are computed per leg. → [backtest.md](backtest.md#14-long-leg-short-leg-long-only)
- **Long only** — Evaluate only the long leg; **ShortOpen** signals act as long exits. → [backtest.md](backtest.md#14-long-leg-short-leg-long-only)
- **Long PnL** — Sum of the long trades' profit per one share, including an open position valued at the last close. → [backtest.md](backtest.md#42-summary-tab)
- **Long Yield (Actual Yield)** — Long P&L as a percent of the first entry price, annualised over the time spent in the position; simple, not compounded. → [backtest.md](backtest.md#42-summary-tab)
- **LongOpen / LongClose / LongBlock / ShortOpen / ShortClose** — The five signal types; see *Signal type*.
- **Lowest / Highest of N bars (Donchian channel)** — The lowest low (or highest high, or the lowest / highest close) over the last N bars of a timeframe. The two lines together form the Donchian channel; a close above the highest high of the previous N bars is a range breakout. → [constructor.md](constructor.md#indicators)

## M

- **Margin (of a comparison)** — Moves the right value of a comparison by k times an indicator measured in price: "above SMA 50 + 2 × ATR 14" means at least two average ranges above the average. Available in strategies and screener filters. → [constructor.md](constructor.md#margin), [screener.md](screener.md#comparison-conditions--comparison)
- **Market condition** — A condition of a screener filter that reads only an interest rate, such as the US 2Y yield, and numbers. Its value on a day is the same for all tickers, so all tickers whose last price is of the same day get the same answer. On Week or Month a ticker without a price for the last session can get another one. → [screener.md](screener.md#market-condition)
- **Max Drawdown** — Largest peak-to-trough fall of the one-share equity marked to market at every bar close, in price units and in percent of the account value at the peak. → [backtest.md](backtest.md#42-summary-tab)
- **Max zone width** — A level zone setting: a zone does not grow wider than this, as a multiple of ATR. → [constructor.md](constructor.md#level-zone-settings)
- **Merge (signal merge)** — Combining the signals of several strategies (or several rules of one strategy) bar by bar into one position. On each bar the strongest signal wins, by the priority **ShortOpen > ShortClose > LongClose > LongBlock > LongOpen**: exits beat entries, a block beats an entry but not an exit. → [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged)
- **Merged position** — The position that results from the merge: FLAT, LONG or SHORT. → [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged)
- **Min age (channels)** — A number of a strategy: a channel younger than this many bars is skipped and the wider one around it is read. → [backtest.md](backtest.md#251-indicator-settings-coverage-min-channel-length-min-age)
- **Min Bars (channels)** — The shortest allowed channel, in bars; higher gives fewer, longer channels. → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)
- **Min / Max Annual Yield (channels)** — A display filter of a Screener filter that hides channels whose slope implies a yearly decline / rise steeper than the limit; it does not change which channels exist, but a hidden channel cannot be the current one. → [screener.md](screener.md#detector-params)
- **Min channel length** — A number of a strategy: the shortest channel, in bars. → [backtest.md](backtest.md#251-indicator-settings-coverage-min-channel-length-min-age)
- **Min channel width** — The narrowest channel a strategy may read, one number for all its rules, in % of price or as a multiple of ATR. A timeframe can have its own number instead of the common one. Narrower channels are skipped and the wider channel around them is read. In Backtest it can be changed for one run, also for a strategy whose conditions were saved with their own widths. It can be searched in Optimize like a threshold, in one unit per search. → [constructor.md](constructor.md#min-channel-width)
- **Min Width (channels)** — The narrowest channel in the picture, in % of price or as a multiple of ATR (Indicators Chart, Screener filters); no narrower channel is shown or read by conditions (the widest, first channel is always kept). Higher gives fewer, wider channels. → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)
- **Minimal / full indicator set** — Universe members keep only the SMA lengths active filters need (minimal); backtesting a member needs the full set, computed by **Prepare for strategies**. → [screener.md](screener.md#how-the-universe-is-built)
- **Mode A · I already hold it** — Watch mode for a position you already own: a LONG at your date and price is put into the model and the strategies tell you when to sell. → [watchlist-and-data.md](watchlist-and-data.md#22-the-watch-this-case-dialog)
- **Mode C · Wait for an entry** — Watch mode that starts FLAT on the day it is created and reports the model's next entry, then its exit. → [watchlist-and-data.md](watchlist-and-data.md#22-the-watch-this-case-dialog)
- **MOEX ticker (_MOEX suffix)** — A ticker ending in `_MOEX` (e.g. SBER_MOEX) is a Moscow Exchange ticker; tickers without it are US. → [watchlist-and-data.md](watchlist-and-data.md#17-markets-timeframes-and-trading-sessions)

## N

- **Neighbour check** — A refill safety check comparing the source's bars on the stored days around a gap with the stored ones: OK ≤ 0.2 %, SUSPECT ≤ 2 %, refused above. → [watchlist-and-data.md](watchlist-and-data.md#35-data-check-gaps-delete-refill)
- **Next-bar estimate (trigger prices)** — For the bar after the last closed one, the prices at which the model would buy (if FLAT) or sell (if LONG), estimated from the state at the basis bar's close; not a price forecast. Shown in the Watchlist, under Backtest results and in the Constructor preview. → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)
- **Not estimable / not estimated** — The next-bar decision of a strategy or rule cannot be computed in advance (for example Levels, channels, Kairi, another timeframe's value, a two-sided band); it is known only after the bar closes. → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices), [constructor.md](constructor.md#next-bar)
- **Not evaluated (condition)** — A condition's value cannot be computed on a bar (warm-up, missing data, division by zero, …); the rule stays silent on that bar. → [constructor.md](constructor.md#not-evaluated)
- **Not evaluated (screener ticker)** — A data problem (stale data, data gap) prevented a pass / fail decision for a ticker; it is neither PASS nor FAIL. → [screener.md](screener.md#reasons)

## O

- **Off-session bar** — An Hour or 5 Min bar outside the strategy run session; shaded on the chart, no strategy decision is made on it, but it still counts in indicator calculations. → [indicators-chart.md](indicators-chart.md#24-session-shading-hour-and-5-min)
- **Only the current hierarchy** — Channel option of the Indicators Chart: draws the current channel, the wider channels around it and the drafts inside it, and leaves out everything that has ended. → [indicators-chart.md](indicators-chart.md#53-channel-options-and-parameters)
- **Open bar** — A bar whose period is not finished yet (today's bar during the session, the current week or month, or a week / month cut at the **To** date); drawn as a hollow candle. → [indicators-chart.md](indicators-chart.md#25-hollow-candles-and-dashed-line-ends)
- **Operand** — One side of a comparison: a price-bar field, an indicator, a number, a Levels value, a value from the last event or from your open long. → [constructor.md](constructor.md#comparison)
- **Optimize** — A full grid search over each parameter's Min / Max / Step range; every combination is backtested and the one with the highest objective value wins. → [backtest.md](backtest.md#3-optimize-mode)
- **Optimize for (optimization objective)** — The score the optimizer maximises: Long PnL, Calmar, Annual return, Complex yield or Sharpe; always on the long leg. → [backtest.md](backtest.md#32-optimize-for-objective)
- **Overfitting** — Parameters that look best only because they fit the noise of the tested history; likely to fail on new data. → [backtest.md](backtest.md#35-overfitting-read-this-before-trusting-an-optimum)

## P

- **Pane** — A separate chart area under the price chart for indicators on another scale (e.g. RSI 0–100); indicators of the same scale share a pane. Its height is changed by dragging its bottom border. → [indicators-chart.md](indicators-chart.md#26-panes)
- **Parameter profile** — A saved narrowed search space (Min / Max / Step or frozen values) for one ticker, strategy set and timeframe, applied to the Optimize form. → [backtest.md](backtest.md#37-parameter-screening-and-parameter-profiles-optimize-only)
- **Parameter screening** — Sampling the parameter space on the fit half of the root channel to measure which parameters matter and to recommend narrower ranges. Verdicts: **SENSITIVE** (clearly matters), **INSENSITIVE** (indistinguishable from noise, frozen at its best value), **INCONCLUSIVE** (cannot be judged). → [backtest.md](backtest.md#37-parameter-screening-and-parameter-profiles-optimize-only)
- **Parameter stability by channel** — An Optimize option that splits each channel of the current channel chain into a Fit half and a Check half and checks whether the best parameters of the Fit half hold on the Check half. Verdicts: **STABLE**, **UNSTABLE**, **INCONCLUSIVE** (too little data). → [backtest.md](backtest.md#36-parameter-stability-by-channel-optimize-only)
- **Partial (next bar)** — The merged next-bar estimate lacks some strategies' contribution; they may add a signal or block part of the shown range. → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)
- **Percentage point (pp)** — The difference of two percentages: from 4.0 % to 4.1 % is 0.1 pp. → [constructor.md](constructor.md#us-2y-yield)
- **Period before the buy** — For a value of your open long read on a longer timeframe than the strategy runs on (a day on an hourly strategy, a week or a month on a daily one, a month on a weekly one): the day, week or month before the one that contains the buy. Its prices are final at the moment of the buy. → [constructor.md](constructor.md#position)
- **Plateau** — A region where neighbouring parameter values give similar results; a sign of a robust choice, unlike an isolated peak. → [backtest.md](backtest.md#35-overfitting-read-this-before-trusting-an-optimum)
- **Portfolio** — A named, saved list of tickers of one market, used by the Downloader and the scheduled jobs. You can change, create and delete portfolios; "auto" ones (WATCH_US, WATCH_MOEX, UNIVERSE_US) are built by the app and can only be copied. → [watchlist-and-data.md](watchlist-and-data.md#your-own-portfolios)
- **Position-dependent strategy** — A strategy that runs bar by bar on the real merged position, so it can manage a long another strategy opened; a constructed strategy becomes one when a rule reads your open long. → [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged), [constructor.md](constructor.md#position)
- **Prefix (unpack)** — Text added to copied parameter names (`$BuyLow` → `$Chh_BuyLow`) so they do not clash with the strategy's own. → [constructor.md](constructor.md#unpack)
- **Preview (constructor)** — A Backtest of the strategy alone on one ticker, run from the editor, with per-rule statistics; not counted as an attempt. → [constructor.md](constructor.md#preview)
- **Preview (screener)** — Evaluating an unsaved filter now or as of a past New York time, optionally on chosen tickers, without storing a run. → [screener.md](screener.md#preview)
- **Profit/Loss Ratio** — Sum of closed winning trades divided by the sum of closed losing trades. → [backtest.md](backtest.md#42-summary-tab)
- **Period so far** — The current hour, day, week or month built only from the bars that have already happened; it changes until the period ends. A value of a timeframe longer than the run at **Bars back** 0 reads it. → [constructor.md](constructor.md#timeframes)
- **Provisional (forming) week or month (`ᴾ`, prov.)** — The current, unfinished week or month built from its days so far (a Week or Month value at **Bars back** 0 on a shorter run or filter). It changes until the period closes; screener results that use it are marked provisional. → [screener.md](screener.md#key-ideas), [constructor.md](constructor.md#timeframes)
- **Provisional signal** — A watch signal on a bar that has not closed yet; shown greyed and notified only when the bar closes and the signal is still there. → [watchlist-and-data.md](watchlist-and-data.md#23-when-a-watch-checks-and-what-it-checks)
- **Provisional value** — An indicator value computed on an open bar; it will change when the bar closes (dashed line end on the chart). → [indicators-chart.md](indicators-chart.md#25-hollow-candles-and-dashed-line-ends)

## R

- **Reappeared (flag)** — A watch signal that was retracted earlier and is produced again. → [watchlist-and-data.md](watchlist-and-data.md#211-signal-feed)
- **Re-arm** — Levels option: after a stop or support-break exit of the tracker's own virtual long, the zone is re-armed, so a new breakout of it can be bought again. → [constructor.md](constructor.md#levels-settings-block)
- **Reference ticker** — SPY for US and SBER_MOEX for MOEX: their trading days are the market calendar used for data health and gap finding. → [watchlist-and-data.md](watchlist-and-data.md#26-health)
- **Refill** — Filling a data gap from a source in two steps: **Probe** (asks the source, writes nothing) and **Apply** (inserts exactly the probed full days). → [watchlist-and-data.md](watchlist-and-data.md#35-data-check-gaps-delete-refill)
- **Regret** — Check-half objective of the Fit-best parameters divided by the best Check-half objective of any combination. → [backtest.md](backtest.md#36-parameter-stability-by-channel-optimize-only)
- **Repaint** — A change of signals on bars that are already past, caused by data corrections, splits or a bar that had not closed. → [watchlist-and-data.md](watchlist-and-data.md#211-signal-feed)
- **Request key** — The identifier of one constructed strategy version, e.g. `Constructed:12@3`, shown in the editor header. → [constructor.md](constructor.md#editor)
- **Retracted signal** — A recorded watch signal that a later re-run no longer produces; kept struck through, notified only if it had been announced. → [watchlist-and-data.md](watchlist-and-data.md#211-signal-feed)
- **RSI** — Wilder's relative strength index of the close over n bars, 0–100. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Rule** — One line of a constructed strategy: when all its conditions hold on a bar, it emits one signal type on that bar (filled at the bar's close). OR = two rules with the same signal type. → [constructor.md](constructor.md#rules)
- **Rule checklist** — The list of every rule's conditions on a bar (in the tooltip on hover, in the panel under the price chart after a click), with passed / failed / not evaluated. → [backtest.md](backtest.md#rule-values-and-the-rule-checklist-constructed-strategies)
- **Rule value** — A number a condition of a constructed strategy compared, as the strategy saw it on each bar; drawn on the Backtest chart. → [backtest.md](backtest.md#rule-values-and-the-rule-checklist-constructed-strategies)
- **Run comparison (Entered / Exited / Undetermined)** — Changes against the latest earlier run of the same screener filter with a different basis: FAIL→PASS, PASS→FAIL, or not evaluated in one of the two runs. → [screener.md](screener.md#comparison-with-the-previous-run)
- **Run from** — The fixed start date of a screener strategy condition's run on each ticker (or the ticker's first bar, if later). → [screener.md](screener.md#strategy-conditions--strategy)
- **Run TF** — The timeframe the strategy is run on; an operand with **Run TF** follows it, while **5 Min**, **Hour**, **Day**, **Week** and **Month** are fixed timeframes. → [constructor.md](constructor.md#timeframes)

## S

- **Saved case** — A stored configuration (ticker, timeframe, dates, strategies, values, ranges, objective) with its result summary, loadable into the Backtest form and the starting point of a watch. → [backtest.md](backtest.md#61-saved-cases-panel)
- **Saved indicator set** — The list of chips on the Indicators Chart, saved automatically in the browser and restored on the next visit; one set per browser, not shared. → [indicators-chart.md](indicators-chart.md#4-the-saved-indicator-set)
- **Scheduled job** — A daily automatic forward-only download of chosen portfolios at a set exchange-local time. → [watchlist-and-data.md](watchlist-and-data.md#34-scheduled-jobs)
- **Screen run statuses** — QUEUED, RUNNING, DONE (every ticker PASS or FAIL), PARTIAL (some tickers not evaluated), FAILED (the run could not be done), CANCELLED (a stopped preview). → [screener.md](screener.md#run-statuses)
- **Screener** — The tab that evaluates saved filters on every ticker of the universe and lists which tickers pass on the basis day. → [screener.md](screener.md)
- **Screener filter** — A saved, named set of conditions that must all hold, with its own channel window start, detector settings and schedules. Every save creates a new version; each run remembers the version it used. → [screener.md](screener.md#filters)
- **Seed bar** — The first trading bar on or after the **Bought on** day of a mode A watch; the seeded position is placed on it, and percent stops of constructed strategies are measured from its close. → [watchlist-and-data.md](watchlist-and-data.md#22-the-watch-this-case-dialog)
- **Seeded position** — The LONG you enter in a mode A watch (marked "seeded" / "your entry"), put in at the first bar of the trading window; it is not a model signal. → [watchlist-and-data.md](watchlist-and-data.md#22-the-watch-this-case-dialog)
- **Sharpe (per trade)** — Mean over standard deviation of per-trade percent returns, annualised by trades per year; needs at least two trades. → [backtest.md](backtest.md#32-optimize-for-objective)
- **Signal bar** — The bar on which a signal is decided; the trade is filled at that bar's close (stop exits fill at the stop line). → [backtest.md](backtest.md#11-one-share-filled-at-the-close-of-the-signal-bar)
- **Signal type** — What a signal does. Constructor labels with their codes: **Buy** (LongOpen, open a long), **Sell** (LongClose, close the long; while flat it vetoes entries), **Block long entry** (LongBlock, forbid an entry on this bar), **Open short** (ShortOpen, a long exit under **Long only**), **Cover short** (ShortClose). → [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged), [constructor.md](constructor.md#rules)
- **Signals mode** — A Backtest-tab view with one chart per strategy showing its own signals and whether the merge executed them, plus the merged result; no P&L. → [backtest.md](backtest.md#5-signals-mode)
- **Skip last bars (lag)** — Ignores the last n bars of the run in a "since" window; 1 = the line as of the previous bar. → [constructor.md](constructor.md#within-and-from-the-last-event)
- **Slope of the yield (US 2Y yield slope)** — How fast the average of the US 2Y yield rises or falls, in percentage points per day. Above 0: yields are rising; below 0: falling. Its length is in days on every timeframe: "US 2Y yield slope (20 days)". → [constructor.md](constructor.md#us-2y-yield)
- **SMA** — Simple moving average: the mean of the last n closes. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **SMA preparation** — The background computation, started by saving an active screener filter, of the SMA lengths its strategy condition needs but universe members do not have yet. → [screener.md](screener.md#sma-preparation)
- **SMA tilt (SMA slope)** — The slope of the last 5 SMA values (least squares), in % of their average per bar; positive means the SMA is rising. → [indicators-chart.md](indicators-chart.md#33-the-indicators-and-their-formulas)
- **Source** — The data provider a download uses: Yahoo (yfinance), Twelve Data, Alpha Vantage or TradingView for US tickers, MOEX ISS for MOEX tickers. → [watchlist-and-data.md](watchlist-and-data.md#32-download-prices-manual-download)
- **Stale SMA tail** — The stored SMA of a length ends before the stored prices; the SMA line stops early and strategies using it on that range are refused until the tail is calculated (**Calculate tail**). → [indicators-chart.md](indicators-chart.md#37-stale-sma-tail-calculate-tail)
- **Standard deviation** — How widely the closes of the last n bars are spread around their average, in price units. SMA ± 2 standard deviations are the Bollinger bands. → [constructor.md](constructor.md#standard-deviation)
- **Stance strategy** — A strategy that emits a signal on every bar (e.g. long above an average, out below it), acting as a permanent vote in the merge. → [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged)
- **State rule** — A rule true on many consecutive bars (the preview flags it above 20 % of the bars); combined with other strategies, a state Buy re-enters right after their exits. Compare *Event rule*. → [constructor.md](constructor.md#rules)
- **Sticky support since entry** — The exit line of a long based on Levels support zones, starting at the entry; it never moves down. → [constructor.md](constructor.md#position)
- **Stop strategy (post-trade strategy)** — An exit-only strategy (e.g. a percentage stop-loss) that watches any open long, whichever strategy opened it, and closes it when the bar's low crosses its line, filled at the line. → [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged)
- **Strategy condition** — A screener filter condition that runs one of your constructed strategies on every ticker (long only, from **Run from** to the basis day) and checks its state on the basis bar: bought, sold, holding, flat, bought within k bars, or a rule passing. → [screener.md](screener.md#strategy-conditions--strategy)
- **Strategy run (screener)** — One distinct setup of a strategy condition (strategy, version, values, timeframe, run-from date), evaluated over the whole universe; at most 3 per filter. Conditions with the same setup share one run. → [screener.md](screener.md#strategy-conditions--strategy)
- **Strategy run session** — The intraday bars on which strategies make decisions: those that fall, at least partly, into the main session of the ticker's market: 09:30–16:00 New York for US, 10:00–18:50 Moscow for MOEX. The opening bar is included; on Day, Week and Month every bar is in the session. → [indicators-chart.md](indicators-chart.md#24-session-shading-hour-and-5-min)
- **Structure** — The rules, signal types, operators, operand kinds, timeframes and offsets of a constructed strategy. Only you change it; Optimize never does. → [constructor.md](constructor.md#thresholds-axes-and-constraints)
- **Superseded (flag)** — A watch signal replaced by a later signal of the same check. → [watchlist-and-data.md](watchlist-and-data.md#211-signal-feed)
- **Swing bars** — A level zone setting: how many bars on each side a turning point must stand out from. More gives fewer turns, known later. → [constructor.md](constructor.md#level-zone-settings)

## T

- **Template** — A ready strategy definition from which a new constructed strategy (v1) is created; the template itself never changes. → [constructor.md](constructor.md#templates)
- **Threshold** — A number inside a condition (tolerance, a margin's multiple, a Channel line's position, length, constant, channel min / max, strength, Within k, a trailing stop's multiple and ATR length, a Levels setting), however deep it stands. It is a fixed parameter of the strategy unless swept in Optimize or linked to an axis. → [constructor.md](constructor.md#thresholds-axes-and-constraints)
- **Threshold line** — The value a rule compared against, including its tolerance and margin (for example "SMA 100 + 2 %"), or a fixed bound of the condition. → [backtest.md](backtest.md#rule-values-and-the-rule-checklist-constructed-strategies)
- **Touch** — A bar where price reacted at a level zone. Kinds in the zone card: **PIVOT** (a swing high / low at the zone), **FLIP_SUPPORT** (former resistance holding as support), **REJECT_AT_RESISTANCE** (a rejection at resistance from below). → [indicators-chart.md](indicators-chart.md#63-hover-and-select-a-zone)
- **Touch fading** — A level zone setting: how quickly old touches of a zone lose their weight, in bars. → [constructor.md](constructor.md#level-zone-settings)
- **Trade channel** — The channel a constructed strategy's channel condition, Channel line or Channel width read on the bar a trade opened or closed (as known at the previous bar); shown on the Backtest chart with the values the rule compared. → [backtest.md](backtest.md#41-chart)
- **Trade start** — The first day on which positions may open; the bars before it are warm-up. → [backtest.md](backtest.md#15-data-window-trade-start-warm-up)
- **Trades per threshold (T/K)** — Trades of a run divided by the number of swept thresholds / axes; below 10 the best values are likely fitted to noise. → [constructor.md](constructor.md#run-in-backtest)
- **Trading window** — Trade start .. **End Date**: the only period where positions, P&L, drawdown, buy-and-hold and the objective are counted. → [backtest.md](backtest.md#15-data-window-trade-start-warm-up)
- **Trailing ATR stop** — An exit line of a long: the highest close (or high) since entry minus k × ATR of the last bar of its **ATR timeframe** that had ended when the previous bar ended; it never moves down, and the rule sells at the close of a bar that closes below it. Its multiple k and ATR length can be optimized only while it is the strategy's only exit. → [constructor.md](constructor.md#trailing-atr)
- **Trigger line** — One line of a next-bar estimate, e.g. "BUY if close > 780.00" or "stop: SELL if low < 649.01". → [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)
- **Turn fixed parameters into plain numbers** — Unpack option: a parameter with min = max becomes its number in the copied rules; signals do not change and it frees an axis. → [constructor.md](constructor.md#unpack)
- **Tries in this chat** — How many runs the Helper made in one chat on the same ticker, timeframe and period; shown on every card as a reminder that many tries on one period overfit. → [watchlist-and-data.md](watchlist-and-data.md#runs-made-by-the-helper)

## U

- **Unit** — The kind of value an operand has (price, price range, volume, %, ratio, bars, ATR multiples, % a year, pp per day); only values of one unit, or a number, can be compared. → [constructor.md](constructor.md#comparison)
- **Universe** — The ticker list the screener evaluates: about 200 tickers, the top 100 US stocks by market cap and the top 100 ETFs by assets (refreshed monthly), plus manual members. Each run uses the membership valid on its basis day. → [screener.md](screener.md#universe)
- **Universe member** — A ticker of the universe. Source AUTO (from the monthly refresh) or MANUAL (added by you); status ACTIVE (downloaded and evaluated), INACTIVE (dropped out or removed, history kept) or EXCLUDED (excluded by you, never brought back automatically). → [screener.md](screener.md#member-table)
- **Unpack** — Copies the rules and parameters of another constructed strategy, or of a saved optimization case, into the strategy being edited; nothing is saved until **Save**. → [constructor.md](constructor.md#unpack)
- **Unreadable version** — A strategy version saved by a newer application version; it can only be deleted here. → [constructor.md](constructor.md#saving-versions-deleting)
- **US 2Y yield** — The yearly return of a 2-year US government note at today's price, in % a year; sensitive to expected Fed policy. One value per bond-market day. → [constructor.md](constructor.md#us-2y-yield)

## V

- **Value at entry** — An operand value on the entry bar of your open long (on a seeded watch: the seed bar). → [constructor.md](constructor.md#position)
- **Version** — Each saved change of a constructed strategy (or a screener filter) creates a new version; cases, watches, backtest configurations and screener runs keep the version they were made with. → [constructor.md](constructor.md#versions)
- **View A (as seen today)** — On the Backtest chart: channels from one detection over the whole period, with hindsight of how each past channel continued. → [backtest.md](backtest.md#41-chart)
- **View B (as the strategy saw them)** — On the Backtest chart: channels as they were known bar by bar on closed bars: what strategies traded on. → [backtest.md](backtest.md#41-chart)
- **Volume profile** — Horizontal bars showing how much volume traded at each price over the visible bars; green for up bars, red for down bars. → [indicators-chart.md](indicators-chart.md#7-volume-profile)

## W

- **Warm-up** — (1) In a run: the bars between the start date and the trade start, which strategies see and learn from but do not trade on. (2) For an indicator: the number of earlier bars it needs before its first value; history before the **From** date is used for it. → [backtest.md](backtest.md#15-data-window-trade-start-warm-up), [indicators-chart.md](indicators-chart.md#34-warm-up-and-the-from-date)
- **Watch** — A forward test of a saved case: its ticker, timeframe, strategies and parameters are frozen, re-run after every data download, and every new BUY / SELL on a closed bar is notified. Day, Week and Month, long-only cases only. → [watchlist-and-data.md](watchlist-and-data.md#2-watchlist)
- **Watch health** — **OK**, **Stale** (this ticker's data is behind the market's reference ticker), **Data not updated** (the whole market's download did not run), **Error** (the last check failed). → [watchlist-and-data.md](watchlist-and-data.md#26-health)
- **Watch notification** — One inbox entry per check that has news: New signal, Signal withdrawn, Watch broken, Info. → [watchlist-and-data.md](watchlist-and-data.md#210-notifications-and-toasts)
- **Watch status** — **ACTIVE** (evaluated), **PAUSED** (not evaluated, can be resumed), **CLOSED** (stopped for good, history kept), **BROKEN** (its setup can no longer run). → [watchlist-and-data.md](watchlist-and-data.md#25-watch-statuses)
- **WATCH (US) / WATCH (MOEX)** — The automatic portfolios of the tickers of your active and paused watches, and the system download schedules that update them daily (16:45 ET / 00:30 MSK). → [watchlist-and-data.md](watchlist-and-data.md#34-scheduled-jobs)
- **Week so far** — The *period so far* of a week: on a daily chart, the current week built from its days up to that day; it changes until the week closes. → [backtest.md](backtest.md#rule-values-and-the-rule-checklist-constructed-strategies)
- **WFE (walk-forward efficiency)** — Annual return on the Check half divided by annual return on the Fit half, for the Fit-best parameters. → [backtest.md](backtest.md#36-parameter-stability-by-channel-optimize-only)
- **Win rate (closed)** — Share of closed trades with a profit; an open position is not counted. → [backtest.md](backtest.md#43-performance-tab)
- **Within (the last k bars)** — True when a market event happened on this bar or on any of the k − 1 bars before, counted in bars of the run. → [constructor.md](constructor.md#within-and-from-the-last-event)

## Y

- **Yield interval** — A stretch of time in which US 2Y yields are counted as rising or as falling, as known on each bar. It begins some days after the true top or bottom. A trade belongs to the interval of its entry. → [indicators-chart.md](indicators-chart.md#yield-intervals), [backtest.md](backtest.md#intervals-tab)

## Z

- **Zone join distance** — A level zone setting: how near a new turning point must be to join an existing zone, as a multiple of ATR. Smaller gives more separate zones. → [constructor.md](constructor.md#level-zone-settings)
- **Zone map as of To** — The level zones as they stand on the last closed bar up to the **To** date, built from the ticker's whole history up to that bar. → [indicators-chart.md](indicators-chart.md#61-what-a-level-zone-is)
- **Zone strength** — A score of how significant a level zone is; it grows with the number and weight of the reactions (touches) at it. Higher means a stronger level. → [indicators-chart.md](indicators-chart.md#61-what-a-level-zone-is)
