// src/components/common/commitKey.js
import { flushSync } from 'react-dom';

/**
 * Keys that commit a CommitNumberInput. Enter: before the form around it is submitted. Tab / Shift+Tab: drawn at once
 * (`flush`), because the browser picks the next element right after keydown; what the commit adds under the box
 * (a note with Undo) must already be there to be reached. The focus itself is left to the browser.
 */
export const commitOnKey = (e, commit, flush = flushSync) => {
  if (e.key === 'Enter') commit(e.target);
  else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) flush(() => commit(e.target));
};
