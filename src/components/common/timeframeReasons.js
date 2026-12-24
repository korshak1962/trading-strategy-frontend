// src/components/common/timeframeReasons.js
import { limitText } from '../../api/timeframes';

/** The impossible timeframes with one reason share a line: `[{codes, text}]`; those without words are left out. */
export const reasonLines = (options) => {
  const byText = new Map();
  (options || []).filter((o) => o.limit).forEach((o) => {
    const text = limitText(o.limit);
    if (text) byText.set(text, [...(byText.get(text) || []), o.code]);
  });
  return [...byText].map(([text, codes]) => ({ codes, text }));
};
