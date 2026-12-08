import { loadGameData } from '@dorandi/logic';
import { expect, test } from 'vitest';
import { yeoksinRun, yeoksinTable, type YeoksinRunResult } from '../src/stage3/yeoksinRun';

const stageRow = (stage: number, killed: boolean) => ({
  stage, maxHp: 1000, spawnTick: 100, splitTick: killed ? 200 : null, killTick: killed ? 300 : null, hpAtGate: killed ? null : 250,
});
const fakeResult = (players: number): YeoksinRunResult => ({
  seed: 1, players, difficulty: 'hell', outcome: 'gate', endRound: 39,
  stages: [1, 2, 3, 4, 5].map(s => stageRow(s, s < 3)), eliminatedRounds: [30],
});

test('one 2-player hell run on the shipped data reports every stage and a split tick for each kill', () => {
  const r = yeoksinRun(loadGameData('stage3'), 1, 2, 'hell');
  expect(r.players).toBe(2);
  expect(r.stages.map(s => s.stage)).toEqual([1, 2, 3, 4, 5]);
  const killed = r.stages.filter(s => s.killTick !== null);
  expect(killed.length).toBeGreaterThan(0);
  for (const s of killed) expect(s.splitTick).not.toBeNull();
}, 120_000);

test('without splitAt no stage has a split tick', () => {
  const d3 = structuredClone(loadGameData('stage3'));
  delete d3.coop!.splitAt;
  const r = yeoksinRun(d3, 1, 1, 'hell');
  expect(r.stages.every(s => s.splitTick === null)).toBe(true);
}, 120_000);

test('the table has a row per player count and stage, with pass counts and split seconds', () => {
  const t = yeoksinTable([fakeResult(1), fakeResult(2)]);
  expect(t).toContain('| 2 | 5 | 1 | 0 |');
  // stage 1 killed: 10 s from spawn to kill, 5 s split
  expect(t).toContain('| 1 | 1 | 1 | 1 | 100% | 10.0 | - | 5.0 |');
  // stage 3 missed with 25% hp left at the gate
  expect(t).toContain('| 1 | 3 | 1 | 0 | 0% | - | 25% | - |');
});
