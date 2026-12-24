// src/components/common/CommitNumberInput.jsx
//
// A number box that keeps what is typed to itself and gives it back once: on leaving the box (with Tab
// just before the focus moves) or on Enter (which also submits the form around it). Typing "12" never passes through 1, and an empty box never becomes 0: it returns to the
// previous number, or gives null when `allowEmpty`. The spinner arrows count as typing.
import { useState } from 'react';
import { commitOnKey } from './commitKey';

/**
 * @param {Object} props
 * @param {number|string|null} props.value the number of the form (null = empty)
 * @param {(x: number|null) => void} props.onCommit called only when the number changed
 * @param {boolean} [props.allowEmpty] an empty box is valid and gives null
 * @param {(empty: boolean) => void} [props.onEmptyChange] the box is / is no longer empty while typing (not with allowEmpty)
 * other props go to the input
 */
const CommitNumberInput = ({ value, onCommit, allowEmpty = false, onEmptyChange = null, onKeyDown, ...rest }) => {
  const [text, setText] = useState(null); // null = not being edited: shows `value`
  const [empty, setEmpty] = useState(false);
  const markEmpty = (e) => {
    if (e === empty) return;
    setEmpty(e);
    onEmptyChange?.(e);
  };
  const commit = (input) => {
    if (text === null) return;
    setText(null);
    markEmpty(false);
    const before = value === '' || value == null ? null : Number(value);
    if (text.trim() === '') {
      // a box with text that is not a number is '' for the browser too: it returns to the previous number
      if (allowEmpty && !input.validity?.badInput && before !== null) onCommit(null);
      return;
    }
    const x = Number(text);
    if (Number.isFinite(x) && x !== before) onCommit(x);
  };
  return (
    <input
      type="number"
      step="any"
      {...rest}
      value={text ?? value ?? ''}
      onChange={(e) => {
        setText(e.target.value);
        if (!allowEmpty) markEmpty(e.target.value.trim() === '');
      }}
      onBlur={(e) => commit(e.target)}
      onKeyDown={(e) => {
        commitOnKey(e, commit);
        onKeyDown?.(e);
      }}
    />
  );
};

export default CommitNumberInput;
