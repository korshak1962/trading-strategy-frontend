// src/components/indicatorsChart/indicatorSet.js
//
// The set of indicators shown on the Indicators Chart (TASK B2 / B4, architect §6.2): pure
// helpers, no React. An item is
//   registry indicator: { id, kind: 'SMA' | 'IBS' | ..., params: { n?, benchmark?, mode? }, color, hidden }
//                       (`benchmark`: CORR's categorical param, a ticker string from the descriptor's
//                       choiceParams - never a number; entries saved before CORR simply have none;
//                       `mode`: KAIRI's form PCT / RATIO / ATR, likewise a choice param)
//   channels overlay:   { id, kind: 'CHANNELS', params: { coarserTfs, lastActualChannelsOnly, detector }, hidden }
//                       (lastActualChannelsOnly: "Only the current hierarchy")
//                       (while the chart shows Confirm bars / Confirm width the user did not type - a
//                       Screener filter's -, `ownConfirm` holds the user's own pair or null; only the
//                       own pair is stored)
//   levels overlay:     { id, kind: 'LEVELS', params: { minStrength, nearestN, allZones, variant, numbers? }, hidden }
//                       (`numbers`: {path: number}, the zone numbers that are set; none = the defaults)
//                       (while the chart shows the Levels of a strategy's run, of a link or of an earlier chart (Back),
//                       `view` = {own: {params, hidden} | null, runMinTouches, run?, wrong?} (route.js): only the own ones are stored, null = no Levels of one's own)
//   volume profile:     { id, kind: 'VOLUME_PROFILE', params: { rows, widthPct }, hidden } - no colour
//                       (the theme's candle up / down), at most one per set
//   yield intervals:    { id, kind: 'YIELD_INTERVALS', params: {}, hidden } - nothing to set, at most one per set
// An information-only rate (rateSeries.js) also has `info: true` and its `name`: its chip stays, inactive, while the
// server does not offer the series (Russian rates switched off).
// `color` is a theme token reference ('var(--chart-series-N)', follows a theme switch) or a hex
// the user picked. The set is remembered per viewer in localStorage (try/catch: the tab works the
// same without storage); a kind that is no longer in the registry is dropped on restore with a
// visible notice.

import { isLongerTimeframe, isTimeframe, timeframeCodes } from '../../api/timeframes';
import { paletteColor } from '../charts/workspace/workspaceTheme';
import { CHART_DETECTOR_DEFAULTS } from '../channelExplorer/RecursiveParamsPanel';
import {
  confirmErrors, confirmMeta, confirmPairOfParams, confirmParams, sameConfirm, startConfirm,
} from '../strategyConstructor/channelConfirm';
import { chartMinWidthAtrUnit, minWidthAtrOf } from '../channelExplorer/format';
import { filterMinWidthError } from '../universeScreener/conditionFormat';
import { LEVEL_MIN_TOUCHES, LEVEL_VARIANT_RE, clampChartNearestN, levelNumbersOf } from '../../utils/levelZones';
import { namedNumberOf } from '../strategyConstructor/indicatorParams';
import { normalizeChoiceParams } from '../../api/indicatorCatalog';
import {
  VP_ROWS_MIN, VP_ROWS_MAX, VP_ROWS_DEFAULT, VP_WIDTH_MIN, VP_WIDTH_MAX, VP_WIDTH_DEFAULT,
} from '../../utils/volumeProfile';

export const STORAGE_KEY = 'tsf.indicatorsChart.v1';
export const CHANNELS = 'CHANNELS';
export const LEVELS = 'LEVELS';
export const VOLUME_PROFILE = 'VOLUME_PROFILE';
export const INTERVALS = 'YIELD_INTERVALS';
export const BUILT_IN_KINDS = Object.freeze([CHANNELS, LEVELS, VOLUME_PROFILE, INTERVALS]);
/** Above this many visible lines the hover tooltip gets heavy: a warning, not a limit. */
export const PRACTICAL_LINE_LIMIT = 40;


export const isBuiltIn = (kind) => BUILT_IN_KINDS.includes(kind);

let idSeq = 0;
export const newItemId = () => `i${Date.now().toString(36)}${(idSeq++).toString(36)}`;

