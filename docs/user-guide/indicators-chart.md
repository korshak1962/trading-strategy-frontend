# Indicators Chart

The **Indicators Chart** tab is a price chart workspace for one ticker, one timeframe and one date range. On top of the candles you can draw any number of indicators (SMA, RSI, ATR, Kairi, correlation with a benchmark and others), the nested price channels, the support / resistance level zones and a volume profile. Use it to look at a ticker before building or checking a strategy, to see the indicator values a strategy would read on a given bar, and to judge channels and levels by eye.

The tab is the second tab in the header (**Indicators Chart**). Its address in the browser starts with `#/channels` (the tab was called "Channel Explorer" before; old links still work).

Related sections: strategies and trades are in [backtest.md](backtest.md), building rules from these indicators is in [constructor.md](constructor.md), the universe screener (which can open this tab for a ticker) is in [screener.md](screener.md), price downloads and stored SMA lengths are in [watchlist-and-data.md](watchlist-and-data.md), terms are in [glossary.md](glossary.md).

---

## 1. Loading a chart (the form)

**Purpose.** Choose what to draw: the ticker, the period and the candle timeframe.

**How to**
1. Type a ticker in **Ticker** (it is turned to upper case; the drop-down suggests the tickers that have data). MOEX tickers end in `_MOEX`, e.g. `SBER_MOEX`.
2. Set **From** and **To**.
3. Click one of the **Timeframe** buttons: **5 Min**, **Hour**, **Day**, **Week**, **Month**.
4. Click **Load** (it shows **Loading…** while the prices are fetched).
5. Add indicators with **+ Add indicator** (section 3). Indicators you added earlier are already there: the set is remembered (section 4).

Before the first load the tab shows: "Enter a ticker, a date range and a timeframe, then click **Load**. Add indicators, channels or levels with **+ Add indicator**."

**Fields**

| Label | Meaning | Default / range | Effect |
|---|---|---|---|
| **Ticker** | The instrument. | `SPY` | Required. Any ticker with stored prices. |
| **From** | First date of the chart. | Two years before **To** | Only the bars from this date are drawn. Indicators still use the history before **From** for their warm-up (section 3.4). |
| **To** | Last date of the chart. | Today, in the exchange's calendar (New York for the default ticker) | The last bar drawn. The level zone map is computed as of this date (section 6). |
| **Timeframe** | Candle size. | **Day** | One candle = 5 minutes, 1 hour, 1 day, 1 week or 1 month. |

**Behavior**
- Nothing is reloaded until you click **Load**: changing the ticker, dates or timeframe in the form alone does not change the chart.
- After a load a summary line appears above the chart, for example: **SPY · Day · 503 bars · 2024-12-06 → last bar 2026-12-04**. If the database holds newer bars than your **To** date, it adds **· last stored bar …**. It always ends with **· times in New York exchange time** (or **MSK exchange time** for MOEX tickers), on every timeframe. All bar times on this tab are exchange local time, never your computer's time zone.
- **Week / Month with a To in the middle of a period**: the last week (month) bar is built only from the days up to **To** and is drawn as an open (hollow) candle. Its indicator values are provisional (see section 2.5).
- The open (still forming) last bar: when the market is open, or the last week / month is not finished, the last candle is drawn hollow and the end of every indicator line on it is dashed: its values will still change.

