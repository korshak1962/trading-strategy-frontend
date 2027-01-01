# Watchlist, data and app basics

This section covers three things: the **Watchlist** tab (follow a saved strategy forward in time and get told when it buys or sells), the **Downloader** tab (which price data the app has, how to download and update it, the automatic schedule and the data check), and the parts of the app that every tab shares: the header, the help assistant, the theme switch, navigation, the ticker field, the date range, time zones and trading sessions.

Use the Watchlist once you have a saved case you trust and want to trade it live. Use the Downloader whenever a ticker is missing, its history is too short, or its latest bars are out of date.

---

## 1. App basics

### 1.1 Header and tabs

**Purpose.** The header is visible on every screen. It holds the app title (**Trading Strategy Backtester**, subtitle *Configure, test, and analyze trading strategies*), the tab bar, the **? Help** button of the Helper (section 1.8) and the theme switch.

Tabs, left to right:

| Tab | What it is for | Guide section |
|---|---|---|
| **Strategy Backtester** | Run a strategy on one ticker (Backtest, Optimize, Signals), save cases | [backtest.md](backtest.md) |
| **Indicators Chart** | Price chart with indicators, channels, level zones, volume profile | [indicators-chart.md](indicators-chart.md) |
| **Screener** | Filter a universe of tickers by conditions; a badge counts finished screener runs you have not looked at yet | [screener.md](screener.md) |
| **Strategy Constructor** | Build your own rule-based strategies | [constructor.md](constructor.md) |
| **Downloader** | Download / update price data, schedules, data check | this file, section 3 |
| **Watchlist** | Signal watches, notifications, signal feed | this file, section 2 |

Header badges:
- **Watchlist** shows a red number = unread watch notifications (shown as **99+** above 99), and a **⚠** when one or more watches have stale data or a failing check (hover the tab: "N watches with stale data or a failing check"). Both are refreshed about once a minute from any tab.
- **Screener** shows a number = finished screener runs not seen yet.

### 1.2 Navigation, links and the browser Back button

Every tab has its own address in the browser (for example `#/watchlist`, `#/downloader`, `#/backtest`). You can bookmark a tab, and the browser **Back** / **Forward** buttons move between the tabs and views you opened, restoring the scroll position. An unknown address opens the Strategy Backtester.

The tabs are independent: switching tabs does not change the form of another tab. The links between tabs are:

| From | Action | Goes to |
|---|---|---|
| Strategy Backtester, saved cases | **Watch** next to a case, or **Watch this setup** after saving | Opens the "Watch this case" dialog (section 2.2) |
| Watch dialog, after creation | **Open Watchlist** | Watchlist tab |
| Watchlist, a watch row / a signal row / a notification | click | Strategy Backtester with the watch's run (section 2.7) |
| A toast (pop-up notification) | click its text | Watchlist tab |
| Watch dialog, data warning | **Download … now** | Starts a download; follow it in the Downloader tab |
| Screener results | open a ticker | Indicators Chart or Strategy Backtester (see [screener.md](screener.md)) |

### 1.3 Theme switch (Light / Dark / System)

At the right of the header: three buttons **Light**, **Dark**, **System**.
- **System** (the default) follows your operating system setting and changes live when it does; its tooltip shows what is in effect now ("Follow the operating system setting (now dark)").
- The choice is remembered in this browser. In a private window it may not be remembered after a reload.
- Charts redraw in the new colours immediately.
- Keyboard: Tab focuses the selected option; the arrow keys move and select (wrapping); Home / End jump to the first / last option.

### 1.4 Ticker field (combobox)

Used in the Strategy Backtester and the constructor preview.

**How to**
1. Type part of a ticker. The text is upper-cased automatically.
2. The list shows the tickers that **start** with what you typed first, then those that only **contain** it; the matching part is highlighted.
3. Pick with the mouse, or with **↓ / ↑** and **Enter**. **Esc** closes the list; **Tab** leaves the field.

**Behavior**
- The list contains the tickers that have data in the app. You may type a ticker that is not in the list; the run will then fail or return no bars until the ticker is downloaded (section 3).
- MOEX tickers carry the suffix **_MOEX** (for example `SBER_MOEX`). A ticker without the suffix is a US ticker.
- While the list is open, Enter picks a ticker and does not start a run.
- Changing the ticker clears the previous result on screen.

### 1.5 Date range picker

The **Date Range** block of the Strategy Backtester.

| Field | Meaning | Default / range | Effect |
|---|---|---|---|
| **Start Date** | First bar loaded for the run | ≤ End Date | Strategies see bars from here on; earlier history is not used |
| **End Date** | Last bar loaded | ≥ Start Date | The run ends here; an open position is valued at the last close |
| **Trade start** (when shown) | First day a position may open | between Start and End; equals Start until you change it | Bars between Start and Trade start are warm-up: strategies build their state (levels, channels, averages) but do not trade. **Reset** puts it back on the start date |
| **Last Month / Last 3 Months / Last Year / Last 3 Years** | Quick ranges | — | Set End = the exchange's today and Start = that far back |

**Behavior**
- "Today" is the exchange's today, not your computer's: New York for US tickers, Moscow for MOEX tickers. Near midnight these can differ by a day from your local date.
- Pressing Enter in a date field does not start the run.
- Dates are calendar days; no time of day is entered.
- A date is taken once its year is complete, from 1950 to 2100; an unfinished or other year is dropped when you leave the field.

### 1.6 Time zones you see

**All times are exchange-local and are never converted to your browser's time zone.**
- US tickers: New York time, labelled **ET**.
- MOEX tickers (`…_MOEX`): Moscow time, labelled **MSK**.

This applies to bar times, signal times, "Linked", notification times, download schedule times and job times. A US bar shown at "09:30" is 09:30 in New York, whether you are in Moscow, Berlin or California. Daily, weekly and monthly bars are shown as a date only.

### 1.7 Markets, timeframes and trading sessions

**Markets.** Two markets: **US** (NYSE / NASDAQ stocks and ETFs) and **MOEX** (Moscow Exchange).

**Timeframes.** Five bar sizes everywhere in the app: **5 Min**, **Hour**, **Day**, **Week**, **Month**. Only 5 Min, Hour and Day are downloaded; the larger timeframes are built from the smaller ones (section 3.1).