export const DEFAULT_CHANNEL_PARAMS = Object.freeze({
  coarserTfs: [],
  lastActualChannelsOnly: true,
  detector: { ...CHART_DETECTOR_DEFAULTS },
});

/** No limit on the yearly slope: the endpoint reads an absent limit as 0, which hides every channel. */
export const NO_YIELD_LIMITS = Object.freeze({ minAnnualYieldPct: -5, maxAnnualYieldPct: 1e9 });

/**
 * `variant`: the level detection variant id (GET /api/levels/variants) or null = the backend's
 * default map. The dialog stores null when the default row is picked, so a default set sends no
 * `variant` and old saved sets (no field) load as the default.
 */
export const DEFAULT_LEVEL_PARAMS = Object.freeze({ minStrength: 0, nearestN: 2, allZones: false, variant: null });

/**
 * The variant id the Levels request sends: null for no variant / the default row of `variants`
 * (when the list is known), else the stored id. Pure.
 */
export const effectiveLevelVariant = (params, variants) => {
  const v = params?.variant;
  if (typeof v !== 'string' || !v) return null;
  const def = (variants || []).find(r => r.isDefault);
  return def && def.id === v ? null : v;
};

export const DEFAULT_VOLUME_PROFILE_PARAMS = Object.freeze({ rows: VP_ROWS_DEFAULT, widthPct: VP_WIDTH_DEFAULT });

/**
 * The volume profile's param checks (dialog): null when valid, else the message. Rows 6..200 and
 * width 10..60 % of the chart, whole numbers.
 */
export const volumeProfileParamErrors = (values) => {
  const out = {};
  const check = (key, name, min, max) => {
    const raw = values?.[key];
    if (raw === '' || raw === null || raw === undefined) { out[key] = `${name} is required`; return; }
    const v = Number(raw);
    if (!Number.isFinite(v)) out[key] = `${name} must be a number`;
    else if (!Number.isInteger(v)) out[key] = `${name} must be a whole number`;
    else if (v < min) out[key] = `${name} must be at least ${min}`;
    else if (v > max) out[key] = `${name} must be at most ${max}`;
  };
  check('rows', 'Rows', VP_ROWS_MIN, VP_ROWS_MAX);
  check('widthPct', 'Width', VP_WIDTH_MIN, VP_WIDTH_MAX);
  return out;
};

/**
 * The chart's Confirm bars / Confirm width: its own usable numbers, else the start pair (also for a set remembered
 * before the fields existed); null on a server without the setting.
 */
export const chartConfirmOf = (detector) => {
  if (!confirmMeta()) return null;
  const own = confirmPairOfParams(detector);
  const e = confirmErrors(own);
  return own && !e.bars.length && !e.widthAtr.length ? own : startConfirm();
};

/**
 * The errors of the detector boxes that keep what is typed: `{minWidth?, bars?, widthAtr?}`. Min Width only in × ATR
 * (the % box refuses a wrong number), with the Screener filter's text.
 */
export const chartDetectorErrors = (detector) => {
  const { confirmBars, confirmWidthAtr, minWidthAtr } = detector || {};
  const e = confirmErrors(confirmBars == null && confirmWidthAtr == null ? null : { bars: confirmBars, widthAtr: confirmWidthAtr });
  const minWidth = minWidthAtr == null ? null : filterMinWidthError({ minWidthAtr }, chartMinWidthAtrUnit());
  return {
    ...(minWidth ? { minWidth } : {}),
    ...(e.bars.length ? { bars: e.bars[0] } : {}),
    ...(e.widthAtr.length ? { widthAtr: e.widthAtr[0] } : {}),
  };
};

/** Reset of the detector fields in the chart's dialog. */
export const chartDetectorStart = () => ({ ...CHART_DETECTOR_DEFAULTS, ...confirmParams(startConfirm()) });

/**
 * Detector params as the channel endpoint takes them (logPrice always on: the chart is log). Min width in × ATR
 * (stage 2 of the strategy's Min channel width): `minWidthAtr` is sent instead of `minWidthPct`. Confirm bars /
 * Confirm width always travel as numbers (the endpoint reads "absent" as the pair of older items).
 */
