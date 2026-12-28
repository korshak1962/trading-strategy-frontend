import InfoTooltip from '../common/InfoTooltip';
import { RATE_TEXTS } from '../../api/editorTexts';
import { hasLength } from '../../api/indicatorCatalog';
import { passesWhenYieldsFall, rateValuesOf } from '../../utils/rates';

/**
 * The muted notes of a condition that reads an interest rate, one block per condition; null for any other condition.
 * The recession note only where falling yields lead to a pass.
 * `allowRun`: a strategy (its numbers can be linked to axes), false = a screener filter.
 */
export default function RateNotes({ condition, allowRun = false }) {
  const values = rateValuesOf(condition);
  if (values.length === 0) return null;
  const withLength = values.some((o) => hasLength(o.kind, o.n));
  const fixed = withLength ? RATE_TEXTS.fixed : RATE_TEXTS.fixedNoLength;
  const info = withLength ? RATE_TEXTS.fixedInfo : RATE_TEXTS.fixedInfoNoLength;
  return (
    <div className="basis-full order-last text-xs text-gray-500" data-testid="rate-notes">
      <div>
        {allowRun ? fixed : RATE_TEXTS.sameForAll}
        <InfoTooltip text={allowRun ? `${info} ${RATE_TEXTS.fixedInfoLink}` : info} editor align="left" testId="info-rate-fixed" />
      </div>
      {passesWhenYieldsFall(condition) && (
        <div>
          {RATE_TEXTS.recession}
          <InfoTooltip text={RATE_TEXTS.recessionInfo} editor align="left" testId="info-rate-recession" />
        </div>
      )}
    </div>
  );
}
