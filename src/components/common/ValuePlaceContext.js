// src/components/common/ValuePlaceContext.js
//
// Where the edited value stands: null (a side of a condition), POSITION (inside a value of the open long) or EVENT
// (inside Within / From the last event). The timeframes a value may take depend on it (utils/whereCanRun.js).
import { createContext } from 'react';

export const ValuePlaceContext = createContext(null);
