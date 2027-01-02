// src/components/universeScreener/MarginEditor.jsx
//
// The margin of a comparison: the right value moved by k × an indicator (utils/margin.js), the second
// line of CompareConditionRow in the strategy constructor and the screener filter editor. Without a
// margin it is one button, "+ Margin (ATR)"; with one: sign · multiple k × indicator · Timeframe ·
// Length (or Channel and its detector) · Bars back · remove. The fields from the multiple on are
// `MarginFields`; the right value "k × indicator" shows the same ones in its own place. The button is
// there only when the backend's metadata knows margins and lists an indicator that can be one; a stored
// margin is always shown.
import { useEffect, useRef } from 'react';
import { OFFSET_MIN, OFFSET_MAX } from '../../api/screenerApi';
import { descriptorOf, hasLength, kindName, lengthParamOf, modeParamOf, readsChannelKind, useIndicatorCatalog } from '../../api/indicatorCatalog';
import { useEditorHelp } from '../../api/editorTexts';
import {
  fitsScale, hasScaleForms, MARGIN_K, MARGIN_SIGNS, MARGIN_SIGN_SYMBOL, MARGIN_UNIT, marginDisabledReason, marginKinds, marginOffsetOf,
  newMargin, withScaleForm,
} from '../../utils/margin';
import FieldLabel from '../common/FieldLabel';
import InfoTooltip from '../common/InfoTooltip';
import { fmtNum, isProvisionalOperand, provisionalText } from './conditionFormat';
import { TimeframeField } from './SourcePicker';
import { legacyChangeKind } from '../strategyConstructor/operandSource';
import ChannelDetectorBlock from '../strategyConstructor/ChannelDetectorBlock';
import { DEFAULT_CHANNEL_META } from '../../api/constructedApi';

const sel = 'p-1 border rounded text-sm bg-white';
const num = 'p-1 border rounded text-sm';
const linkedBox = 'px-1.5 py-1 border rounded text-sm bg-indigo-50 border-indigo-300 text-indigo-900 font-mono';
const textBtn = 'py-0.5 px-2 border rounded text-gray-700 hover:bg-gray-100 text-xs disabled:text-gray-400 disabled:hover:bg-white';

/**
 * The multiple and its indicator: Multiple k × Indicator · Timeframe · Length or Channel · what is averaged · Bars back.
 * @param {Object} props
 * @param {Object} props.margin
 * @param {(margin: Object) => void} props.onChange
 * @param {string} props.scale the scale of the values offered (marginScaleOf)
 * @param {string} props.evalTf the filter's evaluation TF (the "provisional" badge)
 * @param {boolean} props.allowRun a constructed strategy: operands may read Run TF
 * @param {((suffix: string) => JSX.Element)|null} props.renderLink link control of `margin.k` / `margin.n`
 * @param {((suffix: string) => number|null)|null} props.linkedValue the linked value of those
 * @param {{channelSpec: Object, channelCtx: Object}|null} props.marginCtx for an indicator that reads a channel: the
 *   detector settings a new one starts from, and the context of its detector block (as OperandPicker's `channelCtx`)
 * @param {boolean} props.disabled
 * @param {Object} [props.focusRef] ref of the multiple's input
 */
