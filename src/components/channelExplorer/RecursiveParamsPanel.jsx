import { useState } from 'react';
import './ChannelExplorer.css';
import { fractionToDisplayPct, displayPctToFraction, MIN_WIDTH_ATR, draftRuleText } from './format';
import ConfirmInputs from './ConfirmInputs';
import { startAtrWidth } from '../strategyConstructor/channelMinWidth';
import {
  confirmErrors, confirmMeta, confirmPairOf, legacyConfirm, widthLeavesNoneText,
} from '../strategyConstructor/channelConfirm';

export const RECURSIVE_DEFAULT_PARAMS = {
  coveragePct: 0.95,
  minBars: 5,
  minWidthPct: 0.05,
  minAnnualYieldPct: -2.0,
  maxAnnualYieldPct: 2.0,
  logPrice: true,
};

// Params panel for the recursive top-down segmentation algorithm — mirrors the windowed
// algorithm's params panel style (labeled slider + number box + "Reset to defaults") per the
// task doc. Post Douglas-Peucker migration (see TASK_douglas_peucker_migration.md Part D):
// minSplitGapFrac/minChannelBars/overlapBars are gone, replaced by minBars/minWidthPct, both
// flat defaults (no per-timeframe table) since the split point structurally can't land at an
// edge anymore.
//
// `context="indicators"` (Indicators Chart): no yield limits, and one line about drafts with the numbers of the
// fields; on a backend without Confirm bars / Confirm width, those of `constants` (viewInfo[tf].constants of the last
// detection, or null before one).
//
// Confirm bars / Confirm width (`params.confirmBars` / `confirmWidthAtr`): fields in the Indicators Chart and in a
// Screener filter (`setConfirm(pair|null)`); the stability check keeps the fixed numbers and only shows them.
//
// `allowAtr` (Indicators Chart, Screener filter): Min Width gets a unit select, % of price or × ATR
// (`params.minWidthAtr`, from 1; absent = %). A change to % starts at 5, to × ATR at Confirm width.
const MIN_WIDTH_PCT_TOOLTIP = 'Narrowest channel in the picture, % of price. Narrower channels are not shown and are never the current channel.';
const MIN_WIDTH_ATR_TOOLTIP = 'Narrowest channel in the picture, in ATR 14 of the channel\'s timeframe on the channel\'s last bar '
  + '(the newest channel is measured again on every bar until it is confirmed). '
  + 'A number up to Confirm width keeps every confirmed channel, but not the same picture as 0 %: the small channels below it '
  + 'that 0 % would still draw (mostly the deepest nested levels, and many channels with "Only the current hierarchy" off) are not shown. '
  + 'To compare with a strategy, use the Channels layer of its Backtest chart, view B · as the strategy saw them.';

/** The Indicators Chart's own detector defaults: no yield limits there (the request switches them off). */
export const CHART_DETECTOR_DEFAULTS = Object.freeze({
  coveragePct: RECURSIVE_DEFAULT_PARAMS.coveragePct,
  minBars: RECURSIVE_DEFAULT_PARAMS.minBars,
  minWidthPct: RECURSIVE_DEFAULT_PARAMS.minWidthPct,
  logPrice: true,
});

// `context="filter"` (Screener filter editor, stage 4 - designer_channel_min_width_filters_v1 §2): the filter's
// texts; the unit is × ATR exactly while `params.minWidthAtr` is present (also while the box holds an invalid text);
// the Min Width box (in the Indicators Chart: in × ATR) keeps what is typed and passes it on as typed (the owner's
// validation reports it; `minWidthError` is shown under the field on leaving it or when `showErrors`), the slider
// follows only valid values. `atrUnit` (meta) gives the × ATR range; `minWidthRef` / `highlight` serve the "Change" link of a value block.
export const FILTER_MIN_WIDTH_TEXTS = Object.freeze({
  pctTooltip: 'The narrowest channel this filter may read, in % of price. It applies to every channel of the filter: '
    + '+ Channel metric, Channel line and Channel width. A narrower channel is not shown and is never the current channel: '
    + 'the wider channel around it is read instead. The very first, widest channel is always kept. '
    + 'To drop tickers with a narrow channel, add a condition on Channel width.',
  atrTooltip: "The narrowest channel this filter may read, as a multiple of ATR 14 of the channel's timeframe "
    + '(Day channels: daily ATR, Week channels: weekly ATR), measured once, when the channel is confirmed, and again only '
    + 'when it is drawn anew. A number up to Confirm width keeps every confirmed channel. '
    + 'With Confirm bars 10 and Confirm width 5, useful numbers are 6 to 8 on Day and 5 to 6 on Week. '
    + '10 % is wide for a bond fund and narrow for a volatile stock; 7 × ATR adapts to each ticker.',
  unitTitle: '% of price or a multiple of ATR. One unit for the whole filter.',
  appliesNote: 'Min Width applies to every channel this filter reads: + Channel metric, Channel line and Channel width.',
  unitChanged: (unit, start = null) => (unit === 'ATR' && start != null
    ? `Unit changed to × ATR: the number starts at ${start}, the Confirm width.`
    : `Unit changed to ${unit === 'ATR' ? '× ATR' : '% of price'}: the number starts at 5 again.`),
});

