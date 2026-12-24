import { useState } from 'react';
import './InfoTooltip.css';
import { tooltipSide, tooltipClamp, BUBBLE_W, EDITOR_BUBBLE_W } from '../../utils/tooltipSide';

/**
 * Small hover/focus tooltip: an "i" icon followed by a floating description box (CSS-driven, see
 * InfoTooltip.css; extracted from StrategyConfig.jsx). The icon is focusable, so the tooltip also
 * opens from the keyboard and next to disabled controls.
 *
 * - `align`: 'center' (default) | 'left' | 'right' — which way the bubble extends (avoids clipping at a row's edge).
 *   It is a wish: on hover / focus the side flips when the bubble would leave the viewport.
 * - `code`: appended as "(code X)" so a tooltip links to the codes captions and validation messages use.
 * - `editor`: the rule-editor variant (wider bubble, normal text inside uppercase headings).
 * Without a text (and a code) nothing is rendered: no icon that opens an empty or placeholder bubble.
 * A closed bubble is `display: none` (no layout width).
 */
const InfoTooltip = ({ text, align = 'center', code = null, editor = false, testId }) => {
  const [side, setSide] = useState(align);
  const [clamp, setClamp] = useState(null); // {left, width}: no side fits (a phone), placed inside the viewport
  if (!text && !code) return null;
  const body = code ? `${text ? `${text} ` : ''}(code ${code})` : text;
  const place = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const a = e.currentTarget.parentElement?.getBoundingClientRect() || r;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const w = editor ? EDITOR_BUBBLE_W : BUBBLE_W;
    setSide(tooltipSide(align, r.left, r.right, vw, w));
    const c = tooltipClamp(r.left, r.right, vw, w);
    setClamp(c ? { left: c.left + (r.left - a.left), width: c.width } : null);
  };
  const cls = ['param-tooltip-anchor'];
  if (side === 'left') cls.push('param-tooltip-left');
  if (side === 'right') cls.push('param-tooltip-right');
  if (editor) cls.push('param-tooltip-editor');
  return (
    <span className={cls.join(' ')} data-testid={testId}>
      <span className="param-info-icon" tabIndex={0} role="img" aria-label="info" onMouseEnter={place} onFocus={place}>i</span>
      <span className="param-tooltip" role="tooltip"
        style={clamp ? { left: `${clamp.left}px`, right: 'auto', transform: 'none', maxWidth: `${clamp.width}px` } : undefined}>
        {body}
      </span>
    </span>
  );
};

export default InfoTooltip;
