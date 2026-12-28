# User guide

**Trading Strategy Backtester** is a stock screener and strategy backtesting platform for the US market (NYSE / NASDAQ stocks and ETFs) and the Moscow Exchange (MOEX). It downloads daily, weekly, monthly, hourly and 5-minute price history, draws it with indicators, price channels and support / resistance zones, runs built-in and self-built trading strategies over that history, searches for the best parameters, screens a universe of about 200 tickers every day, and watches saved strategies on fresh data so you are told when they buy or sell.

## Which section answers what

| Section | Topics | Typical questions |
|---|---|---|
| [backtest.md](backtest.md) — **Strategy Backtester** | How a run works (one share, fill at the close of the signal bar, signal merge, long / short leg, trade start and warm-up); Backtest, Optimize and Signals modes; objectives; overfitting; parameter stability and screening; results (chart, Summary, Performance, Trades); saved cases | "How do I run a backtest?" · "Why 0 trades?" · "Why did it not enter on that bar?" · "Which objective should I optimize for?" · "What is Calmar / Complex Yield?" · "How do I save a case?" |
| [constructor.md](constructor.md) — **Strategy Constructor** | Templates; rules and signal types; comparisons, operands and indicators; operand timeframes; Min channel width; channel conditions; Levels events and values; Within / "From the last event"; position operands; thresholds, axes, constraints, limits; Link / Copy of a screener filter; Unpack; versions; Preview; "not evaluated" reasons; errors | "How do I build my own strategy?" · "How do I make an OR?" · "What does Bars back −1 mean?" · "Why is my rule never firing?" · "How do I sweep a threshold in Optimize?" · "What is a state rule?" |
| [screener.md](screener.md) — **Screener** | Basis day / week / month, evaluation timeframe; filters and versions; channel, comparison and strategy conditions; preview; running and scheduling; results, reasons, run comparison; the universe and its members | "Which tickers are near the lower line of a rising channel today?" · "Why is a ticker not evaluated?" · "What does ᴾ mean?" · "How do I add a ticker to the universe?" |
| [indicators-chart.md](indicators-chart.md) — **Indicators Chart** | Loading a chart; toolbar, mouse, tooltip, session shading, open bars; indicators and their formulas; chips and the saved set; stale SMA tail; pane heights; channels (the current hierarchy, parameters); level zones; volume profile | "How do I add RSI?" · "Why does the SMA line stop early?" · "How do I make a pane taller?" · "Why are some hourly bars shaded?" |
| [watchlist-and-data.md](watchlist-and-data.md) — **App basics, Watchlist, Downloader** | Header and tabs, navigation, theme, ticker field, date picker, time zones, markets and sessions; watches (modes, checks, statuses, health, signal states, notifications); **next-bar trigger prices**; downloading, schedules, data gaps and refill | "How do I get notified when my strategy buys?" · "What does BUY if close > X mean?" · "Why no signal for a week?" · "How do I download a ticker?" · "Why is the data stale?" |
| [watchlist-and-data.md](watchlist-and-data.md#18-help-assistant-helper) — **Helper** (help assistant) | The **? Help** button and Ctrl+/; asking questions; what the Helper knows and what it sees about your screen; "Ask helper" next to errors; guide links, 👍 / 👎; chat limits and messages | "What does the Helper send about my screen?" · "Can I ask in another language?" · "Why is the Helper unavailable?" |
| [glossary.md](glossary.md) | Every term of the app in one alphabetical list, each with a link to its section | "What is a seeded position?" · "What is a draft channel?" |

## Start here

A path for a new user, one step per tab:

1. **Download data** — **Downloader** tab: download the ticker you care about (for example SPY, or `SBER` for MOEX) for a few years, or add it to a daily schedule. See [watchlist-and-data.md](watchlist-and-data.md#32-download-prices-manual-download).
2. **Look at the chart** — **Indicators Chart** tab: load the ticker, add an SMA, channels and levels to get a feel for its trends. See [indicators-chart.md](indicators-chart.md#1-loading-a-chart-the-form).
3. **Backtest** — **Strategy Backtester**, mode **Backtest**: pick the ticker, timeframe, dates and one or two strategies, run, and read the Summary and Trades. See [backtest.md](backtest.md#2-the-form).
4. **Optimize** — switch to **Optimize**, give a few parameters a Min / Max / Step range, choose **Optimize for**, run, and read the overfitting checklist before trusting the best values; save the result as a case. See [backtest.md](backtest.md#3-optimize-mode).
5. **Build your own** — **Strategy Constructor**: create a strategy from a template, change its rules, **Preview** it, save, then run and optimize it in the Backtester like any other strategy. See [constructor.md](constructor.md#templates).
6. **Screen** — **Screener**: make a filter (for example "close above SMA 200 and near the lower line of a rising channel", or "my strategy bought today"), preview it, save it **Active** with a download schedule so it runs after every scheduled download. See [screener.md](screener.md#filter-editor).
7. **Watch** — **Watch** next to a saved case (or **Watch this setup** after saving): the app re-runs it after every download, notifies you of each new BUY / SELL and shows tomorrow's trigger prices. See [watchlist-and-data.md](watchlist-and-data.md#2-watchlist).

## How to read this guide

- Labels exactly as they appear on screen (tabs, buttons, fields, statuses) are in **bold**; quoted texts in "quotes" are messages as the app shows them, sometimes shortened with "…".
- All times are exchange-local: **ET** (New York) for US tickers, **MSK** (Moscow) for MOEX tickers — never your own time zone.
- Results are per one share, filled at the close of the signal bar unless a stop says otherwise; P&L is in dollars for US tickers and roubles for MOEX tickers.
- Each topic is described in full in one place; other sections give a short summary and a link. Terms are defined in [glossary.md](glossary.md).
- Each section ends with an FAQ of common questions, including troubleshooting ("why 0 trades", "why is the button disabled").
