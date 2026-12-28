import LoadRates from '../common/LoadRates';
import { RATE_MISSING } from '../common/rateLoad';
import { marketLine, missesRate, missingRateEntries } from './marketLines';

const BOX = {
  grey: 'border-gray-300 bg-white text-gray-800',
  amber: 'border-amber-300 bg-amber-50 text-amber-900',
};

/**
 * One line per condition that is the same for every ticker, above the table of a run or a preview.
 * @param {Object} props
 * @param {Array} props.market normalized `marketConditions` of the result
 * @param {string|number|null} props.resultId a new result starts "Load rates" anew
 * @param {{label: string, run: () => void, disabled?: boolean}|null} [props.again] how the result on screen is made
 *   again; null (an older run) = no "Load rates"
 */
export default function MarketConditions({ market, resultId, again = null }) {
  if (!market?.length) return null;
  const load = again && missesRate(market);
  const loadAt = market.findIndex((c) => c.status === 'NOT_EVALUATED' && c.reason === RATE_MISSING);
  return (
    <div className="flex flex-col gap-2" data-testid="market-conditions">
      {market.map((c, i) => {
        const line = marketLine(c, !!again);
        const open = c.status === 'NOT_EVALUATED';
        return (
          <div key={c.index ?? i} role="status" data-testid="market-condition" data-status={c.status}
            className={`p-3 rounded border text-sm ${open ? BOX.amber : BOX.grey}`}>
            {!open && (
              <span className={`font-semibold mr-1 ${c.status === 'PASS' ? 'text-green-700' : 'text-red-700'}`} aria-hidden="true">
                {c.status === 'PASS' ? '✓' : '✗'}
              </span>
            )}
            <span className={open ? 'font-semibold' : ''}>{line.title}</span> {line.text}
            {c.earlierText && <div className="mt-1" data-testid="market-condition-earlier">{c.earlierText}</div>}
            {load && i === loadAt && (
              <LoadRates key={resultId} warnings={missingRateEntries(market)}
                againLabel={again.label} onAgain={again.run} disabled={again.disabled} />
            )}
          </div>
        );
      })}
    </div>
  );
}
