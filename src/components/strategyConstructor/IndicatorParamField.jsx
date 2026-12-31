// src/components/strategyConstructor/IndicatorParamField.jsx
//
// One number of an indicator in the run form (Backtest / Signals: the Value; Optimize: Min, Max, Step), drawn from the
// server's description (indicatorParams.js). Clearing a box returns to the strategy's number. A switch is a Yes / No list,
// in Optimize too: it is never searched.
import CommitNumberInput from '../common/CommitNumberInput';
import InfoTooltip from '../common/InfoTooltip';
import { OPTIMIZE_FIELD_DESCRIPTIONS } from '../../utils/paramDescriptions';
import YesNoSelect from '../common/YesNoSelect';
import { conditionNumbersText, indicatorParamProblem, indicatorParamTooltip, numberLabel, numberSpecOf, savedParam } from './indicatorParams';

const RANGE = [['min', 'Min'], ['max', 'Max'], ['step', 'Step']];

/**
 * @param {Object} props
 * @param {string} props.name the run parameter
 * @param {Object} props.param its {value, min, max, step}; without numbers = each condition its own
 * @param {Object|null} props.dto the strategy version; null while it is not loaded (then a box cannot be cleared)
 * @param {boolean} props.optimize
 * @param {string|null} [props.refusal] the server's message about this number
 * @param {React.ReactNode} [props.chip] the mark of a parameter profile (Optimize)
 * @param {string} [props.note] a grey note, shown when there is no other line
 * @param {(field: string, x: number|null) => void} props.onCommit
 */
export default function IndicatorParamField({ name, param, dto = null, optimize, refusal = null, chip = null, note = '', onCommit }) {
  const spec = numberSpecOf(name, dto);
  const label = numberLabel(name, dto); // the full one, for a screen reader
  const saved = savedParam(dto, name);
  const id = `ipf-${`${dto?.key || ''}-${name}`.replace(/[^A-Za-z0-9]+/g, '-')}`;
  const problem = indicatorParamProblem(name, param, optimize ? 'optimize' : 'backtest', dto) || refusal;
  const line = problem || conditionNumbersText(name, param, dto) || note;
  const flag = spec?.flag;
  const yesNo = flag && (
    <YesNoSelect value={!optimize || param.min === param.max ? param.value : null} onChange={(x) => onCommit('value', x)}
      data-param={name} data-field="value" aria-label={label} aria-describedby={line ? id : undefined} aria-invalid={problem ? true : undefined}
      className={optimize ? 'param-optimize-input' : 'param-input'} />
  );
  const box = (field, title) => (
    <CommitNumberInput
      value={param[field]} allowEmpty={!!dto && field !== 'step'} onCommit={(x) => onCommit(field, x)}
      placeholder={saved?.[field] != null ? String(saved[field]) : undefined} // an emptied box: the number that comes back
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
          {spec?.label}
          <InfoTooltip text={indicatorParamTooltip(name, dto)} />
          {chip}
        </div>
        <div className="param-optimize-fields">
          {yesNo || RANGE.map(([field, title]) => (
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
        <span className="param-name" title={name}>{spec?.label}:</span>
        <InfoTooltip text={indicatorParamTooltip(name, dto)} />
      </label>
      {yesNo || box('value')}
      {message}
    </div>
  );
}
