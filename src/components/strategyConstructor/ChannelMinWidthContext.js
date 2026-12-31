// src/components/strategyConstructor/ChannelMinWidthContext.js
//
// The strategy's Min channel width for the parts of the editor that show it (designer_channel_min_width_v1 §4-§6):
// the Channel detector block of a condition, the grey line at a width condition, a linked filter group. Provided by
// StrategyConstructorPanel; null outside the Constructor editor (the Screener), where everything stays as it was.
//
// Value: {setting, fields, decides, legacy, axes, unit ('PCT' | 'ATR'), unitMeta (meta.channelMinWidth),
//   numbers (`{path: number}`: the strategy's other indicator numbers, strategyNumbers.js), valueFor(tf) (the number in `unit`), focusSetting(tf), useAs(ruleIndex, condIndex, returnId)}
import { createContext, useContext } from 'react';

export const ChannelMinWidthContext = createContext(null);

/** The strategy's Min channel width of the open editor, or null. */
export const useChannelMinWidth = () => useContext(ChannelMinWidthContext);
