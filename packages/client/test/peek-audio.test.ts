import { beforeEach, describe, expect, test, vi } from 'vitest';
import { loadGameData } from '@dorandi/logic';

const played: string[] = [];
vi.mock('../src/audio/engine', () => ({
  gameAudio: { play: (s: string) => { played.push(s); }, musicMode: () => {} },
}));

import { bindBattleAudio } from '../src/audio/battle';
import type { Driver } from '../src/driver';

const data = loadGameData('stage3');
const boss = data.enemies.find(e => e.boss)!.id;

function driverFor(peeking: boolean, readOnly = peeking) {
  const listeners: ((events: unknown[], rejected: unknown[]) => void)[] = [];
  const driver = {
    state: { data, enemies: [], phase: 'round', round: 1 }, readOnly, peeking, laneEpoch: 0,
    onEvents: (cb: never) => { listeners.push(cb); },
  } as unknown as Driver;
  return {
    driver,
    emit: (events: unknown[], rejected: unknown[] = []) => listeners.forEach(cb => cb(events, rejected)),
  };
}

describe('battle audio while peeking', () => {
  beforeEach(() => { played.length = 0; });

  test.each([[false, 'kill'], [true, 'bossDown']])('peeking=%s: a tame note does not drop a boss id (kill sound %s)', (peeking, sound) => {
    const { driver, emit } = driverFor(peeking);
    bindBattleAudio(driver);
    emit([{ type: 'spawn', enemyId: 5, defId: boss }]);
    emit([{ type: 'tame', enemyId: 5 }]);
    played.length = 0;
    emit([{ type: 'kill', enemyId: 5 }]);
    expect(played).toEqual([sound]);
  });

  test.each([[false, false, true], [true, true, true], [false, true, false]])(
    'peeking=%s readOnly=%s: a refused own command rings the error -> %s',
    (peeking, readOnly, rings) => {
      const { driver, emit } = driverFor(peeking, readOnly);
      bindBattleAudio(driver);
      emit([], [{ command: { type: 'summon' }, reason: 'noToken' }]);
      expect(played.includes('error')).toBe(rings);
    },
  );

  test.each([
    [{ type: 'questReward', coins: 5, buckwheat: 0 }, ['reward']],
    [{ type: 'hunt', outcome: 'won' }, ['reward']],
    [{ type: 'attack', unitId: 1 }, []],
    [{ type: 'kill', enemyId: 3 }, []],
  ])('peeking: own note %j sounds %j, watched board events stay silent', (event, sounds) => {
    const { driver, emit } = driverFor(true);
    bindBattleAudio(driver);
    emit([event]);
    expect(played).toEqual(sounds);
  });
});
