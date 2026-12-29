// src/components/universeScreener/RunResults.jsx
//
// Results of one screener run (stored run or unsaved preview): basis, counts, the diff blocks
// (entered / exited / undetermined / new in universe), and the per-ticker table — status, reason,
// provisional, close, one column per condition (value + ✓ / ✗ / —), flags. Sortable by any column;
// status filter all / PASS / FAIL / not evaluated (PASS by default); "hide duplicates" folds index
// duplicates under their primary member ("SPY +3", expandable). Click a ticker → Channel Explorer.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  conditionShort, conditionCaption, STATUS_CLASS, STATUS_LABEL, reasonText, runMinWidthText, filterConfirmText,
  flagTitle,
} from './conditionFormat';
import { fmtDay, fmtTs } from '../watch/format';
import { timeframeLabel } from '../../api/timeframes';
import { formatSlope, movedBy } from '../../utils/ruleChecklist';
import { operandUnitOf } from '../../api/indicatorCatalog';
import { isMultiple } from '../../utils/margin';
import InfoTooltip from '../common/InfoTooltip';
import MarketConditions from './MarketConditions';
import { runMessage } from './runList';
import { cellReason, failsForAll, judgedEarlier, missesRate, tickerReason as reasonOfTicker } from './marketLines';
import { RATE_TEXTS } from '../../api/editorTexts';
import {
  isStrategyCondition, strategyCellLines, strategyCellTitle, strategySortValue, strategyValuesLine, contextCell,
  CONTEXT_COLUMNS, contextGroups, periodName, readContextToggle, writeContextToggle, periodsUsed, strategyRunNotes, backtestBlocked, strategyOrdinal,
  STRATEGY_TEXTS, smaPrepCellText,
} from './strategyConditionFormat';

const STATUS_FILTERS = [
  { value: 'PASS', label: 'PASS' },
  { value: 'FAIL', label: 'FAIL' },
  { value: 'NOT_EVALUATED', label: 'Not evaluated' },
  { value: 'ALL', label: 'All' },
];

const NO_MARKET = Object.freeze([]);

const STATUS_ORDER = { PASS: 0, FAIL: 1, NOT_EVALUATED: 2 };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