export default function RecursiveParamsPanel({
  params, setParam: setParamRaw, onReset, constants = null, allowAtr = false, context = 'chart', atrUnit = null,
  minWidthError = null, showErrors = false, minWidthRef = null, highlight = false, disabled = false,
  setConfirm = null, legacyConfirmLine = false,
}) {
  const inFilter = context === 'filter';
  const inIndicators = context === 'indicators';
  const atrRange = { ...MIN_WIDTH_ATR, ...(atrUnit ? { min: atrUnit.min, max: atrUnit.max, step: atrUnit.step, start: atrUnit.start } : {}) };
  // Confirm bars / Confirm width as typed; null = a filter saved before the setting existed
  const confirmable = !!confirmMeta() && (inFilter || inIndicators) && !!setConfirm;
  const confirm = params.confirmBars != null || params.confirmWidthAtr != null
    ? { bars: params.confirmBars ?? '', widthAtr: params.confirmWidthAtr ?? '' } : null;
  // the pair in force for the texts; null while a typed number is not usable
  const confirmErrs = confirmErrors(confirm);
  const pairNow = !confirmable || confirmErrs.bars.length || confirmErrs.widthAtr.length ? null : confirmPairOf(confirm) || legacyConfirm();
  const [unitNote, setUnitNote] = useState(null);
  const setParam = (k, v) => { setUnitNote(null); setParamRaw(k, v); };
  // leaving a box while a number is wrong shows the errors of all wrong numbers, not only of that box
  const [left, setLeft] = useState(false);
  const anyError = !!minWidthError || confirmErrs.bars.length > 0 || confirmErrs.widthAtr.length > 0;
  const showAll = showErrors || left;
  // the key decides the unit (an invalid typed text stays × ATR)
  const atrMode = allowAtr && params.minWidthAtr != null;
  const atr = atrMode ? params.minWidthAtr : null;
  const leavesNone = atrMode && pairNow && !minWidthError ? widthLeavesNoneText(atr, pairNow) : '';
  const setUnit = (unit) => {
    const start = confirmable ? startAtrWidth(pairNow, atrUnit) : atrRange.start;
    if (unit === 'ATR') setParam('minWidthAtr', start);
    else {
      setParam('minWidthAtr', null);
      setParam('minWidthPct', 0.05);
    }
    if (inFilter) setUnitNote(FILTER_MIN_WIDTH_TEXTS.unitChanged(unit, confirmable ? start : null));
  };
  const unitSelect = allowAtr ? (
    <select className="ta-param-input ta-param-unit" value={atrMode ? 'ATR' : 'PCT'} aria-label="Min width unit"
      title={inFilter ? FILTER_MIN_WIDTH_TEXTS.unitTitle : undefined} disabled={disabled}
      onChange={e => setUnit(e.target.value)} data-testid="ce-min-width-unit">
      <option value="PCT">% of price</option>
      <option value="ATR">× ATR</option>
    </select>
  ) : null;
  const minWidthProps = atrMode ? {
    label: 'Min Width (× ATR)',
    tooltip: inFilter ? FILTER_MIN_WIDTH_TEXTS.atrTooltip : MIN_WIDTH_ATR_TOOLTIP,
    value: atr,
    min: atrRange.min, max: atrRange.max, step: atrRange.step,
    onChange: v => setParam('minWidthAtr', v),
    unitSlot: unitSelect,
  } : {
    label: allowAtr ? 'Min Width' : 'Min Width (%)',
    tooltip: inFilter ? FILTER_MIN_WIDTH_TEXTS.pctTooltip : MIN_WIDTH_PCT_TOOLTIP,
    value: params.minWidthPct,
    min: 1, max: 20, step: 1,
    toDisplay: fractionToDisplayPct,
    fromDisplay: displayPctToFraction,
    onChange: v => setParam('minWidthPct', v),
    unitSlot: unitSelect,
  };
  return (
    <div className="ta-params-panel">
      <div className="ta-params-grid" onBlur={() => setLeft(anyError)}>
        <ParamInput
          label="Channel Coverage (%)"
          tooltip="Fraction of bars' highs/lows the channel envelope must contain — the rest are treated as outliers and trimmed. Lower = tighter channel, more bars poke outside it."
          value={params.coveragePct}
          min={0.80} max={0.99} step={0.01}
          onChange={v => setParam('coveragePct', v)}
        />
        {!inIndicators && <ParamInput
          label="Min Annual Yield (%)"
          tooltip="Reject channels whose slope implies an annualized decline steeper than this. Values at or beyond -100 mean no limit at all on the downside — a price can't mathematically decline more than 100%, so anything past that point has the same effect: nothing gets rejected for being too steep on the way down."
          value={params.minAnnualYieldPct}
          min={-500} max={-10} step={1}
          toDisplay={fractionToDisplayPct}
          fromDisplay={displayPctToFraction}
          onChange={v => setParam('minAnnualYieldPct', v)}
        />}
        {!inIndicators && <ParamInput
          label="Max Annual Yield (%)"
          tooltip="Reject channels whose slope implies an annualized growth steeper than this — e.g. 200 rejects a channel growing faster than 200%/year. Unlike the minimum, there's no mathematical ceiling on gains, so this bound can be set much higher than the minimum's magnitude."
          value={params.maxAnnualYieldPct}
          min={10} max={1000} step={10}
          toDisplay={fractionToDisplayPct}
          fromDisplay={displayPctToFraction}
          onChange={v => setParam('maxAnnualYieldPct', v)}
        />}
        <div className="ta-param-item">
          <label className="ta-param-label">
            Min Bars
            <span
              className="ta-tooltip-anchor"
              data-tooltip="Recursion stops splitting a channel once it's this many bars or shorter."
            >?</span>
          </label>
          <input
            type="number"
            className="ta-param-input"
            value={params.minBars}
            min={2}
            step={1}
            onChange={e => {
              const v = parseInt(e.target.value, 10);
              if (!isNaN(v) && v >= 2) setParam('minBars', v);
            }}
          />
        </div>
        {inFilter || atrMode ? (
          <TypedMinWidthInput key={atrMode ? 'ATR' : 'PCT'} {...minWidthProps} error={minWidthError} showErrors={showAll}
            inputRef={minWidthRef} highlight={highlight} disabled={disabled} />
        ) : (
          <ParamInput {...minWidthProps} />
        )}
        {confirmable && (
          <ConfirmInputs pair={confirm} onChange={setConfirm} legacyLine={legacyConfirmLine} showErrors={showAll} disabled={disabled} />
        )}
      </div>
      {leavesNone && <p className="ta-params-note" data-testid="ce-min-width-leaves-none">{leavesNone}</p>}
      {inFilter && unitNote && <p className="ta-params-note" role="status" data-testid="ce-min-width-unit-note">{unitNote}</p>}

      {!inIndicators && <p className="ta-params-note">
        Min / Max Annual Yield are a display filter only: they hide channels, they do not change the
        channel structure (which channels exist, where they start, when they are confirmed).
      </p>}
      {inFilter && <p className="ta-params-note" data-testid="ce-min-width-applies">{FILTER_MIN_WIDTH_TEXTS.appliesNote}</p>}

      {inIndicators
        ? <p className="ta-params-note" data-testid="ce-draft-rule">{draftRuleText(confirmable
          ? pairNow && { minConfirmBars: pairNow.bars, minConfirmWidthAtr: pairNow.widthAtr } : constants)}</p>
        : !confirmable && <ConfirmationConstants />}

      <div className="ta-params-footer">
        <button type="button" className="ta-params-reset" onClick={onReset}>
          Reset to defaults
        </button>
      </div>
    </div>
  );
}

