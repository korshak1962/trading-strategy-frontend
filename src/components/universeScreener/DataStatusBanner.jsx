// src/components/universeScreener/DataStatusBanner.jsx
//
// Under the counts of a run / preview (screener logs/agents/architect_filter_missing_data_v1.md §5):
// says that prices are missing, that unchecked tickers did not fail the filter, and offers
// "Download prices"; then the progress, and the filter runs again. `DataStatusView` draws a state,
// the default export binds it to the result on screen (useFilterData.js).
import useFilterData, { missingCount, shortDay } from './useFilterData';
import { reasonText } from './conditionFormat';
import { RATE_MISSING } from '../common/rateLoad';

/** From this share of the tickers on the notice is a block, below it one line. */
const LARGE_SHARE = 0.1;

const tickersOf = (n) => `${n} ${n === 1 ? 'ticker' : 'tickers'}`;
const nOfM = (n, m) => `${n} of ${tickersOf(m)}`;
const sampleText = (sample, total) => (sample.length === 0 ? ''
  : `${sample.join(', ')}${total > sample.length ? ` and ${total - sample.length} more` : ''}`);
const shortReason = (r) => reasonText(r).replace(/\s*[(:].*$/, '');

const button = 'py-1 px-3 bg-amber-600 text-white rounded hover:bg-amber-700 disabled:bg-gray-400';

function Block({ children, testId = 'data-status-banner' }) {
  return (
    <div className="p-3 rounded border border-amber-300 bg-amber-50 text-sm text-amber-900 flex flex-col gap-2" role="status" data-testid={testId}>
      {children}
    </div>
  );
}

function Bar({ progress }) {
  const pct = progress?.total ? Math.min(100, Math.round((100 * progress.done) / progress.total)) : 0;
  return (
    <div className="h-1.5 rounded bg-gray-200 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="h-full bg-blue-600" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * @param {Object} props
 * @param {Object} props.state the flow state of useFilterData.js
 * @param {number} props.members tickers of the result (the M of "not checked: N of M")
 * @param {'run'|'preview'} props.kind
 * @param {boolean} [props.ratesTold] a line above already names the missing yield: it is not told again here
 * @param {() => void} props.onDownload
 * @param {() => void} props.onRerun
 */
export function DataStatusView({ state, members, kind, ratesTold = false, onDownload, onRerun }) {
  const { phase, status: s, progress, finished, error, auto } = state;
  if (phase === 'CHECKING') return null;
  const what = kind === 'preview' ? 'preview' : 'filter';

  if (phase === 'STARTING') return <Block><div>Starting the download…</div></Block>;
  if (phase === 'RERUNNING') return <Block><div>Prices are loaded. The {what} is running again…</div></Block>;
  if (phase === 'RUNNING') {
    return (
      <Block>
        <div>Downloading prices{progress ? `: ${nOfM(progress.done, progress.total)}` : '…'}</div>
        <Bar progress={progress} />
        <div className="text-xs">
          {!auto
            ? `When it finishes, run the ${what} again here.`
            : `The ${what} runs again when it finishes. If you leave this page or change the ${what}, the download goes on, but you start the ${what} yourself.`}
        </div>
      </Block>
    );
  }
  if (phase === 'WAITING') {
    return (
      <Block>
        <div>Another download is running{progress ? ` (${progress.done} of ${progress.total})` : ''}. Yours starts after it if it is still needed.</div>
        <Bar progress={progress} />
      </Block>
    );
  }

  const missing = missingCount(s);
  const unchecked = s && s.notEvaluated > 0 ? `${nOfM(s.notEvaluated, Math.max(members || 0, s.notEvaluated))}` : null;
  const large = missing > 0 && missing >= LARGE_SHARE * s.checked;
  const other = (s?.other || []).filter((o) => !(ratesTold && o.reason === RATE_MISSING));
  const otherCount = other.reduce((n, o) => n + o.count, 0);
  const otherShown = otherCount > 0 && otherCount >= LARGE_SHARE * (members || s.checked);
  const loaded = !!finished || (missing === 0 && s?.rerun === true);
  const rerunButton = loaded && (
    <button type="button" className={button} onClick={onRerun} data-testid="data-status-rerun">
      {kind === 'preview' ? 'Preview again' : 'Run again'}
    </button>
  );
  const downloadButton = missing > 0 && (
    <button type="button" className={button} onClick={onDownload} data-testid="data-status-download">Download prices</button>
  );

  return (
    <>
      {error && (missing > 0 || loaded
        ? <div className="text-sm text-red-700" role="alert" data-testid="data-status-error">{error}</div>
        : <div className="text-sm text-gray-600" role="status" data-testid="data-status-error">{error}</div>)}
      {loaded && (
        <Block testId="data-status-loaded">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {finished
                ? `The download finished: ${nOfM(finished.done, finished.total)} loaded${finished.failed > 0 ? `, ${finished.failed} of ${finished.total} failed` : ''}.`
                : 'Prices are loaded now.'}
              {' '}These results are from before.
            </span>
            {rerunButton}
          </div>
        </Block>
      )}
      {large && (
        <Block>
          {s.notEvaluated === 0 && s.behind.count > 0 ? (
            <div>
              <b>These results use prices up to {shortDay(s.basisDay)}.</b> The last closed session is {shortDay(s.expectedDay)}.
              {' '}Prices are missing for {nOfM(missing, s.checked)}.
            </div>
          ) : (
            <>
              <div className="font-semibold">Prices are missing for {nOfM(missing, s.checked)}</div>
              {s.behind.count > 0 && (
                <div>Most end on {shortDay(s.behind.lastDay)}; the last closed session is {shortDay(s.expectedDay)}.</div>
              )}
            </>
          )}
          {s.historyPending > 0 && <div>{nOfM(s.historyPending, s.checked)} {s.historyPending === 1 ? 'has' : 'have'} no price history yet; it is loaded too.</div>}
          {unchecked && <div>{unchecked} were not checked. They did not fail the filter.</div>}
          <div className="flex flex-wrap items-center gap-2">
            {downloadButton}
            <span className="text-xs">A full download can take about half an hour.</span>
          </div>
        </Block>
      )}
      {missing > 0 && !large && (
        <Block>
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {s.behind.count > 0
                && `Prices of ${nOfM(s.behind.count, s.checked)} end before ${shortDay(s.expectedDay)}${s.behind.sample.length ? ` (${sampleText(s.behind.sample, s.behind.count)})` : ''}. `}
              {s.historyPending > 0 && `${nOfM(s.historyPending, s.checked)} ${s.historyPending === 1 ? 'has' : 'have'} no price history yet. `}
              {unchecked && `${unchecked} were not checked; they did not fail the filter.`}
            </span>
            {downloadButton}
          </div>
        </Block>
      )}
      {s && s.noNewer.count > 0 && (
        <div className="text-sm text-gray-600" data-testid="data-status-no-newer">
          {nOfM(s.noNewer.count, s.checked)} {s.noNewer.count === 1 ? 'has' : 'have'} no newer prices at the source (halted or delisted?)
          {s.noNewer.sample.length ? `: ${sampleText(s.noNewer.sample, s.noNewer.count)}` : ''}.
        </div>
      )}
      {otherShown && (
        <div className="text-sm text-gray-600" data-testid="data-status-other">
          {nOfM(otherCount, Math.max(members || s.checked, otherCount))} were not checked: {other.map((o) => `${shortReason(o.reason)} (${o.count})`).join(', ')}.
          {' '}They did not fail the filter. A download does not fix this; see the reason in the table.
        </div>
      )}
    </>
  );
}

/**
 * @param {Object} props
 * @param {'run'|'preview'} props.kind
 * @param {number|string} props.id run / preview id
 * @param {number} props.members
 * @param {boolean} [props.ratesTold] see DataStatusView
 * @param {() => (void|Promise)} props.onRerun runs the same filter / previews the draft again
 * @param {() => boolean} props.canRerun may the rerun start by itself now
 */
export default function DataStatusBanner({ kind, id, members, ratesTold = false, onRerun, canRerun }) {
  const { state, download, rerun } = useFilterData({ kind, id, onRerun, canRerun });
  return <DataStatusView state={state} members={members} kind={kind} ratesTold={ratesTold} onDownload={download} onRerun={rerun} />;
}
