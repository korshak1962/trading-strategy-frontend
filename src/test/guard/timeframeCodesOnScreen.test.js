// A timeframe on the screen is its label ("5 Min"), never its code ("MIN5"): timeframeLabel() of api/timeframes.js.
// Finds a bare timeframe value printed as JSX text, after a space in a template text, or in a joined list of words.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VALUE = String.raw`(?:[\w?]+\.)*(?:\w*[tT]ime[fF]rame|\w*Tf|tf)`;
const EMPTY = String.raw`(?:\s*(?:\|\||\?\?)\s*'[^']*')?`;
const RAW = [
  new RegExp(String.raw`(?<![=$\w(,:]|=> |: )\{${VALUE}${EMPTY}\}`), // <b>{x.timeframe}</b>
  new RegExp(String.raw`[\s(·]\$\{${VALUE}${EMPTY}\}`), // `${ticker} ${x.timeframe}`
  new RegExp(String.raw`\`\$\{${VALUE}${EMPTY}\}[\s,]`), // `${x.timeframe} channels`
  new RegExp(String.raw`[[,]\s*${VALUE}\s*[,\]][^;]*\.join\(' `), // [ticker, x.timeframe].join(' · ')
];
// The compact code form of a condition ("code: DAY close[0] > ..."), shown as such behind the ⓘ
const CODE_FORM = {
  'components/strategyConstructor/constructedFormat.js': 3,
  'components/universeScreener/conditionFormat.js': 2,
  'components/universeScreener/strategyConditionFormat.js': 1,
};

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return p === path.join(SRC, 'test') ? [] : files(p);
  return /\.jsx?$/.test(e.name) ? [p] : [];
});
const rawIn = (text) => text.split(/\r?\n/).map((l) => l.trim())
  .filter((l) => !/^(?:\/\/|\*|\/\*|\{\/\*)/.test(l) && RAW.some((r) => r.test(l)));

it('finds a raw code in the ways a screen prints one', () => {
  ['<b>{p.ticker}</b> · {p.timeFrame} · {p.bars} bars', '{tf}', '<td>{w.timeFrame}</td>', "<td>{t.sourceTf || '–'}</td>",
    '`Open ${p.ticker} ${p.timeframe}`', '`${c.tf} L${c.level}`', "{[job.ticker, job.timeFrame, x].filter(Boolean).join(' · ')}",
  ].forEach((l) => expect(rawIn(l), l).toHaveLength(1));
  ['<Row timeframe={tf} />', '`${ticker}|${tf}`', 'const f = ({ tf }) => 1;', '{timeframeLabel(tf)}',
    '`ce-${tf}`'].forEach((l) => expect(rawIn(l), l).toEqual([]));
});

it('no screen prints the code of a timeframe', () => {
  const wrong = files(SRC).flatMap((p) => {
    const file = path.relative(SRC, p).replaceAll('\\', '/');
    const found = rawIn(fs.readFileSync(p, 'utf8'));
    return found.length === (CODE_FORM[file] || 0) ? [] : found.map((l) => `${file}: ${l}`);
  });
  expect(wrong).toEqual([]);
});
