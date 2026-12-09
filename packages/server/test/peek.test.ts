import { describe, expect, test } from 'vitest';
import { createMatch, loadGameData, type LaneBatch, type LaneEvent, type MatchState } from '@dorandi/logic';
import { spawnEnemyForTest } from '@dorandi/logic/testing';
import { peekBatches, peekReturnReason } from '../src/core/peek';

const data = loadGameData('stage2');
const normalId = data.enemies.find(e => !e.boss && !e.shared && !e.event)!.id;

function matchWith(enemies: number): MatchState {
  const m = createMatch(data, 1, [1, 2, 3]);
  for (let i = 0; i < enemies; i++) spawnEnemyForTest(m.lanes[1]!, normalId, 0);
  return m;
}

describe('peekReturnReason', () => {
  test('own danger, own boss, yeoksin on own lane or split, watched lane fallen; null otherwise', () => {
    const danger = data.coop!.danger;
    const m = matchWith(danger - 1);
    expect(peekReturnReason(m, 1, 2, [])).toBe(null);
    expect(peekReturnReason(matchWith(danger), 1, 2, [])).toBe('danger');
    expect(peekReturnReason(m, 1, 2, [{ type: 'bossSpawn', seat: 1, round: 10, enemyId: 5 }])).toBe('boss');
    expect(peekReturnReason(m, 1, 2, [{ type: 'bossSpawn', seat: 2, round: 10, enemyId: 5 }])).toBe(null);
    expect(peekReturnReason(m, 1, 2, [{ type: 'yeoksinEnter', stage: 1, seat: 1, from: 3, enterTick: 0, hp: 1, maxHp: 1 }])).toBe('yeoksin');
    expect(peekReturnReason(m, 1, 2, [{ type: 'yeoksinEnter', stage: 1, seat: 2, from: 3, enterTick: 0, hp: 1, maxHp: 1 }])).toBe(null);
    expect(peekReturnReason(m, 1, 2, [{ type: 'yeoksinSplit', stage: 3, seats: [1, 2, 3] }])).toBe('yeoksin');
    expect(peekReturnReason(m, 1, 2, [{ type: 'yeoksinSplit', stage: 3, seats: [2, 3] }])).toBe(null);
    m.seats[2]!.alive = false;
    expect(peekReturnReason(m, 1, 2, [])).toBe('fallen');
  });

  test('the first reason in table order wins (danger > boss > yeoksin > fallen)', () => {
    const m = matchWith(data.coop!.danger);
    m.seats[2]!.alive = false;
    const boss = { type: 'bossSpawn', seat: 1, round: 10, enemyId: 5 } as const;
    const yeoksin = { type: 'yeoksinEnter', stage: 1, seat: 1, from: 3, enterTick: 0, hp: 1, maxHp: 1 } as const;
    expect(peekReturnReason(m, 1, 2, [boss, yeoksin])).toBe('danger');
    const calm = matchWith(0);
    calm.seats[2]!.alive = false;
    expect(peekReturnReason(calm, 1, 2, [yeoksin, boss])).toBe('boss');
    expect(peekReturnReason(calm, 1, 2, [yeoksin])).toBe('yeoksin');
  });
});

describe('peekBatches', () => {
  const note = (coins: number) => ({ t: 'note', ev: { type: 'hunt', enemy: 'x', level: 1, outcome: 'won', coins, buckwheat: 0 } }) as unknown as LaneEvent;

  test('watched events without notes, own notes merged by tick, ticks ascending', () => {
    const watched: LaneBatch[] = [{ tick: 4, events: [{ t: 'kill', id: 1 }, note(1)] }, { tick: 5, events: [] }];
    const own: LaneBatch[] = [{ tick: 4, events: [{ t: 'kill', id: 9 }, note(2)] }, { tick: 5, events: [note(3)] }];
    const watchedBefore = JSON.stringify(watched);
    const ownBefore = JSON.stringify(own);
    expect(peekBatches(watched, own)).toEqual([
      { tick: 4, events: [{ t: 'kill', id: 1 }, note(2)] },
      { tick: 5, events: [note(3)] },
    ]);
    expect(peekBatches([{ tick: 6, events: [] }], [{ tick: 5, events: [note(4)] }]).map(b => b.tick)).toEqual([5, 6]);
    expect(JSON.stringify(watched)).toBe(watchedBefore);
    expect(JSON.stringify(own)).toBe(ownBefore);
  });
});