export const detectorApiParams = (detector) => {
  const confirm = chartConfirmOf(detector);
  const atr = minWidthAtrOf(detector.minWidthAtr);
  return {
    coveragePct: detector.coveragePct,
    minBars: detector.minBars,
    ...(atr != null ? { minWidthAtr: atr } : { minWidthPct: detector.minWidthPct }),
    ...confirmParams(confirm),
    ...NO_YIELD_LIMITS,
    logPrice: true,
  };
};

/** The channel timeframes of a channels item on a chart of `chartTf`: the chart's own + coarser picks. */
export const channelTimeframes = (item, chartTf) => {
  const extra = (item?.params?.coarserTfs || []).filter((tf) => isLongerTimeframe(tf, chartTf));
  return [chartTf, ...timeframeCodes().filter((tf) => extra.includes(tf))];
};

/** The choice param fields a spec can carry (CORR's benchmark, KAIRI's mode), in `ind` order. */
const SPEC_CHOICE_FIELDS = Object.freeze(['benchmark', 'mode']);

/**
 * The registry spec {kind, n, benchmark?, mode?} of an item (n null for a parameterless kind; a
 * choice param only on an item that has one - CORR's benchmark, KAIRI's mode - so every other spec
 * stays {kind, n}). With the item's `descriptor`, a choice param marked `defaultOmitted` (KAIRI's
 * mode) is left out at its default: 'KAIRI:20', not 'KAIRI:20:PCT' (the backend echoes the spec
 * without it). Without a descriptor the item's strings are taken as they are.
 */
export const specOf = (item, descriptor = null) => {
  const spec = {
    kind: item.kind,
    n: item.params && item.params.n !== undefined && item.params.n !== null ? Number(item.params.n) : null,
  };
  const choiceParams = descriptor ? normalizeChoiceParams(descriptor.choiceParams) : null;
  for (const field of SPEC_CHOICE_FIELDS) {
    const raw = item.params?.[field];
    if (choiceParams) {
      const p = choiceParams.find((x) => x.name === field);
      if (!p) continue;
      const v = choiceValueOf(p, raw);
      if (v && !(p.defaultOmitted && v === p.defaultValue)) spec[field] = v;
    } else if (typeof raw === 'string' && raw) {
      spec[field] = raw;
    }
  }
  return spec;
};

/**
 * The Levels chip label: 'Levels (N 2, strength ≥ 0)' / 'Levels (all, strength ≥ 0)'; a non-default
 * variant (`variant`, from effectiveLevelVariant) goes first: 'Levels (PT_A, all, strength ≥ 4)'.
 */
export const levelsLabel = (params, variant = null) =>
  `Levels (${variant ? `${variant}, ` : ''}${params?.allZones ? 'all' : `N ${params?.nearestN}`}, strength ≥ ${params?.minStrength})`;

/** 'SMA(50)', 'IBS', 'Corr(60, QQQ)', 'Kairi(20)', 'Kairi(20, ATR)', 'US 2Y yield SMA (50 days)', 'Channels', 'Levels', 'Volume profile'. */
export const itemLabel = (item, descriptor) => {
  if (item.kind === CHANNELS) return 'Channels';
  if (item.kind === LEVELS) return 'Levels';
  if (item.kind === VOLUME_PROFILE) return 'Volume profile';
  if (item.kind === INTERVALS) return 'Yield intervals';
  const name = descriptor?.displayName || item.name || item.kind;
  const { n, benchmark, mode } = specOf(item, descriptor);
  if (descriptor?.daily === true && n !== null) return `${name} (${n} days)`;
  const args = [n, benchmark, mode].filter((a) => a !== null && a !== undefined);
  return args.length ? `${name}(${args.join(', ')})` : name;
};

/** The first palette colour not used by another item (wraps after the palette size). */
export const nextColor = (items) => {
  const used = new Set((items || []).map((it) => it.color));
  for (let i = 0; i < 8; i++) {
    const c = paletteColor(i);
    if (!used.has(c)) return c;
  }
  return paletteColor((items || []).length);
};

