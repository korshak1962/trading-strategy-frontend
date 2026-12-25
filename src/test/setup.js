// The app opens when the server has named the timeframes (TimeframesGate), so every test starts with its answer.
import { setTimeframes } from '../api/timeframes';
import timeframes from './fixtures/timeframes/timeframes.json';

setTimeframes(timeframes);
