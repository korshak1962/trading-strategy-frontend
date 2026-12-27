// src/components/intervals/intervalNotes.js
//
// The sentences under the table of the tab **Intervals**. None of them names a better side.
import { formatSigned } from '../../utils/formatters';
import { NOTHING_KNOWN_TEXT, UNKNOWN_SIDE, WHOLE_RUN, unknownReason, whileText } from '../../utils/intervals';

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The box under the table: too few trades on a side, or enough but no proof. Null without closed trades. */
export const verdictOf = ({ sides, results, minTrades }) => {
  if (!results || !Number.isFinite(minTrades) || sides.length === 0 || !(results[WHOLE_RUN]?.closedTrades > 0)) return null;
  const counts = sides.map((s) => results[s.code]?.closedTrades ?? 0);
  if (counts.every((n) => n >= minTrades)) {
    return { few: false, text: 'Enough trades to compare, but not a proof: one ticker, one period. Check the same split on other tickers and another period.' };
  }
  const opened = sides.map((s, i) => `${counts[i]}${i === 0 ? ' opened' : ''} while ${i === 0 ? whileText(s) : whileText(s).replace(/^yields were /, '')}`);
  return { few: true, text: `Too few trades to judge: ${opened.join(', ')}. At least ${minTrades} on each side are needed.` };
};

/** The sentences under the table: one side only, bars without a side, no trades, an open position. */
export const notesOf = ({ sides, results, unknown, openPosition }) => {
  const notes = [];
  const whole = results[WHOLE_RUN];
  const gaps = results[UNKNOWN_SIDE]?.bars || 0;
  const present = sides.filter((s) => results[s.code]?.bars > 0);
  if (present.length === 0) notes.push(`${NOTHING_KNOWN_TEXT}.`);
  else if (present.length === 1 && sides.length > 1) {
    notes.push(`${capital(whileText(present[0]))} ${gaps ? 'on every bar with a known side' : 'during the whole run'}.`);
  }
  if (gaps > 0) {
    const reasons = [...new Set(unknown.map(unknownReason))];
    const why = reasons.length > 0 ? ` (${reasons.slice(0, 2).join('; ')}${reasons.length > 2 ? `; and ${reasons.length - 2} more` : ''})` : '';
    notes.push(`${gaps.toLocaleString('en-US')} of ${whole.bars.toLocaleString('en-US')} bars have no known side${why}.`);
  }
  if (whole?.closedTrades === 0) notes.push(openPosition ? 'The strategy closed no trades.' : 'The strategy made no trades.');
  if (openPosition) {
    const side = sides.find((s) => s.code === openPosition.side);
    notes.push(`1 open position, opened while ${side ? whileText(side) : 'the side was not known'}: ${formatSigned(openPosition.pnl)} (not in the trade rows).`);
  }
  return notes;
};
