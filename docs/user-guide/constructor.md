# Strategy Constructor

The **Strategy Constructor** tab (address `#/constructor`, one strategy open: `#/constructor?id=12`) is where you build your own trading strategies from rules of the form "when all these conditions hold on a bar → emit this signal". A constructed strategy is versioned, runs in the Backtest, Optimize, saved cases, watches and screener filters like any built-in strategy, and can be previewed right here on one ticker. Use it when no ready strategy expresses your idea, to rebuild a ready strategy from a template and change it, or to combine pieces of other strategies, saved optimization cases and screener filters.

Contents: [Strategy list](#strategy-list) · [Create from a template](#templates) · [The editor](#editor) · [Rules](#rules) · [Comparison conditions and operands](#comparison) · [Indicators](#indicators) · [Timeframes of operands](#timeframes) · [Min channel width](#min-channel-width) · [Confirm bars and Confirm width](#confirm-bars-and-confirm-width) · [Indicator settings](#indicator-settings) · [Level zone settings](#level-zone-settings) · [Channel conditions](#channel) · [Channel line](#channel-line) · [Channel width](#channel-width) · [Level events and Levels values](#levels) · [Within and "From the last event"](#bricks) · [From my open long (position operands)](#position) · [Thresholds, axes and constraints](#axes) · [Limits](#limits) · [Import a screener filter (Link / Copy)](#filter-link) · [Unpack a strategy or case](#unpack) · [Saving, versions, deleting](#versions) · [Preview](#preview) · [Not evaluated reasons](#not-evaluated) · [Next-bar estimates](#next-bar) · [Errors and warnings](#errors) · [Running it in the Backtest](#run-in-backtest) · [FAQ](#faq)

---

<a id="strategy-list"></a>
## Strategy list

**Purpose.** The first screen of the tab: every constructed strategy that is not deleted, newest change first.

**How to**
1. Open the **Strategy Constructor** tab in the header.
2. Click a row (or focus it and press Enter / Space) to open the strategy in the editor. Ctrl / Cmd + click or a middle click opens it in a new browser tab. A click that ends a text selection (copying the name) does nothing.
3. **+ New strategy** opens an empty editor ("New strategy").
4. **Create from template…** opens the template dialog (see [Templates](#templates)).
5. **↻** reloads the list (for example after another browser tab saved a strategy).
6. **Delete** on a row deletes the strategy (see [Deleting](#deleting)).

While the editor is open the list is hidden; closing the editor brings it back with the row you just closed highlighted.

**Columns**

| Column | Meaning |
|---|---|
| **Name** | The strategy name, plus badges: **template** (created from a template; hover shows which), **PD** (position-dependent: a rule reads your open long, see [position operands](#position)), **filter update** (a linked screener filter has a newer version, see [statuses](#link-status)), and an "unreadable" badge (see below). |
| **Version** | Current version, `v3`. |
| **Rules** | Number of rules of the current version. |
| **Signal types** | The signal types its rules emit (`LongOpen`, `LongClose`, `LongBlock`, `ShortOpen`, `ShortClose`), coloured. |
| **Changed** | When the current version was saved. |

**Statuses and messages**
- **No constructed strategies yet.** — the list is empty; use **+ New strategy** or **Create from template…**.
- **Unreadable row** (greyed, hover: "Saved by a newer server version: it can't be opened here. Only Delete is available.") — the current version was saved by a newer version of the application and this server cannot read it. It cannot be opened, run, optimized, watched or saved in a case here; only **Delete** works.
- **Loading the strategies failed: …** — the server did not answer; press **↻**.
- **Strategy #12 does not exist (or was deleted).** — the address points at a strategy that is gone.

---

<a id="templates"></a>
## Create from a template

**Purpose.** Start from a ready, tested strategy instead of an empty editor. The template is copied into a new ordinary constructed strategy (v1); you then edit it like any other. The template itself never changes.

**How to**
1. In the list click **Create from template…**.
2. Pick a **Template**. The dialog shows its description, its **Rules** in plain words (hover a rule for the code text), its **Axes (the parameters Optimize sweeps)** with kind, default and grid, any **Constraints between axes**, and the timeframes it runs on ("Runs on Day and Week.").
3. If the template has **Options**, tick or untick them (the rules shown are the variant with the options at their defaults).
4. Edit **Name of the new strategy** (it must be unique) and press **Create**. The new strategy opens in the editor and a note "Created «…» v1 from the template." appears.

**Templates**

| Template | What it does | Axes (default, grid) |
|---|---|---|
| **Price vs MA** | Buy when the price is above the SMA by more than Gap %, sell when it is below the SMA by more than Gap %; nothing inside the band. | `$MaLength` length 100 (10..100 step 10); `$Gap` tolerance % 0 (0..5 step 0.5, never below 0) |
| **MA crossover** | Buy while the fast SMA is above the slow SMA (slow = fast + spread), sell otherwise. | `$FastLength` 20 (5..50 step 5); `$Spread` 30 (5..50 step 5) |
| **SMA tilt** | Long when the SMA's slope is above TiltBuy, short / exit when it is below TiltSell (slope = % of the SMA per bar over its last 5 values). Constraint `$TiltSell ≤ $TiltBuy`. | `$Length` 20 (10..100 step 10); `$TiltBuy` 0 (0..0.1 step 0.02); `$TiltSell` 0 (−0.1..0 step 0.02) |
| **Higher prev high** | Long when the bar's high exceeds the previous high, short / exit when the low falls below the previous low. On an outside bar (both) the short wins. On a Day run with Week values it becomes a different, in-week rule. | none |
| **Higher prev close** | Long when the close is above the previous close, short / exit when it is below. | none |
| **Higher close, below prev low** | Long when the close is above the previous close, short / exit when the close is below the previous bar's low. It holds through a lower close that stays above that low, so it trades less often than **Higher prev close**. | none |
| **Channel + higher high** | Built for Week. Buys a higher high while the close sits low in the current channel (position between BuyLow and BuyHigh); shorts / exits on a lower low high in the channel (position ≥ SellLow); exits below the channel (position ≤ StopPos) and when no channel exists. | `$BuyLow`, `$BuyHigh`, `$SellLow`, `$StopPos` (constants of channel position) |
| **Channel quartile** | Buys in the lower part of a rising channel when the price turns up, sells in the upper part when it turns down; a stop under the lower line that only moves up. Long only, position-dependent. See [Channel quartile](#channel-quartile). | `$BuyPos` 0.4, `$SellPos` 0.6, `$StopPos` −0.1 (constants of channel position); `$SmaLength` 5, `$N` 5 (lengths); all fixed |
| **Mean reversion** | Buys a close far below its average when RSI is low and the volume is not thin; sells when the close is far above the average, or moderately above it with a high RSI. Long only, position-dependent. See [Mean reversion](#mean-reversion). | `$Length` 20, `$RsiLength` 14 (lengths); `$EntryK` 2, `$ExitK` 2, `$RsiBuy` 35, `$RsiSell` 65, `$VolumeK` 0.7 (constants); all fixed |
| **Level breakout (bricks)** | Buys a confirmed breakout of a support/resistance zone and exits on the setup stop and a sticky (never-falling) support line; optional take-profit and regime filter. | depends on options; Levels settings linked to axes such as `$MinStrength`, `$TakeProfitStrength`, `$RegimeLength` |

**Options of "Level breakout (bricks)"**

| Option | Default | Effect |
|---|---|---|
| **Re-arm after stop / support break (default)** | on | The level tracker replays its own stand-alone virtual long; after its stop or support-break exit the zone is re-armed, so a later breakout of that zone can be bought again. Off: each zone confirms once. |
| **Take-profit** | off | Adds a rule: exit when the close reaches a resistance zone of strength ≥ `$TakeProfitStrength` (only while in the position). |
| **Regime filter** | off | The buy rule also needs close > SMA(`$RegimeLength`) of the run timeframe. |
| **Stop and sticky support from the trade's entry (default)** | on | The stop and the sticky-support line are measured from your trade's entry (also for an entry made by another strategy or a seeded watch position). Makes the strategy position-dependent (LONG only). Off: they follow the last level confirmation instead (stateless form). |
| **Separate sticky-support upgrade strength ($UpgradeStrength)** | off | The zone strength the sticky support may move up to gets its own axis instead of following `$MinStrength`. |

<a id="channel-quartile"></a>
### Channel quartile

**Purpose.** Trade the swings inside a rising price channel: buy near its lower line, sell near its upper line. All numbers of position count in the channel's width: 0 = the lower line, 0.5 = the middle, 1 = the upper line.

**Rules**

| Signal | When |
|---|---|
| **Buy** (two rules, one is enough) | The close is below the `$BuyPos` line and above the `$StopPos` line, *and* the price turns up: the SMA rises (first rule), or the close is above the highest close of the previous `$N` bars (second rule). |
| **Sell**: stop (two rules) | The close is below the stop line: the `$StopPos` line as it was on the entry bar, or its highest value since then, whichever is higher. So the stop follows the channel up and never moves down. |
| **Sell**: the channel no longer rises | The slope of the channel is at most 0.126 % per year, which is a flat or falling channel. |
| **Sell**: profit (two rules, one is enough) | You are in a long, the close is above the `$SellPos` line, *and* the price turns down: the SMA falls, or the close is below the lowest close of the previous `$N` bars. |

**The five numbers**

| Axis | Meaning | Default | Suggested range in Optimize |
|---|---|---|---|
| `$BuyPos` | Buy only below this position. Lower = only closer to the lower line, fewer trades. | 0.4 | 0.2 to 0.5, step 0.05 |
| `$SellPos` | Take the profit only above this position. Higher = closer to the upper line. | 0.6 | 0.55 to 0.8, step 0.05 |
| `$StopPos` | The stop line. −0.1 = 10 % of the channel's *width* below the lower line, not 10 % of the price; 0 = on the line. | −0.1 | −0.3 to 0, step 0.05 |
| `$SmaLength` | Length of the SMA whose direction confirms the turn. | 5 | 5 to 9, step 4 |
| `$N` | Number of previous closes for the new high or new low that confirms the turn. | 5 | 5 to 9, step 4 |

The order `$StopPos` < `$BuyPos` < `$SellPos` must hold for every combination. So do not let the ranges meet: a grid with `$BuyPos` 0.5 and `$SellPos` 0.5 in it is refused before the run. All five are fixed (Min = Max) until you give them a range, in the [Axes](#axes) table or in the Optimize form. Do not search all five at once: start with the three positions.

**Behavior**
- *The stop sells at the close.* It is checked once per bar, by the close, and the sale is at that close. A dip below the line within the bar does not sell, and after a sharp fall the price can be far below the line.
- *While the channel does not rise, nothing is bought.* The sell rule for a flat or falling channel works without a position too. On these bars no other strategy of the run can open a long either (see [signals and how they are merged](backtest.md#13-signals-and-how-several-strategies-are-merged)).
- *Which channel.* The template starts with **Min channel width** 5 %, **Confirm bars** 10, **Confirm width** 5 × ATR, **Coverage, %** 95, **Min channel length, bars** 5 and **Min age, bars** 30. A channel younger than 30 bars is skipped and the larger one around it is used. When there is none, no rule that reads the channel gives a signal, the stop included.
- *Warm-up.* Channels need history. Set **Trade start** some months after **Start Date** to leave it out of the trades.
- *Other timeframes.* The limit 0.126 % per year is the edge of a flat channel on Day bars. On another timeframe choose your own **Max** in the slope condition.

**How to require a rising parent channel**
1. Open the strategy in the editor. In the first **Buy** rule click **+ Channel**.
2. Set **Channel** to **Parent (1)** and **Metric** to **Slope, % per year**, and type 0.126 in **Min**.
3. Do the same in the second **Buy** rule. With only one of them changed, the other one still buys without the parent.

Use **Grandparent (2)** for the channel one size larger. For a falling parent leave **Min** empty and type −0.126 in **Max**. With such a condition the larger channel must exist: without it the rule does not buy. The sell rules stay as they are.

<a id="mean-reversion"></a>
### Mean reversion

**Purpose.** Buy an unusually deep fall and sell the return of the price above its average. "Unusually" is measured by the [standard deviation](#standard-deviation): in a calm stock a small move is already far, in a volatile one it is not.

**Rules**

| Signal | When |
|---|---|
| **Buy** | The close is below SMA 20 − 2 × standard deviation (20), which is the lower Bollinger band, *and* RSI 14 is below 35, *and* the volume of the bar is above 0.7 × the average volume of the last 20 bars. |
| **Sell**: far above the average | You are in a long and the close is above SMA 20 + 2 × standard deviation (20), the upper band. |
| **Sell**: above the average, RSI high | You are in a long, the close is above SMA 20 + 0.5 × standard deviation (20), *and* RSI 14 is above 65. |

**The seven numbers**

| Axis | Meaning | Default | Suggested range in Optimize |
|---|---|---|---|
| `$Length` | Bars of the average, of the standard deviation and of the average volume: one number for all of them. | 20 | 10 to 50, step 5 |
| `$EntryK` | How many standard deviations below the average the close must be to buy. Higher = deeper falls, fewer trades. | 2 | 1.5 to 3, step 0.25 |
| `$ExitK` | How many standard deviations above the average the close must be to sell. | 2 | 1 to 3, step 0.25 |
| `$RsiLength` | Length of the RSI, in all rules. | 14 | 7 to 21, step 1 |
| `$RsiBuy` | Buy only while RSI is below this number. | 35 | 25 to 40, step 5 |
| `$RsiSell` | The second sell rule needs RSI above this number. | 65 | 60 to 75, step 5 |
| `$VolumeK` | Buy only when the volume is above this share of its average. | 0.7 | 0.5 to 1.5, step 0.1 |

All seven are fixed (Min = Max) until you give them a range. Do not search all of them at once: the strategy trades rarely, and with few trades the best combination is easily a coincidence. Start with `$EntryK` and `$ExitK`. The 0.5 of the second sell rule has no axis; it is the parameter `R3.C2.margin.k`.

**Behavior**
- *There is no stop.* When the price keeps falling after the buy, the position stays open until one of the two sell rules is met. If you want a stop, add a **Sell** rule of your own or a stop strategy to the run.
- *Everything is decided and filled at the close of the bar.*
- *Without a long the sell rules are silent,* so they do not prevent a purchase of another strategy in the run. With a long opened by another strategy they do sell it.
- *The stored SMA is needed.* The run is refused when SMA 20 is not stored for the ticker and timeframe; on **5 Min** and **Hour** it often is not. In Optimize `$Length` can only take lengths that are stored. Calculate the SMA first, see [Indicators](#indicators).
- *From the first bar.* The averages read the bars before the run when they are stored, so the strategy can buy soon after **Start Date**.
- *A ticker without volume,* such as an index, is never bought. Remove the volume condition to trade it.
- *No price for the next bar.* The rules read the current bar's own volume, RSI and averages, so the strategy has no [next-bar estimate](#next-bar).
- *Hour and 5 Min.* The volume is uneven during the day: read [Average of N bars](#average-of-n-bars) before you use the template there.

**Errors**
- **A strategy named "…" already exists — choose another name.** — rename and press **Create** again.
- **The template "…" no longer exists.** — reopen the dialog.
- **Create** is disabled while the name is empty or the templates are loading.

---

<a id="editor"></a>
## The editor

**Purpose.** Edit one strategy: its name, rules, axes (optimizable parameters) and constraints, then save a version and preview it.

**Layout, top to bottom**
1. **Header**: **← Strategies /** (back to the list), the name and version (`v3`), badges **template** and **position-dependent**, **● Unsaved changes** when something is not saved, and **definition changed: saving creates v4** when the rules changed. On the right: **Runs on Day and Week.** — the run timeframes the rules allow, the question **Why not 5 Min, Hour, Month?** (press it for the reasons, see [Where a strategy can run](#where-a-strategy-can-run)) and the **request key** (`Constructed:12@3`, "assigned on save" for a new strategy). **Close ✕**.
2. **Name** (required, up to 128 characters) and **Description** (free text, not used in calculations).
3. **Attempts** (saved strategies only): how many times its versions were tested — versions · backtests · optimizations. "by version, ticker and TF" opens a table with Version, Ticker, TF, Backtests, Optimizations, Combinations, Last run. Previews and the Signals tab are not counted. Use it to judge how much the strategy has been tuned on the same data (many attempts = higher risk of fitting noise).
4. **Min channel width**, under it **Confirm bars** and **Confirm width**, and then **Coverage, %**, **Min channel length, bars** and **Min age, bars** — only while the strategy's own rules read a channel (see [Min channel width](#min-channel-width), [Confirm bars and Confirm width](#confirm-bars-and-confirm-width) and [Indicator settings](#indicator-settings)). **Level zone settings**, a closed line under them — only while the strategy's own rules read levels (see [Level zone settings](#level-zone-settings)).
5. **Rules** — the rule cards (see [Rules](#rules)).
6. Notes under the rules: the Levels legend, warnings (Levels take-profit, position operands, channel blocks).
7. Three buttons: **+ Rule**, **Import from a screener filter…**, **Unpack a strategy or case…**.
8. A green/amber status line after an import, unpack or link change (dismiss with ✕).
9. **Axes** and **Constraints between axes** (see [Axes](#axes)).
10. Validation errors, the save message, **Save** and **Close**. After a refused **Save**, a red line beside the buttons says where the first error is (see [Saving](#versions)).
11. The **Preview** panel (see [Preview](#preview)).

**Leaving the editor.** **Close ✕**, **Close**, **← Strategies** or the Escape key. A clean draft closes at once. A draft with unsaved changes opens the **Unsaved changes** dialog: "«Name» has changes that are not saved." (plus "Saving the rule changes creates vN." when rules changed) with **Keep editing**, **Discard changes** and **Save and close** (disabled with "Fix the errors in the rules first" while the draft has validation errors). A new draft nobody typed into closes without asking. The first Escape inside a text field only leaves the field; open dialogs and pop-ups close first.

**Captions.** Every rule and condition shows a plain-English sentence ("R2 Sell: close is below the entry's stop"). A value of a fixed timeframe names it: "the current week's high", "the previous week's low", "the high 3 weeks ago"; on a run shorter than that timeframe the current one adds "(so far)" ("the current week's high (so far)" on a daily run: the week is not over yet). When one side of a comparison names a timeframe and the other is the run's own bar, that side says "bar": "the bar's close is above the previous week's high". The ⓘ next to it shows the code text of the same thing (`R2 LongClose: DAY close[0] < AT_ENTRY(OPEN_STOP)`), which is what appears in signal comments and chart keys.

---

<a id="rules"></a>
## Rules

**Purpose.** A rule is "all conditions hold on bar t → signal on bar t". The strategy is the set of its rules.

**How to**
1. Press **+ Rule**. A new rule gets the first signal type (**Buy (open long)**) and one default comparison (close on **Day** **is above** SMA 50 on **Day**), captioned "the current day's close is above the current day's SMA 50". Note the default uses the fixed **Day** timeframe; switch both sides to **Run TF** if the strategy should work on any timeframe.
2. Choose the **Signal type**.
3. Add conditions with **+ Comparison**, **+ Channel**, **+ Level**, **+ Within** (all AND-ed).
4. Optionally type a **Note** (your description; not used in the calculation).
5. Reorder rules with **↑ / ↓**, delete with **✕**. Reorder conditions with their own ↑ / ↓, remove with ✕.

**Fields**

| Label | Meaning | Values |
|---|---|---|
| **R1, R2 …** | The permanent rule id. It stays when rules move; parameter names `R1.C2.…` use it. A rule not saved yet shows "new rule". | assigned on save |
| **Signal type** | What the rule does when all its conditions hold on a bar. | see the table below |
| **Note** | Your description. | free text |
| Condition counter | "n of 10" — own conditions plus conditions of linked filters. | at most 10 |

**Signal types**

| Menu label | Code | What it does |
|---|---|---|
| **Buy (open long)** | `LongOpen` | Open a long on this bar. Does nothing while already long. |
| **Sell (close long)** | `LongClose` | Close the long on this bar. While flat it blocks entries of the other strategies on this bar. |
| **Block long entry** | `LongBlock` | No long entry on this bar. Never opens or closes; a held long is kept. |
| **Open short** | `ShortOpen` | Open a short on this bar. In "long only" mode it acts as a long exit. |
| **Cover short** | `ShortClose` | Cover the short on this bar. Not allowed in a rule that reads your open long. |

**Behavior**
- **AND / OR / NOT.** Conditions of one rule are AND-ed. For OR, add another rule with the same signal type. For NOT, use the opposite operator (is above ↔ is at or below).
- **One signal per bar.** If several rules of the strategy fire on the same bar, the strategy emits one signal: the strongest by the priority **ShortOpen > ShortClose > LongClose > LongBlock > LongOpen**. So an exit beats an entry, and a block beats an entry but not an exit. The same priority decides when several strategies are combined in a Backtest (see [backtest.md](backtest.md#13-signals-and-how-several-strategies-are-merged)).
- **Fills.** A signal on bar t is executed at the close of bar t. All conditions are computed from data up to and including bar t (no look-ahead); channel conditions, the Channel line, the Channel width and Levels conditions use the state after bar t−1 (see their sections).
- **Not evaluated = silent.** A rule fires only when every condition passes. If a condition cannot be computed on a bar (warm-up, missing data …) the rule stays silent on that bar; it is counted as "Not evaluated" in the preview (see [Not evaluated reasons](#not-evaluated)).
- **State vs event rules.** A rule like "close above SMA 200" is true on many consecutive bars (a *state*) and signals on each of them. A rule like "close above SMA today AND close at or below SMA yesterday" (offset −1) fires only on the crossing bar (an *event*). Alone they give the same trades, but combined with other strategies a state **Buy** re-enters right after another strategy's exit. The preview flags a **state rule** that fires on more than 20 % of the bars.
- **Blocking entries.** To forbid entries in some regime, use a **Block long entry** rule, not a Sell rule: a Sell rule also closes your position.
- **Rule caption.** Under the conditions the whole rule is written in one sentence; after a preview, "Last preview: fired N of M bars (x %)" appears (saved rules only), with a **state rule** chip if applicable.

---

<a id="comparison"></a>
## Comparison conditions and operands

**Purpose.** **+ Comparison** compares two values on the bar: a price, an indicator, a Levels line, a value remembered since an event, or a value from your open long.

**Layout:** **Left value** · **Op** · **Right value** · **Tolerance %**, and below them an optional [margin](#margin). Each value has: **Source** · **Timeframe** · (Field / Length / Output / Benchmark / Form / In) · **Bars back**, and its unit in grey.

**Fields**

| Label | Meaning | Default / range | Effect |
|---|---|---|---|
| **Source** | Where the value comes from. Groups: **Market data** (Price bar, indicators), **Rates** ([US 2Y yield](#us-2y-yield)), **Number** (right side only; also holds [k × indicator](#k-indicator)), **Levels**, **From the last event**, **From my open long (LONG only)**. Disabled items show the reason on hover. | Price bar | — |
| **Timeframe** | Where the value is read: **Run TF** (the timeframe the strategy runs on) or a fixed one: **5 Min**, **Hour**, **Day**, **Week**, **Month**. One that is not possible here is marked "(not available)", with the reason under the field. | Day for a new rule | See [Timeframes](#timeframes). |
| **Field** (Price bar) | **Open**, **High**, **Low**, **Close**, **Volume**. | Close | All fills use the close. |
| **Length** (indicators) | Bars the indicator uses. For the US 2Y yield it is **Length, days**: see [US 2Y yield](#us-2y-yield). Linkable to an axis. | per indicator | Becomes a fixed parameter `R1.C1.left.n` / `right.n`. |
| **Benchmark** (Correlation) | SPY or QQQ. Not optimizable. | SPY | — |
| **Form** (Kairi) | **% of SMA**, **close / SMA**, **ATR(14) multiples**. Not optimizable; changes the unit. | % of SMA | — |
| **In** (Channel width) | **Price** or **% of price**. Not optimizable; changes the unit. | Price | — |
| **Source of the average** (Average of N bars) | **Volume** or **ATR %** (with Length 14). Not optimizable; changes the unit. | Volume | — |
| **Price** (Lowest / Highest of N bars) | Which price of each bar the window takes: **Low**, **High** or **Close**. Not optimizable. | Low (Lowest), High (Highest) | — |
| **Value** (Number) | The number to compare with. Fits any unit. Linkable. | — | Parameter `R1.C1.right.const`. |
| **Bars back** | 0 = this bar, −1 = the bar before, on the value's own timeframe. | 0, for Average of N bars −1; −100..0 | — |
| **Op** | **is above (>)**, **is at or above (≥)**, **is below (<)**, **is at or below (≤)**. | is above | — |
| **Tolerance %** | The right value is multiplied by (1 + t / 100). +1 with "is above" = at least 1 % above; −5 with "is below" = more than 5 % below. Linkable. | 0; strictly between −50 and 50 | Parameter `R1.C1.tolerancePct`. |
| **link** | Tie the number to an axis (see [Axes](#axes)). | — | — |

**Units.** Only values of one unit can be compared; a **Number** fits any unit. On the right side the Source menu disables kinds of another unit than the left side.

| Unit (grey label) | Values | Compared with |
|---|---|---|
| price | open / high / low / close, SMA, Lowest / Highest of N bars, Levels price lines (Support line, Setup stop …), Sticky support since entry | another price or a number |
| price range | ATR, Standard deviation, Channel width (in Price) | ATR, Standard deviation, Channel width, a number or [k × indicator](#k-indicator) (for a % threshold use ATR % or the width in % of price) |
| volume | volume, Average of N bars (Volume) | volume, its average, a number or [k × indicator](#k-indicator) |
| % | ATR %, Average of N bars (ATR %), RSI, SMA slope, Kairi (% form), Channel width (in % of price) | another % value or a number; ATR % and its average also [k × indicator](#k-indicator) |
| ratio | IBS, efficiency ratio, correlation, Kairi (close / SMA), channel position | another ratio or a number |
| bars | Bars since event, channel age | a number |
| ATR multiples | Levels distances to support / resistance, Kairi (ATR form) | another ATR-multiple value or a number |
| % a year | US 2Y yield and its SMA | US 2Y yield, its SMA or a number |
| pp per day | US 2Y yield slope (percentage points per day: from 4.00 % to 4.10 % in 20 days is 0.005 a day) | another yield slope or a number |

**Examples**
- "Price broke the previous high": Price bar **Close**, Bars back 0, **is above**, Price bar **High**, Bars back −1.
- "Close at least 2 % above SMA 50": Close **is above** SMA 50, Tolerance % = 2.
- "A cross of SMA 50 up": two conditions in one rule: Close[0] **is above** SMA 50[0] AND Close[−1] **is at or below** SMA 50[−1].

<a id="k-indicator"></a>
### k × indicator: a multiple as the right value

**Purpose.** **k × indicator** is a right value: a multiple of an indicator. "Volume is above 1.5 × the average volume of the 20 bars before" = clearly more trading than usual; "ATR 5 is above 1.2 × ATR 14" = volatility is growing; "the width of the current channel is at or above 7 × ATR 14" = a wide channel.

**How to.** Set the left value first, then pick **k × indicator** in the **Source** of the right value (group **Number**). What you can multiply depends on the left value:

| Left value | **Indicator** offers | It starts with |
|---|---|---|
| ATR, Standard deviation, [Channel width](#channel-width) in Price | ATR, Standard deviation, Channel width | ATR 14 |
| Volume, Average of N bars (Volume) | Average, of Volume | Average of Volume, Length 20, Bars back −1 |
| ATR %, Average of N bars (ATR %) | ATR %, Average, of ATR % | Average of ATR %, Length 20, Bars back −1 |

For any other left value (a price, RSI, a ratio …) the item is disabled with the reason.

*Example: a bar with a lot of trading.* Left value Price bar, **Field** **Volume**, Bars back 0; **Op** **is above**; right value **k × indicator**, **Multiple k** 1.5, **Indicator** **Average**, **Source of the average** **Volume**, **Length** 20, **Bars back** −1.

| Label | Meaning | Default / range |
|---|---|---|
| **Multiple k** | How many times the indicator is taken. Linkable to a constant axis. Parameter `R1.C1.margin.k`. | 7 when the left value is a Channel width, else 1; 0..50 |
| **Indicator** | What is multiplied; see the table above. | see above |
| **Timeframe** | Where the indicator is read. | the left value's timeframe |
| **Length** (all but Channel width) | Bars the indicator uses. Linkable to a length axis. Parameter `R1.C1.margin.n`. | 14 for ATR and ATR %, 20 for the others |
| **Source of the average** (Average) | What is averaged. The one that does not fit the left value is disabled. | by the left value |
| **Channel**, **Channel detector** (Channel width) | Which channel is measured, as in [Channel width](#channel-width). | Current (0), the settings of the strategy's last channel value |
| **Bars back** | −1 = the bar before, 0 = this bar. | −1; 0 for Standard deviation and Channel width |

**Behavior**
- It is the same comparison as the number 0 with a [margin](#margin) "+ k × indicator". A stored comparison of that kind opens as **k × indicator**; saving it unchanged creates no new version. If its 0 or its tolerance is linked to an axis, it is shown as a **Number** with a margin.
- That is why the parameter is named `margin.k`, and why the parameter list also has `R1.C1.right.const` = 0 and `R1.C1.tolerancePct` = 0. Leave these two at 0.
- **Tolerance %** and the margin buttons are hidden while **k × indicator** is chosen. Picking another right value removes the multiple.
- If you later change the left value to another unit, **k × indicator** stays and an error says what to pick instead. An indicator that no longer fits is marked "(does not fit)" in the list.
- A multiple of a volume or of ATR % is always the whole right value: it is added to 0, never subtracted, and never added to another volume.

<a id="margin"></a>
### Margin

**Purpose.** A margin moves the right value by a number of average ranges: "close is above SMA 50 + 2 × ATR 14". Unlike **Tolerance %**, the distance follows the stock's volatility.

**How to**
1. In a comparison press **+ Margin (ATR / Standard deviation / Channel width)**. It adds 1 × ATR 14: + when the operator is "is above", − when it is "is below".
2. Set **Multiple k** and, if needed, the other fields. The sentence under the row shows the full comparison.
3. **Remove margin** takes it away.

| Label | Meaning | Default / range |
|---|---|---|
| **Sign** | **+** raises the right value, **−** lowers it. Changing the operator later does *not* change the sign. Not optimizable. | by the operator |
| **Multiple k** | How many times the indicator is added or subtracted. Linkable to a constant axis. Parameter `R1.C1.margin.k`. | 1; 0..50 |
| **Indicator** | What the distance is measured in: an indicator whose value is a distance in price: **ATR**, **Standard deviation** or **Channel width** (in price). | ATR |
| **Timeframe** | Where the indicator is read. | the right value's timeframe (the left value's when the right one is a number) |
| **Length** (ATR, Standard deviation) | Bars the indicator uses. Linkable to a length axis. Parameter `R1.C1.margin.n`. | 14; 20 for Standard deviation |
| **Channel**, **Channel detector** (Channel width) | Which channel is measured, as in [Channel width](#channel-width). | Current (0), the settings of the strategy's last channel value |
| **Bars back** | −1 = the ATR before this bar, so a big bar does not raise its own hurdle. 0 = the ATR including this bar. | −1 for ATR, 0 for Standard deviation and Channel width |

**Behavior**
- The right value is first multiplied by the tolerance, then moved by the margin: right × (1 + t / 100) ± k × indicator. Both may be used together.
- A margin is a distance in price, so it fits a comparison of prices: a price with a price or a number, or a distance (ATR, Standard deviation, Channel width in Price) with a distance or a number. For other units (RSI, volume, a ratio …) the button is disabled with the reason; for a multiple of a volume use [k × indicator](#k-indicator). If you change a value to another unit later, the margin stays and an error asks you to remove it or compare prices.
- While the margin's indicator has no value (not enough history for ATR, no channel for Channel width), the comparison is not evaluated, unless another condition of the rule already fails.
- Kairi in its ATR form is different: it always uses the ATR of the *current* bar.
- It also works in the comparison inside **Within the last** and inside the event functions. There its numbers cannot be linked to axes.

**Examples**
- A clear breakout: close **is above** Highest of N bars (high, Length 20, Bars back −1) + 0.5 × ATR 14.
- The lower Bollinger band: close **is below** SMA 20 − 2 × Standard deviation 20, with **Bars back** 0 on all three.
- A stop in ATRs from the entry: close **is below** Value at entry(close) − 2 × ATR 14, in a **Sell (close long)** rule. The ATR is read anew on each bar, so this line moves with volatility.

---

<a id="indicators"></a>
## Indicators

All indicators are computed per bar from data up to that bar. Every kind can be picked whatever the preview's **Run TF** is; if it does not run on that timeframe, the line **Runs on …** and the preview say so.

| Menu label | Code | What it is | Length: default, range | Unit / range | **Timeframe** of the value | Runs on |
|---|---|---|---|---|---|---|
| **Moving average (SMA)** | SMA | Simple moving average of the close over Length bars of its timeframe. Uses the stored SMA rows: only stored lengths work. | 50; 5..200 (step 5) | price | any | any |
| **SMA slope** | SMA_TILT | Slope of the SMA over its last 5 values, in % of the SMA per bar. Positive = rising. Warm-up: Length − 1 + 4 bars. | 20; 5..200 | % | any | any |
| **Relative strength index (RSI)** | RSI | Wilder RSI of the close over Length bars, 0 to 100, computed from the first bar of the ticker's history. | 14; 2..100 | % (0..100) | any | any |
| **Average true range (ATR)** | ATR | Average bar range (Wilder) over Length bars, in price: volatility. From the first bar of the ticker's history. | 14; 2..100 | price range | any | any |
| **ATR as % of price** | ATR_PCT | ATR / close × 100: volatility comparable across tickers. | 14; 2..100 | % | any | any |
| **Efficiency ratio** | ER | Kaufman efficiency ratio: \|close − close n bars ago\| / sum of \|bar-to-bar changes\|. 1 = a straight move, 0 = chop. | 10; 2..200 | ratio 0..1 | any | any |
| **Close position in bar (IBS)** | IBS | (close − low) / (high − low): 0 = closed at the low, 1 = at the high. No length. | — | ratio 0..1 | any | any |
| **Correlation with a benchmark** | CORR | Pearson correlation of bar returns (close to close) of the ticker and the benchmark (SPY or QQQ) over Length return pairs. 1 = moves with the market, 0 = its own way, below 0 = against it. | 60; 20..250 (step 5) | ratio −1..1 | Run TF, Day, Week, Month; a longer timeframe on an Hour or 5 Min run with **Bars back** −1 or earlier | Day, Week, Month; on Hour and 5 Min only read on a longer timeframe |
| **Kairi — distance from MA** | KAIRI | Distance of the close from its SMA of Length bars. **% of SMA** (default): (close − SMA) / SMA × 100; **close / SMA**: ratio, 1 = on the average; **ATR(14) multiples**: (close − SMA) / ATR(14). | 20; 5..250 (step 5) | % / ratio / ATR multiples | any | any |
| **Lowest of N bars** | LOWEST | The lowest value of a price — low (default), high or close (**Price**) — over the last Length bars of its timeframe. **Bars back 0**: the window ends at the current bar and *includes* it; **Bars back −1**: the Length bars *before* the current one. Together with Highest it forms the Donchian channel. | 10; 1..250 | price | any | any |
| **Highest of N bars** | HIGHEST | The highest value of a price — high (default), low or close (**Price**) — over the last Length bars of its timeframe; the window as for Lowest. | 10; 1..250 | price | any | any |
| **Standard deviation** | STDDEV | How widely the closes of the last Length bars are spread around their average. See [below](#standard-deviation). | 20; 2..250 | price range | any | any |
| **Average of N bars** | AVERAGE | The average of Volume or ATR % (**Source of the average**) over the last Length bars. See [below](#average-of-n-bars). | 20; 2..250 | volume or % | any | any |
| **Channel line** | CH_LINE | The price of a line of the channel as known on the previous bar, extended to this bar. See [Channel line](#channel-line). | no length; **Position** 1 | price | any | any |
| **Channel width** | CH_WIDTH | The distance between the upper and lower line of the channel as known on the previous bar, extended to this bar. See [Channel width](#channel-width). | no length; **In** Price | price range (Price) or % (% of price) | any | any |

**Behavior and edge cases**
- **SMA needs stored lengths.** A strategy reading an SMA length that is not stored (or not stored up to the last bar) for the ticker / timeframe is refused with an error; use a stored length or calculate it first (Indicators Chart can top up a stale tail, see [indicators-chart.md](indicators-chart.md)). SMA slope reads the same stored SMA.
- **SMA with Bars back.** An SMA of the run's own timeframe with **Bars back** −1 or earlier has a value from the first bar of the run: the bars before the run are read when they are stored.
- **Kairi works without stored SMA.** It uses the stored SMA where it exists and otherwise averages the closes itself, so it works on any ticker. `Kairi (% form) > k` is the same as `close > SMA × (1 + k / 100)`.
- **Lowest / Highest of N bars.** On a **Day** strategy you can also read weeks or months: "Highest of N bars (high, **Week**, Length 20, **Bars back** −1)" is the highest weekly high of the 20 finished weeks before this week. With **Bars back** 0 on a week, the current week counts *so far*.
  - *Breakout:* close **is above** Highest of N bars (high, Length 20, **Bars back** −1) — the classic Donchian breakout. With Bars back 0 it can never happen (today's high is never below today's close); the Preview warns you (see [Errors and warnings](#errors)).
  - *Breakdown / stop:* close **is below** Lowest of N bars (low, Length 10, **Bars back** −1).
  - Bars are the stock's own trading bars: a short holiday week is one week; days without trading are not counted. The rule stays silent until the stock has Length bars of history (**not enough history**).
  - Length can be optimized like any length; every extra optimized value raises the risk of fitting the past. Try the classic 20 or 55 first.
- **RSI and ATR start at the ticker's first bar,** so their values do not depend on the From date of your run.
- **Correlation uses common bars.** Only dates where both the ticker and the benchmark have a bar count; a date present in only one series is dropped for both. If the benchmark has no bar on the ticker's bar date, the value is not evaluated (**benchmark bar missing**), never carried over. A ticker of another market (MOEX) against SPY / QQQ is refused when you run it. Short windows are noisy (noise ≈ 1 / √Length).
- **Zero division** (IBS on a bar with high = low, ER on flat closes, correlation on flat returns, Kairi with SMA or ATR = 0), and an average of 0 → not evaluated (**zero range**).
- **Warm-up.** Until an indicator has enough bars it is not evaluated (**not enough history**) and the rule is silent.

<a id="standard-deviation"></a>
### Standard deviation

How widely the closes of the last Length bars are spread around their average, in price units. "Close below SMA 20 − 2 × Standard deviation 20" is the lower Bollinger band, with + the upper one: compare the close with the SMA and add the standard deviation as a [margin](#margin).

- The sum of the squared distances from the average is divided by Length (not by Length − 1), as Bollinger bands do.
- It is 0 when the price did not change. That is a value like any other: the comparison is evaluated.
- It needs no stored data: any Length from 2 to 250 works at once. The SMA beside it does need a stored length.
- At **Bars back** 0 the bar's own close is part of it, so one big bar widens the band it is compared with.

<a id="average-of-n-bars"></a>
### Average of N bars

The average of **Volume** or of **ATR %** over the last Length bars of its timeframe. ATR % is taken with its usual length 14. With **Bars back** −1 (the editor's default) the current bar is not part of its own average.

**Examples**
- "Volume **is above** 1.5 × Average (Volume, Length 20, Bars back −1)", written with [k × indicator](#k-indicator), asks for a bar with clearly more trading than usual.
- "ATR % **is below** 0.8 × Average (ATR %, Length 100, Bars back −1)" asks for a stock that is calmer than it usually is.

**What to watch for**
- **Do not put a volume condition into a stop.** All conditions of a rule must hold. When the price falls through your stop on a bar with little trading, the volume condition is not met and the rule does not sell. Use volume in **Buy** rules.
- **Hour and 5 Min.** Trading is uneven during the day: the first bars usually have far more volume than midday. "Volume above its average" may therefore only pick the opening, and "below its average" the middle of the day.
- **A week or a month inside a shorter run.** On a **Day** run set **Bars back** −1 on *both* sides when you compare weekly volumes: the current week is not complete yet, its volume is only the part traded so far. With Bars back 0 on the average the Preview warns you. The same holds for any longer timeframe.
- **A ticker without volume** (an index such as ^VIX) never meets a condition on average volume: the average is 0 and the condition is not evaluated (**zero range**). Single bars without trades count as 0 in the average.
- **Warm-up.** Length − 1 bars of its timeframe; for ATR % 13 more.

<a id="us-2y-yield"></a>
### US 2Y yield

The group **Rates** of the **Source** menu holds interest rates: the yield of 2-year US Treasury notes in % a year, one value per bond-market day. It is available in three forms.

| Menu label | Code | What it is | **Length, days** | Unit |
|---|---|---|---|---|
| **US 2Y yield** | US2Y | The yield itself. | — | % a year |
| **US 2Y yield SMA** | US2Y_SMA | Average of the last Length daily values. | 20; 5..250 (step 5) | % a year |
| **US 2Y yield slope** | US2Y_SLP | How fast that average rises or falls, over its last 5 values. Above 0: yields are rising; below 0: falling. | 20; 5..250 (step 5) | pp per day |

**How to** (buy only while yields are falling)
1. In a **Buy (open long)** rule press **+ Comparison**.
2. Set the left **Source** to **US 2Y yield slope**. If the right value does not fit it, it becomes **Number** 0; a number you typed stays.
3. Set **Op** to **is below (<)**.
4. Add a condition on price, for example Close **is above** SMA 200.

**Fields that differ from other values**
- **Timeframe** is always **Daily**: there is nothing to choose, and the strategy runs on every timeframe.
- **Length, days** stands in place of **Length**: the number of daily values in the average.
- **Days back** stands in place of **Bars back**: 0 = the newest value known at the bar, −1 = the daily value before it.
- **Tolerance %**, a margin and k × indicator do not fit a yield. Compare a yield with its own SMA or a number, a slope with another slope or a number.

**Behavior**
- *Days, not bars.* The length counts published daily values, on every timeframe of the run. Switching the timeframe does not change the average, only how often the strategy looks at it: 100 is 100 days on **Day** and on **Week** (about 20 weeks). For a slower or a faster average change the length. All bars of one day see the same value. Rule texts name the unit: "US 2Y yield slope (20 days) is below 0".
- *No look-ahead.* The value of a day is published after the close, so a bar sees the value of the day before. On a week or month: the value of the day before its last session.
- *Bond holidays.* On Columbus Day and Veterans Day stocks trade and bonds do not: the last value stays valid.
- *Missing value.* If a value that should exist is not loaded, the condition is not evaluated and the rule is silent; a Sell rule does not exit. The amber box above the results of a Preview or Backtest names the days. Press **Load rates** there; when the values have arrived, press **Preview again** or **Run again**. Nothing runs again by itself. If the source has not published the day yet, the box says so: wait. All rates are listed in the **Downloader**, see [Rates](watchlist-and-data.md#36-rates).
- *US tickers only.* With a Moscow ticker the Preview button is disabled and the reason stands under **Ticker**; a Backtest is refused with the same text: "US 2Y yield works on US tickers only. Remove the condition or choose a US ticker."
- *Optimize.* Length (where there is one) and threshold stay fixed unless you **link** them to an axis or set a range. A new axis made with **link** from the number starts with step 0.05 for a yield and 0.001 for a slope.
- *What to expect.* Historically US stocks rose more while the slope was below 0. This is a tendency, not a rule. In recessions yields fall *together* with stocks: in 2001, 2008 and March 2020 this condition did not keep you out of the market. Combine it with a condition on price.
- *Do not search for the best length.* Keep 20 unless you have a reason; every value you try makes a lucky result more likely.

---

<a id="timeframes"></a>
## Timeframes of operands

**Run TF** means "whatever timeframe the strategy is run on". **5 Min**, **Hour**, **Day**, **Week** and **Month** are fixed. The header line **Runs on …** tells which run timeframes your current rules allow: see [Where a strategy can run](#where-a-strategy-can-run).

A strategy can read its own timeframe or a longer one: for example the daily channel or the weekly high in an hourly strategy. A shorter one than the run is not available, because one bar would hold several of its values.

| **Timeframe** and **Bars back** | What the rule reads |
|---|---|
| **Run TF** or the timeframe of the run, 0 | The bar the rule decides on. −1 = the bar before. |
| A longer timeframe, 0 | The period *so far*: on an hourly bar at noon the day's high is the highest price up to that hour. It changes until the period ends (*provisional*). |
| A longer timeframe, −1 | The last finished period: on any hour of today, yesterday's bar. −2 = the one before it. |

A strategy never sees the final values of a day, week or month that is still running.

**Limits**

- **Levels** (events, values and **Sticky support since entry**) run on any timeframe and always read the bars of the run: they have no timeframe of their own to choose. For the longer picture, add a condition on a **Day** or **Week** channel or average to the rule. See [Level events and Levels values](#levels).
- *A value that is remembered* (a value of your open long, or **Value X** of **From the last event**) needs **Bars back** −1 or earlier when its timeframe is longer than the run. A period that is still forming has no final value: "the low of the week at entry" would depend on the weekday you bought. When you pick a longer timeframe there, the editor sets **Bars back** −1 for you. See [From my open long](#position) and [From the last event](#bricks).
- **Correlation with a benchmark** reads Day, Week and Month bars; on an Hour or 5 Min run with **Bars back** −1 or earlier.

**Counting.** Everything since your entry or since an event is counted in bars of the run: on an hourly run 5 bars are 5 hours of the main session. A night is not a bar: after the last bar of a day comes the first bar of the next trading day.

**Hours and nights.** Hourly and 5-minute strategies decide only on bars of the main session. A position is held through the night. A stop is checked at the close of a session bar, so after a gap the sale can be far below the line. On MOEX the evening and morning bars trigger nothing, and **Highest since entry** / **Lowest since entry** do not see them.

### Where a strategy can run

The line under the strategy's name follows every edit of the rules:

- **Runs on Day.** lists the timeframes on which *all* conditions can be computed. **Runs on any timeframe.** means that no condition sets a limit.
- **Why not 5 Min, Hour, Week, Month?** opens the list of reasons; press it again to close it. Each reason names the timeframes, the rule and the condition (and the linked filter, if the condition comes from one), what sets the limit, and what to change when a change helps. For example: "Week, Month: R1, condition 2 reads Day. A strategy can read its own timeframe or a longer one."
- **Runs on no timeframe.** means that two conditions exclude each other. The reasons are then open at once: change one of the conditions they name.

**What to do**

1. Read which condition the reason names.
2. If it reads a fixed timeframe and the strategy should run on several, set its **Timeframe** to **Run TF**.
3. If the reason says that the period is still forming, set **Bars back** to −1 or earlier.
4. If it is a feature that does not run on the timeframe yet, remove the condition or run on a timeframe from the list.

The preview's **Run TF** marks the timeframes your rules can't run on "(not for these conditions)"; the timeframe chosen now can stay chosen, and an amber line under the settings gives the first reason. In the Strategy Backtester the same mark reads "(not for these strategies)": see [backtest.md](backtest.md#2-the-form).

A condition whose stored timeframe is not possible any more keeps it, marked "(not available)", with an amber line under the field. Pick another one to repair the condition.

Hourly and 5-minute runs decide only on bars of the main session of the ticker's market: 09:30–16:00 New York for US (the opening bar included), 10:00–18:50 Moscow for MOEX (the last Hour bar is 18:00; see [indicators-chart.md](indicators-chart.md#24-session-shading-hour-and-5-min)); Week and Month bars inside an unfinished period are provisional.

On MOEX, a strategy on Hour or 5 Min decides only on bars of the main session (10:00–18:50), and **Bars back** counts these bars: at 10:00, **Bars back** −1 is the last main-session bar of the previous trading day. A window such as **Highest of N bars** (Length 20) at **Bars back** −1 ends at that bar, so it contains neither last evening nor this morning, and a price above this morning's high is not required for a breakout. At **Bars back** 0 the window includes them, as indicators count every stored bar.

---

<a id="min-channel-width"></a>
## Min channel width

**Purpose.** One number for the whole strategy: the narrowest channel its rules may read. It sits between **Attempts** and **Rules** and appears only while the strategy's own rules read a channel (+ Channel, **Channel line**, **Channel width**, also inside a margin or "at entry"). Conditions that come from a linked screener filter do not count.

**Fields**

| Label | Meaning | Values / default |
|---|---|---|
| **Min channel width** | The narrowest channel the strategy may read, the same for entries and exits. The select next to the number picks the unit: **% of price** or **× ATR** (a multiple of ATR 14 of the channel's own timeframe). The grey line under it says which timeframes use it: "Used for Hour, Day and Week channels. Narrower channels are skipped; the rules read the wider channel around them." | % of price: 0 to below 100; × ATR: 1 or more. A new strategy starts at 5 % of price |
| **+ Own number** | Shown when the strategy can read channels of several timeframes (conditions on different timeframes, or **Run TF** in a strategy that can run on several). Pick a timeframe in the menu to give it its own number; the others keep the common one. With one timeframe left the button names it: **+ Own number for Week** | — |
| **Hour channels** (**Day channels**, **Week channels**, …) | The own number of that timeframe, in the same unit as **Min channel width**. Empty = the common number, shown in grey. ✕ removes the field. With **Run TF** the grey line adds "Run TF uses the number of the timeframe you run on." | empty |

When the strategy reads channels of one timeframe there is one field and no **+ Own number**. When every timeframe has its own number, the grey line starts with "Not used now: every timeframe has its own number."

Next to each number is **link** ("Give this number a search range for Optimize."). An own number shows it only when its box holds a number: an empty box follows the common number, also during a search.

**How to**
- Type the number. An error appears when you leave the field or press **Save** / **Preview**: "Enter Min channel width.", "Min channel width must be from 0 to below 100 %." or, in × ATR, "Min channel width must be 1 × ATR or more." ("Hour channels must be …" for the own number of Hour). The strategy is not saved and not previewed until it is fixed.
- *Give a timeframe its own number.* Press **+ Own number**, pick the timeframe and type the number. In the menu the arrow keys move, Enter picks and Escape closes it.
- Pick the unit in the select. In **% of price** the number starts at 5, in **× ATR** at the strategy's **Confirm width**, so that it leaves out no channel at first; the own numbers are removed. A green note says "Unit changed to × ATR: the number starts at 3, the Confirm width. The own number for Week channels was removed: it was in % of price." with **Undo** (until your next edit) and ✕. All timeframes always use one unit.
- **Channel detector** blocks of the conditions no longer have their own **Min width**: the block reads "Channel detector: default settings · min width 10 % (strategy)" (or "min width 7 × ATR (strategy)"; a linked number names its axis: "min width $MinChannelWidth = 10 % (strategy)"), and when open, "Min width 10 % set for the whole strategy" with **Change**, which takes you to the setting. **Apply to all channel conditions in this strategy** then copies coverage, min length and min age.
- A field that disappears (you removed the last channel condition, or its timeframe is no longer read) keeps its number in the editor and comes back with it; a hidden number is not saved.
- *Search the number.* Press **link**. A new axis **$MinChannelWidth** (for an own number with the timeframe in the name: **$MinChannelWidthHour**) appears in the [Axes](#axes) table, of kind constant, fixed at the current number (Value = Min = Max), with step 1 (% of price) or 0.5 (× ATR), bounds 0 and 99.9 (in × ATR: from 1, no upper bound) and the description "Min channel width, % of price". A green note says "$MinChannelWidth added to the axes below, fixed at 10. Set its Min and Max there to search a range in Optimize." with **Undo** and ✕. **link** always creates a new axis; it never takes an existing one. The number becomes an indigo box with the chip "= $MinChannelWidth"; click the chip to pick another constant axis, **unlink** (the number keeps its value, the axis stays in the table) or **done** (Escape closes it too). There is no sign and no **+ axis** here: a width is one positive number.
- *Changing the unit of a linked number* removes the links and the axis, if nothing else uses it: a range in % means nothing in × ATR. The note says "Unit changed to × ATR: the number starts at 3, the Confirm width. The link to $MinChannelWidth was removed, because its range was in % of price." with **Undo**. So one search always uses one unit.
- *Removing the last channel condition* (or the last one of a timeframe with an own number) hides the field, so its link and the axis, if nothing else uses it, are removed as well. A note above the editor says so, for example "Min channel width is no longer used, so its link to $MinChannelWidth was removed, and $MinChannelWidth with it." Add the condition back and click **link** again to search the number.
- The axis is checked like any other, plus the limits of the unit: "$MinChannelWidth: Min and Max must be 1 × ATR or more." (or "… from 0 to below 100 %."), and "Min channel width can take at most 40 values in one search. Use a larger step." (5 to 20 × ATR by 0.5 is 31 values).
- At the axis limit, **link** shows "At most N axes per strategy: remove an axis, or link this threshold to an existing one."

**Behavior**
- *One number for the whole strategy.* It is the narrowest channel the strategy may read, the same for entries and exits, for **Channel line** and **Channel width**. The **Channel detector** of a condition only shows it.
- *What happens with a narrow channel.* If the newest channel is narrower, the rules read the wider channel around it, with its own slope, position and width. So a signal is still possible. The very first, widest channel of the history is always kept, even when it is narrower.
- *To get no signal instead*, add a condition on the width with a higher number than **Min channel width**. Example: Min channel width 5 %, condition "width at least 10 %": while the channel is 5 to 10 % wide, the rule is silent. With Min channel width 10 % and no condition, the rule reads the wider channel. These are two different strategies.
- *% of price or × ATR.* 10 % is a very wide channel for a bond fund and a narrow one for a volatile stock; 7 × ATR adapts to both. A channel is confirmed only when it is at least **Confirm width** wide, so a number up to **Confirm width** leaves out no confirmed channel. The editor then says, for example, "Channels are confirmed from 3 × ATR, so 3 leaves out none of them."
- *When the width is measured.* The width is compared with ATR 14 of the channel's last bar. The newest channel is measured again on every new bar until it is confirmed; after that, a later ATR does not change whether it is in the picture. A finished nested part of a channel is measured at its own last bar. A condition on **Channel width** compares on every bar with that bar's ATR, so its answer can differ.
- *Several timeframes.* One number serves all of them until you give a timeframe its own with **+ Own number**. Short timeframes have narrower channels, so a % that suits Day can leave out most channels on Hour: give Hour a lower number. In × ATR, 6 to 8 is useful on Day and 5 to 6 on Week (measured with **Confirm bars** 10 and **Confirm width** 5). **Run TF** uses the number of the timeframe you run on.
- *Linked filters* keep the width of the filter. The rule shows it when it differs from yours. Turn the conditions into editable ones to use your number.
- *Older strategies* keep the width of each condition and their results until you press **Use one for the whole strategy** or **Use as Min channel width** and save. In Backtest you can try another width for all rules without saving, see [backtest.md](backtest.md).
- *Searching the number.* Press **link** at **Min channel width** and set **Min** and **Max** in the axes, or give it a range in Optimize. One search uses one unit. If neighbouring values give very different results, do not trust the best one.
- *Charts and Preview* show the channels the strategy reads, with the same width.
- *After a change, check the trades again.* The rules read other channels, so entries and exits change.

**Width conditions: the grey line and Use as Min channel width.** Under a condition on the width of the current channel (+ Channel with **Width, % of price**, a comparison of **Channel width** in % with a number, or **Channel width** in price at least "k × ATR" with ATR 14 of the same timeframe) a grey line says how it relates to the setting. A condition in the unit of the setting is compared with its number (in × ATR the lines read "Min channel width is 7 × ATR. While the channel is 7 to 10 × ATR wide, …"):

| Condition | Line | Button |
|---|---|---|
| at least X, X not above the setting | "Min channel width is already 10 %, so this is true almost always. You can remove it." | — |
| at least X, X above the setting | "Min channel width is 8 %. While the channel is 8 to 10 % wide, this rule gives no signal. To read the wider channel instead, use 10 % as Min channel width." | **Use as Min channel width** (Buy and Sell short rules) |
| at most X, X not above the setting | "Min channel width is 10 %, so there are almost no channels this narrow. This is almost never true." | — |
| the other unit (% under a setting in × ATR, "k × ATR" under a setting in %), "at least" | "Min channel width is 7 × ATR. This condition is checked on top of it: while the channel is narrower than 10 %, the rule gives no signal. To search channels from 10 % instead, use 10 % as Min channel width." | **Use as Min channel width** (Buy and Sell short rules; × ATR from 1) |
| a width in price against a number, another margin, or the other unit "at most" | "Min channel width is 10 %. This condition is checked on top of it: while the channel is narrower than 2.5, the rule gives no signal." | — |
| a threshold linked to an axis with a search range | the line for its lowest value; "This holds for values below 10 %." when it applies | — |

In a Sell rule the line says "does not sell", in a Cover short rule "does not cover", in a Block long entry rule "does not block". Parent and grandparent channels get no line, and none while the condition has an error.

**Use as Min channel width** moves the number and its unit to the setting (to the own number of the condition's timeframe when it has one, otherwise to the common number; a number in the other unit replaces the unit, all timeframes then use it and the own numbers are removed) and removes the lower limit; a condition with a Max keeps only the Max, otherwise it disappears. The page goes to the setting and a green note says what changed, for example "Min channel width is now 10 % for the whole strategy (was 8 %). The width condition in R1 was removed. Run the Preview again: the rules may read other channels.", with **Undo** (until your next edit) and ✕. When the common number serves several timeframes, the note names them ("… is now 8 % for Hour, Day and Week channels (was 5 %)") and offers **Change only Hour** (the timeframe of the condition): Hour gets its own number and the others keep the old one. Nothing is saved until you press **Save**.

**Older strategies.** A strategy saved before the setting existed shows "set in each condition (10 % of price)" (or "5 % and 10 %") and **Use one for the whole strategy**: every condition uses the Min width of its own **Channel detector**, and those detector blocks work as before. The button gives the strategy one number: when all conditions used the same width it is filled in ("All conditions already used 10 %, so the results stay the same."), otherwise the box is empty and you type one ("The rules will read other channels, so the trades change."). **Undo** takes it back. Saving makes it permanent; the earlier version is kept. Under an "at least" width condition an older strategy shows "Channels are searched from 5 % here. To search from 10 % in the whole strategy, use 10 % as Min channel width."

---

## Confirm bars and Confirm width

**Purpose.** Say when a new channel is final and may be read by the rules.

**Where.** Under **Min channel width**, only while the strategy's own rules read a channel. One pair of numbers for the whole strategy and for all timeframes. The same two fields are in the **Detector params** of a Screener filter and in the parameters of the **Channels** on the Indicators Chart.

| Label | Meaning | Values / default |
|---|---|---|
| **Confirm bars** | How many bars a new channel must have before the rules read it, counted in bars of the channel's own timeframe. | whole number, 5 or more; a new strategy starts at 7 |
| **Confirm width** | How wide a new channel must be before the rules read it, as a multiple of ATR 14 of the channel's timeframe. | 1 × ATR or more; a new strategy starts at 3 |

**How to**
- Type the numbers. There is no upper limit; a number no channel reaches means that no channel is confirmed, so the rules read none. Errors appear when you leave the field or press **Save** / **Preview**: "Enter Confirm bars.", "Confirm bars must be a whole number, 5 or more.", "Enter Confirm width.", "Confirm width must be 1 × ATR or more."
- Changed numbers are a change of the strategy: **Save** creates a new version, and the earlier version keeps its own.
- *For one run only*, change them in **Strategy settings** of the [Backtest](backtest.md) form; the saved strategy stays as it is. In Optimize you can also give them a range there.
- *Search a number.* Press **link** next to it. A new axis **$ConfirmBars** (step 1) or **$ConfirmWidth** (step 0.5) appears in the [Axes](#axes) table, of kind constant, fixed at the current number. A green note says "$ConfirmBars added to the axes below, fixed at 7. Set its Min and Max there to search a range in Optimize." with **Undo** and ✕. The number becomes an indigo box with the chip "= $ConfirmBars"; click the chip to pick another constant axis, **unlink** (the number keeps its value) or **done**. You can link one number and keep the other fixed. An axis of **Confirm bars** takes whole numbers from 5, one of **Confirm width** numbers from 1. When you remove the last channel condition, the link goes too, with its axis if nothing else uses it; a note says so.
- *What a search costs.* Every pair of the two numbers is a separate channel calculation: 11 values of **Confirm bars** and 9 of **Confirm width** are 99 of them. More than 100 calculations start only after you agree. See [Searching Confirm bars and Confirm width](backtest.md#321-searching-confirm-bars-and-confirm-width).
- *An older strategy.* It shows 10 and 5 with the line "Saved before this setting existed: 10 bars, 5 × ATR." and the button **Use 7 bars, 3 × ATR**. After the click a note says "Confirm bars is now 7 and Confirm width 3 × ATR. Entries and exits will change." with **Undo** and ✕.

**Behavior**
- **When a channel counts.** The newest channel is a *draft* first: it is drawn again on every bar and no rule reads it. It is confirmed when it is long enough (**Confirm bars**) and wide enough (**Confirm width**). From then on its lines stay as they are until a close leaves the channel by more than 0.5 ATR.
- **What the numbers change.** **Confirm width** matters most. A lower number confirms channels much earlier and gives more, smaller and younger channels: the channel a rule reads changes more often, and so does its direction. A higher number waits for larger moves. **Confirm bars** matters rarely: a channel wide enough is usually much longer than 7 or 10 bars.
- **Confirm width or Min channel width?** **Confirm width** says when a channel is final. **Min channel width** says which channels are read at all: narrower ones are skipped and the wider channel around them is read. On short timeframes 5 % is many ATR, so **Min channel width** decides and **Confirm width** changes little. To trade small intraday channels, lower **Min channel width** too.
- **Older strategies and filters.** New ones start with 7 bars and 3 × ATR. Those saved before this setting existed use 10 bars and 5 × ATR and keep their results; opening and saving them does not change that. A strategy with 3 × ATR reads other channels than one with 5 × ATR, so compare them in Backtest before you switch.
- **A linked filter** keeps its own numbers, also when the strategy uses others.
- **Do not tune them to one ticker.** These numbers define what a channel is. A search always finds a best pair for the history it was given, and the more pairs you try, the more of that is chance. Look for a wide area of pairs with similar results, and check the pair on another period and other tickers. If a small change turns a good result into a bad one, the result was luck.

---

## Indicator settings

**Purpose.** Give the whole strategy one **Coverage, %**, **Min channel length, bars** or **Min age, bars**, instead of setting the number in every condition.

**Where.** Under **Confirm bars** and **Confirm width**, only while the strategy's own rules read a channel.

| Label | Meaning | Values |
|---|---|---|
| **Coverage, %** | The share of the bars' highs and lows a channel must contain. Lower gives narrower channels with more bars sticking out. It is very sensitive: one percent more or less gives another current channel on about one daily bar in seven. | above 50, up to 100 |
| **Min channel length, bars** | The shortest channel. With usual settings it changes almost nothing, because a channel must first be confirmed. Searching it is rarely useful. | whole number, 2 to 1000 |
| **Min age, bars** | A younger channel is skipped and the wider one around it is read. | whole number, 0 to 500 |

**How to**
- *An empty box* means that every condition uses its own number. The grey line under it names them: "95 %, from the conditions." or "80 % and 95 %, set in each condition. A number here is used for all of them."
- *Set one number for the strategy.* Type it and leave the box. When a condition has another number, the line says "Used for all conditions instead of 80 % and 95 %."
- *Return to the conditions' numbers.* Clear the box. The conditions keep their own numbers all the time. After **Save** a cleared **Coverage, %** or **Min channel length, bars** shows the conditions' number again when they all have the same one.
- *In a condition* the number the strategy sets is grey in the **Channel detector** block, with "set by the strategy". **Change** takes you to the box above the rules. The closed block reads, for example, "Channel detector: Coverage 90 % (strategy)".
- *Search a number.* Press **link** next to it. A new axis (**$Coverage**, **$MinChannelLength** or **$MinAge**) appears in the [Axes](#axes) table, fixed at the current number. Set its **Min** and **Max** there. If the conditions have different numbers, type one for the strategy first. **unlink** keeps the number. When you remove the last channel condition, the link goes too, with its axis if nothing else uses it; a note says so.
- A wrong number shows a red line, for example "Coverage must be above 50 and at most 100 %.", and the strategy is not saved and not previewed until you correct it.

**Behavior**
- **Which number is used.** The number of a run, else the strategy's, else the condition's own. For one run only, change it in **Strategy settings** of the [Backtest](backtest.md#251-indicator-settings-coverage-min-channel-length-min-age) form.
- **Saving fills two boxes, the results stay the same.** When **Save** creates a version and all the strategy's own conditions have the same **Coverage, %** or **Min channel length, bars**, that number becomes the strategy's and appears in the box. Conditions with different numbers keep them, and the box stays empty. **Min age, bars** is never filled for you. Opening an older strategy and saving it unchanged creates no version and fills nothing. Setting a number that changes what the conditions use, setting **Min age, bars**, or linking a number to an axis is a change of the strategy: **Save** creates a new version. Typing the **Coverage, %** or **Min channel length, bars** that all the strategy's own conditions already have is not a change, and neither is clearing such a number: the results would be the same, so on its own it leaves nothing to save.
- **Conditions of a linked filter** keep the filter's own numbers, so nothing turns grey there. When they differ, the open block says, for example, "Coverage 95 %, from the filter: linked conditions keep the filter's numbers. This strategy's own rules: Coverage 90 %."
- **Do not trust a single best value.** Neighbouring values can give quite different trades. Search one or two of these numbers at a time, look at the neighbours of the best value, and check it on another period and other tickers.

---

## Level zone settings

**Purpose.** Decide which level zones exist. The other Levels settings, in the conditions, decide what to do with them (see [Levels](#levels)).

**Where.** Under the channel settings, above **Rules**, only while the strategy's own rules read levels. The group is one closed line: "Level zone settings: default settings", or the changed numbers, "Level zone settings: Swing bars 4, Use week swings No". Click it to open.

| Label | Meaning | Default; values |
|---|---|---|
| **Swing bars** | How many bars on each side a turning point must stand out from. More = fewer turns, seen later: a turn is known only that many bars after it. | 5; whole, 2 to 20 |
| **Use week swings** | Whether weekly turns count too. | **Yes**; **Yes** or **No** |
| **Week swing bars** | How clear a weekly turn must be: the weeks on each side it must stand out from. | 3; whole, 1 to 10 |
| **Week touch weight** | How many times more a weekly turn weighs than a turn on the bars of the run. | 2; 0.5 to 10 |
| **Zone join distance, × ATR** | How near a new turn must be to join an existing zone. Smaller = more separate zones. | 0.5; 0 to 3 |
| **Max zone width, × ATR** | A zone does not grow wider than this. | 1.5; 0.1 to 10 |
| **Min touches** | A zone with fewer touches is not traded. | 2; whole, 1 to 20 |
| **Touch fading, bars** | How quickly old touches lose their weight. Smaller = sooner. | 500; whole, 20 to 5000 |
| **Bounce cap, × ATR** | A bounce from the zone adds strength; one larger than this adds no more than this. | 5; 0.5 to 50 |
| **Max zone age, bars** | A zone without new touches for this long is dropped. | 1500; whole, 50 to 10000 |

**How to**
- *Change a number.* Type it and leave the box. In **Use week swings** pick **Yes** or **No**. A changed number is a change of the strategy: **Save** creates a new version.
- *An empty box* means the default; the grey line under it names it: "5 bars by default." Clear a box to return to the default. Typing the default is not a change.
- *Search a number.* Press **link** next to it. A new axis, for example **$SwingBars**, appears in the [Axes](#axes) table, fixed at the current number; set its **Min** and **Max** there. **unlink** keeps the number. **Use week swings** has no **link**: it is never searched.
- *Try a number on a chart first*: the Levels chip of the [Indicators Chart](indicators-chart.md#level-zone-settings-on-this-chart) has the same settings.
- *For one run only*, change them in **Strategy settings** of the [Backtest](backtest.md#252-level-zone-settings) form.
- A wrong number shows a red line, for example "Swing bars must be a whole number from 2 to 20 bars.", the group opens, and the strategy is not saved and not previewed until you correct it.

**Behavior**
- **One set per strategy.** All Levels conditions and values of a strategy read the same zones. A condition has no zone numbers of its own, so nothing is grey in the **Levels** block.
- **Which number is used.** The number of a run, else the strategy's, else the default.
- **Older strategies** use the defaults and keep their results. Opening one and saving it unchanged creates no version. When **Save** creates a version, all ten numbers are written into it and the boxes are filled; the results stay the same.
- **Bars are bars of the run.** Swing bars 5 is five hours on an hourly run and five days on a daily one. On a run on Week or Month the three week settings act differently, because a bar is already a week or longer.
- **Max zone width below Zone join distance** is allowed; zones are then very narrow.
- **Too many level zones.** A long history together with numbers that give very many zones can be too much to calculate; see [below](#too-many-level-zones).
- **Do not search neighbouring values without a check.** The next value can give quite different zones and trades, so a single best value is often chance. Search one or two of these numbers at a time, look at the neighbours of the best value, and check it on another period and other tickers.

<a id="too-many-level-zones"></a>
### Too many level zones

A run or a preview that needs too many zones is refused, and the message says what to change: "Too many level zones to calculate: more than 16 million records on 130,299 bars. Lower Touch fading (5000, default 500) and Max zone age (10000, default 1500), or take a shorter period."

- *When it happens.* With extreme numbers, mostly several together, on a long 5 Min history. A strategy with all ten numbers at their defaults is never refused.
- *What to do.* Move the numbers the message names back towards their defaults, or shorten the period. The message names only changed numbers that give more zones: lower **Touch fading**, **Max zone age** or **Week touch weight**; raise **Swing bars**, **Week swing bars**, **Zone join distance**, **Max zone width** or **Bounce cap**. When it names none, shorten the period.
- *In Optimize* such a combination is skipped and the search goes on. The log shows the first three, "Combination 12 is skipped. Too many level zones to calculate: …", and its last line counts them all: "12 of them were not calculated: too many level zones". The best result is then the best of the combinations that were calculated. The search fails, with the message above, only when every combination is refused.
- *In Parameter screening* such a sample counts as invalid.

---

<a id="channel"></a>
## Channel conditions

**Purpose.** **+ Channel** adds a condition on the price channel (the same nested channels the Indicators Chart draws): where the close sits in the channel, its slope, width, age, or whether a channel exists. Runs on any timeframe, also as the event of **+ Within** and **From the last event**.

**Fields**

| Label | Meaning | Values / default |
|---|---|---|
| **Source** | "Channel" (fixed). | — |
| **Timeframe** | **Run TF** = channels on the bars of the run. A fixed timeframe = channels on its bars; the strategy then runs on that timeframe and on shorter ones, and a run on a shorter one reads the channel as of the previous day, week or month. | Run TF |
| **Channel** | Depth: **Current (0)** = the deepest confirmed channel, **Parent (1)**, **Grandparent (2)**. | Current (0) |
| **Metric** | **Position in channel** (0 = on the lower line, 1 = on the upper line; below 0 / above 1 = outside), **Slope, % per year** (a year is 252 Day, 52 Week or 12 Month bars; on Hour and 5 Min 252 days of session bars; positive = rising), **Width, % of price**, **Width, price** (upper − lower line), **Age, bars** (bars since the channel started), **Channel exists (1 = yes)** (1 = there is a channel at this depth, else 0). | — |
| **Min** / **Max** | Bounds of the metric; empty = no bound. At least one is required. Each is linkable to a constant axis and becomes a parameter `R1.C1.min` / `R1.C1.max`. | — |
| **Channel detector** (collapsed block) | **Coverage, % of bars inside** (share of bars that must lie inside the channel), **Min channel length, bars**, **Min width, % of price** (only in an older strategy, see [Min channel width](#min-channel-width); otherwise the block shows the strategy's number read-only: the narrowest channel in the picture: a narrower channel is not shown and no condition reads it; a young channel appears once it is at least this wide; the very first, widest channel is always kept; larger = fewer, wider channels), **Min age, bars** (depth 0 = the deepest confirmed channel at least this many bars old, else its parent; it climbs only through channels that are in the picture, so the parent is never narrower than Min width). In older strategies and linked filters, conditions with different Min width values read different channel pictures. The summary reads "Channel detector: default settings", or lists changed fields, or "same as above" when equal to the previous channel condition. Each changed field shows "(default x) ↺" to reset; a field you are editing stays in **Changed from defaults** until you leave the field, even when it is empty or equal to the default. A field you leave empty gets its default value back; text that is not a number stays, with an error, and the strategy is not saved until you correct it. | Coverage 95 %, Min length 5, Min width 5 %, Min age 0. Ranges: coverage above 50 % up to 100 %, length 2..1000, width 0 to below 100 %, age 0..500 |

**Behavior**
- **No look-ahead.** On bar t the condition sees the nested channels as known up to bar t−1, with its lines extended to bar t, and today's close. The channels are followed from the ticker's first bars, so it does not depend on your run's From date — but it can differ from what the Indicators Chart or the screener show for "today" (they look at the channel as of the last bar).
- **A channel longer than the run.** An hourly channel in an hourly strategy is the channel as known on the previous hourly bar. A daily or weekly channel there is the one known after the last finished day or week: the channel stays the same until that day or week ends, only the price's place in it moves.
- **Example: buy in the lower half of a rising parent.** Add three channel conditions on **Run TF**: **Current (0)**, slope above 0; **Parent (1)**, slope above 0; **Parent (1)**, position between 0 and 0.5. This is a state that can last for many bars. Add a trigger if you want fewer entries.
- **Time.** On short timeframes finding the channels takes a while the first time: a few seconds for a long Hour history, about one to one and a half minutes for a long 5 Min history, depending on the computer, and again after a restart of the app. When the app estimates more than a minute, it asks you first: see [backtest.md](backtest.md#27-when-finding-the-channels-takes-long).
- **No channel → fails.** If there is no channel at the chosen depth, the condition fails ("no current (confirmed, visible) channel"). Except **Channel exists**, which is never "not evaluated": it is 0.
- **Blocking with channels.** A **Block long entry** rule with a channel condition blocks only while a channel exists; with no channel, entries are allowed. To also block when there is no channel, add a one-condition rule "Channel exists between 0 and 0 → Block long entry" with the same timeframe, depth and detector settings. The editor warns: "R3 blocks only while a channel exists: with no channel entries are allowed. Add a one-condition rule … EXISTS in [0, 0] → LongBlock (same channel params)."
- Detector settings are not thresholds of a condition. A coverage, min length or min age set for the whole strategy or for a run is used instead of the condition's, and can be searched in Optimize (see [Indicator settings](#indicator-settings)). Different settings mean a separate channel calculation.
- Touch counts of channel lines (available in the screener) are not available in strategies.
- On the Backtest result chart and on the Preview chart, a click on a signal or a candle draws the channel the conditions read on that bar, with the rule checklist under the chart; **Trade channels** draws the channel each trade's channel condition read, with its values, and the **Channels** layer in **B** shows the same channel history the conditions read. See [backtest.md](backtest.md#41-chart).
- How the channels themselves are detected is described in [indicators-chart.md](indicators-chart.md) (what each detector setting changes).

<a id="channel-line"></a>
### Channel line: a channel's line as a price

**Purpose.** **Channel line** is a **Source** of a comparison: the price of a line of the channel. It lets a rule compare any price with the channel's edge: "close is above the upper line", "low is below the lower line". It can stand on either side of a comparison, inside **+ Within**, in the functions "From the last event" and "From my open long". Screener filters offer it too, on Day, Week and Month and without axes: see [screener.md](screener.md#channel-values).

| Label | Meaning | Values / default |
|---|---|---|
| **Timeframe** | Timeframe of the channel: **Run TF** or a fixed one, not shorter than the run. | Run TF |
| **Channel** | Depth, as in a channel condition: **Current (0)**, **Parent (1)**, **Grandparent (2)**. | Current (0) |
| **Position** | Which line: 1 = the upper line, 0 = the lower line, 0.5 = the middle, 1.2 = 20 % of the channel's width above the upper line. The same scale as **Position in channel**. The words beside the field say what it means ("upper line", "20 % above the upper line"). Linkable to a constant axis, also inside **Value X** of a value from your open long or from the last event; not inside the event itself. Parameter `R1.C1.left.position` or `R1.C1.right.position`, inside Value X `R1.C1.right.x.position`. | 1; −10..10 (step 0.1) |
| **Bars back** | 0 = the line on the current bar. −1 = the line as it was one bar ago, with the channel known then. | 0 |
| **Channel detector** (collapsed block) | The same settings as in a channel condition. A new Channel line starts with the settings of the strategy's last channel condition, Channel line or Channel width. **Apply to all channel conditions in this strategy** copies them into every channel condition, Channel line and Channel width, except those of a linked filter. | default settings |

**How to buy a breakout above the channel**
1. **Left value**: **Price bar**, Close. Operator: is above.
2. **Right value**: **Channel line**, **Position** 1.
3. Press **+ Margin (ATR / Standard deviation / Channel width)** and set **Multiple k**, for example 0.3. The sentence under the row reads "close is above the upper line of the current channel + 0.3 × ATR 14 of the previous bar".

For a sell on an exit down use "is below", **Position** 0 and a margin with −.

**Behavior**
- **What the rule sees.** The channel as it was known on the previous bar, with its lines extended to the current bar. No future data.
- **Keep the margin at 0.5 ATR or less.** A channel ends when a close is more than 0.5 ATR outside it, and from the next bar another channel is read. A larger margin is therefore met almost only when the price jumps that far in a single bar; if it moves away in two or three steps, the rule can miss it. A new margin starts at 1 × ATR, which is above this limit: lower it. The Preview warns about it.
- **No channel, no signal.** Without a channel at the chosen depth the comparison is not met and the rule stays silent; this also happens in some sharp falls. To leave the market then, add a Sell rule "Channel exists between 0 and 0". A **Block long entry** rule does not block while there is no channel (the editor warns, as for a channel condition).
- **Only the first bar of a break.** Add a second comparison: the close at **Bars back** −1 is at or below the Channel line at **Bars back** −1.
- **Wicks.** "Low is below the lower line" and "close is above the lower line" together are a test of the line that held.
- **A channel longer than the run** (a weekly one in a daily strategy, a daily one in an hourly strategy). The line is that of the channel after the last finished week or day and stays the same until the next one ends; the close is that of the current bar.
- **On the chart** the line can jump from one bar to the next: that is where another channel became the current one. **Trade channels** and a click on a candle show the channel the line belongs to; with **Bars back** −1 it is the channel of the bar before.
- **Next bar.** At **Bars back** 0 the line of the next bar is not estimated yet; at −1 it is known.
- Runs on any timeframe. Kept as a value of your open long or since an event, a line or width of a longer timeframe needs **Bars back** −1 or earlier.

<a id="channel-width"></a>
### Channel width: how wide the channel is

**Purpose.** **Channel width** is a **Source** of a comparison: the distance between the channel's upper and lower line. Use it to trade only in channels that are wide enough for the stock's present volatility, or to compare a daily channel with the weekly one. It can stand on either side of a comparison, as the indicator of a [margin](#margin) or of [k × indicator](#k-indicator), inside **+ Within**, in the functions "From the last event" and "From my open long". Screener filters offer it too, on Day, Week and Month and without axes: see [screener.md](screener.md#channel-values).

| Label | Meaning | Values / default |
|---|---|---|
| **Timeframe** | Timeframe of the channel: **Run TF** or a fixed one, not shorter than the run. | Run TF |
| **In** | **Price** = the upper line minus the lower line, in price. **% of price** = the same figure as the metric **Width, % of price** of a channel condition. Not optimizable. As the indicator of a margin or of **k × indicator** the width is always in price, so the field is not shown there. | Price |
| **Channel** | Depth: **Current (0)**, **Parent (1)**, **Grandparent (2)**. | Current (0) |
| **Bars back** | 0 = the width on the current bar. −1 = the width as it was one bar ago, with the channel known then. | 0 |
| **Channel detector** (collapsed block) | The same settings as in a channel condition; a new Channel width starts with the settings of the strategy's last channel value. | default settings |

**How to require a wide channel**
1. **Left value**: **Channel width**, **In** Price. Operator: is at or above.
2. **Right value**: **k × indicator**, ATR 14, **Multiple k** 7.
3. The sentence under the row reads "the width of the current channel is at or above 7 × ATR 14 of the previous bar".

**Behavior**
- **What the rule sees.** The channel as it was known on the previous bar, extended to the current bar, and the ATR before the current bar. No future data.
- **Start well above Confirm width.** A channel is confirmed only when it is at least [Confirm width](#confirm-bars-and-confirm-width) wide, so a multiple up to that number is true almost always; the Preview warns about it. How many bars pass depends on **Confirm bars** and **Confirm width** too. Share of bars whose channel is at least this wide (US stocks and funds, Day, Min channel width 5 %):

  | Channel width at least | Confirm 10 bars, 5 × ATR | Confirm 7 bars, 3 × ATR |
  |---|---|---|
  | 4 × ATR | 99.8 % | 57.7 % |
  | 5 × ATR | 95.9 % | 35.5 % |
  | 6 × ATR | 64.6 % | 23.2 % |
  | 7 × ATR | 41.9 % | 16.2 % |
  | 8 × ATR | 27.8 % | 12.4 % |
  | 10 × ATR | 14.2 % | 9.0 % |

  With a lower Confirm width the current channel is often a smaller, younger one, so the same multiple passes on fewer bars.
- **ATR or %?** 10 % is a wide channel for a calm fund and a narrow one for a volatile stock. A width in ATR means about the same for both, so one value suits different tickers better.
- **The width can jump** from one bar to the next: that is where another channel became the current one. Use it as a condition of entry. As an exit it can close a trade only because the current channel changed.
- **No channel, no signal.** Without a channel at the chosen depth the comparison is not met. A **Block long entry** rule does not block then (the editor warns).
- **In Price, the width changes a little every bar**: a rising channel gets wider in price, a falling one narrower. In % of price it stays the same while the channel lives.
- **What can be compared.** In Price: a number, ATR, Standard deviation, another Channel width, with or without a multiple. In % of price: a number or another % value (ATR %, Kairi in %), without a multiple. A width cannot be compared with a price or a volume; comparing it with RSI makes no sense, although both are percentages.
- **As a margin.** "close is above SMA 50 + 0.25 × the width of the current channel": the close is a quarter of the channel's width above the average.
- **A daily channel against the weekly one.** Left value Channel width, **Timeframe** Day, "is at or below"; right value **k × indicator**, **Multiple k** 0.5, **Indicator** Channel width, **Timeframe** Week.
- **The Indicators Chart can show a slightly different figure in ATR**: it measures the channel including the last bar, against the ATR of that bar, on the logarithmic scale.
- This is not **Min width, % of price** of the **Channel detector**, which decides which channels exist at all.
- **Next bar.** At **Bars back** 0 (the default) the width of the next bar is not estimated yet, so a rule with it has no trigger price; at −1 on the strategy's own timeframe it is known.
- Runs on any timeframe. Kept as a value of your open long or since an event, a line or width of a longer timeframe needs **Bars back** −1 or earlier.

---

<a id="levels"></a>
## Level events and Levels values

The **Levels** tracker follows support / resistance zones (price areas where the market has repeatedly reacted) and reports events on each zone: breakout, confirmation (by retest, runaway or base), failure, support break, resistance reached. It runs on any timeframe.

- **Levels on any timeframe.** Levels always come from the bars of the run: an hourly strategy trades hourly levels, a daily one daily levels. All "bars" in the settings are bars of the run: "wait 15 bars" is about two sessions on Hour and three weeks on Day. The shorter the timeframe, the younger the levels: on 5 Min they live for some weeks, on Hour for some months, on Day for years.
- **Session.** Only bars of the main session make levels and events. On MOEX, morning and evening trades create no level, no breakout and no retest.
- **Nights and gaps.** Breakouts, breaks and retests are checked on each bar of the run; a breakout is judged at its close. If the price opens far above a level, the breakout is counted at that close, and the purchase can be far above the level.
- **When a level appears.** A new high or low becomes a level only some bars later, when the market has moved away from it. A strategy never knows it earlier.
- **Start of the run.** Levels start empty at the first bar of the run. Levels conditions give no signals on the first 60 bars of the run. Rules without Levels can still signal there. Levels found later also depend on where the run starts. For stable results start the run earlier (on Hour a year or more): in a Backtest set an earlier **Start Date** and use **Trade start** for the day trading may begin; in the preview set an earlier **From**.
- **Month.** 60 months pass before the first signal, so most tickers give very few.

### + Level (a Levels event)

**Fields**

| Label | Meaning |
|---|---|
| **Source** | "Levels". |
| **Event** | The event that must happen on at least one zone on this bar (list below). |
| **Min strength** | Only for **Support broken** and **Resistance reached**: only zones at least this strong, (0, 50]. Default 4. Linkable; parameter `R1.C1.strength`. |
| **Levels** settings block | The tracker settings for this condition (see below). |

**Events**

| Menu label | Meaning |
|---|---|
| **Breakout above a zone** | The close crossed above a tracked zone's top + Break buffer × ATR. Not confirmed yet. |
| **Breakout confirmed: retest** | After a breakout the low returned to the zone (within Touch tolerance × ATR) and price held (same-bar close above the zone, or a later close above the touch bar's high — per **Retest confirmation**). |
| **Breakout confirmed: runaway** | Price ran Runaway distance × ATR above the zone top without a retest. |
| **Breakout confirmed: base** | Price held above the zone at least "Base: min bars above zone" bars, then closed above the highest high since the breakout. |
| **Breakout confirmed (any way)** | Retest, runaway or base. "Would buy here if flat." |
| **Breakout failed** | Before a confirmation the close fell below the zone bottom − Break buffer × ATR. |
| **Support broken** | The close fell below the nearest support below the previous close of at least Min strength by more than Break buffer × ATR. |
| **Resistance reached** | The close reached the bottom of the nearest resistance above the previous close of at least Min strength. A take-profit. |
| **Confirmed zone broken down (retired)** | Only in stored strategies; cannot be chosen again. |

### Levels as a value (Source → Levels)

On a side of a comparison, **Levels** gives a value with **Output** and **Bars back** (on the run TF):

| Output | Meaning | Unit |
|---|---|---|
| **Inside a zone (1 = yes)** | 1 when the close is inside a zone of at least Min zone strength; no value outside a zone, so test it as "is at or above 1". | ratio |
| **Setup stop** | On a confirmation bar only: (retest low or zone bottom) − Stop buffer × ATR. Keep it with **Value at last event** or **Value at entry**. | price |
| **Setup zone line** | On a confirmation bar only: zone bottom − Break buffer × ATR (the initial sticky support). | price |
| **Support line** | The highest qualifying zone below the close, bottom − Break buffer × ATR. | price |
| **Distance to support, ATR** | How far the close is above the nearest strong support, in ATR. | ATR multiples |
| **Distance to resistance, ATR** | How far the nearest strong resistance is above the close, in ATR. | ATR multiples |
| **Stop if bought here** | The stop a long bought at this close would get. Read it as **Value at entry**. | price |
| **Support line if bought here** | The initial sticky support of a long bought at this close. Read it as **Value at entry**. | price |

A Levels output is empty on bars where it does not exist (for example Setup stop outside a confirmation bar); the condition is then not evaluated, not false.

### Levels settings block

Collapsed summary: "Levels: default settings · re-arm", or the changed fields, or "same as above", or "Levels set 2" when the strategy uses several different settings. Expanded: the **Re-arm after stop / support break** box, **Changed from defaults** (each with "(default x) ↺"; a field you are editing stays in the list while it is empty or equal to the default, until you leave the field; a field you leave empty gets its default value back, also under **Show all N fields** and in the re-arm box), **Show all N fields** (grouped), the **Fixed** line, and **Apply to all Levels in this strategy** (copies these settings and their axis links into every Levels condition and value of the strategy).

| Group / Label | Meaning | Default; range |
|---|---|---|
| Zones · **Min zone strength** | Minimum zone strength to be tracked at all; also the zone filter of "Inside a zone" and the distances. Higher = fewer, stronger levels. Strength grows with the number and weight of the zone's touches. | 3; 0..50 |
| Breakout · **Break buffer, ATR** | How far beyond the zone the close must go to count as a breakout (above the top) or a failure / break (below the bottom). | 0.5; 0..5 |
| Retest · **Touch tolerance, ATR** | A retest counts when the low comes within this many ATR above the zone top. | 0.25; 0..5 |
| Retest · **Retest confirmation** | **Same-bar close** (the touch bar closes above the zone top) or **Later close above touch-bar high**. | Same-bar close |
| Waiting · **Max bars to wait for retest** | Bars to wait for a retest after a breakout before giving up (used only when Base min bars is 0). | 15; 1..500 |
| Waiting · **Max bars in zone after touch** | After the retest touch, how many bars price may stay in the zone before the setup is dropped. | 3; 1..500 |
| Runaway / base · **Runaway distance, ATR (0 = off)** | Confirm without a retest when the close is this many ATR above the zone top. | 1.0; 0..10 |
| Runaway / base · **Base: min bars above zone (0 = off)** | Confirm without a retest after price holds above the zone this many bars and closes at a new high. | 5; 0..500 |
| Runaway / base · **Base: max wait, bars** | Safety cap: the longest wait for a base. | 120; 1..1000 |
| Stop & sticky support · **Stop buffer, ATR** | The setup stop sits this many ATR below the zone bottom (or the retest low). | 0.5; 0..5 |
| Stop & sticky support · **Support upgrade: min strength** | The sticky support moves up only to zones at least this strong. | 3; 0..50 |
| Stop & sticky support · **Support upgrade: min touches** | Touches a zone needs before the sticky support can move up to it. | 2; 1..20 |
| Re-arm · **Re-arm after stop / support break** | On: the tracker replays its own stand-alone virtual long; after its stop or support-break exit the zone is re-armed, so a new breakout can be bought again. Off: each zone confirms once. The replay ignores your other rules and other strategies. Not an axis. | on |
| Re-arm · **Take-profit strength** | Re-arm only: the virtual position takes profit at a resistance of this strength (0 = none). | 0; 0..50 |
| Fixed · **Warm-up bars** | Levels conditions give no signals on the first 60 bars of the run. | 60 |
| Fixed · **ATR length** | ATR period of every "× ATR" setting (Wilder, run TF, as of the previous bar). | 14 |

**Behavior**
- Settings are fixed unless you link them to an axis (constant axes) or change them in the run form: every number that is not linked has a field there (see [backtest.md](backtest.md#253-levels-settings-of-the-conditions)). **Take-profit strength** has one only while the re-arm box is on. Identical settings in several conditions share one Levels calculation; a different setting makes a separate one ("Levels set 2").
- On the first 60 bars of the run Levels conditions are not evaluated ("warming up"), also when the ticker has older history: see *Start of the run* above.
- Decisions on bar t use the zone map after bar t−1 and the ATR of bar t−1, with today's close.
- **Take-profit consistency** warning: if the re-arm virtual position takes profit at strength X but no Sell rule has "Resistance reached (X)", or vice versa, the editor warns ("Levels re-arm replays a class with take-profit 4 … but no LongClose rule has LEVEL RESISTANCE_REACHED(4) …"). Link both strengths to one axis (for example `$TakeProfitStrength`) or set Take-profit strength to 0.
- The **Levels legend** under the rules lists the settings in use ("Levels: default settings · re-arm · take-profit 4", "Levels axes: BaseMinBars = 5 …").
- On the strategy chart (Preview, Backtest) the zones of the first Levels set only are drawn.
- Which zones exist is set once for the whole strategy, not in this block. The open block says "Which zones exist is set for the whole strategy"; the button **Level zone settings** next to it takes you there. [indicators-chart.md](indicators-chart.md) shows the same kind of zones on the chart.

---

<a id="bricks"></a>
## Within and "From the last event"

These functions remember a **market event** (not your trade). They run on any timeframe, also with a Levels event or value, and they count in bars of the run: "within the last 5 bars" is 5 hours of the main session on an hourly run and 5 days on a daily one, also when the event itself reads a week.

**Event** (the anchor): **Event type** = **Levels event**, **Comparison** (without functions inside) or **Channel**, then the event itself.

| Function | Menu label | Meaning | Extra fields |
|---|---|---|---|
| + Within | **Within the last k bars** | True if the event happened on this bar or on any of the k − 1 bars before. Example: "a confirmation within the last 5 bars". | **Within the last** k bars: 1..250, linkable (`R1.C1.bars`) |
| AT_LAST | **Value at last event** | X on the bar the event last happened. Never happened → not met. | **Value X** |
| MAX_SINCE | **Highest since event** | Highest X after the event (its bar excluded), skipping the last n bars. | Value X, **Skip last bars** 0..10 |
| MIN_SINCE | **Lowest since event** | Lowest X after the event (its bar excluded), skipping the last n bars. | Value X, Skip last bars 0..10 |
| BARS_SINCE | **Bars since event** | Bars since the event last happened: 0 on the event bar. Never happened → not met. | — (unit: bars) |

**Value X** is a bar field, an indicator or a Levels value (not a number). **Skip last bars** 1 = the line as of the previous bar (the usual ratchet: today's value cannot exit today). A new event resets the anchor. Bars where X has no value are skipped; with no value at all (including on the event bar itself) the result is not evaluated (**empty window**).

**Longer timeframes.**
- *The event* may read a longer timeframe than the run, for example "the close crossed the weekly average within the last 5 hours". With **Bars back** 0 it sees the period so far. An event that happened stays, even if the finished period looks different: when the day so far was above a price at 11:30 and closed below it, "within the last 5 bars" still counts 11:30. To read finished periods only, set **Bars back** to −1.
- *Value X*, the remembered value, needs **Bars back** −1 or earlier on a longer timeframe. The editor sets −1 when you pick one.

Typical use (the bricks form of Level breakout): "close is below **Value at last event**(Setup stop, Breakout confirmed (any way))" → Sell. Note: Setup stop exists only on the confirmation bar, so read it with **Value at last event**, not Highest / Lowest since event — otherwise an entry rule may never fire (the preview warns: "Entry rule never fired …").

---

<a id="position"></a>
## From my open long (position operands)

**Purpose.** Stops, trailing lines and "only while in a position" conditions measured from your trade. Source group **From my open long (LONG only)**.

| Menu label | Meaning | Fields |
|---|---|---|
| **Value at entry** | X on your long's entry bar (a seeded watch: the seed bar). | Value X |
| **Highest since entry** | Highest X since entry (entry bar excluded), skipping the last n bars: a trailing line. | Value X, **Skip last bars** 0..10 (not optimizable) |
| **Lowest since entry** | Lowest X since entry (entry bar excluded), skipping the last n bars. | Value X, Skip last bars |
| **Sticky support since entry** | The sticky-support exit line of your trade, from the entry; it never moves down. No X and no skip: it has its own **Levels settings**. A position given at the start (a seeded watch) on a bar with no support zone below never gets this line, so a rule on it does not sell. | Levels settings |
| **Trailing ATR stop** | The highest close (or high) since entry minus k × ATR; it never moves down. See [Trailing ATR stop](#trailing-atr) below. | **Stop settings**: **Reference**, **Multiple k**, **ATR length**, **ATR timeframe** |

**Recipes**
- "In a long": Value at entry(close) **is above** 0.
- 5 % stop: close **is below** Value at entry(close), **Tolerance %** −5. Measured from the entry bar's close.
- Stop 2 ATRs under the entry: close **is below** Value at entry(close) with a [margin](#margin) − 2 × ATR 14.
- Trailing stop: close **is below** Highest since entry(close, skip 1) with Tolerance % −8.
- Trailing stop in ATRs: close **is below** Trailing ATR stop (**Highest close**, **Multiple k** 2, **ATR length** 14, **ATR timeframe** **Day**), in a **Sell (close long)** rule.
- Level stop: close **is below** Value at entry(Levels **Stop if bought here**).
- Below last week's low: close **is below** Value at entry(low, **Week**, **Bars back** −1) — sell when the daily close falls under the low of the week before you bought.
- Below last month's low: close **is below** Value at entry(low, **Month**, **Bars back** −1) — sell when the close falls under the low of the month before you bought.
- Below the lowest low of the weeks before the buy: close **is below** Value at entry(Lowest of N bars (low, **Week**, Length 3, **Bars back** −1)) — the lowest weekly low of the 3 weeks before the week you bought in. With Length 1 it is the same as Value at entry(low, **Week**, −1). A larger Length gives a wider stop; after a gap the lowest low can be far below your buy price.
- A stop line of the channel that only moves up: two Sell rules. One says close **is below** Value at entry(Channel line, **Position** −0.1), the other close **is below** Highest since entry(Channel line, **Position** −0.1). To search this stop with *one* number in Optimize, press **link** next to both positions and pick the same constant axis.

<a id="trailing-atr"></a>
### Trailing ATR stop

**Purpose.** A trailing stop whose distance follows the stock's volatility: sell when the close falls more than k average true ranges (ATR) below the highest close since you bought.

**How to**
1. In a **Sell (close long)** rule, add a comparison: left side **Price bar** close, operator **is below**.
2. On the right side open **Source** and pick **Trailing ATR stop** (group **From my open long**). A purple block **Trailing ATR stop — LONG only** opens with **Stop settings**:
   - **Reference**: **Highest close** (default) or **Highest high** since entry;
   - **Multiple k**: how many ATRs below the reference, 0.5 to 5 (default 2);
   - **ATR length**: 2 to 100 bars of the ATR timeframe (default 14);
   - **ATR timeframe**: **Day** (default) or any other timeframe, longer or shorter than the run.
3. Save. The rule reads, for example, "close is below the trailing stop 2 × ATR(14, day) below the highest close since entry".

**Behavior**
- **The line.** On each bar after the buy, the line is the highest close (or high) from the buy bar up to the previous bar, minus k × the ATR. The line *never moves down* during a trade: when the ATR widens it stays where it was. The rule sells at the close of the first bar that closes below the line (the usual fill at the close; there is no intraday stop).
- **Which ATR.** The ATR of the last bar of the **ATR timeframe** that had ended when the previous bar ended, with the length you set. On an hourly run with a daily ATR this is yesterday's. On the first bar after a day that ends later than the main session (MOEX) or after a shortened day it is the day before. A weekly ATR on a daily run is the week of the previous day if that day ended the week, otherwise the week before. The bar being judged never moves its own line, so the next-bar estimate gives the exact trigger price ("sells if the close is below …").
- **No exit on the buy bar.** On the bar you buy there is no line yet; it exists from the next bar.
- **History.** While the ATR still lacks enough bars, the line keeps its last value; with no value yet the stop cannot sell.
- **Night.** The stop is checked at the close of each bar of the run, on Hour and 5 Min only of session bars. After a gap the sale can be far below the line. On MOEX the evening and morning bars trigger nothing.
- **Choose the ATR for the length of your trade.** A daily ATR is small for weekly closes (a week usually moves about two daily ATRs), so expect frequent exits with a small multiple. In the same way an hourly ATR on a daily run gives a very tight stop.
- **Weekly and monthly runs** check the stop at the close of the week or month only. ATR 14 on Month needs 14 months of history; before that the stop cannot sell.
- **The multiple as an Optimize parameter.** While this stop is the strategy's *only* exit — one **Sell (close long)** (or **Open short**) rule, with this comparison as its only own condition, and the stop used nowhere else — the editor links **Multiple k** to a constant axis **$TrailK** automatically ("$TrailK added: the trailing stop is the only exit, so Optimize can try its multiple from 0.5 to 2."). Its value is your multiple (Backtest and Preview use it); the default sweep is 0.5 to 1.5 in steps of 0.5, stretched to include your multiple (2 gives 0.5 / 1 / 1.5 / 2; 1.2 gives 0.7 / 1.2 / 1.7). You may unlink it to keep the multiple fixed; it is not linked again.
- When an edit adds another way out (a second sell rule, a second condition in the stop's rule), the multiple is fixed again at the axis value and the axis is removed: "Multiple fixed at 1.2: the trailing stop is no longer the only exit." Under the field: "The multiple is fixed: Optimize can try it only while this stop is the strategy's only exit." The **ATR length** cannot be linked to an axis, and the **ATR timeframe** is never optimized. [Unpacking](#unpack) a strategy with this axis into one that has another exit fixes the multiple the same way, and the dialog warns about it.
- **For one run** the multiple (when it is not linked to **$TrailK**) and the ATR length have fields in the [Backtest](backtest.md) form, under the rule of the stop. In Backtest and Signals you can always change them. In Optimize a range for either is accepted only while this stop is the strategy's only exit; otherwise the search does not start and the message stands at the number.
- Errors: "The multiple can be optimized only when this trailing stop is the strategy's only exit. …" (the message names the other sell rule); "The ATR length (14 by default) cannot be an axis; it has its own field in the run form."

**Behavior**
- **LONG only.** While flat or short, the condition fails (**not in a long**). A run without "long only" can hold a hidden short (a ShortOpen rule): position operands fail there too.
- **When the entry becomes visible.** A trade entered at the close of bar e is seen from bar e+1. Opening a long while already long does not change the entry. A reversal short → long on bar t is a new trade from t+1.
- **Seeded watch** ("I already hold it"): the entry is the seed bar and Value at entry(close) is that bar's close, not the price you paid.
- **Not in "Cover short" rules**: "Not in "Cover short" rules: a value from your open long has no meaning while covering a short." The **Cover short** option is disabled for such a rule.
- A **Buy** or **Block long entry** rule that reads the trade changes nothing (in a long an open is ignored): the editor warns "R2 LongOpen reads the trade (LONG only): in a long an open is ignored, so the rule changes nothing."
- The rule gets the purple badge **uses my open long**; the strategy becomes **position-dependent** (PD badge): its rules are evaluated against the actual combined position, so in a Backtest with other strategies it reacts to trades opened by them too. The preview runs it alone (solo) and says so.
- Runs on any timeframe, Levels values and **Sticky support since entry** included; the **Run TF** list marks the timeframes your conditions do not support. Bars since the entry are bars of the run.
- **Which timeframe X reads.** X reads the run timeframe or a *longer* one: on an **Hour** run a **Day**, **Week** or **Month**, on a **Day** run a **Week** or **Month**, on a **Week** run a **Month**. A longer timeframe must be a *closed* period: set **Bars back** to −1 or earlier (picking a longer timeframe than **5 Min** for X sets −1 for you; you can set 0 back by hand, the strategy then runs only on that timeframe, where the value is the run's own bar; **Run TF** gives the same on every timeframe). A shorter timeframe (a day value on a Week run) is not allowed. Levels values inside read the run timeframe.
- "Value at entry(low, Week, −1)" is the low of the calendar week *before* the week you bought in — on a Monday, a Wednesday or a Friday buy alike (a Friday buy does not count its own week). "Value at entry(low, Month, −1)" is the low of the calendar month *before* the month you bought in — on the first, a middle or the last trading day of the month alike. On a Week run the month of a week is the month of its last trading day (a week from April 29 to May 3 belongs to May); for the current, unfinished week of a watch it is the month of its last day so far. The value is known when you buy and stays fixed for the whole trade, so the next-bar estimate gives the exact trigger price.
- The day, week or month you bought in (**Bars back** 0) is still forming on a shorter run and cannot be used there: **Why not …?** says "the period is still forming. Set Bars back −1 or earlier." On an hourly run "Value at entry(low, Day, −1)" is the low of the day before you bought.
- With **Highest since entry** / **Lowest since entry** each bar after the buy adds the week or month its **Bars back** points to, so "Lowest since entry(low, Week, −1)" steps only when a new week starts (with Month, when a new month starts). After a buy in the middle of the period the line starts with the period before the buy; after a buy on the last trading day of the period it starts with the buy's own period. **Skip last bars** counts bars of the run (days on a Day run). With **Skip last bars** 0 and a Week or Month value the next-bar estimate is not available for that rule.
- If that week or month has no data for the stock (first weeks / months of its history, a missing period) the value is empty and the rule stays silent for the whole trade.
- If X needs more history than the bars before the entry, the rule stays silent for the whole trade (warning "… needs N bars of history. On an entry before that it has no value, and the rule stays silent for the whole trade.").
- Position operands cannot be used inside functions, in Within, in a screener filter, or with a number as X.

---

<a id="axes"></a>
## Thresholds, axes and constraints

### Thresholds (fixed parameters)

Every number inside a condition — **Tolerance %**, a margin's **Multiple k** and **Length**, indicator **Length**, a Channel line's **Position**, a right-side **Number**, a channel **Min** / **Max**, a Levels **Min strength**, Within's **k** — becomes a parameter of the strategy, however deep it stands: also the length inside a value at entry, the numbers of the condition inside Within or of an event, the multiple and ATR length of a trailing stop, and the [Levels](#levels) settings. The conditions of a linked filter are the exception: their numbers belong to the filter and get no field here. A number is named after the rule and condition ids, for example `R1.C2.tolerancePct`, `R1.C1.right.n`, `R3.C1.min`. In the Backtest they show grouped by rule under the rule's title ("Rule R1 · Buy"), with the condition's number and what the number is: "2 · tolerance %", "2 · Width, % of price, min", "3 · Channel exists, min (parent)", "1 · Lowest at entry, length". **Best Parameters** uses the same names with the rule in front ("R1 · 2 · Width, % of price, min"). The **i** next to a parameter says what it is; for a channel **Min** / **Max** it names the measured value and its unit, for example "Slope, % per year", and whether the number is the lower or the upper bound. By default each is **fixed** at the value in the editor; in **Optimize** you can give one a range to sweep it (see [backtest.md](backtest.md)). Structure — the rules, signal types, operators, kinds of operands, timeframes, offsets — is never optimized; only you change it.

- *Levels settings are shared.* Conditions with the same Levels settings share one set of numbers: change it once and it changes in all of them. In the run form the set is one closed line, which names its conditions (see [Levels settings in a run](backtest.md#253-levels-settings-of-the-conditions)).
- *A number linked to an axis* has no field of its own: change the axis.
- *Not parameters:* **Bars back**, the lag (**Skip last bars**), timeframes, the depth of a channel (current, parent, grandparent) and **Re-arm after stop / support break**. They are structure: change them in the editor.
- *Trailing ATR stop.* Its multiple and ATR length can always be changed in Backtest and Signals. In Optimize they can have a range only while this stop is the strategy's only exit (see [Trailing ATR stop](#trailing-atr)).
- *Older cases and profiles* that do not have one of these numbers use the number in the condition; their results do not change.

### Axes (linked parameters)

**Purpose.** An axis is one named knob (`$Gap`) that several thresholds use, so Optimize sweeps them together, and that can carry a default sweep range.

**How to**
1. Next to a number press **link**. If an axis of the right kind exists, the number is linked to it; otherwise a new fixed axis is created from the current value. The number is replaced by the axis value (indigo box) and a chip "= $Gap".
2. Click the chip to edit the link: sign **+ / −**, the axis, **+ axis** (a second term: e.g. slow length = `$FastLength + $Spread`), **unlink** (the threshold becomes its own parameter again, keeping the value), **done**.
3. Or create an axis first with **+ length axis**, **+ tolerance % axis**, **+ constant axis**.

**Axes table**

| Column | Meaning |
|---|---|
| **Name** | `$` then a letter, then letters / digits with "_" only between parts, up to 32 characters (`$Gap`, `$Chh_BuyLow`). A rename follows into every link and constraint. |
| **Kind** | **length** (indicator lengths, whole numbers), **tolerance %** (tolerances), **constant** (numbers, a margin's multiple, a Channel line's position, channel bounds, Levels settings, strength, k). Only thresholds of the same kind can link. The kind is locked while the axis is used. |
| **Value** | Used in Backtest and Preview. |
| **Min / Max / Step** | The default sweep in Optimize. Min = Max = Value: **fixed** (not optimized); otherwise "in sweep". |
| **Bounds** (lo / hi) | Optional hard limits: a value or grid point outside is refused. |
| **Description** | Your note, shown as the parameter's tooltip. |
| **Used** | How many thresholds read the axis. An unused axis is an error ("… is not used by any threshold: link it or remove it"). |
| ✕ | Remove the axis; its thresholds are unlinked and keep their current value; its constraints are removed (a confirmation lists both). |

**Behavior**
- A linked threshold is not a parameter of its own any more; only the axis is.
- A link may be `$A`, `−$A`, `$A + $B`, `$A − $B` (at most 2 terms). Every point of the default grid is checked before Optimize runs; an invalid combination is named in the error (for example a length `$FastLength=50 + $Spread=60 = 110` outside the indicator's range).
- Changing an axis, its grid or a link changes the definition: saving creates a new version.
- At most 16 axes per strategy ("n of at most 16 axes").

### Constraints between axes

**+ Constraint** adds "left axis ≤ / < / ≥ / > right axis" between two axes of one kind (for example `$TiltSell ≤ $TiltBuy`, `$BuyLow < $BuyHigh`). At most 5. The default values must satisfy it ("The defaults violate it: …"), every Backtest point must satisfy it, and in Optimize every pair of grid values must satisfy it — a violating run is refused before it starts, points are never silently skipped. Values equal within a tiny rounding tolerance count as equal (they satisfy ≤ / ≥, violate < / >). Disabled reasons: "add a second axis first", "no two axes here share a kind", "At most 5 constraints".

---

<a id="limits"></a>
## Limits

| Limit | Value | Where you see it |
|---|---|---|
| Rules per strategy | 20 | **+ Rule** / **Unpack…** disabled ("This strategy already has 20 rules, the most allowed") |
| Conditions per rule | 10 (linked filter conditions count) | counter "n of 10"; add buttons disabled |
| Axes | 16 | "n of at most 16 axes" |
| Constraints | 5 | "n of at most 5" |
| Terms in a link | 2 | **+ axis** disappears |
| Name | 1..128 characters, unique | "Name is required" / "already exists" |
| Bars back | −100..0 | input range |
| Tolerance % | strictly between −50 and 50 | validation |
| Margin, Multiple k | 0..50 | validation |
| Channel line, Position | −10..10 | validation |
| Within k | 1..250 | validation |
| Skip last bars | 0..10 | validation |

---

<a id="filter-link"></a>
## Import a screener filter (Link / Copy)

**Purpose.** Reuse the conditions of a saved screener filter (see [screener.md](screener.md)) in a rule.

**How to**
1. In the editor press **Import from a screener filter…**. The dialog "Use a screener filter in a rule" opens.
2. Pick the **Filter** (its current version is used; filters switched off in the Screener work the same).
3. Choose **How**: **Link** (default) or **Copy**.
4. Check **Conditions of vN** — what will come in: kept, skipped (struck through), blocked, or added rows.
5. **Into**: a new rule (pick its **signal**) or an existing rule. The line under it shows the room ("5 of 10 conditions used by the filter · 5 left for the rule's own").
6. Press **Link n conditions** / **Copy n conditions**. The rule is added to the draft and outlined for 2 s; a status line says "Linked «X» v2 (3) into R4. Save to keep it." Nothing is stored until you press **Save**.

**Link vs Copy**

| | Link | Copy |
|---|---|---|
| In the rule | One read-only block "⛓ Filter «X» v2 · 3 conditions · read-only" (collapsed; **▸ show conditions**), then "and" your own conditions | Ordinary editable conditions; the rule note gets "copied from filter «X» v2" |
| Filter changes later | The rule keeps its stored copy of v2; a badge offers the newer version and you **Update** with one click | No connection |
| Thresholds | Not parameters, not optimizable | Ordinary parameters, linkable to axes |
| Filter deleted | The rule keeps running on its copy | No effect |

**Conversion rules (both modes)**
- Comparisons keep their fixed Day / Week / Month timeframes and offsets. A Channel line or Channel width also keeps its own detector settings and gives the same answer as in the filter. So a filter with Day values makes the strategy run on Day and shorter timeframes; the dialog shows them after **Works on** and, if your strategy would lose timeframes, "This strategy runs on Hour, Day or Week now; with this filter it will run on Hour and Day only."
- Channel conditions become strategy channel conditions with the filter's detector settings (coverage, min length, min width) and min age 0.
- **Confirm bars and Confirm width.** Linked conditions keep the filter's numbers; a filter saved before the setting existed has 10 bars and 5 × ATR. When your strategy's own rules use others, the open block says "Confirmed from 10 bars, 5 × ATR, from the filter. This strategy's own rules: 7 bars, 3 × ATR.", and the dialog says so before you link. Copied conditions, and those you turn into editable ones, use the strategy's numbers; the Copy dialog names both. A strategy that reads no channel yet takes the filter's numbers ("Confirm bars and Confirm width of this strategy become 10 bars, 5 × ATR, as in the filter.").
- **Coverage, Min channel length and Min age.** Linked conditions keep the filter's numbers. When your strategy sets others, the dialog says before you link: "The linked conditions keep the filter's Coverage 80 %. This strategy's own rules use Coverage 90 %." Copied conditions, and those you turn into editable ones, use the numbers the strategy sets: "The filter uses Coverage 80 %, this strategy Coverage 90 %. The copied conditions will use the strategy's." A strategy that reads no channel yet takes the filter's Coverage and Min channel length when you copy. A number the strategy does not set stays in the copied conditions. See [Indicator settings](#indicator-settings).
- **Min width.** A linked filter keeps its own min width, in % of price or in × ATR, as set in the filter; the open block says "Min width 7 × ATR, from the filter." and, when your strategy uses another number or unit, "This strategy uses 10 %, so these conditions may read another channel than your own rules. Turn them into editable conditions to use 10 % here too." (the closed block then shows "min width 7 × ATR, from the filter"). In Link mode the dialog says so before you link: "The linked conditions keep the filter's Min width 7 × ATR. This strategy's own rules read 10 %." Copied conditions use the strategy's **Min channel width**: the Copy dialog says "The filter uses 7 × ATR, this strategy 10 %. The copied conditions will use 10 %."; a strategy that reads no channel yet takes the filter's number and unit ("Min channel width of this strategy becomes 7 × ATR, as in the filter."; with several numbers in the filter, the largest); an older strategy keeps the filter's number in the copied conditions when the filter is in % of price. *An × ATR filter copied into an older strategy:* a condition cannot hold × ATR, so the dialog shows "Min channel width: one for the whole strategy" with two choices, the filter's number ("your existing rules will read other channels") or the strategy's ("the copied conditions will read other channels"; when its conditions use several numbers you type one, in %); **Copy** stays disabled ("Choose Min channel width first") until you choose. After **Copy** the strategy's **Min channel width** shows the chosen value, with a green note ("Min channel width is now 7 × ATR for the whole strategy (the conditions used 10 %). Run the Preview again: the rules may read other channels.") and **Undo**. **Turn into editable conditions** of a linked × ATR filter asks the same in a small dialog; in a strategy that reads no other channel it takes the filter's number at once. Nothing is saved until **Save**. In a strategy they are worked out from past bars only (the channel as of the previous bar); the screener shows today's channel, so "the filter passed the ticker today" and "the rule passed today" can differ. The filter's start date, universe and schedule are ignored.
- **Touch counts** of channel lines: Link is refused; Copy skips them ("touch condition skipped").
- A **channel yield limit** of the filter's detector: Link is refused ("can't be linked") with **Switch to Copy**; Copy turns it into a "Slope, % per year" condition on the same channel (the limit 10 % becomes slope ≥ 10). A yield limit without channel conditions has no effect.
- A **strategy condition** (the filter checks a strategy's signals): Link is refused; Copy skips it — a strategy can't be used inside a strategy.

<a id="link-status"></a>
**The linked block: statuses and actions**

| Badge | Meaning | What to do |
|---|---|---|
| (none) | The link is on the filter's current version. | — |
| **vN available · Update** | The filter has a newer readable version. | Click it: a pop-up "Update to vN?" lists the changes (changed / added / removed conditions) and the resulting count; **Update** replaces the conditions in the draft; **Save** creates the next strategy version. Cases and watches keep the version they use. |
| **vN can't be read here** | The newer version was saved by a newer application version. | Nothing; the rule keeps running on its version. |
| **filter deleted** | The filter was deleted in the Screener. | The rule keeps its conditions and runs as before. To change them: ⋯ → Turn into editable conditions. |
| **version not found** | That filter version is no longer stored. | Same: the rule runs on its own copy. |
| **filter not found** | The filter no longer exists. | Same. |

The **⋯** menu: **Open in Screener ↗** (edits there create a new filter version; this rule stays until you update), **Turn into editable conditions** (copies them into the rule; it stops following the filter), **Remove link** (removes the conditions from this rule; the filter is not changed). All three change the draft only; **Save** writes. In the list, a strategy with any newer linked filter shows the **filter update** pill.

**Errors**: "Filter «X» is already linked in this rule." (one link per filter per rule); "Conditions of a linked filter are not tuned. Turn the link into editable conditions to link its thresholds to axes."; "A rule has at most 10 conditions: R1 has 6 of its own and 5 from filter «X» v2 = 11. Remove an own condition or put the filter in a new rule."; on Save, if the stored copy no longer matches that filter version, remove and link again (or turn it into editable conditions). When the run timeframe does not fit a linked condition: "Rule R1 (Buy), condition 1 of filter «X» v2: the condition reads day values, which are finer than the week bars of this run. Use week or “Run TF” values."

---

<a id="unpack"></a>
## Unpack a strategy or case

**Purpose.** Copy the rules and parameters of another constructed strategy (at any version), or of a saved **optimization case** (with its best values), into the strategy you are editing. The source is not changed; nothing is saved until you press **Save**. Combining strategies this way gives the same signals as running them together in one case.

**How to**
1. In the editor press **Unpack a strategy or case…**. The dialog "Unpack into «Name»" opens.
2. **Source**: **Strategy** (pick it and its **Version**; your own strategy is offered as "(this strategy — a copy)") or **Saved case** (optimization cases grouped by strategy; cases with built-in class strategies can't be unpacked — create a strategy from the corresponding template first).
3. Options:
   - **Prefix** — added to the copied parameter names: `$BuyLow` → `$Chh_BuyLow`. Letters and digits, starts with a letter, at most 13 characters; empty = initials of the source name (bumped to `Chh2` if already used).
   - **Turn fixed parameters into plain numbers** (on by default) — a parameter with one value (min = max) becomes that number in the copied rules; signals stay exactly the same and it does not count toward the 16-axis limit. Untick if you plan to widen those ranges later.
   - **Use the case's search ranges instead of its best values** (case only, off by default) — off: copied parameters are pinned at the case's best values; on: they keep the ranges the case searched.
4. If the strategy you edit is used by cases, watches, profiles or filters, choose where the result goes: **Save as a new strategy** (with a name; default) or **Add to «Name» (becomes vN when you save)**. Cases and watches stay on the old version; parameter profiles move to the new version with the default of every new parameter.
5. Review **Rules after unpacking** (your rules unchanged, the "+" added rules with their future ids R5, R6 … and the note "from «S» v1"), the **Parameters** table (Source → In this strategy, Value / grid, What happens: kept / renamed / fixed / turned into a number / pinned at the best value / case range; constraints kept or "dropped: both of its parameters are numbers now"), and the counters "Parameters 2 + 3 = 5 of 16 (1 turned into a number) · Optimize grid 6,600 points · Rules 6 of 20".
6. **Min channel width differs** (only when the two strategies use different numbers): pick one — "10 %, as in «Target»: the added rules will read other channels" or "5 %, as in «Source»: your existing rules will read other channels". Nothing is preselected and **Unpack** stays disabled ("Choose Min channel width first") until you pick one. An older strategy whose conditions use several numbers is replaced by "one number for all: [ ] %". When both use the same number, or your strategy reads no channel, there is no choice and the counters add "Min channel width 5 %, from the source".
   **Confirm bars and Confirm width differ** works the same way: pick "7 bars, 3 × ATR, as in «Target»: the added rules will read other channels" or "10 bars, 5 × ATR, as in «Source»: your existing rules will read other channels". Until then **Unpack** stays disabled ("Choose Confirm bars and Confirm width first").
   **Coverage differs** (the same for **Min channel length** and **Min age**) needs no answer. "Keep both: 90 % for the rules of «Target», 80 % for the added rules" is chosen: each number is written into the conditions of its own rules, so it changes no results, and the strategy itself then sets no Coverage for all rules. This is the one case where the numbers inside your existing conditions change; the line above the added rules says "unchanged, Coverage 90 % written into the conditions". To have one number for all, pick "90 % for all, as in «Target»" or "80 % for all, as in «Source»": the results of the other side's rules can then change. A side whose conditions have different numbers cannot be picked. A number that was linked to an axis is fixed when both are kept; a warning says so. When only the source reads channels, its numbers come along: "Coverage 80 %, from the source".
   **Swing bars differs** (the same for the other [level zone settings](#level-zone-settings)): a strategy has one set of zones, so both numbers cannot be kept. The number of the strategy you unpack *into* is chosen: "5 bars for all, as in «Target»: the added rules may then trade differently". Your rules then trade as before, but the added rules see other zones than in their own strategy, so their trades can change. Pick "4 bars for all, as in «Source»: your existing rules may then trade differently" to take the other side's number. Choose the same side for every setting that differs: a mix gives zones neither strategy was tested with. After the unpack run a Backtest and compare.
7. Press **Unpack n rules** (or **Unpack into a new strategy**). The rules go into the editor, outlined for 2 s, with a status line such as "Unpacked 3 rules from «S» v2. Review them, then Save (creates v5)." For a new strategy: "This is a new strategy; «Orig» itself is unchanged. Review the rules, then Save (creates v1)." — unsaved edits of the original travel into the new strategy.

**Warnings in the dialog**
- Fewer than 10 trades per optimized parameter on a grid of 100+ points (case ranges on): "Re-optimizing what the case already found on the same data is likely to fit noise. Keep the best values unless you will validate on other data."
- "This strategy runs on 5 Min, Hour and Day; after unpacking it runs on Day only."
- "The source has short rules (Sell short / Cover). They run only when the backtest is not long-only."
- "An unpacked rule reads the open trade: the whole strategy becomes position dependent (LONG only)."
- "Several Levels settings now: L1 … and L2 (unpacked). The chart shows the zones of L1 only."
- The case's values were adjusted to the current parameter grid, or a threshold stays fixed — shown as plain warnings.

**Errors**: too many parameters ("Parameters 14 + 12 = 26 of 16 · 10 over"; with folding off the dialog shows the total you would get with it on), too many rules or constraints, a bad prefix or a resulting name over 32 characters, a deleted source strategy, a case value outside the case range, or "This strategy itself has a problem: close this dialog, fix it in the editor (Save shows where), then unpack again."

---

<a id="versions"></a>
## Saving, versions, deleting

**Saving.** **Save** first validates the draft. When something is wrong, nothing is saved and **Save** stays active. A red line beside the buttons names the first error from the top of the editor, for example "Not saved: fix rule 1, condition 1", "Not saved: fix Min channel width", "Not saved: fix axis $Gap" or "Not saved: Name is required". Press the line to go to that place. Rules are counted from the top; a saved rule whose id is another number has it in brackets, as in "rule 1 (R3)". The errors themselves are written in the conditions and rules, under the axes and above the buttons, see [Errors](#errors). The line goes away when the draft has no errors; then press **Save** again. Without errors:
- a new strategy → "Saved as v1.";
- changed rules, axes, links or constraints → "Saved as v4. The backtester, cases and watches keep the version they use.";
- only the name or description changed → "Saved. The rules did not change: still v3."

**Save** is disabled while saving or when nothing changed. A duplicate name gives "A strategy named "…" already exists — choose another name."

**Versions.** Every saved change of the definition creates a new version; old versions stay readable forever. A Backtest configuration, a saved case, a watch and a screener filter's strategy condition each pin the version they were made with (`Constructed:12@3`); they never switch silently. The Backtest shows "vN available — update" for a pinned older version (see [backtest.md](backtest.md)). Parameter profiles are not versioned and become stale when the version changes. You can unpack any older version.

<a id="deleting"></a>
**Deleting.** **Delete** in the list asks "Delete the strategy «Name»? Its versions stay readable for saved cases." If something uses it, a box lists the references (cases, watches, parameter profiles, screener filters) with **Delete anyway** / **Keep it**. After deleting: those cases load with a warning and do not run; watches become BROKEN; screener filters keep running the version they pin (shown as "strategy deleted") but their rows can no longer open the Backtest. A deleted strategy disappears from the list and the Backtest's strategy menu; its versions remain readable for unpacking a case.

---

<a id="preview"></a>
## Preview

**Purpose.** Test the draft (saved or not) on one ticker: exactly what a Backtest of this strategy alone would show, plus per-rule statistics. Previews are not counted as attempts.

**How to**
1. Below the editor set **Ticker** (default SPY), **Run TF** (Day; timeframes your rules can't run on are marked "(not for these conditions)", and an amber line says why), **From** / **To** (default: the last 5 years), **Long only** (off: "Ignore short signals; only the long leg is evaluated").
2. Press **Preview**. The draft is validated first ("Fix the rules first (see the messages above).").
3. If the channels it needs take more than a minute to find, the app asks first (**Not now** / **Calculate and run**), then shows the progress with **Cancel** under the form; the preview follows by itself. See [When finding the channels takes long](backtest.md#27-when-finding-the-channels-takes-long). Closing the editor drops the preview.

**Results**
- Summary line: ticker · TF · bars · signals (per type) · trades · "thresholds in sweep: n" · "long only" · the **position-dependent** badge.
- Warnings box (amber), then the Backtest's own chart (price with trades and next-bar lines, individual trade PnL, cumulative PnL) and tabs (Summary, Performance, Trades and, for US tickers, [Intervals](backtest.md#intervals-tab) — see [backtest.md](backtest.md)), the [Yield intervals](backtest.md#yield-intervals-on-the-chart) row for US tickers, plus a **Rules** tab.
- Above the chart, the indicator picker (**Show indicators**) lists the strategy's rule values per rule: each value a condition compared, drawn on the price chart or in its own pane, and hovering a bar shows the **Rule checklist:** of every rule and condition. See [Rule values and the rule checklist](backtest.md#rule-values-and-the-rule-checklist-constructed-strategies).
- *Channels on the chart* work as on the Backtest when your rules read a channel (a channel condition, a **Channel line** or a **Channel width**). Click any candle: the chart draws the channel your conditions read on that bar, and the panel under the chart shows its prices and the rule checklist. The row above the chart has the same **Trade channels** and **Channels** checkboxes (both off at first), the views **A · as seen today** / **B · as the strategy saw them** and **Open in Indicators Chart**. See [Why did it trade, or not? Click a bar](backtest.md#why-did-it-trade-or-not-click-a-bar) and [Chart](backtest.md#41-chart).
  - The channels are those of the rules and numbers you previewed, also for a draft you have not saved. If you change a rule afterwards, they stay as they were until you press **Preview** again.
  - **Trade channels** and **Channels** stay ticked for the next previews until you close the editor.
- **Show on the chart**: "the strategy's signals (one per bar)" or "R2 Sell: every bar it fired". This only changes the strip under the price chart (what the strategy emits per bar; Block long entry shows only there), never the trades or PnL.
- **Rules** tab: per rule **Fired**, **Not met**, **Not evaluated** ("n of m bars (x %)") with the reasons of not-evaluated bars, the **state rule** chip, rule warnings, and the Levels legend. A "⚠ n" chip on the tab counts rules with warnings.
- After a preview each saved rule card shows "Last preview: fired n of m bars".
- If you change rules or settings afterwards: "The rules changed after this preview — run it again." (or "The settings changed …").
- An unsaved draft is labelled "Name (unsaved)".

**No trades** messages:
- "No trades: this strategy has no LongOpen or ShortOpen rule, so alone it never opens a position. Its effect shows only together with an entry strategy (Backtest)." — typical for an exit-only or block-only strategy.
- "No trades: R1 LongOpen never fired in this range."
- "No trades in this range: the entry rules fired but no position was opened (see the strip and the Rules tab)."

A position-dependent strategy is previewed alone (solo): "This preview runs the strategy alone. In a saved case the position is shared with other strategies, so rules that read your open long may fire differently."

---

<a id="not-evaluated"></a>
## Not evaluated reasons

A condition is **not evaluated** on a bar when its value cannot be computed; the rule is then silent (no signal), and a Sell rule does not exit on that bar. **Not met** means the value exists and the condition is false.

| Shown as | Meaning | What to do |
|---|---|---|
| not enough history | Indicator warm-up (Length bars of its timeframe). | Start earlier or use a shorter length. |
| indicator value missing | No stored value (e.g. SMA not stored for that bar) or not computed yet. | Use a stored SMA length / top up the SMA tail. |
| data gap (in the checklist "a gap in the price data") | A bar back (−k) goes across a missing bar of the market calendar, or an incomplete week. Also a channel, **Channel line** or **Channel width** of a longer timeframe on an Hour or 5 Min run, when a trading day is missing between its last stored bar and the bar being decided: an old channel is not used in place of the missing one. | Check the data in [watchlist-and-data.md](watchlist-and-data.md). |
| stored WEEK differs from the DAY aggregate | The stored week bar does not match the days. | Data issue; refill. |
| zero range | The formula divides by 0 (high = low, flat closes, flat returns, SMA or ATR = 0), or an average volume is 0. | For a ticker without volume remove the volume condition. |
| US 2Y yield not loaded for a day it needs (on the chart with the date: "… not loaded for 2026-12-23") | A daily value that should exist is not stored. It is often the value of an earlier day, not of the bar's own day. | Press **Load rates** in the amber box, then run again. See [US 2Y yield](#us-2y-yield). |
| benchmark bar missing | Correlation: the benchmark has no bar on that date. | Update the benchmark's data. |
| warming up | Levels: one of the first 60 bars of the run. | Start the run earlier (**Start Date**, in the preview **From**). |
| no level zone of that strength | No zone qualifies for a Levels value. | Lower the strength. |
| not a confirmation bar (no setup line) | Setup stop / zone line exist only on confirmation bars. | Read them with Value at last event / Value at entry. |
| empty window since the anchor event / the entry | Highest / Lowest since has no bars yet. | Normal right after the event / entry. |
| X has no value on the anchor bar / on the entry bar | Value at last event / at entry could not read X there. | Check X's warm-up. |

Fail reasons (counted as **Not met**): "no current (confirmed, visible) channel", "no visible parent (level 1)" / "grandparent (level 2)", "the anchor event never passed yet", "not in a long (position operands read only a LONG)".

---

<a id="next-bar"></a>
## Next-bar estimates

The Preview and Backtest chart can show the prices of the next bar's close at which the strategy would buy or sell (what the lines, quality badges such as **≈ solved from SMA**, **conditional** and **partial** mean, and how to act on them, is described once in [watchlist-and-data.md](watchlist-and-data.md#28-next-bar-the-trigger-prices)). For a constructed rule an estimate exists when every condition compares the close at Bars back 0, an SMA of the run timeframe at 0, numbers, or any run-timeframe value at Bars back −1 or earlier (already known). Position operands: Value at entry and Highest / Lowest since entry with Skip last bars ≥ 1 give exact lines. **Lowest / Highest of N bars** gives an exact price when its window ends before the current bar on the strategy's own timeframe (**Bars back** −1 or earlier) or inside **Value at entry**; with Bars back 0 or another timeframe the rule is not estimated. A [margin](#margin) with **Bars back** −1 keeps the price exact, because that ATR is already known; with Bars back 0 the rule is not estimated.

Otherwise the rule is **not estimated**, with the reason prefixed by the rule, for example:
- "Rule R2: Levels conditions and sequence bricks have no next-bar price yet"
- "Rule R3: channel conditions have no next-bar price yet"
- the channel line of the next bar is not estimated yet (a Channel line at **Bars back** 0)
- the channel width of the next bar is not estimated yet (a Channel width at **Bars back** 0, also in a margin or **k × indicator**)
- "Kairi 20 does not move in a straight line with the next close" (every rule with Kairi; also RSI, ATR, etc. at Bars back 0)
- "… does not depend on the next close (another timeframe)" (a fixed Week value on a Day run)
- "it fires only inside a band of the next close (between two prices), which is not estimated yet"
- "the last bar is cut at the end date" (the run ends inside a week / month)

When one strategy of a combination is not estimated, the combined estimate is marked partial: "Name v1: not estimated — Rule R2: …; it may also veto or remove part of this region".

---

<a id="errors"></a>
## Errors and warnings

**Client checks (shown after Save or Preview)**: "Name is required", "Add at least one rule", "A rule needs at least one condition", "At most 20 rules", "Set Min, Max or both" (channel), "Coverage, % of bars inside must be above 50 and at most 100", "Min channel length, bars must be a whole number from 2 to 1000" (settings of a **Channel detector** block, which opens by itself), "tolerance must be between −50 and 50 % (exclusive)", "the margin's multiple must be a number from 0 to 50", "Channel line: Position must be a number from −10 to 10", "A margin is a distance in price. It fits a comparison of prices.", "Volume compares only with a multiple of an average volume. Pick Average of N bars of Volume.", "ATR % compares only with a multiple of ATR % or of its average. Pick Average of N bars of ATR %.", "Min must be ≤ max", "Step must be > 0", "A length axis takes whole numbers (value, min, step)", "$X is defined twice", "$X is not used by any threshold: link it or remove it", "The defaults violate it: …", "Values "From my open long" read a long position: a Cover short rule with them can only cancel this bar's long signals. Use Sell to leave the long." A message about a part of a condition starts with that part: "Right value, event, Max bars in zone after touch must be a whole number from 1 to 500".

**Server errors** show a plain message that names the place, the problem and the fix, for example: "Rule R1, condition 1, left value, timeframe: “Run TF” exists only in strategies. Pick Day or Week." The rule or condition it names is outlined in red, and a Levels or channel block it names opens with the field highlighted. A grey hint may follow with extra advice, e.g.:
- unit mismatch → compare values of one unit; for ATR use ATR % for a % threshold; a Channel width in price compares with ATR, another Channel width or a number, and for a % threshold set **In** to % of price; Levels distances compare only with distances or numbers; a yield compares only with its own SMA or a number, a yield slope with another yield slope or a number;
- axis constraint violated → "These axis values break the constraint $A ≤ $B …: narrow their Min / Max";
- channel min above max on a grid point → narrow the axes or add a constraint ($BuyLow < $BuyHigh);
- SMA not stored → narrow the length axis to stored lengths or calculate that SMA first;
- a linked threshold invalid on a grid point → narrow the axis range or change the link.

The same hints appear under a failed Backtest or Optimize of a constructed strategy.

**Warnings (amber, never block):**
- state rule (Buy / Short fires on > 20 % of bars; Sell likewise) — see [Rules](#rules);
- "R1 (LongClose) is not evaluated on n of m bars: on those bars it does not exit.";
- a margin above 0.5 ATR outside a channel line: such a margin is met almost only on a bar that jumps that far at once, see [Channel line](#channel-line);
- a Channel width compared with a multiple of ATR not above **Confirm width** on the same timeframe: a channel is confirmed only when it is at least that wide, so such a comparison is true (or, with "is below", false) on almost every bar, see [Channel width](#channel-width);
- "The current week is not finished: its volume is only the part traded so far. Use Bars back −1 to compare finished weeks." (an average volume of a longer timeframe at **Bars back** 0; a screener filter shows it too), see [Average of N bars](#average-of-n-bars);
- channel block without an "exists = 0" rule (a channel condition, a Channel line or a Channel width in a **Block long entry** rule); Levels take-profit mismatch; position operand in a Buy / Block rule; position operand warm-up;
- a rule that had no data: "“Name” v1, rule R2 (Sell) cannot be checked on any of the 761 bars of the open long: SBER_MOEX has not enough 5 Min data for ATR 14. The stop never sells.", see [A rule that had no data](#rule-without-data);
- "The chart shows the zones of the first Levels set of … only";
- "Rule R1 (Buy), condition 1: the close can never be above the highest high of the last 20 bars, because that window includes the current bar. Set Bars back to −1 to compare with the bars before it." (a price **is above** Highest of N bars, or **is below** Lowest of N bars, at **Bars back** 0 where it can never happen: on the same timeframe; across timeframes only a **Day** price against a **Week** Highest of highs or Lowest of lows. "is at or above" / "is at or below" never warn. A screener filter shows the same warning on saving);
- "The default sweep has a point with … The backend will refuse Optimize with these ranges before the run." (channel bounds on the grid).

<a id="rule-without-data"></a>
### A rule that had no data

**What it means.** One condition of the rule had no value on *any* bar it was asked on, because prices are missing or there is not enough history. The rule stayed silent for the whole run, so the result is that of a strategy *without* this rule. For a **Sell (close long)** rule this is serious: the stop you see in the rules did not exist in the test. The warning appears above the chart after a Backtest, for the best result of an Optimize, and in the preview, at most once per rule. It never stops the run.

**How to read it.** The warning names the rule, the bars and the data that are missing:
- "any of the 761 bars of the run", or "of the open long" for a rule that reads your open long and is asked only while you hold;
- "not enough 5 Min data for ATR 14", "not enough Day data for its channel", "SPY has no Day data on these bars" (the benchmark of a correlation);
- "its levels are still warming up": the whole run, or the whole open long, lies in the first 60 bars of the run;
- it ends with what does not happen: "The rule never buys.", "The stop never sells."

A **Trailing ATR stop** is also named when its ATR is missing on only a part of the bars: "… cannot be checked on 7 of 211 bars of the open long, from 2026-05-11 to 2026-05-19: … The stop does not sell on these bars."

**What to do**
- Download the prices of the timeframe the warning names (**Downloader**), then run again; or
- choose another timeframe in the condition, one the ticker has data for (for a stop: **ATR timeframe**); or
- start the run later, where the data begin, or use a shorter length;
- for levels that are still warming up, start the run earlier.

A rule that was simply never true (no such level, no such event, no channel) gives no warning: that is the market, not missing data.

---

<a id="run-in-backtest"></a>
## Running it in the Backtest

1. **Save** the strategy (an unsaved draft can only be previewed).
2. Open the **Backtest** tab, **Add a strategy…** → group **Constructed strategies** → your strategy (listed with its current version).
3. Its parameters appear grouped by rule: thresholds (`2 · tolerance %` under "Rule R1 · Buy") and axes (`$Gap`, with your Description as tooltip). In **Optimize** give a parameter a range to sweep it; axes start with their default grid.
4. The Summary tab shows **Constructed strategies**: "Thresholds in sweep: K · trades: T · T/K = x" and a warning below 10 trades per swept threshold ("the best values are likely fitted to noise"), plus the attempt counter.

Everything about running, combining, optimizing, saving cases and watching is in [backtest.md](backtest.md); using a strategy as a screener condition is in [screener.md](screener.md).

---

<a id="faq"></a>
## FAQ

**Why does my strategy make 0 trades in the preview?**
Read the grey "No trades" box: a strategy without a Buy or Open short rule never opens a position alone; or the entry rule never fired in this range (check the Rules tab: Not met / Not evaluated); or the entry fired but was blocked by an exit / block rule on the same bar (exits and blocks win). Also check the From date covers the warm-up of long indicators and Levels.

**Why is "Cover short" greyed out in the signal type menu?**
The rule reads your open long ("From my open long"). Such values have no meaning while covering a short. Use **Sell (close long)** for an exit from the long.

**Why does my strategy not run on Hour (or Month)?**
Press **Why not …?** next to **Runs on …**: every reason names the rule, the condition and what to change. Common reasons: a longer period inside a value of your open long or since an event that is still forming (set **Bars back** −1), Correlation on **Run TF** (Day, Week and Month), or a value of a fixed timeframe shorter than the run.

**My new strategy does not run on Week or Month — why?**
A new rule's default comparison uses the fixed **Day** timeframe, and a strategy cannot read a shorter timeframe than its own. Switch the operands to **Run TF** to let it run on any timeframe.

**Why is ATR (or RSI, …) disabled in the Source menu?**
You are on the right side and its unit differs from the left side's (ATR compares only with ATR or a number). Hover the item to see the reason.

**What is the difference between a threshold and an axis?**
A threshold is one number in one condition and is its own parameter (`R1.C1.tolerancePct`). An axis (`$Gap`) is one parameter shared by several thresholds (optionally with sign or as a sum), with its own default sweep range. Optimize sweeps axes and unlinked thresholds; structure (rules, operators, timeframes) is never optimized.

**Should I use Link or Copy when importing a screener filter?**
Link if you want the rule to stay identical to the filter and be told when the filter changes (you update with one click; thresholds are not optimized). Copy if you want to edit or optimize the conditions. Filters with touch counts, a channel yield limit or a strategy condition can only be copied.

**The linked filter shows "filter deleted" — is my strategy broken?**
No. The rule keeps its stored copy of the conditions and runs as before. To change them, use ⋯ → **Turn into editable conditions**.

**I edited the strategy; will my saved cases and watches change?**
No. They pin the version they were made with. Saving changed rules creates a new version; the Backtest offers "vN available — update" when you want to move a configuration to it.

**Why did "Save" say "still v3"?**
You changed only the name or description; versions change only when the rules, axes, links or constraints change.

**What does "state rule" mean in the preview?**
The rule is true on more than 20 % of the bars (a state, not an event). With other strategies a state Buy re-enters right after their exits. For an entry on a cross add a condition on the previous bar (Bars back −1); to forbid entries use **Block long entry**.

**Why is a Week value "provisional"?**
On a run shorter than a week, a Week value at Bars back 0 is the week so far, built from the bars up to the current one. It changes until the week ends. Use Bars back −1 for the last complete week. The same holds for an Hour, Day or Month value on a shorter run.

**Why does my Block long entry rule with a channel condition still allow entries?**
When there is no channel, the channel condition fails, so the block does not fire. Add a rule "Channel exists between 0 and 0 → Block long entry" with the same channel settings.

**Why does the preview differ from the Backtest with several strategies?**
The preview runs this strategy alone. A position-dependent strategy reads the combined position in a Backtest (including trades opened by other strategies), and with several strategies the signals are merged per bar (exits beat entries). See [backtest.md](backtest.md).

**Why does my stop "close below Value at entry(close) −5 %" measure from the wrong price on a watch?**
On a seeded watch ("I already hold it") the entry is the seed bar; Value at entry(close) is that bar's close, not the price you paid.

**Why is my entry rule with "Lowest since event (Setup stop …)" never firing?**
Setup stop exists only on confirmation bars, so the window after the event has no values. Read it with **Value at last event** instead.

**Why is Unpack disabled?**
The strategy already has 20 rules, the most allowed.

**Unpack says the parameters exceed 16 — what can I do?**
Keep **Turn fixed parameters into plain numbers** ticked, choose a source with fewer parameters, or remove / fix axes in your strategy first. The error shows "Parameters a + b = c of 16 · n over".

**Can I delete a strategy that cases use?**
Yes, after **Delete anyway**: those cases then load with a warning and do not run, watches become BROKEN, and screener filters keep running the pinned version but can no longer open the Backtest.

**Why does a row in the list say I can only delete it?**
It was saved by a newer version of the application; this server cannot read it, so it can't be opened or run here.
