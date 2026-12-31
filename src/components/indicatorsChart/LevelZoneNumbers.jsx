// src/components/indicatorsChart/LevelZoneNumbers.jsx
//
// The zone numbers in the Levels dialog of the Indicators Chart: the folded group of the editor and the run form, its
// fields drawn from the server's description. Typing changes the draft only; the map is asked for after OK.
import YesNoSelect from '../common/YesNoSelect';
import InfoTooltip from '../common/InfoTooltip';
import IndicatorNumbersGroup from '../strategyConstructor/IndicatorNumbersGroup';
import { belowNoteOf } from '../strategyConstructor/indicatorParams';
import { LEVEL_MIN_TOUCHES } from '../../utils/levelZones';
import { LEVEL_VIEW_TEXT, changedLevelNumbers } from './indicatorSet';
import { levelBoxValue, levelNumbersOfDraft, levelValueOf } from './levelZoneDraft';

const MIN_TOUCHES_TEXT = 'Empty = zones with any number of touches are drawn. A number, also the default of strategies, hides the zones with fewer. '
  + 'This chart counts turns only; a strategy also counts its own retests and failed breakouts, so a number here may hide a zone that a strategy trades.';

/**
 * @param {Object} props
 * @param {Array} props.specs the described numbers (indicatorSpecs)
 * @param {Object} props.draft {path: what is typed}
 * @param {Object} props.errors {path: message}
 * @param {(draft: Object) => void} props.onChange
 * @param {boolean} [props.ofView] the numbers came with a strategy's run or a link
 */
export default function LevelZoneNumbers({ specs, draft, errors, onChange, ofView = false }) {
  const wrong = specs.find((s) => errors[s.path])?.path ?? null;
  const valueOf = (path) => levelValueOf(specs, draft, path);
  const set = (path, v) => onChange({ ...draft, [path]: v });
  const changed = changedLevelNumbers(levelNumbersOfDraft(specs, wrong ? {} : draft), specs);
  return (
    <div data-testid="ic-level-numbers">
      {ofView && <div className="ic-dialog__hint" data-testid="ic-level-view">{LEVEL_VIEW_TEXT} Change one of them and press OK to keep them as your own.</div>}
      <IndicatorNumbersGroup id="ic-level-numbers-group" title={specs[0].group?.title || 'Level zone settings'}
        changed={wrong ? errors[wrong] : changed} openKey={wrong}>
        <div className="ic-dialog__hint">
          They decide which zones exist. The map is computed again after OK; settings that give very many zones can take half a minute on 5 Min.
        </div>
        {specs.map((s) => {
          const minTouches = s.path === LEVEL_MIN_TOUCHES;
          const id = `ic-level-${s.path.replace(/[^A-Za-z0-9]+/g, '-')}`;
          const note = belowNoteOf(s, valueOf);
          const common = { id, 'data-param': s.path, 'aria-invalid': errors[s.path] ? true : undefined };
          return (
            <div key={s.path} className="ic-dialog__field mt-2">
              <span className="ic-dialog__label"><label htmlFor={id}>{s.label}</label> {s.help && <InfoTooltip text={s.help} align="left" />}</span>
              {s.flag
                ? <YesNoSelect {...common} value={Number(levelBoxValue(s, draft))} onChange={(x) => set(s.path, x)} />
                : <input {...common} type="text" inputMode="decimal" autoComplete="off" value={levelBoxValue(s, draft)}
                  placeholder={minTouches ? 'any' : String(s.start ?? '')} onChange={(e) => set(s.path, e.target.value)} />}
              {minTouches && <span className="ic-dialog__hint" data-testid="ic-level-min-touches">{MIN_TOUCHES_TEXT}</span>}
              {errors[s.path]
                ? <span className="ic-dialog__error" role="alert" data-testid="ic-param-error">{errors[s.path]}</span>
                : note && <span className="ic-dialog__hint">{note}</span>}
            </div>
          );
        })}
        {Object.keys(draft).length > 0 && (
          <button type="button" className="ic-btn mt-2" onClick={() => onChange({})} data-testid="ic-level-reset">Reset to defaults</button>
        )}
      </IndicatorNumbersGroup>
    </div>
  );
}
