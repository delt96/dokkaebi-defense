// Stage 3 역신 pass rates per player count, gate and eliminations on:
//   npm run yeoksin -w @dorandi/sim -- --seeds 30 --difficulty hell --players 1,2,3,4,5,6
import { loadGameData, type Difficulty } from '@dorandi/logic';
import { yeoksinRun, yeoksinTable, type YeoksinRunResult } from '../src/stage3/yeoksinRun';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const seeds = Number(arg('seeds', '30'));
const difficulty = arg('difficulty', 'hell') as Difficulty;
const players = arg('players', '1,2,3,4,5,6').split(',').map(Number);
const config = arg('config', 'target-full');
const data = structuredClone(loadGameData('stage3'));
// try other 역신 numbers without editing the data: --hp-per-extra 0.15 --split-at 0.5
if (arg('hp-per-extra', '')) data.coop!.hpPerExtraPlayer = Number(arg('hp-per-extra', ''));
if (arg('split-at', '')) data.coop!.splitAt = Number(arg('split-at', ''));
const started = Date.now();
const results: YeoksinRunResult[] = [];
for (const n of players) {
  for (let seed = 1; seed <= seeds; seed++) results.push(yeoksinRun(data, seed, n, difficulty, config));
  console.error(`${n}p done (${Math.round((Date.now() - started) / 1000)} s)`);
}
console.log(`stage 3 · ${difficulty} · ${config} · seeds 1..${seeds} · splitAt ${data.coop?.splitAt ?? 'none'}\n`);
console.log(yeoksinTable(results));
console.log(`\n${Math.round((Date.now() - started) / 1000)} s`);