export function MarginFields({
  margin, onChange, scale = MARGIN_UNIT, evalTf, allowRun = false, renderLink = null, linkedValue = null, marginCtx = null, disabled = false,
  focusRef = null,
}) {
  useIndicatorCatalog();
  const texts = useEditorHelp().operand.marginHelp;
  const kinds = marginKinds(allowRun, scale);
  const of = margin.of || {};
  const set = (patch) => onChange({ ...margin, ...patch });
  const channelCtx = marginCtx?.channelCtx || null;
  const channelMeta = channelCtx?.channelMeta || DEFAULT_CHANNEL_META;
  const changeKind = (kind) => set({
    of: withScaleForm({ ...legacyChangeKind(of, kind, allowRun, null, marginCtx?.channelSpec), offset: marginOffsetOf(kind) }, scale),
  });
  const setOf = (patch) => set({ of: { ...of, ...patch } });
  const kLinked = linkedValue ? linkedValue('margin.k') : null;
  const nLinked = linkedValue ? linkedValue('margin.n') : null;
  const p = lengthParamOf(of.kind);
  const mp = hasScaleForms(of.kind) ? modeParamOf(of.kind) : null;
  const modeValue = of.mode || mp?.defaultValue || '';
  const intOf = (v) => (v === '' ? '' : parseInt(v, 10));

  return (
    <>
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
          onChange={(e) => changeKind(e.target.value)}>
          {kinds.map((k) => <option key={k} value={k}>{kindName(k)}</option>)}
          {!kinds.includes(of.kind) && (
            <option value={of.kind || ''}>{descriptorOf(of.kind) ? `${kindName(of.kind)} (does not fit)` : `${of.kind || '?'} (unknown)`}</option>
          )}
        </select>
      </FieldLabel>
      <TimeframeField value={of.tf} kind={of.kind} onChange={(tf) => setOf({ tf })}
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
      {mp && (
        <FieldLabel label={mp.label || 'Form'} tooltip={mp.description || mp.label}>
          <select className={sel} value={modeValue} disabled={disabled} aria-label={`margin ${(mp.label || 'form').toLowerCase()}`}
            data-testid="margin-mode" onChange={(e) => setOf({ mode: e.target.value })}>
            {mp.choices.map((c) => {
              const clash = c.value !== modeValue && !fitsScale(of.kind, c.value, scale);
              return (
                <option key={c.value} value={c.value} disabled={clash} title={clash ? 'The left value is of another kind' : undefined}>
                  {c.label}
                </option>
              );
            })}
            {!mp.choices.some((c) => c.value === modeValue) && <option value={modeValue}>{modeValue} (unknown)</option>}
          </select>
        </FieldLabel>
      )}
      {readsChannelKind(of.kind) && (
        <FieldLabel label="Channel" tooltip={channelMeta.help.level}>
          <select className={sel} value={of.level ?? 0} disabled={disabled} aria-label="margin channel level" data-testid="margin-level"
            onChange={(e) => setOf({ level: parseInt(e.target.value, 10) })}>
            {channelMeta.levels.map((l) => <option key={l} value={l}>{channelMeta.help[`level.${l}`] || l}</option>)}
          </select>
        </FieldLabel>
      )}
      <FieldLabel label="Bars back" tooltip={texts.marginOffset}>
        <input type="number" className={`${num} w-14`} min={OFFSET_MIN} max={OFFSET_MAX} step={1} value={of.offset} disabled={disabled}
          onChange={(e) => setOf({ offset: intOf(e.target.value) })} aria-label="margin offset" data-testid="margin-offset" />
      </FieldLabel>
      {isProvisionalOperand(of, evalTf) && !allowRun && (
        <span className="watch-state-badge watch-state-badge--PROVISIONAL mb-1"
          title={provisionalText(of.tf, evalTf)}>provisional</span>
      )}
      {readsChannelKind(of.kind) && (
        <ChannelDetectorBlock channel={of.channel} onChange={(channel) => setOf({ channel })} channelMeta={channelMeta} side="margin"
          sameAsPrevious={!!channelCtx?.sameAsPrevious} errorOpen={channelCtx?.errorOpen || false}
          onApplyToAll={channelCtx?.onApplyToAll || null} inFilter={!allowRun} tf={of.tf} disabled={disabled} />
      )}
    </>
  );
}

/**
 * `condition` = the COMPARE condition, `onChange(null)` removes the margin; the other props as MarginFields.
 */
export default function MarginEditor({ condition, onChange, ...fieldProps }) {
  const { allowRun = false, disabled = false } = fieldProps;
  useIndicatorCatalog();
  const help = useEditorHelp().operand;
  const texts = help.marginHelp;
  const margin = condition.margin || null;
  const kinds = marginKinds(allowRun);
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
    const reason = marginDisabledReason(condition);
    return (
      <div className="basis-full flex items-center" data-testid="margin-add-row">
        <button type="button" ref={focusRef} className={textBtn} disabled={disabled || !!reason} title={reason || undefined}
          onClick={() => { moveFocus.current = true; onChange(newMargin(condition, { allowRun })); }} data-testid="margin-add">
          + Margin ({kinds.map(kindName).join(' / ')})
        </button>
        <InfoTooltip text={reason || texts.margin} editor align="left" testId="info-margin-add" />
      </div>
    );
  }

  return (
    <div className="basis-full flex flex-col gap-0.5 min-w-0" role="group" aria-label="margin" data-testid="margin-editor">
      <span className="text-xs font-semibold text-gray-600">
        Margin
        <InfoTooltip text={texts.margin} editor align="left" testId="info-margin" />
      </span>
      <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
        <FieldLabel label="Sign" tooltip={texts.marginSign}>
          <select className={sel} value={margin.sign} disabled={disabled} aria-label="margin sign" data-testid="margin-sign"
            onChange={(e) => onChange({ ...margin, sign: e.target.value })}>
            {MARGIN_SIGNS.map((s) => <option key={s} value={s}>{MARGIN_SIGN_SYMBOL[s]}</option>)}
          </select>
        </FieldLabel>
        <MarginFields {...fieldProps} margin={margin} onChange={onChange} focusRef={focusRef} />
        <button type="button" className={`${textBtn} mb-0.5`} disabled={disabled} data-testid="margin-remove"
          onClick={() => { moveFocus.current = true; onChange(null); }}>Remove margin</button>
      </div>
    </div>
  );
}
