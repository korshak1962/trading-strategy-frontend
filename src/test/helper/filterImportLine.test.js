// Helper access P1 S3: the draft card's filterImport line (linked / link refused → copied, skipped, converted).
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FilterImportLine } from '../../components/helper/HelperBlocks';

const html = (fi, filterName = null) => renderToStaticMarkup(createElement(FilterImportLine, { fi, filterName }));

describe('FilterImportLine', () => {
  it('nothing without filterImport', () => {
    expect(html(null)).toBe('');
  });

  it('LINK: linked, follows the saved version', () => {
    expect(html({ requestedMode: 'LINK', mode: 'LINK' }, 'F2'))
      .toContain('Buy rule linked to the filter «F2»: it follows the saved filter version.');
  });

  it('LINK refused → COPY: the reason, the left-out and converted conditions', () => {
    const out = html({
      requestedMode: 'LINK', mode: 'COPY', refusedReason: 'the filter has a yield limit',
      skipped: [{ condition: 'upper-line touches ≥ 2', reason: 'touch counts are not available in strategies' }],
      converted: [{ from: 'Min Annual Yield (%) 10', condition: 'channel slope ≥ 10 % per year' }],
    });
    expect(out).toContain('helper-card-warn');
    expect(out).toContain('Link refused: the filter has a yield limit. Buy rule copied from the filter.');
    expect(out).toContain('Left out: upper-line touches ≥ 2 (touch counts are not available in strategies)');
    expect(out).toContain('Converted: Min Annual Yield (%) 10 → channel slope ≥ 10 % per year');
  });

  it('COPY asked for: copied, no warning style', () => {
    const out = html({ requestedMode: 'COPY', mode: 'COPY' });
    expect(out).toContain('Buy rule copied from the filter.');
    expect(out).not.toContain('helper-card-warn');
  });
});
