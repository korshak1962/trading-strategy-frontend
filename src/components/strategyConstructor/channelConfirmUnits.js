// src/components/strategyConstructor/channelConfirmUnits.js
//
// The numbers from which a channel is confirmed: Confirm bars and Confirm width (screener
// logs/agents/architect_channel_confirm_thresholds_v1.md §2, §9). The pair is `{bars, widthAtr}`; a saved item without
// it reads channels with the `legacy` pair, a new one starts at `start`. Both come from the server's meta.
// No imports: the API layer and channelMinWidth.js both read this file at module load.

/** The numbers until the server's meta is read (`meta.channelConfirm`). */
export const CONFIRM_FALLBACK = Object.freeze({
  start: Object.freeze({ bars: 7, widthAtr: 3 }),
  legacy: Object.freeze({ bars: 10, widthAtr: 5 }),
  minBars: 5, minWidthAtr: 1, barsStep: 1, widthStep: 0.5,
});

const num = (v) => (v === '' || v == null || typeof v === 'boolean' || (typeof v === 'string' && v.trim() === '')
  || !Number.isFinite(Number(v)) ? null : Number(v));

/** `{bars, widthAtr}` as numbers when both are there, else null (a pair is never half known). */
export const confirmPairOf = (x) => {
  const bars = num(x?.bars);
  const widthAtr = num(x?.widthAtr);
  return bars == null || widthAtr == null ? null : { bars, widthAtr };
};

/** The pair of a flat holder `{confirmBars, confirmWidthAtr}` (detector params, a channel spec, a source's structure). */
export const confirmPairOfParams = (p) => confirmPairOf({ bars: p?.confirmBars, widthAtr: p?.confirmWidthAtr });
/** The pair as detector params; `{}` without a pair. */
export const confirmParams = (pair) => (pair ? { confirmBars: pair.bars, confirmWidthAtr: pair.widthAtr } : {});

/**
 * The pair a run's own rules read with: the run's parameters (`{name: number}`) over the version's stored setting.
 * @param {{bars, widthAtr}|null} setting `channelConfirm` of the definition
 */
export const runConfirmOf = (setting, runParams) => {
  const stored = effectiveConfirm(setting);
  return {
    bars: num(runParams?.['channelConfirm.bars']) ?? stored.bars,
    widthAtr: num(runParams?.['channelConfirm.atr']) ?? stored.widthAtr,
  };
};

export const sameConfirm = (a, b) => Number(a?.bars) === Number(b?.bars) && Number(a?.widthAtr) === Number(b?.widthAtr);

/** `meta.channelConfirm` over the fallback; null when the server does not know the setting (then no field is shown). */
export const normalizeChannelConfirmMeta = (m) => {
  if (!m || typeof m !== 'object') return null;
  const d = CONFIRM_FALLBACK;
  return {
    start: confirmPairOf(m.start) || d.start,
    legacy: confirmPairOf(m.legacy) || d.legacy,
    minBars: num(m.minBars) ?? d.minBars,
    minWidthAtr: num(m.minWidthAtr) ?? d.minWidthAtr,
    barsStep: num(m.barsStep) ?? d.barsStep,
    widthStep: num(m.widthStep) ?? d.widthStep,
  };
};

// The server's numbers, kept once any meta was read: a new strategy, filter or chart is made without a meta at hand.
let current = CONFIRM_FALLBACK;
let answered = false; // a meta with the numbers was read
/** Remembers the numbers of a raw meta answer (`{channelConfirm}`); a server without them = the setting does not exist. */
export const rememberConfirmMeta = (raw) => {
  if (!raw || typeof raw !== 'object') return current;
  const m = normalizeChannelConfirmMeta(raw.channelConfirm);
  if (m) { current = m; answered = true; } else if (!answered) current = null;
  return current;
};
/** The numbers in force, null when the server does not know the setting. */
export const confirmMeta = () => current;

/** The pair of a new item (a copy), null when the server does not know the setting. */
export const startConfirm = () => (current ? { ...current.start } : null);
/** The pair a saved item without the numbers reads with. */
export const legacyConfirm = () => (current || CONFIRM_FALLBACK).legacy;
/** The pair an item reads with: its own, else the one of older items. */
export const effectiveConfirm = (x) => confirmPairOf(x) || { ...legacyConfirm() };
