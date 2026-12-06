// src/helper/helperStarters.js
//
// Starter questions of an empty Helper chat, per tab (screener logs/agents/designer.md §4 "Starter
// questions"). Each is a complete question answered by the FAQ of that tab's guide section.

export const HELPER_STARTERS = Object.freeze({
  backtest: [
    'Why do I get 0 trades?',
    'Why is the Run button disabled?',
    'How do I backtest the best parameters after an optimization?',
    'Is the optimum reliable?',
  ],
  channels: [
    'How do I add a 200-day moving average?',
    'Why does my SMA line stop before the last bar?',
    'Why are no level zones drawn?',
    'What is the difference between channel views A and B?',
  ],
  screener: [
    'Why does my filter show PASS 0?',
    'What does "provisional" / ᴾ mean?',
    'Why is a ticker "not evaluated" instead of FAIL?',
    'Why is the basis day yesterday, not today?',
  ],
  constructor: [
    'Why does my strategy make 0 trades in the preview?',
    'What is the difference between a threshold and an axis?',
    'Should I use Link or Copy when importing a screener filter?',
    'Why did "Save" say "still v3"?',
  ],
  watchlist: [
    'How do I get notified when my strategy buys or sells?',
    'What does "BUY if close > 780.00" mean?',
    'Why was a signal withdrawn (retracted)?',
    'What is the difference between Pause, Close and Delete?',
  ],
  downloader: [
    'How do I download a new ticker?',
    'Why did a ticker fail to download?',
    'How do I keep my data up to date every day?',
    'Why did a download stop with "would leave a gap"?',
  ],
});

/** The starters of a tab (the Backtester's when the tab is unknown). */
export const startersFor = (tab) => HELPER_STARTERS[tab] || HELPER_STARTERS.backtest;
