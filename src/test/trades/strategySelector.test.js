// The strategy list of the Backtest tab: it only adds, so it says what is selected and blocks a second choice.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import StrategySelector from '../../components/StrategySelector';

const mine = { name: 'Constructed:7@3', displayName: 'Mine', kind: 'CONSTRUCTED', constructedId: 7, version: 3, parameters: [] };
const availableStrategies = [{ name: 'MeanReversionStrategy', parameters: [] }, mine];
const html = (selected) => renderToStaticMarkup(createElement(StrategySelector, { availableStrategies, selected, onAddStrategy: () => {} }));
const option = (out, value) => out.match(new RegExp(`<option[^>]*value="${value}"[^>]*>[^<]*`))[0];

describe('StrategySelector', () => {
  it('nothing selected: "Add a strategy…", no line, every strategy can be picked', () => {
    const out = html([]);
    expect(out).toContain('Add a strategy…');
    expect(out).not.toMatch(/Selected:|disabled|✓/);
  });

  it('names the selected strategies as the list does, in their order', () => {
    const out = html(['Constructed:7@3', 'MeanReversionStrategy']);
    expect(out).toContain('Add another strategy…');
    expect(out).toContain('Selected: Mine · v3, MeanReversionStrategy');
  });

  it('a strategy already added has a ✓ and cannot be picked again', () => {
    const out = html(['Constructed:7@3']);
    expect(option(out, 'Constructed:7@3')).toMatch(/disabled.*✓ Mine · v3/);
    expect(option(out, 'MeanReversionStrategy')).not.toMatch(/disabled|✓/);
  });

  it('an older version the list no longer has is named; the current one can still be added', () => {
    const out = html(['Constructed:7@1']);
    expect(out).toContain('Selected: Mine · v1');
    expect(option(out, 'Constructed:7@3')).not.toMatch(/disabled|✓/);
  });
});
