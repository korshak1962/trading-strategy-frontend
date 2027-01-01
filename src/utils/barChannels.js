// src/utils/barChannels.js
//
// The channel of one selected bar of the strategy result chart (click on a candle or a signal):
// which channel the strategy read on that bar, as known then. Pure functions; the fetch is in
// hooks/useBarChannels.js, the drawing in ChartDrawingUtils.js drawBarChannels.
//
// Which tree a strategy reads on bar t:
//   - constructed strategies and ChannelQuartile: the tree after bar t-1, its lines extended to t;
//   - CausalChannelBreakout: the tree after bar t itself (it trades the confirmation at t's close).
// Every read is a level counted from the deepest confirmed channel that is at least `minAge` bars
// old: 0 = that channel, 1 = its parent, 2 = its grandparent.

import { channelReadsOf } from './channelOperand';
import { confirmPairOfParams, effectiveConfirm, runConfirmOf, sameConfirm } from '../components/strategyConstructor/channelConfirmUnits';
import { runFields } from '../components/strategyConstructor/strategyNumbers';
import { isConstructedSource, channelFetchTimeFrame, channelTimeframeTitle, withBestValues } from './channelLayer';
import { isIntraday, isLongerTimeframe } from '../api/timeframes';

const AFTER_BAR_STRATEGY = 'CausalChannelBreakoutStrategy';
const QUARTILE_STRATEGY = 'ChannelQuartileStrategy';
// The strategy's own default when the request leaves the parameter out
const QUARTILE_MIN_SPAN = 30;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** True when the strategy of `source` decides on bar t with the channels after t (not after t-1). */
export const readsAfterBar = (source) => source?.strategy === AFTER_BAR_STRATEGY;

/**
 * The detection end date that gives the channels `source`'s strategy saw on bar `barIndex`.
 * Class strategies: the date of the bar before (or of the bar itself, see readsAfterBar); bars are
 * filtered by date <= end. Constructed strategies: the bar's own opening time stamp - their bars
 * count only once closed at that moment, so the selected bar (and the period it is in, for a channel
 * longer than the run) is left out, and an evening session that settles after midnight is not.
 * @param {Object} source
 * @param {Array<{date: string}>} prices the run's bars
 * @param {number} barIndex
 * @returns {string|null} null = no earlier bar
 */
export const channelEndDate = (source, prices, barIndex) => {
  const bar = prices?.[barIndex];
  if (!source || !bar) return null;
  if (isConstructedSource(source) || readsAfterBar(source)) return bar.date;
  return prices[barIndex - 1]?.date ?? null;
};

/** True when the channel of `source` is longer than the run: then a period is read as of the one before. */
export const isLongerChannel = (source) => isLongerTimeframe(channelFetchTimeFrame(source), source?.timeFrame);

/**
 * True when Bars back of `source` counts the stored bars of the channel's timeframe, not the bars of the chart: a
 * channel longer than the run, or an intraday one (the chart can hold bars outside the main session).
 */
export const countsChannelBars = (source) => isLongerChannel(source) || isIntraday(channelFetchTimeFrame(source));

/**
 * The date of the channel bar `offset` (-k) bars before the one that holds `barDate`. A bar's date is its start, so
 * the last bar that starts at or before `barDate` holds it.
 * @param {Array<{date: string, inRunSession?: boolean}>} bars the bars of the channel's timeframe
 * @returns {string|null} null = before the first bar
 */
export const channelBarBack = (bars, barDate, offset) => {
  const own = (bars || []).filter((b) => b.inRunSession !== false && b.date <= barDate);
  return own[own.length - 1 + offset]?.date ?? null;
};

/** `Constructed:63@4` -> {id: 63, version: 4}; null for anything else (a draft, a class strategy). */
export const parseConstructedKey = (key) => {
  const m = /^Constructed:(\d+)@(\d+)$/.exec(key || '');
  return m ? { id: Number(m[1]), version: Number(m[2]) } : null;
};

const sameNumber = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-6; // a run's numbers come as floats

