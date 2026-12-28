// src/components/channelExplorer/hierarchy.js
//
// "Only the current hierarchy" of the Indicators Chart: of all the channels a detection returned for ONE timeframe,
// the ones that are alive on its last processed bar.
import { isProvisional } from './format';

const depthOf = (ch) => (Number.isFinite(ch?.depth) ? ch.depth : -1);
// ISO wall-clock strings compare chronologically; seconds are not always sent.
const minuteOf = (d) => String(d ?? '').substring(0, 16);

/**
 * The current channel, all its ancestors by `parentId` and the live drafts: provisional channels below it that end on
 * the last processed bar. Without a current channel the deepest channel reaching the last bar takes its place.
 * The order of `channels` is kept; a malformed parent cycle ends the walk.
 * @param {Array<Object>} channels - the channels of one timeframe
 * @param {?string} lastBarDate - viewInfo.lastProcessedBarDate; without it the latest endDate
 */
export function currentHierarchy(channels, lastBarDate = null) {
  const list = (channels || []).filter(Boolean);
  if (list.length === 0) return [];
  const last = minuteOf(lastBarDate) || list.reduce((m, c) => (minuteOf(c.endDate) > m ? minuteOf(c.endDate) : m), '');
  const isLive = (c) => minuteOf(c.endDate) >= last;
  const byId = new Map(list.filter((c) => c.id).map((c) => [c.id, c]));
  const parentOf = (c) => (c.parentId ? byId.get(c.parentId) || null : null);
  const deepest = (cs) => cs.reduce((best, c) => (best && depthOf(best) >= depthOf(c) ? best : c), null);

  const base = deepest(list.filter((c) => c.current)) || deepest(list.filter(isLive));
  if (!base) return [];
  const kept = new Set();
  for (let c = base; c && !kept.has(c); c = parentOf(c)) kept.add(c);

  const isBelowBase = (c) => {
    const seen = new Set([c]);
    for (let p = parentOf(c); p && !seen.has(p); p = parentOf(p)) {
      if (p === base) return true;
      seen.add(p);
    }
    return false;
  };
  for (const c of list) if (isProvisional(c) && isLive(c) && isBelowBase(c)) kept.add(c);
  return list.filter((c) => kept.has(c));
}
