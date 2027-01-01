# Strategy Backtester (Backtest tab)

The **Strategy Backtester** tab (address `#/backtest`) runs trading strategies on the price history of one ticker and shows the trades, the P&L, the drawdown and the charts. Use it to test a strategy with fixed parameters (**Backtest**), to search for the best parameters (**Optimize**), or to see what each strategy signalled on its own and how the signals were combined (**Signals**). Strategies you build in the Strategy constructor are run here too (see [constructor.md](constructor.md)).

The screen has two columns: the form on the left (mode, ticker, time frame, saved cases, dates, strategies and their parameters, the run button) and the results on the right.

---

## 1. How a run works (business rules)

These rules apply to every mode. They explain most "why did it trade there / why no trade" questions.

### 1.1 One share, filled at the close of the signal bar

- A run trades **one share** of the ticker. There is no position sizing, no compounding, no commission and no slippage. P&L is in price units per share (dollars for US tickers, roubles for MOEX tickers).
- A signal is decided on a bar's **close** and filled **at the close of that same bar** (the "signal bar"). The next trade can only happen on a later bar.
- Exception: **stop exits** (for example **SimpleStoplossStrategy**, **DropFromPeakStrategy**, **StopLossLessThanPrevMinExtremumStrategy**, and stop rules of constructed strategies marked as intrabar stops) trigger when the bar's **low** goes below the stop line and are filled **at the stop line**, not at the close. In real trading a gap down through the stop fills worse than the backtest shows.
- Strategies see only data up to the current bar (no look-ahead). An indicator that needs N bars of history gives no signal until it has them.

### 1.2 Bars, time frames, sessions

- **Time Frame** options: **5 Min**, **Hour**, **Day**, **Week**, **Month**. All strategies of a run use the run's time frame. When a constructed strategy of the form can't run on a time frame, its option reads "(not for these strategies)". If you choose it, an amber line under **Time Frame** names the strategy, the rule and the condition, and the time frames that fit; the run does not start until you pick another one.
- **Hour** and **5 Min** runs decide only on bars of the market's main session: 09:30–16:00 New York for US, 10:00–18:50 Moscow for MOEX. The opening bar counts: a strategy can enter or exit at its close. On MOEX the last Hour bar with decisions is the one stamped 18:00. Bars outside the session still count in the indicators. Hour and 5-minute results made before this rule can differ from new ones: see [indicators-chart.md](indicators-chart.md#24-session-shading-hour-and-5-min).
- Bar times are in the exchange's own time zone: New York for US tickers, Moscow for tickers ending in `_MOEX`. Dates in the form (start, end, trade start, "today") are calendar days of that exchange.

### 1.3 Signals and how several strategies are merged

Each strategy emits signals of five types:

| Signal | Meaning |
|---|---|
| **LongOpen** | Open a long on this bar (nothing happens while already long). |
| **LongClose** | Close the long on this bar. While flat, it vetoes entries of the other strategies on that bar. |
| **LongBlock** | Do not enter long on this bar. It never opens or closes a position; a held position is kept. |
| **ShortOpen** | Open a short. With **Long only** ticked it acts as a long exit. |
| **ShortClose** | Cover the short on this bar. |

When you select several strategies, they are combined bar by bar into one **merged position** (FLAT, LONG or SHORT). On each bar exactly one signal wins, by this priority (strongest first):

**ShortOpen > ShortClose > LongClose > LongBlock > LongOpen**

Consequences a trader should know:
- An exit beats an entry. If strategy A says LongOpen and strategy B says LongClose on the same bar, there is no entry (or the long is closed).
- A **LongBlock** filter stops entries on that bar but does not force an exit.
- A strategy that emits a signal on every bar (a "stance", e.g. "price above its average = LongOpen, below = LongClose") acts as a permanent vote: while it says LongClose, nobody else can enter.
- A strategy with no signals at all in the whole range is skipped, so it does not veto the others.
- Stop strategies (post-trade strategies such as **SimpleStoplossStrategy** and **DropFromPeakStrategy**) act on the merged position: they watch any long, whichever strategy opened it.
- Some strategies are **position-dependent**: they run bar by bar on the real merged position (for example their exit rules look after a long that another strategy opened). The **Signals** mode labels them **position-dependent**.
- A signal that did not change the merged position (vetoed by a stronger signal, or an entry while already long) is "not executed". The **Signals** mode shows executed and not-executed signals separately.

### 1.4 Long leg, short leg, Long only

- The merged signals are split into a **long leg** (long trades) and a **short leg** (short trades). P&L, trade counts and yields are computed per leg.
- A reversal (ShortOpen while long, or LongOpen while short) closes one leg and opens the other on the same bar.
- **Long only** ticked: only the long leg is evaluated; ShortOpen works as an exit from the long, there are no short trades, and all short figures are hidden.
- Most strategies never emit ShortOpen, so the short leg is often empty.
- The optimizer, the drawdown figures and all objective functions use the **long leg only**.

### 1.5 Data window, trade start, warm-up

- **Start Date** .. **End Date** is the data window: all strategies walk these bars and build their history (indicators, channels, levels).
- **Trade start** (optional): positions may open only from this day. Bars between the start date and the trade start are **warm-up**: strategies see them but nothing is executed there. The position at the trade start is always flat (except a watch run with a seeded position, see 6.2).
- P&L, drawdown, buy-and-hold, yields and the optimizer's objective are computed only over the **trading window** (trade start .. end date).
- Without a trade start, the trading window is the whole range and a strategy's own warm-up (for example **WarmupBars**) simply means no trades in the first bars.
- An open position on the last bar is valued at the last close (marked to market); see 4.2 for where it is counted.

---

## 2. The form

### 2.1 Mode switch: Backtest / Optimize / Signals

**Purpose**: choose what the run button does.

| Button | What it does |
|---|---|
| **Backtest** | Runs the strategies once with the values in the form. Button: **Run Backtest**. |
| **Optimize** | Grid-searches the parameter ranges (**Min** / **Max** / **Step**) for the best combination. Hint: "Set Min/Max/Step for each parameter to grid-search the best combination." Button: **Run Optimization**. |
| **Signals** | One chart per strategy with its own signals, plus the merged result. No P&L. Hint: "One chart per strategy with its own signals, and the merged result below. No PnL." Button: **Show Signals**. |

**Behavior**
- Switching mode clears the results on screen. The form (ticker, dates, strategies, values and ranges) is kept.
- While an optimization or screening job is running, **Backtest** and **Signals** are disabled (tooltip "An optimization is running — stop it or wait for it to finish").
- After an optimization, the form still holds the old values, not the best ones. To backtest the best combination see FAQ "How do I backtest the best parameters".

### 2.2 Ticker, time frame, long only

| Label | Meaning | Default / range | Effect |
|---|---|---|---|
| **Ticker** | Symbol to test. Type it or pick from the suggestion list of tickers with data. MOEX tickers end in `_MOEX`. | SPY | Changing it clears results, the watch run and a loaded stability result. |
| **Time Frame** | Bar size of the run: **5 Min**, **Hour**, **Day**, **Week**, **Month**. | Day | All strategies run on it. Changing it clears results. |
| **Long only** | "Ignore short signals; only the long leg is evaluated." | off | See 1.4. |
| **Optimize for** (Optimize only) | Objective the optimizer maximises. | **Long PnL** | See 3.2. |

### 2.3 Date Range and Trade start

| Label | Meaning | Default | Notes |
|---|---|---|---|
| **Start Date** | First bar loaded. | 2023-01-01 | Cannot be after the end date. |
| **End Date** | Last bar loaded. | the exchange's today | |
| **Trade start** | "Positions open only from this day; earlier bars are warm-up." | follows Start Date | **Reset** = "Trade from the start date (no warm-up)". Must lie between start and end. |
| **Last Month**, **Last 3 Months**, **Last Year**, **Last 3 Years** | Quick ranges ending on the exchange's today. | | Set both dates. |

**Behavior**
- Until you change **Trade start**, it follows the start date and the run has no warm-up.
- If you move the dates so that the trade start falls outside them, it is moved to the nearest bound and the hint "Trade start moved to YYYY-MM-DD to stay inside the date range" appears.
- Pressing Enter in a date field does not start a run.
- When a run has a trade start, the result shows **Trading window:** first window bar → last bar · warm-up from first loaded bar, and the warm-up part of the charts is shaded.

### 2.4 Strategies and parameters

**How to add a strategy**
1. Open the **Add a strategy…** dropdown under **Strategies**.
2. Pick one. It appears under **Configure Strategies** with its default values, and the line under the dropdown names it: "Selected: ChannelQuartileStrategy". The dropdown itself goes back to its first line, now **Add another strategy…**: it only adds.
3. Add more strategies to combine them (merge rules in 1.3); the line lists all of them. **Remove** takes one out; clicking its header collapses / expands it.

The dropdown has two groups when constructed strategies exist: **Strategies** (built-in) and **Constructed strategies** (your own, shown as "Name · vN", "· template" when created from a template). A strategy you already added has a ✓ and cannot be picked again, so its numbers are not reset by accident. To return to the default values, press **Remove** and add it again. For your own strategies each version counts separately: when an older version is selected (for example from a saved case), **Selected** shows that version, and the current one can still be added.

**Parameters in Backtest and Signals mode**: one number per parameter (the value used). Hover the ⓘ next to the name for its description. Built-in strategies also show a time-frame selector per parameter; it is reset to the run's **Time Frame** whenever that changes, and the run always uses the run's **Time Frame** whatever it shows.

