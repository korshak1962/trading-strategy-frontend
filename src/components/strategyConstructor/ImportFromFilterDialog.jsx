// src/components/strategyConstructor/ImportFromFilterDialog.jsx
//
// "Use a screener filter in a rule" (stage 4c-2b, screener logs/agents/designer_constructor_stage4c2b_v1.md
// §2, architect_constructor_stage4c2b_v1.md §2.1 / §4.2). Two modes:
//   Link (default) - the rule uses the filter's current version as it is (a stored snapshot, read-only
//     in the rule, thresholds not optimized); a newer filter version shows in the rule with Update.
//   Copy - the conditions are copied into the rule as ordinary, editable conditions.
// Both answers come from the single server converter `POST /filter-conditions` (owner Q4): it skips
// touch counts and turns a real channel yield limit into a slope condition on Copy (Q-C9″), and refuses
// Link for both (400 CHANNEL_METRIC_B / FILTER_LINK_YIELD_LIMIT → "Switch to Copy"). Only the filter's
// current version is offered (D-L4). Nothing is saved here: the rule goes into the editor draft.
import { useEffect, useRef, useState } from 'react';
import { listFilters } from '../../api/screenerApi';
import { describeApiError } from '../../api/httpClient';
import { FILTER_MODE, filterConditions } from '../../api/constructedApi';
import { ruleConditionCaption } from './constructedFormat';
import {
  dialogRows, filterOptionText, isLinkBlocked, linkBlockedText, narrowedRunTfsText, roomLine, splitFilterWarnings,
  targetOptions, worksOnText,
} from './filterLinkFormat';
import { conditionText, EDITOR_MODE } from '../../utils/displayLabels';
import InfoTooltip from '../common/InfoTooltip';
import { warningInfoText } from '../../utils/warningItems';
import { useEditorHelp } from '../../api/editorTexts';
import '../watch/watch.css';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ESCAPE_LEVEL } from '../../utils/escapeStack';
import { filterCopyNumbers, filterLinkNumbersNote } from './strategyNumbers';
import { filterCopyWidth, filterLinkWidthNote, filterWidthChoiceSetting } from './channelMinWidth';
import { filterCopyConfirm, filterLinkConfirmNote } from './channelConfirm';
import FilterWidthChoice from './FilterWidthChoice';

const sel = 'p-2 border rounded text-sm bg-white';
const segBtn = (active) => `py-1 px-3 text-sm border ${active ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600' : 'bg-white hover:bg-gray-100 text-gray-700'}`;

const IMPORT_TEXTS = Object.freeze({
  how: 'Link: the rule uses the filter\'s conditions as they are at this version, read-only. When the filter changes you see a newer version and update with one click; the strategy never changes by itself. Their thresholds are not optimized. Copy: the conditions are copied into the rule; you can edit them and link their thresholds to parameters. Later filter versions do not change the rule.',
  linkSeg: 'Read-only, follows the filter\'s versions (you update).',
  copySeg: 'Editable copy; no connection to the filter afterwards.',
  linkExplain: (v) => `The rule uses the filter's v${v} conditions as they are. They are shown read-only in the rule. When the filter gets a newer version, the rule shows it and you update with one click. Their thresholds are not optimized — choose Copy to edit or optimize them.`,
  copyExplain: 'The conditions are copied into the rule. You can edit them and link their thresholds to parameters. Later versions of the filter do not change the rule.',
  worksOn: 'The filter\'s conditions use fixed timeframes (day channel, week highs / lows). A strategy with them can be backtested only on these timeframes; other timeframes are refused when you run it.',
  into: 'A new rule with the signal you pick, or add to an existing rule. Linked filters count toward the 10-condition limit by their number of conditions.',
  channel: 'Semantics B: on bar t the channel tree after bar t−1, from the ticker\'s first bar. Detector settings come from the filter (coverage, min length, min width); min age 0 bars.',
  skipped: 'Touches of the channel lines are worked out from today\'s channel only (the screener\'s view) and are not available in strategies yet.',
  skippedStrategy: 'The filter checks a strategy\'s signals (a STRATEGY condition). A strategy can\'t be used inside a strategy, so this condition is not copied (code: FILTER_COPY_STRATEGY_SKIPPED).',
  added: 'Yield limit of the filter\'s channel detector. In a strategy the channel has no yield limit, so it becomes this slope condition on the same channel.',
});

