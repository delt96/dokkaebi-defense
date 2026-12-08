import {
  createMatch, gateDeadlineTick, laneSeed, stepMatch, type Difficulty, type GameData, type TeamOutcome,
} from '@dorandi/logic';
import { EconDriver } from './econDriver';
import { configData, econPolicy, makeBot, STANDARD_CONFIGS } from './econRun';

const MAX_TICKS = 400_000;
const TICKS_PER_SECOND = 20;

/** One 역신 stage of a run. `hpAtGate`: its shared hp when its deadline tick passed with it alive (null if killed or never reached). */
export interface YeoksinStageRow {
  stage: number; maxHp: number | null; spawnTick: number | null; splitTick: number | null; killTick: number | null; hpAtGate: number | null;
}
export interface YeoksinRunResult {
  seed: number; players: number; difficulty: Difficulty; outcome: TeamOutcome | 'timeout'; endRound: number;
  stages: YeoksinStageRow[]; eliminatedRounds: number[];
}

/**
 * Plays one stage 3 match on seats 1..players with the gate and eliminations on, every seat on the `config` bots
 * (a STANDARD_CONFIGS name), and records each 역신's spawn, split, kill and hp at its gate.
 */
export function yeoksinRun(data: GameData, seed: number, players: number, difficulty: Difficulty, config = 'target-full'): YeoksinRunResult {
  const c = STANDARD_CONFIGS.find(x => x.name === config);
  if (!c) throw new Error(`unknown config ${config}`);
  const seats = Array.from({ length: players }, (_, i) => i + 1);
  const match = createMatch(configData(data, c, seed), seed, seats, { difficulty });
  const policy = econPolicy(c);
  const driver = new EconDriver(match, seats.map(s => makeBot(c.bot, laneSeed(seed, s), policy)), c.gamble);
  const defs = match.data.coop?.yeoksin ?? [];
  const stages: YeoksinStageRow[] = defs.map(y => ({ stage: y.stage, maxHp: null, spawnTick: null, splitTick: null, killTick: null, hpAtGate: null }));
  const gates = new Map(defs.map(y => [gateDeadlineTick(match.data, y.stage), y.stage]));
  const eliminatedRounds: number[] = [];
  while (match.result === null && match.tick < MAX_TICKS) {
    const r = stepMatch(match, driver.inputs());
    for (const e of r.events) {
      const row = 'stage' in e ? stages[e.stage - 1] : undefined;
      if (e.type === 'yeoksinSpawn') { row!.spawnTick = r.tick; row!.maxHp = e.maxHp; }
      else if (e.type === 'yeoksinSplit') row!.splitTick = r.tick;
      else if (e.type === 'yeoksinKilled') row!.killTick = r.tick;
      else if (e.type === 'eliminated') eliminatedRounds.push(e.round);
    }
    const gate = gates.get(r.tick);
    if (gate !== undefined && match.yeoksin?.stage === gate) stages[gate - 1]!.hpAtGate = match.yeoksin.enemy.hp;
  }
  return {
    seed, players, difficulty, outcome: match.result?.outcome ?? 'timeout', endRound: match.result?.round ?? match.round,
    stages, eliminatedRounds,
  };
}

const mean = (xs: number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);
const sec = (x: number | null) => (x === null ? '-' : x.toFixed(1));
const pct = (x: number | null) => (x === null ? '-' : `${Math.round(x * 100)}%`);

/** Markdown: pass rate, kill time, hp left at a missed gate and split time per player count and stage, then team outcomes. */
export function yeoksinTable(results: YeoksinRunResult[]): string {
  const counts = [...new Set(results.map(r => r.players))].sort((a, b) => a - b);
  const lines = [
    '| 인원 | 역신 | 도달 | 격파 | 통과율 | 등장→격파 초 | 실패 때 남은 체력 | 분신 초 |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const n of counts) {
    const runs = results.filter(r => r.players === n);
    const stageNumbers = [...new Set(runs.flatMap(r => r.stages.map(s => s.stage)))].sort((a, b) => a - b);
    for (const stage of stageNumbers) {
      const rows = runs.map(r => r.stages.find(s => s.stage === stage)).filter(s => s?.spawnTick != null) as YeoksinStageRow[];
      const kills = rows.filter(s => s.killTick !== null);
      const misses = rows.filter(s => s.hpAtGate !== null && s.maxHp);
      const killSec = mean(kills.map(s => (s.killTick! - s.spawnTick!) / TICKS_PER_SECOND));
      const left = mean(misses.map(s => s.hpAtGate! / s.maxHp!));
      const split = mean(kills.filter(s => s.splitTick !== null).map(s => (s.killTick! - s.splitTick!) / TICKS_PER_SECOND));
      lines.push(`| ${n} | ${stage} | ${rows.length} | ${kills.length} | ${pct(rows.length ? kills.length / rows.length : null)} | ${sec(killSec)} | ${pct(left)} | ${sec(split)} |`);
    }
  }
  lines.push('', '| 인원 | 판 | 클리어 | 전멸 | 관문 실패 | 시간 초과 | 평균 탈락 라운드 |', '|---|---|---|---|---|---|---|');
  for (const n of counts) {
    const runs = results.filter(r => r.players === n);
    const share = (o: string) => pct(runs.filter(r => r.outcome === o).length / runs.length);
    const out = mean(runs.flatMap(r => r.eliminatedRounds));
    lines.push(`| ${n} | ${runs.length} | ${share('clear')} | ${share('wipe')} | ${share('gate')} | ${share('timeout')} | ${sec(out)} |`);
  }
  return lines.join('\n');
}
