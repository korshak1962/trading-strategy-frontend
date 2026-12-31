// src/components/strategyConstructor/LinkedFilterGroup.jsx
//
// Stage 4c-2b: a linked screener filter inside a rule card (screener
// logs/agents/designer_constructor_stage4c2b_v1.md §3, architect_constructor_stage4c2b_v1.md §4.2 / §2.2).
// One block per link, above the rule's own conditions: `⛓ Filter «X» v2 · 5 conditions · read-only`,
// collapsed by default and opened by itself when an error points inside (D-L5). The conditions are
// plain text (no inputs: read-only is visible). The status badge comes with the stored strategy
// (`filterLinkStatus`): NEWER → "v3 available · Update" opens a popover with the diff of the two
// snapshots; Update changes the editor draft only, Save writes the next version (owner 2026-11-28).
// The ⋯ menu: Open in Screener ↗, Turn into editable conditions (D-L2), Remove link.
import { useEffect, useRef, useState } from 'react';
import { FILTER_MODE, filterConditions } from '../../api/constructedApi';
import { RUN } from '../../api/timeframes';
import { describeApiError } from '../../api/httpClient';
import { formatHash } from '../../navigation/route';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ESCAPE_LEVEL } from '../../utils/escapeStack';
import { conditionText, EDITOR_MODE, ruleConditionText } from '../../utils/displayLabels';
import InfoTooltip from '../common/InfoTooltip';
import {
  filterLabel, filterReachable, isLinkBlocked, linkBadgeOf, linkHeaderInfo, snapshotDiff, updateRoomProblem, worksOnText,
} from './filterLinkFormat';
import { ruleConditionCaption, runTfsOf } from './constructedFormat';
import { useChannelMinWidth } from './ChannelMinWidthContext';
import { linkedFilterWidthText, linkedFilterWidthsOf } from './channelMinWidth';
import { linkedConfirmText } from './channelConfirm';
import { linkedNumbersText } from './strategyNumbers';

const BADGE_CLASS = {
  update: 'py-0.5 px-2 border rounded text-xs font-medium bg-white border-blue-300 text-blue-700 hover:bg-blue-50 disabled:text-gray-400',
  amber: 'text-xs font-medium text-amber-700',
  gray: 'px-1.5 rounded text-xs bg-gray-100 text-gray-700 border border-gray-300',
};

const DIFF_MARK = { changed: '~', added: '+', removed: '−' };

/**
 * @param {Object} props
 * @param {Object} props.rule the editor rule holding the link
 * @param {{link: {filterId, version, name}, linkIndex: number, condIndexes: number[]}} props.group
 * @param {Object|null} props.status the link's status (filterLinkFormat.linkStatusOf), null = unknown
 * @param {Array} props.axes
 * @param {Object} props.dOpts display options (displayOpts)
 * @param {string} props.evalTf the TF of the code captions
 * @param {boolean} props.errorOpen an error points inside: open and outline (D-L5)
 * @param {number|null} props.problemCondIndex the condition the server error names (outlined red)
 * @param {string[][]} [props.condErrors] client errors per condition index of the rule
 * @param {number} props.maxConditions
 * @param {boolean} props.disabled
 * @param {(dto: Object) => void} props.onApplyUpdate the newer snapshot, into the draft
 * @param {() => void} props.onConvert "Turn into editable conditions"
 * @param {() => void} props.onRemove "Remove link"
 */
