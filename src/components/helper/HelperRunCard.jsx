// src/components/helper/HelperRunCard.jsx
//
// The facts card of a Helper run (screener designer_assistant_stage2_v1.md §2.1-§2.5, architect
// §5.1 `runCard`, §6): every number comes from the block's data (screener's AgentRunDTO: facts,
// stamp, period), labels reuse the Summary tab's. Kinds: HELPER RUN (BACKTEST), REPLAY OF YOUR
// BACKTEST, DRAFT PREVIEW. The buttons are the whitelisted ones of the card (Open in Backtest, plus
// Open in Constructor / Open draft in Constructor and Open chart derived from the card's data:
// helper/showActions.js runCardActions).
import { useState } from 'react';
import {
  RUN_FOOTNOTE, buyAndHoldOf, dayOf, fmtCount, fmtPp, fmtSharePct, fmtSignedNum, fmtSignedPct, marketLabel,
  runKindView, signalWord, timeOf, toneOf,
} from '../../helper/cardFormat';
import { runCardActions } from '../../helper/showActions';
import { HelperActionRow } from './HelperActions';
import { timeframeLabel } from '../../api/timeframes';

function Tile({ label, title, value, tone = '', sub = null }) {
  return (
    <div className="helper-tile" title={title}>
      <div className="helper-tile-label">{label}</div>
      <div className={`helper-tile-value ${tone}`}>{value}</div>
      {sub && <div className="helper-tile-sub">{sub}</div>}
    </div>
  );
}

function RunId({ runId }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    try {
      const p = navigator.clipboard?.writeText(runId);
      if (p && typeof p.then === 'function') {
        p.then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
      }
    } catch { /* no clipboard */ }
  };
  return (
    <button type="button" className="helper-run-id" onClick={copy} title="Helper run id — click to copy. Kept 90 days.">
      {copied ? 'Copied' : runId}
    </button>
  );
}

const trialsLines = (d) => {
  const f = d.facts || {};
  const t = f.trials || {};
  const where = [d.ticker, timeframeLabel(d.timeframe)].filter(Boolean).join(' ');
  const lines = [];
  const n = t.chatRunsSameData;
  const budget = t.variantBudget;
  const atBudget = Number.isFinite(t.chatVariantsSameData) && Number.isFinite(budget) && t.chatVariantsSameData >= budget;
  if (Number.isFinite(n)) {
    const base = d.kind === 'DRAFT_PREVIEW'
      ? `Tries in this chat: ${n} preview${n === 1 ? '' : 's'} of this draft on ${where}, this period. They carry over to the saved version.`
      : `Tries in this chat: ${n} on ${where}, this period.`;
    lines.push({ text: atBudget ? `${base} — the Helper stops here (see below).` : base, warn: atBudget, key: 'chat' });
  }
  const a = t.attempts;
  const v = d.strategy?.version;
  if (a && d.kind !== 'DRAFT_PREVIEW' && v != null) {
    const b = a.backtests ?? 0;
    const h = a.helperBacktests ?? 0;
    const o = a.optimizations ?? 0;
    lines.push({
      text: `Attempts of v${v} on ${where}: ${b} backtest${b === 1 ? '' : 's'} (${h} by Helper), ${o} optimization${o === 1 ? '' : 's'}.`,
      warn: false, key: 'attempts',
    });
  }
  return lines;
};

/**
 * @param {{data: Object, mark?: string|null, ctx: Object}} props
 */