**Sessions and closed bars.** A signal counts only on a **closed** bar: one whose period is over and whose data has settled.
- US: the regular session closes at 16:00 ET; a DAY bar counts as closed 30 minutes later (16:30 ET).
- MOEX: the weekday evening session closes at 23:50 MSK (closed after 00:10, i.e. after midnight); weekend sessions close at 19:00 MSK (closed at 19:20).
- WEEK bars: a US week closes on its last trading day (usually Friday 16:30 ET; on a holiday-shortened week, the last trading day of that week). A MOEX week closes on Saturday at 19:20 MSK; a Sunday session already belongs to the next week.
- MONTH bars: a month closes after its last trading day. A watch on Month opens with the month so far; its signals are **provisional** until the month is over, so a confirmed signal comes at most once a month.
- A bar that is still forming (today's DAY bar during the session, the current week's WEEK bar) is shown and used, but anything that happens on it is **provisional** until it closes.
- For intraday runs (HOUR / MIN5) strategies decide only on bars of the main session: 09:30–16:00 ET for US, 10:00–18:50 MSK for MOEX, the opening bar included. The MOEX morning and evening bars give no signals. The Indicators Chart shades the bars outside it (see [indicators-chart.md](indicators-chart.md#24-session-shading-hour-and-5-min)).

### 1.8 Help assistant (Helper)

**Purpose.** The **Helper** answers questions about the app in plain words: where to click, what a field, status or message means, and why a result looks the way it does ("why 0 trades?", "what does this error mean?"). It is an AI assistant whose only source is this user guide.

**How to**
1. Click **? Help** at the right of the header (left of the theme switch), or press **Ctrl+/** (**⌘/** on a Mac) anywhere in the app. The Helper opens as a panel on the right; the same shortcut or **✕** closes it (**Esc** closes it too while the cursor is inside the panel).
2. In an empty chat, click one of the suggested questions for the tab you are on, or type your own question in **Ask a question…**.
3. Press **Enter** (or **Send ➤**) to send; **Shift+Enter** starts a new line. The answer appears word by word.
4. Read the answer. Under a finished answer: **📖 Guide: <section>** opens the guide section the answer used in a new browser tab; **👍** / **👎** rate the answer (👎 asks "What was wrong?", optional); **⧉ Copy** copies it ("Copied" confirms it for a moment).
5. Ask a follow-up in the same chat, or click **↺ New chat** to start over.

**"Ask helper" next to errors and warnings.** Most error messages and result warnings have a small **? Ask helper** link at their end. It opens the Helper with the question already typed ("Why did I get this error: "…"?" / "What does this warning mean: "…"?"). Nothing is sent until you press Enter, so you can add details first.

**Behavior**
- **What it knows and what it can do.** The Helper answers from this user guide, and it can also *look up your own data*: tickers and their stored history, your strategies (including which screener filters a rule uses), saved cases, watches, your **screener filters** (conditions, settings, versions) and their **latest results** (basis day, counts, the tickers that passed). It can run a backtest of a Constructor strategy, and sketch a new strategy as an *unsaved draft* — also *from a screener filter*. It never saves, downloads, optimizes, starts watches or runs the Screener by itself: those happen only when you click a button. It cannot delete anything, and it cannot see charts. If the guide does not cover a question, it says so.
- **A strategy from a screener filter.** Ask "make a strategy from this filter" on the Screener tab. The Helper reads the *saved* version of the filter: if the editor has unsaved changes, it tells you it sees the saved one. It first checks whether one of your strategies already uses the filter in a buy rule and, if so, shows it (**Open in Constructor**); it also tells you if that strategy uses an older version of the filter. Otherwise it drafts a strategy whose buy rule is the filter, *linked* (it follows the filter's versions, see [Import a screener filter](constructor.md#filter-link)). When the filter can't be linked, it *copies* the conditions and tells you what changed. A filter only says when to buy. If you did not say when to sell, the Helper *asks you first* and proposes a trailing stop: sell when the close falls more than 1.2 × the daily average true range (ATR, 14 days) below the highest close since the buy (a [Trailing ATR stop](constructor.md#trailing-atr); on a weekly run it is checked at week closes). Accept it, and the draft uses it, marked *exit proposed by Helper*; or name your own exit. While that stop is the draft's only exit, its multiple is an Optimize parameter (**$TrailK**) around 1.2. The draft is not saved until you ask and click the save button.
- **The draft card of a filter draft** has one more line: "Buy rule linked to the filter …: it follows the saved filter version." — or, when the link was refused, "Link refused: … Buy rule copied from the filter …" followed by "Left out: …" for each condition a copy cannot take and "Converted: … → …" for each setting that became a condition. A copy that leaves a condition out buys on more tickers than the filter passes.
- **Screen and strategy can disagree.** A filter shows today's channel; a strategy only knows the channel from past bars. A ticker that passes the filter today may not have a buy signal today, and the reverse.
- **Tickers from today's screen.** A backtest on a ticker the screen picked today looks better than it is: the ticker passed *because* of how it moved until today. The Helper marks such runs: "Ticker picked by today's screen — its past is not an independent test."
- **Answers can be wrong.** Check important points in the guide section linked under the answer. The line under the panel title says so: "AI answers from the user guide and from runs it makes — they can be wrong. Not investment advice."
- **No investment advice.** It explains how strategies, metrics and the optimizer work, but does not recommend tickers, trades, entry or exit points or parameter values for real money, and does not predict prices.
- **Language.** It answers in the language you write in; button and field names stay in English as they appear on screen.
- **Guide pages.** A **📖 Guide** link opens the guide section the answer used. When you asked in Russian, the page opens translated into Russian by AI (see *Translated guide pages* below). In a language the app does not translate, the page is in English: use your browser's Translate (in Chrome / Edge: right-click → **Translate to …**); button and field names (in bold) stay in English, as on screen. If your browser's language is not English and the app does not translate into it, a note at the top of the guide page says so; **✕** hides it for good in this browser.
- **What it sees about your screen.** With every question the app sends a short description of the screen you are on, shown above the input as **Screen info shared: …** (it follows the screen while the panel is open). Click it to see exactly what is sent:
  - the tab and the fields you see there (for example ticker, timeframe, dates, mode and strategy names on the Strategy Backtester; on the Screener the filter and version shown, the result being viewed (and the ticker row you last opened in it) and, in the filter editor, whether it has unsaved changes; the open strategy and its rules as written in the editor on the Strategy Constructor and, after **Save** or **Preview** found errors in it, up to five of them, as **Errors shown**; the form and the job status on the Downloader; the number of watches on the Watchlist);
  - the last error shown on this tab in the past 15 minutes, with its code, and the warnings of the result on screen.
  - on the Strategy Backtester with a Backtest result on screen: the settings of that result and three of its figures (closed trades, Long PnL, last bar), shown as **Backtest settings** and **Result figures**, so the Helper can re-run exactly what you see.
  Result tables, trade lists and saved cases are never sent. Tick **Don't share screen info** to send only your question (for the rest of this chat); answers may then be less precise. Under each of your questions, **ⓘ context** shows what was sent with it.
- **Where your question goes.** Your question and the screen info shown under **Screen info shared** (with your earlier questions and answers of this chat) are sent to an external AI service, which writes the answer. The app's server keeps the questions in its log for 90 days. Tick **Don't share screen info** to send only your question.
- **The panel.** On a wide screen (1280 px and more) the page moves left to make room, so nothing is covered; on a narrower screen the panel lies over the right edge, and on a phone it fills the screen. Drag its left edge to make it wider or narrower (340–640 px), or press **Tab** until the edge is highlighted and use **←** (wider) / **→** (narrower); the width is remembered in this browser. The page stays usable while the panel is open. In a fullscreen chart **Ctrl+/** first leaves fullscreen, then opens the Helper.
- **The chat.** It stays when you switch tabs and when you reload the page, and is gone when you close the browser tab or click **↺ New chat** (with more than one question it asks "Clear this chat?" right where you clicked: **Clear** clears the chat, **Cancel** or **Esc** keeps it). A question can be up to 2 000 characters (a counter appears from 1 800). While an answer is being written the input is disabled; **■ Stop** ends it and keeps the text so far, marked "(stopped)". With each question the Helper also gets your last 10 questions and answers of this chat, so follow-ups like "and on WEEK?" work.
- **Chat length.** Up to 30 questions per chat. From the 25th a note at the bottom says "Long chats get slower and less precise. **↺ Start a new chat**"; clicking the link asks "Clear this chat?" with **Clear** / **Cancel** in the note itself. At 30 the input is disabled until you start a new chat.

**Messages**

| Message | Meaning / what to do |
|---|---|
| "thinking…" | The question was sent; the answer has not started yet |
| "writing…" | The answer is being written; **■ Stop** ends it |
| "(stopped)" | You clicked **■ Stop**; the text so far is kept |
| "⚠ The answer was cut off." **Retry** | The connection broke during the answer. **Retry** asks the same question again |
| "The helper is unavailable: the server did not answer. Is the backend running?" **Retry** | The app's server cannot be reached |
| "The helper is not set up on this server: it needs an API key. Ask the administrator to add one." | The Helper is not configured on this installation; the rest of the app works as usual |
| "The helper is not available: the help content is missing on the server. Ask the administrator to check the setup." | The installation cannot find the user guide the Helper answers from; the rest of the app works as usual |
| "The helper is turned off on this server." | The Helper is switched off on this installation |
| "Daily helper limit reached. It resets at <time>." | The installation's daily allowance for the Helper is used up; **Open the user guide ↗** opens this guide instead |
| "Too many questions in a row. Try again in a few seconds." **Retry** | Wait a moment; after a few seconds the input enables again by itself and **Retry** asks the same question again |
| "I can't answer that one. Try rephrasing it as a question about the app." | The question could not be answered; rephrase it as a question about the app |
| "The question or the screen info is too long. Shorten the question, tick "Don't share screen info", or start a new chat." | The question, or the screen info sent with it (for example a long strategy in the editor), is over the limit. Shorten the question, tick **Don't share screen info**, or start a new chat |
| "⚠ The helper could not finish this answer." **Retry** | Something went wrong while the answer was written; the text so far is kept. **Retry** asks again |
| "⚠ The answer took too long and was stopped." **Retry** | The answer hit the time limit; the text so far is kept. **Retry**, or ask a narrower question |
| "⚠ Too many questions right now. Try again in a few seconds." / "⚠ The helper is busy right now. Try again in a minute." **Retry** | The AI service is busy; wait and click **Retry** |
| "(the answer reached its length limit — ask a narrower question for the rest)" | The answer is longer than one answer may be; ask about the remaining part separately |

#### Runs made by the Helper

**How to**
1. Ask for a run in plain words, for example "Run Price vs MA on SPY DAY for the last 5 years", "Explain my last backtest" (on the Strategy Backtester, with a result on screen) or "Draft a level breakout strategy for SPY DAY".
2. While it works, the answer lists its steps, newest at the bottom ("⟳ Running backtest · SPY Day · …", "✓ Backtest SPY Day · AR-…"). A run that takes more than a few seconds shows a moving bar, the time so far and "stops at 1:00" (the time limit of one run). **■ Stop** stops the Helper; finished runs keep their cards. When the answer ends, the steps fold into one line such as "▸ 3 steps · 1 run · 6 s"; click it to see them again.
3. Read the card, then the text under it. Click a button on the card to see the run on the real screen.

**The run card**
- *Strip and id.* **HELPER RUN** (a backtest the Helper ran), **REPLAY OF YOUR BACKTEST** (your on-screen backtest, re-run to explain it) or **DRAFT PREVIEW** (a test run of the Helper's unsaved draft), with the run id (for example **AR-20261213-0007**; click it to copy) and the time.
- *Header.* Strategy and version, ticker, timeframe; the period ("→ now" when it runs to the latest bar), the trade start and **Long only** when set; the last bar used, the number of bars and the market (US $ / MOEX ₽).
- *Badges.* **DESCRIPTIVE ONLY** (fewer than 30 closed trades), **IN-SAMPLE** (a draft preview), **period chosen by Helper** (you did not name a period), **data ends <date>** (the latest bars are not downloaded), **download was running**.
- *Figures.* **Long PnL** (and % of the first entry), **Buy & Hold PnL** (% of the first close), **vs Buy & Hold** (in percentage points), **Long Yield**, **Max Drawdown**, **Buy & Hold Max Drawdown**, **Closed trades** (won · lost), **Win share**; **Short PnL** / **Short Trades** when the run is not long-only. The labels are the Summary tab's. A draft preview also lists its rules with how often each fired.
- *Tries.* "Tries in this chat: N on <ticker> <TF>, this period." and "Attempts of vN on <ticker> <TF>: B backtests (H by Helper), O optimizations."
- *Footnote.* "Historical simulation of one share, filled at the bar's close, no commissions or slippage. Past results do not predict future results. Not investment advice."
- A replay adds "✓ Matches your screen: …" or "≠ Differs from your screen: …" and "Not counted as an attempt (same settings, same data)."
- *Buttons.* **Open in Backtest**, **Open in Constructor** (the run's strategy; a draft preview has **Open draft in Constructor** instead) and **Open chart** (the run's ticker, timeframe and period).

**The comparison card.** When the Helper compares runs, a **COMPARISON** card lists them in the order they ran, one row each: the run id (click it to jump to that run's card; **descriptive only** when the run had fewer than 30 closed trades), what changed, the version and the parameter values, then **Long PnL %**, **Yield / yr**, **vs B&H** (percentage points), **Max DD %** and **Trades**. Click a column title to sort the rows for reading; click it again for the run order. In a narrow Helper panel the table scrolls sideways inside the card, the **Run** column stays in place.

**Buttons in the chat.** Nothing opens or runs until you click. The Helper chooses which buttons to show, but never what they say or do:

| Button | What it does |
|---|---|
| **Open in Backtest** | Fills the Backtest form with exactly that run's settings, runs it once and shows the Summary tab. A note above the form says "Helper run AR-… — settings filled from the Helper's run." |
| **Open case #ID** | Loads the saved case into the Backtest form, like **Load** in Saved cases. Nothing runs until you press **Run**. |
| **Open in Constructor** | Opens the strategy in the Strategy Constructor. If the editor holds unsaved changes, the app first asks **Replace unsaved changes?** (**Cancel** keeps your edits, **Replace** opens the strategy). |
| **Open draft in Constructor** | Opens the Helper's draft as an unsaved strategy (always its latest revision). |
| **Open chart** | Opens the ticker and period on the Indicators Chart. |
| **Download <TICKER> <TF>** | Starts a download of exactly that ticker and timeframe for its full available history, like the Downloader; the chat shows its progress. |
| **Open Downloader** | Opens the Downloader tab. |
| **Run one more** | After the Helper stopped at 3 variants (see below): lets it run one more variant. It is counted like the others. |

While a button works it reads "Opening…". If it cannot open, the reason appears under the button. On a phone, where the Helper fills the screen, it closes after a button opened another screen; the chat is kept (**? Help** reopens it). The browser's Back button returns to the screen you were on.

**Drafts and saving from the chat**
- *Changing one rule.* Ask the Helper to change one rule of a saved strategy or of its draft ("tighten the stop in the sell rule", "drop the second condition of R1"): it adds, replaces or removes just that rule or condition and keeps the rest of the strategy unchanged. The result is a new draft revision, which you save as a new version.
- A **HELPER DRAFT · not saved** card shows the draft's name, where it comes from ("From the template «…»" or "Changes «…» vN"), its rules, the strategy's Min channel width when it reads a channel ("Min channel width 10 %") with its confirmation numbers ("Confirm bars 7, Confirm width 3 × ATR"), and until when it is kept with the chat. A newer revision posts a new card; the older one reads "Replaced by rev N below".
- **Open draft in Constructor** opens it in the editor with the badges **unsaved** and **drafted by Helper** and a note above the fields; the Preview settings are those of the Helper's last preview. If the editor holds unsaved changes, the app first asks **Replace unsaved changes?** (**Cancel** keeps your edits, **Replace** opens the draft). Press **Save** to keep it.
- If you ask the Helper to save, it shows **SAVE TO YOUR STRATEGIES?** with the name, "Will create a new strategy «…» v1" (or "Will create vN of «…»"), the rules, **Settings** "Min channel width 10 %" when the strategy reads a channel (with a search range: "Min channel width 10 %, search 6 to 14, step 2"), and the draft previews that become attempts of the saved version. Nothing is saved until you click **Save as v1** (or **Save as vN of «…»**); **Cancel** keeps the draft in the chat. Enter in the question box never saves. After the click the block reads "✓ Saved as «…» vN." with **Open in Constructor**.

**Behavior**
- *Every number comes from a run.* When the Helper runs a backtest, the result appears as a card with a run id. The Helper's text only explains the card; if it quotes a number, the number is on a card of this chat.
- *Same rules as the Backtest.* One share, filled at the close of the signal bar, no commissions or slippage (see [backtest.md](backtest.md#11-one-share-filled-at-the-close-of-the-signal-bar)). Fewer than 30 trades are marked **DESCRIPTIVE ONLY**: they describe this period, they do not prove the strategy.
- *Open it on the real screen.* **Open in Backtest** runs the same settings once. If prices were updated since, a note says the numbers differ and why, and the card in the chat gets the line "Re-opened <date>: numbers differ — data changed since …".
- *Drafts.* A draft is not yours until you save it; if you do not save it, it is gone when the chat ends (at most 7 days, or **↺ New chat**). A draft's results were found on the same data it was designed on (**IN-SAMPLE**), so they flatter the idea. When you save it, its previews count as attempts of the saved version.
- *Counting tries.* Each backtest the Helper runs counts as an attempt of that strategy, like your own Backtest runs (marked "by Helper"); an exact replay of your on-screen backtest does not. After 3 variants of one strategy on the same ticker and period the Helper stops and suggests **Optimize** with an out-of-sample check instead: trying variants by hand until one looks good fits the noise of that period (see [backtest.md](backtest.md#35-overfitting-read-this-before-trusting-an-optimum)). A 4th variant runs only after you click **Run one more**.
- *Limits.* At most 10 runs per question and 30 per chat ("Runs in this chat: N of 30" under the chat from 20 on).
- *Research, not advice.* The Helper describes what a strategy would have done in the past. It does not say what to buy or sell and does not predict prices.
- *Old runs.* A run's card and its **Open in Backtest** work for 90 days. The chat keeps the cards when you reload the page; a step that was running then reads "Interrupted (page reloaded)".
- *Retry* asks the question again; runs it makes are counted again.

| Message | Meaning / what to do |
|---|---|
| "No <TF> data for <TICKER>. …" | Pick a timeframe the ticker has, or click **Download <TICKER> <TF>** / **Open Downloader** |
| "Data for <TICKER> <TF> ends on <date>." | The latest bars are not downloaded; results stop at that date. **Download …** updates them |
| "⟳ Downloading <TICKER> <TF>… you can keep working." / "✓ <TICKER> <TF> downloaded. Ask the Helper to run it again." | The download you clicked is running / done; the Helper does not re-run by itself |
| "ⓘ A download is already running — try again when it ends." | Another download is running; try later or open the Downloader |
| The Helper stopped at 3 variants … **Run one more** | See *Counting tries*; **Guide: Overfitting ↗** opens the explanation |
| "This question reached 10 runs …" / "This chat reached 30 runs …" | Ask a follow-up / start a **↺ New chat** to run more |
| "Daily helper limit reached. Cards made before keep their buttons." | The day's allowance is used up; the cards and their buttons still work |
| "This Helper run is no longer available (older than 90 days)." | Ask the Helper to run it again |
| "Numbers differ from the Helper's run: data changed since (last bar … → …)." | Prices were updated after the Helper's run; the screen shows the current result |
| "A run is in progress in the Strategy Backtester — wait for it to finish, then open the Helper run again." | Wait for the Backtest or Optimize run to end, then click again |
| "Replace the unsaved changes in the editor with the Helper's draft?" / "… with «<name>»?" | **Cancel** keeps your edits; **Replace** opens the draft / the strategy |
| "This draft is no longer available (drafts last as long as the chat, at most 7 days)." | Ask the Helper to draft it again |
| "«<name>» has vN now — saving would create vN+1. Ask the Helper to prepare the save again." | The strategy changed after the Helper prepared the save; nothing was saved |
| "Nothing was saved. Ask the Helper to fix it, or open the draft and fix it yourself." | The draft is not valid (the line above says where); **Open draft in Constructor** to fix it |
| "Not saved (cancelled)." / "This confirmation expired …" | Nothing was saved; ask again to save |
| "The Helper can't do that yet: …" | The action (optimize, screen tickers, delete…) is yours to do; the answer says where |
| "This card can't be shown in this version …" | The app is older than the Helper's answer; reload the page |

#### Translated guide pages

The user guide is written in English. The app can show a guide page translated by the same AI that writes the Helper's answers, *one section at a time*, only for the sections you open. Languages offered today: Russian.

**How to**
1. Ask the Helper in Russian. The **📖 Guide** link under the answer opens the section in Russian: the section you were sent to is translated first, then its sub-sections. While a section is being translated its English text is dimmed and "⟳ Translating…" shows next to its heading ("⟳ Queued" for the ones waiting).
2. On a guide page in English, the line at the top says "The user guide is in English." Click **Translate to Russian (Русский)** (or pick the language in the list and click **Translate**). The section you are reading is translated.
3. In a translated page, a section that is not translated yet shows **Translate** next to its heading; click it (for a numbered section such as *3. Optimize mode* its sub-sections are translated too). Following a link to another section translates that section.
4. To read the original, click **Show English** in the line at the top. The translations you already have stay in this browser tab, so switching back is instant.

**Behavior**
- *Labels stay in English.* Button, field and tab names (the words in bold) and code stay exactly as on screen, so you can find them in the app. The line at the top says "🌐 Translated by AI into Russian (Русский). Labels in bold stay in English."
- *The English text is the reference.* The translation is machine-made and can be imprecise; each translated section is marked "Translated by AI". When in doubt, click **Show English**.
- *Kept and reused.* A section is translated once and then kept on the server, so it opens immediately for everyone afterwards. When the English text of a section changes, that section is translated again the next time someone opens it.
- *Daily limit.* A new translation counts toward the same daily allowance as the Helper's answers; sections already translated open even when the allowance is used up.
- *Links keep the language.* The page address carries the language, so reloading the page, following links inside the guide and the file tabs at the top keep it; **Show English** removes it.

**Messages**

| Message | Meaning / what to do |
|---|---|
| "ⓘ This section could not be translated reliably; shown in English." | The AI's translation failed the app's check (for example a label or a table row went missing), so the English text is shown instead |
| "ⓘ Today's AI limit is reached; translation is available again after <time>." | The daily allowance is used up; sections already translated still open. Try again after the time shown |
| "⚠ Busy, retrying…" / "⚠ The translator is busy." **Retry** | Too many sections are being translated at once; the app retries once by itself, then offers **Retry** |
| "⚠ Translation failed." **Retry** | The AI service did not answer; click **Retry** |
| "⚠ This section changed; reload the page." | The guide was updated while the page was open; reload the page |
| "ⓘ The English text of this section has changed; the translation may differ." | The translation was made from a slightly different English text; check the English if something looks off |
| "Translation is not available right now." | Translation is switched off or not set up on this installation; the guide is shown in English |

---

## 2. Watchlist

**What a watch is.** A watch is a forward test of a saved case: the ticker, timeframe, strategies and parameters of the case are frozen into the watch, and after every data download the app re-runs that frozen setup on the newest data. When the run produces a new **BUY** or **SELL** on a closed bar, you get a notification. A watch never places orders; it tells you what the backtest model would do so you can act yourself at the next session.

Version limits (enforced when you create a watch):
- timeframe **Day**, **Week** or **Month**. An hourly or 5-minute case cannot be watched: prices arrive once a day after the close, so an intraday signal would come too late;
- the case must be **long-only** (saved with **Long only** ticked);
- every strategy of the case must still exist.

### 2.1 Where to start a watch

**How to**
1. Open the **Strategy Backtester** and find the case in the saved-cases list (or run and save a new one).
2. Click **Watch** next to the case. The button is disabled (grey) with a tooltip saying why when the case is intraday ("This case runs on Hour and cannot be watched: prices arrive once a day after the close, so an intraday signal would come too late. Watch a Day, Week or Month case.") or not long-only ("The case is not long-only — re-save it with "Long only" ticked to watch it").
   Alternatively, right after **Save case** a **Watch this setup** button appears next to "Saved as «…»"; it is disabled for the same reasons.
3. The **Watch this case** dialog opens (section 2.2).

There is no "new watch" button on the Watchlist tab itself; its intro text reminds you: "Create one with **Watch** next to a saved case (Strategy Backtester)."

### 2.2 The "Watch this case" dialog

**Purpose.** Choose how the watch starts and name it. The header shows the case name, ticker and timeframe.

**How to**
1. Choose a **Mode**:
   - **C · Wait for an entry** — "Start flat. You are told when the model buys, then when it sells."
   - **A · I already hold it** — "The strategy manages your position from the day you bought, and tells you when to sell."
2. For mode A, fill **Bought on** and **Price**.
3. Optionally enter **Name** and **Note**.
4. Click **Create watch** (the button shows **Creating…** while it works). **Cancel** or **✕** closes without creating.

**Fields**

| Field | Meaning | Default / range | Effect |
|---|---|---|---|
| **Mode** | C = start flat and wait for the model's entry; A = you already own the ticker | C | Decides the position the watch starts with |
| **Bought on (ET / MSK)** (mode A) | The day you bought | today (exchange date); not after today, not before the case's start date or the ticker's first daily bar | The watch's trading window starts on this day |
| **Price** (mode A) | The price you paid | the close of the first daily bar on or after **Bought on** (a weekend or holiday → the next trading day); must be > 0 | Your entry price; stops that are measured from the entry use it (see the note below) |
| **Name** | Display name | empty = "case name · mode" | at most 128 characters |
| **Note** | Free text | empty | Shown as the tooltip of the watch name |

Under **Price** the dialog shows "Close of <day>: <close> (low …, high …)". After you type your own price, a **use the close** link restores the default.

"The case's parameters are frozen into the watch: later edits or deletion of the case do not change it."

**Behavior in trading terms**
- **Mode C (wait for an entry).** The watch starts FLAT; its trading window starts on the day you create it. History before that day is warm-up: strategies build their state on it but no trade is taken there. You are told about the model's next entry and then its exit.
- **Mode A (I already hold it).** The watch puts a LONG position into the model on the first trading bar on or after **Bought on** (the "seed bar") at your price. On Week and Month the seed bar is the week or month that contains that day. From then on the strategies manage it exactly as if the model had bought: exits, stops and trailing rules apply. The entry itself is marked **seeded** ("your entry") and is not a model signal.
- Mode A needs a strategy that can exit a position it did not open itself. If none of the case's strategies can, creation is refused: "No strategy of the case can exit a position you already hold (CausalChannelBreakout does not exit an adopted position). Add an exit strategy or a stop to the case."
- If the model would already have sold since your entry, the watch says so and starts FLAT, waiting for a new entry.
- A constructed strategy whose stop is a percent from the entry measures it from **the seed bar's close**, not from the price you typed. The dialog then shows an amber hint saying exactly that. Level-based stops (sticky support, open line / stop) do not depend on your price.
- The dialog shows an amber hint before you submit when the case looks unsupported ("… The backend will most likely refuse it.").

**After creation** the dialog shows:
- "Watch «name» created."
- **Model position**: FLAT, or `LONG since <day> @ <price>` (with "(your entry)" in mode A).
- "Linked <date time> ET · trade start <day> · next WATCH download <date time>": when it was created, when its trading window starts, and when the automatic data update for its market runs next.
- Warnings (amber list), see section 2.9. For data warnings it offers buttons: **Download WATCH (US) now** / **Download WATCH (MOEX) now** (updates all watched tickers of that market) and **Download <ticker> hourly history** (loads the ticker's hourly history once). They report "Download started (job …). Follow it in the Downloader tab; the watch is checked when it finishes." or "A download is already running…".
- **Signals already visible (N)**: the signals the setup already shows on existing bars. They are recorded as **baseline** and never notified. "None — the watch reports the next signal on a closed bar." A **provisional** one is on a bar that has not closed yet: "you are told when it does".
- **Open Watchlist** and **Done**.

### 2.3 When a watch checks, and what it checks

A watch is re-evaluated:
1. **after every download job** that touches its ticker (manual, scheduled or a refill), whether the job ended done, failed or cancelled;
2. by the daily system schedule **WATCH (US)** / **WATCH (MOEX)** (section 3.4), which downloads the newest bars of all watched tickers and therefore triggers point 1;
3. when you click **Check now** on a row or **Check all** at the top;
4. once when the application starts (catch-up).

Each evaluation re-runs the frozen case from its start date up to now on the data that is in the database (**Check now** does not download anything). The fill convention is the same as in Backtest: a signal fills **at the close of the signal bar**, a stop fills at the stop level. The run's merged signals are then compared with what the watch already recorded:
- a new signal on a **closed** bar → **confirmed**, notified;
- a signal on a bar that has **not closed** → **provisional**, shown greyed in the feed, no pop-up; when the bar closes and the signal is still there it becomes confirmed and is notified then;
- a recorded signal that the run no longer produces → **retracted** (struck through); you are notified only if you had been told about it;
- running the same data twice changes nothing and notifies nothing.

Only ACTIVE watches are evaluated. A watch watches the **merged** result of all strategies of the case (the same position you see in Backtest), not each strategy separately.

### 2.4 The Watchlist tab

Three panels: **Watchlist** (the table of watches), **Notifications** (the inbox) and **Signal feed**. The tab refreshes on opening, every 60 seconds while it is visible, and whenever a new notification arrives. **↻ Refresh** reloads at once.

**Top buttons**
- **↻ Refresh** — reload the table, inbox and feed.
- **Check all** — queue every ACTIVE watch for a check on the current data: "Queued N active watch(es) for a check. The table refreshes when they finish." Shows **Queuing…** meanwhile; disabled when the watches could not be loaded.
- **Show closed (N)** — also list CLOSED watches (hidden by default; the button appears only when there are closed watches).

**Watch table.** Rows are grouped under a ticker heading. Clicking a row opens its run in the Strategy Backtester (section 2.7); the buttons in **Actions** do not.

| Column | Meaning |
|---|---|
| **TF** | Day, Week or Month |
| **Name** | Watch name; below it "case <name>" (with "(deleted)" if the source case was deleted later; the watch keeps working) and a red "N unread" pill |
| **Mode** | **C · wait entry** or **A · holding** (with "bought <day> @ <price>") |
| **Status** | ACTIVE, PAUSED, CLOSED or BROKEN (section 2.5) |
| **Model position** | FLAT, or `LONG since <day> @ <price>`; flag **seeded** = your own entry (mode A); badge **provisional** = the last signal is on a bar that has not closed yet |
| **Last signal** | BUY / SELL, bar day, price and its state (baseline / provisional / confirmed / retracted); "none" if there is none |
| **Next bar** | The trigger price(s) for the next bar (section 2.8), with **details** to expand the full card |
| **Health** | Data health (section 2.6) |
| **Linked** | When the watch was created (exchange time, ET / MSK) |
| **Trade start** | First day of the watch's trading window |
| **Actions** | Buttons depending on the status (below) |

Under a row, small lines may appear: "Last check failed: …" (red), warnings (amber), and the result of your last action, e.g. "Checked: 1 new, 1 confirmed, 0 withdrawn · now LONG since 2026-11-03 @ 581.20 · last bar 2026-12-04" or "A check is already running."

**Actions**

| Button | Shown when | What it does |
|---|---|---|
| **Pause** | ACTIVE | Stop evaluating; nothing is lost; its ticker stays in the daily WATCH download |
| **Resume** | PAUSED | Back to ACTIVE; the next check catches up on everything since |
| **Check now** | ACTIVE | Re-run the watch on the data in the database now (no download) |
| **Close** | ACTIVE or PAUSED | "I exited / stop watching." Asks for confirmation; the history is kept; **a closed watch cannot be resumed** |
| **Delete** | always | Asks for confirmation; deletes the watch **with its signal feed and notifications** |

While an action runs the row shows "working…".

### 2.5 Watch statuses

| Status | Meaning | What to do |
|---|---|---|
| **ACTIVE** | Evaluated after every download and on Check | — |
| **PAUSED** | Not evaluated; can be resumed | **Resume** when you want it back |
| **CLOSED** | You stopped it; kept for history, greyed, hidden unless **Show closed** | Create a new watch to start again |
| **BROKEN** | Its frozen setup can no longer run (for example a strategy of the snapshot no longer exists). You get one notification "watch broken: …": "The watch is BROKEN and is no longer evaluated; its history is kept. Create a new watch from a current case." | Create a new watch from a current case |

A closed or broken watch cannot be resumed ("A closed or broken watch cannot be resumed — create a new one.").

### 2.6 Health

Health answers: "if the watch is silent, does that really mean no signal?" Hover the cell for details (the ticker's last bar, the reference ticker's last bar, the last error).

| Health | Meaning | What to do |
|---|---|---|
| **● OK** | The ticker's latest daily bar is from the last completed session (or the last session was a holiday) | — |
| **⚠ Stale** | The ticker's data is older than the last completed session, while the market's reference ticker (SPY for US, SBER_MOEX for MOEX) has it: this ticker's download failed | Check the last download job in the Downloader; download the ticker |
| **⚠ Data not updated** | The reference ticker lacks that session too: the market's download did not run or failed | Check the **WATCH** schedule in the Downloader (enabled? last run status?); **Run now** |
| **✖ Error** | The last check failed (the message is in the tooltip and under the row) | Read the message; **Check now** after fixing the data |

Week and Month watches are judged by the daily bars too (weeks and months are built from days). A ⚠ or ✖ on any watch puts the **⚠** on the Watchlist tab in the header.

### 2.7 Opening a watch in Backtest

Click a watch row, a signal in the feed, or a notification. The app:
1. switches to the **Strategy Backtester** in Backtest mode;
2. fills the form with the watch's own frozen setup: ticker, timeframe, strategies and parameters, start date, end date = now, trade start, long-only, and in mode A the seeded position;
3. runs it once automatically;
4. when you came from a signal, focuses the chart on that signal's bar.

A blue banner shows **Watch run «name»** · mode, and either "Seeded position: LONG from <day> at <price>" (mode A) or "Starts flat · trading from <day>" (mode C). The result also shows "Seeded entry (your position): <time> @ <price>".
- If you then change anything in the form, the banner adds "Edited — the run may not match the watch." Changing the timeframe or ticker drops the watch context entirely.
- **Clear position** (mode A) runs without your seeded position.
- In Optimize mode the banner says "The seeded position is not used in Optimize."
- **✕** closes the banner and keeps the form.
- If a Backtest run is already in progress you get "A run is in progress in the Strategy Backtester — wait for it to finish, then open the watch again."
- If a signal was produced by a strategy that has since been removed from the app, no chart opens; the message explains it and offers **Open case #<id>** to load the source case instead (or "Case #<id> no longer exists").

Because the run uses the same data and setup, the trades you see in Backtest are the ones the watch reported (as long as the form is not edited).

### 2.8 Next bar: the trigger prices

**Purpose.** For each watch the app estimates, from the last **closed** bar, at which price the next bar would make the model act: buy if the watch is FLAT, sell if it is LONG. This lets you place an order or set an alert in advance instead of waiting for the notification after the close.

**What the numbers mean.** "BUY if close > 780.00" means: if the next bar **closes** above 780.00, the rule fires on that bar and the backtest fills at that close. It is not a price forecast, and it looks exactly one bar ahead. The estimate is made with everything known at the close of the last closed bar (the "basis bar"); indicators that include the next bar's own close (for example a moving average) are solved for that close.

**The Next bar column** shows the line closest to the current price in a short form, coloured by side:
- `BUY > 780.00 (+1.2 %, +0.8 ATR)`, `SELL < 742.10 (…)`, `stop < 649.01 (…)`, `TP > 820.00` (take profit); the bracket is the distance from the basis close in percent and in ATR multiples;
- **+N** = N more lines; **partial** = some strategies could not be fully estimated; **as of <day>** = an older estimate kept because the latest check did not produce a new one (the latest check failed, or a newer bar closed after it);
- a sentence instead of a price when there is no line, e.g. "— no setup", "no sell possible", or a status text;
- hover for the full sentence: "Next bar (2026-12-08): SELL if close < 742.10 · stop: SELL if low < 649.01", with "From the <day> close (LONG)".

**The card (details).** Click **details** (then **hide**) to open the full card under the row:
- Title **Next bar** with the expected date ("2026-12-08", "week of …") and "(in progress)" if that bar is already forming; a **now <price>** badge with the latest price when it is.
- **State at <day> close (<close>): FLAT / LONG @ <entry>** (with "(your entry)" for a seeded position), the run kind (watch run, trading from …) and the **ATR**.
- The lines, one per row: a side tag (**BUY**, **SELL**, **veto**, **info**), the sentence, a quality badge, the distance from the basis close, and for an in-progress bar "now 768.30: 2.90 below the line". For a constructed strategy the rule the line comes from is shown, e.g. "· R2 Sell: close is below the entry's stop".
- **What actually happened on <day>** — after the next bar has closed: BUY / SELL / no action, which line fired, and the bar's O H L C.
- **Execution:** the reminder of how to act on the lines (below).
- **▸ Per strategy (N)** — each strategy's own estimate within the merged position.

Line kinds:

| Sentence | Meaning |
|---|---|
| **BUY if close > X** / **SELL if close < X** | Fires if the bar closes beyond X; fills at the close |
| **stop: SELL if low < X** | Intrabar stop: fires as soon as the price touches X during the bar, fills at X in the backtest; marked **intrabar stop**. A gap through it fills worse in reality |
| **take profit: SELL if …** | A take-profit exit |
| **stop: SELL if low < X (rises to high × f on a high above Y)** | A trailing stop that moves up when the bar makes a new high above Y |
| **… and low ≤ Y** | Extra condition on the same bar (for example a retest touch) |
| **vetoes buys if close < X** | A filter that would block any buy if the close is beyond X |
| **BUY possible only if …** | Only a necessary condition: outside this range a signal is possible but not promised |
| **info: …** | Informational, not a trigger |

Quality badges:

| Badge | Meaning |
|---|---|
| (none) | Exact: the level is already fixed (a zone, a stop, a previous high / low) |
| **≈ solved from SMA** | Exact inverse of an indicator rule that includes this bar's own close; as exact as a fixed level up to rounding |
| **conditional** | Exact threshold, but it trades only if the extra intrabar condition shown also holds |
| **approximate** | A numerical estimate; it depends on things the price alone does not decide (for example volume) |
| **only possible outside** | No signal while the close stays inside the band; outside it a signal is possible, not certain. Shown as "no signal possible if close stays within [A, B]; possible only if close < A or > B" |

Sentences when there is no price line:

| Text | Meaning |
|---|---|
| **BUY at any price** / **SELL at any price** | The rule fires on the next bar whatever the price |
| **no buy possible** / **no sell possible** (with a reason) | Nothing can fire on the next bar (no armed setup, a veto, …) |
| **not estimable** (with a reason) | This strategy's decision on the next bar cannot be computed in advance; you learn it only after the bar closes. Examples: a rule uses an indicator that has no next-bar estimate (such as the Kairi index), or the last bar is cut at the end date |
| **partly estimable: the lines come from the rules that can be estimated; not estimable — …** | Some rules of a constructed strategy give lines, one does not: the shown lines are real, but the missing rule may also act |
| **a signal is possible at any price** | A strategy may act on the next bar but no price can be given |
| **unavailable** | No estimate for this strategy |
| **N/A — benchmark** | Buy-and-hold benchmark: it gives no signal in a merged run |
| **partial: …** | The merged result misses some strategies' contribution; the text names them and whether they could add a signal or block part of the shown range |
| **No closed bar yet — nothing to estimate from.** | — |
| **Trading window opens <day>** | The watch's trading window has not started on the next bar |
| **The next-bar estimate failed.** | Shown in red with the reason |
| **Short positions are not estimated in v1.** | — |

**Execution note** (shown on the card): "Close-based lines: act at the close (MOC / last minutes) if the price is beyond the line; a stop order at a close-based line is a different rule. Intrabar stops (marked) can be placed as stop orders; a gap through them fills worse than the backtest."

In practice: for a close-based BUY line, check the price shortly before the close and buy near the close (for example with a market-on-close order) if it is beyond the line. A stop order placed at a close-based line would fire intraday and is not what the backtest tested.

The same card appears under a Backtest result (see [backtest.md](backtest.md#42-summary-tab)).

### 2.9 Warnings when creating a watch (and under a row)

| Text (gist) | Meaning | What to do |
|---|---|---|
| The case was adjusted to the current strategies | Some saved parameters no longer exist or changed; the watch uses the current ones | Check the setup in Backtest |
| Short warm-up before the trading window | Little history before the trade start; levels / channels / averages may be immature at first | Use a case with an earlier start date |
| CausalChannelBreakout does not take part in exiting the seeded position | Mode A: that strategy will not sell your position | Make sure another strategy or a stop can exit |
| The entry price is outside the bar's low..high — a typo? | Your mode-A price is outside that day's range | Check the price; delete and recreate if wrong |
| The strategy would already have sold since your entry: the watch is FLAT and waits for a new entry | Mode A: the model exited after your purchase date | Decide yourself whether to sell |
| The model entered on today's bar; you will be told about the exit | Mode C: the entry is on the link day | — |
| A watch of the same case, ticker, timeframe and mode already exists | Duplicate | Delete one if not intended |
| … causality was not verified … signals may repaint | A strategy of the case is not verified to use only past data | Treat signals with care |
| The WATCH download schedule of this market is disabled — the watch will not update by itself | The daily WATCH schedule is off | Enable it in the Downloader |
| The ticker's data is outdated; the WATCH download will update it | Latest bars missing | Wait for the daily run or click **Download … now** |
| The ticker has no hourly history: the forward-only WATCH download will skip it. Download the history once. | The daily update only adds new bars to existing history | Click **Download <ticker> hourly history** |
| No bars in the trading window yet — waiting for data. | — | Wait for the next download |
| US 2Y yield not loaded for <days>: the conditions that read it were not evaluated on N bars (<from> to <to>). | The yield of a day these bars need is not loaded. On these bars no rule with such a condition can fire, neither Buy nor Sell: a Sell rule that uses the yield does not close the position. Other rules work as usual. A silent watch does not mean "no signal" here | Load the yield: **Load now** in the **Rates** block of the **Downloader** ([Rates](#36-rates)), then **Check now** on the watch. The warning stays under the row until a check finds the values |

Errors that stop creation: the case no longer exists; an hourly or 5-minute case; case not long-only; a strategy of the case no longer exists; the entry date after the exchange's today or outside the case's data range; a non-positive price; no exit source for a held position; name longer than 128 characters.

### 2.10 Notifications and toasts

**Inbox (Notifications panel).** One entry per evaluation that has something to say, newest first (the last 50). The title reads like "SPY DAY · BUY 2026-12-04 @ 581.20 (+1 more)". The body lists every newly confirmed signal (action, bar, fill and close, bar change in %, next open, reason, flags), every retracted signal ("Signal retracted: … - the strategy no longer produces it"), the reminder "Signals are on the bar's close: act at the next session." and the model position afterwards. The grey line shows the kind, ticker, timeframe, watch name and time.

Kinds: **New signal**, **Signal withdrawn**, **Watch broken**, **Info** (an informational notice without a new signal, for example after a change of how channel strategies work, when the history was re-baselined without notifications). An **Info** entry titled "SPY DAY · Conditions not evaluated: interest rate missing" means that the US 2Y yield of a needed day is not loaded, so a signal of the conditions that read it may have been missed: load the rates and check the watch again (section 2.9). It is sent once, when the values start to be missing: not when the watch is created (the warning is shown there) and not again while the warning stays. If the same check also reports a signal, there is no separate entry: the text about the missing yield is in the signal's notification.

- Click an entry to open the watch run in Backtest, focused on the newest signal of that entry; this also marks it read.
- **Mark read** (per entry) and **Mark all read**. The header badge counts unread entries.

**Toasts.** New notifications also pop up at the top right of any tab (checked about once a minute and when you return to the window). A toast stays until you close it. Clicking its text opens the Watchlist and marks it read; **✕** only hides it (it stays unread); **Close all** hides all. A reload does not show old toasts again.

### 2.11 Signal feed

All signals recorded by the watches, newest bar first (up to 200). Filters: **Watch** (**All watches** or one watch) and **Show BASELINE**. Click a row to open the watch run in Backtest focused on that bar.

| Column | Meaning |
|---|---|
| **Bar** | Signal bar (day; for Week and Month the bar of the week or month) |
| **Watch** | Ticker, timeframe, watch name |
| **Signal** | BUY or SELL |
| **Price** | The backtest fill: the close, or for a stop exit the stop level with "stop level; close …" below |
| **Bar change** | close / previous close − 1. Red and bold above ±20 %: "Unusually large move — a split? Check before acting." |
| **Next open** | Open of the next bar: an estimate of your real fill |
| **State** | baseline / provisional / confirmed / retracted, plus flags |
| **Reason** | Plain-English reason of the signal (hover for the full text) |
| **Seen** | When the watch first saw it, and "confirmed …" / "withdrawn …" times (exchange time) |

Signal states: **baseline** (already visible when the watch was created; never notified; muted), **provisional** (bar not closed; grey), **confirmed** (closed bar, notified), **retracted** (no longer produced; struck through).

Flags:
- **late** — "Appeared on a bar older than the last closed bar of the previous check (the past was repainted)". Usually caused by a data correction or a split.
- **superseded** — "A later signal of the same check replaced it — see the latest one".
- **reappeared** — "Withdrawn earlier, back again".

"Prices are the backtest fill at the signal bar's close (or the stop level). Act at the next session. Times are exchange-local."

### 2.12 Watchlist messages

| Message | Meaning / what to do |
|---|---|
| "No watches yet." | Create one from a saved case |
| "The backend does not serve the watch API (404) — it may be an older build. Restart the backend with the Signal watch feature." | The server does not offer watches; ask the administrator |
| "Could not load watches: …" | Server unreachable or error; **↻ Refresh** later |
| "A check of this watch is already running." | Wait; the table refreshes |
| "The watch is not active (paused, closed or broken)." | Only ACTIVE watches can be checked |
| "The watch or its signal no longer exists …" | It was deleted meanwhile |

---

## 3. Downloader

**Purpose.** Load price history into the app and keep it current. Everything else (backtests, charts, screener, watches) reads only the data stored here.

The tab has five parts: **Download prices** (the form), **Download job** (progress of the running or last job), **Scheduled jobs**, **Rates** (interest rates, section 3.6) and **Data check**.

### 3.1 What data exists

- **Markets**: US and MOEX. MOEX tickers are stored with the suffix **_MOEX**; in the Downloader form you type them without it (for example `SBER`), elsewhere in the app they appear as `SBER_MOEX`.
- **Timeframes**: **5 Min**, **Hour**, **Day** are downloaded ("Raw download granularity; higher timeframes are aggregated from it."). Week and Month are always built from the daily bars, and daily bars from hourly ones where hourly data exists. So downloading Hour updates Hour, Day, Week and Month.
- **Indicators** stored with the prices: SMA, ATR, RSI, HV, Trend. They are recalculated after each download for the affected bars.
- **Sources** (as named in the **Source** list):

| Source | Market | Timeframes | History limit |
|---|---|---|---|
| **Yahoo (yfinance)** | US | 5 Min, Hour, Day | 5 Min ≈ 60 days back, Hour ≈ 730 days back, Day no known limit |
| **Twelve Data** | US | 5 Min | — |
| **Alpha Vantage** | US | 5 Min | — |
| **TradingView** | US | 5 Min | — |
| **MOEX ISS** | MOEX | Hour | — |

A timeframe the chosen source cannot serve is shown as "(not supported)" and cannot be picked.

### 3.2 Download prices (manual download)

**How to**
1. Choose **Market** (US or MOEX).
2. Choose a **Portfolio** (a named list of tickers). Type to filter the list; only a picked name is accepted. The tickers of the portfolio fill **Tickers**, and the portfolio's default source is selected.
3. Edit **Tickers** if needed: type a ticker and press Enter or comma (several at once separated by spaces / commas work), remove one with its ×, Backspace in the empty field removes the last one, **reset to portfolio** restores the saved list. Your edits are used by **Download** right away; to keep them for later, save them (see "Your own portfolios" below).
4. Check **Source** and **Timeframe**.
5. Set **From** and optionally **Specify end date**.
6. Tick the **Indicators** to recalculate.
7. Click **Download**. The button shows **Downloading…**; **Cancel** appears next to it.

**Fields**

| Field | Meaning | Default | Effect |
|---|---|---|---|
| **Market** | US / MOEX | US | Lists the portfolios and sources of that market; dates use that exchange's today |
| **Portfolio** | Named ticker list | the one you used last in this market (or the first) | Fills Tickers and the default source. Portfolios marked **auto** are built by the app: WATCH_US and WATCH_MOEX from your active and paused watches, UNIVERSE_US from the screener's universe |
| **Tickers** | Tickers to download | the portfolio's tickers | "N tickers" below the field, with "unsaved changes" when the list differs from the saved one; a different order counts too |
| **Source** | Data provider | the portfolio default, marked "(portfolio default)" | Which provider is asked |
| **Timeframe** | Raw granularity | Day | Higher timeframes are rebuilt from it |
| **From** | How far back the history should reach | 1 January of the current year | Older bars are added in front of what is stored ("Historical backfill target: older bars are prepended"). For 5 Min: whole months only, so From is effectively rounded down to the 1st of its month |
| **Specify end date** / **To** | Last day to download | off = "Downloads up to today." | Hidden for 5 Min (it always goes to today) |
| **Indicators** | SMA, ATR, RSI, HV, Trend | all ticked | Which stored indicators are recalculated |

**Behavior**
- For every ticker the app looks at what is already stored and fetches only what is missing: older history back to **From**, and new bars up to today (or **To**). Existing bars may be updated if the source corrected them.
- Only one download job runs at a time across the app (including scheduled jobs and refills). Starting another shows "A download is already running — showing that job." and attaches to it.
- History limit warning: if **From** is earlier than the source keeps (for example Hour from Yahoo), an amber box says "<Source> keeps only ~730 days of hourly history; data before <date> will not be requested and the backfill will stop there. Use Day for older history." with a **Use last N days** button. It also warns that "a forward update of a ticker whose latest Hour bar is older than <date> fails with "would leave a gap — use another source or timeframe"": the app refuses to add new bars when that would leave a hole between the stored history and the new data.
- **Cancel**: "Cancel requested — the stage in progress finishes first, remaining tickers are cancelled." Data already saved is kept.

Form errors: "Add at least one ticker", "Select a source", "<Source> cannot serve <TF>", "From date is required", "From must be on or before To", "From cannot be in the future".

#### Your own portfolios

A portfolio is a saved, named list of tickers of one market. You can change, create and delete every portfolio except the **auto** ones. The buttons are under **Tickers**; they are off while a download runs.

**How to**
- *Change a portfolio:* choose it, add or remove tickers, click **Save**. The saved list is replaced. A ticker you have typed but not confirmed with Enter is saved too.
- *Change the order of tickers:* remove a ticker with its × and type it again: it goes to the end of the list. Then click **Save**. The order is saved with the portfolio, so a new order alone counts as an unsaved change.
- *Create a portfolio:* click **New…** next to **Portfolio**, enter **Name** and **Tickers**, click **Create**. The new portfolio belongs to the chosen **Market** and becomes the selected one.
- *Copy a portfolio:* choose it, edit the tickers if you like, click **Save as new…**, enter a **Name**, click **Create**. The original stays as it was saved.
- *Rename a portfolio:* make a copy under the new name, then delete the old one.
- *Delete a portfolio:* click **Delete**, then **Confirm delete**. This cannot be undone. Only the list is deleted: downloaded prices stay.

**Rules**
- A name has up to 40 letters, digits, _ and -; it is stored in capital letters, and spaces become _. It must be unique across both markets and cannot start with WATCH_ or UNIVERSE_ (kept for auto portfolios).
- A portfolio holds 1 to 500 tickers. The app does not check that a ticker exists: a misspelled one fails later, in the download.
- An auto portfolio cannot be saved or deleted: "Built automatically. Use Save as new to keep your own copy." The copy is an ordinary portfolio and no longer follows the watches or the universe.
- A portfolio used by a scheduled job, even a disabled one, cannot be deleted. The line under the buttons names the job: "Used by the scheduled job "<name>". To delete the portfolio, delete that job first."
- If you choose another portfolio or market, or click **New…**, with unsaved changes, the app asks first: **Keep editing**, **Discard changes** or **Save and continue** (not offered when the list cannot be saved, for example for an auto portfolio). Leaving the Downloader tab or reloading the page drops unsaved changes without asking.

**What a change affects**
- Scheduled jobs use the saved list from their next run; a run in progress keeps its tickers. A new ticker without history is skipped by scheduled runs: click **Download** once to load its history.
- The daily universe update refreshes ATR, RSI, HV and Trend only for the universe tickers that are in at least one portfolio. If you remove such a ticker from its last portfolio (or delete that portfolio), the daily refresh of these indicators stops for it, unless another scheduled job covers it. Its prices and the moving averages your screener filters need are still updated.

**Messages**

| Message | What to do |
|---|---|
| ""<name>" was changed in another window. Your list is still on screen." | Nothing was overwritten. **Load saved list** replaces your tickers with the saved ones; to keep yours, click **Save as new…** |
| ""<name>" no longer exists: it was deleted in another window. …" | Click **Save as new…** to keep the list on screen |
| "… failed: the backend did not answer. Your tickers are still on screen; try again." | The server is not reachable; try again when it is back |
| The name already exists, or a ticker or the name is not valid | Correct it and try again; what you typed stays on screen |

### 3.3 Download job panel

Shows the running job, or the last one. Before any job: "Configure and press Download to fetch prices and recalculate indicators".

- Header: **Download job**, its status badge, "Scheduled: <name>" for a scheduled run (hover: "Forward-only: no backfill"), "Refill: <ticker>" for a refill, the job id; below it market · source · timeframe · from → to.
- Totals: "D / N done · F failed", "Bars new … / updated …", "Elapsed …".
- Per ticker table: **Ticker**, **Status**, **Stage** (the step in progress, for example the download, aggregation into higher timeframes or an indicator name), **Bars (backfill / new / updated)**, **Elapsed**, **Error / note** (including "Backfill stopped at <date>: <reason>" when the source had no older data).
- **Log (N lines)** — the detailed log, collapsible.

Job statuses: **QUEUED**, **RUNNING**, **DONE**, **FAILED**, **CANCELLED**, and **LOST** = "The job was lost — the backend restarted. Data saved before the restart is kept; run the download again to finish."

Ticker statuses: **QUEUED**, **DOWNLOADING**, **CALCULATING** (indicators), **DONE**, **FAILED**, **CANCELLED**, **SKIPPED** (nothing to do, for example a scheduled update of a ticker that has no history yet).

"Cannot reach the backend, retrying… (…)" appears while the server is unreachable; the panel keeps polling.

When a job finishes, the watches of the affected tickers are checked automatically (section 2.3).

### 3.4 Scheduled jobs

**Purpose.** Update tickers automatically every trading day. "US runs Mon–Fri, MOEX every night. Updates to today; does not backfill — load history once with Download above. If the time has already passed today and today's run has not happened, it runs right away."

**How to create one**
1. Choose **Market**.
2. Tick one or more **Portfolios** (each shows its ticker count; hover for the list). Below: "N portfolios, M unique tickers". A portfolio you save, create or delete in the form above is updated here at once.
3. **Source**: picked automatically from the portfolios' common default. If the ticked portfolios default to different sources, the field says "The portfolios default to X and Y: choose a source."
4. **Timeframe**: default Hour.
5. **Time** in the exchange's clock: US default **16:35 ET (New York)** "after the 16:00 close + 30 min settle"; MOEX default **00:15 MSK (Moscow)** "after the evening session (close 23:50 + 20 min settle); a run after midnight covers the previous day's session".
6. Click **Create job**. "Created "<name>"."

**Schedule list**

| Column | Meaning |
|---|---|
| **Name / portfolios** | Name, market, portfolios, ticker count, warnings. **system (WATCH)** marks the schedules the app creates for watches: "It can be disabled, not deleted." |
| **Source · TF** | Source ("(default)" if the portfolio default) and timeframe |
| **Time** | Run time, ET or MSK |
| **Next run** | Next start, "now" if due, "—" when disabled; for MOEX "(session <date>)" = the trading day the run will cover |
| **Last run** | Time and status badge; for retries "attempt a/b, next retry hh:mm"; "running on <computer>" if another server instance runs it; the message of a non-DONE run; "Run now: <status> <time>" for a manual run |
| **Enabled** | On / off switch |
| **Actions** | **Run now** — "Start a forward-only run now (does not use up the scheduled run)"; **Delete** (not for system schedules), with a confirmation: "A download it already started keeps running." |

The list refreshes every 30 seconds; when a scheduled job starts on this server the job panel attaches to it.

Scheduled runs are **forward-only**: they add new bars to existing history and never backfill. A ticker with no history is skipped; download its history once manually.

A job remembers the names of its portfolios, not their tickers: every run (and every retry) reads the lists as they are saved at that moment. After you add a ticker to a portfolio, the job includes it from its next run; load the ticker's history once with **Download**.

**System WATCH schedules.** Besides your own schedules the list can contain app-made rows marked **system (WATCH)**, for example one for the screener's universe portfolio (UNIVERSE_US, 17:30 ET). The app keeps one watch schedule per market: **WATCH (US)** at 16:45 ET and **WATCH (MOEX)** at 00:30 MSK, timeframe Hour, using the auto portfolios WATCH_US / WATCH_MOEX (tickers of your ACTIVE and PAUSED watches). You may disable it or change its time, but then watches stop updating by themselves (the watch shows the warning "The WATCH download schedule of this market is disabled…" and health **Data not updated**).

Schedule statuses (**Last run**):

| Status | Meaning |
|---|---|
| **QUEUED** / **RUNNING** | Starting / in progress |
| **DONE** | All tickers fine |
| **PARTIAL** | Finished, some tickers failed (listed in the message) |
| **FAILED** | Every ticker failed; or "gave up after N attempts" |
| **RETRY_PENDING** | A failed or lost run will be retried: after 60 minutes, up to 4 attempts per day, never after that day's slot is over |
| **WAITING** | Due, but another job holds the downloader; it starts when that job ends |
| **MISSED** | It waited the whole day and never got to start: "not started on <date>: another job held the downloader" |
| **CANCELLED** | Cancelled by the user |
| **LOST** | The server stopped during the run; retried at once |

### 3.5 Data check: gaps, delete, refill

**Purpose.** "Find gaps in a ticker's stored history (trading calendar = SPY for US, SBER_MOEX for MOEX) and either refill the missing days from a source (probe first, nothing is written until Apply) or delete one side of a gap. The smaller side is usually the one to delete; both bar counts are shown."

**How to find gaps**
1. **Ticker (as stored)**: type it with the suffix for MOEX (the list offers the tickers of the download form).
2. Click **Find gaps** (**Scanning…**).
3. For each timeframe (5 Min, Hour, Day, Week, Month): "<first bar> … <last bar>, N bars" or "no data", and **no gaps** in green, or a gap table.

A gap is a run of trading days on which the reference ticker has a bar and this ticker does not. Before the reference ticker's own history begins, a Monday–Friday calendar is used and the gap is marked **weekday calendar** (it may be an exchange holiday). SPY and SBER_MOEX are the reference calendars and never show their own gaps ("… is the reference calendar and never shows its own gaps.").

Gap table: **From (last bar before)**, **To (first bar after)**, **Missing trading days**, **Bars before**, **Bars after**, **Actions**.

**Delete one side of a gap** (useful when an old, isolated piece of history is wrong or orphaned):
1. Optionally tick **cascade to higher timeframes**.
2. Click **Delete before** (every row of that timeframe before the gap's end) or **Delete after** (every row after the gap's start).
3. A confirmation shows how many rows will be deleted per table. "Deleting before a gap also removes all indicator rows of that timeframe; the next Download rebuilds them over the remaining history."
4. **Confirm delete (N rows)** or **Cancel**. Afterwards the gaps are re-scanned.

Deleting and refilling are disabled while a download job runs ("A download job is running — deleting is disabled until it finishes. Find gaps still works.").

**Refill missing days** (**Refill…** on a gap, **Refill all gaps of this TF…**, or **Refill days…** for a reference ticker). Week / Month gaps show "refill via a lower timeframe": they are rebuilt from Day.

"Step 1 — **Probe** asks the source for the missing days and writes nothing. Step 2 — **Apply** inserts exactly what the probe showed (existing rows are never overwritten); higher timeframes are aggregated and indicators recalculated. Partial days are only reported, not refilled."

1. **Fill timeframe**: the timeframe to fill, with its gap count; "(lowest)" marks the smallest timeframe that has gaps. Filling at a higher one leaves the gap in the lower timeframe (amber note).
2. **Source**: a specific source, or "Market default (backend picks one that can serve <TF>)". Sources that cannot reach those days are disabled with the reason.
3. Tick the gaps to probe ("Gaps to probe: n / N selected").
4. **Probe**. The result per gap: days with bars / expected, a **neighbour check** comparing the source's bars of the stored neighbouring days with the stored ones (**OK** ≤ 0.2 % difference; **SUSPECT** ≤ 2 %; above 2 % refused, no override), flags for a price jump at the gap above 10 % and for unusual volume, and a verdict.
5. In **Apply** tick what to write: "apply N full days", "accept SUSPECT scale (0.2–2 %) and apply …" or "accept unverified (no neighbour bars to compare) and apply …". Partial days are never written.
6. **Apply**. It runs as a download job in the job panel and ends with a **Refill report**: rows written per table, indicator rows rewritten, the first affected bar per timeframe, days skipped because another job filled them meanwhile, and **Affected saved objects of this ticker** (saved cases: "stored result summary is stale — re-run to update"; parameter profiles: "fitted on the old data"; signal watches: "re-evaluated automatically"; screener runs: "historical runs stay as they were"). The gaps are then re-scanned.

A probe is valid for 30 minutes ("The probe expired (30 min) — run a new probe.").

For the reference tickers (SPY, SBER_MOEX) you enter the days yourself ("Days to refill (yyyy-MM-dd, one per line or comma-separated)"), can load a **Hint list** ("Days where ≥ 50 % of the market's tickers have a bar and <ticker> does not"), and must tick the confirmation that refilling it changes the trading calendar of every ticker of that market.

### 3.6 Rates

**Purpose.** Shows whether the interest-rate data is current. "One value a day, loaded automatically. Used by conditions and the Indicators Chart." You normally do nothing here; look at it when a rate is missing or old.

| Series | What it is |
|---|---|
| **US 2Y yield** | The yearly return of a 2-year US government note at that day's price |
| **US Fed rate (upper bound)** | The upper end of the range the US central bank sets for overnight money |
| **Russia 2Y yield (OFZ)** | The yield of 2-year Russian government bonds |
| **Bank of Russia key rate** | The main rate of the Russian central bank |

**Columns**
- **Used in**: where the series can be used. "conditions, chart": in the conditions of strategies and filters, and on the [Indicators Chart](indicators-chart.md#us-2y-yield). "chart": only drawn on that chart, [for information](indicators-chart.md#rates-information-only); a problem with it never affects a run.
- **Last value**: the value in % a year and its date. For the two central-bank rates the date is the day the rate took effect, so an old date is normal while the rate does not change.
- **Last check**: when the app last asked the source, **ET** for the US series and **MSK** for the Russian ones.
- **Status**: see below.

| Status | Meaning |
|---|---|
| **up to date** | The last expected value is stored |
| **not published yet** | The source has not published the value of that day yet; the usual time is shown when known. Nothing is wrong: the app asks again by itself |
| **behind** | A value that should exist is not stored: "value of <date> is missing", or "no value after <date>". Click **Load now** |
| **loading** | New values are being loaded |
| **loading history** | Older values are being loaded, see below |
| **paused** | You paused the history load |
| **failed** | The source did not answer or sent something unusable. The line gives the reason, the time and the next automatic try. "Stored values are kept" |
| **value refused** | The source sent a value that cannot be right. "It was not stored" |
| **not loaded yet** | Nothing has been loaded so far |
| **off** | A Russian series while **Load Russian rates** is not ticked. Its last value and check are greyed: they are kept, not updated |

**How to**
- **Load now** asks the sources of all series for new values, except the Russian ones while they are switched off. **Try again** on a failed or refused row asks for that series only.
- **Load Russian rates**: "Off: both Russian series are neither loaded nor offered on the chart. Stored values are kept." Tick it again to go on.

**History of the Russia 2Y yield.** It is loaded day by day, the newest days first, so the first load takes long. It starts by itself, runs in the background and goes on after a restart of the app. The bar shows "1,240 of about 3,270 days, back to <date>"; the time left appears once the speed is known. "3 days skipped" means that the source repeatedly gave no answer for those days; the app goes on with the others and asks for the skipped ones again later. **Pause** stops it, **Continue** goes on from the same day. It does not block price downloads and is not shown under **Download job**.

If the block shows "Cannot read the state of the rates, retrying…", the server is unreachable or answered with an error; the app asks again by itself, and the last known state stays on screen.

The sources, and the notice a source asks for, are listed at the bottom of the block.

---

## FAQ

**How do I get notified when my strategy buys or sells?**
Save the case in the Strategy Backtester (Day, Week or Month, **Long only** ticked), click **Watch** next to it, choose a mode and click **Create watch**. Notifications appear in the Watchlist inbox, as a badge on the Watchlist tab and as toasts.

**Why is the Watch button grey?**
The case is hourly or 5-minute, or not long-only; the tooltip says which. Re-run on Day, Week or Month, tick **Long only** and save the case again.

**I already own the stock. Which mode?**
**A · I already hold it**, with the day and price you bought. The watch then tells you when the strategy would sell.

**The watch shows no new signals for days. Is it working?**
Look at **Health**. **OK** means the data is current and the model simply has not acted; check the **Next bar** column for how far the price is from a trigger. **Stale**, **Data not updated** or **Error** mean the silence is not reliable; see section 2.6.

**When does a watch check for signals?**
After every download job that touches its ticker, in particular after the daily WATCH download (US 16:45 ET, MOEX 00:30 MSK), when you click **Check now** or **Check all**, and once when the application starts.

**What is the difference between provisional and confirmed?**
Provisional = the signal is on a bar that has not closed yet and may still disappear. Confirmed = it is on a closed bar; you are notified then.

**Why was a signal withdrawn (retracted)?**
A re-run on newer or corrected data no longer produces it, usually because of a data correction, a split, or because it was on a bar that had not closed. If you had been notified about it, you get a "Signal withdrawn" notification.

**What does "late" mean on a signal?**
It appeared on a bar that was already closed at the previous check, so the past changed (data correction, split). Check the data before acting.

**At what price should I act?**
The watch price is the backtest fill at the signal bar's close (or the stop level). In practice you act at the next session; **Next open** shows what that would have cost. To act on the same bar, use the **Next bar** trigger prices before the close.

**What does "BUY if close > 780.00" mean?**
If the next bar closes above 780.00, the strategy buys on that bar at its close. It is a condition on the close, not a stop order. Only lines marked **intrabar stop** can be placed as stop orders.

**Why does Next bar say "not estimable"?**
That strategy's decision on the next bar depends on something that cannot be computed in advance (for example a rule with an indicator that has no next-bar estimate, or a bar cut at the end date). You will only learn it after the bar closes. "partly estimable" means the shown lines are real but one rule is missing.

**Can I change the parameters of a watch?**
No. The setup is frozen. Close or delete the watch, change the case, save it, and create a new watch.

**What is the difference between Pause, Close and Delete?**
Pause stops checking and can be resumed. Close ends the watch for good but keeps its history. Delete removes the watch with its signals and notifications.

**Why does my ticker have no data or no recent bars?**
It has never been downloaded, or its last download failed. Download it in the Downloader tab, then check the job's per-ticker status and error.

**Why is an interest rate missing or old?**
Look at **Rates** in the **Downloader** tab. **not published yet** means wait; **behind** means click **Load now**; **failed** shows the reason and the next automatic try. An old date of a central-bank rate is normal: it is the day the rate last changed.

**Why can't I download hourly data from 2020?**
Yahoo keeps only about 730 days of hourly and 60 days of 5-minute history. Use **Day** for older history.

**I created a schedule but the ticker is SKIPPED.**
Scheduled runs only add new bars to existing history. Download the ticker's history once with **Download**.

**Why is the Download button disabled?**
A download job is running (only one at a time), the options are still loading, or no source is available for the market.

**How do I download a new ticker?**
Open the **Downloader** tab, choose the **Market**, pick any **Portfolio**, then in **Tickers** remove the ones you do not need and type the new ticker followed by Enter (this does not change the saved portfolio unless you click **Save**; MOEX tickers without the `_MOEX` suffix, for example `SBER`). Keep the **Source**, choose **Day** as **Timeframe**, set **From** as far back as you want the history to reach, and click **Download**. Follow it in the **Download job** panel; when its row is **DONE** the ticker can be used in every tab.

**How do I add a ticker to a portfolio for good?**
In the **Downloader** tab choose the **Portfolio**, type the ticker in **Tickers** and click **Save**. Then click **Download** once to load its history; after that the scheduled jobs that use the portfolio keep it current.

**Why can't I delete a portfolio?**
A scheduled job uses it (the line under the buttons names the job: delete that job first), or it is an **auto** portfolio, which the app builds itself.

**Why did a ticker fail to download?**
Look at its row in the **Download job** panel: the **Error / note** column says why. Common causes: the ticker is misspelled or the chosen source does not know it, the source cannot serve that timeframe or that far back (section 3.1), or the "would leave a gap" refusal (next question). Fix the ticker or choose another **Source** or **Timeframe** and download again; tickers that were fine are not affected.

**Why did a download stop with "would leave a gap"?**
The app refuses to add new bars when that would leave a hole between the stored history and the new data, typically for **Hour** from Yahoo when the ticker's latest stored hourly bar is older than the ~730 days Yahoo keeps. Download **Day** instead, or use another source for that timeframe.

**How do I keep my data up to date every day?**
Create a scheduled job (section 3.4): **Scheduled jobs** → tick the portfolios, keep the suggested time, **Create job**. It adds the new bars after each trading day. It does not load old history: download each new ticker's history once with **Download** first, or it shows **SKIPPED**.

**Do I need to download WEEK and MONTH bars?**
No. Only 5 Min, Hour and Day are downloaded; weekly and monthly bars are always built from the daily ones, after every download.

**What does "Backfill stopped at <date>" mean?**
The source had no bars older than that date, so the history starts there even if **From** is earlier. Usually the ticker simply did not trade before (a newer listing), or the source keeps no older data for that timeframe.

**A ticker has a hole in its history. How do I fix it?**
Use **Data check** (section 3.5): type the ticker, click **Find gaps**, then **Refill…** on the gap: **Probe** shows what the source has for the missing days (nothing is written), **Apply** writes it. If an old, isolated piece of history is wrong, **Delete before** removes everything before the gap instead.

**Why are the times in New York time when I am in Europe?**
All times are exchange-local: ET for US tickers, MSK for MOEX tickers, whatever your computer's time zone.

**What is "Data not updated" vs "Stale"?**
Stale: only this ticker failed to update (the reference ticker SPY / SBER_MOEX has the session). Data not updated: the whole market's download did not run or failed; check the WATCH schedule.

**How do I switch to the dark theme?**
Click **Dark** at the right of the header (or **System** to follow your operating system).
