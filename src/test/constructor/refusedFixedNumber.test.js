// Optimize: a refused own number that is a fixed threshold is visible - its closed list opens by itself.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it } from 'vitest';
import fixture from '../fixtures/timeframes/timeframes.json';
import { setTimeframes } from '../../api/timeframes';
import StrategyConfig from '../../components/StrategyConfig';

const KEY = 'Constructed:7@1';
const fixed = (value) => ({ value, min: value, max: value, step: 1 });
const PARAMS = {
  'channelMinWidth.pct': { value: 5, min: 1, max: 9, step: 1 },
  'channelMinWidth.hour.pct': fixed(150),
};
const html = (refused, mode = 'optimize', params = PARAMS) => renderToStaticMarkup(createElement(StrategyConfig, {
  selectedStrategies: { [KEY]: params }, onRemoveStrategy: () => {}, onUpdateParam: () => {}, onReplaceParams: () => {},
  mode, timeFrame: 'HOUR', ticker: 'SPY', refused,
}));
const refusal = (paramName) => ({ strategyName: KEY, paramName, text: 'REFUSED BY THE SERVER' });

beforeEach(() => setTimeframes(fixture));

it('no refusal: the list is closed', () => {
  const h = html(null);
  expect(h).toContain('data-testid="fixed-thresholds-toggle"');
  expect(h).not.toContain('data-testid="fixed-thresholds-list"');
});

it('a refused fixed number opens the list and shows the message at the field', () => {
  const h = html(refusal('channelMinWidth.hour.pct'));
  const list = h.slice(h.indexOf('data-testid="fixed-thresholds-list"'));
  expect(h).toContain('data-testid="fixed-thresholds-list"');
  expect(list).toContain('data-testid="cmw-param-error"');
  expect(h).toContain('aria-expanded="true"');
});

it('a refused number outside the list does not open it', () => {
  const h = html(refusal('channelMinWidth.pct'));
  expect(h).toContain('REFUSED BY THE SERVER');
  expect(h).not.toContain('data-testid="fixed-thresholds-list"');
});

it('Backtest shows the message as before', () => {
  expect(html(refusal('channelMinWidth.hour.pct'), 'backtest')).toContain('data-testid="cmw-param-error"');
});