/** Default params of a registry descriptor: {name: defaultValue}, the choice params' defaults included. */
export const defaultParams = (descriptor) => Object.fromEntries([
  ...(descriptor?.params || []).map((p) => [p.name, p.defaultValue]),
  ...normalizeChoiceParams(descriptor?.choiceParams).map((p) => [p.name, p.defaultValue]),
]);

/** Shape of a stored choice value (a benchmark ticker, a KAIRI form), for a set restored before the registry is known. */
const CHOICE_VALUE_RE = /^[A-Za-z0-9_.]{1,32}$/;

/** A choice param's value: the given one when it is a choice, else the default. */
export const choiceValueOf = (param, raw) => (
  typeof raw === 'string' && param.choices.some((c) => c.value === raw) ? raw : param.defaultValue
);

/**
 * Checks one registry param value against its descriptor: null when valid, else the message.
 * The backend applies the same range (400 BAD_PARAM); the dialog refuses it first (E11).
 */
export const paramError = (param, raw) => {
  if (raw === '' || raw === null || raw === undefined) return `${param.name} is required`;
  const v = Number(raw);
  if (!Number.isFinite(v)) return `${param.name} must be a number`;
  if (param.integer && !Number.isInteger(v)) return `${param.name} must be a whole number`;
  if (typeof param.min === 'number' && v < param.min) return `${param.name} must be at least ${param.min}`;
  if (typeof param.max === 'number' && v > param.max) return `${param.name} must be at most ${param.max}`;
  return null;
};

const sanitizeDetector = (d) => {
  const out = { ...CHART_DETECTOR_DEFAULTS };
  Object.keys(CHART_DETECTOR_DEFAULTS).forEach((k) => {
    if (k === 'logPrice') return;
    const v = Number(d?.[k]);
    if (Number.isFinite(v)) out[k] = v;
  });
  out.logPrice = true;
  Object.assign(out, confirmParams(chartConfirmOf(d)));
  // the unit of Min Width: kept with the set; a set saved before has none and opens in %
  const atr = minWidthAtrOf(d?.minWidthAtr);
  if (atr != null) out.minWidthAtr = atr;
  return out;
};

/** Of an older set the view (A / B) and the yield limits are dropped: the chart has neither any more. */
export const sanitizeChannelParams = (p) => ({
  coarserTfs: (Array.isArray(p?.coarserTfs) ? p.coarserTfs : []).filter((tf) => isTimeframe(tf)),
  lastActualChannelsOnly: p?.lastActualChannelsOnly !== false,
  detector: sanitizeDetector(p?.detector),
  ...(hasViewConfirm(p) ? { ownConfirm: p.ownConfirm } : {}),
});

// ---- Confirm bars / Confirm width of a view (owner 2026-12-31): a pair that came with a request - a Screener
// filter's - is used for that view and never remembered; only a pair typed in the dialog is.

/** Does the chart show a pair the user did not choose (then `ownConfirm` = the own one, null = none yet)? */
export const hasViewConfirm = (params) => params?.ownConfirm !== undefined;

const withoutConfirm = (detector) => {
  const { confirmBars: _b, confirmWidthAtr: _w, ...rest } = detector || {};
  return rest;
};

/** The channel params of a request over those on the chart (`prev`, null = no channels yet). */
export const channelParamsOfRequest = (prev, { params, ...rest }) => {
  const own = hasViewConfirm(prev) ? prev.ownConfirm : confirmPairOfParams(prev?.detector);
  const asked = confirmPairOfParams(params);
  const shown = chartConfirmOf(asked ? params : confirmParams(own));
  const ownShown = asked == null || (own != null && sameConfirm(own, asked));
  return {
    ...rest,
    detector: { ...withoutConfirm(params), ...confirmParams(shown) },
    ...(ownShown ? {} : { ownConfirm: own }),
  };
};

/** The dialog's params: while its pair is the one of the view, the own pair stays kept; another one is the own pair now. */
export const channelParamsOfDialog = (prev, next) => {
  const { ownConfirm: _o, ...rest } = next;
  return hasViewConfirm(prev) && sameConfirm(confirmPairOfParams(prev.detector), confirmPairOfParams(next.detector))
    ? { ...rest, ownConfirm: prev.ownConfirm } : rest;
};