**Parameters in Optimize mode**: each parameter has **Min**, **Max** and **Step**:
- **Min**: "Lower bound of the grid-search range tried for this parameter."
- **Max**: "Upper bound of the grid-search range tried for this parameter."
- **Step**: "Increment between successive values tried within the Min–Max range."
- **Min = Max** fixes the parameter: it is not swept. This is how you exclude a parameter from the search.
- A fixed parameter is one number: change its value in Backtest, and in Optimize its **Min** and **Max** are that number too. A range (**Min** below **Max**) stays as it is when you change the value, also when **Apply params** or **Apply as Backtest values** changes it.
- In Optimize, **Min** above **Max**, or a **Step** of 0 or below in a range, shows a red line at the parameter. So does a number outside its limits, but only for the [indicator settings](#251-indicator-settings-coverage-min-channel-length-min-age), **Confirm bars**, **Confirm width** and **Min channel width**, or for an axis that sets one of them. The limits of other parameters are not checked here. **Run Optimization** and **Screen parameters** do not start until it is corrected.

**Built-in strategies** (the list comes from the server; descriptions are those of the parameter tooltips):

| Strategy | What it does | Parameters |
|---|---|---|
| **BuyAndHoldStrategy** | Buys on the first bar and holds to the end. Useful as a reference. | none |
| **BuyCloseHigherPrevClose** | LongOpen when the close is above the previous close; ShortOpen when below. | none |
| **BuyCloseHigherSellCloseLessMin** | LongOpen when the close is above the previous close; ShortOpen when the close is below the previous bar's low. | none |
| **StopLossLessThanPrevMinExtremumStrategy** | Exit: closes the long when the low falls below the previous swing low (filled at that level). | none |
| **SimpleStoplossStrategy** (stop) | Closes the long when the low falls below entry × (1 − StopLossPercent/100); filled at that line. | **StopLossPercent** (5; range 1..15 step 1) |
| **DropFromPeakStrategy** (stop) | Closes an open long when price drops **DropPercent** % below the highest high of the last **LookbackPeriod** bars; filled at that line. | **LookbackPeriod** (10; 2..65), **DropPercent** (5; 1..20 step 0.5) |
| **MeanReversionStrategy** | Long when price is stretched below its rolling mean (Z-score) with RSI and volume confirmation; exits on the opposite stretch. Position-dependent. | **lookback**, **zEntry**, **zExit**, **rsiBuy**, **rsiSell**, **volumeFactor**, **rsiLength** (see tooltips) |
| **ChannelQuartileStrategy** | Long-only strategy that trades the price position inside a price channel, with a trailing stop. Position-dependent. | see [ChannelQuartileStrategy parameters](#channelquartilestrategy-parameters) |
| **CausalChannelBreakoutStrategy** | Buys down-leg pullbacks inside an up-trending channel and exits when the following recovery leg rolls over. Channels are recognised as the backtest walks forward, using only data available at each bar. | **MinBars**, **CoveragePct**, **MinWidthPct**, **MinAnnualYieldPct**, **MaxAnnualYieldPct**, **WarmupBars**. In Optimize all six start fixed (Min = Max): to search one, type its **Min** and **Max**. With no range Optimize runs a single combination, and **Parameter screening** of this strategy alone says "Nothing to screen — every param is fixed (min = max)." |

Channel parameters (**MinBars**, **MinWidthPct**, **CoveragePct**, yield limits) change which channels are recognised: larger minimum length / width gives fewer, longer channels; the widest channel is always kept, even when it is narrower than **MinWidthPct**. **CoveragePct** is how much of the bars' highs and lows a channel must contain (0.95 = 95 %); the rest may stick out. See [indicators-chart.md](indicators-chart.md#51-what-a-channel-is) for what channels are. Fractions, not percents: **MinWidthPct** 0.05 = 5 %, **MinAnnualYieldPct** −2.0 = −200 % (any value ≤ −1.0 means "no floor").

#### ChannelQuartileStrategy parameters

The strategy works with the position of the close in a channel: 0 = on the lower line, 0.5 = the middle, 1 = on the upper line.
- *Buy* (all must hold): the channel rises; the close is in its lower part; the close is above the stop; the SMA rises *or* the close is a new N-bar high; the larger channels have the required direction.
- *Exit* (any one, checked in this order): the close is below the stop; the channel no longer rises; the close is in the upper part of the channel *and* the SMA falls or the close is a new N-bar low.
- While there is no position and the channel does not rise, the strategy votes **LongClose**: no other strategy can open a long on that bar (see [1.3](#13-signals-and-how-several-strategies-are-merged)).

| Parameter | Meaning | Default; range |
|---|---|---|
| **BuyOffsetPct** | Buy only when the position is below 0.5 − this value (0.10 = below 0.40). A fraction of the channel width. | 0.10; 0..0.30 step 0.05 |
| **SellOffsetPct** | The upper-part exit needs a position above 0.5 + this value (0.10 = above 0.60). A fraction of the channel width. | 0.10; 0..0.30 step 0.05 |
| **StopPct** | Distance of the stop below the lower line, as a fraction of the channel *width*, not of the price. 0 = on the line. | 0.10; 0..0.30 step 0.05 |
| **MinFrontierBars** | Minimum age of the channel, in bars. A younger current channel is replaced by the larger channel around it; when none is old enough, there is no signal on that bar, the stop included. | 30; 10..40 step 10 |
| **SmaLength** | Length of the SMA that confirms the timing. | 5; 5..9 step 4 |
| **N** | Number of previous bars for the new high / new low, by closes. | 5; 5..9 step 4 |
| **ParentDirectionReq**, **GrandparentDirectionReq** | Direction the next larger channel (and the one above it) must have for a buy: 1 = rising, −1 = falling, 0 = not checked. With 1 or −1 that channel must exist. | 0; −1..1 step 1 |
| **StopRatchet** | 1 = the stop only moves up; 0 = it follows the lower line and can also move down. | 1; 0..1 step 1 |
| **CoveragePct**, **MinBars**, **MinWidthPct**, **MinAnnualYieldPct**, **MaxAnnualYieldPct** | Channel parameters, see above. A **MaxAnnualYieldPct** of 100 or more means "no upper limit". | 0.95; 5; 0.05; −2.0; 100, fixed (Min = Max) |
| **WarmupBars** | Bars at the start of the run without any signal. | 120, fixed (Min = Max) |

### 2.5 Constructed strategies in the Backtest form

A strategy built in the Strategy constructor (see [constructor.md](constructor.md)) is used here like any other strategy: pick it from **Constructed strategies** in the dropdown. In the form it shows:
- its name, a version badge **vN** and the word **constructed**. Selecting it pins that version; later edits in the constructor create new versions and do not change a running form or saved cases.
- **new version vN available — update?**: a newer version exists. Click to replace the pinned version with the current one; its parameters take that version's default values. Never automatic.
- **deleted**: the strategy was deleted in the constructor ("Not in the list of strategies: deleted in the constructor").
- an attempts line: "N versions · vX on TICKER TF: B backtests, O optimizations" (how many times this version was run on this ticker and time frame; previews and Signals are not counted). It reminds you how much searching has been done on the same data.
- **Min channel width:** every constructed strategy whose own rules read a channel has it as a parameter, first in the group **Strategy settings**: "Min channel width, %" (or "Min channel width, × ATR"; an own number of a timeframe is "Min channel width, Week, %"). The unit is in the label and cannot be changed here. For a strategy saved before the setting existed, the box shows the width its conditions were saved with. Leave it and the result is the same as before. Change it and all rules of this run, entries and exits, read channels from the new width; the saved strategy does not change. If its conditions were saved with different widths, the box is empty and says so, for example "5 % and 10 %, set in each condition. A number here is used for all of them."; clear the box to return to them. In Optimize such an empty field needs both **Min** and **Max**, or neither. It is fixed at the strategy's number; in Optimize it sits in **fixed thresholds (n)**, where you can type a range for one run without a new version. If you linked it to an axis in the Constructor (**$MinChannelWidth**), it is listed under **Axes (linked parameters)** instead, with the axis range. Tooltip: "The narrowest channel the strategy may read, for all its rules. In Optimize every value may read other channels. Neighbouring values can give very different results: then the best one is not reliable." For a strategy saved before the setting existed, the tooltip starts with one more part, for example: "This strategy was saved with 10 % in the Channel detector of each condition. Change it here to use another width for all its rules in this run; the saved strategy stays as it is." or, with different widths, "The conditions of this strategy were saved with 5 % and 10 %. Type a number to use one width for all its rules in this run; the saved strategy stays as it is." A value or range outside the limits shows a red line at the row before the run: "Min channel width must be 1 × ATR or more.", "Min channel width: Min and Max must be from 0 to below 100 %.", "Min channel width can take at most 40 values in one search. Use a larger step." A case saved before the number became a parameter opens with the strategy's own number as its "Min channel width" parameter, like any other parameter.
- **Confirm bars** and **Confirm width (× ATR)**: right after **Min channel width**, for the same strategies. They say how long and how wide a new channel must be before the rules read it (see [Confirm bars and Confirm width](constructor.md#confirm-bars-and-confirm-width)). The boxes show the strategy's numbers; a strategy saved before the setting existed shows 10 and 5. Leave them and the result is the same as before. Change them to try other numbers in this run; the saved strategy does not change. Conditions of a linked filter keep the filter's numbers. In Optimize both are fixed and stand in **fixed thresholds (n)**, where you can give them a **Min**, **Max** and **Step** for one run without a new version. If you linked a number to an axis in the Constructor (**$ConfirmBars**, **$ConfirmWidth**), it is listed under **Axes (linked parameters)** instead. How to search them and what it costs: [3.2.1](#321-searching-confirm-bars-and-confirm-width). A wrong number shows a red line: "Confirm bars must be a whole number, 5 or more.", "Confirm width must be 1 × ATR or more.", and for a range, for example, "Confirm bars: Min and Max must be whole numbers, 5 or more.", "Confirm bars: Step must be a whole number.", "Confirm width: Min must be 1 × ATR or more."
- **Coverage, %**, **Min channel length, bars** and **Min age, bars**: after the confirmation numbers, for the same strategies. See [2.5.1](#251-indicator-settings-coverage-min-channel-length-min-age).
- **Level zone settings**: a closed line for strategies whose own rules read levels, with ten settings that decide which level zones exist. See [2.5.2](#252-level-zone-settings).
- **Levels settings**: a closed line under a rule with Levels conditions, with the numbers of those conditions. See [2.5.3](#253-levels-settings-of-the-conditions).
- *Min channel width of several timeframes.* When a run reads channels of several timeframes, a grey line under the number names those that use it: "For Hour, Day and Week channels.".
  - **+ Own number** gives one timeframe its own number for this run; the saved strategy does not change. The new box is empty and shows the common number in grey: empty means the common number. **Remove** under it takes it away.
  - A number stored in the strategy has no **Remove**. Clear its box, and the common number is written there.
  - Only the numbers this run uses are shown. The others are listed in one line, for example "Not used in this run: Hour 1 %.", and keep their values when you change **Time Frame** and back. In Optimize an unused number is not searched, even if it has a range. For a linked number the axis says "$MinChannelWidthHour is not used in a run on Day: every value gives the same result."
- *The width condition and Min channel width move together.* Channels narrower than Min channel width are never read, so a condition "width at least 5 %" adds nothing while channels are searched from 10 %. In Backtest and Signals:
  - Set the width condition of a Buy or Sell short rule below Min channel width, and Min channel width goes down to the same number. A green note under the condition says so ("Min channel width is now 5 % too (was 10 %): channels are searched from 5 %. …"); **Undo** takes it back, ✕ only closes the note. Raise the condition again and Min channel width follows, but never above the number it had before.
  - The number that moves is the one the condition's timeframe uses: its own number, or the common one. When the common number serves several timeframes, the note names them ("… is now 1 % too (was 5 %), for Hour, Day and Week channels: …") and offers **Change only Hour**, with the timeframe of the condition: Hour gets its own number and the other timeframes keep the old one. **Undo** then takes back the whole move.
  - Lower Min channel width below a condition that added nothing, and the condition goes down with it, with a note under Min channel width and **Undo**.
  - A condition *above* Min channel width is a filter of its own and stays: with 5 % and "at least 10 %" the rule gives no signal while the channel is 5 to 10 % wide.
  - Conditions of Sell, Cover short and Block rules, "at most" conditions, linked filter conditions, numbers linked to an axis and conditions in another unit never move.

  In both cases of a move the rules read other channels, so entries and exits change. The numbers move when you leave the box, press Enter or start the run; the box that moved is outlined for two seconds. Opening a saved case never moves a number. A grey line under a width condition explains how it relates to Min channel width, for example "Min channel width is 10 %, so this is true almost always."; when the condition is lower, the button **Use 5 % as Min channel width** (with your number) sets it.

  In Optimize only one direction moves by itself:
  - Type a **Min** of Min channel width below a condition that added nothing, and the condition goes down to that **Min**, as in Backtest. For example, both are 10 % and you type **Min** 8: the condition in R1 becomes 8 %, and a green note under Min channel width says "The width condition in R1 is now 8 % (was 10 %), so only Min channel width is searched." The condition itself may be inside the closed **fixed thresholds (n)** list. **Undo** returns the condition to 10 % and keeps the range you typed.
  - The same conditions can move as in Backtest, and only fixed ones (**Min** = **Max**): a condition with its own range never moves. An own number of a timeframe moves only the conditions of that timeframe. Nothing moves while the range is not complete, has **Min** above **Max** or is outside the limits; the condition moves when the range becomes right. Clearing a box moves nothing either.
  - A condition *above* Min channel width stays, also one you raised again after a move. If it lies inside the searched range (above **Min**, not above **Max**), a line under Min channel width says which rule then gives no signal; press **Use 4 % in R1** there (with your lowest value and your rule), so that the condition does not block signals. **Undo** takes the whole click back. For a condition above **Max** there is no such line.
  - A condition typed *below* Min channel width moves nothing. If you search it there, those values give almost the same result; press **Search Min channel width instead** under the condition to search the width itself: Min channel width takes the range and the condition is fixed at its lowest value.
  - Opening a case, switching the mode and an Optimize result never move a number.
- **Axis constraints:** listed under the parameters. If the current values (Backtest) or any grid point (Optimize) breaks one, a red line says so and the server will refuse the run: "The grid has a violating point: … narrow Min / Max so that every pair satisfies it."
- Parameters grouped by rule (**Rule R1 · Buy**, **Rule R2 · Sell**, …; inside it by condition number, "2 · Width, % of price, min"; the length of a US 2Y yield average is in days on every timeframe: "1 · left length, days") and **Axes (linked parameters)**. An axis (name starting with `$`) is one parameter shared by several thresholds, swept as one. Thresholds are fixed by default (Min = Max = the rule's value); in Optimize they are collapsed into **fixed thresholds (n)**: "Thresholds that are not axes and have Min = Max: not swept. Open to give one a range." (when a run is refused because of a number in this list, the list opens by itself and the message stands under that number)
- Constructed strategies have no per-parameter time-frame selector: each condition carries its own time frame.

On the result's **Summary** tab a **Constructed strategies** card shows "Thresholds in sweep: K · trades: T · T/K = x". Below 10 trades per swept threshold it warns: "Fewer than 10 trades per threshold in sweep (T trades for K thresholds): the best values are likely fitted to noise. …"

#### 2.5.1 Indicator settings: Coverage, Min channel length, Min age

These are numbers the channels of the strategy are calculated and read with. They stand in the group **Strategy settings** of a constructed strategy whose own rules read a channel. You can change them for a run in Backtest and Signals and search them in Optimize. A change holds for all rules of the run, entries and exits, and wins over the number stored in a condition. The saved strategy does not change; a saved case keeps the changed number. Conditions of a linked filter keep the filter's own numbers.

- **Coverage, %** (above 50, up to 100): the share of the bars' highs and lows a channel must contain. Lower gives narrower channels with more bars sticking out. It is very sensitive: one percent more or less gives another current channel on about one daily bar in seven.
- **Min channel length, bars** (2 to 1000, whole): the shortest channel. With usual settings it changes almost nothing, because a channel must first be confirmed. Searching it is rarely useful.
- **Min age, bars** (0 to 500, whole): a younger channel is skipped and the wider one around it is read.

*What the box shows.* The number of the strategy, or the one all its conditions have. Leave it and the result is the same as before. If the conditions have different numbers, the box is empty and a grey line says so, for example "10 bars and 30 bars, set in each condition. A number here is used for all of them." Clear a box you changed to return to the strategy's number, or to the numbers of its conditions.

In Optimize the three are fixed and stand in **fixed thresholds (n)**. Open it and type **Min**, **Max** and **Step** to search one. In an empty box the first number you type fills both **Min** and **Max**; then change the other one. Clearing **Min** or **Max** removes the range. What a search costs: [3.2.1](#321-searching-confirm-bars-and-confirm-width).

If a number is linked to an axis, it has no box of its own: change the axis under **Axes (linked parameters)**. A wrong number shows a red line, for example "Coverage must be above 50 and at most 100 %." or "Min age must be a whole number from 0 to 500 bars."

*Do not trust a single best value.* Neighbouring values can give quite different trades. Search one or two of these numbers at a time, look at the neighbours of the best value, and check it on another period and other tickers.

#### 2.5.2 Level zone settings

They decide which level zones exist, for all rules of the run. What each of the ten does: [Level zone settings](constructor.md#level-zone-settings). They stand in the group **Strategy settings** of a constructed strategy whose own rules read levels, under one line that is closed at first. The line names the numbers that are not the defaults: "Level zone settings: default settings" or "Level zone settings: Swing bars 4". Click it to open or close the group. It opens by itself when a number in it is wrong.

- *Change one for a run* in Backtest or Signals: type the number. The saved strategy does not change; a saved case keeps the number. Leave them all and the result is the same as before. Clear a box to return to the strategy's number.
- *In Optimize* all ten are fixed and stand in **fixed thresholds (n)**. Open it, open the group, and type **Min**, **Max** and **Step** to search one. The closed line then reads, for example, "Level zone settings: Swing bars 4–6".
- **Use week swings** is a list, **Yes** or **No**, also in Optimize. It is never searched: run the search once with each.
- A number linked to an axis has no box here: change the axis under **Axes (linked parameters)**.
- A wrong number shows a red line, for example "Swing bars must be a whole number from 2 to 20 bars."
- "Too many level zones to calculate: …": extreme numbers on a long history. A run is refused, Optimize skips such combinations and counts them in the log. Which numbers to change: [Too many level zones](constructor.md#too-many-level-zones).

*Do not search neighbouring values without a check.* The next value of one of these numbers can give quite different zones and trades, so the best value of a search is often chance. Search one or two at a time, look at the neighbours of the best value, and check it on another period and other tickers.

#### 2.5.3 Levels settings of the conditions

They decide what the Levels conditions do with the zones: break buffer, retest, runaway, base, stop buffer and so on. What each one does: [Levels](constructor.md#levels). They are fixed at the numbers in the rules.

- *Where.* One closed line under the rule of the first condition that uses them. It names all conditions with these settings, rule and condition number: "Levels settings · R1 · 1, R2 · 1, R3 · 1: as in the rules". After a change it names the changed numbers instead of "as in the rules".
- *One set, one number.* Conditions with the same settings share the set, so a number typed here is used in all of them. Conditions with other settings, or with other links to axes, have a line of their own.
- *Change one for a run* in Backtest or Signals: open the line and type the number. The saved strategy does not change. Clear the box to return to the number in the rule; while the box is empty it shows that number in grey.
- *In Optimize* they stand in **fixed thresholds (n)**. Type **Min**, **Max** and **Step** to search one. Most of them need the levels calculated again for every value, which takes long on 5 Min bars: search one or two at a time.
- A number linked to an axis has no box here: change the axis under **Axes (linked parameters)**.

### 2.6 Run button and form errors

The button reads **Run Backtest**, **Run Optimization** or **Show Signals**; while working: **Processing…**, **Finding channels… N %** (see 2.7), **Optimizing… N %** or **Screening… N %**.

The button is disabled when no strategy is selected, while a run is in progress, or when a loaded case cannot run.

Errors shown under the button (and the previous result is cleared):

| Message | Meaning / what to do |
|---|---|
| **Ticker is required** | Enter a ticker. |
| **Start date must be on or before end date** | Fix the dates. |
| **…: Min must not be above Max.** (for **Confirm bars** and **Confirm width**: **…: Max must not be below Min.**) / **…: Step must be above 0.** / a number outside the limits of an indicator setting, **Confirm bars**, **Confirm width** or **Min channel width** | Optimize only. The search does not start; the text names the parameter. The same red line stands at the parameter, and its strategy and **fixed thresholds (n)** open if it was hidden there. Correct the number and start again. A fixed parameter (**Min** = **Max**) may have any **Step**. |
| "The multiple can be optimized only when this trailing stop is the strategy's only exit. …" and the same for its ATR length | Optimize only: a trailing ATR stop has a range, but the strategy can also sell in another way. The search does not start. Set **Min** = **Max**, or do what the second sentence says. See [Trailing ATR stop](constructor.md#trailing-atr). |
| **Trade start must be inside the date range** | Move the trade start or press **Reset**. |
| **channel timeframe must not be coarser than the strategy timeframe** | In **Parameter stability by channel**, pick a channel time frame equal to or finer than the run's. |
| **Backtest failed: …** / **Signals failed: …** / **Optimization failed: …** | The server refused or failed the run; the text says why (for example missing price data, a trade start with no bars after it: "no price bars in the trading window", a removed strategy, an invalid constructed-strategy value). For constructed strategies an extra hint line explains the fix. |
| **Failed to load available strategies** | The server did not answer; reload the page later. |
| A message mentioning **prepare for strategies** | The ticker is a screener-universe ticker that has only the minimal indicator set. A box offers **Prepare for strategies**: it computes the full set (≈ 10–30 s), then run again. |
| **This case cannot run: …** | A loaded case uses a deleted or removed strategy. Remove that strategy (or load another case) to run. |

### 2.7 When finding the channels takes long

A strategy with channel conditions needs the channel of every bar, over the whole price history. The first time this takes a few seconds on Hour and about one to one and a half minutes for a long 5 Min history, depending on the computer. Backtest, Signals and the constructor's Preview find the channels first and then run.

**When the app estimates more than a minute, it asks you first.** This can happen on a long 5 Min history. The estimate is rough: a calculation can take somewhat more than a minute without a question. The question "Finding channels will take about 4 min" lists what is missing: ticker, timeframe and number of bars.
- **Not now** (also Escape, ✕ or a click outside): nothing is run, the form and the previous result stay.
- **Calculate and run**: the calculation starts, and the run follows by itself.

The channels are then remembered: runs with other entry and exit numbers, an earlier end date or a larger **Min channel width** are fast, and new bars after a download add only a moment. A smaller **Min channel width**, or one in the other unit (% or × ATR), needs a new calculation; so do other numbers that decide what a channel is (**Confirm bars**, **Confirm width**, **Coverage**, **Min channel length**), and so does the first run after a restart of the app. Very many other runs can also push the channels out. A later start date does not make it shorter: channels always use the whole price history.

**While it works** a card above the previous result shows the timeframe, the bars done, the time passed and about how much is left. A shorter calculation starts without a question; the card appears when it takes more than a second.
- **Cancel** stops the calculation: "Cancelled. Nothing was run; the previous result is unchanged."
- The run uses the numbers of the moment you pressed the button. If you edit the form meanwhile, the card says "The form has changed. This run uses the earlier numbers."
- You can open another tab of the app: the run goes on. In the constructor, closing the strategy you are editing stops the calculation of its **Preview**. If you close or reload the page, the run is lost but the calculation is not: press the button again and it continues from where it is.
- "Waiting for another calculation to finish…": only one calculation works at a time.
- "No answer from the server. Trying again…": temporary, nothing to do.
- "The calculation was lost because the server restarted. Press Run Backtest again.": do what it says.
- "Channels could not be calculated: …": the text says why; nothing was run.

**In Optimize** the question is the same, with **Calculate and optimize**. The time is for the channels only; testing the combinations takes extra time. A search over **Min channel width** costs about as much channel time as one width; over **Confirm bars** or **Confirm width** every pair is a calculation of its own, over **Coverage** or **Min channel length** every value, and the list says how many ("12,043 bars · 20 calculations"). The channels are remembered as after a Backtest. A search with more than 100 calculations shows the question with their number in it, see [3.2.1](#321-searching-confirm-bars-and-confirm-width). There is no second card: see 3.3.

---

## 3. Optimize mode

### 3.1 How the optimizer searches

1. For every parameter it takes the values Min, Min + Step, Min + 2·Step, … up to Max. A parameter with Min = Max is fixed.
2. It tries **every combination** of these values across all selected strategies (a full grid). The number of combinations is the product of the value counts, so it grows very fast: 3 parameters with 20 values each = 8,000 runs.
3. Each combination is a complete backtest on the trading window, scored by the **Optimize for** objective on the **long leg only**.
4. The combination with the highest score wins (on a tie, the first one found). Its full result (long and short legs, buy-and-hold) is shown.

The server runs one optimization or screening job at a time for everyone. If one is already running, your request attaches to it: "An optimization is already running — showing its progress". You can leave or reload the page; the running job is picked up again when you come back.

### 3.2 Optimize for (objective)

All objectives score the long leg; higher is better.

| Option | Meaning |
|---|---|
| **Long PnL** (default) | "Total profit of the long trades, in price points. Ignores how deep the drawdowns were." |
| **Calmar** | "Long PnL divided by the maximum drawdown: profit per unit of pain. The drawdown is floored at 1 % of the first entry price; 0 when there are no trades." |
| **Annual return** | "Long PnL as a % of the first entry price, annualised over the calendar period (not compounded)." |
| **Complex yield** | "Annual return plus a treasury yield for the time spent out of the market." (4 %/yr while flat) |
| **Sharpe** | "Mean / standard deviation of the per-trade % returns, annualised by trades per year. Rewards steady trades; needs at least 2 trades." |

Choosing: Long PnL favours big total profit regardless of risk; Calmar favours profit relative to the worst drawdown; Sharpe favours consistency and punishes few-trade results; Complex yield rewards being out of the market when that does not cost profit.

#### 3.2.1 Searching Confirm bars and Confirm width

These two numbers say from when a new channel is final (see [constructor.md](constructor.md#confirm-bars-and-confirm-width)). They are fixed until you give them a range.

**How to**
- *For one run:* open **fixed thresholds (n)** of the strategy and type **Min**, **Max** and **Step** of **Confirm bars** and / or **Confirm width (× ATR)**, for example 5, 15, 5 and 2, 5, 1. A number that is fixed keeps Min = Max.
- *For good:* press **link** next to the number in the Constructor and set the range of its axis.

**What it costs.** Every *pair* of the two numbers needs its own calculation of the channels over the whole price history: 3 values of bars and 4 of width are 12 calculations. A range of **Coverage** or **Min channel length** multiplies them again: 10 values of coverage, 5 of bars and 4 of width are 200. All other parameters, **Min channel width** and **Min age** included, reuse the channels already calculated. As a rough guide, 20 pairs take about a second on Day, about 10 seconds on Hour and several minutes on a long 5 Min history.

A low **Coverage** takes longer than the estimate says: at 80 % a calculation can take about twice as long.

**More than 100 calculations.** The app asks before it starts: "This search needs 231 different channel calculations", with the estimated time for the channels. It counts the combinations of **Confirm bars**, **Confirm width**, **Coverage** and **Min channel length** you search; other parameters do not add to it. It is one question, also when the calculation is long.
- **Run all 231 calculations**: the search starts with all of them. 100 is not a limit, only the number up to which nobody asks. Your answer holds for this run; the next search with more than 100 asks again, and nothing is stored with the strategy or the case.
- **Change the ranges** (also Escape, ✕ or a click outside): nothing is started and the form stays. Use a larger **Step** or a narrower range for one of these four numbers.

**Screen parameters** asks the same question.

While a large search runs, "Finding channels on … bars" can appear again between the combinations: the next channels are being found. **Stop** works then too.

**The risk.** The two numbers define what a channel is, so another pair gives other entries and exits everywhere. Among many pairs one always looks good on the history you searched, often by luck. Search few, widely spaced values first. Trust a pair only if its neighbours give similar results and if it also holds on another period and on other tickers.

### 3.3 Progress panel, Stop, log

While the job runs, the results column shows:
- the phase: **Queued…**, **Loading prices and preparing the grid…**, **Testing combinations**, **Building the result for the best combination…**; while channels are being found, before the first combination, "Finding channels on Hour bars (1 of 2)…" (the first of two calculations, for example for two timeframes); with ticker · time frame · objective;
- a progress bar and "done / total combinations (x %) · Elapsed m:ss · ETA m:ss";
- **Best so far**: objective value (unless it is Long PnL), **Long PnL** (and %), **Annual yield** (simple, calendar-annualised, long side), **In-market yield**, **Max drawdown**, **Trades**, **Found at** combination #, and the parameter values. "Long side only during the search; short leg and buy-and-hold are added to the final result." Changed values flash;
- **Log (n lines)**: timestamps are elapsed time since the start; green = new best, amber = warning, red = error. **↓ Jump to latest** returns to the bottom.

**Stop — keep best so far** stops after the current combination and shows the best result found so far, with the banner "Stopped at x % — best of the N combinations tested". If nothing finished: "Optimization stopped before any combination finished". While channels are being found the button is just **Stop**: nothing has been tested yet, so there is no result. The Stop button disappears in the final phase (the grid is complete).

When the job ends the panel collapses into one line, e.g. "Optimization done — 8,000 / 8,000 combinations (100.0 %) in 2:31 (best so far & log)"; click it to reopen.

Messages:
- **Cannot reach the backend, retrying… (…)**: temporary; polling continues.
- **The optimization job was lost (backend restarted?)**: the server restarted; nothing was kept. Run again.
- **Stop failed: …**: the stop request did not reach the server; try again.

### 3.4 Optimization results

The results header reads **Optimization Results for TICKER**. Tabs: **Best Parameters** (Optimize only), **Summary**, **Performance**, **Trades**, **Intervals** (US tickers), and **Channels** when stability was on.

- **Best Parameters**: table **Strategy | Parameter | Value** (4 decimals) of the winning combination. The Min channel width of a constructed strategy is the row "Min channel width, %" (or its axis, "$MinChannelWidth"). When it had a range, a grey line under the table says: "Min channel width was searched. Before you trust the best value, run Backtest with the values next to it. If the results are very different, the best value is not reliable." After a search over **Confirm bars** or **Confirm width** the table has the found pair (or its axes), and a line says: "Confirm bars or Confirm width was searched. The best pair fits this one history. Before you trust it, run Backtest with the pairs next to it, on another period and on other tickers. If the results are very different, the best pair is not reliable." A saved case keeps the pair. After a search over **Coverage**, **Min channel length** or **Min age** a similar line names the searched numbers. The result chart shows the channels of the best values. A length in days says so: "R1 · 1 · left length, days".
- The other tabs show the full result of that combination, as a Backtest would (see section 4). The Summary says "Next-bar trigger prices: run the best combination as a Backtest to see them."

### 3.5 Overfitting: read this before trusting an optimum

An optimizer always finds a "best" combination, even on random data. The more combinations you try, the more likely the best one is luck fitted to this particular history. Practical rules:
- Prefer few swept parameters and coarse steps. Fix what you do not need to tune (Min = Max).
- Look for a **plateau**: neighbouring values should give similar results. A sharp isolated peak is a warning sign.
- Count trades. A result built on a handful of trades proves little; for constructed strategies the app warns below 10 trades per swept threshold.
- Check on data the optimizer did not see: optimize with a **Trade start** / date range ending earlier, then backtest the found values on the later period. **Parameter stability by channel** (3.6) and **Parameter screening** (3.7) help with this.
- Every extra backtest or optimization on the same ticker is another attempt; the attempts counter of constructed strategies reminds you how many you made.
- Compare with **Buy & Hold**: a strategy that does not beat holding over the same window has not earned its complexity.

### 3.6 Parameter stability by channel (Optimize only)

**Purpose**: check whether the best parameters hold up out of sample, using the current chain of price channels (the widest channel ending today, the next narrower one inside it, and so on).

**How to**
1. Tick **Parameter stability by channel**. ("Splits every channel of the current chain (root → deepest, all ending at the end date) into a Fit half and a Check half and shows how the best parameters hold up. One grid, no extra runs.")
2. Choose **Channel timeframe** (same as or finer than the run's; coarser options are disabled "(coarser than the strategy)").
3. Optionally open **Detector parameters** (the same channel settings as the Indicators Chart, plus **Log price**). "Detector params are stored with the snapshot; do not tune them to get a nicer verdict."
4. **Run Optimization**. The result gets a **Channels** tab.

**Behavior**
- The channel chain is detected once when the job starts (a snapshot). Each channel is split by bars into a **Fit half** (first half) and a **Check half** (second half, up to the end date). The same optimization grid is sliced per half; no extra runs.
- For each level the view shows the **Fit-best** (best params on the Fit half), **Check-best**, **Node-best** (whole channel), and how the Fit-best performs on the Check half.
- Metrics: **WFE** (walk-forward efficiency: annual return on Check / annual return on Fit of the Fit-best; STABLE needs ≥ 0.5), **regret** (Check objective of the Fit-best / best Check objective of any combination; STABLE needs ≥ 0.7), **Δ(Fit↔Check)** (distance between Fit-best and Check-best params in grid steps; STABLE needs ≤ 2).
- Verdicts: **STABLE** (all three thresholds met), **UNSTABLE**, **INCONCLUSIVE** (a half with fewer than 2 bars or a Fit-best without a closed trade in a half). Deep levels have few trades: read the trend across levels rather than one row.
- Caveat shown on screen: channel starts come from today's detection and may move as new bars arrive; the channel start is found with hindsight, so this is not a walk-forward test.

**Channels tab controls**: chain table (**Level**, **Start**, **Bars**, **Direction**, **Fit-best params**, Check metrics **PnL %**, **Annual %**, **Max DD %**, **Trades**, **B&H %**, **WFE**, **regret**, **Δ**, **Node-best params**, **Verdict**); **↑ wider** / **↓ deeper** to move between levels; three cards **Fit half (Fit-best)**, **Check half (Fit-best)**, **Whole channel (Fit-best)**; a chart of one Backtest with the level's Fit-best params (Fit shaded blue, Check amber, dashed midpoint); **Apply params** puts the level's Fit-best values into the form and switches to Backtest ("⚠ parameters not verified (INCONCLUSIVE level)" when applicable). A ✂ mark = clipped by the trade start; = = same start as the previous level; a draft channel is younger than 10 bars or narrower than 5 ATR and is redrawn every bar.

Banners: **Stopped early — the chain is computed from N of M combinations tested.**; **Unverified causality:** a strategy is not proven to ignore later bars; **Computed with full-recompute channels.** (old saved result; re-run to refresh); parameter-profile check **clean** or "profile period overlaps check halves — check results are not out-of-sample".

A case saved from such a job keeps the snapshot (badge **channels** in Saved cases). Loading it in Optimize mode shows the stored result without re-detecting ("Stored snapshot of … — the detector was not called"); **Re-detect on current data** starts a new optimization. In Backtest mode the empty results area says "The loaded case has a stored channel-stability result — switch to Optimize to view it."

### 3.7 Parameter screening and parameter profiles (Optimize only)

**Purpose**: before a big grid search, sample the parameter space to see which parameters matter and narrow the ranges. "Narrows the Optimize search space; it does not pick the final values."

**How to**
1. Set the strategies and wide Min / Max / Step ranges in Optimize mode.
2. In **Parameter screening** set the fields below and press **Screen parameters**.
3. Read the **Parameter sensitivity** view; press **Apply to Optimize form** to put the recommended ranges in the form, and/or **Save as profile**.
4. Run the optimization on the narrowed ranges.

| Field | Meaning | Default / range |
|---|---|---|
| **Sample plan** | Default plan for the time frame (Day/Week/Month: adaptive 5000 → 10000; Hour: 2000 → 5000; 5 Min: fixed 500) or **Fixed sample count**. | default |
| **Samples** (fixed) | Number of sampled combinations. | 1000; 20..20000 |
| **Max samples** (adaptive) | Upper bound of the adaptive plan. | the plan's max; 500..20000 |
| **Seed** | Random seed; same seed and settings give the same samples. | 42 |
| **Min trades** | A sample with fewer closed trades is invalid. | 10; 0..1000 |
| **Objective** | Its own objective, independent of **Optimize for**. | **Calmar** |

**Behavior**
- Period: only the **fit half of the root (widest) channel** is used: "No bar after the fit half is used." Channels come from the stability section when it is ticked, otherwise the run's time frame with default detector settings.
- If the grid is small enough, it is enumerated fully instead of sampled.
- The form shows a rough duration estimate; above 10 minutes a "Long run" note. One job at a time: Optimize is blocked meanwhile. The channels a strategy reads are found before the first sample. **Stop — partial, no verdicts** gives a partial result; a stop while channels are being found (the button is then just **Stop**) gives none.
- Validation messages: "Samples must be an integer 20..20000", "Max samples must be an integer 500..20000", "Min trades must be an integer 0..1000", "Seed must be an integer". "Nothing to screen — every param is fixed (min = max)." disables the button.
- Below 2000 samples: "Below the recommended sample size (2000+): weak effects may come out INCONCLUSIVE or INSENSITIVE."

**Parameter sensitivity view** (tabs **Sensitivity** and **Top samples**): per parameter **Levels**, **Importance** (η², the share of the objective's variation explained by this parameter, with a 90 % bootstrap interval), **Verdict**, **Invalid** share, **Curve** (median / p75 / p90 of the objective per value; green bars = values that land in the top 10 % more often), **Screened range**, **Recommendation** (**Range**, **Freeze**, **Keep**) and **Flags** (non-contiguous good region, no enriched level, frozen — insensitive; value chosen within noise, edited). Verdicts: **SENSITIVE** (importance clearly above noise), **INSENSITIVE** (indistinguishable from noise; frozen at its best value), **INCONCLUSIVE**. The footer shows the grid size before → after and an Optimize time estimate. **Top samples** lists the best samples (**Trades**, **PnL %**, **Annual %**, **Max DD %**, **Params**); its button puts those values into the form in Backtest mode.

Warnings: partial run (every verdict INCONCLUSIVE); fewer than 100 valid samples (all INCONCLUSIVE); over 50 % invalid samples ("the search space is mostly dead … Consider lowering min trades or widening the period"); adaptive plan reached its cap.

**Parameter profiles**: a saved narrowed search space, one per (ticker, strategy set, time frame), with the previous version kept. In Optimize mode a blue banner appears when one exists:
- "A parameter profile exists for … (vN)" with **Apply profile**; "Profile vN applied" / "Edited after applying profile vN" with **Re-apply**, **Revert to defaults**; **View screening**; **Delete profile** (deletes current and previous version).
- A profile is applied automatically when every strategy still has its default ranges; never over a loaded case.
- "A profile changes only the Optimize ranges (min / max / step); Backtest values are never touched."
- Parameters from a profile show a chip **range from profile** or **frozen by profile**.
- "Re-screen required — strategy params changed", "Re-screen suggested — the fit half grew by N %", "Not screened (added to the strategy after the screening; default range)".
- With stability on, a badge **profile: clean (expected)** or **profile: clean-check after detection**: the profile's fit period must end before the check halves start, otherwise the check results are not out-of-sample.

---

## 4. Results (Backtest and Optimize)

The header reads **Results for TICKER** (or **Optimization Results for TICKER**) with **Save case** on the right. Above the chart: **Trading window:** (when a trade start was set), **Seeded entry (your position):** (watch runs), and amber warnings. A warning that a rule "cannot be checked on any of the … bars" means the rule had no data and stayed silent for the whole run: see [A rule that had no data](constructor.md#rule-without-data).

### 4.1 Chart

- **Price Chart with Signals**: candles with entry / exit markers, the long (and short) position periods, the warm-up shaded, and the selected indicator lines. Click a signal or a candle to see why a trade happened there or did not, see [Why did it trade, or not? Click a bar](#why-did-it-trade-or-not-click-a-bar).
  - On a long history with more than two bars per pixel (for example years of 5 Min bars) one drawn candle stands for several bars: their first open, highest high, lowest low and last close. Zoom in to see each bar; the tooltip always shows a single bar.
- **Individual Trade PnL**: one bar per closed trade.
- **Cumulative PnL (closed trades…)**: running total of closed trades.
- **Indicator Chart**: only when a sub-pane indicator is selected.
- Rule value panes (constructed strategies): one pane per kind of value (for example "Position in the current day channel", "Slope of the current day channel (%/yr)"), titled with the values it draws. At most 4 lower value panes are drawn at once; with more selected, a note under the last one ("+2 panes hidden (…)") names the hidden panes: turn some values off to see them. In **⛶ Fullscreen** the price chart keeps a usable height and the page scrolls down to the value panes. A short pane shows its name only in its title (not along the value axis), and the dates only under the lowest pane. The **Indicator Chart** pane appears only when one of its series has values in the run.
- Toolbar: indicator picker (**Show indicators** plus one chip per series; groups can be toggled as a whole), **⛶ Fullscreen** / **⤢ Exit Fullscreen**, **⛶ Price chart only**, **Reset Zoom**, **ⓘ Chart controls**, **Auto-fit price axis**.
- Zoom (**ⓘ Chart controls** shows this help under the toolbar; click it again to hide it, the choice is remembered): drag horizontally on a chart, mouse wheel, or the slider under the price chart. Price axis: drag the price labels, wheel over them, or Shift/Ctrl + wheel; Shift + drag pans; double-click the labels to auto-fit.
- **Channels** layer (only when a channel strategy, or a constructed strategy with channel conditions, a Channel line or a Channel width, is in the run): checkbox **Channels** (off by default: a click on a bar shows only the channel of that bar; tick it for the whole picture; followed by the channel picture's name, e.g. **Channels (ChannelQuartile)** or **Channels (ChannelDayBuyWeek · Day · default settings)**) and two views: **A · as seen today** (full detection over the data window; past channels drawn knowing later bars, "A knows the future — the strategy saw B") and **B · as the strategy saw them** (the bar-by-bar view the strategy traded on; judge trades by eye only here). Legend: confirmed, draft (redrawn every bar), current. When the channels are confirmed from other numbers than 10 bars and 5 × ATR, the row says so: "Channels confirmed from 7 bars, 3 × ATR". A channel strategy opens in **A**, a constructed strategy in **B**.
  - **Open in Indicators Chart** opens the picked channels on the [Indicators Chart](indicators-chart.md#9-opening-this-tab-from-other-tabs-links-back--forward) with the numbers this run used.
  - When the run has several channel pictures (several channel strategies, or a constructed strategy whose channel conditions use different timeframes or detector settings), a list next to **Channels** picks the one to draw, one entry per picture, named after its strategy (e.g. "ChannelDayBuyWeek · Week · default settings"). One picture is drawn at a time.
- **Trade channels** checkbox (off by default: a click on a signal shows only its own channels; tick it to see the channels of all trades; only for a constructed strategy with channel conditions, a Channel line or a Channel width): on every bar where a trade opened or closed by a rule with a channel condition, a Channel line or a Channel width, the chart draws the channel that condition read, from the channel's start to the signal bar, ending in a short tick across the channel on that bar. Each trade has its own colour; exit channels are dashed; clicking a signal emphasizes its trade's channels. While it is ticked, hovering a signal bar shows **Trade channel:** in the tooltip (with the checkbox off, click the signal: the same block is in the panel under the chart), with the side and rules (e.g. "Entry · R1"; on a reversal both, e.g. "Exit · R2 / Entry short · R2"), the channel (e.g. "Day channel · current channel", "Week channel as of the week before" on a daily run, "Day channel as of the day before" on an hourly one), when it started ("started 2021-06-14 (before the window)" when it began before the chart), and every channel value the rule compared with its bound, e.g. "Position in channel 0.18 ≤ 0.25 ✓". "(day so far)" or "(week so far)" after a value means that the price in it is of a day or week that was not over yet. The lines of a channel longer than the run are thicker. At most 60 trade channels are drawn at once: with more in view, the chart asks you to zoom in and draws only the clicked trade's.
  - A result shown without trade channels although its strategy has channel conditions (computed before this feature) shows "Re-run to see the channels the trades used".

#### Why did it trade, or not? Click a bar

How-to:
- The chart opens without channels. Click a *signal* (or the candle it is on): the chart draws only the channels that signal's rule read. A buy shows its entry channel, a sell its exit channel; a reversal bar shows both. The channels of the trade's other end are not drawn.
- Click *any other candle*: the chart draws the channel the strategy saw on that bar, its lines ending at the bar, with a dotted vertical line marking the bar. If the strategy also looks at the larger channel around it (the parent), that one is drawn too, thinner. Here a green channel rises and a red one falls.
- The channel of a clicked *signal* of a strategy from the Strategy Constructor has the colour of its trade instead (the same colour as with **Trade channels** ticked): that colour says nothing about the direction, so a rising channel can be red or blue. For the built-in strategies a signal's channel is green or red by direction, as for a candle.
- A panel opens under the price chart: the bar's date, **Signal reason:** (or **Signal reasons (reversal):**) or "no signal on this bar", the channel with its lower and upper price on that bar, and, for a strategy from the Strategy Constructor, the **Rule checklist:** of the bar, so you can see which condition failed.
- **←** / **→** on the keyboard move to the previous / next bar; a bar with a signal then behaves as a click on the signal. Click the same bar again, press Esc or press **Clear selection** to clear it. In fullscreen the first Esc clears the selection and the next one leaves fullscreen (in browsers that let a page use Esc there, such as Chrome and Edge; in others Esc leaves fullscreen at once).
- **Trade channels** and **Channels** are off when you open the app. Once you tick or untick them they stay that way for the next runs, also of another strategy, until you reload the page.
- The clicks work whatever the **Trade channels** and **Channels** checkboxes are. With several channel pictures, a candle shows all pictures of the strategy picked in the list next to **Channels**.
- In a wide view, where candles are a few pixels apart, a click near a signal picks the signal: zoom in to pick a candle next to it. A drag still zooms.
- In **Signals** mode a click on a candle selects nothing; only a click on a signal of a merged trade does.

Behavior:
- No look-ahead: the channel is the one known at the close of the bar *before* the clicked one, its lines extended to the clicked bar; that is what a constructed strategy and ChannelQuartileStrategy decide on. CausalChannelBreakoutStrategy decides on the channels as they are *after* the clicked bar's own close, so its candles show those. The panel says "as known after the close of …".
- A channel longer than the run is the channel as of the period before: a Week channel on a daily run as of the week before, a Day channel on an hourly run as of the day before ("Day channel as of the day before"). It is drawn thicker.
- The panel says so when there is nothing to draw: "No current channel on this bar", "No parent channel on this bar", or, for a sell by a rule without channel conditions, "exit rule R2 has no channel condition".
- ChannelQuartileStrategy reads only channels that are at least **MinFrontierBars** bars long, so the drawn channel can be a larger one than the current channel. CausalChannelBreakoutStrategy reads finished channels, which can end long before the signal: zoom out to see them.
- The price axis fits the candles, not the channel: a channel line outside the visible prices is cut off. Zoom the price axis out to see it.
- After a Backtest of a strategy from the Strategy Constructor with channel conditions, the channels of its bars are remembered, and a click shows them within about a second. When they are not remembered any more (the server restarted, or many other runs came between), finding the channel of one bar takes a while on Hour and 5 Min runs: a few seconds on Hour, about one to one and a half minutes on a long 5 Min history, depending on the computer. The panel shows "loading…" with the time passed. Long ones are found one after another.
  - **Stop waiting** stops the calculation; a click on another bar does too. For a constructed strategy it stops on the server as well, so it does not hold up the next one.
  - ChannelQuartileStrategy and CausalChannelBreakoutStrategy do not use the remembered channels: on Hour and 5 Min each new bar you click is calculated anew, even right after a run; this can take longer, on 5 Min minutes, and **Stop waiting** only stops the waiting.
  - After a slow answer the next bars you click do not load their channel by themselves. Press **Show the channel of this bar** for the one you need.
  - After an error press **Try again**.

<a id="yield-intervals-on-the-chart"></a>
#### Yield intervals on the chart

The row **Yield intervals** under the toolbar shades the time in which US 2Y yields were rising or falling. It is shown for US tickers in Backtest, for the best result of Optimize and in the Constructor's **Preview**; not in Signals mode.

**How to:** tick **Yield intervals**. It is off at first; your choice is remembered in this browser.

- Amber = **Yields rising**, violet = **Yields falling**: a faint shade in every pane and a solid strip at the bottom of the price chart.
- The row shows the settings, "SMA 20 days · band 0.005": the side comes from the slope of the 20-day average of the US 2Y yield; it changes to rising above +0.005 and to falling below −0.005 percentage points per day. In between the old side stays, so small moves do not change it. The settings are fixed.
- *A reversal is seen late.* The shade shows the side as it was known on that bar. An interval starts some days after the true top or bottom of the yield; nobody could have known earlier.
- The tooltip of a bar names the side, since when it holds, and the slope with the day of its yield: "slope +0.0096 pp per day (yield of 2026-12-23)". If the slope of the bar could not be loaded, it names the slope at the start of the interval: "at the change: slope …".
- A bar without a known side stays plain. The tooltip says why: "Yield side not known", with "US 2Y yield not loaded for <date>" "too few values for the average" or "no value for this bar".
- "No yield data for this period": no bar has a known side. If yields are missing, press **Load rates**, then **Run again** (in the Preview **Preview again**; after Optimize see [Load rates after Optimize](#intervals-load-rates)).
- The shading changes no trades. The results for each side are on the tab [Intervals](#intervals-tab).

#### Where the tooltip goes

Over the price chart the tooltip sits in the corner of the chart with the fewest candles and stays there while you move; it changes corner only when the cursor or its candle would come under it, or when another corner is clearly freer. When no corner is free, it takes the side away from the cursor. On the other panes it opens next to the cursor.
- When the whole text is taller than the price chart, the tooltip shows a short form: under **Rule checklist:** one line per rule, e.g. "R1 Buy: fail · 3 of 4 ✓" (3 of its 4 conditions passed), without the signal's reason text and, if needed, without its trade channel. It then says "Click the candle for all details": the panel under the chart shows every condition, the reason and the channel. In **Price chart only** there is more room, so the full text usually fits; if not, the tooltip says "For all details, leave this view and click the candle".
- While the panel under the chart is open, the tooltip leaves out the checklist.

**Channels of a constructed strategy (behavior).** When a strategy from the Strategy Constructor has channel conditions, the result chart shows the channels its trades used.
- **Trade channels**: on each buy or sell fired by a rule with a channel condition, a Channel line or a Channel width, the chart draws the channel that condition looked at on that bar — the channel as known at the close of the previous bar, its lines extended to the signal bar — and the panel under the chart (after a click on the signal) shows each channel value with its bound (for example "Position in channel 0.18 ≤ 0.25"; for a Channel width its value, for example "Width 106.93" or "Width 15.83 %"). These are exactly the values the rule used. An exit by a rule without channel conditions shows no channel (the panel says, e.g., "exit rule R2 has no channel condition"); an exit because there was no channel at that depth shows only that text.
- **Channels** layer: views **A · as seen today** and **B · as the strategy saw them**, as for the channel strategies. For a constructed strategy, view B is the same channel history its conditions read: it starts from the ticker's first bars, not from your **Start Date**, so a channel can begin before the chart does. A channel longer than the run is the channel as of the period before. On short timeframes the picture can take a while: the line shows the time passed, **Stop waiting** gives up (view B of a constructed strategy also stops on the server) and **Try again** starts anew.
- Different channel settings (timeframe, detector settings) in one strategy are separate channel pictures; pick one in the layer's list. Depth and **Min age** choose which channel of the picture a condition reads, so a trade channel can be a parent channel.
- Optimize keeps the channel settings fixed unless you give one a range (see [2.5.1](#251-indicator-settings-coverage-min-channel-length-min-age)). The chart shows the trades and the channels of the best combination.
- Saved cases keep no chart: run the case to see its channels. The Signals mode has no channel layer.

#### Rule values and the rule checklist (constructed strategies)

How-to:
- In the indicator picker, every strategy from the Strategy Constructor in the run has its own box, named after the strategy, listed per rule ("R1 Buy:", "R2 Sell:", …). Each chip is one value a condition compared. A value read by several rules is listed under the first rule with "also R3". The box's checkbox turns all values of the strategy on or off; each chip toggles one value. The legend above the price chart lists the values drawn on the price chart.
- Values in price are lines on the price chart; the others are drawn in their own panes under the PnL panes (see "Rule value panes" above). A fixed bound of a condition is a thin dashed horizontal line labelled with it ("≥ 12", "≤ 0.25"). A bound outside the visible range never squeezes the chart: it is shown as a label with an arrow at the top or bottom edge of the pane ("▼ > 0").
- Hover any bar: the tooltip lists the drawn values on that bar, then **Rule checklist:** (on a chart too low for all of it, one line per rule: see [Where the tooltip goes](#where-the-tooltip-goes)) per rule ("R1 Buy: pass · fired" — "fired" marks the rule that gave the signal on that bar) and per condition: ✓ passed, ✗ failed, – not evaluated, with the reason in words ("not in a position", "warming up", "no channel on this bar", "a gap in the price data") and the values compared ("398.47 vs 389.25"). A level event shows what was confirmed, for example "level confirmed: retest, zone 344.90–351.95". Click the bar to keep its checklist in the panel under the price chart. With several constructed strategies the checklist is grouped by strategy. For a strategy that reads channels, the line "Min channel width 10 %: narrower channels are skipped." above its rules names the width used in this run. When conditions use different widths, each says its own: "(channels from 10 % wide)".
- A value tooltip row may add "week so far (to Wed 2023-01-11)" or "not closed yet".
- A stored result computed before this feature shows "Re-run to see the values the rules read" above the chart.

Behavior:
- The chart can show every number the rules of a strategy from the Strategy Constructor compared, on every bar, exactly as the strategy saw it at that bar's close.
- A condition with a tolerance ("close above SMA 100 + 2 %") shows the line the close was really compared with, "SMA 100 + 2 %"; the plain SMA 100 is in the list, off. With a tolerance of 0 there is just the plain line.
- The bar's own close, high and low are the candle itself and are not drawn again; their values are in the checklist.
- "The previous bar" and "the last closed week" are drawn on the bar that used them: on a buy bar you see the previous high the high broke. Weekly values on a daily chart are flat through the week and change on the first trading day of the next week.
- A value of the *current* week on a daily chart ("week so far") changes day by day: on Wednesday the rule saw the week from Monday to Wednesday, not the finished week. The line shows exactly that. A dashed end means the bar or the week is not closed yet and will still change.
- Values that exist only in a position (stop at entry, the highest price since entry) are drawn only while the strategy holds a long position, starting on the bar after the entry; each new position starts a new line.
- No value is shown where the rule had none: at the start of history (the indicator is still collecting bars), on missing data, or outside a position. Hover a gap to see why in the checklist.
- Conditions without a number (a level event, "no current channel") appear only in the checklist.
- By default the values on the price chart are on (except a plain value behind a tolerance), and the first 3 lower panes in rule order.
- After Optimize, the chart shows the values and thresholds of the best combination. They were chosen on this same history: a line that "fits" the chart perfectly is not evidence the rule will work on new data.
- The chart shows at most 40 rule values; if there are more, a note above the chart lists the hidden ones. On very long intraday runs the checklist may show only the status of each rule ("Only rule status is shown for this period").
- **Level zones** (only for strategies trading support / resistance levels): **N nearest**, **Show weak zones**, **All strong zones (faint)**; legend strong zone, weak zone, resistance trigger zone. **Open in Indicators Chart** opens the zones of this run's settings, as of its last bar, on the [Indicators Chart](indicators-chart.md#9-opening-this-tab-from-other-tabs-links-back--forward). See [indicators-chart.md](indicators-chart.md#6-levels-level-zones) for levels.
- **next-bar triggers** (Backtest results): short line segments after the last bar showing the prices at which the model would act on the next bar (green BUY, red SELL; dashed = acts on the close, dotted = conditional, solid = intrabar stop). Details on the Summary tab.

### 4.2 Summary tab

The tab is headed **Strategy Performance Summary**. Cards:

| Card | Meaning |
|---|---|
| **Long PnL** | Sum of the long trades' P&L per share, **including an open position marked to market at the last close**. Sub-line: % of the first entry price; "1 open position (+x, +y %)" when a long is still open. |
| **Buy & Hold PnL** | Buying one share at the close of the first bar of the trading window and holding to the end. % of that first close. |
| **Long Yield** | Long P&L as % of the first entry price, annualised over the time actually spent in a long position. Simple, not compounded. |
| **Complex Yield** | Long-only view: Long P&L annualised over the whole calendar period plus 4 %/yr treasury for the time out of the market. Simple, not compounded. |
| **Short PnL**, **Short Trades** (with win rate), **Short Yield** | Same for the short leg; hidden with Long only. |
| **Strategy Max Drawdown (long leg)** | Largest peak-to-trough fall of the 1-share long equity, marked to market at every bar close: $/share and % of account value at the peak (account = first entry price + equity). Short leg not included. |
| **Buy & Hold Max Drawdown** | Same for buy-and-hold. |

Also on the Summary tab: the **Next bar** card (prices at which the model would act on the next bar, from the state at the last closed bar: "State at … close: LONG @ price"; lines with distance; "What actually happened" for a run ending in the past; **Per strategy (n)**; an **Execution:** note: close-based lines mean acting at the close, intrabar stops can be placed as stop orders, a gap fills worse). It says "Short positions are not estimated in v1." for a short, and statuses like "The trading window is not open on the next bar.". The lines, badges and statuses are explained in [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices). Plus the **Constructed strategies** card (2.5).

### 4.3 Performance tab

**Performance Metrics** (hover a label for its definition):

| Metric | Meaning |
|---|---|
| **Long PnL**, **Short PnL** | P&L per leg, with % of that leg's first entry price. |
| **Total Strategy PnL** | Long + Short (hidden with Long only). |
| **Buy & Hold PnL**, **Buy & Hold Annual Yield** | Reference; annual yield is simple, over the calendar period. |
| **vs. Buy & Hold** | Strategy P&L minus Buy & Hold P&L, and the difference of their % in percentage points. |
| **Max Drawdown (long)**, **Buy & Hold Max Drawdown** | See 4.2. |
| **Long Actual Yield**, **Short Actual Yield** | % of first entry price, annualised over time in position only. |
| **Complex Yield** | See 4.2. |
| **Long Win Rate (closed)**, **Short Win Rate (closed)** | Share of profitable closed trades; an open position is not counted. |
| **Open Position (unrealized)**, **Open Short Position (unrealized)** | Only when a position is open at the end; % of its own entry price. |
| **Profit/Loss Ratio** | Sum of closed wins ÷ sum of closed losses. **∞** = no losing trade; **—** = no closed trades. |

**Trade Statistics** (computed from the closed trades in the result): **Total Trades**, **Profitable Trades**, **Losing Trades** (a break-even trade counts as losing here), **Win Rate (closed)**, **Long Trades**, **Short Trades**, **Avg. Trade Duration** (calendar days, rounded up per trade), **Avg. Profit per Winning Trade**, **Avg. Loss per Losing Trade**, **Max Profit Trade**, **Max Loss Trade**, **Max Consecutive Wins**, **Max Consecutive Losses**. Titles say "(long leg)" when only the long leg's signals are available.

### 4.4 Trades tab

**Trade History** table of closed trades: **#**, **Type** (Long / Short), **Open Date**, **Close Date**, **Open Price**, **Close Price**, **P&L**, **P&L %** (on the trade's own entry price), **Open Reason**, **Close Reason**. Click a column header to sort. Rows are green for P&L ≥ 0, red otherwise.

- Reasons are plain-English explanations of the signal (for constructed strategies: the rule, e.g. "R2 Sell: close is below the entry's stop", and "· also R3 Sell" when several rules fired). Click the ▸ arrow or a reason cell to expand **Opened by** / **Closed by** in full; Esc closes. Hovering a reason also shows the internal code text when it differs.
- **Open Date** and **Close Date** show the bar of the signal: the date on Day, Week and Month runs, the date and the exchange time on **Hour** and **5 Min** runs ("Dec 21, 2026, 10:30"). The Excel file has the same text.
- A trade marked **SEEDED (your entry)** is the position you already held (watch run), not a model entry.
- Footer: **Total P&L** (closed trades only; "(closed)" when a position is open), **Open long position (unrealized):**, **Open short position (unrealized):**, **Win Rate (closed):**.
- "No trade data available" when there are no closed trades.

**⬇ Export to Excel** downloads the table as an `.xlsx` file (sheet "Trade History") with the same columns, the plain-English reasons, and Total P&L / Win Rate rows. It is built in your browser from the result on screen. The file name is strategies_ticker_timeframe_param-values_start_end.

<a id="intervals-tab"></a>
### Intervals tab

**Purpose**: see how the same run did while US 2Y yields were rising and while they were falling. The tab **Intervals** is there for US tickers, also while the shading of the chart is off. The run is not changed: the same trades, divided by the side of the yield (how the side is found: [Yield intervals on the chart](#yield-intervals-on-the-chart)).

The table **Results by US 2Y yield** has the columns **Yields rising**, **Yields falling** and **Whole run**, and **Not known** when some bars have no known side.

| Row | Meaning |
|---|---|
| *Time* | |
| **Share of time** | Bars of this side, of all bars in the trading window. |
| **Intervals** | How many separate stretches of this side there were. |
| **P&L** | What the strategy gained or lost during the time of this side, an open position included. |
| **Max drawdown** | The largest fall on the bars of this side, other bars left out. |
| **Buy & Hold P&L** | The same time with one share held all along. |
| *Trades, by the side at entry* | |
| **Closed trades**, **Win rate** | The closed trades opened on this side and the share of them with a profit. |
| **P&L**, **Average trade** | Their P&L, and that P&L divided by their number, per share. |

**Behavior**
- *A trade belongs to the side of its entry*, even when it was closed on the other side. In the time rows a position open at a change is valued at the close of the bar of the change, and each side gets its part. So the two **P&L** rows differ.
- The sides add up to the whole run, except the drawdown.
- An open position is not in the trade rows. It has its own line: "1 open position, opened while yields were falling: +4.20 (not in the trade rows)."
- With short trades in the run the headings say "(long leg)": only the long trades are divided.
- With fewer than 30 closed trades on a side the box says "Too few trades to judge", and the win rate and average trade of that side are pale. With 30 or more on both it says "Enough trades to compare, but not a proof".
- *A difference between the sides is no forecast.* It is one ticker and one period, and the sides follow each other only some tens of times in several years. Check the same split on other tickers and in another period.
- *Weakness in recessions.* In a recession yields fall together with stocks: in 2001, 2008 and March 2020 falling yields did not mean a good time for stocks.
- After Optimize the tab shows the best result only. It was chosen on the whole period, so this is not a test of the split.

| Message | Meaning / what to do |
|---|---|
| "N of M bars have no known side (…)" | The reason is in brackets. If yields are missing, press **Load rates**, then **Run again**; after Optimize see below. |
| "Yields were rising during the whole run." | The run has bars of one side only; the other column shows "—". |
| "The strategy made no trades." | The trade rows show "—"; the time rows still show Buy & Hold. |
| "Run the backtest again to see the results by side." | The result was calculated without this division. |

<a id="intervals-load-rates"></a>
**Load rates after Optimize**
- When no rule of the strategies reads the US 2Y yield, the button after the load is **Update results**. It only divides the finished result again: no combination is tested again, and the best parameters and trades stay the same.
- When a rule reads the yield, the new values can change the trades, so the button is **Run again**: it starts the whole search anew. The same button is shown when the app cannot tell, e.g. after a page reload during the run.
- "The server no longer has this optimization, so its results cannot be updated": the server was restarted, or a newer optimization has run. **Run again** starts the whole search anew.

### 4.5 Saving a case

**Purpose**: keep a configuration and its result to reload later, compare, or watch for new signals.

**How to**
1. After a Backtest or an optimization with a result, click **Save case**.
2. Enter **Name** (empty = auto-generated name) and an optional **Note**; press **Save** (or **Cancel**).
3. "Saved as «name» #id" confirms; **Watch this setup** opens the watch dialog for it (see [watchlist-and-data.md](watchlist-and-data.md#22-the-watch-this-case-dialog)).

**Behavior**
- Backtest: saves the configuration of the run whose results are on screen (even if you changed the form since).
- Optimize: saves the job's ranges and the best values found, the objective, the summary, and the stability snapshot if any.
- A name that exists asks "Case "name" already exists. Overwrite?".
- "This optimization is no longer on the server (the backend restarted or newer optimizations replaced it). Run it again to save it." — save soon after an optimization.
- Names starting with `watch:` are reserved.

---

## 5. Signals mode

**Purpose**: see each strategy's own signals on its own chart and how the merge turned them into trades. No P&L.

**How to**: select **Signals**, set the form, press **Show Signals**.

**Behavior**
- Header **Signals for TICKER · TF** with "N pane(s) · B bars · M merged positions". One pane per strategy (title = strategy name and its parameter values), then **Merged result** when two or more strategies are selected (with a single strategy there is only its own pane, which already is the merged result). All panes share one time window: drag to zoom, wheel to zoom, slider under the last pane; the price axis zooms per pane.
- Badges: **position-dependent** ("the strategy runs bar by bar on the merged position"), **N of M executed** (signals that became a trade in the merged result), **no signals**, **no merged trades**.
- Legend: filled triangles = **executed**; hollow (longs) / dashed (shorts) = **not executed** (vetoed by a stronger signal, or no change of position); muted = before trade start (warm-up); shading = merged long / short position; **vote strip** under a pane = what the strategy votes on each bar (LongOpen: be long; LongClose: be out (veto); ShortOpen: be short, or a long exit with Long only; ShortClose: cover the short; LongBlock: do not enter).
- A pane may show a next-bar chip ("next bar: …") with that strategy's own next-bar estimate.
- Above 50,000 bars a note warns that zooming and panning may be slow; use a shorter date range.
- Any change in the form clears the signal charts.

---

## 6. Saved cases, watch runs and other entry points

### 6.1 Saved cases panel

Directly under **Ticker** and **Time Frame**: **Saved cases (n)**, collapsed by default (click the header to open it), **↻** refresh. *n* is the number of cases the current filter lists, shown even while the panel is collapsed: **Saved cases (0)** means there are none; no number is shown while the list is loading or when the ticker is empty. Creating a watch stores a frozen copy of the case inside the watch; that copy is not listed here (the case you saved stays in the list).

- **Only TICKER TF** (on by default, e.g. **Only SPY Day**): lists only cases of the form's ticker *and* time frame; changing either one in the form updates the list. "Enter a ticker to list its saved cases." when the ticker is empty; "No saved cases for SPY Day." when there are none. Uncheck it to list all cases.
- Each row: **#id** and name, badge **cannot run** if it references a strategy that no longer exists; "TICKER TF · start..end · trade from … · long only"; "Saved date time"; the objective value, **Long PnL %**, **Max DD %**, **N trades**; badges **channels** (has a stability snapshot), **stopped early**, **manual** (saved from a Backtest). Hover shows the note.
- **Load** puts the case into the form (ticker, time frame, dates, trade start, long only, strategies, values and ranges, objective, stability settings). The mode is kept and nothing runs by itself. "Loaded: #id name" marks it.
- **Delete** asks "Delete case "name"?".
- **Watch** creates a signal watch (Day, Week or Month, long-only cases only; otherwise the tooltip says why). See [watchlist-and-data.md](watchlist-and-data.md).
- Load and Delete are disabled while a run is in progress. "Load of "name" was ignored because a run started"; "Case "name" no longer exists".

**Warnings after Load** (amber box, dismiss with ✕): "The saved case was adjusted to the current strategies:" followed by lines such as:
- "PARAM: parameter X no longer exists - removed";
- "new parameter X - default used"; "parameter X had no stored value - default V used";
- "Strategy … no longer exists - removed …; create it from the template '…'" (the strategy was replaced by a constructor template; the case cannot run until you add the replacement);
- "NAME: newer version vN exists; the case keeps vM" (constructed strategies stay pinned);
- "summary computed with the pre-2026-10 merge; re-run to refresh";
- channel-related lines ("The saved case was computed with the old channel semantics:") meaning the stored figures came from an older channel logic; re-run to refresh.

A case whose strategy was deleted loads but cannot run: red box "This case cannot run: … Remove that strategy (or load another case) to run."; the run button is disabled while that strategy is in the form.

### 6.2 Watch runs (from the Watchlist)

Opening a watch's signal in the Backtester fills the form with the watch's configuration and runs it once, focusing the signal's bar. A blue banner **Watch run «name»** shows the mode and either "Seeded position: LONG from DATE at PRICE" (the position you hold is put in at the first bar of the trading window) or "Starts flat · trading from DATE". **Clear position** removes the seeded position; ✕ closes the banner but keeps the form. "Edited — the run may not match the watch." after any change. A seeded position is used in Backtest and Signals, never in Optimize ("The seeded position is not used in Optimize."). Changing ticker or time frame ends the watch run. See [watchlist-and-data.md](watchlist-and-data.md).

### 6.3 From the Screener

- A screener result ticker can be opened in the Backtester: the form switches to that ticker on **Day**; strategies stay as they are; nothing runs by itself.
- A screener strategy condition opens its exact configuration (ticker, time frame, dates, values) and runs it once.
See [screener.md](screener.md).

---

## FAQ

**Why do I get 0 trades?**
Common causes: the strategies veto each other (an exit or stance strategy saying LongClose every bar beats every LongOpen, see 1.3); the trade start is so late that the strategy's own warm-up (e.g. WarmupBars) or indicator history is not ready; the date range is too short for the indicator lengths; Long only ticked with a strategy that only trades short; a LongBlock filter that blocks all bars; a stop strategy alone (it only exits, it never opens). Use **Signals** mode to see each strategy's signals and which were not executed.

**At what price are trades filled?**
At the close of the bar where the signal appears. Stop exits fill at the stop line when the bar's low crosses it. One share, no costs.

**Why is Long PnL on the Summary different from Total P&L on the Trades tab?**
Long PnL includes a still-open position valued at the last close; the Trades total counts closed trades only. The open position is shown separately.

**What does "% of first entry" mean?**
P&L divided by the price of the first trade's entry. With one share and no compounding this is an approximation of an account return.

**Why is the Run button disabled?**
No strategy is selected, a run or an optimization job is in progress, or a loaded case references a deleted strategy ("This case cannot run").

**Why are Backtest and Signals greyed out?**
An optimization or screening job is running. Stop it or wait.

**How do I backtest the best parameters after an optimization?**
Copy the values from **Best Parameters** into the Backtest form, or click **Save case**, switch to **Backtest** and **Load** the case (it holds the best values). With stability on, **Apply params** on a level does it for that level's Fit-best values.

**My strategy earned more while yields were falling. Should I trade only then?**
The tab [Intervals](#intervals-tab) measures the past; it is no forecast. Look at the number of trades on each side first, then at other tickers and periods.

**How do I exclude a parameter from the optimization?**
Set Min = Max. It stays fixed at that value.

**How long will my optimization take?**
Number of combinations = product over parameters of ((Max − Min) / Step + 1). The progress panel shows an ETA once running. Narrow ranges, larger steps, or run **Parameter screening** first.

**Which objective should I choose?**
Long PnL for raw profit, Calmar for profit per drawdown, Sharpe for steady per-trade returns (needs at least 2 trades), Annual return to compare different periods, Complex yield when time out of the market should earn cash interest. All use the long leg only.

**The app asks me before it finds channels. Can I make it shorter?**
A later start date does not help: channels always use the whole price history. A longer timeframe has fewer bars. Once found, the channels are remembered, so the next runs with other entry and exit numbers are fast, until the app is restarted (see 2.7).

**I closed the page during an optimization. Is it lost?**
No. Reopen the Backtest tab: it reattaches to the running job and shows its progress. A server restart does lose it.

**Why does it say "An optimization is already running — showing its progress"?**
The server runs one job at a time. You are watching the running job (possibly someone else's configuration); the form follows its ticker and time frame. Wait for it or stop it.

**Is the optimum reliable?**
Not by itself. Check the number of trades, look for a plateau of good values, test on a later period not used for optimizing, and compare with Buy & Hold. See 3.5.

**What is Trade start for?**
To give strategies history (warm-up) before they may trade, and to test on a later period: optimize on one window, then backtest the found values with a later trade start. P&L counts only from the trade start.

**What does "Short warm-up: N bars before tradeStart…" mean?**
The bars between start date and trade start are fewer than some strategy needs (its warm-up / indicator length). Early signals in the window may be unreliable; move the start date earlier.

**Why do the channels on the result chart look different from where the strategy traded?**
View **A · as seen today** draws channels with knowledge of later bars. Switch to **B · as the strategy saw them** for the bar-by-bar picture, or click a bar to see the channel the strategy actually knew on it.

**What is the difference between a saved case and a parameter profile?**
A case is a full configuration with its result (values, ranges, dates). A profile is only a narrowed search space (Min / Max / Step) for one ticker, strategy set and time frame, used by Optimize.

**Why does Load not run anything?**
By design: Load only fills the form. Press the run button.

**What does "new version vN available — update?" do?**
Replaces the pinned constructed-strategy version with the newest one; its parameters reset to that version's defaults. Saved cases keep their own version.

**Can I export the trades?**
Yes: Trades tab → **⬇ Export to Excel** (closed trades with reasons, Total P&L and Win Rate).