export default function HelperRunCard({ data: d, mark = null, ctx }) {
  const f = d.facts || {};
  const period = d.period || {};
  const stamp = d.stamp || {};
  const kind = runKindView(d.kind);
  const bh = buyAndHoldOf(f);
  const title = d.strategy
    ? `${d.strategy.displayName || `#${d.strategy.id}`} v${d.strategy.version}`
    : d.draft ? `${d.draft.name || 'Draft'} (draft rev ${d.draft.revision})` : 'Strategy';
  const chosenByHelper = period.chosenBy === 'HELPER' || f.periodChosenBy === 'HELPER';
  const market = marketLabel(d.market, d.currency);
  const warnings = (Array.isArray(f.warnings) ? f.warnings : []).map((w) => (typeof w === 'string' ? w : w?.message)).filter(Boolean);
  const actions = runCardActions(d);
  const match = d.screenMatch;
  const trials = trialsLines(d);
  const short = f.short && typeof f.short === 'object' ? f.short : null;
  const rules = Array.isArray(f.rules) ? f.rules : null;

  return (
    <div className="helper-card" data-testid="helper-run-card" data-kind={d.kind} data-run-id={d.runId}>
      <div className={`helper-card-strip${kind.draft ? ' helper-card-strip--draft' : ''}`}>
        <span title={kind.title}>{kind.text}</span>
        <span className="helper-card-strip-right"><RunId runId={d.runId} />{timeOf(d.createdAt) ? ` · ${timeOf(d.createdAt)}` : ''}</span>
      </div>
      <div className="helper-card-body">
        {mark && <div className="helper-card-warn" data-testid="helper-run-mark">{mark}</div>}
        <div className="helper-card-title">{[title, d.ticker, timeframeLabel(d.timeframe)].filter(Boolean).join(' · ')}</div>
        <div className="helper-card-sub">
          {[
            `${dayOf(period.start) || dayOf(stamp.firstBar) || '…'} → ${period.endOpen ? 'now' : (dayOf(period.end) || dayOf(stamp.lastBar) || '…')}`,
            period.tradeStart ? `trade start ${dayOf(period.tradeStart)}` : null,
            period.longOnly ? 'Long only' : null,
          ].filter(Boolean).join(' · ')}
        </div>
        <div className="helper-card-sub">
          {[
            stamp.lastBar ? `Last bar ${dayOf(stamp.lastBar)}${d.market === 'MOEX' && d.timeframe === 'HOUR' ? ` ${timeOf(stamp.lastBar) || ''} MSK` : ''}` : null,
            Number.isFinite(stamp.bars) ? `${fmtCount(stamp.bars)} bars` : null,
            market,
          ].filter(Boolean).join(' · ')}
        </div>
        <div className="helper-badges">
          {f.descriptiveOnly && <span className="helper-badge helper-badge--warn" title="Fewer than 30 closed trades: describes this period only, does not prove the strategy">DESCRIPTIVE ONLY</span>}
          {(f.inSample || d.kind === 'DRAFT_PREVIEW') && <span className="helper-badge helper-badge--draft" title="The draft was designed and tested on the same data, so these results flatter it">IN-SAMPLE</span>}
          {chosenByHelper && <span className="helper-badge" title="You did not name a period; the Helper picked this one">period chosen by Helper</span>}
          {stamp.stale && <span className="helper-badge helper-badge--warn" title="The latest bars are not downloaded; results stop at this date">data ends {dayOf(stamp.lastBar)}</span>}
          {stamp.downloadRunning && <span className="helper-badge" title="A download was running while the Helper ran this">download was running</span>}
        </div>
        {d.kind === 'DRAFT_PREVIEW' && (
          <div className="helper-card-sub">
            Designed and previewed on {d.ticker} {timeframeLabel(d.timeframe)} {dayOf(period.start) || dayOf(stamp.firstBar)} – {dayOf(stamp.lastBar)}: these results are in-sample.
          </div>
        )}
        {d.kind === 'REPLAY' && match && (
          <div className={match.match ? 'helper-card-ok' : 'helper-card-warn'} data-testid="helper-replay-match">
            {match.match
              ? `✓ Matches your screen: ${match.run?.closedTrades ?? '—'} trades, Long PnL ${fmtSignedNum(match.run?.longPnL)}`
              : `≠ Differs from your screen: ${match.run?.closedTrades ?? '—'} trades vs ${match.screen?.closedTrades ?? '—'}, Long PnL ${fmtSignedNum(match.run?.longPnL)} vs ${fmtSignedNum(match.screen?.longPnL)}. The form was edited or prices changed since.`}
          </div>
        )}
        {f.countedAttempt === false && d.kind === 'REPLAY' && (
          <div className="helper-card-sub">Not counted as an attempt (same settings, same data).</div>
        )}

        <div className="helper-tiles">
          <Tile label="Long PnL" title="Profit of the long trades per one share; % of the first entry price"
            value={fmtSignedNum(f.longPnl)} tone={toneOf(f.longPnl)}
            sub={Number.isFinite(f.longPnlPct) ? `${fmtSignedPct(f.longPnlPct)} of first entry` : null} />
          <Tile label="Buy & Hold PnL" title="Buying one share at the first close and holding it to the last bar"
            value={fmtSignedPct(bh?.pnlPct)} tone={toneOf(bh?.pnlPct)} sub={bh ? 'of first close' : null} />
          {Number.isFinite(f.vsBuyAndHoldPp) && (
            <Tile label="vs Buy & Hold" title="Long PnL % minus Buy & Hold PnL %, in percentage points"
              value={fmtPp(f.vsBuyAndHoldPp)} tone={toneOf(f.vsBuyAndHoldPp)} />
          )}
          <Tile label="Long Yield" title="Annualized over time in a long position · simple, not compounded (as on the Summary tab)"
            value={Number.isFinite(f.annualYieldPct) ? `${fmtSignedPct(f.annualYieldPct)} / yr` : '—'} tone={toneOf(f.annualYieldPct)} />
          <Tile label="Max Drawdown" title="The deepest fall of the strategy's equity from a peak, per share and %"
            value={`${fmtSignedNum(f.maxDd)} · ${fmtSignedPct(f.maxDdPct)}`} tone={toneOf(f.maxDdPct)} />
          <Tile label="Buy & Hold Max Drawdown" title="The deepest fall of buy & hold over the same period"
            value={fmtSignedPct(bh?.maxDdPct)} tone={toneOf(bh?.maxDdPct)} />
          <Tile label="Closed trades" title="Trades opened and closed in the period; an open position is not counted"
            value={fmtCount(f.closedTrades)}
            sub={Number.isFinite(f.profitable) || Number.isFinite(f.losing) ? `${f.profitable ?? 0} won · ${f.losing ?? 0} lost` : null} />
          <Tile label="Win share" title="Share of closed trades with a profit" value={fmtSharePct(f.winSharePct)} />
          {short && (
            <>
              <Tile label="Short PnL" title="Profit of the short trades per one share"
                value={fmtSignedNum(short.pnl ?? short.shortPnl)} tone={toneOf(short.pnl ?? short.shortPnl)}
                sub={Number.isFinite(short.pnlPct) ? fmtSignedPct(short.pnlPct) : null} />
              <Tile label="Short Trades" title="Closed short trades" value={fmtCount(short.closedTrades ?? short.trades)} />
            </>
          )}
        </div>

        {f.openPosition && (
          <div className="helper-card-sub">
            Open position since {dayOf(f.openPosition.since)}: {fmtSignedNum(f.openPosition.pnl)} ({fmtSignedPct(f.openPosition.pnlPct)})
          </div>
        )}

        {rules && rules.length > 0 && (
          <div className="helper-rules">
            <div className="helper-card-sub">Rules on {fmtCount(rules[0]?.bars)} bars</div>
            {rules.map((r, i) => (
              <div key={`${r.label}-${i}`} className="helper-rule-row">
                <span className="helper-rule-text" title={r.displayLabel || r.label}>{signalWord(r.signalType)} {r.displayLabel || r.label}</span>
                <span className="helper-rule-counts">
                  fired {fmtCount(r.fired)} · not met {fmtCount(r.notMet)}{Number.isFinite(r.notEvaluated) && r.notEvaluated > 0 ? ` · n/e ${fmtCount(r.notEvaluated)}` : ''}
                </span>
              </div>
            ))}
            <div className="helper-card-foot" title="Not evaluated: no data for the condition on that bar">&quot;n/e&quot; = not evaluated (no data for the condition on that bar)</div>
          </div>
        )}

        {warnings.length === 1 && <div className="helper-card-warn">⚠ {warnings[0]}</div>}
        {warnings.length > 1 && (
          <details className="helper-card-warn">
            <summary>⚠ {warnings.length} warnings</summary>
            <ul className="helper-md-ul">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
        )}

        {trials.map((t) => (
          <div key={t.key} className={t.warn ? 'helper-card-warn' : 'helper-card-sub'}
            title={t.key === 'chat' ? 'How many runs this chat made on the same ticker, timeframe and period. Many tries on one period overfit.' : 'All tests of this version on this ticker and timeframe, yours and the Helper\'s'}>
            {t.text}
          </div>
        ))}

        <div className="helper-card-foot">{RUN_FOOTNOTE}</div>
        {actions.length > 0 && <HelperActionRow actions={actions} ctx={{ ...ctx, nameOf: () => d.strategy?.displayName || null }} />}
      </div>
    </div>
  );
}