/** The set as it is remembered: with the user's own pair (none = the start numbers), never a view's. */
export const itemsToStore = (items) => items.flatMap((it) => {
  if (it.kind === LEVELS && it.view) return it.view.own ? [{ id: it.id, kind: LEVELS, ...it.view.own }] : [];
  if (it.kind !== CHANNELS || !hasViewConfirm(it.params)) return it;
  const { ownConfirm, ...params } = it.params;
  return { ...it, params: { ...params, detector: { ...withoutConfirm(params.detector), ...confirmParams(ownConfirm) } } };
});

const clampInt = (raw, min, max, dflt) => {
  const v = Number(raw);
  if (raw === null || raw === undefined || raw === '' || !Number.isFinite(v)) return dflt;
  return Math.min(max, Math.max(min, Math.round(v)));
};

export const sanitizeVolumeProfileParams = (p) => ({
  rows: clampInt(p?.rows, VP_ROWS_MIN, VP_ROWS_MAX, VP_ROWS_DEFAULT),
  widthPct: clampInt(p?.widthPct, VP_WIDTH_MIN, VP_WIDTH_MAX, VP_WIDTH_DEFAULT),
});

/** The volume profile chip label: 'Volume profile (24 rows, 30 %)'. */
export const volumeProfileLabel = (params) => `Volume profile (${params?.rows} rows, ${params?.widthPct} %)`;

export const sanitizeLevelParams = (p) => {
  const numbers = levelNumbersOf(p?.numbers);
  const s = Number(p?.minStrength);
  return {
    minStrength: Number.isFinite(s) && s >= 0 ? s : DEFAULT_LEVEL_PARAMS.minStrength,
    nearestN: clampChartNearestN(p?.nearestN ?? DEFAULT_LEVEL_PARAMS.nearestN, DEFAULT_LEVEL_PARAMS.nearestN),
    allZones: p?.allZones === true,
    variant: typeof p?.variant === 'string' && LEVEL_VARIANT_RE.test(p.variant) ? p.variant : null,
    ...(numbers ? { numbers } : {}),
  };
};

// ---- Levels of a view: the run of a strategy, a link, or an earlier chart (Back / Forward) with other numbers than the
// saved ones. As the Confirm pair of a view: shown, never remembered; one's own come back afterwards ----

/**
 * The Levels item after a request with `asked` = its `levels` (route.js) or null (= no numbers of its own).
 * @param {Object|null} prev the item on the chart @returns {Object|null} null = no Levels
 */
export const levelItemOfRequest = (prev, asked) => {
  const own = prev?.view ? prev.view.own : prev && { params: prev.params, hidden: prev.hidden };
  const id = prev?.id ?? newItemId();
  if (!asked) return prev?.view ? own && { id, kind: LEVELS, ...own } : prev;
  if (!asked.view && JSON.stringify(own?.params.numbers) === JSON.stringify(asked.numbers)) return prev.view ? { id, kind: LEVELS, ...own } : prev;
  const params = { ...(own?.params ?? DEFAULT_LEVEL_PARAMS), numbers: asked.numbers };
  const { run, wrong } = asked;
  return {
    id, kind: LEVELS, hidden: asked.view ? false : own?.hidden ?? false,
    params: {
      ...params, minStrength: asked.minStrength ?? params.minStrength,
      variant: asked.view ? asked.variant ?? null : params.variant, // null: strategies trade the default map
    },
    view: { own, runMinTouches: asked.runMinTouches ?? null, ...(run ? { run } : {}), ...(wrong ? { wrong } : {}) },
  };
};

/** The set without the item; a view of Levels only ends: one's own ones are back. */
export const itemsWithout = (items, id) => items.flatMap((it) => {
  if (it.id !== id) return [it];
  const own = it.kind === LEVELS && it.view ? levelItemOfRequest(it, null) : null;
  return own ? [own] : [];
});

