// src/components/intervals/IntervalResults.jsx
//
// The result tab **Intervals** (screener designer_yield_2y_v1.md §5, architect_yield_2y_v1.md §7.2): the finished run
// divided by the side of the US 2Y yield, by time and by the trades' entries. All numbers are the server's; the tab
// never says that one side is better.
import InfoTooltip from '../common/InfoTooltip';
import LoadRates from '../common/LoadRates';
import { formatNumber, formatPercent, formatSigned, formatSignedPercent } from '../../utils/formatters';
import { UNKNOWN_SIDE, WHOLE_RUN, issueText, missingWarnings, settingsText } from '../../utils/intervals';
import { notesOf, verdictOf } from './intervalNotes';
import { SideSwatch } from './IntervalLayerControl';
import '../PerformanceTable.css';

const NONE = '—';
const TIME_HINT = 'Each bar belongs to the side known on it. A position open at a change is valued at the close of the bar of the change. The sides add up to the whole run, except the drawdown.';
const TRADES_HINT = 'A trade belongs to the side on which it was opened, even when it was closed on the other one. So the two P&L rows differ.';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const count = (v) => (isNum(v) ? v.toLocaleString('en-US') : NONE);
const share = (part, all) => (isNum(part) && all > 0 ? `${Math.round((part / all) * 100)} %` : NONE);
const toneOf = (v) => (!isNum(v) || v === 0 ? 'neutral' : v > 0 ? 'positive' : 'negative');
const signed = (v, pct) => ({
  text: isNum(v) ? `${formatSigned(v)}${isNum(pct) ? ` (${formatSignedPercent(pct / 100, 1)})` : ''}` : NONE, tone: toneOf(v),
});
const drawdown = (v, pct) => ({
  text: isNum(v) ? `${formatNumber(v)}${isNum(pct) ? ` (${formatPercent(pct / 100, 1)})` : ''}` : NONE, tone: toneOf(v),
});
const plain = (text) => ({ text, tone: 'neutral' });

/** Rows of the two groups: `cell(row, whole)` -> `{text, tone}`; `few` = muted on a side with too few trades. */
const TIME_ROWS = [
  { label: 'Share of time', hint: 'Bars of this side, of all bars in the trading window.', cell: (r, whole) => plain(share(r.bars, whole.bars)) },
  { label: 'Intervals', cell: (r) => plain(count(r.intervals)) },
  { label: 'P&L', cell: (r) => signed(r.pnl, r.pnlPercent) },
  { label: 'Max drawdown', hint: 'The largest fall on the bars of this side, other bars left out.', cell: (r) => drawdown(r.maxDrawdown, r.maxDrawdownPercent) },
  { label: 'Buy & Hold P&L', cell: (r) => signed(r.buyHoldPnl, r.buyHoldPnlPercent) },
];
const TRADE_ROWS = [
  { label: 'Closed trades', always: true, cell: (r) => plain(count(r.closedTrades)) },
  { label: 'Win rate', few: true, cell: (r) => plain(share(r.winners, r.closedTrades)) },
  { label: 'P&L', cell: (r) => signed(r.tradePnl) },
  { label: 'Average trade', few: true, hint: 'P&L of closed trades / number of closed trades, per share.', cell: (r) => signed(r.averageTrade) },
];

/**
 * @param {Object} props
 * @param {Object|null} props.intervals utils/intervals.js readIntervals; null = a result without the block
 * @param {boolean} [props.longOnly] false: the run has a short leg, which is not divided here
 * @param {boolean} [props.optimize] the best result of an optimization
 * @param {{key: string, againLabel: string, onAgain: () => void, disabled: boolean}|null} [props.rerun]
 */
export default function IntervalResults({ intervals, longOnly = true, optimize = false, rerun = null }) {
  const results = intervals?.results;
  const whole = results?.[WHOLE_RUN];
  if (!whole) {
    const message = issueText(intervals);
    return (
      <div className="bg-white p-4 rounded-lg shadow text-sm" data-testid="interval-results">
        {message
          ? <p className="text-red-700 m-0" role="alert">No results by side. {message}</p>
          : <p className="text-gray-600 m-0" data-testid="interval-old">Run the backtest again to see the results by side.</p>}
      </div>
    );
  }
  const { sides, minTrades } = intervals;
  const columns = [
    ...sides.map((s) => ({ ...s, row: results[s.code] })),
    ...(results[UNKNOWN_SIDE]?.bars > 0 ? [{ code: UNKNOWN_SIDE, label: 'Not known', row: results[UNKNOWN_SIDE] }] : []),
    { code: WHOLE_RUN, label: 'Whole run', row: whole },
  ];
  const isSide = (c) => Boolean(c.tone);
  const cellOf = (def, c, trades) => {
    if (!c.row || (isSide(c) && !(c.row.bars > 0))) return plain(NONE);
    if (trades && !(whole.closedTrades > 0)) return plain(NONE);
    if (trades && !def.always && !(c.row.closedTrades > 0)) return plain(NONE);
    return def.cell(c.row, whole);
  };
  const muted = (def, c) => def.few && isSide(c) && c.row?.closedTrades < minTrades;
  const leg = longOnly ? '' : ' (long leg)';
  const group = (title, hint, rows, trades) => (
    <tbody>
      <tr>
        <th colSpan={columns.length + 1} scope="rowgroup">{title}{leg} <InfoTooltip align="left" text={hint} /></th>
      </tr>
      {rows.map((def) => (
        <tr key={def.label}>
          <td className="metric-label" title={def.hint}>{def.label}</td>
          {columns.map((c) => {
            const { text, tone } = cellOf(def, c, trades);
            return <td key={c.code} className={`metric-value ${tone}${muted(def, c) ? ' opacity-50' : ''}`}>{text}</td>;
          })}
        </tr>
      ))}
    </tbody>
  );
  const verdict = verdictOf(intervals);
  const { key: rerunKey, ...again } = rerun || {};
  return (
    <div className="performance-table-container" data-testid="interval-results">
      <div className="performance-table-title flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="m-0">Results by US 2Y yield</h3>
        <span className="text-sm font-normal text-gray-500" data-testid="interval-results-settings">{settingsText(intervals)}</span>
      </div>
      <div className="px-4 pt-3 text-sm text-gray-600">
        {optimize && <p className="m-0 mb-1" data-testid="interval-best-only">Best result only. It was chosen on the whole period, so this is not a test of the split.</p>}
        <p className="m-0 mb-3">The run is not changed: the same trades, divided by the side of the yield.</p>
      </div>
      <div className="performance-table-wrapper">
        <table className="performance-table">
          <thead>
            <tr>
              <th aria-label="Metric" />
              {columns.map((c) => (
                <th key={c.code} scope="col" style={{ textAlign: 'right' }}>{isSide(c) && <SideSwatch tone={c.tone} />}{c.label}</th>
              ))}
            </tr>
          </thead>
          {group('Time', TIME_HINT, TIME_ROWS, false)}
          {group('Trades, by the side at entry', TRADES_HINT, TRADE_ROWS, true)}
        </table>
      </div>
      <div className="p-4 text-sm text-gray-600">
        {notesOf(intervals).map((n) => <p key={n} className="m-0 mb-2" data-testid="interval-note">{n}</p>)}
        {rerun && <LoadRates key={rerunKey} warnings={missingWarnings(intervals)} {...again} />}
        {verdict && (
          <div role="status" data-testid="interval-verdict"
            className={`mt-2 p-3 rounded border ${verdict.few ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-gray-50 border-gray-200 text-gray-700'}`}>
            {verdict.text}
          </div>
        )}
      </div>
    </div>
  );
}
