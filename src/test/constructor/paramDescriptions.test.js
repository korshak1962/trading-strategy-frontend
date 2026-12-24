// Tooltips of the strategy parameters and of the chart series: every parameter has a real text, an
// unknown name has none (no placeholder), a channel bound names its metric.
import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CHANNEL_METRICS } from '../../api/constructedApi';
import { BRICK_TEXTS, CHANNEL_METRIC_TEXTS, LEVEL_OUTPUT_TEXTS, POSITION_TEXTS } from '../../api/editorTexts';
import InfoTooltip from '../../components/common/InfoTooltip';
import StrategyConfig from '../../components/StrategyConfig';
import { THRESHOLD_FIELDS, parseThresholdName } from '../../components/strategyConstructor/constructedFormat';
import { getIndicatorDescription, getIndicatorTooltip } from '../../utils/indicatorDescriptions';
import { getParamDescription } from '../../utils/paramDescriptions';

const KEY = 'Constructed:63@4';
const FIXED = /Fixed at the rule's value unless you set a range\.$/;

// The parameters the backend lists for its class strategies (GET /api/strategy/available-strategies)
const CLASS_PARAMS = {
  CausalChannelBreakoutStrategy: ['MinBars', 'CoveragePct', 'MinWidthPct', 'MinAnnualYieldPct', 'MaxAnnualYieldPct', 'WarmupBars'],
  ChannelQuartileStrategy: ['BuyOffsetPct', 'SellOffsetPct', 'StopPct', 'MinFrontierBars', 'SmaLength', 'N', 'ParentDirectionReq',
    'GrandparentDirectionReq', 'StopRatchet', 'CoveragePct', 'MinBars', 'MinWidthPct', 'MinAnnualYieldPct', 'MaxAnnualYieldPct', 'WarmupBars'],
  DropFromPeakStrategy: ['LookbackPeriod', 'DropPercent'],
  MeanReversionStrategy: ['rsiBuy', 'lookback', 'zEntry', 'zExit', 'rsiLength', 'rsiSell', 'volumeFactor'],
  SimpleStoplossStrategy: ['StopLossPercent'],
};

describe('parameter tooltips', () => {
  it.each(THRESHOLD_FIELDS)('constructed threshold %s has a text', (field) => {
    const name = `R1.C2.${field}`;
    expect(parseThresholdName(name)?.field).toBe(field);
    const text = getParamDescription(KEY, name);
    expect(text.length).toBeGreaterThan(80);
    expect(text).toMatch(FIXED);
  });

  it.each(Object.entries(CLASS_PARAMS))('%s: every parameter has its own text', (strategy, params) => {
    const texts = params.map((p) => getParamDescription(strategy, p));
    texts.forEach((t, i) => expect(t?.length, params[i]).toBeGreaterThan(40));
    expect(new Set(texts).size).toBe(params.length);
  });

  it.each(CHANNEL_METRICS.map((m) => m.name))('channel bound of %s: what the metric is, then the bound', (metric) => {
    const metrics = { 'R1.C1': metric };
    const min = getParamDescription(KEY, 'R1.C1.min', null, metrics);
    const max = getParamDescription(KEY, 'R1.C1.max', null, metrics);
    [min, max].forEach((t) => {
      expect(t).toContain(CHANNEL_METRIC_TEXTS[metric].label);
      expect(t).toContain(CHANNEL_METRIC_TEXTS[metric].tooltip);
      expect(t).toMatch(FIXED);
    });
    expect(min).toMatch(/lower bound: .* at least/);
    expect(max).toMatch(/upper bound: .* at most/);
  });

  it('a bound without its metric (not loaded, another condition) gets the generic channel text', () => {
    const generic = getParamDescription(KEY, 'R1.C1.min');
    expect(generic).toMatch(/^Bound of a channel condition/);
    expect(getParamDescription(KEY, 'R1.C1.min', null, { 'R1.C2': 'WIDTH' })).toBe(generic);
  });

  it('an unknown parameter has no text, and then no info icon', () => {
    expect(getParamDescription('ChannelQuartileStrategy', 'Nope')).toBeNull();
    expect(getParamDescription(KEY, 'R1.C1.nope')).toBeNull();
    expect(renderToStaticMarkup(createElement(InfoTooltip, { text: null }))).toBe('');
    const html = (params) => renderToStaticMarkup(createElement(StrategyConfig, {
      selectedStrategies: { ChannelQuartileStrategy: params }, availableStrategies: [], mode: 'backtest',
      onUpdateParam: () => {}, onRemoveStrategy: () => {},
    }));
    expect(html({ Nope: { value: 1 } })).toContain('Nope');
    expect(html({ Nope: { value: 1 } })).not.toContain('param-info-icon');
    expect(html({ StopPct: { value: 0.1 } })).toContain('param-info-icon');
  });

  it.each(['left.n', 'right.n'])('%s: the length of any indicator, no range of one of them', (field) => {
    const text = getParamDescription(KEY, `R1.C1.${field}`);
    expect(text).toMatch(/^Length of the indicator on the (left|right) side/);
    expect(text).not.toMatch(/SMA|\d+\.\.\d+/);
  });
});

