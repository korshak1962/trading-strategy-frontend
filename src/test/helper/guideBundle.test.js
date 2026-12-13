// The guide bundle for the assistant service (vite-plugins/guideBundle.js; screener
// logs/agents/architect_assistant_service_v1.md, section 3.1): names, order-independence, hash,
// and the shape the assistant's HttpBundleGuideSource parses.
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BUNDLE_PATH, buildGuideBundle, etagMatches, readGuideFiles,
} from '../../../vite-plugins/guideBundle.js';

const f = (name, text) => ({ name, bytes: Buffer.from(text, 'utf8') });

describe('buildGuideBundle', () => {
  it('has schema 1, files sorted by name with their raw text', () => {
    const b = buildGuideBundle([f('backtest.md', '# B\r\n'), f('README.md', '# R\n'), f('glossary.md', 'é ü — ok')]);
    expect(b.schema).toBe(1);
    expect(b.files.map((x) => x.name)).toEqual(['README.md', 'backtest.md', 'glossary.md']);
    // raw: no line-end or any other normalisation
    expect(b.files[1].text).toBe('# B\r\n');
    expect(b.files[2].text).toBe('é ü — ok');
    expect(Object.keys(b).sort()).toEqual(['bundleHash', 'files', 'schema']);
  });

  it('is independent of the input order', () => {
    const a = buildGuideBundle([f('a.md', '1'), f('b.md', '2'), f('c.md', '3')]);
    const b = buildGuideBundle([f('c.md', '3'), f('a.md', '1'), f('b.md', '2')]);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('bundleHash is sha256/12 of name NUL bytes NUL in name order', () => {
    const b = buildGuideBundle([f('b.md', 'two'), f('a.md', 'one')]);
    const want = createHash('sha256').update('a.md\0one\0b.md\0two\0').digest('hex').slice(0, 12);
    expect(b.bundleHash).toBe(want);
    expect(b.bundleHash).toMatch(/^[0-9a-f]{12}$/);
  });

  it('bundleHash changes on an edit, a line end, a rename, an added file', () => {
    const base = buildGuideBundle([f('a.md', 'x\n')]).bundleHash;
    expect(buildGuideBundle([f('a.md', 'y\n')]).bundleHash).not.toBe(base);
    expect(buildGuideBundle([f('a.md', 'x\r\n')]).bundleHash).not.toBe(base);
    expect(buildGuideBundle([f('b.md', 'x\n')]).bundleHash).not.toBe(base);
    expect(buildGuideBundle([f('a.md', 'x\n'), f('b.md', '')]).bundleHash).not.toBe(base);
    // the boundary between name and text counts: 'ab.md'+'c' is not 'a'+'b.mdc'
    expect(buildGuideBundle([f('a.md', 'b.md')]).bundleHash)
      .not.toBe(buildGuideBundle([f('ab.md', '')]).bundleHash);
  });

  it('rejects a name the assistant would reject, and duplicates', () => {
    expect(() => buildGuideBundle([f('my guide.md', 'x')])).toThrow(/bad file name/);
    expect(() => buildGuideBundle([f('../x.md', 'x')])).toThrow(/bad file name/);
    expect(() => buildGuideBundle([f('a.md', 'x'), f('a.md', 'y')])).toThrow(/duplicate/);
  });
});

describe('readGuideFiles', () => {
  let dir;
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

  it('reads only the *.md files directly in the directory, as raw bytes', () => {
    dir = mkdtempSync(join(tmpdir(), 'guide-bundle-'));
    writeFileSync(join(dir, 'a.md'), Buffer.from('# A\r\n', 'utf8'));
    writeFileSync(join(dir, 'notes.txt'), 'no');
    mkdirSync(join(dir, 'sub.md'));
    mkdirSync(join(dir, 'nested'));
    writeFileSync(join(dir, 'nested', 'n.md'), 'no');
    const files = readGuideFiles(dir);
    expect(files.map((x) => x.name)).toEqual(['a.md']);
    expect(files[0].bytes.toString('utf8')).toBe('# A\r\n');
  });

  it('the real guide builds into a valid bundle', () => {
    const b = buildGuideBundle(readGuideFiles(join(process.cwd(), 'docs/user-guide')));
    expect(b.files.length).toBeGreaterThan(0);
    expect(b.files.map((x) => x.name)).toContain('README.md');
  });
});

describe('etagMatches', () => {
  it('matches the exact, weak, listed and * forms only', () => {
    expect(etagMatches('"abc"', '"abc"')).toBe(true);
    expect(etagMatches('W/"abc"', '"abc"')).toBe(true);
    expect(etagMatches('"x", "abc"', '"abc"')).toBe(true);
    expect(etagMatches('*', '"abc"')).toBe(true);
    expect(etagMatches('"abd"', '"abc"')).toBe(false);
    expect(etagMatches(undefined, '"abc"')).toBe(false);
  });

  it('the bundle path', () => {
    expect(BUNDLE_PATH).toBe('/guide-bundle.json');
  });
});
