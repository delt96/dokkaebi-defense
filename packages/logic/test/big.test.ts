import { describe, expect, test } from 'vitest';
import {
  blockCells, blockCenter, coverOwners, createGame, footprint, freeBlocks, isFreeCell, laneOf, loadGameData,
  nearestBlock, ownerSlot, unitOrigin,
} from '../src/index';
import { placeUnitForTest } from '../src/testing';
import type { GameData } from '../src/types';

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