describe('chart series tooltips', () => {
  it('the PnL series texts name no internal class', () => {
    ['long PnL', 'current PnL'].forEach((name) => {
      expect(getIndicatorDescription(name)).toMatch(/umulative realized PnL/);
      expect(getIndicatorDescription(name)).not.toMatch(/Impl|Service/);
    });
  });

  it('an unknown series keeps its name and place, nothing else', () => {
    expect(getIndicatorTooltip({ name: 'Foo', kind: 'price' })).toBe('Foo (drawn on the price axis, over the candles)');
  });

  it('rule lines of a constructed strategy are described from the editor texts', () => {
    const t = getIndicatorTooltip({ name: 'R2 AT_ENTRY(DAY LOWEST(10)[-1])', kind: 'price', label: 'R2 lowest low at entry' });
    expect(t).toMatch(/^R2 lowest low at entry\nR2 AT_ENTRY\(DAY LOWEST\(10\)\[-1\]\) \(drawn on the price axis/);
    expect(t).toMatch(/rule R2 of the constructed strategy compares\. Value at entry: X on your long's entry bar/);
    expect(getIndicatorDescription('R3 AT_LAST(SETUP_STOP, CONFIRMED_ANY)')).toMatch(/Event: Breakout confirmed \(any way\)\.$/);
    expect(getIndicatorDescription('R1 LEVEL SUPPORT_LINE[-1] #2')).toContain('Support line: The highest qualifying zone');
    expect(getIndicatorDescription('R4 STICKY_SINCE_ENTRY')).toContain('Sticky support since entry');
    [...Object.keys(BRICK_TEXTS), ...Object.keys(POSITION_TEXTS)].forEach((k) => {
      expect(getIndicatorDescription(`R1 ${k}(close, lag 1)`), k).toContain((BRICK_TEXTS[k] || POSITION_TEXTS[k]).label);
    });
    Object.keys(LEVEL_OUTPUT_TEXTS).forEach((k) => {
      expect(getIndicatorDescription(`R1 LEVEL ${k}`), k).toContain(LEVEL_OUTPUT_TEXTS[k].label);
    });
  });
});

it('no source file carries a "no description" placeholder', () => {
  const src = new URL('../../', import.meta.url);
  const files = readdirSync(src, { recursive: true }).map(String)
    .filter((f) => /\.(js|jsx)$/.test(f) && !/^test[\\/]/.test(f));
  expect(files.length).toBeGreaterThan(50);
  const bad = files.filter((f) => /no description/i.test(readFileSync(new URL(f.replace(/\\/g, '/'), src), 'utf8')));
  expect(bad).toEqual([]);
});
