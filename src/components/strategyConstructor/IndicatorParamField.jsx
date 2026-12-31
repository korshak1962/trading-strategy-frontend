// src/components/strategyConstructor/IndicatorParamField.jsx
//
// One number of an indicator in the run form (Backtest / Signals: the Value; Optimize: Min, Max, Step), drawn from the
// server's description (indicatorParams.js). Clearing a box returns to the strategy's number.
import CommitNumberInput from '../common/CommitNumberInput';
import InfoTooltip from '../common/InfoTooltip';
import { OPTIMIZE_FIELD_DESCRIPTIONS } from '../../utils/paramDescriptions';
import { conditionNumbersText, indicatorParamLabel, indicatorParamProblem, indicatorParamTooltip } from './indicatorParams';

const RANGE = [['min', 'Min'], ['max', 'Max'], ['step', 'Step']];

/**
 * @param {Object} props
 * @param {string} props.name the run parameter
 * @param {Object} props.param its {value, min, max, step}; without numbers = each condition its own
 * @param {Object|null} props.dto the strategy version; null while it is not loaded (then a box cannot be cleared)
 * @param {boolean} props.optimize
 * @param {string|null} [props.refusal] the server's message about this number
 * @param {React.ReactNode} [props.chip] the mark of a parameter profile (Optimize)
 * @param {(field: string, x: number|null) => void} props.onCommit
 */
export default function IndicatorParamField({ name, param, dto = null, optimize, refusal = null, chip = null, onCommit }) {
  const label = indicatorParamLabel(name);
  const id = `ipf-${`${dto?.key || ''}-${name}`.replace(/[^A-Za-z0-9]+/g, '-')}`;
  const problem = indicatorParamProblem(name, param, optimize ? 'optimize' : 'backtest') || refusal;
  const line = problem || conditionNumbersText(name, param, dto);
  const box = (field, title) => (
    <CommitNumberInput
      value={param[field]} allowEmpty={!!dto && field !== 'step'} onCommit={(x) => onCommit(field, x)}
      data-param={name} data-field={field} aria-label={title ? `${label}, ${title}` : label}
      aria-describedby={line ? id : undefined} aria-invalid={problem ? true : undefined}
      className={optimize ? 'param-optimize-input' : 'param-input'}
    />
  );
  const message = line && (
    <div id={id} className={`col-span-full text-xs ${problem ? 'text-red-600' : 'text-gray-500'}`} role={problem ? 'alert' : undefined}
      data-testid={problem ? 'indicator-param-error' : 'indicator-param-line'}>{line}</div>
  );
  if (optimize) {
    return (
      <div className="param-optimize-card">
        <div className="param-optimize-name" title={name}>
          {label}
          <InfoTooltip text={indicatorParamTooltip(name)} />
          {chip}
        </div>
        <div className="param-optimize-fields">
          {RANGE.map(([field, title]) => (
            <div key={field} className="param-optimize-field">
              <span className="param-optimize-field-label">
                {title}
                <InfoTooltip text={OPTIMIZE_FIELD_DESCRIPTIONS[field]} />
              </span>
              {box(field, title)}
            </div>
          ))}
        </div>
        {message && <div className="mt-1">{message}</div>}
      </div>
    );
  }
  return (
    <div className="param-row param-row--constructed">
      <label className="param-label">
        <span className="param-name" title={name}>{label}:</span>
        <InfoTooltip text={indicatorParamTooltip(name)} />
      </label>
      {box('value')}
      {message}
    </div>
  );
}
