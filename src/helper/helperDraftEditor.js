// src/helper/helperDraftEditor.js
//
// The Helper's draft as an unsaved strategy in the Constructor editor (screener
// architect_assistant_stage2_v1.md §5.2 OPEN_DRAFT, designer_assistant_stage2_v1.md §4.3). Pure:
// the AgentDraftDTO (latest revision) → the editor's draft / saved pair, the helperDraft marker the
// Save carries, and the Preview settings of the Helper's last preview.
//   - a draft of a new strategy: a new unsaved strategy (id null) named as the draft;
//   - a draft that changes a saved strategy (base): that strategy open, its rules replaced by the
//     draft's ("definition changed: saving creates vN+1").

import { fromConstructedDTO } from '../api/constructedApi';
import { keptNumbers } from '../components/strategyConstructor/strategyNumbers';
import { timeframeLabel } from '../api/timeframes';

const day = (v) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : null);

/**
 * @param {Object} dto AgentDraftDTO {draftId, revision, name, definition, base?, templateId?, lastPreview?}
 * @param {Object|null} baseSaved the base strategy's current DTO (fromConstructedDTO), when the draft has a base
 * @returns {{draft: Object, saved: Object|null, helperDraft: Object, previewForm: Object|null}}
 */
export const helperDraftEditorState = (dto, baseSaved = null) => {
  const def = fromConstructedDTO({ ...(dto?.definition || {}), id: null, version: null, key: null });
  const name = (dto?.definition?.name || dto?.name || '').trim();
  // the strategy's Min channel width, Confirm bars and Confirm width travel with the draft's definition (absent = as the definition reads)
  const body = {
    rules: def.rules, axes: def.axes, constraints: def.constraints, channelMinWidth: def.channelMinWidth, channelConfirm: def.channelConfirm,
  };
  const base = dto?.base && dto.base.strategyId != null ? dto.base : null;
  const draft = base && baseSaved
    // a draft without indicator numbers keeps the strategy's, as the server does on a save without the field
    ? { ...baseSaved, ...body, ...(def.indicatorParams || baseSaved.indicatorParams
      ? { indicatorParams: def.indicatorParams ?? keptNumbers(baseSaved.indicatorParams, def.axes) } : {}) }
    : { id: null, version: null, key: null, name, note: def.note || dto?.note || '', ...body,
      ...(def.indicatorParams ? { indicatorParams: def.indicatorParams } : {}) };
  const lp = dto?.lastPreview;
  const previewForm = lp && lp.ticker && lp.timeframe ? {
    ticker: lp.ticker,
    timeFrame: lp.timeframe,
    startDay: day(lp.startDate),
    endDay: day(lp.endDate),
    longOnly: lp.longOnly === true,
  } : null;
  return {
    draft,
    saved: base && baseSaved ? baseSaved : null,
    helperDraft: {
      draftId: dto?.draftId,
      revision: dto?.revision,
      name,
      templateId: dto?.templateId ?? null,
      base,
      lastPreview: lp || null,
    },
    previewForm,
  };
};

/** The strip text of the editor (designer §4.3). */
export const helperDraftStripText = (hd) => {
  const parts = ['Drafted by Helper in chat'];
  if (hd?.templateId) parts[0] += ` · from the template «${hd.templateId}»`;
  else if (hd?.base?.strategyName || hd?.base?.strategyId != null) parts[0] += ` · changes «${hd.base.strategyName || `#${hd.base.strategyId}`}» v${hd.base.version}`;
  let text = `${parts[0]}.`;
  const lp = hd?.lastPreview;
  if (lp?.ticker) {
    text += ` Designed and previewed on ${lp.ticker} ${timeframeLabel(lp.timeframe)} ${day(lp.startDate) || ''} – ${day(lp.endDate) || 'now'}: these results are in-sample. Preview settings are filled from the Helper's last preview.`;
  }
  return `${text} Save it to keep it.`;
};

// ---- Open in Constructor from the Helper into a dirty editor (designer §3.3 / §4.3) ----
// The App marks the strategy a Helper button is opening just before it changes the route; the
// editor takes the mark when the route arrives. A Helper open asks "Replace unsaved changes?" like a
// draft does; Back / Forward / a pasted link keep the route's existing behaviour (open at once).
let helperOpenMark = null;

/** The App: the next route to strategy `id` comes from a Helper button. */
export const markHelperOpen = (id) => { helperOpenMark = id ?? null; };

/** The editor: true (once) when the route to `id` came from a Helper button; any take clears the mark. */
export const takeHelperOpen = (id) => {
  const hit = helperOpenMark != null && helperOpenMark === id;
  helperOpenMark = null;
  return hit;
};

/**
 * What the editor does when the route names strategy `routeId` (id route, not a draft link):
 * 'none' (already open / tab hidden), 'open', 'ask' (a Helper open into unsaved changes), 'close'.
 */
export const routeOpenStep = ({ routeId, currentId, askOnLeave, fromHelper }) => {
  if (routeId === undefined) return 'none';
  if (routeId == null) return currentId != null ? 'close' : 'none';
  if (routeId === currentId) return 'none';
  return fromHelper && askOnLeave ? 'ask' : 'open';
};