export default function LinkedFilterGroup({
  rule, group, status = null, axes = [], dOpts, evalTf, errorOpen = false, problemCondIndex = null, condErrors = [],
  maxConditions, disabled = false, onApplyUpdate, onConvert, onRemove,
}) {
  const { link, condIndexes } = group;
  const rows = condIndexes.map((i) => ({ index: i, rc: rule.conditions[i] }));
  const [open, setOpen] = useState(errorOpen);
  const [menuOpen, setMenuOpen] = useState(false);
  const [update, setUpdate] = useState(null); // null | {loading} | {dto} | {error, blocked}
  const [updateSeq, setUpdateSeq] = useState(0);
  const updateBtnRef = useRef(null);
  const menuRef = useRef(null);
  const badge = linkBadgeOf(status, link);
  const label = filterLabel(link.name, link.version);
  const channels = rows.filter((r) => r.rc?.condition?.type === 'CHANNEL_METRIC');
  const spec = channels[0]?.rc?.condition?.channel || null;
  const tfs = runTfsOf([{ conditions: rows.map((r) => r.rc) }]);
  // one Min channel width per strategy: a linked filter keeps its own width (designer_channel_min_width_v1 §6)
  const minWidth = useChannelMinWidth();
  // stage 4: an × ATR filter's conditions carry minWidthAtr ("Min width 7 × ATR, from the filter")
  const filterWidths = linkedFilterWidthsOf(rule, link.filterId);
  const channelTf = channels[0]?.rc?.condition?.tf || RUN;
  const widthText = linkedFilterWidthText(filterWidths.values, minWidth?.decides ? minWidth.valueFor(channelTf) : null, minWidth?.unit,
    filterWidths.unit);
  // Confirm bars / Confirm width of the filter, only when they differ from the numbers of the strategy's own rules
  const confirmText = minWidth?.fields?.any ? linkedConfirmText(rule, link.filterId, minWidth.confirm) : '';
  const numbersText = linkedNumbersText(rule, link.filterId, minWidth?.numbers);

  // D-L5: an error inside opens the block (it stays open until the user closes it)
  useEffect(() => { if (errorOpen) setOpen(true); }, [errorOpen]);

  // the Update popover asks for the newer version's snapshot (pure, read-only)
  const popoverOpen = update != null;
  useEffect(() => {
    if (!popoverOpen || status?.currentVersion == null) return undefined;
    let alive = true;
    setUpdate({ loading: true });
    filterConditions({ filterId: link.filterId, version: status.currentVersion, mode: FILTER_MODE.LINK })
      .then((dto) => { if (alive) setUpdate({ dto }); })
      .catch((err) => {
        if (!alive) return;
        let text;
        if (isLinkBlocked(err)) text = `v${status.currentVersion} can't be linked: ${err.message || 'it has conditions strategies don\'t have'} The rule stays on v${link.version}.`;
        else if (err.status === 409) text = `v${status.currentVersion} of ${filterLabel(link.name, null)} was saved by a newer server and can't be read here.`;
        else if (err.status === 404) text = `The filter ${filterLabel(link.name, null)} no longer exists.`;
        else text = describeApiError(err);
        setUpdate({ error: text, blocked: isLinkBlocked(err) || err.status === 409 || err.status === 404 });
      });
    return () => { alive = false; };
    // re-run on "Try again" (updateSeq) only, not on every state change of the popover
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popoverOpen, updateSeq, link.filterId, status?.currentVersion]);

  const closePopover = () => {
    setUpdate(null);
    updateBtnRef.current?.focus?.();
  };
  useEscapeLayer(() => { closePopover(); }, { enabled: popoverOpen, level: ESCAPE_LEVEL.POPOVER });
  useEscapeLayer(() => { setMenuOpen(false); }, { enabled: menuOpen, level: ESCAPE_LEVEL.POPOVER });
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const textOf = (c) => conditionText(c, { mode: EDITOR_MODE });
  const dto = update?.dto || null;
  const diff = dto ? snapshotDiff(rows.map((r) => r.rc.condition), dto.conditions.map((c) => c.condition), textOf) : [];
  const same = diff.filter((d) => d.kind === 'same').length;
  const roomProblem = dto ? updateRoomProblem(rule, link.filterId, dto, maxConditions) : null;
  const others = (rule.conditions || []).length - condIndexes.length;

  const reachable = filterReachable(status);
  const screenerHref = formatHash({ tab: 'screener', screener: { view: 'results', filterId: link.filterId } });

  return (
    <div className={`border rounded p-2 text-sm bg-indigo-50 border-indigo-300 text-indigo-900 ${errorOpen ? 'ring-1 ring-red-400 border-red-500' : ''}`}
      data-testid="linked-filter-group" data-filter-id={link.filterId} data-open={open ? 'true' : 'false'}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span aria-hidden="true">⛓</span>
        <span className="font-medium" data-testid="linked-filter-title">
          Filter {label} · {condIndexes.length} condition{condIndexes.length === 1 ? '' : 's'} · read-only
        </span>
        <InfoTooltip text={linkHeaderInfo(link, status)} editor align="left" />
        {!open && widthText.header && (
          <span className="text-xs text-gray-600" data-testid="linked-filter-width-header">{widthText.header}</span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button type="button" className="text-xs text-indigo-800 hover:underline" aria-expanded={open}
          onClick={() => setOpen((v) => !v)} data-testid="linked-filter-toggle">
          {open ? '▾ hide conditions' : '▸ show conditions'}
        </button>
        <span className="flex-1" />
        {badge && (badge.canUpdate ? (
          <button ref={updateBtnRef} type="button" className={BADGE_CLASS.update} title={badge.title} disabled={disabled}
            onClick={() => (popoverOpen ? closePopover() : setUpdate({ loading: true }))} aria-expanded={popoverOpen}
            data-testid="linked-filter-update">{badge.text}</button>
        ) : (
          <span className={BADGE_CLASS[badge.style]} title={badge.title} data-testid="linked-filter-badge">{badge.text}</span>
        ))}
        {!disabled && (
          <div className="relative" ref={menuRef}>
            <button type="button" className="px-2 border rounded text-xs bg-white text-gray-700 hover:bg-gray-100" aria-haspopup="menu"
              aria-expanded={menuOpen} title="More: open in Screener, turn into editable conditions, remove link"
              onClick={() => setMenuOpen((v) => !v)} data-testid="linked-filter-menu">⋯</button>
            {menuOpen && (
              <div role="menu" className="absolute right-0 z-10 mt-1 w-64 bg-white border rounded shadow text-gray-800 text-sm"
                data-testid="linked-filter-menu-items">
                {reachable ? (
                  <a role="menuitem" href={screenerHref} target="_blank" rel="noreferrer" className="block px-3 py-1.5 hover:bg-gray-100"
                    title={`See or edit the filter. Edits make a new filter version; this rule stays on v${link.version} until you update.`}
                    onClick={() => setMenuOpen(false)}>Open in Screener ↗</a>
                ) : (
                  <span role="menuitem" aria-disabled="true" className="block px-3 py-1.5 text-gray-400"
                    title="The filter no longer exists in the Screener">Open in Screener ↗</span>
                )}
                <button type="button" role="menuitem" className="block w-full text-left px-3 py-1.5 hover:bg-gray-100"
                  title={`Copies these ${condIndexes.length} conditions into the rule so you can edit them or optimize their thresholds. The rule stops following the filter.`}
                  onClick={() => { setMenuOpen(false); onConvert(); }} data-testid="linked-filter-convert">
                  Turn into editable conditions
                </button>
                <button type="button" role="menuitem" className="block w-full text-left px-3 py-1.5 hover:bg-gray-100 text-red-700"
                  title="Removes the filter's conditions from this rule. The filter itself is not changed."
                  onClick={() => { setMenuOpen(false); onRemove(); }} data-testid="linked-filter-remove">
                  Remove link
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {popoverOpen && (
        <div className="mt-2 p-2 bg-white border rounded shadow-sm text-gray-800" role="dialog" aria-label={`Update to v${status?.currentVersion}?`}
          data-testid="linked-filter-update-popover">
          <div className="font-medium">Update to v{status?.currentVersion}?</div>
          {update?.loading && <p className="text-xs text-gray-500">Loading v{status?.currentVersion}…</p>}
          {update?.error && (
            <div className="mt-1 text-xs text-red-700" role="alert" data-testid="linked-filter-update-error">
              {update.error}
              {!update.blocked && (
                <button type="button" className="ml-2 underline" onClick={() => setUpdateSeq((n) => n + 1)}>Try again</button>
              )}
            </div>
          )}
          {dto && (
            <>
              <div className="mt-1 text-xs text-gray-600">Changes from v{link.version} to v{dto.filter.version}</div>
              <ul className="mt-1 text-xs space-y-0.5" data-testid="linked-filter-diff">
                {diff.filter((d) => d.kind !== 'same').map((d, i) => (
                  <li key={i} data-kind={d.kind}>
                    <span className="font-bold mr-1">{DIFF_MARK[d.kind]}</span>
                    {d.kind === 'changed' && <>{d.from} <span className="text-gray-500">→</span> {d.to}</>}
                    {d.kind === 'added' && d.to}
                    {d.kind === 'removed' && <span className="line-through text-gray-500">{d.from}</span>}
                  </li>
                ))}
                {same > 0 && <li className="text-gray-500">({same} condition{same === 1 ? '' : 's'} unchanged)</li>}
                {diff.every((d) => d.kind === 'same') && <li className="text-gray-500">The conditions did not change.</li>}
              </ul>
              {roomProblem ? (
                <p className="mt-1 text-xs text-red-700" role="alert" data-testid="linked-filter-update-room">{roomProblem}</p>
              ) : (
                <p className="mt-1 text-xs text-gray-600">
                  {rule.id != null ? `R${rule.id}` : 'The rule'} would have {dto.conditions.length} + {others} own = {dto.conditions.length + others} of {maxConditions} conditions.
                  {worksOnText(dto.runTimeFrames) && ` Works on ${worksOnText(dto.runTimeFrames)}.`}
                  {' '}Save afterwards to create the next version of this strategy; cases and watches keep the version they use.
                </p>
              )}
            </>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="py-1 px-3 border rounded text-xs text-gray-700 hover:bg-gray-100" onClick={closePopover}>Cancel</button>
            <button type="button" className="py-1 px-3 rounded text-xs bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400"
              disabled={!dto || !!roomProblem || disabled}
              onClick={() => { const d = dto; setUpdate(null); onApplyUpdate(d); }} data-testid="linked-filter-update-apply">
              Update
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="mt-2" data-testid="linked-filter-conditions">
          <ol className="space-y-1">
            {rows.map(({ index, rc }, k) => {
              const bad = problemCondIndex === index || (condErrors[index] || []).length > 0;
              return (
                <li key={rc.id != null ? `c${rc.id}` : `n${index}`}
                  className={`flex items-start gap-2 px-1 rounded ${bad ? 'ring-1 ring-red-400 bg-white' : ''}`}
                  data-testid="linked-filter-condition" data-server-error={problemCondIndex === index ? 'true' : undefined}>
                  <span className="w-4 text-right text-indigo-700">{k + 1}</span>
                  <span className="flex-1">{ruleConditionText(rc, axes, dOpts)}</span>
                  <InfoTooltip text={`code: ${ruleConditionCaption(rc, evalTf, axes, {})}`} editor align="right" />
                  {(condErrors[index] || []).length > 0 && (
                    <span className="text-xs text-red-600">{condErrors[index].join('; ')}</span>
                  )}
                </li>
              );
            })}
          </ol>
          {channels.length > 0 && (
            <p className="mt-1 text-xs text-indigo-800">
              Channel{spec ? `: coverage ${Math.round(Number(spec.coveragePct) * 100)} %, min length ${spec.minBars} bars (the filter's detector)` : ''} ·
              {' '}worked out from past bars only
              <InfoTooltip text="Semantics B: on bar t the channel tree after bar t−1, from the ticker's first bar. Detector settings come from the filter (coverage, min length, min width); min age 0 bars." editor align="left" />
            </p>
          )}
          {widthText.line && <p className="text-xs text-indigo-800" data-testid="linked-filter-width">{widthText.line}</p>}
          {confirmText && <p className="text-xs text-indigo-800" data-testid="linked-filter-confirm">{confirmText}</p>}
          {numbersText && <p className="text-xs text-indigo-800" data-testid="linked-filter-numbers">{numbersText}</p>}
          {worksOnText(tfs) && <p className="text-xs text-indigo-800">Works on {worksOnText(tfs)}</p>}
        </div>
      )}
    </div>
  );
}