// Read-only note on the confirmation / exit constants (no inputs - see the panel's comment).
function ConfirmationConstants() {
  const { bars, widthAtr } = legacyConfirm();
  return (
    <div className="ta-constants" data-testid="ce-constants">
      <div className="ta-constants-title">
        Confirmation constants (fixed, read-only)
        <span
          className="ta-tooltip-anchor"
          data-tooltip="A channel is a draft (pencil sketch) until it is long and wide enough; then it is confirmed (pen) and frozen. A confirmed channel ends when a close is beyond its line by more than Exit Tolerance ATR (ATR of the previous bar). Same rule for every timeframe, in both views; not parameters."
        >?</span>
      </div>
      <div className="ta-constants-empty">Confirmed from {bars} bars and {widthAtr} × ATR.</div>
    </div>
  );
}

// A number without an upper limit still has a slider: it ends here, the box takes more.
const SLIDER_MAX = 20;

// `toDisplay`/`fromDisplay` let a param whose underlying/wire value is a fraction (e.g.
// minWidthPct) be shown and edited as a whole percentage without changing what's stored or
// sent - see ../utils/format.js. Identity by default for every other param.
function ParamInput({ label, tooltip, value, min, max, step, onChange, toDisplay = v => v, fromDisplay = v => v, unitSlot = null }) {
  const displayValue = toDisplay(value);
  return (
    <div className="ta-param-item">
      <label className="ta-param-label">
        {label}
        <span className="ta-tooltip-anchor" data-tooltip={tooltip}>?</span>
      </label>
      <div className={`ta-param-row${unitSlot ? ' ta-param-row--wrap' : ''}`}>
        <input
          type="number"
          className="ta-param-input"
          value={displayValue}
          min={min}
          max={max ?? undefined}
          step={step}
          onChange={e => {
            const v = step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
            if (!isNaN(v) && v >= min && (max == null || v <= max)) onChange(fromDisplay(v));
          }}
        />
        {unitSlot}
        <input
          type="range"
          className="ta-param-slider"
          value={displayValue}
          min={min}
          max={max ?? SLIDER_MAX}
          step={step}
          onChange={e => {
            const v = step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
            onChange(fromDisplay(v));
          }}
        />
      </div>
    </div>
  );
}

