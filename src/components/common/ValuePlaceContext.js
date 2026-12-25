// src/components/common/ValuePlaceContext.js
//
// Where the edited value stands: null (a side of a condition), POSITION (inside a value of the open long) or EVENT
// (a value remembered since an event; the event itself is null). The timeframes a value may take depend on it (utils/whereCanRun.js).
import { createContext } from 'react';

export const ValuePlaceContext = createContext(null);
