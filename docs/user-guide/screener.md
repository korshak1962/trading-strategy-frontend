# Screener

The **Screener** tab checks a whole list of tickers (the *universe*: the largest US stocks and ETFs plus tickers you add) against your saved *filters* and shows which tickers pass today. A filter is a set of conditions that must all hold: channel measurements, price / indicator comparisons, and the state of one of your constructed strategies ("bought today", "holding", ...). Use it to find candidates every day after the download, then open a ticker in the Indicators Chart or the Strategy Backtester.

The tab has three sub-tabs at the top: **Filters**, **Results** and **Universe**. Each has its own address, so Back / Forward and bookmarks work:

| Address | Opens |
|---|---|
| `#/screener` | **Filters** (list, or the filter editor) |
| `#/screener/results?filter=12&run=345` | **Results** of filter 12, run 345 (without `run`: the latest run) |
| `#/screener/universe` | **Universe** |

A link to a filter or run that no longer exists shows "Filter #N not found." or "Run #N not found." and the address is corrected.

When a filter finishes a run you have not looked at yet, the **Screener** tab in the header shows a number badge (new results). Opening the tab clears it.

Related sections: [constructor.md](constructor.md) (building the strategies a strategy condition runs, and using a filter inside a strategy), [backtest.md](backtest.md) (what "Open in Backtest" leads to), [indicators-chart.md](indicators-chart.md) (channels, the chart a ticker click opens), [watchlist-and-data.md](watchlist-and-data.md) (downloads and schedules), [glossary.md](glossary.md).

---

## Key ideas