**Statuses, warnings and errors**
- **Loading prices…** — the candles are being fetched.
- **Error: …** (red banner) — the prices could not be loaded (for example the backend is not reachable). Check the ticker and try again.
- An empty chart area — there are no bars for this ticker and timeframe in the range. Download the data first (see [watchlist-and-data.md](watchlist-and-data.md#32-download-prices-manual-download)) or widen the range.
- **Indicator registry unavailable: …** (red banner) — the list of indicators could not be loaded; **+ Add indicator** stays disabled with the hover text "Loading the indicator registry…". The candles still work. Reload the page when the backend is back.

---

## 2. The chart

The chart is a TradingView-style candle chart (lightweight-charts) that follows the app's light / dark theme.

### 2.1 Toolbar (top left of the chart)

| Button | What it does |
|---|---|
| **⛶** | Full screen. In full screen it becomes **✕** (**Exit full screen (Esc)**). The first **Esc** leaves full screen. |
| **Log** | Logarithmic price scale when highlighted (the default), linear when not. Your choice is remembered in this browser. On a log scale the channels are straight lines. |
| **Fit** | Shows the whole loaded period (with room for the depth labels when channels are drawn) and returns the price axis to automatic. Same as **Esc** or a double-click on the price axis. |
| **Hierarchy Off / Up / Down** | Only when channels are drawn: tints the parent channels (**Up**) or child channels (**Down**) of the selected channel in violet; **Off** = no tint. Default **Up**. |

### 2.2 Mouse and keyboard

- **Drag** the chart left / right to scroll in time; the mouse wheel over the plot zooms in time.
- **Wheel over the price axis** (right edge) zooms the price axis around the price under the cursor. A mostly vertical drag of the plot moves the price axis up / down. After that the price axis stays manual (it no longer fits the candles automatically) until **Fit**, **Esc**, a double-click on the price axis, a new load or a **Log** switch.
- **Range slider** under the chart: a small overview of the whole period; drag its handles or its window to choose the visible period.
- **Bottom border of a pane** (the line with a small grip, also under the lowest pane): drag it to change the height of the pane above it, double-click it for the default height (section 2.6).
- **Esc** (when the focus is not in an input field): first clears a selected level zone, otherwise works as **Fit**. In full screen the first **Esc** leaves full screen.
- **Delete / Backspace**: removes the selected channel from the chart (section 5.5).

A hint line under the chart repeats the controls that apply to what is drawn right now.

### 2.3 Tooltip

Hovering over a bar shows a tooltip with:
- the bar's date (with weekday) and, on **Hour** / **5 Min**, the time and the exchange zone (**NY** or **MSK**);
- **O H L C** (open, high, low, close);
- **Change:** the close-to-close change from the previous bar in %, or "– (first bar)";
- one row per drawn indicator: its label (e.g. **SMA(50)**), its value on that bar and, if there is no value, why (section 3.6);
- when channels are drawn, a **Channel <TF> (selected / drawn)** block with the **Upper** and **Lower** line values and the close's **Position** in the channel (0 = lower line, 1 = upper line) on that bar;
- **Level zone** rows for the zones under the cursor's price (section 6.3);
- a **Volume profile** row when the cursor is over the profile (section 7);
- the side of the yield while **Yield intervals** is on (section 8);
- **Off session** on bars outside the strategy run session (section 2.4).

With more than 40 visible indicator lines a notice says "N lines are drawn: the hover tooltip gets heavy above about 40. Hide the ones you do not need." It is a warning, not a limit.

### 2.4 Session shading (Hour and 5 Min)

On **Hour** and **5 Min** charts, bars outside the strategy run session are shaded in every pane and their candles are muted. The run session is the main trading session of the ticker's market. A bar belongs to it when any part of the bar falls into the session (a bar's time stamp is its start):

| Market | Session (exchange time) | Hour bars in the session | 5 Min bars in the session |
|---|---|---|---|
| US | 09:30–16:00 New York | 7 a day: stamped 09:30 … 15:30, or 09:00 … 15:00 on older days whose hours start at :00 | 78 a day: 09:30 … 15:55 |
| MOEX | 10:00–18:50 Moscow | 9 a day: 10:00 … 18:00 | 106 a day: 10:00 … 18:45 |

The opening bar is in the session on both markets, also the older US 09:00 bar, because it holds the first half hour of trading. A shortened trading day has no special rule: the bars that exist are used. Example: on SBER_MOEX Hour the morning bars before 10:00 and the evening bars from 19:00 on are shaded; on SPY Hour usually nothing is.

Meaning: strategies make no decisions on a shaded bar (no entry, no exit is decided there). The bar is still stored and still counts in indicator windows (an Hour SMA or ATR is computed over all hours). The tooltip shows **Off session** with "outside the strategy run session (10:00-18:50 Moscow) — no strategy decision on this bar", and the hint under the chart gives the count, e.g. "shaded bars (120 of 240, 50 %) are outside the strategy run session (10:00-18:50 Moscow): no strategy decision on them". On **Day**, **Week** and **Month** nothing is shaded.

*What changed.* Before, one rule served both markets: bars stamped after 09:30 and up to 16:00. Now Hour and 5-minute strategies also decide on the opening bar of a US day, and on MOEX they decide until the end of the main session (the last Hour bar is 18:00, before it was 16:00). So an Hour or 5-minute backtest can give other trades and another P&L than the same backtest did before; run it again before you compare it with a new one. Day, Week and Month results do not change.

### 2.5 Hollow candles and dashed line ends

- A **hollow candle** is a bar that is not closed yet (today's bar during the session, the current week or month, or a week / month cut at your **To** date).
- A **dashed end of an indicator line** is a provisional value computed on that open bar: "provisional — bar not closed, value will change" in the tooltip.

### 2.6 Panes

Each indicator goes to a pane that fits its scale:

| Pane | Indicators |
|---|---|
| Price pane (on the candles) | SMA, Lowest, Highest |
| 0 to 1 | IBS, Efficiency ratio (shared pane) |
| 0 to 100 | RSI |
| −1 to 1 | Corr |
| Own pane each, auto-scaled | SMA tilt, ATR, ATR %, Kairi (one pane per Kairi form), Standard deviation, Average (one pane for Volume, one for ATR %) |
| US rates, % | US 2Y yield, US 2Y yield SMA, US Fed rate (shared pane) |
| Russia rates, % | Russia 2Y yield, Bank of Russia key rate (shared pane) |
| US 2Y yield slope, pp per day | US 2Y yield slope |

Bounded panes (0–1, 0–100, −1–1) keep their fixed range. Kairi panes draw a neutral line (0 for % and ATR forms, 1 for close / SMA); so does the US 2Y yield slope (0). The panes of interest rates are always the lowest ones, in the order of the table, and have their name in the corner. US and Russian rates have a pane each: on one scale the small moves of the US yield could not be seen.

**Pane heights.** Every pane has its own height, and the chart is as tall as all its panes together.

- *Change it:* point at the bottom border of a pane (the cursor changes, the line turns blue) and drag it down or up. Only that pane changes; the others keep their height, the chart grows or shrinks and the page scrolls. This works for the price pane and for the lowest pane too.
- *As tall as you like.* Keep the mouse at the bottom edge of the window: the page scrolls by itself and the pane goes on growing. The smallest height is 30 px.
- *Default height:* double-click the border.
- *Keyboard:* go to a border with **Tab**, then the **↑** / **↓** keys (with **Shift**: bigger steps); **Enter** = default height.
- The visible period, a manual zoom of the price axis and the selected channel stay as they are.
- Heights are remembered in this browser for each kind of pane: they stay when you add or remove other indicators, load another ticker or reload the page. An indicator you remove and add again gets its height back.
- *Full screen* shows the same proportions fitted to the screen. There a border moves space between the two panes next to it; this does not change the remembered heights.

---

## 3. Indicators

### 3.1 Adding an indicator

**How to**
1. Click **+ Add indicator**. The menu lists every indicator, then the interest rates under the headings **Rates** and **Rates (information only)**, then four overlays: **Channels**, **Levels**, **Volume profile**, **Yield intervals**.
2. Each indicator row shows its unit on the right (price, percent, ratio, price range, % a year…). A greyed-out row shows why it cannot be added: "not supported on Hour yet" (the timeframe of the chart) or "no benchmark for this market". Hover a row for its description.
3. Pick one. The **Add <name>** dialog opens with the default parameters. An interest rate without parameters is added at once; change its colour with **✎** on its chip.
4. Change the parameters and the **Colour**, click **OK** (or **Cancel** / **Esc** / a click outside the dialog to cancel).

You can add the same indicator several times with different parameters (e.g. SMA(20), SMA(50), SMA(200)). **Channels**, **Levels**, **Volume profile** and **Yield intervals** can be added once each; when already on the chart their row says **added** and is disabled. **Yield intervals** has nothing to set, so it is added at once, without a dialog.

### 3.2 The parameter dialog

- Each parameter has a label (e.g. **SMA length in bars**), an input and a hint with its range, e.g. "2 – 100, whole number".
- A wrong value shows an error under the field and disables **OK**: "n is required", "n must be a number", "n must be a whole number", "n must be at least 2", "n must be at most 100".
- **Stored lengths only** (SMA, SMA tilt): the length is a drop-down of the SMA lengths stored for this ticker and timeframe, e.g. "Stored lengths only: 20, 50, 200". A length that is stored but out of date is marked "(stale: stored to 2026-11-20)". A length that is not stored at all is marked "(not stored)" and gives the error "SMA(30) is not stored for SPY Day. Stored: …".
- **Warm-up: …** says how many bars the indicator needs before its first value (section 3.4).
- **Colour**: eight palette colours (they follow the light / dark theme) or **Custom colour**. A new indicator gets the first palette colour not yet used.

### 3.3 The indicators and their formulas

All indicators are computed on the bars of the chart's timeframe, the same way a strategy computes them (a value on bar t uses only bars up to t: no look-ahead). "n" is the length parameter.

| Menu name | What it shows | Parameter (default, range) | Timeframes | Warm-up |
|---|---|---|---|---|
| **SMA** | Simple moving average of the close over n bars: the mean of the last n closes. Drawn on the price pane. Only stored lengths (see [watchlist-and-data.md](watchlist-and-data.md)). | SMA length in bars (50; 5–200, step 5, stored lengths only) | 5 Min, Hour, Day, Week, Month | n − 1 bars |
| **SMA tilt** | Slope of the SMA over its last 5 values, in % of the SMA per bar: the least-squares slope of the 5 values divided by their average × 100. Positive = SMA rising. | SMA length in bars (20; 5–200, stored lengths only) | 5 Min, Hour, Day, Week, Month | n − 1 + 4 bars |
| **IBS** | Internal bar strength: (close − low) / (high − low) of the bar. 0 = closed at the low, 1 = at the high. | none | 5 Min, Hour, Day, Week, Month | none |
| **ATR** | Average true range (Wilder) over n bars, a distance in price. True range = max(high − low, |high − previous close|, |low − previous close|); Wilder smoothing from the first bar of the ticker's history. | ATR length in bars (14; 2–100) | 5 Min, Hour, Day, Week, Month | n − 1 bars from the start of history |
| **ATR %** | ATR (Wilder, n bars) in percent of the bar's close. | ATR length in bars (14; 2–100) | 5 Min, Hour, Day, Week, Month | n − 1 bars from the start of history |
| **Efficiency ratio** | Kaufman efficiency ratio of the close over n bars: |close − close n bars ago| divided by the sum of the absolute bar-to-bar close changes. 1 = a straight move, 0 = chop. | ER length in bars (10; 2–200) | 5 Min, Hour, Day, Week, Month | n bars |
| **RSI** | Relative strength index (Wilder) of the close over n bars, 0–100, smoothed from the first bar of the ticker's history. | RSI length in bars (14; 2–100) | 5 Min, Hour, Day, Week, Month | n bars from the start of history |
| **Corr** | Pearson correlation of the bar returns (close to close) of the ticker with a benchmark ETF over n common bars (bars where both have data). −1 to 1. | Correlation length in bars (60; 20–250, step 5) and the benchmark: **S&P 500 (SPY)** (default) or **Nasdaq-100 (QQQ)** | Day, Week, Month; US tickers only | n + 1 bars common with the benchmark |
| **Kairi** | Kairi relative index: the distance of the close from SMA(n) of its timeframe, in one of three forms: **% of SMA** (default): (close − SMA) / SMA × 100; **close / SMA**; **ATR(14) multiples**: (close − SMA) / ATR(14). | SMA length in bars (20; 5–250, step 5) and the form | 5 Min, Hour, Day, Week, Month | n − 1 bars (ATR form: at least 13) |
| **Lowest** | The lowest low (or close / high, **Price**) of the last n bars, the window ending at the drawn bar and including it. Drawn on the price pane. With **Highest** it forms the Donchian channel. | Number of bars in the window (10; 1–250) and the price: **Low** (default), **High**, **Close** | 5 Min, Hour, Day, Week, Month | n − 1 bars |
| **Highest** | The highest high (or close / low) of the last n bars, as **Lowest**. | Number of bars in the window (10; 1–250) and the price: **High** (default), **Low**, **Close** | 5 Min, Hour, Day, Week, Month | n − 1 bars |
| **Standard deviation** | How widely the closes of the last n bars are spread around their average, in price units. 0 when the price did not change. | Length in bars (20; 2–250) | 5 Min, Hour, Day, Week, Month | n − 1 bars |
| **Average** | The average of the volume or of ATR % (length 14) over the last n bars, the drawn bar included. | Length in bars (20; 2–250) and **Source of the average**: **Volume** (default) or **ATR %** | 5 Min, Hour, Day, Week, Month | n − 1 bars (ATR %: 13 more) |

Notes:
- **Corr** runs on **Day**, **Week** and **Month** only; on Hour and 5 Min it is greyed out ("not supported on Hour yet"). Every other indicator runs on all timeframes.
- **Corr** on a MOEX ticker is unavailable: "Corr needs a benchmark of the MOEX market; there is none yet". If you saved a Corr chip and then load a MOEX ticker, the chip shows that reason and draws nothing.
- **Kairi** does not need a stored SMA (it computes the mean itself); **SMA** and **SMA tilt** do.
- **Lowest** / **Highest** at a bar include that bar, so the close never breaks the line of its own bar. A breakout (as a strategy with **Bars back** −1 sees it) is a close above the **Highest** line of the *previous* bar.
- RSI and ATR start their smoothing at the first bar of the ticker's whole history, so their values on your chart do not depend on **From**.
- A chip label shows the parameters: **SMA(50)**, **Corr(60, QQQ)**, **Kairi(20)** (the default % form is not written), **Kairi(20, ATR)**, **Highest(20, CLOSE)** (the default price is not written: **Lowest(10)**). A length in days says so: **US 2Y yield slope (100 days)**.

<a id="us-2y-yield"></a>
**US 2Y yield on the chart.** The menu group **Rates** draws the yield of 2-year US Treasury notes, on every timeframe:

| Menu name | What it shows | Parameter (default, range) | Unit | Warm-up |
|---|---|---|---|---|
| **US 2Y yield** | The yield itself, two decimals. | none | % a year | 1 day |
| **US 2Y yield SMA** | The average of the last n daily values, two decimals. | **Length, days** (20; 5–250, step 5) | % a year | n days |
| **US 2Y yield slope** | How fast that average rises or falls over its last 5 values, with its sign and four decimals: **+0.0096**. Above 0: yields are rising; below 0: falling. | **Length, days** (20; 5–250, step 5) | pp per day | n + 4 days |

- *Days, not bars.* The yield has one value a day, and the length counts these daily values on every timeframe. Switching the timeframe does not change the line, only how often it is drawn: 100 days on **Day** and 100 days on **Week** are the same average, on **Week** with one point a week. For a smoother or a faster line change the length, not the timeframe.
- *Days in weeks and months.* On **Week** and **Month** the dialog converts the number you type: "100 days ≈ 20 weeks. The same on every timeframe." (5 trading days a week, about 21 a month). It is only a help for reading; the length stays in days. On **Day** and shorter timeframes the line says "Days, not bars. The same on every timeframe."
- *The value a strategy sees.* The yield of a day is published after the close, so a bar shows the value of the day before (a week or month bar: of the day before its last session). The tooltip names the day: "4.86 % (of 2026-12-23)".
- *The same for every ticker.* The line does not depend on the ticker. It can also be drawn on a MOEX ticker, for information: its chip then says "chart only", because strategies and filters use it on US tickers only.
- *Missing value.* On a bar that needs a day which is not loaded the line has a gap, the tooltip says "US 2Y yield not loaded for 2026-12-23", and the chip shows the day with the button **Load rates** (section 3.5).
- How to use it in a rule: [US 2Y yield](constructor.md#us-2y-yield) in the Constructor.

<a id="rates-information-only"></a>
**Rates for information only.** The menu group **Rates (information only)** draws three more series, on every timeframe and for every ticker, US or MOEX. They have no parameters. "For information. Cannot be used in strategies or filters." Their chips say "info only".

| Menu name | What it shows | Line |
|---|---|---|
| **US Fed rate (upper bound)** | The upper end of the range the US central bank sets for overnight money, % a year | steps: it changes on the day the new rate takes effect |
| **Russia 2Y yield (OFZ)** | The yield of 2-year Russian government bonds, % a year | plain |
| **Bank of Russia key rate** | The main rate of the Russian central bank, % a year | steps |

- The tooltip of a central-bank rate says since when it holds: "4.25 % (since 2026-12-10)". An old date is normal: the rate has not changed since.
- *The day of a value.* The two central-bank rates count from the day they take effect. The Russia 2Y yield is published in the evening, so a bar shows the value known before that day, usually of the day before (a week or month bar: before its last session). The tooltip names the day of the value.
- *A series that is behind has no gap.* When newer values are not loaded yet, the line goes on with the last value it has, and nothing on the chart warns you: look at the date in the tooltip, or at **Status** in [Rates](watchlist-and-data.md#36-rates). The US 2Y yield is different: it has a gap (see above).
- Before the first stored value nothing is drawn; the tooltip says "the first value is of <date>".
- While the history of the Russia 2Y yield is still being loaded its chip says "history loads: back to <date> so far", and the line is drawn for what is there.
- The two Russian series are not in the menu while **Load Russian rates** is off, see [Rates](watchlist-and-data.md#36-rates). A chip you saved before stays, greyed: "Russian rates are switched off in the Downloader". After you change the switch, the menu and the chart follow the next time you open this tab or the menu; no page reload is needed.

### 3.4 Warm-up and the From date

An indicator needs some bars before it can give its first value. The history before **From** is used for that, so normally the lines start at the first bar of the chart. Only when the ticker's history itself is too short (a recent listing, or a long length on Week / Month) do the first bars have no value; the tooltip then says e.g. **warm-up, needs 49 bars of its timeframe**.

### 3.5 Indicator chips

Every item on the chart has a chip in the toolbar next to **+ Add indicator**: colour swatch, label, and buttons:
- **✎** — edit the parameters (same dialog, titled **Edit <name>**); not on **Yield intervals**, which has none;
- **●** / **◌** — hide / show (a hidden item stays in the set, greyed);
- **×** — remove.

Chip states:

| State | Looks like | Meaning / what to do |
|---|---|---|
| loading | "loading…" | The values are being fetched. |
| error | red "✕ <message>" | The values could not be computed, e.g. the SMA length is not stored for this ticker / timeframe, or the backend refused the request. Pick a stored length, or download / calculate the data. Hover for the full text. |
| stale | "⚠ stale: stored to <date>, prices to <date>" | The stored SMA ends before the prices. The line stops at the last stored value. A **Calculate tail** button may appear on the chip (section 3.7). If the tail cannot be calculated here the reason follows the dash. |
| inactive | grey message | The indicator does not run on this chart: "not supported on Hour yet", a benchmark of another market ("QQQ is a US benchmark; SBER_MOEX trades on MOEX"), etc. Change the timeframe or remove it. |
| rate not loaded | "✕ not loaded yet", "⚠ last value <date>" or "⚠ not loaded for <date> and 1 more day", with **Load rates** | A daily value of an interest rate is missing. **Load rates** loads it and draws the line again; if that fails, the reason appears under the chips with **Try again**. |
| remark | grey "info only", "chart only", "from <date>" | Not a problem: the series is for information, is drawn on a ticker of another market, or starts later than the chart. |

### 3.6 Why a bar has no value (tooltip)

| Tooltip text | Meaning |
|---|---|
| **warm-up, needs …** | Not enough earlier bars yet (section 3.4). |
| **flat returns (no variance in the window)** | Corr: the ticker's or the benchmark's returns were all equal over the window. |
| **SMA or ATR is zero** | Kairi: cannot divide by zero. |
| **the average is zero (no volume)** | Average: the ticker has no volume, for example an index. |
| **zero range (high = low)** | IBS on a bar with high = low. |
| **benchmark has no bar on this date** | Corr: the benchmark has no bar on that date. |
| **not computed** | The value is missing in the stored data. |
| **week bars inconsistent** | The stored week bars do not match the day bars for that week; the week data needs to be downloaded again. |
| **US 2Y yield not loaded for <date>** | The yield of that day is not stored. Click **Load rates** on the chip, or see [Rates](watchlist-and-data.md#36-rates). |
| **the first value is of <date>** | An interest rate for information: its stored values start on that day. |
| **data gap** | Missing bars in the stored prices. |
| **stale: stored to <date>** | The stored SMA ends before this bar (section 3.7). |

### 3.7 Stale SMA tail ("Calculate tail")

SMA (and SMA tilt) values are read from the stored SMA data. When the stored SMA of a length ends before the prices (for example new prices were downloaded but the SMA was not recalculated), a panel appears above the chart:

> SMA(50) is stored to 2026-11-20, prices to 2026-12-04 (10 bars missing).
> Calculate the missing rows for SPY Day? They are written to the database the same way a download writes them. Until then the line stops at the last stored row and a strategy on this range is refused.

- **Calculate** (**Calculating…** while it runs) writes the missing SMA rows and redraws. All stale lengths of the panel are calculated together; the chip's **Calculate tail** does one length. The result is shown, e.g. "SMA(50): 10 rows written, stored to 2026-12-04", "SMA(50): already up to date", or "SMA(50): written to …; the open bar is not kept" (the still-open bar is not stored). **Close** hides the result.
- **Not now** hides the panel for this ticker, timeframe and length until you reload the page; the chip keeps its ⚠ warning.
- "A download is running; try again when it finishes." — data is being written by a download; click **Retry** later.
- "Calculation failed: …" — click **Retry**, or recalculate through the downloader.

This is the only action on this tab that writes data.

---

## 4. The saved indicator set

**Purpose.** You do not have to rebuild your indicator set every time.

**Behavior**
- The list of chips (indicators with their parameters, colours and hidden state, plus the Channels, Levels, Volume profile and Yield intervals overlays with their settings) is saved automatically in this browser after every change. It comes back after a reload and applies to whatever ticker you load next.
- There is one set per browser; it is not shared with other users or devices and is not stored on the server. A private window or blocked site storage keeps it only for the current page.
- When a saved indicator no longer exists in the app, it is dropped on restore with a notice: "Removed from the saved indicator set: <name> (no longer in the indicator registry)." Close it with **×**. A saved parameter that is out of the allowed range is reset to the default.
- One exception: **Confirm bars** and **Confirm width** that came from a Screener filter are not saved, only the numbers you typed. The same holds for Levels settings that came from a strategy's result, a link or an earlier chart (**Back**).
- The **Log** / linear choice is also remembered in this browser.

There are no named sets: to switch between setups, add or hide chips.

---

## 5. Channels

### 5.1 What a channel is

A channel is a pair of parallel sloped lines (upper and lower boundary) that contain most of the price action of a stretch of bars: a trend corridor. The app finds channels automatically over the loaded period. Channels are nested: a long channel (depth 0) can contain shorter channels inside it (depth 1, 2, …), each a part of the move of its parent. The same channels are used by strategies and by the Screener's channel conditions.

**Two ways of counting depth.** On this chart depth counts from the outside in: **d0** = the outermost channel, d1 a channel inside it. Channel conditions in the Screener and the Constructor count from the inside out: **Current (0)** = the current (deepest confirmed) channel, **Parent (1)** = the channel it sits in, **Grandparent (2)** = the one above that.

Colours: ascending channels are green, descending red, flat ones a neutral colour. Line width shows the channel's timeframe (5 Min and Hour thin, then Day, Week and Month each thicker), so channels of several timeframes can be told apart.

### 5.2 Adding channels

**How to**
1. **+ Add indicator** → **Channels**. The **Add Channels** dialog opens.
2. Set the options and the detection parameters below.
3. **OK**. "Detecting channels…" is shown while they are computed.

To change them later: **✎** on the **Channels** chip.

### 5.3 Channel options and parameters

| Label | Meaning | Default / range | Effect on the result |
|---|---|---|---|
| **Only the current hierarchy** | Draw only the channels the price is in now. | On | On: for each timeframe the current channel, the wider channels around it up to the widest one, and the drafts inside it that reach the last bar. Channels and drafts that have ended are not drawn, have no card and are not counted. If there is no current channel, the deepest channel that reaches the last bar takes its place. Off: every channel of the period. |
| **Also detect on (drawn on <TF> candles)** | Coarser timeframes whose channels are also drawn on your candles (e.g. on a Day chart: Week, Month). | none | Adds the weekly / monthly channels (thicker lines) over the daily candles. The chart's own timeframe is always detected. |
| **Channel Coverage (%)** | How much of the bars' highs and lows the channel must contain; the rest may stick out. | 0.95 (0.80–0.99) | Lower = narrower channels with more wicks poking outside; higher = wider channels that contain almost every bar. |
| **Min Bars** | Shortest channel. | 5 (2 and up) | Higher = fewer, longer channels and fewer nested levels; lower = more short channels. |
| **Min Width** | The narrowest channel the picture may contain. The select next to the number picks the unit: **% of price**, or **× ATR**: a multiple of ATR 14 of the channel's timeframe, measured on the channel's last bar; the newest channel is measured again on every bar until it is confirmed. A number up to **Confirm width** keeps every confirmed channel, but it is not the same picture as a width of 0: the small channels below that number that 0 would still show (mostly the deepest nested levels, and many channels with **Only the current hierarchy** off) are not drawn. To compare with a strategy, use the **Channels** layer of its [Backtest chart](backtest.md#41-chart), view **B · as the strategy saw them**. Every channel you see is at least this wide; a narrower channel is not shown and is never "the current channel". Changing the unit starts the number at 5 in % and at **Confirm width** in × ATR; **Reset to defaults** gives 5 %. A saved set keeps the unit; a set saved before opens in %. One number for all timeframes of the chart. | 5 % (1–20); × ATR from 1 (step 0.5; the slider ends at 20, the box takes more) | Higher = fewer, wider channels and a calmer current channel; lower = fine nested channels, and the current channel reacts to every swing. Example: with 10, after a short dip the current channel stays the large rising channel instead of a young 5 % channel formed during the dip. A young channel appears once it is at least Min Width wide. The very first (widest) channel of the history is always kept, even when it is narrower. |
| **Confirm bars** | How many bars a new channel must have to be confirmed, in bars of its own timeframe. | 7 (5 and up, whole number) | Rarely matters: a channel wide enough is usually much longer. |
| **Confirm width** | How wide a new channel must be to be confirmed, as a multiple of ATR 14 of the channel's timeframe. | 3 × ATR (1 and up) | Lower = channels are confirmed earlier: more, smaller and younger ones, and the current channel changes more often; higher = it waits for larger moves. |
| **Reset to defaults** | Restores the parameters above from **Channel Coverage (%)** on. | | |

**Channel Coverage (%)** and **Min Width** have a slider and a number box, **Min Bars**, **Confirm bars** and **Confirm width** a number box; hover **?** for a tooltip. The chart has no limit on how steep a channel may be: filters of the Screener do ([Detector params](screener.md#detector-params)).

**When a channel is a draft.** The line under the parameters says it: "A new channel is a dashed draft until it is at least 7 bars long and 3 ATR wide." The numbers are **Confirm bars** and **Confirm width**. When the channel is that long and wide it is *confirmed*: its lines stay as they are until the price leaves it. One pair of numbers serves all timeframes of the chart. It is not the same as **Min Bars** and **Min Width**: those set what may be drawn at all, **Confirm bars** and **Confirm width** say from when a drawn channel is final.

**Why the chart and a strategy can differ.** The chart starts with 7 bars and 3 × ATR, also for a set your browser kept from before these fields existed. Strategies and filters saved before that use 10 bars and 5 × ATR. A chart opened from a Screener filter uses the filter's numbers, for that chart only: they are not remembered. When you open the tab yourself later, it shows the last numbers you typed, or 7 and 3 × ATR if you never typed any. Numbers you type are remembered, also in a chart that was opened from a filter. The filter's other channel settings (coverage, Min Bars, Min Width) stay in your saved set. To see the channels of a strategy, press **Open in Indicators Chart** above its Backtest chart (see [section 9](#9-opening-this-tab-from-other-tabs-links-back--forward)), or use the **Channels** layer there.

**When a channel ends.** A confirmed channel ends when a close is beyond its line by more than the *exit tolerance*, 0.5 ATR (ATR of the previous bar). This number is fixed.

### 5.4 Past channels are drawn with hindsight

The chart shows the channels as they look today, with all the data up to **To**. It already "knows" how every past channel continued, so past channels look cleaner than they could have looked at the time. This is good for studying the structure, not for judging trades.

To see the channels as a strategy knew them bar by bar, run the strategy and tick **Channels** on its [Backtest chart](backtest.md#41-chart), view **B · as the strategy saw them**.

A saved set or a link from before, with the old view B, opens as the picture described here.

### 5.5 Working with channels on the chart

- **Click a channel line** (or its card below the chart) to select it. After each detection the current confirmed channel is selected automatically. The hint line shows "**Selected channel** — Width: 6.3% (2.10 ATR) · depth 1 · confirmed · current channel · age 34 bars · built 2026-10-02".
- **Yellow handle**: a selected channel that ended before the last bar has one at its right end. Drag it to extend or shrink the channel's lines (by default they are extended a little past the channel's end, up to the last candle). A channel that reaches the last bar has no handle: there is nothing to extend it over.
- **Delete / Backspace** removes the selected channel from the drawing. This is visual only: the next detection (new load or parameter change) draws it again; nothing is saved.
- **▲ / ▼ arrows** mark the bars where a close crossed a boundary of the *selected* channel (▲ upward, ▼ downward), over the drawn part of the line. Nothing selected = no arrows.
- **Dashed, faded lines** = draft (provisional) channels; **a thicker line** = the current channel.
- **Depth labels** d0, d1, … stand at the right end of the lines, in the colour of the line: d0 is the widest channel. Where lines meet, their labels share one row, e.g. "d1 d3 d5". With channels of several timeframes the label names the timeframe: "Week d0 Day d0 d1". When you scroll back in time, the labels stand where the lines leave the chart. After a detection, and after **Fit** or **Esc**, the chart leaves as much room to the right of the last bar as the labels need. With **Only the current hierarchy** off, only the current hierarchy is labelled.
- **Hierarchy** (toolbar): **Up** tints the selection's parents violet, **Down** its children.

### 5.6 Under the chart: timeframe tabs, facts and cards

**Timeframe tabs** — one tab per detected timeframe with the number of channels shown, e.g. **Day 7**, **Week 3**. Click to show / hide that timeframe's channels. The last visible one cannot be hidden.

**Facts per timeframe** — e.g. "**Day**", "Bars 2024-12-06 09:00 → 2026-12-04 09:00 (503 processed)" (the bar times are shown too), "Current channel: from 2026-09-15 09:00, age 58 bars, depth 1" (or "No current channel"), and a warning such as "needs at least 5 closed bars" when the period is too short.

**Channel cards** — one per drawn channel, in this order: the current channel chain first (its draft children, the current channel, then its parents up to the outermost), then the others (finer timeframe first, deeper first, newer first). Each card shows:
- direction **▲ Ascending** / **▼ Descending** / **→ Flat**, the timeframe, the depth (**d0** = outermost), a status badge **confirmed** or **draft**, and **current** for the channel the price is in now;
- **Score** — the quality of the fit (higher = a cleaner channel) and **Touches 4↑ 3↓** — how many times price touched the upper and the lower line;
- **Slope** in %/year (e.g. **+18.4 %/yr**, see "Slope per year" below) and **Width** in ATR and in % of price;
- start → end date and **age** in bars.

*Slope per year* — how much the channel would rise or fall in a year if it kept its slope, compounded bar after bar. A year is counted in trading bars: 252 for Day, 52 for Week, 12 for Month. For Hour and 5 Min it is 252 days times the bars of the market's session (section 2.4): 1764 Hour bars a year for US and 2268 for MOEX; 19,656 and 26,712 bars of 5 minutes. So the same slope per bar means a steeper year on MOEX Hour than on US Hour. **Min / Max Annual Yield (%)** of a Screener filter use this slope too. Before, Hour was counted as 1638 bars and 5 Min as 19,656 on both markets: Hour slopes are now somewhat steeper, on MOEX more so, and a channel near a yield limit can fall on the other side of it. Day, Week and Month slopes are the same as before.

Click a card to select / deselect the channel on the chart. When nothing is found: "No channels detected for the selected timeframe(s) in this range."

### 5.7 Channel errors

If the detection fails, the **Channels** chip turns red with the error text. Try a shorter range, other parameters, or check that the ticker has data on the extra timeframes.

---

## 6. Levels (level zones)

### 6.1 What a level zone is

A level zone is a horizontal price band where the price has repeatedly turned or reacted: support below the price, resistance above it. Each zone has a low and a high price, a **strength** (a score of how significant the zone is: the more and the stronger the reactions, the higher), and a list of **touches** (the bars where price reacted at it).

The chart shows the **zone map as of the To date**: the zones as they stand on the last closed bar up to **To**, computed over the ticker's whole history up to that bar (not only from **From**). Nothing later than that bar is used. Each zone is drawn as a band from its first touch to the right edge of the chart.

The chart builds its zones the same way as strategies on every timeframe: from the chart's own bars, on **Hour** and **5 Min** only those of the main session. Shaded morning and evening bars make no zone.

Single zones can still differ from those of a strategy:
- the chart reads the whole history up to **To**, a strategy starts at the first bar of its run;
- a strategy also counts its own retests and failed breakouts, this chart counts turns only;
- the strategy may use other [level zone settings](#level-zone-settings-on-this-chart) than this chart;
- a strategy decides on each bar with the map known before that bar, the chart shows the map as of **To**.

The exact zones of a run are on the strategy's own chart. To see its settings here, press **Open in Indicators Chart** there ([section 9](#9-opening-this-tab-from-other-tabs-links-back--forward)).

### 6.2 Adding levels and the options

**+ Add indicator** → **Levels** → **OK**. Edit with **✎** on the chip. Computing the map takes up to a few seconds (longest on **5 Min**); with zone settings that give very many zones, half a minute on **5 Min**.

| Label | Meaning | Default / range | Effect |
|---|---|---|---|
| **Minimum strength** | Hide zones weaker than this. | 0 (0 and up, any decimal) | Higher = only the strongest zones are drawn. Changing it does not recompute the map (instant). |
| **All zones (every zone of the map with strength ≥ the minimum)** | Draw every zone. | Off | On: all zones passing the minimum strength. Off: only the nearest ones (next row). |
| **Nearest zones above / below the close of the map's bar** | How many zones to draw above and below the close of the map's bar. | 2 (0–20) | Zones containing that close are always drawn, plus N above and N below. Disabled while **All zones** is on ("Ignored while "All zones" is on."). |
| **Detection variant** | Alternative experimental ways of building the zone map, for comparison on the chart. | The row marked **(used by strategies)** | Chart only. When you pick another variant: "Chart only: strategies and watches still trade the <name> map." If the list cannot be loaded: "Variants could not be loaded; the default map is used." |
| **Level zone settings** | Ten numbers that decide which zones exist. A closed line; click it to open. | "default settings" | See below. |

<a id="level-zone-settings-on-this-chart"></a>
#### Level zone settings on this chart

They are the same ten settings a strategy has, with the same limits and defaults; what each one does is in [Level zone settings](constructor.md#level-zone-settings). Use them to see how zones change before you put a number into a strategy.

- *Change them.* Open the line **Level zone settings**, type the numbers, press **OK**. The map is computed once, after **OK**, not while you type. A wrong number shows a red line, for example "Swing bars must be a whole number from 2 to 20 bars.", and **OK** is disabled.
- *An empty box* means the default. **Reset to defaults** clears them all.
- *What is changed* is on the closed line and on the chip, for example "Swing bars 4, Use week swings No". Defaults are not named.
- *They are kept* with the Levels chip in your saved set, and they are in the address of the page, so a reload or a bookmark shows the same zones. They change this chart only, never a strategy.

**Min touches works differently here.** Its box is empty at first ("any"), and zones with any number of touches are drawn, also with one. When you type a number, also 2, the default of strategies, zones with fewer touches are hidden, and the chip always names it: "Min touches 2". This chart counts turns only, while a strategy also counts its own retests and failed breakouts. So a zone can have too few touches here and still be traded by the strategy: a number in this box may hide it. Use it to thin out the picture, not to check a strategy.

The chip label shows the settings: **Levels (N 2, strength ≥ 0)**, **Levels (all, strength ≥ 3)**; a non-default variant is written first. Under the label: **map as of 2026-12-04** (the bar the map is as of).

### 6.3 Hover and select a zone

- Hover a zone: the tooltip adds a **Level zone** row with its price range (e.g. **581.20–585.90**) and "strength 6.40 · 5 touches". Zones are found by the cursor's price, not by the bar's close.
- Click a zone to select it (highlighted band). Click it again, click outside every zone, or press **Esc** to clear. A channel line under the cursor takes the click first.
- The selected zone's card appears under the chart, **Selected level zone**: map date, price range, status (**Active**), **center**, **strength**, **touches**, **first touch**, **last touch**, **distance** (from the close in ATR), **ATR** with its date, and for some variants **crossed N×** (how many times the price passed through the zone; "penalised" = how many of those lowered its strength; "last" = the latest) and **raw band** (the band before it was narrowed to the trading band). Then the touch table: **Date**, **Source** (the timeframe of the touch: the chart's own or Week. For Week the date is the week's last bar), **Side** (**From below** / **From above**: where the price came from), **Kind**, **Price**, **Bounce, ATR**. Touch kinds: **Swing** = a swing high or low at the zone; **Held as support** = former resistance that held as support after a breakout; **Rejected at resistance** = price rejected at the zone from below. More than 6 touches start collapsed; click "N touches" to open.

### 6.4 Level messages (on the chip)

| Message | Meaning / what to do |
|---|---|
| "computing the zone map as of <date>…" | Wait. With zone settings that give very many zones this can take half a minute on **5 Min**. |
| "for this view only" | The zone settings came with a strategy's result, a link or an earlier chart you went back to ([section 9](#9-opening-this-tab-from-other-tabs-links-back--forward)). Your own Levels settings are kept; **×** on the chip ends the view and brings them back. |
| "Min touches 3 of the run is not applied on this chart" | The strategy's run uses another **Min touches** than the default. This chart draws zones with fewer touches too. |
| "history from 2000-01-03, the run from 2023-01-03: some zones can differ" | The strategy's run started later than the stored history of the ticker. This chart builds the zones from the whole history, the run only from its first bar. |
| "Level zone settings in the address that are not used: …" | The address names a setting that does not exist, or has something that is not a number. The message names each one. Such a setting has its default here; the correct numbers of the address are applied, your own zone settings are not used. Correct the address, or press **×** on the chip to return to your own Levels. |
| "map as of <date>" (hover: "The current bar is not closed yet; the map is as of the last closed bar.") | Normal. The open bar is left out. |
| "No <TF> bars for <ticker> up to <date>" / "No closed <TF> bar … (the last one is still open)" / "No <TF> bar of the main session …" | No closed bar up to **To**. Move **To** later or load data. |
| "<count> <TF> bars up to <date>, need >= <min>" | Not enough history for a map. Use a smaller timeframe or a later **To**. |
| "ATR(14) is not computable at <date>" | Too little data for ATR. |
| "No level zones as of <date>" | The map is empty for this ticker / timeframe. |
| "No level zones with 4 or more touches as of <date>" | Your **Min touches** hides every zone. Lower it or clear the box. |
| "0 of N zones with strength ≥ X" | The map has zones but **Minimum strength** hides them all. Lower it. |

These grey messages are not errors. A red message is a request error (try again).

---

## 7. Volume profile

**Purpose.** Shows how much volume traded at each price over the bars currently visible, as horizontal bars on the right side of the price pane (like TradingView's visible-range volume profile).

**How to:** **+ Add indicator** → **Volume profile** → set **Rows** and **Width, % of the chart** → **OK**.

| Label | Meaning | Default / range |
|---|---|---|
| **Rows** | Number of price rows, equal in price. | 24 (6–200, whole number) |
| **Width, % of the chart** | How wide the longest row is. | 30 (10–60, whole number) |

**Behavior**
- Recalculated whenever you scroll or zoom: it always covers the visible bars only (chip: "visible range · bars spread evenly").
- Simplified: each bar's volume is spread evenly over its low–high range (there is no intrabar data); a bar with low = high puts all its volume in one row.
- Green = volume of bars that closed at or above their open, red = below.
- Bars outside the run session are included. POC and Value Area are not shown.
- Tooltip over a row: its price range and e.g. "1.25M · up 58 % / down 42 % · 6.1 % of 20.4M visible (24 rows, 120 bars)"; plus "N of M bars without volume skipped" and "includes the open bar's partial volume" when that applies.
- Chip messages: "no volume data" (the ticker has no volume, e.g. some indices) or "all volumes are 0": nothing is drawn.

---

<a id="yield-intervals"></a>
## 8. Yield intervals

**Purpose.** Shades the time in which US 2Y yields were rising or falling, *as known on each bar*. US tickers only.

**How to:** **+ Add indicator** → **Yield intervals**. The chip shows both colours and the settings, "SMA 20 days · band 0.005". **●** hides and shows the shading, **×** removes it.

**Behavior**
- Amber = **Yields rising**, violet = **Yields falling**: a faint shade in every pane and a solid strip at the bottom of the price pane.
- The side comes from the slope of the 20-day average of the US 2Y yield. It changes to rising above +0.005 and to falling below −0.005 percentage points per day; in between the old side stays (the *dead band*), so small moves do not change it. The settings are fixed.
- *A reversal is seen late.* An interval begins some days after the true top or bottom of the yield; nobody could have known earlier. The colour changes at the left edge of the first bar on which the new side was known.
- The side does not depend on the ticker or on the **From** date.
- The tooltip names the side, since when it holds, and the slope: "slope +0.0096 pp per day (yield of 2026-12-23)". If the slope of the bar could not be loaded, it names the slope at the start of the interval: "at the change: slope …".
- A bar without a known side stays plain; the tooltip says "Yield side not known" and the reason: "US 2Y yield not loaded for <date>" "too few values for the average" or "no value for this bar".
- *No forecast.* Falling yields are not a sign to buy: in the recessions of 2001, 2008 and in March 2020 yields fell together with stocks.
- To see how a strategy did on each side, run it and open the tab [Intervals](backtest.md#intervals-tab).

| Chip message | Meaning / what to do |
|---|---|
| "US tickers only" | The ticker is not a US one: nothing is drawn. In the menu the row is greyed out with the same text. |
| "US 2Y yield not loaded for <date>" | Press **Load rates**; the shading is then drawn again. |
| "No yield data for this period" | No bar of the chart has a known side. |
| red "✕ <message>" with **Retry** | The intervals could not be read. |

---

## 9. Opening this tab from other tabs, links, Back / Forward

- **From the Screener results**: click a ticker name in the results table (hover: "Open in Indicators Chart with the filter's start date, detector params and the run's basis"). The chart opens with that ticker, **From** = the filter's start date, **To** = the run's basis day, the timeframe of the filter's first channel condition (else **Day**), the filter's channel parameters (coverage, min bars, min width) and the **Channels** overlay added. The address looks like `#/channels?ticker=NEM&tf=DAY&from=2020-01-01&to=2026-11-12T23%3A59%3A59`. The yield limits of a filter are not taken over: the chart also draws the channels they hide. Your other saved chips stay. **Back** in the browser returns to the Screener as it was. See [screener.md](screener.md).
- **From a strategy's result**: press **Open in Indicators Chart** in the **Channels** row above the [Backtest chart](backtest.md#41-chart) or above the chart of a [Preview](constructor.md#preview) in the Strategy Constructor. The chart opens with the ticker, the timeframe of the channels, the dates they were worked out for (for a strategy from the Strategy Constructor from the ticker's first bars) and the numbers that run used: coverage, Min Bars, Min Width, **Confirm bars** and **Confirm width**. When the run has several channel pictures, it is the one picked in the list. Two things differ from what the strategy did: past channels are drawn with hindsight ([5.4](#54-past-channels-are-drawn-with-hindsight)); **Min age** is not a number of this chart, so it also draws channels the strategy skipped as too young. To see the channel known on one bar, click that bar on the Backtest or Preview chart.
- **The level zones of a strategy's result**: press **Open in Indicators Chart** in the **Level zones** row above the price chart. The chart opens with the ticker, the timeframe and the period of the run, and the **Levels** chip with the run's level zone settings and its **Min zone strength** as **Minimum strength**. After Optimize these are the best values. With several strategies they are those of the strategy whose zones the result's chart draws. **Min touches** of the run is not taken over: this chart counts touches differently and would hide zones the strategy trades ([6.2](#level-zone-settings-on-this-chart)). Single zones can still differ, also in strength ([6.1](#61-what-a-level-zone-is)); if you miss a zone, lower **Minimum strength** or tick **All zones**.
  These settings are for this view only: the chip says so, and your own Levels settings come back when you open the tab yourself or press **×** on the chip. To keep the run's settings as your own, change one of the numbers and press **OK**.
- **Switching tabs** keeps the last chart: going back to **Indicators Chart** shows it again.
- **Browser address**: every load updates the address, e.g. `#/channels?ticker=AAPL&tf=DAY&from=2025-01-01&to=2026-12-04`. You can bookmark or share it; a pasted link opens the same ticker, dates and timeframe, but the channel detection parameters fall back to the defaults. Changed level zone settings are part of the address too; opened from a pasted link they are for that view only and do not replace your own. A link ending in `&ch=0` opens without adding channels (your own saved Channels chip stays).
- Back / Forward walk through your loads. An earlier chart that had its own changed level zone settings shows them "for this view only"; one with the default settings is drawn with your saved ones. Your saved settings do not change.

---

## FAQ

**How do I add a 200-day moving average?**
Load the ticker on **Day**, **+ Add indicator** → **SMA**, choose **200** in **SMA length in bars**, **OK**. Only stored lengths can be chosen; if 200 is not in the list, it is not calculated for this ticker yet (see [watchlist-and-data.md](watchlist-and-data.md)).

**Why is Corr greyed out in the menu?**
It needs Day, Week or Month bars: intraday bars of different tickers do not start at the same minute. It is also greyed out on MOEX tickers ("no benchmark for this market").

**Why does my SMA line stop before the last bar?**
The stored SMA ends before the prices (chip "⚠ stale…"). Click **Calculate** in the panel above the chart or **Calculate tail** on the chip.

**Does "Calculate" change anything else?**
It writes the missing SMA rows for that ticker, timeframe and length to the database, as a download would. Until it is done, a strategy over this range using that SMA is refused.

**What does the hollow last candle mean?**
The bar is not closed yet (or is a week / month cut at your **To** date). Indicator values on it are provisional (dashed line end) and will change.

**Why are some Hour bars grey?**
They are outside the main session of the ticker's market: 09:30–16:00 New York for US, 10:00–18:50 Moscow for MOEX (section 2.4). Strategies make no decisions on them, but they still count in indicator calculations.

**Where is channel view B (as the strategy saw them)?**
On the chart of a backtest: tick **Channels** there. The Indicators Chart shows the channels as they look today, with hindsight. See [section 5.4](#54-past-channels-are-drawn-with-hindsight).

**Why do I see only a few channels, all at the right edge?**
**Only the current hierarchy** is on: only the channels the price is in now are drawn. Turn it off in the Channels dialog to see every channel.

**I get too many tiny channels. What do I change?**
Increase **Min Bars** and / or **Min Width**. Channels narrower than **Min Width** are not drawn at all (only the widest, first channel is always kept).

**I deleted a channel with Delete. How do I get it back?**
Reload (click **Load**) or change any channel parameter: deletion is visual only.

**Why are no level zones drawn?**
Read the Levels chip: "0 of N zones with strength ≥ X" means **Minimum strength** is too high; "No level zones as of …" means the map is empty; "… need >= …" means too little history. With **Nearest zones** = 0 only zones containing the close are drawn.

**Are the zones here the ones my strategy used?**
The chart shows the map as of **To** with the variant marked **(used by strategies)** and the default level zone settings, unless you changed them. To see the settings of a run, press **Open in Indicators Chart** in the **Level zones** row of its result. The zones are built the same way as in strategies on every timeframe, but single zones can differ: a strategy starts at the first bar of its run, counts its own retests and failed breakouts, and on an earlier bar used the map known before that bar. The exact zones of a run are on the strategy's own chart. Other detection variants are chart only.

**Why does the volume profile change when I scroll?**
It is computed from the visible bars only. Zoom out (or **Fit**) to see the profile of the whole period.

**Where is my indicator set saved? Can I have several?**
In this browser only, automatically. There is one set; hide or remove chips to switch setups.

**Why is the From date not affecting RSI values?**
RSI and ATR are smoothed from the first bar of the ticker's whole history; **From** only limits what is drawn.

**Why does Corr have gaps?**
On bars where the benchmark has no bar ("benchmark has no bar on this date") or the returns were flat over the window.

**Why are the times on Hour bars not my local time?**
All times are exchange time: New York for US tickers, Moscow (MSK) for MOEX tickers.

**The price axis no longer follows the candles.**
You zoomed or dragged the price axis. Click **Fit**, press **Esc** or double-click the price axis.

**Why is "+ Add indicator" disabled?**
The indicator list is still loading or could not be loaded (red banner "Indicator registry unavailable"). Reload when the backend is up.

**How do I open a Screener result ticker on the chart?**
Click the ticker name in the Screener results; the chart opens with the filter's dates and channel settings (without its yield limits).

**The chart became very tall. How do I get it back?**
Double-click the bottom border of each tall pane (section 2.6).