const uniqueReads = (reads) => {
  const seen = new Set();
  return reads.filter((r) => {
    const k = `${r.minAge}|${r.level}|${r.offset || 0}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => (b.offset || 0) - (a.offset || 0) || a.level - b.level || a.minAge - b.minAge);
};

/** The reads of a constructed source without its definition: its depths, no minimum age. */
export const readsFromDepths = (source) => uniqueReads(
  (Array.isArray(source?.depths) && source.depths.length > 0 ? source.depths : [0]).map((level) => ({ level, minAge: 0 })));

/**
 * The reads of a constructed source: the channel conditions and the channel lines in comparisons of the strategy's
 * rules on this source's time frame and detector settings. A line with Bars back -k reads the channel of the bar k
 * bars before: `offset: -k` (left out for 0).
 * @param {{rules: Array}|null} definition constructedApi getConstructedVersion
 */
export const readsFromDefinition = (definition, source) => {
  const s = source?.structure || {};
  const own = runConfirmOf(definition?.channelConfirm, source?.runParams);
  const decided = Object.fromEntries(Object.entries(runFields('CHANNEL', definition, source?.runParams)).map(([key, x]) => [key, x.value]));
  const reads = [];
  // One Min channel width per strategy (architect_channel_min_width_v1 §9 item 7): the server names the conditions
  // that read a source (`readBy: ["R1.C2"]`); a condition's own min width then says nothing (the strategy decides)
  const readBy = Array.isArray(source?.readBy) ? source.readBy : null;
  (definition?.rules || []).forEach((rule) => (rule.conditions || []).forEach(({ id, condition, fromFilter }) => channelReadsOf(condition).forEach(({ at: c }) => {
    const tf = !c.tf || c.tf === 'RUN' ? source.timeFrame : c.tf;
    const ch = { coveragePct: 0.95, minBars: 5, minWidthPct: 0.05, minAgeBars: 0, ...(c.channel || {}), ...(fromFilter == null ? decided : {}) };
    if (readBy && !readBy.includes(`R${rule.id}.C${id}`)) return;
    if (tf !== channelFetchTimeFrame(source) || !sameNumber(ch.coveragePct, s.coveragePct)
      || !sameNumber(ch.minBars, s.minBars) || (!readBy && (!sameNumber(ch.minWidthPct, s.minWidthPct)
        || !sameNumber(ch.minWidthAtr ?? null, s.minWidthAtr ?? null)))) return; // stage 4: a linked × ATR read
    // Confirm bars / Confirm width: a linked condition has the filter's, any other one the run's
    const confirm = confirmPairOfParams(s);
    if (!readBy && confirm && !sameConfirm(confirm, fromFilter != null ? effectiveConfirm(confirmPairOfParams(ch)) : own)) return;
    const offset = Number(c.offset) || 0;
    reads.push({ level: Number(c.level) || 0, minAge: Number(ch.minAgeBars) || 0, ...(offset ? { offset } : {}) });
  })));
  return reads.length > 0 ? uniqueReads(reads) : readsFromDepths(source);
};

/** The reads of a class channel strategy, from the run's parameters. */
export const readsFromParams = (source, params) => {
  if (source?.strategy !== QUARTILE_STRATEGY) return [{ level: 0, minAge: 0 }, { level: 1, minAge: 0 }];
  const value = (name) => {
    const p = params?.[name];
    const v = p !== null && typeof p === 'object' ? p.value : p;
    return v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  };
  const minAge = value('MinFrontierBars') ?? QUARTILE_MIN_SPAN;
  const reads = [{ level: 0, minAge }];
  if (value('ParentDirectionReq')) reads.push({ level: 1, minAge });
  if (value('GrandparentDirectionReq')) reads.push({ level: 2, minAge });
  return reads;
};

/** `{name: number}` of a strategy's run parameters (`{value, min, max, step}` or plain numbers). */
export const runParamValues = (params) => Object.fromEntries(Object.entries(params)
  .map(([name, p]) => [name, p !== null && typeof p === 'object' ? p.value : p])
  .filter(([, v]) => v !== '' && v != null && Number.isFinite(Number(v))).map(([name, v]) => [name, Number(v)]));

/**
 * The channel sources a candle click reads: every source of the strategy picked in the source list
 * (one per channel time frame and detector settings), class ones with their `reads`, constructed ones with the
 * numbers of the run (`runParams`).
 * @param {Object|null} [definition] the constructed strategy the result was computed from, when the result is not of a
 *   saved version (a preview): its reads are then taken from it, not from the version the key names
 */
export const barChannelSources = (sources, selectedIndex, config, paramsDTO = null, definition = null) => {
  const picked = sources?.[selectedIndex];
  if (!picked) return [];
  const keyOf = (s) => s.strategyKey || s.strategy;
  const params = withBestValues(config, paramsDTO)?.strategyNameToParams || {};
  const withRunParams = (s) => {
    const own = params[s.strategyKey];
    return own ? { ...s, runParams: runParamValues(own) } : s;
  };
  const constructed = (s) => {
    const own = withRunParams(s);
    return definition ? { ...own, reads: readsFromDefinition(definition, own) } : own;
  };
  return sources.filter((s) => keyOf(s) === keyOf(picked))
    .map((s) => (isConstructedSource(s) ? constructed(s) : { ...s, reads: readsFromParams(s, params[s.strategy]) }));
};

/** The current channel and its ancestors, deepest first ([] = no current channel). */
export const currentChain = (channels, currentId = null) => {
  const byId = new Map((channels || []).map((c) => [c.id, c]));
  let c = (currentId && byId.get(currentId)) || (channels || []).find((x) => x.current) || null;
  const chain = [];
  while (c && !chain.includes(c)) {
    chain.push(c);
    c = c.parentId ? byId.get(c.parentId) : null;
  }
  return chain;
};

const LEVEL_NAME = ['current channel', 'parent channel', 'grandparent channel'];
export const levelName = (level) => LEVEL_NAME[level] || `channel at depth ${level}`;

/**
 * The channel lines continued by one channel bar to `date` (the strategy reads them extended to its
 * decision bar): the price step per bar is constant in log price, or in price without it.
 */
export const extendLine = (points, bars, logPrice, date) => {
  if (!Array.isArray(points) || points.length < 2 || !(bars > 0)) return points || [];
  const first = points[0].price;
  const last = points[points.length - 1].price;
  const price = logPrice ? last * (last / first) ** (1 / bars) : last + (last - first) / bars;
  return [...points, { date, price }];
};

/**
 * What the strategy read: per read the channel with its lines up to the selected bar, or `missing`
 * (the words to show). Several reads that meet on one channel give one entry.
 * @param {{source: Object, reads: Array, channels: Array, currentId: string|null, barDate: string}} p
 * @returns {Array<{level, channel?, upper?, lower?, deeperTooYoung?, missing?}>}
 */
export const readChannels = ({ source, reads, channels, currentId, barDate }) => {
  const chain = currentChain(channels, currentId);
  const out = [];
  const add = (entry) => {
    if (!out.some((e) => (entry.channel ? e.channel === entry.channel : e.missing === entry.missing))) out.push(entry);
  };
  (reads || []).forEach(({ level, minAge }) => {
    if (chain.length === 0) { add({ level, missing: 'No current channel on this bar' }); return; }
    const base = chain.findIndex((c) => c.endBarIndex - c.startBarIndex >= minAge);
    if (base < 0) {
      add({ level, missing: `No current channel on this bar that is at least ${minAge} bars old` });
      return;
    }
    const channel = chain[base + level];
    if (!channel) { add({ level, missing: `No ${levelName(level)} on this bar` }); return; }
    const bars = channel.endBarIndex - channel.startBarIndex;
    const line = (points) => (readsAfterBar(source) ? points || [] : extendLine(points, bars, channel.logPrice !== false, barDate));
    add({
      level, channel, deeperTooYoung: base > 0, upper: line(channel.upperPoints), lower: line(channel.lowerPoints),
    });
  });
  return out;
};

const minute = (d) => String(d || '').slice(0, 16);

const BREAKOUT_ROLES = { LongOpen: ['parent', 'entryChild'], LongClose: ['resumptionLeg'] };
const QUARTILE_ROLES = { LongOpen: ['refAtEntry', 'parent', 'grandparent'], LongClose: ['refAtExit'] };

/**
 * The channels a class strategy recorded for `signal` (data.channels {tradeIndex, role, channel}):
 * a buy's entry channels or a sell's exit channel, never those of the trade's other end. The signal's
 * own text names its channel (by dates or by bar numbers), so the match holds in a merged run too,
 * where the chart's trade numbers are not the strategy's.
 * @returns {Array<{role: string, channel: Object, extend: boolean}>} [] = none recorded
 */
export const recordedChannels = (groups, signal) => {
  const text = signal?.comment || '';
  const list = (groups || []).filter((g) => g?.channel);
  const breakout = text.startsWith('CausalChannelBreakout');
  const roles = (breakout ? BREAKOUT_ROLES : text.startsWith('ChannelQuartile') ? QUARTILE_ROLES : {})[signal?.type];
  if (!roles) return [];
  let named;
  if (breakout) {
    named = (g) => text.includes(`[${minute(g.channel.startDate)} to ${minute(g.channel.endDate)}]`);
  } else {
    const ref = /ref=\[(\d+),(\d+)\]/.exec(text);
    if (!ref) return [];
    named = (g) => g.channel.startBarIndex === Number(ref[1]) && g.channel.endBarIndex === Number(ref[2]);
  }
  // Trades can share a channel (the same falling leg under two parents): a breakout buy names both
  const keys = breakout ? roles : roles.slice(0, 1);
  const of = (tradeIndex, role) => list.find((g) => g.tradeIndex === tradeIndex && g.role === role);
  const hit = list.find((g) => keys.every((role) => {
    const x = of(g.tradeIndex, role);
    return x && named(x);
  }));
  if (!hit) return [];
  return roles.map((role) => of(hit.tradeIndex, role))
    .filter(Boolean).map(({ role, channel }) => ({ role, channel, extend: !breakout }));
};

/** Price of a line at its last point, or null. */
export const lineEnd = (points) => {
  const p = Array.isArray(points) && points.length > 0 ? points[points.length - 1].price : null;
  return isNum(p) ? p : null;
};

/** "Day channel" / "Week channel as of the week before" (a channel longer than the run). */
export const channelTfName = (source, runTimeFrame) => {
  const tf = channelFetchTimeFrame(source);
  return channelTimeframeTitle(tf, isLongerTimeframe(tf, runTimeFrame));
};

const ROLE = {
  refAtEntry: { level: 0, title: 'Reference channel at the entry' },
  refAtExit: { level: 0, title: 'Reference channel at the exit' },
  entryChild: { level: 0, title: 'Falling channel the entry waited for' },
  resumptionLeg: { level: 0, title: 'Recovery channel the exit waited for' },
  parent: { level: 1, title: 'Parent channel' },
  grandparent: { level: 2, title: 'Grandparent channel' },
};

// A line from its anchor and slope, one point per bar of the channel: CausalChannelBreakout records
// its channels without ready points. The bar numbers count from the run's first bar.
const linePoints = (channel, line, prices) => {
  if (!line || !isNum(line.anchorPrice) || !isNum(line.slope)) return [];
  const shift = (prices || []).findIndex((p) => p.date === channel.startDate) - channel.startBarIndex;
  const out = [];
  for (let bar = channel.startBarIndex; bar <= channel.endBarIndex; bar += 1) {
    const date = prices?.[bar + shift]?.date;
    const step = line.slope * (bar - line.anchorBarIndex);
    if (date) out.push({ date, price: channel.logPrice !== false ? line.anchorPrice * Math.exp(step) : line.anchorPrice + step });
  }
  return out;
};

/**
 * A recorded channel ready to draw and to list. ChannelQuartile records its channel as of the bar
 * before and reads it extended to the signal bar (`extend`); CausalChannelBreakout reads finished
 * channels, drawn where they were.
 */
export const recordedLines = ({ role, channel, extend }, barDate, prices) => {
  const bars = channel.endBarIndex - channel.startBarIndex;
  const line = (points, trend) => {
    const pts = points?.length > 1 ? points : linePoints(channel, trend, prices);
    return extend ? extendLine(pts, bars, channel.logPrice !== false, barDate) : pts;
  };
  return {
    title: ROLE[role]?.title || 'Channel',
    level: ROLE[role]?.level ?? 0,
    direction: channel.direction,
    startDate: channel.startDate,
    endDate: extend || channel.endDate === barDate ? null : channel.endDate,
    upper: line(channel.upperPoints, channel.upper),
    lower: line(channel.lowerPoints, channel.lower),
  };
};

/** The lines to draw of useBarChannels results: {upper, lower, direction, level, longer}. */
export const fetchedLines = (results, runTimeFrame) => (results || []).flatMap((r) => (r.entries || [])
  .filter((e) => e.channel)
  .map((e) => ({
    upper: e.upper, lower: e.lower, direction: e.channel.direction, level: e.level,
    longer: isLongerTimeframe(channelFetchTimeFrame(r.source), runTimeFrame),
  })));

/** One line of words about the channels of the selected bar, for the view without the panel; null = lines are drawn. */
export const channelStatusText = (tradeChannels, results) => {
  const notes = (tradeChannels || []).map((tc) => tc.note?.text).filter(Boolean);
  (results || []).forEach((r) => {
    if (r.loading) notes.push('loading the channel…');
    else if (r.idle) notes.push('channel not loaded');
    else if (r.error) notes.push(r.error);
    else (r.entries || []).forEach((e) => { if (e.missing) notes.push(e.missing); });
  });
  return notes.length > 0 ? [...new Set(notes)].join(' · ') : null;
};

/**
 * The date of a bar of `timeframe` in the panel: with the time on an intraday one, the day alone on Day, Week and
 * Month. Only an unknown timeframe is judged by the time itself (the longer bars are stamped 09:00).
 */
export const panelDate = (date, timeframe = null) => {
  const [day, time = ''] = String(date || '').split('T');
  const hm = time.slice(0, 5);
  const dayOnly = timeframe ? !isIntraday(timeframe) : hm === '09:00' || hm === '00:00';
  return !hm || dayOnly ? day : `${day} ${hm}`;
};