**Universe.** About 200 tickers: the top 100 US stocks by market capitalization and the top 100 ETFs by assets, refreshed monthly, plus manual members. Every run evaluates the members that were in the universe *on the basis day* (a past run is not changed by later membership changes). See [Universe](#universe).

**Basis day (D).** The day a run is "about": the last *closed* daily bar at the moment of the run (SPY's calendar; if at least half of the members already have a later closed bar, that later day). Before the US close, today's bar is not closed, so the basis is the previous trading day. A run never reads any bar after the basis day.

**Basis week (W\*).** The last week that is closed as of the basis day. A US week is closed on its last trading day (normally Friday; Thursday when Friday is an exchange holiday).

**Basis month.** The last month that is closed as of the basis day. Only a filter evaluated on Month uses it.

**Evaluation timeframe (Eval TF).** A filter is evaluated on the close of the basis bar of its evaluation timeframe: the shortest timeframe of its conditions, **Day**, **Week** or **Month**; a filter with a strategy condition is always evaluated on **Day**. A Month filter answers for the last closed month, so its result changes once a month. The editor shows the timeframe at the top right: "Evaluated on **Day** closes". Hour and 5 Min are not available: such prices exist for only a few tickers of the universe.

**Conditions are AND-ed.** A ticker passes only when every condition passes.

**Ticker status.**

| Status | Meaning |
|---|---|
| **PASS** | All conditions hold on the basis bar. |
| **FAIL** | At least one condition does not hold (including "no current channel", "not enough history"). FAIL wins over "not evaluated": if one condition fails and another could not be evaluated, the ticker is FAIL. |
| **not evaluated** | A data problem prevented a decision (stale data, data gap, ...). It is neither a pass nor a fail. When prices are behind, the results offer to load them: see [Missing prices](#missing-prices). |

**Provisional (forming) week or month.** A condition may read a longer timeframe than the filter is evaluated on, with **Bars back** 0: the *current* week in a Day filter, the current month in a Day or Week filter. That period is built from the days up to the basis day and is not finished; its result can change when it closes. Such values and rows are marked *provisional* (`ᴾ`, **prov.**).

**Filter versions.** Every save of a filter creates a new version (v1, v2, ...). Each run remembers the version it used, so old results keep their meaning after you edit the filter.

---

## Filters

### Purpose
The list of all your screener filters, with their schedule, condition count and last run, and the actions on each.

### How to
1. Open **Screener** → **Filters**.
2. **+ New filter** opens an empty editor (see [Filter editor](#filter-editor)).
3. Per row: **Run now**, **Results**, **Edit**, **Duplicate**, **Delete**; the **Active** checkbox switches scheduled runs on / off.
4. Click a filter's name to open its results.

### Columns

| Column | Meaning |
|---|---|
| **Name** | Filter name (link to its results), version `vN`, note under the name, and a message after an action. |
| **Active** | On: the filter runs automatically after the downloads it is assigned to. Off: only **Run now** runs it. |
| **Schedules** | The download schedules it runs after; "manual only" when none. |
| **Conditions** | Number of conditions; with strategy conditions, e.g. "3 · 1 strategy" (hover: each strategy setup makes a run about 40 s longer). |
| **Last run** | Basis day of the last run, **PASS** count, and the change against the previous run: green `+N` entered, red `−N` exited. A status word is shown when it is not DONE (PARTIAL, FAILED, RUNNING, QUEUED). "never run" when there is no run. |

### Actions

| Button | What it does |
|---|---|
| **Run now** | Evaluates the filter at once on the current universe and opens its results. If the filter is already queued or running, the running run is opened instead. |
| **Results** | Opens the **Results** sub-tab for this filter (its latest run). |
| **Edit** | Opens the filter editor with the current version. |
| **Duplicate** | Asks "Name of the copy:" (default "<name> (copy)") and creates an independent copy. Names must be unique: "A filter named "X" already exists." |
| **Delete** | Confirms "Delete the filter "X"? It disappears from the list; its past runs are kept." |

### Statuses, warnings and errors
- **not readable by this server (newer format)** badge: the filter's current version was saved by a newer version of the application. It cannot be run, edited, duplicated or opened in Results here; only **Deactivate** (when active) and **Delete** are offered. A scheduled run of such a filter is recorded as FAILED with "filter version cannot be read by this server". Update the application to use it again.
- "No filters yet." — create one with **+ New filter**.
- "The backend does not serve the screener API (404) …" — the server is an old build or not fully started; restart it.
- "Could not load filters: …" — server not reachable or an error; reload the page.

---

## Filter editor

### Purpose
Create or change a filter: name, channel window, detector settings, schedules, and the list of conditions. You can **Preview** the unsaved filter before saving.

### How to
1. **+ New filter** (or **Edit** on a row). The heading shows "New filter" or "Edit filter (vN)".
2. Enter a **Name**; optionally a **Note**.
3. Set **Channel window start** (needed for channel conditions; also the default "Run from" of strategy conditions).
4. Tick the download schedules under **Run after downloads** and keep **Active** on if it should run automatically.
5. Add conditions with **+ Channel metric**, **+ Comparison**, **+ Strategy**. Order them with ↑ / ↓, remove with ✕.
6. Optional: open **Detector params ▼** to change how channels are found for channel conditions.
7. Press **Preview** to see what the filter would return now (nothing is stored), then **Save**. **Cancel** leaves without saving.

After a successful save the list shows "Saved "X" (vN)." — or the same with warnings (amber) if the server had remarks (see [Save warnings](#save-warnings-strategy-conditions)).

### Fields

| Label | Meaning | Default / range | Effect |
|---|---|---|---|
| **Name** | The filter's name. | required, up to 128 characters, unique | Shown in lists, results, and in strategies that use the filter. |
| **Channel window start** | First day of the price history the channels are found on (the same as the "From" date of the Indicators Chart). | 2020-01-01; not in the future | Changing it can change the channels and therefore every channel condition. With strategy conditions it is also their default **Run from**. |
| **Note** | Your description. | empty | Not used in the calculation. |
| **Run after downloads** | Download schedules after which the filter runs automatically. A disabled schedule is marked "(disabled)". | none = "manual runs only" | The run starts when the download finishes; tickers whose download failed get **download failed**. |
| **Active (runs after the assigned downloads)** | Whether scheduled runs happen. | on for a new filter | Off: only **Run now** / **Preview**. |
| **Detector params** | Settings of the channel detector for this filter's channel conditions (see [Detector params](#detector-params)). | the Indicators Chart defaults | Only channel conditions are affected; **Min Width** also applies to Channel line and Channel width values. Log price is always on. |

Validation messages appear under the conditions after you press **Save** or **Preview**: "Name is required", "Start date is required", "Start date must not be in the future", "Add at least one condition", and the detector-range messages below. Invalid condition rows get a red frame and their own messages. A row the server rejected is outlined in red, with the server's message shown under the conditions.

### Detector params

These are the same settings as the **Channels** overlay of the Indicators Chart (see [indicators-chart.md](indicators-chart.md)) plus two yield limits that only a filter has. They change *which* channels exist; channel conditions then measure those channels. **Reset to defaults** restores the defaults.

| Label | What it changes | Default / allowed |
|---|---|---|
| **Channel Coverage (%)** | Share of bars whose highs / lows the channel must contain; the rest are treated as outliers. Lower = tighter channels, more bars poke outside. The box shows a fraction (0.95 = 95 %). | 0.95; above 0.5 and up to 1 (slider 0.80–0.99) |
| **Min Bars** | Shortest channel length, in bars. Larger = fewer, longer channels; smaller = more, shorter nested channels. | 5; whole number 2–1000 |
| **Min Width** | The narrowest channel the picture may contain, in **% of price** or **× ATR** (the select next to the number). A narrower channel is not shown and is never "the current channel": the wider channel around it is read instead. The very first (widest) channel of the history is always kept. *% of price or × ATR:* 10 % is a very wide channel for a bond fund and a narrow one for a volatile stock; 7 × ATR adapts to each ticker. A channel is confirmed only when it is at least **Confirm width** wide, so a number up to **Confirm width** leaves out no confirmed channel. Useful: 6 to 8 on Day, 5 to 6 on Week (measured with **Confirm bars** 10 and **Confirm width** 5). *Measured once:* the width is compared with ATR 14 of the channel's timeframe (Day channels: daily ATR, Week channels: weekly ATR) when the channel is confirmed, and again only when it is drawn anew. *One width for the whole filter:* it applies to every channel the filter reads: **+ Channel metric**, **Channel line** and **Channel width**. Changing the unit starts the number at 5 in % and at **Confirm width** in × ATR (a grey note under the field says so). The label reads **Min Width (× ATR)** while the unit is × ATR. | 5 %; 0 to under 100 %, or 1 × ATR and more (step 0.5; the slider ends at 20, the box takes more) |
| **Confirm bars** | How many bars a new channel must have before the conditions read it. Until then it is a draft, drawn again on every bar. Counted in bars of the channel's own timeframe. It rarely matters: a channel wide enough is usually much longer. | 7 in a new filter; whole number, 5 or more |
| **Confirm width** | How wide a new channel must be before the conditions read it, as a multiple of ATR 14 of the channel's timeframe. A lower number confirms channels earlier and gives more, smaller ones. It says when a channel is final; **Min Width** says which channels are read at all. | 3 × ATR in a new filter; 1 or more |
| **Min Annual Yield (%)** | Hides channels falling faster than this per year. At or below −100 % = no limit. | effectively no limit; min must not exceed max |
| **Max Annual Yield (%)** | Hides channels rising faster than this per year (e.g. 200 hides channels growing more than 200 %/year). | effectively no limit (the slider is 10–1000 %; touching it sets a real ceiling) |

The yield limits only *hide* channels; they do not change the channel structure. But a hidden channel cannot be the "current" channel, so a filter with a yield limit can report a different current channel, or "no current channel".

**Older filters.** A filter saved before **Confirm bars** and **Confirm width** existed uses 10 bars and 5 × ATR, and its results stay the same. The fields show these numbers with the line "Saved before this setting existed: 10 bars, 5 × ATR." and the button **Use 7 bars, 3 × ATR**. After the click a note says "Confirm bars is now 7 and Confirm width 3 × ATR. The filter may pass other tickers." with **Undo**. Save to keep the new numbers. A strategy with a rule linked to the filter keeps the old ones until you update the link. What the numbers do to the channels: [Confirm bars and Confirm width](constructor.md#confirm-bars-and-confirm-width).

While the filter reads a channel, the closed **Detector params ▼** shows its width next to the button, for example "min width 7 × ATR", and the confirmation numbers when they are not 10 and 5: "min width 5 %, confirmed from 7 bars, 3 × ATR"; with an error in the field it shows "min width: invalid" in red.

Error texts: "Channel coverage must be in (50, 100] %", "Min bars must be an integer 2..1000", "Enter Min width.", "Min width must be in [0, 100) %", "Min width must be 1 × ATR or more.", "Confirm bars must be a whole number, 5 or more.", "Confirm width must be 1 × ATR or more.", "Min annual yield must not exceed max annual yield". The Min Width error is shown under the field when you leave it or press **Save** / **Preview**; **Detector params** then opens, and the filter is not saved or previewed until it is fixed.

The results header of a run shows **Min width** (for example "7 × ATR") when the run's filter version did not use the default 5 %, and **Channels confirmed from** (for example "7 bars, 3 × ATR") when it did not use 10 bars and 5 × ATR.

---

## Conditions

Each condition is a numbered row with a coloured heading (**Channel**, **Compare**, **Strategy**), its controls, a help line, and a plain-English caption of what it checks (the ⓘ next to the caption shows the compact code form, e.g. `DAY close[0] > WEEK close[−1] × 1.005`). At least one condition is required.

### Channel conditions (+ Channel metric)

**Purpose.** Test a measurement of a price channel of the ticker on the basis bar: "the current daily channel is rising more than 20 % a year and the close is in its lower quarter".

**How the channel is chosen.** For each ticker the channels are found on the bars from **Channel window start** to the basis day (Day), the basis week (Week) or the basis month (Month), with the filter's **Detector params** — the same picture the Indicators Chart draws with those dates and settings. The *current* channel is the deepest confirmed channel that is visible on the last bar; its parent and grandparent are the channels it sits inside. Only closed bars are used: the forming week or month never takes part in a Week or Month channel. To compare a price with a channel's line, or a channel's width with ATR, use a comparison: see [Channel line and Channel width](#channel-values).

Note: the screener measures the channel picture as it looks at the basis day. Strategies in the Constructor read channels bar by bar, as known at each past bar; that is why a filter's channel conditions can behave differently when copied into a strategy (see [Using a filter in the Constructor](#using-a-filter-in-the-constructor)).

**Fields.**

| Label | Meaning | Default / range |
|---|---|---|
| **Timeframe** | Timeframe of the channel. | **Day**; **Week**, **Month** |
| **Channel** | Depth: **Current (0)** = the current channel, **Parent (1)**, **Grandparent (2)**. | Current (0) |
| **Metric** | What is measured (table below). | Width, % of price |
| **Min** | Lower bound, inclusive; empty = no bound. | empty |
| **Max** | Upper bound, inclusive; empty = no bound. | empty |

At least one of Min / Max is required ("set min, max or both"); "min must be ≤ max".

| Metric | Meaning | Unit |
|---|---|---|
| **Width, % of price** | Distance from the lower to the upper line, in % of price. | % |
| **Slope, % per year** | Signed slope of the channel per year (252 daily / 52 weekly / 12 monthly bars). −30 = falling 30 % a year. | %/yr |
| **Position in channel** | Where the close is in the channel: 0 = on the lower line, 1 = on the upper line. Not clipped: below 0 = under the channel, above 1 = over it. | — |
| **Age, bars** | Bars of the channel's timeframe since the channel started (not since it was confirmed). | bars |
| **Touches of upper line** | How many times price touched the upper line. | count |
| **Touches of lower line** | How many times price touched the lower line. | count |

Examples: "near the lower line of a rising channel" = Day · Current · Slope ≥ 10 and Day · Current · Position ≤ 0.25.

**Outcomes.** FAIL with "no current (confirmed, visible) channel", "no visible parent (level 1)", "no visible grandparent (level 2)", or "not enough history" (fewer bars than **Min Bars** in the window).

### Comparison conditions (+ Comparison)

**Purpose.** Compare two values on the basis bar: price with an average, an indicator with a number, this week's close with last week's, and so on.

**Layout.** **Left value** · **Op** · **Right value** · **Tolerance %**, and below them an optional margin. A new row is Close (Day) **is above** SMA 50 (Day); its sentence reads "the current day's close is above the current day's SMA 50".

**Value fields (each side).**

| Label | Meaning | Default / range |
|---|---|---|
| **Source** | Where the value comes from: **Price bar** (a field of the bar) or an indicator; on the right side also **Number** and **k × indicator**. | Left: Price bar; Right: SMA |
| **Timeframe** | **Day**, **Week** or **Month**. Longer than the filter's own timeframe with Bars back 0 = the week or month so far (badge **provisional**). | Day |
| **Field** | For Price bar: **Open**, **High**, **Low**, **Close**, **Volume**. | Close |
| **Length** | Bars the indicator uses (each indicator has its own range; hover the box). For the US 2Y yield: **Length, days**. | indicator default |
| **Benchmark** | For correlation: the ETF it is correlated with (US benchmarks: SPY, QQQ). | SPY |
| **Form** | For Kairi: % of SMA, close / SMA, or ATR(14) multiples. | % of SMA |
| **Price** | For Lowest / Highest of N bars: **Low**, **High** or **Close** of each bar. | Low / High |
| **Source of the average** | For Average of N bars: **Volume** or **ATR %**. | Volume |
| **Position**, **In**, **Channel**, **Channel detector** | For Channel line and Channel width: see [below](#channel-values). | 1, Price, Current (0), default settings |
| **Bars back** | 0 = the basis bar, −1 = the bar before, ... on the value's own timeframe. | 0, for Average of N bars −1; −100 to 0 |
| **Value** | For Number: the constant. Fits any unit. | — |

The unit of the value is shown next to it (price, price range, %, ratio, volume). Both sides must have the same unit; a number fits any side. The right-side menu disables sources of another unit.

**Indicators available** (same as in the Constructor; see [constructor.md](constructor.md) / [glossary.md](glossary.md)): Moving average (SMA), SMA slope, RSI, ATR, ATR as % of price, Efficiency ratio, Close position in bar (IBS), Correlation with a benchmark, Kairi — distance from MA, Lowest of N bars, Highest of N bars, [Standard deviation](constructor.md#standard-deviation), [Average of N bars](constructor.md#average-of-n-bars) (of Volume or ATR %), [Channel line and Channel width](#channel-values), and in the group **Rates** the [US 2Y yield](#us-2y-yield), its SMA and its slope. In the screener SMA lengths are 5–200. Any length works at once: an average that is not stored for a ticker yet is calculated from its daily or weekly closes during the run. You do not have to prepare anything. (A [strategy condition](#strategy-conditions--strategy) is different: see [SMA preparation](#sma-preparation).)

*Example — near a 52-week high:* close (Day) **is above** Highest of N bars (high, **Week**, Length 52, **Bars back** −1) finds tickers that closed above the highest weekly high of the 52 weeks before the current week. With **Bars back** 0 the window includes the basis bar and a close can never be above it; saving such a filter shows a warning.

**Op.** **is above (>)**, **is at or above (≥)**, **is below (<)**, **is at or below (≤)**.

**Tolerance %.** The right side is multiplied by (1 + t/100). +1 with "is above" = at least 1 % above; −5 with "is below" = more than 5 % below. Must be between −50 and 50 (exclusive). Default 0.

**Margin.** **+ Margin (ATR / Standard deviation / Channel width)** moves the right value by a number of average ranges: "close is above SMA 50 + 2 × ATR 14" finds tickers at least two average ranges above the average. Fields: **Sign**, **Multiple k** (0 to 50), **Indicator** (**ATR**, **Standard deviation** or **Channel width** in price), **Timeframe** (**Day** or **Week**), **Length** and **Bars back** (−1 = the ATR before the basis bar, so a big bar does not raise its own hurdle); **Remove margin** takes it away. The tolerance is applied first, then the margin. It fits comparisons of prices only; for other units the button is disabled. It works as in a strategy: see [constructor.md](constructor.md#margin).

**k × indicator.** When the left value is a distance in price (ATR, Standard deviation, or Channel width in Price), a volume or ATR %, the **Source** of the right value also offers **k × indicator**: "the width of the current channel is at or above 7 × ATR 14", or "volume is above 1.5 × the average volume of the 20 days before". For a weekly volume use **Bars back** −1 on both sides: the current week is not complete yet. **Tolerance %** and the margin are hidden then. See [constructor.md](constructor.md#k-indicator).

<a id="channel-values"></a>
**Channel line and Channel width.** Two sources that read the ticker's price channel as a value:
- **Channel line** = the price of a line of the channel. **Position** 1 = the upper line, 0 = the lower line, 0.5 = the middle.
- **Channel width** = the distance between the two lines, **In** **Price** or **% of price**.

How to find tickers that closed above their channel:
1. Press **+ Comparison**. Left value: **Price bar**, Close. **Op**: **is above (>)**.
2. Right value: **Source** **Channel line**, **Position** 1.
3. Optionally press **+ Margin (ATR / Standard deviation / Channel width)** and lower **Multiple k** to 0.5 or less, for example 0.3.

How to keep only wide channels: left value **Channel width**, **In** Price; **Op** **is at or above (≥)**; right value **k × indicator**, ATR 14, **Multiple k** 7. Start well above the filter's **Confirm width**: a channel is confirmed only when it is at least that wide, so a multiple up to that number passes almost always. How many bars pass at each multiple: [Channel width](constructor.md#channel-width).

Behavior:
- **What is read.** The channel as it was known on the bar before the basis bar, with its lines extended to the basis bar. On **Day** that is the day before the basis day; on **Week** or **Month** the channel after the week or month before. With **Bars back** −1 everything moves one bar back.
- **Two readings on one day.** A **+ Channel metric** condition measures the channel including the basis day, Channel line and Channel width the one known the bar before. On a day when the price leaves its channel the two can differ: the metric may already see another channel while the line is still that of the channel just broken. The note under the row reminds you of this.
- **Settings.** Each value has its own **Channel detector** block for coverage, min length and min age. Its min width is the filter's **Min Width** from **Detector params**, shown in the block ("min width 7 × ATR (filter)"); one filter never reads two widths. **Change** in the block opens **Detector params** at the field. The yield limits and the **Channel window start** do not change the value.
- **Min Width is not a "no signal" filter.** A narrower recent channel is replaced by the wider one around it. To drop tickers with a narrow channel, add a condition on **Channel width**, for example at least 7 × ATR 14.
- **In a strategy.** A filter linked into a strategy keeps its own Min Width, also in × ATR; the rule names it when it differs from the strategy's. A copied filter takes the strategy's **Min channel width**; if the strategy reads no channel yet, it takes the filter's.
- **Older filter versions.** A version saved with its own min width on a value keeps running as it was saved. When you open it, the row says, for example, "⚠ Saved with its own Min width 10 % for this value. It now uses the filter's Min Width (5 %); Save stores that as a new version."
- **The same answer as a strategy.** The value uses the whole price history of the ticker and only bars that were known at that moment, exactly as a strategy does. So the same comparison with the same settings gives the same answer in a filter and in a strategy on that bar. One exception: a Week filter reads closed weeks only (a Month filter closed months). If the basis week of a ticker is still open (for example a Moscow ticker with weekend sessions and a Friday basis day), the condition is "not evaluated" with **data gap**, while a strategy shows a provisional number.
- **No channel.** Without a channel at the chosen depth the comparison does not pass.
- **On the chart.** Clicking a ticker opens the Indicators Chart with the filter's **Detector params** (Min Width with its unit) and includes the basis day, so the channel drawn there can differ from the one the value was read from.
- **Day**, **Week** and **Month**. More about both values: [Channel line](constructor.md#channel-line), [Channel width](constructor.md#channel-width).

**Which bar is read.**
- Day, Bars back 0 = the basis day; −k = the k-th trading day before it.
- Week in a Week filter, Bars back 0 = the basis week (last closed week). Month in a Month filter = the basis month (last closed month).
- Week in a Day filter, Bars back 0 = the week of the basis day, built from its days up to the basis day (provisional until the week closes); −1 = always the week before that week. Month in a Day or Week filter works the same way with the month of the basis day.
- If a bar that should exist on the market calendar is missing for the ticker, the condition is "not evaluated" with **data gap**.

**Unit errors.** "Both sides of a comparison must be in one unit: a price (open / high / low / close / SMA) with a price, volume with volume, a % value (RSI, ATR %, SMA tilt) with a % value, a ratio (IBS, efficiency ratio) with a ratio. A constant fits any side." For ATR: "ATR is a distance in price, not a price: compare it only with another ATR or a number. For a threshold in % of the price take ATR % instead."

Other messages: "the left operand must be a bar field or an indicator (not a constant)", "... length must be ...", "... Bars back must be a whole number from −100 to 0", "tolerance must be between −50 and 50 % (exclusive)", "X is a … benchmark; the screener's universe trades on US".

<a id="us-2y-yield"></a>
#### US 2Y yield in a filter

**US 2Y yield**, **US 2Y yield SMA** and **US 2Y yield slope** (group **Rates**) are described in [constructor.md](constructor.md#us-2y-yield). They have **Daily** in place of a timeframe, **Length, days** in place of **Length** (days on every timeframe of the filter), **Days back** in place of **Bars back**, and no **Tolerance %**. In a filter:
- *Same value for all tickers.* A condition that compares only yields and numbers gives the same answer for all tickers whose last price is of the same day: when it fails for all of them, the filter finds nothing. On a Week or Month basis a ticker without a price for the last session is judged by the yield known on its own last day, so its answer can differ (see [Market condition](#market-condition)). A blue line reminds you after **Save** and above a preview.
- *Missing value.* When the yield is missing, a ticker that needs it cannot pass. Tickers that fail another condition are shown as FAIL, all others as not evaluated. Click **Load rates** in the [market condition](#market-condition) line above the results.
- A filter with yields alone is evaluated on **Day** closes.
- It says nothing about a single stock. Combine it with conditions on price.

### Strategy conditions (+ Strategy)

**Purpose.** Ask, for every ticker, "what is my constructed strategy doing on the basis bar?" — e.g. "it bought today", "it is holding a long", "rule R2 passes". The screener runs the strategy on each ticker from the **Run from** date to the basis day (long only, fills at the close of the signal bar, as in the Backtester) and checks its trades on the basis bar.

**How to.**
1. **+ Strategy** adds a row.
2. **Strategy**: pick one of your constructed strategies ("Choose a strategy"). If you have none: "Build one in the Strategy Constructor first."
3. **Version**: the version to run (the current one is marked "(current)"). The condition stays on this version until you switch.
4. **Parameter values**: **Strategy defaults** or **Saved case** (then choose a case from the list). "N values · ▸ show" lists the values; values different from the defaults are bold (hover shows the default). A **Min channel width, %** that comes from the case is listed too when the strategy's conditions have different widths; it has no default then and is not bold.
5. **Timeframe**: **Day**, **Week** or **Month** (only the timeframes the strategy can run on are enabled).
6. **State on the basis bar**: what must be true (table below); for **Bought within the last N bars** enter the number in **bars**; for **A rule holds** pick the rule ("Pick a rule").
7. **Run from**: the start of the strategy run (follows the filter's **Channel window start** until you change it).
8. **Preview** with a few tickers in **Only tickers** first: a strategy run over the whole universe takes about 40 s.

**Fields.**

| Label | Meaning | Default / range |
|---|---|---|
| **Strategy** | One of your constructed strategies. The facts line under it shows rules, parameters, "runs on Day, Week", "has short rules", "uses Levels", "uses a channel". | — |
| **Version** | Version pinned by the condition. A newer version shows the button "vN available · Use vN". | the current version when picked |
| **Parameter values** | **Strategy defaults**: each parameter's default. **Saved case**: the best values an optimization found (cases of this strategy only). The values are copied into the filter: later changes to the strategy or the case do not change the condition. There is no grid: the screener does not optimize. | Strategy defaults |
| **Timeframe** | Bars the strategy runs on. Day: up to the basis day. Week, Month: the week or month of the basis day while it is still open (provisional, its days up to the basis day), else the last closed one. | Day |
| **State on the basis bar** | See below. | Bought on the basis bar |
| **bars** | For **Bought within the last N bars**: 1 to 20 bars of the timeframe, the basis bar included (1 = bought on the basis bar). | 3 |
| rule | For **A rule holds**: the rule (shown as "R1 Buy: …"). | — |
| **Run from** | The strategy runs on each ticker from this date (or from the ticker's first bar, if later) to the basis day. A fixed date, not a moving window. | = filter start ("= filter start"); with a saved case, the case's start ("= case start"); 2000-01-01 to today |

**↺ filter start** makes Run from follow the filter's Channel window start again; **↺ case start** sets it to the case's start date.

**States.**

| State (menu) | Column header | Passes when |
|---|---|---|
| **Bought on the basis bar** | `S1 bought today` | The strategy opened a long on the basis bar (at its close). |
| **Sold on the basis bar** | `S1 sold today` | It closed its long on the basis bar (a sell rule, or a sell-short rule closing the long). |
| **Is in a long** | `S1 holding` | It is in a long after the basis bar, including a buy on that bar. |
| **Has no long** | `S1 flat` | No long after the basis bar (also when a sell-short rule fired: the screener runs long only). |
| **Bought within the last N bars** | `S1 bought ≤3 bars` | Bought on one of the last k bars up to the basis bar and still in that long. |
| **A rule holds** | `S1 R1 passes` | That rule's conditions hold on the basis bar, whether or not it made a trade (e.g. the buy rule passes while already long). Rules that read the open trade see the strategy's own position. |

`S1`, `S2`, ... number the strategy conditions of the filter in order.

**Strategy runs and the limit.** Each different *setup* — strategy, version, parameter values, timeframe, Run from — is one run over the whole universe (about 40 s). Several conditions with the same setup and different states share one run and cost nothing extra. At most **3** runs per filter; the counter "Strategy runs: N of 3" is shown, and **+ Strategy** is disabled at the limit ("3 strategy runs already — the most in a filter …"). The editor shows the expected time, e.g. "2 strategy runs: about 1½ min for the universe. Try a few tickers in "Only tickers" first."

A strategy condition always makes the filter a Day filter, also when the strategy itself runs on Week or Month.

**Why Run from matters.** A strategy's state today can depend on where its run started (an earlier trade still open, a filter warm-up). A fixed date makes yesterday's answer stable: it never changes without new data. An earlier date gives a slower run and less dependence on the start. Changing it can change today's answer for some tickers (in tests about 4–12 % of the universe).

**Badges and lines in the row.**

| Shown | Meaning / what to do |
|---|---|
| **vN available · Use vN** | A newer version exists. The condition keeps its version until you click. Switching keeps the values that still exist and takes the new version's defaults for the rest; then save. |
| **strategy deleted** | The strategy was deleted in the Constructor. The condition keeps running its stored version with the stored values, but **Backtest** from the results is not available for it. A deleted strategy cannot be picked again for a new pick. |
| **vN can't be read here** | That version was saved by a newer application; runs of this filter fail until the server is updated. |
| **strategy not found** | The pinned version is not on this server. |
| Position-dependent badge | The strategy has rules that read its own open trade (see [constructor.md](constructor.md)). |
| ⚠ "SMA N is stored for X of Y universe members …" | The strategy needs an SMA length most universe tickers do not have yet; those tickers will be "not evaluated". Saving the active filter computes it in the background. |
| ⟳ "SMA N (day) is being computed for X of Y members… a / b" | The background computation is running (progress). "will be computed when the current download finishes" = waiting for a download. |
| ⚠ "… is not stored … (the last computation failed: …)" | The background computation failed. Use **Recalc indicators** in the Universe sub-tab, or save the filter again to retry. |
| "Fitted on QQQ (Day, 2021-01-04…2025-12-31, 42 trades)." | Facts of the chosen saved case. "Case #N was deleted; the values stored in the filter are used." if it is gone. |
| "Version set to vN: the case was optimized on vN." / "Run from set to …, the case's start." | Picking a case also takes its version and start date. |
| "vN can't run on Day: the timeframe is set to Week." | The picked version cannot run on the row's timeframe; it was switched. |

**Case warnings** (shown under the case): the case had a trade start date (the screener runs from the Run from date with no trade start); the case was fitted on another timeframe; the case lacks values for some parameters (defaults are used); the case was fitted on a ticker that is not in the universe. A case with two or more strategies is listed as "(not supported)".

**Row errors.** "choose a strategy", "choose the state on the basis bar", "the number of bars must be a whole number from 1 to 20", "pick a rule of «X» vN", "the run-from date must be a date from 2000-01-01 and can't be in the future", "«X» vN can't run on Week. Choose Day.", "this would be strategy run 4; at most 3 in a filter (about 40 s each). Use the same strategy setup as condition N with another state, or remove a strategy condition."

#### Save warnings (strategy conditions)
After **Save** the list may show warnings in amber:
- the strategy has a newer version; the filter keeps the pinned version until you update it;
- the strategy is deleted: the filter keeps running this version; "Open in Backtest" is not available;
- the strategy has no buy rule: it never opens a long, so "bought", "in a long" and "bought within" never pass;
- an SMA the strategy needs is not stored for all universe members (or "is being computed" while the background job runs).

#### SMA preparation
Universe tickers keep only a minimal set of indicators. When you save an **active** filter whose strategy needs SMA lengths that are missing or out of date for universe members, the application computes exactly those SMAs from the stored prices in the background (no download). The save never waits for it. Until it finishes, the affected tickers show "not evaluated" with **SMA N not stored** / **SMA N out of date**. While it runs, cells and notes say "SMA N is being computed… (a / b)"; when it finishes on the page, "SMA N ready - run the filter again". Then press **Run now**. If a download is running, it waits until the download finishes.

---

## Preview

### Purpose
Evaluate the unsaved filter right now (or as of a past moment) without storing a run. Use it to tune thresholds.

### How to
1. In the editor, optionally fill **Preview as of (ET, optional)** and **Only tickers (optional)**.
2. Press **Preview**. The button shows "Previewing… a/b" and a progress block appears ("Evaluating the universe… ", "about N s left"). **Cancel** stops it; the tickers done so far are shown, with "Cancelled: N of M tickers were evaluated before the stop."
3. The result appears below the editor under "Preview (not stored)", in the same table as [Results](#results) (no comparison with a previous run).
4. If prices are missing, a notice under the counts offers **Download prices**; the preview then runs again by itself. See [Missing prices](#missing-prices).

### Fields

| Label | Meaning | Default |
|---|---|---|
| **Preview as of (ET, optional)** | Evaluate as of a past New York date and time: only bars up to then, the universe membership then, and bars judged closed or not at that moment. | empty = now |
| **Only tickers (optional)** | Evaluate only these tickers (comma or space separated; members or not). | empty = whole universe |

The name is not required for a preview; everything else is validated as for Save.

### Errors
- "Another preview is running (strategy previews take about 40 s) — try again in a moment." — only one preview at a time.
- "Preview failed: …" — the server's reason (e.g. a validation message).
- "This preview is no longer on the server (only the last few are kept): preview again, then open the Backtest." — from **Backtest** on an old preview row.

---

## Running a filter

- **Automatically:** an active filter runs after each download of the schedules ticked in **Run after downloads**. For the universe this is normally the daily universe download (see [Universe](#universe)).
- **Manually:** **Run now** in the list or in Results.

Runs are queued: "Queued behind another run…" while another run is evaluated. While a run is going you see "Run #N · RUNNING · a of b tickers", a progress bar and "about N s left"; with strategy conditions also "N strategy runs (about …). You can leave this page; the run continues."

### Run statuses

| Status | Meaning |
|---|---|
| **QUEUED** | Waiting for another run to finish. |
| **RUNNING** | Being evaluated. |
| **DONE** | Finished; every ticker got PASS or FAIL. |
| **PARTIAL** | Finished, but some tickers are "not evaluated" (data problems). The PASS / FAIL results are valid. |
| **FAILED** | The run could not be done ("The run failed: …"). Common reason: the filter or a strategy version cannot be read by this server. |
| **CANCELLED** | A stopped preview. |

The Run selector may also show how the run was started: MANUAL (Run now) or SCHEDULE (after a download).

---

## Results

### Purpose
See the outcome of one run of a filter: counts, what changed since the previous run, and a row per ticker.

### How to
1. **Results** sub-tab (or a filter's name / **Results**).
2. **Filter**: choose the filter. **Run**: choose a run (latest by default); each entry reads `#id · basis day · status · PASS n`, followed by MANUAL or SCHEDULE when the run recorded how it was started (older runs show nothing). The last 30 runs are listed.
3. **Run now** runs the selected filter again.
4. Use the status buttons, **Hide duplicates** and column sorting to explore; click a ticker to open its chart.

Empty states: "Choose a filter.", "This filter has no runs yet — press "Run now".", "Choose a run.", "Loading the run…".

### Header line

| Item | Meaning |
|---|---|
| **Basis day** | The day the run evaluated (D). |
| **Basis week** | The last closed week (W\*). |
| **Basis month** | Instead of the basis week in a filter evaluated on Month: the last closed month, shown by its first day (2026-11-01 = November). |
| **Eval TF** | Day, Week or Month. |
| **As of** | The moment (New York time) the run or preview was evaluated as of: the time of the run, or the **Preview as of** value. |
| **Filter vN** | The filter version the run used. |
| **basis unchanged** | The basis is the same as in the previous run of this filter (e.g. you ran it twice on one day). |
| **S1 week**, **S1 month** | For a strategy condition on Week or Month: the week or month the strategy used, "forming week of 2026-11-23 (bars to 2026-11-25)" (with **provisional**) or "closed week of 2026-11-16". |

"This run used filter v3; the columns follow the current v4." appears when the column layout comes from a newer version than the run.

### Counts
**PASS n**, **FAIL n**, **not evaluated n**, **provisional n** "of N members". A message line may follow (e.g. "SMA 100 was being computed for 182 members during this run; run again when it finishes").

Notes for strategy conditions (above the table):
- "N of M tickers not evaluated by S1: the strategy needs SMA 100, which is not stored (or not up to date) for them yet. …" with what to do (wait for the computation, or save the active filter / **Recalc indicators**).
- "S1 uses «X» v2; v3 is available. Edit the filter to switch."
- "S1's strategy was deleted; its stored v2 still runs."

### Missing prices
When a run or a preview is shown, the application checks whether the prices of its tickers reach the last closed US session. If they do not, a notice appears under the counts. Tickers that were not checked did *not* fail the filter: there was nothing to check them on.

1. Press **Download prices**. It loads every ticker that is behind, not only those the filter could not check; otherwise the others would be behind in the next run. Nothing is downloaded without your click. A full download can take about half an hour.
2. The notice shows the progress, "Downloading prices: 84 of 206 tickers".
3. When it finishes, the same filter (or preview) runs again by itself, once. For a filter this is a new run in the history; the old run is not changed.

| Notice | Meaning / what to do |
|---|---|
| "Prices are missing for N of M tickers" | Many tickers are behind (10 % or more). It names the day most of them end on and the last closed session. |
| "Prices of N of M tickers end before Dec 18 (…)" | Only a few are behind. |
| "These results use prices up to …" | Every ticker was checked, but on an older day than the last closed session. |
| "Another download is running (a of b). Yours starts after it if it is still needed." | Only one download runs at a time. Leave the page open and the rest happens by itself. |
| "Prices are loaded now." | The prices arrived after this result was made. Press **Run again** (**Preview again** for a preview). |
| "The download finished: N of M tickers loaded, …" | The filter did not run again by itself. Press **Run again** / **Preview again**. If some tickers failed, **Download prices** tries them once more. |
| "N of M tickers have no newer prices at the source (halted or delisted?)" | A download does not help; there is no button. |
| "N of M tickers were not checked: data gap (N). …" | Another reason that a download does not fix; see the reason in the table. |
| "Data is being changed. Try again in a moment." | Prices are being deleted or repaired right now. |

The filter does *not* run again by itself when you edited the draft or the filter meanwhile, opened another run, left the page, or when the download failed or was cancelled. The download itself goes on when you leave; when you come back, the notice shows its progress or **Run again**.

Good to know:
- M counts the universe members plus SPY and the benchmarks the filter uses, so it can differ slightly from the number of members in the counts.
- Today's session counts only after it has closed and settled (about half an hour after the close).
- For a filter only its latest run shows the notice. For a preview as of a past moment, the last closed session *at that moment* counts.

<a id="market-condition"></a>
### Market condition
A condition that compares only [US 2Y yields](#us-2y-yield) and numbers has its own line above the table, in results and in a preview. Several such conditions have a line each, in the order of the filter.

| Line | Meaning |
|---|---|
| ✓ "Market condition: US 2Y yield slope (20 days) −0.0069 pp per day, yield of 2026-12-16. Below 0: every ticker passes this condition." | The other conditions decide. With tickers judged by an earlier yield (last row) it says "every ticker judged by this yield passes this condition." |
| ✗ "… Not below 0: no ticker can pass." | A normal answer, not an error: the filter finds nothing, and the empty table says "No ticker passed: the market condition fails for all of them." With tickers judged by an earlier yield the line says "no ticker judged by this yield can pass."; those tickers can still pass, and the empty table does not give this reason. |
| amber "**Market condition not evaluated.** The US 2Y yield of 2026-12-23 is not loaded; the last value is 4.86 % of 2026-12-22. No ticker can pass until it is loaded." | A daily value is missing. Tickers that fail another condition are FAIL, all others not evaluated. |
| second line "2 tickers without a price for 2026-12-24 were judged by an earlier yield." | Only on a Week or Month basis. These tickers have no price for the last session, and a condition never reads a yield later than the price: each is judged by the yield known on its own last day. Their result can differ from the line above. The ✓ and ✗ lines then speak only of the tickers "judged by this yield"; the amber line says "A ticker that needs it cannot pass until it is loaded." (in an older run "A ticker that needs it could not pass."). |

**How to load a missing yield**
1. Click **Load rates** in the amber line. You stay on the page: "Loading rates…".
2. "Rates are loaded up to <date>. These results are from before.": click **Run again** (in a preview **Preview again**). Nothing runs again without your click.
3. If the load fails, the line gives the reason and **Try again**. "The yield of <date> is not published yet": wait, the usual time is shown.

The date is the day of the newest yield the condition used: a bar sees the value of the day before. For a filter only its latest run offers **Load rates**. Runs made before this line existed do not have it. **Download prices** does not load rates.

### Comparison with the previous run
"Compared with run #N" — the latest earlier run of the same filter with a *different* basis (re-running on the same day does not reset the comparison). "No previous run with another basis — nothing to compare" for the first run. "filter changed vA → vB" when the versions differ. Duplicates are counted once, by their primary member.

| Block | Meaning |
|---|---|
| **Entered** | FAIL before, PASS now. |
| **Exited** | PASS before, FAIL now. |
| **Undetermined (data)** | "Not evaluated" in one of the two runs, so no change can be stated. |
| **New in universe** | Members that were not in the universe in the previous run. |

Click a ticker chip to open it in the Indicators Chart.

### Table controls
- Status buttons **PASS** (default), **FAIL**, **Not evaluated**, **All**.
- **Hide duplicates** (on by default): index duplicates are folded under their primary member; the `+N` button next to the primary expands them.
- **Strategy context** (only with strategy conditions, on by default, remembered in this browser): shows the context columns.
- "N row(s)" count. Click any column header to sort; click again to reverse. Empty values sort last.

### Columns

| Column | Meaning |
|---|---|
| **Ticker** | Click: opens the Indicators Chart with the filter's detector params (without the yield limits), from the **Channel window start** to the basis day, on the timeframe of the first channel condition (Day if none). |
| **Name** | Company / fund name. |
| **Kind** | STOCK or ETF. |
| **Status** | PASS / FAIL / not evaluated, with the reason under it. |
| **Prov.** | **prov.** when a week or month that was not over took part: a Week or Month value with Bars back 0, or a strategy run on it. |
| **Close** | Close on the basis bar. |
| one column per condition | ✓ pass, ✗ fail, — not evaluated, plus the value (see below). The header is the short form (`Day L0 Slope %/year`, `W high[0] > W high[−1]`, `S1 bought today`); hover it for the full plain-English text; a market condition adds "Same value for all tickers.", unless some tickers were judged by an earlier yield. |
| **Last entry**, **Trades**, **Won**, **Open P&L** | Strategy context (per strategy run). |
| **Flags** | Data and member flags, "case ticker", "dup of X". |
| **Backtest** (button under the row's last cell, no column header) | Opens the ticker in the Strategy Backtester (see below). |

**Condition cells.**
- Channel metric: the measured value.
- Comparison: "left vs right" values. A US 2Y yield slope has its sign: "+0.0095 vs 0.0000". With a margin the right value is the moved one, the number really compared, with the plain value after it: "750.00 vs 762.44 (before margin 741.94)"; with a tolerance too it says "before tolerance and margin". A dash in its place means the margin could not be calculated for this ticker. With **k × indicator** the right value is the multiple itself. **Tolerance %** alone does not change the cell: it shows the right value before the tolerance.
- `ᴾ` = a week or month that was not over took part.
- A reason under the cell when it is not a pass and differs from the ticker's reason.
- Hover: the bar dates of each side, the channel used (start date, level), the last bar of the series, missing calendar dates.

Number format: values ≥ 1 million as "1.23M", ≥ 1000 without decimals, ≥ 1 with 2 decimals, below 1 with 4.

**Strategy cells** (two lines):

| Outcome | Line 1 | Line 2 |
|---|---|---|
| PASS, bought / bought within | "bought 11-25 · 469.24" (date and fill price) | "long", or "long, 2nd bar" for "bought within" |
| PASS, sold | "sold 11-25 · 512.10" | "flat" |
| PASS, holding / flat | "long since 11-03" / "flat since 10-17" | — |
| PASS, rule passes | "R1 passes" | the position (long / flat) |
| FAIL | "long since …" / "flat since …" (or "R1 doesn't pass") | the reason if it is not simply "not met" |
| not evaluated | "not evaluated" | the reason (e.g. "SMA 100 not stored") |

The header has a second line: "defaults" or "fitted on QQQ" (values from a saved case; hover for the case). Hover a strategy cell for: the signal's description, last entry and exit with prices, "run from … (ticker from …)", the week used, and the reason in detail (e.g. "The strategy needs 200 bars before it can trade; this ticker has 150.").

**Strategy context columns** (information only, not part of the condition; ranking tickers by them is a selection bias, since one strategy is applied to many tickers):

| Column | Meaning |
|---|---|
| **Last entry** | Date and price of the last buy. |
| **Trades** | Closed trades of the run on this ticker. |
| **Won** | Share of closed trades that made money (hover: "N of M closed trades made money"). |
| **Open P&L** | Unrealized gain / loss of the open long in %, from the entry to the basis close; empty when flat. |

Two conditions with the same strategy setup share one set of context columns, labelled "S1 = S2".

**Flags.**

| Flag | Meaning |
|---|---|
| **case ticker** | The saved case's values were optimized on this ticker: its results here are in-sample (too optimistic). |
| **dup of X** | An index duplicate of member X (see [Universe](#universe)). |
| **SUSPECT_JUMP** | The basis close is more than 40 % above the previous close (or below it by more than about 29 %, the same jump downwards): check for a split or a bad quote. |
| **WEEK_STORED_MISMATCH**, **MONTH_STORED_MISMATCH** | The stored week (month) differed from the one built from its days; the screener used the rebuilt one, so the Indicators Chart may draw a slightly different Week (Month) channel. Hover the flag for this text. |
| LEVERAGED, INVERSE, ULTRASHORT, NON_US, LOW_LIQUIDITY, STALE | Member flags (see [Universe](#universe)). |

### Reasons

| Text (as shown) | Status | Meaning / what to do |
|---|---|---|
| condition not met | FAIL | The condition is false. |
| stale data (no bar on the basis day) | not evaluated | The ticker has no bar on the basis day (download behind, halted, delisted). Use **Download prices** above the table when it is offered: see [Missing prices](#missing-prices). |
| no price history | not evaluated | No prices at all. If its history is still to be loaded, **Download prices** above the table loads it; or use **Load history** in Universe. |
| not in the universe | not evaluated | Only in the notice above the table: a ticker typed in **Only tickers (optional)** is not an active member and has no prices for the day. |
| download failed | not evaluated | Its download failed in the triggering download job. |
| data gap (missing bar vs the SPY calendar) | not evaluated | A trading day (or a week) needed by the condition is missing for the ticker. |
| indicator value missing (not computed yet or no stored row) | not evaluated | The indicator has no value on that bar. A simple SMA comparison does not need a stored SMA: the average is calculated during the run. |
| stored WEEK differs from the DAY aggregate | not evaluated | Week data inconsistent with the days. |
| zero range (…): the formula divides by 0 | not evaluated | e.g. high = low, flat closes, or an average volume of 0 (a ticker without volume); the indicator is undefined. |
| US 2Y yield not loaded for <date> | not evaluated | A daily value the condition needs is not stored; it is often the value of an earlier day. Older runs say "for a day it needs". Click **Load rates** above the table, or see [Rates](watchlist-and-data.md#36-rates). |
| benchmark bar missing (the benchmark has no bar on that date) | not evaluated | Correlation needs a benchmark bar on the same date. |
| not enough history | FAIL | Too few bars for the channel (fewer than Min Bars) or for the strategy to start trading. |
| no current (confirmed, visible) channel / no visible parent (level 1) / no visible grandparent (level 2) | FAIL | The channel asked for does not exist on the basis bar (or is hidden by the yield limits). On Month a missing parent or grandparent is **not evaluated**, with "too few bars in the history to expect one": a price history has only some hundreds of months, so a missing one says nothing. |
| SMA not stored for this ticker yet … / stored SMA out of date … | not evaluated | See [SMA preparation](#sma-preparation). |
| the strategy failed on this ticker | not evaluated | The strategy run hit an error on this ticker. |

### Open in Backtest
The last column of each row:
- Filter without strategy conditions: **Backtest** opens the Strategy Backtester with this ticker on DAY.
- One strategy condition: **Backtest** opens the Backtester with that condition's strategy, version, values, timeframe, Run from date and the basis day as end date, and runs it once — you see the same trades the screener saw.
- Two or three strategy conditions: **Backtest ▾** with one item per strategy condition ("S1 «Name»") and **Plain backtest (ticker only)**.

If the ticker has only the minimal indicator set, the button shows "Preparing…" while the full set is computed first (about 10–30 s). Messages:
- "The download slot is busy … The full indicator set of X is recorded and will be computed by the next universe download (or retry when the slot is free)." — with **Open Backtest anyway** and **dismiss**.
- "A run is in progress in the Strategy Backtester — wait for it to finish, then open the Backtest again."
- "X: the strategy of this condition was deleted, so the Backtester cannot open it (the screener still runs its stored version)." (the item is disabled).
- "X is not a universe member — nothing to prepare." (the Backtester opens anyway).

---

## Universe

### Purpose
See and manage the ticker list the screener evaluates, its daily download, monthly composition refresh, price history and indicator state.

### How the universe is built
- **Automatic (AUTO) members:** the top 100 US stocks by market capitalization and the top 100 ETFs by net assets. Not taken: non-US companies (ADRs only as manual members, flag NON_US), preferred shares, leveraged / inverse ETFs (LEVERAGED, INVERSE), ultra-short bond funds (ULTRASHORT), and anything you excluded (it does not take a slot).
- **Manual (MANUAL) members:** tickers you add.
- **Refresh:** monthly (the date is shown as "Next refresh"). New leaders are added; AUTO members that dropped out become **INACTIVE** (their history is kept, no more downloads).
- **Membership history:** every run uses the membership valid on its basis day, so backward-looking results are not biased by today's list.
- **Duplicates:** an ETF or stock that moves almost exactly like another member (daily returns correlation ≥ 0.995 over a year) is marked "dup of" the member with the largest dollar volume. Duplicates are still downloaded and evaluated, but folded in results and counted once in the comparison. Leveraged / inverse funds are never duplicates. You can override the mark.
- **Indicator sets:** members keep a **MINIMAL** set (the SMA lengths used by active filters). Backtesting a member needs the **FULL** set (all SMA 5..100, ATR, RSI, and the rest) — **Prepare for strategies**.

### Summary and actions
Top block "Universe US": **Active**, **Inactive**, **Excluded**, **History pending** (active members whose history is not loaded yet), **Minimal indicators**, **Duplicate groups**, the version of the price-download library (e.g. "yfinance 1.3.0"), **Last refresh** (time and status), **Next refresh**. **↻ Refresh view** reloads.

**Daily download UNIVERSE_US:** enabled / disabled, the time (17:30 New York), last status. **Enable** / **Disable**. It is created disabled: enable it after the initial history load. Filters assigned to this schedule run after it.

| Button | What it does |
|---|---|
| **Refresh — dry run** | Computes the new composition and shows the plan without changing anything. |
| **Refresh now** | Applies the refresh (confirm first). Run a dry run first. If one is already running: "A refresh is already running — showing it." |
| **Load history (N pending)** | Downloads the missing price history of all pending members. |
| **Recalc indicators** | Brings the members' minimal indicators up to the SMA lengths of the active filters (no download). |

The refresh block shows the job status, its log (last 30 lines), and the plan: **Added**, **Deactivated (AUTO dropped out)**, **Reactivated**, **AUTO stocks**, **AUTO ETFs**, **Excluded candidates** (with flags and reason), **Duplicate groups** (primary ← members, with correlations), and errors.

History / prepare / recalc jobs use the shared download slot; the line "Label: job id — STATUS n %" follows the job (details in the Downloader tab). If another download holds the slot: "The download slot is busy (job …)." Pending history is then picked up by the next universe download.

### Add a member
**Add ticker (manual)**, **Kind** ("auto (from the last refresh)" / STOCK / ETF), **Note**, **Add**. Result: "X added (MANUAL). Its history is loaded by "Load history" or the next universe download." "X is already an active member." if it exists.

### Member table
Filters: **Active (n)** (default), **Inactive**, **Excluded**, **All**; **Stocks + ETFs / Stocks / ETFs**; **Search** (ticker or name).

| Column | Meaning |
|---|---|
| **Ticker**, **Name** | With category and your note. |
| **Kind** | STOCK / ETF. |
| **Source** | AUTO / MANUAL. |
| **Status** | **ACTIVE** (downloaded and evaluated), **INACTIVE** (dropped out or removed; history kept, not downloaded), **EXCLUDED** (excluded by you; the automatic refresh does not bring it back). |
| **Rank**, **Size** | Rank and market cap / net assets at the rank date. |
| **Flags** | LEVERAGED, INVERSE, ULTRASHORT, NON_US; **LOW_LIQUIDITY** (median daily dollar volume below $5 million, or 5 % or more days with zero volume); **STALE** / "stale Nd" (no fresh bar for 5 or more days); "dup of X" (manual / automatic). |
| **Data** | First … last daily bar; "history pending"; "no Day data". |
| **Indicators** | MINIMAL or FULL. |

Row actions: **Exclude** / **Include**; **Remove** (manual active members only: it becomes INACTIVE, history stays; an automatic member must be excluded instead); **Duplicate…** (enter the primary ticker; empty = "not a duplicate", "auto" = back to the automatic rule); **Load history**; **Prepare for strategies** (computes the full indicator set so strategies can run).

---

## Using a filter in the Constructor

A strategy rule in the Constructor can take the conditions of a screener filter (full description in [constructor.md](constructor.md#filter-link)):
- **LINK** keeps the conditions of one filter version as a read-only group in the rule; when the filter gets a newer version, the rule offers to update.
- **COPY** copies the conditions as ordinary, editable conditions.

What carries over and what does not:
- Comparisons carry over as they are, with their tolerance and margin. A Channel line or Channel width keeps its depth, position and its own **Channel detector** settings, and gives the same answer in the strategy.
- Channel conditions carry over with the filter's detector settings, but in a strategy they are read bar by bar (as known on each past bar), not as the channel picture at one day — results can differ from the screener's. **Touches** metrics cannot be linked and are skipped on copy.
- A real yield limit in **Detector params** blocks LINK; on COPY it becomes a "Slope, % per year" condition.
- Strategy conditions cannot be linked and are skipped on copy (a strategy cannot contain a strategy condition).
- The filter's Channel window start, universe, schedules and Active switch are not used by the strategy.

Deleting a constructed strategy warns how many screener filters use it; those filters keep running the stored version.

---

## FAQ

**Why does my filter show PASS 0?**
Check the status buttons (PASS is the default view) and the counts. If many tickers are "not evaluated", the table says "No ticker passed. N of M were not checked." Usually the prices are behind: press **Download prices** in the notice under the counts (see [Missing prices](#missing-prices)). For a strategy condition an SMA can be missing; see the reason column. Otherwise the conditions are simply too strict: loosen one at a time with **Preview**.

**Why is the basis day yesterday, not today?**
Today's bar is not closed until the US session ends and the data is downloaded. The screener only uses closed bars, so before that it evaluates the previous trading day.

**What does "provisional" / ᴾ mean?**
A week or month that was not over took part (a Week or Month value with Bars back 0 in a filter on a shorter timeframe, or a strategy on Week or Month run while its period is open). The result can change when the period closes. Use Bars back −1 for closed periods only.

**Why is a ticker "not evaluated" instead of FAIL?**
Something in the data prevented a decision (no bar on the basis day, data gap). It is not counted as a fail and appears under "Undetermined (data)" in the comparison. If another condition fails, the ticker is FAIL anyway.

**All my tickers are "not evaluated: stale data". What do I do?**
The prices of most tickers end before the basis day, so there was nothing to check. Press **Download prices** under the counts; the filter runs again by itself when the download finishes. See [Missing prices](#missing-prices).

**Do I have to calculate an SMA before I use its length in a filter?**
No. In a comparison any length from 5 to 200 works at once, also in a preview. Only a strategy condition needs stored averages: see [SMA preparation](#sma-preparation).

**The run says PARTIAL — are the results wrong?**
No. PARTIAL only means some tickers are "not evaluated". The PASS / FAIL rows are valid.

**Why does "no current channel" appear for a ticker that clearly has a channel on the chart?**
The chart must use the same dates and settings: click the ticker — it opens the chart with the filter's window, detector params and basis day. The yield limits of the filter are not used on the chart, so it can show a channel the filter hides. For a comparison with a Channel line or Channel width see [Channel line and Channel width](#channel-values): it has its own coverage, min length and min age (its min width is the filter's) and reads the channel of the bar before.

**Why is "+ Strategy" disabled?**
The filter already has 3 strategy runs. Reuse one: a condition with the same strategy, version, values, timeframe and Run from but another state costs nothing.

**Why are most tickers "not evaluated: SMA 100 not stored" for my strategy condition?**
Universe tickers keep only the SMA lengths active filters need. Save the filter while it is **Active**: the missing SMAs are computed in the background (watch "is being computed… a / b"), then press **Run now**. Or use **Recalc indicators** in Universe.

**Why does my strategy condition never pass "Bought on the basis bar"?**
Maybe the strategy has no buy rule (save warns), the timeframe is not the one you expect, or simply no ticker got a buy signal on the basis day. Try **Is in a long** or **Bought within the last N bars**, or Preview with one ticker and open it in **Backtest**.

**Does changing Run from change results?**
Yes, for some tickers (an open trade from an earlier start, warm-up). A fixed date keeps answers stable from day to day.

**What does "case ticker" mean?**
The saved case's values were optimized on that ticker, so its good result there is in-sample and not evidence for the other tickers.

**Can I see what the filter would have returned on a past date?**
Yes: **Preview as of (ET, optional)** evaluates with the bars, membership and bar closedness of that moment. It is not stored.

**Why does my preview not start: "Another preview is running"?**
Only one preview runs at a time. Wait, or cancel the running one.

**The Backtest button shows "Preparing…" for a long time.**
The ticker has the minimal indicator set; the full set is being computed by a download job. If the download slot is busy, it is done by the next universe download — use **Open Backtest anyway** or retry later.

**Why did the Backtester give different trades than the screener cell?**
**Backtest** on a strategy condition opens exactly the condition's setup (values, Run from, end = basis day). If you change dates or values in the Backtester, or the strategy has a newer version, results differ.

**What happens to old results when I edit a filter?**
They are kept and keep their meaning: each run stores the version it used ("This run used filter v3 …"). The comparison shows "filter changed v3 → v4".

**Does deleting a filter delete its results?**
The filter disappears from the list; its past runs are kept.

**Why is a filter greyed out with "not readable by this server"?**
It was saved by a newer version of the application. Update the server; meanwhile you can only deactivate or delete it.

**How do I make a filter run every day automatically?**
Tick the daily universe download under **Run after downloads**, keep **Active** on, and make sure the daily download is enabled in **Universe**.

**Why does the diff say "No previous run with another basis"?**
The comparison is made with an earlier run that has a different basis day. Running a filter twice on the same day does not create one.
