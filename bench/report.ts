import { readFileSync } from 'node:fs';

import type { Comparison } from './compare.ts';

/** A scenario that is more than this much slower is flagged. */
export const REGRESSION_THRESHOLD = 0.2;

const comparisons = process.argv
  .slice(2)
  .map(file => JSON.parse(readFileSync(file, 'utf8')) as Comparison)
  .sort((a, b) => parseInt(a.node.slice(1)) - parseInt(b.node.slice(1)));

if (comparisons.length === 0) {
  console.error('Usage: node bench/report.ts <compare-*.json>...');
  process.exit(1);
}

const baseLabel = comparisons[0]!.baseLabel ?? 'base';
const headLabel = comparisons[0]!.headLabel ?? 'PR';
const majors = comparisons.map(c => `Node ${parseInt(c.node.slice(1))}`);
const names = [
  ...new Set(comparisons.flatMap(c => c.results.map(r => r.name))),
];
const find = (c: Comparison, name: string) =>
  c.results.find(r => r.name === name);
const ops = (hz: number) => Math.round(hz).toLocaleString('en-US');
const percent = (delta: number) => {
  const flag =
    delta < -REGRESSION_THRESHOLD
      ? ' ⚠️'
      : delta > REGRESSION_THRESHOLD
        ? ' 🚀'
        : '';
  return `${delta > 0 ? '+' : ''}${(delta * 100).toFixed(1)}%${flag}`;
};

const lines = [
  `## Benchmark: ${baseLabel} vs. ${headLabel === 'PR' ? 'this PR' : headLabel}`,
  '',
  `Throughput in **operations per second** (higher is better). **Change** is ${headLabel} vs. ${baseLabel}: **positive = faster, negative = slower**. ⚠️ = more than ${REGRESSION_THRESHOLD * 100}% slower, 🚀 = more than ${REGRESSION_THRESHOLD * 100}% faster.`,
  '',
  `| Scenario | ${majors.map(m => `${m} ${baseLabel} (ops/s) | ${m} ${headLabel} (ops/s) | ${m} change`).join(' | ')} |`,
  `| --- | ${majors.map(() => '---: | ---: | ---:').join(' | ')} |`,
];
for (const name of names) {
  const cells = comparisons.map(c => {
    const r = find(c, name);
    return r
      ? `${ops(r.base)} | ${ops(r.head)} | ${percent(r.delta)}`
      : '- | - | -';
  });
  lines.push(`| \`${name}\` | ${cells.join(' | ')} |`);
}

const all = comparisons.flatMap(c => c.results);
const regressions = all.filter(r => r.delta < -REGRESSION_THRESHOLD);
lines.push(
  '',
  regressions.length
    ? `⚠️ ${regressions.length} of ${all.length} comparison(s) are more than ${REGRESSION_THRESHOLD * 100}% slower than ${baseLabel} (marked ⚠️ above).`
    : `No scenario is more than ${REGRESSION_THRESHOLD * 100}% slower than ${baseLabel}.`,
  '',
  `<sub>One operation = a full pipeline of 10,000 chunks (median of ${comparisons[0]!.rounds} interleaved rounds per side, built \`lib/\`). Runs: ${comparisons.map(c => c.node).join(', ')}. Shared CI runners are noisy: treat small deltas as noise and rerun to confirm.</sub>`,
);
console.log(lines.join('\n'));
