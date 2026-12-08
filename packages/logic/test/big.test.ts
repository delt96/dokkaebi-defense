import { describe, expect, test } from 'vitest';
import {
  applyCommand, parseClientCommand, toWire, step, tameCheck, auraAttackPower, blockCells, blockCenter, coverOwners, createGame, footprint, inRange, slotDistance, freeBlocks, isFreeCell, laneOf, loadGameData,
  nearestBlock, ownerSlot, unitOrigin,
} from '../src/index';
import { forceRound, placeUnitForTest, withoutMarketLock } from '../src/testing';
import type { Command, Enemy, GameData, GameState } from '../src/types';

export const BIG_ID = 'test_big7';

export function dataWithBigUnit(): GameData {
  const base = loadGameData('stage3');
  const template = base.units[0]!;
  return { ...base, units: [...base.units, { ...template, id: BIG_ID, name: 'big7', grade: 7, hidden: true }] };
}

const lane = laneOf({ data: loadGameData('stage3') });

describe('2x2 footprint helpers', () => {
  test('blockCells and blockCenter', () => {
    expect(blockCells(lane, 8)).toEqual([8, 9, 14, 15]);
    expect(blockCells(lane, 5)).toBeNull();
    expect(blockCells(lane, 18)).toBeNull();
    expect(blockCenter(lane, 8)).toEqual({ x: 3, y: 2 });
  });
  test('coverageFrom a block centre', () => {
    const len = (r: number) => lane.coverageFrom(blockCenter(lane, 8), r).reduce((s, [a, b]) => s + (b - a), 0);
    expect(len(4.5)).toBeCloseTo(lane.perimeter, 9);
    expect(len(4.2)).toBeLessThan(lane.perimeter);
  });
  test('coverage(i, r) equals coverageFrom(cell, r)', () => {
    for (const r of [1.5, 2, 2.5, 3.5]) {
      for (let i = 0; i < lane.cells.length; i++) expect(lane.coverage(i, r)).toEqual(lane.coverageFrom(lane.cells[i]!, r));
    }
  });
  test('a grade 7 unit covers its block', () => {
    const s = createGame(dataWithBigUnit(), 1);
    placeUnitForTest(s, BIG_ID, 8);
    const owners = coverOwners(s);
    for (const c of [8, 9, 14, 15]) expect(owners[c]).toBe(8);
    expect(owners[0]).toBe(-1);
    expect(ownerSlot(s, 15)).toBe(8);
    expect(ownerSlot(s, 0)).toBe(0);
    expect(isFreeCell(s, 9)).toBe(false);
    expect(isFreeCell(s, 0)).toBe(true);
    expect(footprint(s, 8)).toEqual([8, 9, 14, 15]);
    expect(unitOrigin(s, 8)).toEqual({ x: 3, y: 2 });
    expect(freeBlocks(s).some(a => blockCells(lane, a)!.some(c => [8, 9, 14, 15].includes(c)))).toBe(false);
    expect(freeBlocks(s, new Set([8, 9, 14, 15]))).toContain(8);
  });
  test('nearestBlock', () => {
    expect(nearestBlock(lane, { x: 3.1, y: 1.9 })).toBe(8);
  });
});

describe('range and auras from the block middle', () => {
  const enemyAt = (d: number) => ({ d }) as Enemy;
  const auraData = (): GameData => dataWithBigUnit();
  const withAura = (slots: number[]) => {
    const s = createGame(auraData(), 1);
    placeUnitForTest(s, BIG_ID, 8);
    for (const i of slots) placeUnitForTest(s, 'bihyeongrang', i);
    return s;
  };
  test('anchor 8 reaches every point at range 4.5', () => {
    const s = createGame(dataWithBigUnit(), 1);
    placeUnitForTest(s, BIG_ID, 8);
    for (let d = 0; d <= 24; d += 0.5) expect(inRange(s, 8, enemyAt(d), 4.5)).toBe(true);
  });
  test('anchor 0 misses the far corner', () => {
    const s = createGame(dataWithBigUnit(), 1);
    placeUnitForTest(s, BIG_ID, 0);
    let far: number | null = null;
    for (let d = 0; d <= 24; d += 0.5) {
      const p = lane.pointAt(d);
      if (Math.abs(p.x - 6.5) < 1e-9 && Math.abs(p.y - 4.5) < 1e-9) far = d;
    }
    expect(far).not.toBeNull();
    expect(inRange(s, 0, enemyAt(far!), 4.5)).toBe(false);
  });
  test('slotDistance is the minimum over footprint cells', () => {
    const s = withAura([22]);
    expect(slotDistance(s, 8, 22)).toBeCloseTo(Math.SQRT2, 9);
    expect(slotDistance(s, 22, 8)).toBeCloseTo(Math.SQRT2, 9);
  });
  test('aura reaches a block through its covered cells', () => {
    const near = auraAttackPower(withAura([22]), 8);
    expect(near).toBeGreaterThan(0);
    expect(auraAttackPower(withAura([10, 22]), 8)).toBe(near);
    expect(auraAttackPower(withAura([5]), 8)).toBe(0);
  });
});