/** The `levels` of a request for what is on the chart; undefined when no number is set. */
export const levelsRequestOf = (item) => {
  const numbers = item?.params?.numbers ?? (item?.view ? {} : null);
  if (!numbers) return undefined;
  if (!item.view) return { numbers };
  const { runMinTouches, run, wrong } = item.view;
  const { minStrength, variant } = item.params;
  return { numbers, view: true, minStrength, runMinTouches, ...(variant ? { variant } : {}), ...(run ? { run } : {}), ...(wrong ? { wrong } : {}) };
};

/** The patch of the dialog: in a view other zone numbers make everything one's own (without those the server does not know); else only what was changed is remembered. */
export const levelPatchOfDialog = (prev, params, specs = null) => {
  if (!prev?.view) return { params };
  if (JSON.stringify(prev.params.numbers ?? {}) !== JSON.stringify(params.numbers ?? {})) {
    const { numbers: _n, ...rest } = params;
    const numbers = levelNumbersToSend(params, specs);
    return { params: numbers ? { ...rest, numbers } : rest, view: undefined };
  }
  const { own } = prev.view;
  const changed = Object.fromEntries(Object.entries(params).filter(([k, v]) => k !== 'numbers' && v !== prev.params[k]));
  return { params, view: { ...prev.view, own: own && { ...own, params: { ...own.params, ...changed } } } };
};

// ---- the zone numbers (`specs`: indicatorSpecs of the server's `levelZoneSettings`) ----

/** What the request sends: the numbers the server knows; `specs` null = not known, all. */
export const levelNumbersToSend = (params, specs) => {
  const rows = Object.entries(params?.numbers || {}).filter(([path]) => !specs || specs.some((s) => s.path === path));
  return rows.length ? Object.fromEntries(rows) : null;
};

/** The numbers that change the picture: "Swing bars 4, Min touches 2"; '' = none. Min touches counts whenever it is set. */
export const changedLevelNumbers = (numbers, specs) => (specs || [])
  .filter((s) => numbers?.[s.path] != null && (s.path === LEVEL_MIN_TOUCHES || numbers[s.path] !== s.start))
  .map((s) => namedNumberOf(s, numbers[s.path])).join(', ');

export const LEVEL_VIEW_TEXT = 'Zone numbers of a strategy’s run, of a link or of an earlier chart, for this view only. Your own Levels settings come back when you open the tab yourself.';

/** What the address of a view names and this chart cannot use, '' when all is fine. `specs` null / [] = not known: only what is no number. */
export const levelAddressProblem = (item, specs) => {
  if (!item?.view) return '';
  const { wrong } = item.view;
  const texts = Object.entries({ ...item.params.numbers, ...wrong }).flatMap(([path, v]) => {
    const spec = specs?.find((s) => s.path === path);
    const name = path.slice(0, 60);
    if (specs?.length && !spec) return [`${name} (no such setting)`];
    return wrong?.[path] === undefined ? [] : [`${spec ? `${spec.name} (${name})` : name} = "${v.slice(0, 40)}" (not a number)`];
  });
  return texts.length ? `Level zone settings in the address that are not used: ${texts.join(', ')}. `
    + 'They have their defaults on this chart; your own zone settings are not used.' : '';
};

/**
 * The line of the Levels chip about its zone numbers, '' when there is nothing to say.
 * @param {{ticker: string, timeframe: string, firstBar: string}|null} [history] the stored bars of the chart, null = not known
 */
export const levelNumbersLine = (item, specs, history = null) => {
  const run = item?.view?.run;
  const chartFrom = String(history?.firstBar ?? '').slice(0, 10);
  const longer = run && chartFrom && history.ticker === run.ticker && history.timeframe === run.timeframe && chartFrom < run.from;
  const minTouches = item?.view?.runMinTouches != null && item.params.numbers?.[LEVEL_MIN_TOUCHES] == null
    && (specs || []).find((s) => s.path === LEVEL_MIN_TOUCHES);
  return [
    changedLevelNumbers(item?.params?.numbers, specs),
    item?.view && 'for this view only',
    minTouches && `${namedNumberOf(minTouches, item.view.runMinTouches)} of the run is not applied on this chart`,
    longer && `history from ${chartFrom}, the run from ${run.from}: some zones can differ`,
  ].filter(Boolean).join(' · ');
};

