import { describe, expect, test } from 'vitest';
import {
  auraAttackPower, blockCells, blockCenter, coverOwners, createGame, footprint, inRange, slotDistance, freeBlocks, isFreeCell, laneOf, loadGameData,
  nearestBlock, ownerSlot, unitOrigin,
} from '../src/index';
import { placeUnitForTest } from '../src/testing';
import type { Enemy, GameData } from '../src/types';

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
