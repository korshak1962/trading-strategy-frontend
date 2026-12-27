import InfoTooltip from '../common/InfoTooltip';
import { RATE_TEXTS } from '../../api/editorTexts';
import { rateValuesOf } from '../../utils/rates';

/**
 * The muted notes of a condition that reads an interest rate, one block per condition; null for any other condition.
 * `allowRun`: a strategy (its numbers can be linked to axes), false = a screener filter.
 */
export default function RateNotes({ condition, allowRun = false }) {
  if (rateValuesOf(condition).length === 0) return null;
  return (
    <div className="basis-full order-last text-xs text-gray-500" data-testid="rate-notes">
      <div>
        {allowRun ? RATE_TEXTS.fixed : RATE_TEXTS.sameForAll}
        <InfoTooltip text={allowRun ? `${RATE_TEXTS.fixedInfo} ${RATE_TEXTS.fixedInfoLink}` : RATE_TEXTS.fixedInfo} editor align="left" testId="info-rate-fixed" />
      </div>
      <div>
        {RATE_TEXTS.recession}
        <InfoTooltip text={RATE_TEXTS.recessionInfo} editor align="left" testId="info-rate-recession" />
      </div>
    </div>
  );
}
