// src/components/common/YesNoSelect.jsx
//
// A switch stored as a number: Yes = 1, No = 0. Any other value shows an empty choice.

/**
 * @param {Object} props
 * @param {number|null} props.value
 * @param {(x: number) => void} props.onChange
 * other props go to the select
 */
export default function YesNoSelect({ value, onChange, ...rest }) {
  const known = value === 0 || value === 1;
  return (
    <select {...rest} value={known ? String(value) : ''} onChange={(e) => onChange(Number(e.target.value))}>
      {!known && <option value="" disabled />}
      <option value="1">Yes</option>
      <option value="0">No</option>
    </select>
  );
}