const textOf = (v, toDisplay) => {
  if (v === '' || v == null) return '';
  const n = Number(v);
  return Number.isFinite(n) && typeof v !== 'string' ? String(Number(toDisplay(n).toFixed(6))) : String(v);
};

// Min Width of a filter and, in × ATR, of the Indicators Chart (designer_channel_min_width_filters_v1 §2.4): the box keeps the typed text and hands it on
// as typed (a number through `fromDisplay`, else the raw text, '' when empty); the slider follows valid values only.
// The error shows on leaving the field or with `showErrors`, red border, aria-invalid, aria-describedby.
function TypedMinWidthInput({
  label, tooltip, value, min, max, step, onChange, toDisplay = v => v, fromDisplay = v => v, unitSlot = null,
  error = null, showErrors = false, inputRef = null, highlight = false, disabled = false,
}) {
  const [text, setText] = useState(() => textOf(value, toDisplay));
  const [seen, setSeen] = useState(value);
  const [touched, setTouched] = useState(false);
  if (value !== seen) { // changed from outside (Reset to defaults, a unit change)
    setSeen(value);
    setText(textOf(value, toDisplay));
  }
  const n = Number(value);
  const valid = value !== '' && value != null && Number.isFinite(n) && toDisplay(n) >= min && (max == null || toDisplay(n) <= max);
  const [slider, setSlider] = useState(valid ? toDisplay(n) : min);
  if (valid && toDisplay(n) !== slider) setSlider(toDisplay(n));
  const shown = !!error && (touched || showErrors);
  const errId = 'ce-min-width-error';
  const emit = (t) => {
    const trimmed = t.trim();
    const next = trimmed === '' ? '' : Number.isFinite(Number(trimmed)) ? fromDisplay(Number(trimmed)) : t;
    setText(t);
    setSeen(next);
    onChange(next);
  };
  return (
    <div className="ta-param-item">
      <label className="ta-param-label">
        {label}
        <span className="ta-tooltip-anchor" data-tooltip={tooltip}>?</span>
      </label>
      <div className={`ta-param-row ta-param-row--wrap${highlight ? ' ta-param-row--flash' : ''}`}>
        <span className="ta-param-pair">
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            className={`ta-param-input${shown ? ' ta-param-input--invalid' : ''}`}
            value={text}
            disabled={disabled}
            aria-label="Min width"
            aria-invalid={shown ? 'true' : undefined}
            aria-describedby={shown ? errId : undefined}
            data-testid="ce-min-width"
            onChange={e => emit(e.target.value)}
            onBlur={() => setTouched(true)}
          />
          {unitSlot}
        </span>
        <input
          type="range"
          className="ta-param-slider"
          value={slider}
          min={min}
          max={max ?? SLIDER_MAX}
          step={step}
          disabled={disabled}
          aria-label="Min width slider"
          onChange={e => emit(String(parseFloat(e.target.value)))}
        />
      </div>
      {shown && <div id={errId} className="ta-param-error" data-testid="ce-min-width-error">{error}</div>}
    </div>
  );
}
