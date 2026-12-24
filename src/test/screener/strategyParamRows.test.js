// "Parameter values" of a strategy condition: every value that acts in the run is listed (review fix L2).
import { describe, expect, it } from 'vitest';
import { strategyParamRows } from '../../components/universeScreener/strategyConditionFormat';
import { MIN_WIDTH_PARAM_TOOLTIP } from '../../components/strategyConstructor/channelMinWidth';

const PARAMS = [{ name: '$Gap', value: 2 }, { name: 'R1.C1.max', value: 0.3 }];

describe('strategyParamRows', () => {
  it('appends a stored width that is not a parameter of the version, with its label and tooltip', () => {
    const rows = strategyParamRows(PARAMS, { 'channelMinWidth.pct': 5, $Gap: 3 });
    expect(rows.map((r) => [r.name, r.value, r.def])).toEqual([['$Gap', 3, 2], ['R1.C1.max', 0.3, 0.3], ['channelMinWidth.pct', 5, null]]);
    expect(rows[2]).toMatchObject({ label: 'Min channel width, %', tooltip: MIN_WIDTH_PARAM_TOOLTIP });
    expect(rows[0]).toMatchObject({ label: '$Gap', tooltip: null });
  });

  it('adds nothing when every stored name is a parameter', () => {
    const params = [...PARAMS, { name: 'channelMinWidth.pct', value: 10 }];
    const rows = strategyParamRows(params, { 'channelMinWidth.pct': 5, $Gap: 3 });
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ value: 5, def: 10, label: 'Min channel width, %' });
  });

  it('shows an unknown name as it is, skips an empty value', () => {
    expect(strategyParamRows(PARAMS, { 'foo.bar': 1, gone: null }).slice(2))
      .toEqual([{ name: 'foo.bar', value: 1, def: null, label: 'foo.bar', tooltip: null }]);
  });

  it('lists the stored values while the version is not loaded; nothing at all is an empty list', () => {
    expect(strategyParamRows(undefined, { $Gap: 3 })).toMatchObject([{ name: '$Gap', value: 3, def: null }]);
    expect(strategyParamRows(null, null)).toEqual([]);
  });
});
