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

function driverFor(peeking: boolean) {
  const listeners: ((events: unknown[], rejected: unknown[]) => void)[] = [];
  const driver = {
    state: { data, enemies: [], phase: 'round', round: 1 }, readOnly: peeking, peeking, laneEpoch: 0,
    onEvents: (cb: never) => { listeners.push(cb); },
  } as unknown as Driver;
  return { driver, emit: (events: unknown[]) => listeners.forEach(cb => cb(events, [])) };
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
});