const fmtVal = (v) => {
  if (!isNum(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1000) return v.toFixed(0);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(4);
};

/** The value of a condition's side: a yield slope with its sign, anything else as `fmtVal`. */
const sideVal = (v, operand) => (isNum(v) && operandUnitOf(operand) === 'PP_PER_DAY' ? formatSlope(v) : fmtVal(v));

const mark = (s) => (s === 'PASS' ? '✓' : s === 'FAIL' ? '✗' : '—');
const markClass = (s) => (s === 'PASS' ? 'text-green-700' : s === 'FAIL' ? 'text-red-700' : 'text-gray-400');

/** Sortable value of a condition result: the metric value, else the left operand. */
const condSortValue = (cr) => (cr ? (isNum(cr.value) ? cr.value : cr.left?.value ?? null) : null);

/** Stage 4d (designer §5.1): mark + the decisive fact, the position after the basis bar on line 2, `ᴾ` for a forming period. */
function StrategyCell({ cr, cond, smaPrep = null, smaPrepFinished = false }) {
  const lines = strategyCellLines(cr, cond, reasonText);
  // A1: an SMA_* cell while its SMA is being computed (or computed since this run)
  const prepText = smaPrepCellText(cr, smaPrep, smaPrepFinished);
  const { line1, line2Class } = lines;
  const line2 = prepText ? prepText.line2 : lines.line2;
  const title = [strategyCellTitle(cr, reasonText, cond.tf), prepText?.detail].filter(Boolean).join('\n');
  return (
    <td className="px-2 py-1 whitespace-nowrap" title={title || undefined} data-testid="strategy-cell">
      <span className={`font-semibold mr-1 ${markClass(cr.status)}`}>{mark(cr.status)}</span>
      <span>{line1}</span>
      {cr.provisional && (
        <span className="ml-1 text-xs text-gray-500" title={cr.strategy?.week?.forming
          ? `Provisional: the strategy ran on the ${periodName(cond.tf)} so far, up to the basis day`
          : 'Provisional: a rule read a period that was not over'}>ᴾ</span>
      )}
      {line2 && <div className={`text-[11px] ${line2Class}`}>{line2}</div>}
    </td>
  );
}

/**
 * The right side of a comparison's cell: `value` = what the left side was compared with. With a margin that is the
 * moved threshold and `before` = "(before margin 741.94)", the wording of the rule checklist; without one the right
 * value as it is; "k × indicator" has only the moved threshold (its right value is 0). A margin that could not be computed: no threshold, only the value before it.
 */
const rightSide = (cr, cond) => {
  const moved = isNum(cr.threshold) || !!cond?.margin;
  if (!moved || !isNum(cr.right?.value)) return { value: cr.right?.value, before: null };
  return {
    value: cr.threshold,
    before: isMultiple(cond) ? null : `(before ${movedBy(true, Number(cond?.tolerancePct) || 0)} ${fmtVal(cr.right.value)})`,
  };
};

function ConditionCell({ cr, cond, tickerReason, smaPrep = null, smaPrepFinished = false }) {
  if (!cr) return <td className="px-2 py-1 text-gray-300">—</td>;
  if (isStrategyCondition(cond)) return <StrategyCell cr={cr} cond={cond} smaPrep={smaPrep} smaPrepFinished={smaPrepFinished} />;
  const isMetric = cond?.type === 'CHANNEL_METRIC';
  const right = rightSide(cr, cond);
  const reason = cellReason(cr);
  const tip = [
    reason,
    cr.left ? `left ${sideVal(cr.left.value, cond?.left)} @ ${fmtDay(cr.left.date)}${cr.left.provisional ? ' (provisional)' : ''}` : null,
    cr.right ? `right ${sideVal(right.value, cond?.right)}${right.before ? ` ${right.before}` : ''}${cr.right.date ? ` @ ${fmtDay(cr.right.date)}` : ''}${cr.right.provisional ? ' (provisional)' : ''}` : null,
    cr.channel ? `channel ${cr.channel.id ?? ''} from ${fmtDay(cr.channel.startDate)}${cr.channel.level != null ? `, level ${cr.channel.level}` : ''}` : null,
    cr.lastBar ? `last bar of the series ${fmtDay(cr.lastBar)}` : null,
    cr.missingDates ? `${cr.missingDates} SPY date(s) without a bar in the window` : null,
  ].filter(Boolean).join('\n');
  return (
    <td className="px-2 py-1 whitespace-nowrap" title={tip || undefined}>
      <span className={`font-semibold mr-1 ${markClass(cr.status)}`}>{mark(cr.status)}</span>
      {isMetric || isNum(cr.value)
        ? <span className="font-mono">{fmtVal(cr.value)}</span>
        : (
          <span className="font-mono">
            {sideVal(cr.left?.value, cond?.left)}<span className="text-gray-400"> vs </span>{sideVal(right.value, cond?.right)}
            {right.before && <span className="text-[11px] text-gray-500"> {right.before}</span>}
          </span>
        )}
      {cr.provisional && <span className="ml-1 text-xs text-gray-500" title="Provisional: a week or a month so far took part">ᴾ</span>}
      {cr.status !== 'PASS' && cr.reason && cr.reason !== tickerReason && <div className="text-[11px] text-gray-500">{reason}</div>}
    </td>
  );
}

function TickerChips({ title, tickers, tone, onOpen, testId }) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <div className="text-xs font-semibold text-gray-600 mb-1">{title} ({tickers.length})</div>
      {tickers.length === 0 ? <div className="text-xs text-gray-400">—</div> : (
        <div className="flex flex-wrap gap-1">
          {tickers.map((t) => (
            <button key={t} type="button" onClick={() => onOpen(t)}
              className={`px-1.5 py-0.5 rounded text-xs border ${tone}`} title="Open in Indicators Chart">
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * @param {Object} props
 * @param {Object} props.run normalized RunDTO / preview
 * @param {Object|null} props.diff normalized DiffDTO (stored runs only)
 * @param {Array} props.conditions the run's filter conditions (editor shape), for column headers
 * @param {string[]} [props.labels] RunDTO.conditionLabels (the backend's caption per condition), as header tooltips
 * @param {string[]} [props.displayLabels] RunDTO.conditionDisplayLabels (Stage B twin, plain English; absent on
 *   an older backend): the header tooltip shows it first, the code label after a blank line
 * @param {string} props.evalTf DAY | WEEK
 * @param {(row: Object) => void} props.onOpenTicker → Channel Explorer
 * @param {(ticker: string) => void} [props.onSelectTicker] the row the user opened (Helper screen context)
 * @param {(row: Object) => void} [props.onBacktest] → Backtest (with "Prepare for strategies" first)
 * @param {string|null} [props.busyTicker] the row whose Backtest transition is running
 * @param {((members: number, ratesTold: boolean) => React.ReactNode)|null} [props.renderDataStatus] the
 *   missing-prices notice under the counts (DataStatusBanner); `ratesTold`: a market line names the missing yield
 * @param {{label: string, run: () => void, disabled?: boolean}|null} [props.again] "Run again" / "Preview again" after
 *   "Load rates"; null (an older run) = no "Load rates"
 */
/** A condition header's tooltip: the plain text (Stage B twin) + the code label, or the code label alone. */
const headerTitle = (display, code) => (typeof display === 'string' && display
  ? (code && code !== display ? `${display}\n\ncode: ${code}` : display)
  : code);

/**
 * Stage 4d (D-S5): the row's Backtest. No strategy condition → the plain Backtest (ticker only); one →
 * opens and runs that condition's setup; 2–3 → `Backtest ▾` with one item per strategy condition and
 * "Plain backtest (ticker only)". A deleted strategy's item is disabled (Q-A1).
 */
function BacktestCell({ row, conditions, strategyStatus, onBacktest, busyTicker }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const strat = conditions.map((c, i) => (isStrategyCondition(c) ? i : null)).filter((i) => i != null);
  const btn = 'py-0.5 px-2 text-xs border border-blue-600 text-blue-600 rounded hover:bg-blue-50 disabled:border-gray-300 disabled:text-gray-400';
  const busy = busyTicker === row.ticker;
  if (strat.length === 0) {
    return (
      <button type="button" className={btn} onClick={() => onBacktest(row, null)} disabled={!!busyTicker}
        title="Open in the Strategy Backtester (prepares the full indicator set first when the ticker has only the minimal one)">
        {busy ? 'Preparing…' : 'Backtest'}
      </button>
    );
  }
  if (strat.length === 1) {
    const i = strat[0];
    const blocked = backtestBlocked(i, strategyStatus);
    return (
      <button type="button" className={btn} onClick={() => onBacktest(row, i)} disabled={!!busyTicker || blocked}
        title={blocked ? STRATEGY_TEXTS.backtestDeleted : STRATEGY_TEXTS.backtest} data-testid="strategy-backtest">
        {busy ? 'Preparing…' : 'Backtest'}
      </button>
    );
  }
  return (
    <span className="relative inline-block" ref={ref}>
      <button type="button" className={btn} onClick={() => setOpen((v) => !v)} disabled={!!busyTicker}
        aria-haspopup="menu" aria-expanded={open} title={STRATEGY_TEXTS.backtest} data-testid="strategy-backtest-menu">
        {busy ? 'Preparing…' : 'Backtest ▾'}
      </button>
      {open && (
        <span className="absolute right-0 z-10 mt-1 flex flex-col min-w-[14rem] bg-white border rounded shadow text-left" role="menu">
          {strat.map((i) => {
            const blocked = backtestBlocked(i, strategyStatus);
            return (
              <button key={i} type="button" role="menuitem" disabled={blocked}
                className="px-3 py-1.5 text-xs text-left hover:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-white truncate"
                title={blocked ? STRATEGY_TEXTS.backtestDeleted : conditions[i].strategy?.name}
                onClick={() => { setOpen(false); onBacktest(row, i); }}>
                S{strategyOrdinal(conditions, i)} «{conditions[i].strategy?.name || conditions[i].strategy?.key}»
              </button>
            );
          })}
          <button type="button" role="menuitem" className="px-3 py-1.5 text-xs text-left hover:bg-gray-100 border-t"
            onClick={() => { setOpen(false); onBacktest(row, null); }}>
            Plain backtest (ticker only)
          </button>
        </span>
      )}
    </span>
  );
}

/** The empty table: "No ticker passed" must not read as "all failed" when tickers were not checked. */
const emptyTableText = (rowCount, statusFilter, counts, market) => {
  if (rowCount === 0) return 'No results yet.';
  if (statusFilter === 'PASS' && counts.PASS === 0 && failsForAll(market)) {
    return 'No ticker passed: the market condition fails for all of them.';
  }
  if (statusFilter === 'PASS' && counts.PASS === 0 && counts.NOT_EVALUATED > 0) {
    return `No ticker passed. ${counts.NOT_EVALUATED} of ${counts.total} were not checked.`;
  }
  return 'No rows match the filter.';
};

export default function RunResults({
  run, diff = null, conditions = [], labels = null, displayLabels = null, evalTf = 'DAY', onOpenTicker, onBacktest = null, busyTicker = null,
  onSelectTicker = null,
  strategyStatus = [], filterStart = null, smaPrep = null, smaPrepFinished = false, renderDataStatus = null,
  detectorParams = null, again = null,
}) {
  const market = run?.marketConditions || NO_MARKET;
  // stage 4 (designer_channel_min_width_filters_v1 §4, §5): the run's Min width when it is not the default 5 %
  const minWidthText = runMinWidthText(detectorParams);
  const confirmText = filterConfirmText(detectorParams);
  const openTitle = `Open in Indicators Chart with the filter's start date, detector params${
    minWidthText || confirmText ? ` (${[minWidthText && `min width ${minWidthText}`, confirmText && `confirmed from ${confirmText}`].filter(Boolean).join(', ')})` : ''} and the run's basis`;
  const [statusFilter, setStatusFilter] = useState('PASS');
  const [hideDuplicates, setHideDuplicates] = useState(true);
  // stage 4d (D-S4): the strategy context columns, on by default, remembered per browser
  const [showContext, setShowContext] = useState(() => readContextToggle());
  const toggleContext = (on) => { setShowContext(on); writeContextToggle(on); };
  const hasStrategy = conditions.some(isStrategyCondition);
  const contextOn = hasStrategy && showContext;
  const [sort, setSort] = useState({ key: 'ticker', dir: 1 });
  const [expanded, setExpanded] = useState(() => new Set());

  const rows = useMemo(() => run?.results || [], [run]);
  const byTicker = useMemo(() => new Map(rows.map((r) => [r.ticker, r])), [rows]);

  const counts = useMemo(() => {
    const c = { PASS: 0, FAIL: 0, NOT_EVALUATED: 0, provisional: 0 };
    rows.forEach((r) => { c[r.status] = (c[r.status] || 0) + 1; if (r.provisional) c.provisional += 1; });
    return {
      PASS: run?.passCount ?? c.PASS,
      FAIL: run?.failCount ?? c.FAIL,
      NOT_EVALUATED: run?.neCount ?? c.NOT_EVALUATED,
      provisional: run?.provisionalCount ?? c.provisional,
      total: run?.membersTotal ?? rows.length,
    };
  }, [rows, run]);

  // Duplicate groups: primary → [duplicates]. A duplicate whose primary is not in the run stays a
  // standalone row.
  const groups = useMemo(() => {
    const g = new Map();
    rows.forEach((r) => {
      if (r.primaryTicker && r.primaryTicker !== r.ticker && byTicker.has(r.primaryTicker)) {
        if (!g.has(r.primaryTicker)) g.set(r.primaryTicker, []);
        g.get(r.primaryTicker).push(r);
      }
    });
    return g;
  }, [rows, byTicker]);
  const isFolded = (r) => hideDuplicates && r.primaryTicker && r.primaryTicker !== r.ticker && byTicker.has(r.primaryTicker);

  const sortValue = (r, key) => {
    if (key === 'status') return STATUS_ORDER[r.status] ?? 9;
    if (key === 'provisional') return r.provisional ? 1 : 0;
    if (key === 'flags') return r.flags.join(',');
    if (key.startsWith('cond:')) {
      const i = Number(key.substring(5));
      return isStrategyCondition(conditions[i]) ? strategySortValue(r.conditions[i]) : condSortValue(r.conditions[i]);
    }
    if (key.startsWith('ctx:')) {
      const [, i, id] = key.split(':');
      return contextCell(r.conditions[Number(i)], id).sort;
    }
    return r[key];
  };

  const cmp = (a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    if (va == null && vb == null) return a.ticker.localeCompare(b.ticker);
    if (va == null) return 1; // empty values last in both directions
    if (vb == null) return -1;
    const d = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
    return d !== 0 ? d * sort.dir : a.ticker.localeCompare(b.ticker);
  };

  const visible = useMemo(() => rows
    .filter((r) => !isFolded(r))
    .filter((r) => statusFilter === 'ALL' || r.status === statusFilter)
    .sort(cmp),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, statusFilter, hideDuplicates, sort, groups, conditions]);

  // stage 4d: the week each WEEK strategy condition used, the run notes, the case tickers (in-sample)
  const periods = useMemo(() => periodsUsed(conditions, rows), [conditions, rows]);
  const notes = useMemo(() => strategyRunNotes(conditions, rows, strategyStatus, smaPrep, smaPrepFinished),
    [conditions, rows, strategyStatus, smaPrep, smaPrepFinished]);
  const caseTickers = useMemo(() => new Set(conditions.filter(isStrategyCondition)
    .map((c) => c.strategy?.source?.ticker).filter(Boolean)), [conditions]);
  // one set of context columns per distinct strategy run (two states of one run share it: "S1 = S2")
  const ctxGroups = useMemo(() => contextGroups(conditions, filterStart), [conditions, filterStart]);
  const extraCols = contextOn ? ctxGroups.filter(Boolean).length * CONTEXT_COLUMNS.length : 0;

  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'ticker' || key === 'name' ? 1 : -1 }));
  const toggleExpanded = (t) => { onSelectTicker?.(t); setExpandedOf(t); };
  const setExpandedOf = (t) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(t)) next.delete(t); else next.add(t);
    return next;
  });

  const openByTicker = (t) => onOpenTicker(byTicker.get(t) || { ticker: t });

  const th = (k, children, title = undefined) => (
    <th key={k} className="px-2 py-1.5 text-left font-semibold text-gray-700 cursor-pointer select-none whitespace-nowrap hover:bg-gray-100"
      onClick={() => toggleSort(k)} title={title} aria-sort={sort.key === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
      {children}{sort.key === k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
    </th>
  );

  const renderRow = (r, { child = false } = {}) => {
    const dups = groups.get(r.ticker) || [];
    return (
      <tr key={`${child ? 'd-' : ''}${r.ticker}`} className={`border-t ${child ? 'bg-gray-50 text-gray-600' : 'hover:bg-blue-50'}`} data-testid="screener-result-row">
        <td className="px-2 py-1 whitespace-nowrap">
          {child && <span className="text-gray-400 mr-1">↳</span>}
          <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => onOpenTicker(r)}
            title={openTitle}>
            {r.ticker}
          </button>
          {!child && hideDuplicates && dups.length > 0 && (
            <button type="button" className="ml-1 px-1 rounded text-xs bg-gray-200 text-gray-700 hover:bg-gray-300"
              onClick={() => toggleExpanded(r.ticker)} title={`Index duplicates: ${dups.map((d) => d.ticker).join(', ')}`}
              data-testid="duplicates-toggle">
              +{dups.length}
            </button>
          )}
        </td>
        <td className="px-2 py-1 max-w-[14rem] truncate" title={r.name || ''}>{r.name || '—'}</td>
        <td className="px-2 py-1">{r.kind || '—'}</td>
        <td className="px-2 py-1 whitespace-nowrap">
          <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${STATUS_CLASS[r.status] || ''}`}>{STATUS_LABEL[r.status] || r.status}</span>
          {r.reason && <div className="text-[11px] text-gray-500">{reasonOfTicker(r)}</div>}
        </td>
        <td className="px-2 py-1">{r.provisional ? <span className="watch-state-badge watch-state-badge--PROVISIONAL">prov.</span> : ''}</td>
        <td className="px-2 py-1 font-mono text-right">{fmtVal(r.close)}</td>
        {conditions.map((c, i) => (
          <Fragment key={i}>
            <ConditionCell cr={r.conditions[i]} cond={c} tickerReason={r.reason} smaPrep={smaPrep} smaPrepFinished={smaPrepFinished} />
            {contextOn && ctxGroups[i] && CONTEXT_COLUMNS.map((col) => {
              const x = contextCell(r.conditions[i], col.id);
              return (
                <td key={col.id} className={`px-2 py-1 whitespace-nowrap text-gray-700 ${col.id === 'entry' ? '' : 'text-right'} ${x.className || ''}`}
                  title={x.title} data-testid={`strategy-context-${col.id}`}>
                  {x.text}
                </td>
              );
            })}
          </Fragment>
        ))}
        <td className="px-2 py-1">
          <div className="flex flex-wrap gap-1">
            {r.flags.map((f) => <span key={f} className="watch-flag" title={flagTitle(f) || undefined}>{f}</span>)}
            {caseTickers.has(r.ticker) && <span className="watch-flag" title={STRATEGY_TEXTS.caseTicker} data-testid="case-ticker-flag">case ticker</span>}
            {r.primaryTicker && r.primaryTicker !== r.ticker && <span className="watch-flag" title="Index duplicate">dup of {r.primaryTicker}</span>}
          </div>
        </td>
        {onBacktest && (
          <td className="px-2 py-1 whitespace-nowrap">
            <BacktestCell row={r} conditions={conditions} strategyStatus={strategyStatus} onBacktest={onBacktest} busyTicker={busyTicker} />
          </td>
        )}
      </tr>
    );
  };

  if (!run) return null;
  const message = runMessage(run);
  return (
    <div className="flex flex-col gap-4" data-testid="screener-run-results">
      {/* Basis + counts */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
        <span><span className="text-gray-500">Basis day</span> <b>{fmtDay(run.basisDay)}</b></span>
        {run.basisPeriod
          ? (
            <span title={`The last closed ${periodName(run.evalTf)} on the basis day`} data-testid="run-basis-period">
              <span className="text-gray-500">Basis {periodName(run.evalTf)}</span> <b>{fmtDay(run.basisPeriod)}</b>
            </span>
          )
          : <span><span className="text-gray-500">Basis week</span> <b>{fmtDay(run.basisWeek)}</b></span>}
        <span><span className="text-gray-500">Eval TF</span> <b>{timeframeLabel(run.evalTf || evalTf)}</b></span>
        {minWidthText && <span data-testid="run-min-width"><span className="text-gray-500">Min width</span> <b>{minWidthText}</b></span>}
        {confirmText && <span data-testid="run-confirm"><span className="text-gray-500">Channels confirmed from</span> <b>{confirmText}</b></span>}
        {run.asOf && <span><span className="text-gray-500">As of</span> {fmtTs(run.asOf)} ET</span>}
        {run.filterVersion != null && <span><span className="text-gray-500">Filter</span> v{run.filterVersion}</span>}
        {run.basisUnchanged && <span className="watch-flag" title="Same basis as the previous run of this filter">basis unchanged</span>}
        {periods.map((w) => (
          <span key={w.index} title={w.title} data-testid="strategy-week-used">
            <span className="text-gray-500">S{w.ordinal} {w.name}</span> <b>{w.text}</b>
            {w.forming && <span className="ml-1 watch-state-badge watch-state-badge--PROVISIONAL">provisional</span>}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm" data-testid="screener-counts">
        <span className="px-2 py-0.5 rounded bg-green-100 text-green-800">PASS {counts.PASS}</span>
        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800">FAIL {counts.FAIL}</span>
        <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">not evaluated {counts.NOT_EVALUATED}</span>
        <span className="px-2 py-0.5 rounded bg-gray-50 text-gray-600 border">provisional {counts.provisional}</span>
        <span className="text-gray-500">of {counts.total} members</span>
      </div>
      <MarketConditions market={market} resultId={run.id} again={again} />
      {renderDataStatus?.(counts.total, missesRate(market))}
      {message && <div className="text-sm text-amber-700" data-testid="run-message">{message}</div>}
      {run.status === 'CANCELLED' && (
        <div className="text-sm text-amber-700" data-testid="run-cancelled">
          Cancelled: {rows.length}{Number.isFinite(run.total) ? ` of ${run.total}` : ''} tickers were evaluated before the stop.
        </div>
      )}
      {notes.map((n, i) => (
        <div key={i} className={`text-sm ${n.tone === 'amber' ? 'text-amber-800' : 'text-gray-600'}`} data-testid="strategy-run-note">{n.text}</div>
      ))}

      {/* Diff vs the previous run */}
      {diff && (
        <div className="border rounded p-3 bg-white" data-testid="screener-diff">
          <div className="text-xs text-gray-500 mb-2">
            {diff.prevRunId ? `Compared with run #${diff.prevRunId}` : 'No previous run with another basis — nothing to compare'}
            {diff.filterChanged && (
              <span className="ml-2 watch-flag">filter changed v{diff.filterChanged.from} → v{diff.filterChanged.to}</span>
            )}
            <span className="ml-2">Duplicates are counted once, by their primary member.</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <TickerChips title="Entered" tickers={diff.entered} tone="border-green-300 bg-green-50 text-green-800 hover:bg-green-100" onOpen={openByTicker} testId="diff-entered" />
            <TickerChips title="Exited" tickers={diff.exited} tone="border-red-300 bg-red-50 text-red-800 hover:bg-red-100" onOpen={openByTicker} testId="diff-exited" />
            <TickerChips title="Undetermined (data)" tickers={diff.undetermined} tone="border-gray-300 bg-gray-50 text-gray-700 hover:bg-gray-100" onOpen={openByTicker} testId="diff-undetermined" />
            <TickerChips title="New in universe" tickers={diff.newMembers} tone="border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100" onOpen={openByTicker} testId="diff-new" />
          </div>
        </div>
      )}

      {/* Table controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded border overflow-hidden" role="group" aria-label="Status filter">
          {STATUS_FILTERS.map((f) => (
            <button key={f.value} type="button" onClick={() => setStatusFilter(f.value)}
              className={`px-3 py-1 text-sm ${statusFilter === f.value ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}
              aria-pressed={statusFilter === f.value} data-testid={`status-filter-${f.value}`}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
          <input type="checkbox" checked={hideDuplicates} onChange={(e) => setHideDuplicates(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-blue-600" data-testid="hide-duplicates" />
          Hide duplicates
        </label>
        {hasStrategy && (
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={showContext} onChange={(e) => toggleContext(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600" data-testid="strategy-context-toggle" />
            Strategy context
            <InfoTooltip text={STRATEGY_TEXTS.context} editor align="right" />
          </label>
        )}
        <span className="text-xs text-gray-500">{visible.length} row(s)</span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto border rounded">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              {th('ticker', 'Ticker')}
              {th('name', 'Name')}
              {th('kind', 'Kind')}
              {th('status', 'Status')}
              {th('provisional', 'Prov.', 'A period that was not over took part in the evaluation: the week or month so far in a comparison, or a strategy run on it')}
              {th('close', 'Close')}
              {conditions.map((c, i) => {
                const caption = headerTitle(
                  Array.isArray(displayLabels) ? displayLabels[i] : null,
                  (Array.isArray(labels) && labels[i]) || conditionCaption(c, evalTf, { filter: true }),
                );
                const title = market.some((m) => m.index === i && !judgedEarlier(m)) ? `${caption}\n\n${RATE_TEXTS.sameForAll}` : caption;
                if (!isStrategyCondition(c)) return th(`cond:${i}`, conditionShort(c, i, conditions), title);
                const src = c.strategy?.source;
                return (
                  <Fragment key={`cond:${i}`}>
                    {th(`cond:${i}`, (
                      <span className="inline-flex flex-col align-top">
                        <span>{conditionShort(c, i, conditions)}</span>
                        <span className="text-[11px] font-normal text-gray-500"
                          title={src ? `Values of case #${src.caseId}${src.caseName ? ` «${src.caseName}»` : ''}, optimized on ${src.ticker || '?'} ${src.startDate || ''}…${src.endDate || ''}` : 'The strategy\'s default values'}>
                          {strategyValuesLine(c)}
                        </span>
                      </span>
                    ), title)}
                    {contextOn && ctxGroups[i] && CONTEXT_COLUMNS.map((col) => (
                      <th key={col.id} className="px-2 py-1.5 text-left font-normal text-gray-600 bg-gray-50 cursor-pointer select-none whitespace-nowrap hover:bg-gray-100"
                        onClick={() => toggleSort(`ctx:${i}:${col.id}`)}
                        title={ctxGroups[i].shared ? `One run for ${ctxGroups[i].label} (same strategy setup, other states). ${STRATEGY_TEXTS.context}` : STRATEGY_TEXTS.context}
                        aria-sort={sort.key === `ctx:${i}:${col.id}` ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                        {col.label}{ctxGroups[i].shared && <span className="ml-1 text-[11px] text-gray-500" data-testid="context-shared">{ctxGroups[i].label}</span>}{sort.key === `ctx:${i}:${col.id}` ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
                      </th>
                    ))}
                  </Fragment>
                );
              })}
              {th('flags', 'Flags')}
              {onBacktest && <th className="px-2 py-1.5" />}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={7 + conditions.length + extraCols + (onBacktest ? 1 : 0)} className="px-2 py-4 text-center text-gray-500">
                {emptyTableText(rows.length, statusFilter, counts, market)}
              </td></tr>
            ) : visible.map((r) => (
              <Fragment key={r.ticker}>
                {renderRow(r)}
                {hideDuplicates && expanded.has(r.ticker) && (groups.get(r.ticker) || []).map((d) => renderRow(d, { child: true }))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        Values: channel metrics as defined in the spec (width and slope in %, position 0 = lower line, 1 = upper line);
        comparisons show left vs right{hasStrategy ? '; strategy cells show what the strategy did on the basis bar and its position after it' : ''}.
        Hover a cell for the bar dates and the reason.
      </p>
    </div>
  );
}
