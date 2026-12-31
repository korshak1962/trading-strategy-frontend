// src/components/indicatorsChart/levelZoneDraft.js
//
// The zone numbers of Levels while they are edited in the dialog of the Indicators Chart. `draft` = {path: what is
// typed}; a path it does not have shows the default. Nothing is requested before OK. Pure.
import { LEVEL_MIN_TOUCHES } from '../../utils/levelZones';
import { numberError } from '../strategyConstructor/indicatorParams';

const blank = (v) => v == null || String(v).trim() === '';

/** What the box shows; Min touches has no default here: empty = no filter. */
export const levelBoxValue = (spec, draft) => draft[spec.path] ?? (spec.path === LEVEL_MIN_TOUCHES ? '' : spec.start ?? '');

/** The number that counts, null = an empty box without a default. */
export const levelValueOf = (specs, draft, path) => {
  const s = specs.find((x) => x.path === path);
  if (!s) return null;
  if (!blank(draft[path])) return draft[path];
  return path === LEVEL_MIN_TOUCHES ? null : s.start;
};

/** `{path: message}` of the wrong ones. */
export const levelDraftErrors = (specs, draft) => Object.fromEntries(specs.filter((s) => !blank(draft[s.path]))
  .map((s) => [s.path, numberError(s, draft[s.path])]).filter(([, e]) => e));

/**
 * The numbers to keep: a default is left out unless it was there before (those of a strategy's run, so OK without a
 * change asks for nothing new), Min touches always stays. One the server does not describe is kept as it was.
 */
export const levelNumbersOfDraft = (specs, draft, prev = null) => {
  const out = Object.fromEntries(Object.entries(prev || {}).filter(([path]) => !specs.some((s) => s.path === path)));
  specs.filter((s) => !blank(draft[s.path])).forEach((s) => {
    const v = Number(draft[s.path]);
    if (v !== s.start || s.path === LEVEL_MIN_TOUCHES || prev?.[s.path] != null) out[s.path] = v;
  });
  return out;
};