const GLYPH = {
  used: { mark: '✓', cls: 'text-green-700', word: 'used as is' },
  added: { mark: '+', cls: 'text-green-700', word: 'added' },
  skipped: { mark: '−', cls: 'text-gray-400', word: 'skipped' },
  blocked: { mark: '✕', cls: 'text-red-700', word: 'blocks Link' },
};

/**
 * @param {Object} props
 * @param {Array} props.rules rules of the draft (targets "add to rule")
 * @param {Object|null} [props.channelMinWidth] the draft's Min channel width (null = an older strategy): the Copy note
 * @param {string[]} props.signalTypes allowed types (meta) for a new rule
 * @param {number} props.maxConditions
 * @param {string[]} [props.currentRunTfs] the TFs the strategy runs on now (the "narrows" line)
 * @param {string} [props.evalTf] the TF the code captions are written for
 * @param {Object|null} [props.channelConfirm] the draft's Confirm bars / Confirm width (null = an older strategy)
 * @param {Object|null} [props.indicatorParams] the draft's indicator numbers (Coverage, …)
 * @param {Array} [props.axes] the draft's axes (a linked number)
 * @param {string} [props.strategyName] the strategy's name (the Min channel width choice)
 * @param {(target: {ruleIndex: number|null, signalType: string}, dto: Object, opts: {minWidth?: Object}) => void} props.onImport
 *   `dto` = the normalized FilterConditionsDTO of the chosen mode; `opts.minWidth` = `{setting, ownValues}` when the
 *   user chose one Min channel width for the whole strategy (Copy of an × ATR filter into an older strategy)
 * @param {() => void} props.onClose
 */
