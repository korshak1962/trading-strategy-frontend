// src/components/StrategySelector.jsx
//
// Adds strategies to the run (Backtest, Optimize, Signals). The list goes back to its first line after a choice, so the
// line under it names what is selected; a strategy already there is marked and cannot be picked again.
import './StrategySelector.css';
import { constructedLabel as constructedName, isConstructedInfo, parseConstructedKey } from './strategyConstructor/constructedFormat';

// A constructed strategy (StrategyInfoDTO kind CONSTRUCTED, name = request key Constructed:<id>@<v>)
// is listed by its display name and version; selecting it pins that version (O2). One created from
// a code template (stage 3a, StrategyInfoDTO.templateId) is marked "template".
const constructedLabel = (s) => {
  const version = s.version ?? parseConstructedKey(s.name)?.version;
  return `${s.displayName || s.name}${version != null ? ` · v${version}` : ''}${s.templateId ? ' · template' : ''}`;
};

const labelOf = (s) => (isConstructedInfo(s) ? constructedLabel(s) : s.name);

/** The name of a selected strategy, as the list shows it; a version the list no longer has keeps its name and number. */
const selectedLabel = (key, availableStrategies) => {
  const listed = availableStrategies.find((s) => s.name === key);
  if (listed) return labelOf(listed);
  const pinned = parseConstructedKey(key);
  return pinned ? `${constructedName(key, availableStrategies, { withVersion: false })} · v${pinned.version}` : key;
};

const StrategyOption = ({ strategy, added }) => (
  <option value={strategy.name} disabled={added}>{added ? '✓ ' : ''}{labelOf(strategy)}</option>
);

/**
 * @param {Object} props
 * @param {Array} props.availableStrategies
 * @param {string[]} [props.selected] the keys of the strategies already added, in their order
 * @param {(strategy: Object) => void} props.onAddStrategy
 */
const StrategySelector = ({ availableStrategies, selected = [], onAddStrategy }) => {
  const option = (strategy) => (
    <StrategyOption key={strategy.name} strategy={strategy} added={selected.includes(strategy.name)} />
  );

  const handleChange = (e) => {
    const name = e.target.value;
    if (!name) return;

    const strategy = availableStrategies.find(s => s.name === name);
    if (strategy) {
      onAddStrategy(strategy);
    }
    // Back to the first line: the next choice adds another one
    e.target.value = '';
  };

  const builtIn = availableStrategies.filter(s => !isConstructedInfo(s));
  const constructed = availableStrategies.filter(isConstructedInfo);

  return (
    <div className="strategy-selector">
      <div className="strategy-selector-controls">
        <select
          defaultValue=""
          onChange={handleChange}
          className="strategy-selector-select block w-full max-w-full min-w-0 p-2 border rounded bg-white"
          data-testid="strategy-selector"
        >
          <option value="">{selected.length > 0 ? 'Add another strategy…' : 'Add a strategy…'}</option>
          {constructed.length === 0 ? builtIn.map(option) : (
            <>
              <optgroup label="Strategies">
                {builtIn.map(option)}
              </optgroup>
              <optgroup label="Constructed strategies">
                {constructed.map(option)}
              </optgroup>
            </>
          )}
        </select>
      </div>
      {selected.length > 0 && (
        <p className="mt-1 text-sm text-gray-600 break-words" data-testid="strategy-selected">
          Selected: {selected.map((key) => selectedLabel(key, availableStrategies)).join(', ')}
        </p>
      )}
    </div>
  );
};

export default StrategySelector;
