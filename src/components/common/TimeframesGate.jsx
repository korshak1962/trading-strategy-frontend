// src/components/common/TimeframesGate.jsx
//
// The app opens when the server has named the timeframes: saved settings, links and every select need them, and the
// app keeps no list of its own. A server that is starting is asked again until it answers.
import { useEffect, useState } from 'react';
import { startTimeframes, timeframesKnown, useTimeframes } from '../../api/timeframes';

// A quick answer shows no text at all
const QUIET_MS = 600;

const TEXTS = Object.freeze({
  WAIT: 'Connecting to the server…',
  DOWN: 'The server does not answer yet. The app opens as soon as it does.',
  OLD: 'The server is older than this app: update and restart it. The app opens as soon as it answers.',
});

export default function TimeframesGate({ children }) {
  useTimeframes();
  const [problem, setProblem] = useState(null);
  const [slow, setSlow] = useState(false);
  const known = timeframesKnown();
  useEffect(() => {
    if (known) return undefined;
    const stop = startTimeframes({ onProblem: setProblem });
    const timer = setTimeout(() => setSlow(true), QUIET_MS);
    return () => { stop(); clearTimeout(timer); };
  }, [known]);
  if (known) return children;
  return (
    <div className="p-8 text-center text-sm text-gray-600" role="status" data-testid="timeframes-gate">
      {problem || slow ? TEXTS[problem || 'WAIT'] : null}
    </div>
  );
}