describe('cells under a 2x2 unit stay taken', () => {
  const COVERED = [9, 14, 15];

  function crowded() {
    const data = withoutMarketLock(dataWithBigUnit());
    data.balance = { ...data.balance, sellPrice: [...data.balance.sellPrice, 400] };
    const s = createGame(data, 1);
    forceRound(s, 1);
    placeUnitForTest(s, 'jipsin', 0);
    applyCommand(s, { type: 'store', slot: 0 }, []);
    const big = placeUnitForTest(s, BIG_ID, 8);
    for (let i = 0; i < s.slots.length; i++) {
      if (s.open[i] && !s.slots[i] && ![8, ...COVERED].includes(i)) placeUnitForTest(s, 'jipsin', i);
    }
    for (const c of COVERED) expect(s.open[c]).toBe(true);
    return { s, big };
  }

  const untouched = (s: GameState) => { for (const c of COVERED) expect(s.slots[c]).toBeNull(); };

  test('summon is refused', () => {
    const { s } = crowded();
    s.tokens = 3;
    expect(applyCommand(s, { type: 'summon' }, [])).toBe('noSlot');
    expect(s.tokens).toBe(3);
    untouched(s);
  });
  test('gamble unit is refused', () => {
    const { s } = crowded();
    s.buckwheat = 5;
    expect(applyCommand(s, { type: 'gambleUnit', table: 'small' }, [])).toBe('noSlot');
    untouched(s);
  });
  test('tame is refused', () => {
    const s = createGame(dataWithBigUnit(), 1);
    forceRound(s, 20);
    step(s, []);
    const boss = s.enemies.find(e => e.defId === 'gangcheori')!;
    boss.hp = Math.round(boss.maxHp * 0.15);
    boss.slow = { pct: 0.3, ticks: 400 };
    s.buckwheat = 2;
    s.coins = 75;
    placeUnitForTest(s, BIG_ID, 8);
    for (let i = 0; i < s.slots.length; i++) {
      if (s.open[i] && !s.slots[i] && ![8, ...COVERED].includes(i)) placeUnitForTest(s, 'jipsin', i);
    }
    expect(tameCheck(s, boss.id)).toBe('noSlot');
    untouched(s);
  });
  test('retrieve without a slot or into a covered cell is refused', () => {
    const { s } = crowded();
    expect(applyCommand(s, { type: 'retrieve', defId: 'jipsin' }, [])).toBe('noSlot');
    untouched(s);
    expect(applyCommand(s, { type: 'retrieve', defId: 'jipsin', slot: 9 }, [])).toBe('slotTaken');
    untouched(s);
    expect(s.storage).toHaveLength(1);
  });
  test('jige cannot land on a covered cell', () => {
    const { s, big } = crowded();
    s.econ!.jige = 1;
    const source = { zone: 'board', index: 9, unitId: big.id } as const;
    expect(applyCommand(s, { type: 'jigeSwap', source, result: 'meok' }, [])).toBe('badArgs');
    untouched(s);
  });
  test('sell on a covered cell sells the anchor unit', () => {
    const { s } = crowded();
    const before = s.coins;
    expect(applyCommand(s, { type: 'sell', slot: 15 }, [])).toBeNull();
    expect(s.coins).toBe(before + 400);
    expect(s.slots[8]).toBeNull();
  });
  test('attachItem on a covered cell reaches the anchor unit', () => {
    const { s, big } = crowded();
    s.econ!.marketOpen = true;
    s.econ!.items = { powerCharm: 1 };
    expect(applyCommand(s, { type: 'attachItem', item: 'powerCharm', slot: 14 }, [])).toBeNull();
    expect(s.slots[8]!.item).toBe('powerCharm');
    expect(big.item).toBe('powerCharm');
  });
  test('store on a covered cell is not storable', () => {
    const { s } = crowded();
    expect(applyCommand(s, { type: 'store', slot: 9 }, [])).toBe('notStorable');
    expect(s.slots[8]).not.toBeNull();
  });
  test('commands carrying the anchor unit id pass the stale check from a covered cell', () => {
    const { s, big } = crowded();
    expect(applyCommand(s, { type: 'store', slot: 9, unitId: big.id }, [])).toBe('notStorable');
    expect(applyCommand(s, { type: 'sell', slot: 15, unitId: big.id + 1000 }, [])).toBe('staleUnit');
    const before = s.coins;
    expect(applyCommand(s, { type: 'sell', slot: 15, unitId: big.id }, [])).toBeNull();
    expect(s.coins).toBe(before + 400);
    expect(s.slots[8]).toBeNull();
  });
  test('wire commands for a covered cell resolve to the anchor id', () => {
    const { s, big } = crowded();
    const store = toWire({ type: 'store', slot: 9 }, s);
    expect(store.args).toMatchObject({ slot: 9, unitId: big.id });
    expect(applyCommand(s, parseClientCommand({ seq: 1, ...store })!.cmd as Command, [])).toBe('notStorable');
    const sell = parseClientCommand({ seq: 2, ...toWire({ type: 'sell', slot: 15 }, s) })!.cmd as Command;
    expect(applyCommand(s, sell, [])).toBeNull();
    expect(s.slots[8]).toBeNull();
  });
});