export default function ImportFromFilterDialog({
  rules, channelMinWidth = null, channelConfirm = null, indicatorParams = null, axes = [], signalTypes, maxConditions, currentRunTfs = [], evalTf = 'DAY', onImport, onClose, strategyName = '',
}) {
  const [filters, setFilters] = useState(null);
  const [filterId, setFilterId] = useState('');
  const [mode, setMode] = useState(FILTER_MODE.LINK);
  const [dto, setDto] = useState(null);
  const [blocked, setBlocked] = useState(null);       // {err, copy: dto|null}: a refused LINK
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [target, setTarget] = useState('new');
  const [signalType, setSignalType] = useState(signalTypes[0] || 'LongOpen');
  // stage 4: one Min channel width for the whole strategy (Copy of an × ATR filter into an older strategy)
  const [widthChoice, setWidthChoice] = useState(null);
  const [widthTyped, setWidthTyped] = useState('');
  const selectRef = useRef(null);
  const linkRef = useRef(null);
  const copyRef = useRef(null);

  useEffect(() => { selectRef.current?.focus?.(); }, []);

  useEffect(() => {
    let alive = true;
    listFilters()
      .then((list) => { if (alive) setFilters(list); })
      .catch((err) => { if (alive) { setFilters([]); setError(describeApiError(err)); } });
    return () => { alive = false; };
  }, [reload]);

  useEffect(() => {
    setDto(null);
    setBlocked(null);
    setWidthChoice(null);
    setWidthTyped('');
    if (!filterId) return undefined;
    let alive = true;
    setBusy(true);
    setError(null);
    const ask = (m) => filterConditions({ filterId: Number(filterId), mode: m });
    ask(mode)
      .then((d) => { if (alive) setDto(d); })
      .catch(async (err) => {
        if (!alive) return;
        if (mode === FILTER_MODE.LINK && isLinkBlocked(err)) {
          // the rows of the refused filter: COPY's answer, the refusing rows marked ✕ (designer §2.4)
          let copy = null;
          try { copy = await ask(FILTER_MODE.COPY); } catch { copy = null; }
          if (alive) setBlocked({ err, copy });
          return;
        }
        if (err.status === 404) {
          setError('The filter no longer exists. The list is reloaded.');
          setFilterId('');
          setReload((n) => n + 1);
          return;
        }
        setError(err.status === 409
          ? `${filterLabelOf(filters, filterId)} was saved by a newer server and can't be read here.`
          : describeApiError(err));
      })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
    // `filters` only names the filter in a message
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterId, mode, reload]);

  // Escape closes this dialog only (escape stack: the editor behind it keeps the key)
  useEscapeLayer(() => { onClose(); }, { level: ESCAPE_LEVEL.DIALOG });

  // tester F6: signal types as the rule editor's select names them ("Buy (open long)")
  const signalHelp = useEditorHelp().signalTypes;
  const typeLabel = (t) => signalHelp[t]?.label || t;
  const isLink = mode === FILTER_MODE.LINK;
  const shown = dto || blocked?.copy || null;
  const rows = dialogRows(shown, {
    blocked: !dto && !!blocked,
    textOf: (c) => conditionText(c, { mode: EDITOR_MODE }),
  });
  const needed = dto ? dto.conditions.length : 0;
  const options = targetOptions(rules, { mode, filterId: filterId ? Number(filterId) : null, needed, maxConditions, typeLabel });
  const targetIndex = target === 'new' ? null : Number(target);
  const targetRule = targetIndex == null ? null : rules[targetIndex];
  const targetOpt = options.find((o) => o.value === target);
  const room = dto ? roomLine(targetRule, needed, { mode, maxConditions, index: targetIndex }) : null;
  const { info, warn } = splitFilterWarnings(dto?.warningItems);
  const channelCount = (shown?.conditions || []).filter((c) => c.condition?.type === 'CHANNEL_METRIC').length;
  const version = shown?.filter?.version;
  const tfs = dto?.runTimeFrames || [];
  // tester F6: a strategy without conditions runs on nothing yet - no "narrows" line
  const hasConditions = (rules || []).some((r) => (r.conditions || []).length > 0);
  const narrowed = dto && hasConditions ? narrowedRunTfsText(currentRunTfs, tfs) : null;
  const copyWidth = dto && !isLink ? filterCopyWidth({ rules, channelMinWidth }, dto.channelMinWidth) : null;
  const linkWidthNote = dto && isLink ? filterLinkWidthNote({ rules, channelMinWidth }, dto.channelMinWidth) : '';
  const confirmDraft = { rules, channelConfirm };
  const confirmNote = !dto ? '' : isLink ? filterLinkConfirmNote(confirmDraft, dto.channelConfirm) : filterCopyConfirm(confirmDraft, dto.channelConfirm).note;
  const numbersDraft = { rules, indicatorParams, axes };
  const numbersNote = !dto ? '' : isLink ? filterLinkNumbersNote(numbersDraft, dto.conditions)
    : filterCopyNumbers(numbersDraft, dto.conditions, dto.indicatorParams).note;
  const chosenWidth = copyWidth?.choose ? filterWidthChoiceSetting(copyWidth.choose, widthChoice, widthTyped) : null;
  const widthPending = !!copyWidth?.choose && !chosenWidth;
  const canApply = !!dto && needed > 0 && !room?.over && !targetOpt?.disabled && !busy && !widthPending;

  const doImport = () => {
    if (!canApply) return;
    onImport({ ruleIndex: targetIndex, signalType }, dto,
      chosenWidth ? { minWidth: { setting: chosenWidth, ownValues: copyWidth.choose.ownValues } } : {});
  };

  const onSegKey = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next = isLink ? FILTER_MODE.COPY : FILTER_MODE.LINK;
    setMode(next);
    (next === FILTER_MODE.LINK ? linkRef : copyRef).current?.focus?.();
  };

  return (
    <div className="watch-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="watch-modal watch-modal--wide" role="dialog" aria-modal="true" aria-labelledby="import-filter-title" data-testid="import-filter-dialog">
        <div className="flex items-start justify-between gap-2 mb-3">
          <h2 id="import-filter-title" className="text-lg font-bold">Use a screener filter in a rule</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-800" aria-label="Close">✕</button>
        </div>

        <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="import-filter">Filter</label>
        <select id="import-filter" ref={selectRef} className={`${sel} w-full`} value={filterId}
          onChange={(e) => { setFilterId(e.target.value); setTarget('new'); }}
          disabled={filters == null} data-testid="import-filter-select">
          <option value="">{filters == null ? 'Loading filters…' : filters.length === 0 ? 'No filters' : 'Choose a filter'}</option>
          {(filters || []).map((f) => (
            // Stage 3b-0b: an unreadable filter has no conditions to use
            <option key={f.id} value={f.id} disabled={!!f.unreadable}
              title={f.unreadable || (f.active === false ? 'Switched off in the Screener: it is not run on schedule. A link works the same.' : undefined)}>
              {filterOptionText(f)}
            </option>
          ))}
        </select>
        {filters != null && filters.length === 0 && (
          <p className="mt-2 text-sm text-gray-500" data-testid="import-filter-empty">
            No screener filters yet. Create one on the Universe Screener tab.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-gray-700">How</span>
          <div role="radiogroup" aria-label="How" className="inline-flex" onKeyDown={onSegKey} data-testid="import-filter-mode">
            <button ref={linkRef} type="button" role="radio" aria-checked={isLink} tabIndex={isLink ? 0 : -1}
              className={`${segBtn(isLink)} rounded-l`} title={IMPORT_TEXTS.linkSeg}
              onClick={() => setMode(FILTER_MODE.LINK)} data-testid="import-filter-mode-link">Link</button>
            <button ref={copyRef} type="button" role="radio" aria-checked={!isLink} tabIndex={isLink ? -1 : 0}
              className={`${segBtn(!isLink)} rounded-r border-l-0`} title={IMPORT_TEXTS.copySeg}
              onClick={() => setMode(FILTER_MODE.COPY)} data-testid="import-filter-mode-copy">Copy</button>
          </div>
          <InfoTooltip text={IMPORT_TEXTS.how} editor align="left" />
        </div>
        <p className="mt-1 text-xs text-gray-600" data-testid="import-filter-mode-explain">
          {isLink ? IMPORT_TEXTS.linkExplain(version ?? 'N') : IMPORT_TEXTS.copyExplain}
        </p>

        {busy && <p className="mt-2 text-sm text-gray-500">Loading the filter…</p>}
        {shown && !busy && (
          <div className="mt-3">
            <div className="text-sm font-medium text-gray-700 mb-1">Conditions of v{version}</div>
            <ul className="text-sm space-y-1" data-testid="import-filter-conditions">
              {rows.map((r, i) => {
                const g = GLYPH[r.kind];
                return (
                  <li key={i} className="flex flex-wrap items-start gap-x-2" data-kind={r.kind} data-testid="import-filter-row">
                    <span className={`${g.cls} font-bold`} aria-label={g.word}>{g.mark}</span>
                    <span className={r.kind === 'skipped' ? 'text-gray-400 line-through' : 'text-gray-800'}>{r.label}</span>
                    {r.note && <span className={`text-xs ${r.kind === 'blocked' ? 'text-red-700' : r.kind === 'added' ? 'text-green-700' : 'text-gray-500'}`}>{r.note}</span>}
                    {(r.kind === 'skipped' || (r.kind === 'blocked' && r.strategy)) && (
                      <InfoTooltip text={r.strategy ? IMPORT_TEXTS.skippedStrategy : IMPORT_TEXTS.skipped} editor align="right" />
                    )}
                    {r.kind === 'added' && <InfoTooltip text={IMPORT_TEXTS.added} editor align="right" />}
                    {r.condition && r.kind !== 'skipped' && (
                      <InfoTooltip text={`code: ${ruleConditionCaption({ condition: r.condition, links: {} }, evalTf, [], {})}`} editor align="right" />
                    )}
                  </li>
                );
              })}
              {rows.length === 0 && <li className="text-gray-500">The filter has no conditions.</li>}
            </ul>
            {(info.length > 0 || (channelCount > 0 && !blocked)) && (
              <div className="mt-2 text-xs text-indigo-800" data-testid="import-filter-channel-note">
                {info.length > 0
                  ? info.map((w) => <div key={w.text}>{w.message}</div>)
                  : (
                    <div>
                      {channelCount} channel condition{channelCount === 1 ? '' : 's'}: in a strategy they are worked out from past bars
                      only (the channel as of the previous bar). The screener shows today&apos;s channel, so “the filter passed the
                      ticker today” and “the rule passed today” can differ.
                    </div>
                  )}
                <InfoTooltip text={IMPORT_TEXTS.channel} editor align="left" />
              </div>
            )}
          </div>
        )}

        {blocked && !busy && (
          <div className="mt-3 form-error" role="alert" data-testid="import-filter-blocked">
            <div>✖ {linkBlockedText(blocked.err)}</div>
            <button type="button" className="mt-2 py-1 px-3 border rounded text-sm bg-white text-gray-800 hover:bg-gray-100"
              onClick={() => setMode(FILTER_MODE.COPY)} data-testid="import-filter-switch-copy">Switch to Copy</button>
          </div>
        )}

        {dto && !busy && (
          <div className="mt-3">
            {worksOnText(tfs) && (
              <div className="text-sm text-gray-700 flex items-center gap-1" data-testid="import-filter-works-on">
                <span className="font-medium">Works on</span> {worksOnText(tfs)}
                <InfoTooltip text={IMPORT_TEXTS.worksOn} editor align="left" />
              </div>
            )}
            {narrowed && <p className="mt-1 text-xs text-amber-700" data-testid="import-filter-narrowed">{narrowed}</p>}

            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs text-gray-600 mb-1" htmlFor="import-target">Into</label>
                <select id="import-target" className={sel} value={target} onChange={(e) => setTarget(e.target.value)}
                  title={IMPORT_TEXTS.into} data-testid="import-filter-target">
                  {options.map((o) => (
                    <option key={o.value} value={o.value} disabled={o.disabled && o.value !== target} title={o.title || undefined}>{o.label}</option>
                  ))}
                </select>
              </div>
              {target === 'new' && (
                <div>
                  <label className="block text-xs text-gray-600 mb-1" htmlFor="import-type">signal</label>
                  <select id="import-type" className={sel} value={signalType} onChange={(e) => setSignalType(e.target.value)}>
                    {signalTypes.map((t) => <option key={t} value={t} title={signalHelp[t]?.tooltip || undefined}>{typeLabel(t)}</option>)}
                  </select>
                </div>
              )}
            </div>
            {room && (
              <p className={`mt-1 text-xs ${room.over || targetOpt?.disabled ? 'text-red-600' : 'text-gray-600'}`} data-testid="import-filter-room">
                {targetOpt?.disabled && !room.over ? targetOpt.label : room.text}
                {room.advice && <span className="block">{room.advice}</span>}
              </p>
            )}
            {!isLink && (
              <p className="mt-1 text-xs text-gray-600" data-testid="import-filter-note-preview">
                The rule&apos;s note gets “{dto.noteSuggestion || `copied from filter «${dto.filter.name}» v${dto.filter.version}`}”.
              </p>
            )}
            {copyWidth?.note && (
              <p className="mt-1 text-xs text-indigo-800" data-testid="import-filter-width-note">{copyWidth.note}</p>
            )}
            {linkWidthNote && (
              <p className="mt-1 text-xs text-indigo-800" data-testid="import-filter-link-width-note">{linkWidthNote}</p>
            )}
            {confirmNote && <p className="mt-1 text-xs text-indigo-800" data-testid="import-filter-confirm-note">{confirmNote}</p>}
            {numbersNote && <p className="mt-1 text-xs text-indigo-800" data-testid="import-filter-numbers-note">{numbersNote}</p>}
            {copyWidth?.choose && (
              <FilterWidthChoice choose={copyWidth.choose} strategyName={strategyName} choice={widthChoice} typed={widthTyped}
                onChoice={setWidthChoice} onTyped={setWidthTyped} />
            )}
            {warn.length > 0 && (
              <div className="mt-3 p-3 rounded bg-amber-50 border border-amber-300 text-amber-800 text-sm" role="status"
                data-testid="import-filter-warnings">
                {warn.map((w) => (
                  <div key={w.text} className="flex items-start gap-1">
                    <span>⚠ {w.message}</span>
                    {warningInfoText(w) && <InfoTooltip text={warningInfoText(w)} editor align="right" />}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {error && <div className="form-error mt-3" role="alert">{error}</div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="py-2 px-4 border rounded text-gray-700 hover:bg-gray-100">Cancel</button>
          <button type="button" onClick={doImport} disabled={!canApply} title={widthPending ? 'Choose Min channel width first' : undefined}
            className="py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400" data-testid="import-filter-apply">
            {isLink ? 'Link' : 'Copy'} {needed} condition{needed === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** `«name» v2` of a listed filter id, for a message. */
function filterLabelOf(filters, id) {
  const f = (filters || []).find((x) => String(x.id) === String(id));
  return f ? `«${f.name}»${f.version != null ? ` v${f.version}` : ''}` : 'The filter';
}
