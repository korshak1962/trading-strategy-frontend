// src/utils/timeIndex.js
//
// Bar times of the lists a result carries (prices, line points, signals), read from their dates once per
// list, and searches in them. A 5 Min result has 130 000 bars: the charts must not parse a date or walk the
// whole history on a zoom step, a toggle or a mouse move. The lists of a result are never changed in place.

import { parseExchangeTs } from './dates';

const timesByList = new WeakMap(); // list -> {length, times, ascending}

const isAscending = (times) => {
  for (let i = 0; i < times.length; i += 1) {
    if (!(times[i] >= (i > 0 ? times[i - 1] : -Infinity))) return false; // NaN too
  }
  return true;
};

const entryOf = (list) => {
  const known = timesByList.get(list);
  if (known && known.length === list.length) return known;
  const times = list.map((item) => (Number.isFinite(item?.ms) ? item.ms : parseExchangeTs(item?.date).getTime()));
  const entry = { length: list.length, times, ascending: isAscending(times) };
  timesByList.set(list, entry);
  return entry;
};

/** For a decoder that already knows the times of the list it makes: `times[i]` = the time of `list[i].date`. */
export const rememberTimes = (list, times) => {
  timesByList.set(list, { length: list.length, times, ascending: isAscending(times) });
};

/** Time (ms) of every item: `ms` when set (rule series), else its parsed `date`. The same array on every call. */
export const barTimesMs = (list) => (Array.isArray(list) ? entryOf(list).times : []);

const indexByTimes = new WeakMap();
/** Map bar time (ms) -> index, once per array of times. */
export const barIndexMap = (times) => {
  let map = indexByTimes.get(times);
  if (!map) {
    map = new Map();
    times.forEach((ms, i) => { if (Number.isFinite(ms)) map.set(ms, i); });
    indexByTimes.set(times, map);
  }
  return map;
};

/** Index of the first time at or after `ms` in ascending times; -1 when `ms` is after the last one. */
export const barIndexAtOrAfter = (times, ms) => {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] >= ms) hi = mid; else lo = mid + 1;
  }
  return lo < times.length ? lo : -1;
};

/** `list` filtered by `keep(item, ms)`, with its times known. */
const filtered = (list, times, keep) => {
  const out = [];
  const outTimes = [];
  list.forEach((item, i) => { if (keep(item, times[i])) { out.push(item); outTimes.push(times[i]); } });
  timesByList.set(out, { length: out.length, times: outTimes, ascending: isAscending(outTimes) });
  return out;
};

/** The items with a time in [startMs, endMs], in their order; the list itself when that is all of them. */
export const itemsBetween = (list, startMs, endMs) => {
  if (!Array.isArray(list) || list.length === 0) return [];
  const { times, ascending } = entryOf(list);
  if (!ascending) return filtered(list, times, (item, ms) => ms >= startMs && ms <= endMs);
  const from = barIndexAtOrAfter(times, startMs);
  if (from === -1) return [];
  let to = barIndexAtOrAfter(times, endMs);
  if (to === -1) to = times.length;
  while (to < times.length && times[to] <= endMs) to += 1;
  if (from === 0 && to === times.length) return list;
  const out = list.slice(from, Math.max(from, to));
  timesByList.set(out, { length: out.length, times: times.slice(from, Math.max(from, to)), ascending });
  return out;
};

const isNumber = (v) => typeof v === 'number' && !Number.isNaN(v);

/** The points of [startMs, endMs] that have a value. */
export const valuesBetween = (points, startMs, endMs) => {
  const inside = itemsBetween(points, startMs, endMs);
  return inside.every((p) => isNumber(p.value)) ? inside : filtered(inside, barTimesMs(inside), (p) => isNumber(p.value));
};

/** The value of the point at exactly `ms` (the last one with a value), undefined without one. */
export const valueAtMs = (points, ms) => {
  if (!Array.isArray(points) || points.length === 0) return undefined;
  const { times, ascending } = entryOf(points);
  let i = ascending ? barIndexAtOrAfter(times, ms) : 0;
  let value;
  for (; i !== -1 && i < times.length && !(ascending && times[i] !== ms); i += 1) {
    if (times[i] === ms && isNumber(points[i].value)) value = points[i].value;
  }
  return value;
};

/** The items by time; the list itself when it is in order. */
export const sortedByTime = (list) => {
  if (!Array.isArray(list) || list.length === 0) return [];
  const { times, ascending } = entryOf(list);
  if (ascending) return list;
  return list.map((item, i) => [item, times[i]]).sort((a, b) => a[1] - b[1]).map(([item]) => item);
};

/**
 * Index of the bar nearest to `ms` (the earlier of two equally near ones) among the bars in [startMs, endMs];
 * among all bars when none is in there; -1 without bars.
 */
export const nearestBarIndex = (times, ms, startMs, endMs) => {
  const n = times.length;
  if (n === 0) return -1;
  let from = barIndexAtOrAfter(times, startMs);
  let to = barIndexAtOrAfter(times, endMs + 1);
  to = to === -1 ? n - 1 : to - 1;
  if (from === -1 || to < from) { from = 0; to = n - 1; }
  const after = barIndexAtOrAfter(times, ms);
  const right = Math.min(to, Math.max(from, after === -1 ? n - 1 : after));
  const left = Math.max(from, right - 1);
  return Math.abs(times[left] - ms) <= Math.abs(times[right] - ms) ? left : right;
};
