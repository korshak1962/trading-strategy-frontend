// src/components/universeScreener/MarginEditor.jsx
//
// The margin of a comparison: the right value moved by k × an indicator (utils/margin.js), the second
// line of CompareConditionRow in the strategy constructor and the screener filter editor. Without a
// margin it is one button, "+ Margin (ATR)"; with one: sign · multiple k × indicator · Timeframe ·
// Length · Bars back · remove. The button is there only when the backend's metadata knows margins
// and lists an indicator that can be one; a stored margin is always shown.
import { useEffect, useRef } from 'react';
import { OFFSET_MIN, OFFSET_MAX } from '../../api/screenerApi';
import { defaultLengthOf, hasLength, kindName, lengthParamOf, runTfNotSupportedText, useIndicatorCatalog } from '../../api/indicatorCatalog';
import { useEditorHelp } from '../../api/editorTexts';
import { MARGIN_K, MARGIN_SIGNS, MARGIN_SIGN_SYMBOL, marginDisabledReason, marginKinds, newMargin } from '../../utils/margin';
import FieldLabel from '../common/FieldLabel';
import InfoTooltip from '../common/InfoTooltip';
import { fmtNum, isProvisionalOperand } from './conditionFormat';
import { TimeframeField } from './SourcePicker';
import { pickerTfsOf } from '../strategyConstructor/operandSource';

const sel = 'p-1 border rounded text-sm bg-white';
const num = 'p-1 border rounded text-sm';
const linkedBox = 'px-1.5 py-1 border rounded text-sm bg-indigo-50 border-indigo-300 text-indigo-900 font-mono';
const textBtn = 'py-0.5 px-2 border rounded text-gray-700 hover:bg-gray-100 text-xs disabled:text-gray-400 disabled:hover:bg-white';

/**
 * @param {Object} props
 * @param {Object} props.condition the COMPARE condition
 * @param {(margin: Object|null) => void} props.onChange null = remove the margin
 * @param {string} props.evalTf the filter's evaluation TF (the "provisional" badge)
 * @param {boolean} props.allowRun a constructed strategy: operands may read Run TF
 * @param {string|null} props.runTf the TF the strategy runs on
 * @param {((suffix: string) => JSX.Element)|null} props.renderLink link control of `margin.k` / `margin.n`
 * @param {((suffix: string) => number|null)|null} props.linkedValue the linked value of those
 * @param {boolean} props.disabled
 */
