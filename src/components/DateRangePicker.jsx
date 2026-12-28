// src/components/DateRangePicker.jsx
import { useState } from 'react';
import './DateRangePicker.css';
import { exchangeTodayLocalDate, US_ZONE } from '../utils/dates';

// Date <-> the input's local 'YYYY-MM-DD' (toISOString() / new Date('YYYY-MM-DD') would use UTC and
// can shift the day)
const pad = (n) => String(n).padStart(2, '0');
const formatDateForInput = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const MIN_YEAR = 1950; // above 1920, which 2020 typed over 2019 passes
const MAX_YEAR = 2100;

// Local midnight of a complete date, else null: the field is empty, or its year is still being typed
// (the browser reports 0002, 0020, 0202 on the way to 2020, and new Date(2, ..) means 1902; typed over
// 2018 in the same field it reports 0182, 1820, 8202, 2020).
const parseCompleteDate = (text) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  return year < MIN_YEAR || year > MAX_YEAR ? null : new Date(year, month - 1, day);
};

// Enter in a date field must not submit the form (it would start a possibly long run).
const preventEnterSubmit = (e) => {
  if (e.key === 'Enter') e.preventDefault();
};

// One date field. An incomplete value stays here as `draft` and is shown back to the browser as is:
// writing the committed date over it would reset the digits typed so far. The draft ends with a
// complete date, on blur, and when the committed date changes from outside. `max` also caps the year
// at 4 digits.
const DateInput = ({ value, onChange, max = '9999-12-31', ...inputProps }) => {
  const committed = formatDateForInput(value);
  const [draft, setDraft] = useState(null);
  const [draftOf, setDraftOf] = useState(committed);
  if (draftOf !== committed) {
    setDraftOf(committed);
    setDraft(null);
  }

  const handleChange = (e) => {
    const date = parseCompleteDate(e.target.value);
    setDraft(date ? null : e.target.value);
    if (date) onChange(date);
  };

  return (
    <input
      {...inputProps}
      type="date"
      value={draft ?? committed}
      onChange={handleChange}
      onBlur={() => setDraft(null)}
      onKeyDown={preventEnterSubmit}
      max={max}
      className="date-input"
    />
  );
};

// `zone`: the selected ticker's exchange zone. Presets end on the EXCHANGE's today
// (decision 0.18), not the browser's.
// Trade start (screener tradeStart; optional - shown only with `onTradeStartChange`): the day from
// which positions may open; the bars before it are warm-up. `tradeStart` is the effective day
// (the start date while the user has not set one), `onTradeStartReset` puts it back on the start
// date, `tradeStartHint` explains a clamp after a date-range change.
const DateRangePicker = ({
  startDate, endDate, onStartDateChange, onEndDateChange, zone = US_ZONE,
  tradeStart = null, onTradeStartChange = null, onTradeStartReset = null, tradeStartHint = null,
}) => {
  return (
    <div className="date-range-picker">
      <h3 className="date-range-title">Date Range</h3>
      
      <div className="date-grid">
        <div className="date-field">
          <label className="date-label">Start Date</label>
          <DateInput
            value={startDate}
            onChange={onStartDateChange}
            max={formatDateForInput(endDate)}
          />
        </div>
        
        <div className="date-field">
          <label className="date-label">End Date</label>
          <DateInput
            value={endDate}
            onChange={onEndDateChange}
            min={formatDateForInput(startDate)}
          />
        </div>
      </div>

      {onTradeStartChange && (
        <div className="trade-start-field" data-testid="trade-start-field">
          <label className="date-label" htmlFor="trade-start-input">Trade start</label>
          <div className="trade-start-row">
            <DateInput
              id="trade-start-input"
              value={tradeStart || startDate}
              onChange={onTradeStartChange}
              min={formatDateForInput(startDate)}
              max={formatDateForInput(endDate)}
              data-testid="trade-start-input"
            />
            <button
              type="button"
              onClick={onTradeStartReset || undefined}
              className="date-shortcut-btn trade-start-reset"
              title="Trade from the start date (no warm-up)"
              data-testid="trade-start-reset"
            >
              Reset
            </button>
          </div>
          <p className="trade-start-caption">Positions open only from this day; earlier bars are warm-up.</p>
          {tradeStartHint && (
            <p className="trade-start-hint" role="status" data-testid="trade-start-hint">{tradeStartHint}</p>
          )}
        </div>
      )}
      
      {/* Quick date range selectors */}
      <div className="date-shortcuts">
        <button
          type="button"
          onClick={() => {
            const end = exchangeTodayLocalDate(zone);
            const start = new Date(end);
            start.setMonth(end.getMonth() - 1);
            onStartDateChange(start);
            onEndDateChange(end);
          }}
          className="date-shortcut-btn"
        >
          Last Month
        </button>
        
        <button
          type="button"
          onClick={() => {
            const end = exchangeTodayLocalDate(zone);
            const start = new Date(end);
            start.setMonth(end.getMonth() - 3);
            onStartDateChange(start);
            onEndDateChange(end);
          }}
          className="date-shortcut-btn"
        >
          Last 3 Months
        </button>
        
        <button
          type="button"
          onClick={() => {
            const end = exchangeTodayLocalDate(zone);
            const start = new Date(end);
            start.setFullYear(end.getFullYear() - 1);
            onStartDateChange(start);
            onEndDateChange(end);
          }}
          className="date-shortcut-btn"
        >
          Last Year
        </button>
        
        <button
          type="button"
          onClick={() => {
            const end = exchangeTodayLocalDate(zone);
            const start = new Date(end);
            start.setFullYear(end.getFullYear() - 3);
            onStartDateChange(start);
            onEndDateChange(end);
          }}
          className="date-shortcut-btn"
        >
          Last 3 Years
        </button>
      </div>
    </div>
  );
};

export default DateRangePicker;