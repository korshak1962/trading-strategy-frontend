// No new list of timeframes outside api/timeframes.js. Every timeframe code in the code of src/ (comments and
// tests left out) is counted per file against pins/timeframe_literals.txt: `file | count | reason | until`.
// More than pinned fails: take the fact from api/timeframes.js. Fewer fails too: lower the pin, so it only shrinks.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../..');
const PINS = path.resolve(HERE, '../pins/timeframe_literals.txt');
const CODE = /\b(?:MIN5|HOUR4?|DAY|WEEK|MONTH)\b/g;

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return p === path.join(SRC, 'test') ? [] : files(p);
  return /\.jsx?$/.test(e.name) && !/\.test\.js$/.test(e.name) ? [p] : [];
});

const withoutComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

it('timeframe codes in the code only where they are pinned', () => {
  const pins = new Map(fs.readFileSync(PINS, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
    const [file, count, reason, until] = l.split('|').map((x) => x.trim());
    expect(reason && until, `${file}: a reason and "until"`).toBeTruthy();
    return [file, Number(count)];
  }));
  const found = new Map(files(SRC).map((p) => [path.relative(SRC, p).replaceAll('\\', '/'),
    (withoutComments(fs.readFileSync(p, 'utf8')).match(CODE) || []).length]).filter(([, n]) => n > 0));
  const wrong = [...new Set([...pins.keys(), ...found.keys()])].filter((f) => (pins.get(f) || 0) !== (found.get(f) || 0))
    .map((f) => `${f} | found ${found.get(f) || 0}, pinned ${pins.get(f) || 0}`);
  expect(wrong).toEqual([]);
});