export default function MarginEditor({
  condition, onChange, evalTf, allowRun = false, runTf = null, renderLink = null, linkedValue = null, disabled = false,
}) {
  useIndicatorCatalog();
  const help = useEditorHelp().operand;
  const texts = help.marginHelp;
  const margin = condition.margin || null;
  const kinds = marginKinds();
  // after "+ Margin" the multiple takes the focus, after "Remove margin" the button
  const moveFocus = useRef(false);
  const focusRef = useRef(null);
  const present = !!margin;
  useEffect(() => {
    if (moveFocus.current) focusRef.current?.focus();
    moveFocus.current = false;
  }, [present]);

  if (!margin) {
    if (!help.margins || !kinds.length) return null;
    const reason = marginDisabledReason(condition, runTf);
    return (
      <div className="basis-full flex items-center" data-testid="margin-add-row">
        <button type="button" ref={focusRef} className={textBtn} disabled={disabled || !!reason} title={reason || undefined}
          onClick={() => { moveFocus.current = true; onChange(newMargin(condition, { allowRun, runTf })); }} data-testid="margin-add">
          + Margin ({kinds.map(kindName).join(' / ')})
        </button>
        <InfoTooltip text={reason || texts.margin} editor align="left" testId="info-margin-add" />
      </div>
    );
  }

  const of = margin.of || {};
  const set = (patch) => onChange({ ...margin, ...patch });
  const setOf = (patch) => set({ of: { ...of, ...patch } });
  const kLinked = linkedValue ? linkedValue('margin.k') : null;
  const nLinked = linkedValue ? linkedValue('margin.n') : null;
  const p = lengthParamOf(of.kind);
  const notRunHere = runTfNotSupportedText(of.kind, runTf);
  const intOf = (v) => (v === '' ? '' : parseInt(v, 10));

  return (
    <div className="basis-full flex flex-col gap-0.5 min-w-0" role="group" aria-label="margin" data-testid="margin-editor">
      <span className="text-xs font-semibold text-gray-600">
        Margin
        <InfoTooltip text={texts.margin} editor align="left" testId="info-margin" />
      </span>
      <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
        <FieldLabel label="Sign" tooltip={texts.marginSign}>
          <select className={sel} value={margin.sign} disabled={disabled} aria-label="margin sign" data-testid="margin-sign"
            onChange={(e) => set({ sign: e.target.value })}>
            {MARGIN_SIGNS.map((s) => <option key={s} value={s}>{MARGIN_SIGN_SYMBOL[s]}</option>)}
          </select>
        </FieldLabel>
        <FieldLabel label="Multiple k" tooltip={texts.marginK}>
          <span className="inline-flex items-center gap-1 text-sm text-gray-600">
            {kLinked != null ? (
              <span className={linkedBox} title="Linked: the multiple comes from the axes" data-testid="linked-margin-k">{fmtNum(kLinked)}</span>
            ) : (
              <input type="number" ref={focusRef} className={`${num} w-16`} min={MARGIN_K.min} max={MARGIN_K.max} step={MARGIN_K.step}
                value={margin.k} disabled={disabled} onChange={(e) => set({ k: e.target.value })} aria-label="margin multiple"
                data-testid="margin-k" />
            )}
            {renderLink?.('margin.k')}
            <span aria-hidden="true">×</span>
          </span>
        </FieldLabel>
        <FieldLabel label="Indicator" tooltip={texts.marginSource}>
          <select className={sel} value={of.kind || ''} disabled={disabled} aria-label="margin indicator" data-testid="margin-kind"
            onChange={(e) => setOf({ kind: e.target.value, n: defaultLengthOf(e.target.value) })}>
            {kinds.map((k) => {
              const why = k === of.kind ? null : runTfNotSupportedText(k, runTf);
              return <option key={k} value={k} disabled={!!why} title={why || undefined}>{kindName(k)}</option>;
            })}
            {!kinds.includes(of.kind) && <option value={of.kind || ''}>{of.kind || '?'} (unknown)</option>}
          </select>
        </FieldLabel>
        <TimeframeField value={of.tf} tfs={pickerTfsOf(of.kind, allowRun)} onChange={(tf) => setOf({ tf })} runTf={runTf}
          allowRun={allowRun} disabled={disabled} side="margin" testId="margin-tf" tooltip={texts.marginTf} />
        {hasLength(of.kind, of.n) && (
          <FieldLabel label="Length" tooltip={texts.marginLength}>
            <span className="inline-flex items-center gap-1">
              {nLinked != null ? (
                <span className={linkedBox} title="Linked: the length comes from the axes" data-testid="linked-margin-n">{fmtNum(nLinked)}</span>
              ) : (
                <input type="number" className={`${num} w-16`} min={p?.min ?? undefined} max={p?.max ?? undefined} step={p?.step ?? 1}
                  value={of.n ?? ''} disabled={disabled} onChange={(e) => setOf({ n: intOf(e.target.value) })} aria-label="margin length"
                  data-testid="margin-n" />
              )}
              {renderLink?.('margin.n')}
            </span>
          </FieldLabel>
        )}
        <FieldLabel label="Bars back" tooltip={texts.marginOffset}>
          <input type="number" className={`${num} w-14`} min={OFFSET_MIN} max={OFFSET_MAX} step={1} value={of.offset} disabled={disabled}
            onChange={(e) => setOf({ offset: intOf(e.target.value) })} aria-label="margin offset" data-testid="margin-offset" />
        </FieldLabel>
        {isProvisionalOperand(of, evalTf) && !allowRun && (
          <span className="watch-state-badge watch-state-badge--PROVISIONAL mb-1"
            title="The current week is not closed yet: its value is provisional">provisional</span>
        )}
        {notRunHere && <span className="text-[11px] text-amber-700 pb-1">{notRunHere}</span>}
        <button type="button" className={`${textBtn} mb-0.5`} disabled={disabled} data-testid="margin-remove"
          onClick={() => { moveFocus.current = true; onChange(null); }}>Remove margin</button>
      </div>
    </div>
  );
}
