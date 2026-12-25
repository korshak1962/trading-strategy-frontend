// src/components/charts/WaitingTime.jsx
//
// "12 s": how long the chart has been waiting for a channel answer, and after a few seconds why.
import { useEffect, useState } from 'react';
import { SLOW_MS, waitingText } from '../../utils/barChannelQueue';

const SLOW_NOTE = 'Channels of short timeframes are calculated from the whole price history: this can take several minutes.';

const WaitingTime = ({ since }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ms = now - since;
  return (
    <>
      {ms >= 1000 && ` ${waitingText(ms)}`}
      {ms >= SLOW_MS && <span> {SLOW_NOTE}</span>}
    </>
  );
};

export default WaitingTime;