/** Reads the stored set; [] when there is none or storage is unavailable / corrupt. */
export const loadStoredItems = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.items) ? parsed.items : [];
  } catch {
    return [];
  }
};

export const saveStoredItems = (items) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: itemsToStore(items) }));
  } catch {
    // storage blocked: the set lasts for this page only
  }
};

/** What an information-only item keeps besides the common fields. */
const infoFields = (raw) => (raw.info === true ? { info: true, name: typeof raw.name === 'string' && raw.name ? raw.name : raw.kind } : {});

/**
 * Drops broken entries of a restored set against the registry descriptors (B4): an unknown kind,
 * a malformed entry, or a second item of a built-in overlay. Registry params outside the
 * descriptor's range fall back to the default. Returns {items, dropped: [text]}.
 * `descriptors` null: the registry is not known yet - registry entries are kept unchecked.
 */
export const sanitizeItems = (rawItems, descriptors) => {
  const byName = new Map((descriptors || []).map((d) => [d.name, d]));
  const items = [];
  const dropped = [];
  const ids = new Set();
  let hasChannels = false;
  let hasLevels = false;
  let hasVolumeProfile = false;
  let hasIntervals = false;
  for (const raw of rawItems || []) {
    if (!raw || typeof raw !== 'object' || typeof raw.kind !== 'string') { dropped.push('an unreadable entry'); continue; }
    const id = typeof raw.id === 'string' && raw.id && !ids.has(raw.id) ? raw.id : newItemId();
    ids.add(id);
    const hidden = raw.hidden === true;
    if (raw.kind === CHANNELS) {
      if (hasChannels) continue;
      hasChannels = true;
      items.push({ id, kind: CHANNELS, params: sanitizeChannelParams(raw.params), hidden });
      continue;
    }
    if (raw.kind === LEVELS) {
      if (hasLevels) continue;
      hasLevels = true;
      items.push({ id, kind: LEVELS, params: sanitizeLevelParams(raw.params), hidden, ...(raw.view ? { view: raw.view } : {}) });
      continue;
    }
    if (raw.kind === VOLUME_PROFILE) {
      if (hasVolumeProfile) continue;
      hasVolumeProfile = true;
      items.push({ id, kind: VOLUME_PROFILE, params: sanitizeVolumeProfileParams(raw.params), hidden });
      continue;
    }
    if (raw.kind === INTERVALS) {
      if (hasIntervals) continue;
      hasIntervals = true;
      items.push({ id, kind: INTERVALS, params: {}, hidden });
      continue;
    }
    if (descriptors === null) {
      // Registry not known yet: keep the entry as it is; checked again once /meta answers.
      const params = {};
      Object.entries(raw.params || {}).forEach(([k, v]) => {
        if (typeof v === 'string' && CHOICE_VALUE_RE.test(v) && !Number.isFinite(Number(v))) { params[k] = v; return; }
        const n = Number(v);
        if (Number.isFinite(n)) params[k] = n;
      });
      const color = typeof raw.color === 'string' && raw.color ? raw.color : nextColor(items);
      items.push({ id, kind: raw.kind, params, color, hidden, ...infoFields(raw) });
      continue;
    }
    const d = byName.get(raw.kind);
    if (!d && raw.info === true) {
      items.push({ id, kind: raw.kind, params: {}, color: raw.color || nextColor(items), hidden, ...infoFields(raw) });
      continue;
    }
    if (!d) { dropped.push(`${raw.kind}${raw.params?.n != null ? `(${raw.params.n})` : ''} (no longer in the indicator registry)`); continue; }
    const params = {};
    for (const p of d.params || []) {
      const v = raw.params?.[p.name];
      params[p.name] = paramError(p, v) === null ? Number(v) : p.defaultValue;
    }
    for (const p of normalizeChoiceParams(d.choiceParams)) params[p.name] = choiceValueOf(p, raw.params?.[p.name]);
    const color = typeof raw.color === 'string' && raw.color ? raw.color : nextColor(items);
    items.push({ id, kind: d.name, params, color, hidden, ...(d.infoOnly ? { info: true, name: d.displayName } : {}) });
  }
  return { items, dropped };
};
