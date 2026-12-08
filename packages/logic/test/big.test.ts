import { describe, expect, test } from 'vitest';
import {
  applyCommand, parseClientCommand, toWire, step, tameCheck, auraAttackPower, blockCells, blockCenter, coverOwners, createGame, footprint, inRange, slotDistance, freeBlocks, isFreeCell, laneOf, loadGameData,
  nearestBlock, ownerSlot, unitOrigin, combineLockRound, combinePlan, storedMaterials, boardOwners, moveOnBoard,
} from '../src/index';
import { forceRound, placeUnitForTest, withoutMarketLock } from '../src/testing';
import type { Command, Enemy, GameData, GameEvent, GameState } from '../src/types';

export const BIG_ID = 'cheonhadaejanggun';

export const dataWithBigUnit = (): GameData => structuredClone(loadGameData('stage3'));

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

describe('moving a 2x2 unit', () => {
  function board(bigAt: number) {
    const s = createGame(dataWithBigUnit(), 1);
    s.open.fill(true);
    const big = placeUnitForTest(s, BIG_ID, bigAt);
    return { s, big };
  }
  const mv = (s: GameState, cmd: Command) => applyCommand(s, cmd, []);
  const idsOf = (s: GameState) => s.slots.map(u => u?.id ?? null);

  test('no overlap: small units go into the cells the block leaves, in order', () => {
    const { s, big } = board(0);
    const small = new Map<number, number>();
    for (const c of [3, 4, 9]) small.set(c, placeUnitForTest(s, 'jipsin', c).id);
    expect(mv(s, { type: 'move', from: 0, to: 3 })).toBeNull();
    expect(s.slots[3]).toBe(big);
    expect(s.slots[0]!.id).toBe(small.get(3));
    expect(s.slots[1]!.id).toBe(small.get(4));
    expect(s.slots[6]!.id).toBe(small.get(9));
    expect(s.slots[7]).toBeNull();
    for (const c of [4, 9, 10]) expect(s.slots[c]).toBeNull();
  });

  test('overlap of two cells', () => {
    const { s, big } = board(8);
    const a = placeUnitForTest(s, 'jipsin', 10).id;
    const b = placeUnitForTest(s, 'jipsin', 16).id;
    expect(mv(s, { type: 'move', from: 8, to: 9 })).toBeNull();
    expect(s.slots[9]).toBe(big);
    expect(s.slots[8]!.id).toBe(a);
    expect(s.slots[14]!.id).toBe(b);
    expect(s.slots[10]).toBeNull();
    expect(s.slots[16]).toBeNull();
  });

  test('overlap of one cell', () => {
    const { s, big } = board(8);
    const a = placeUnitForTest(s, 'jipsin', 16).id;
    const b = placeUnitForTest(s, 'jipsin', 21).id;
    const c = placeUnitForTest(s, 'jipsin', 22).id;
    expect(mv(s, { type: 'move', from: 8, to: 15 })).toBeNull();
    expect(s.slots[15]).toBe(big);
    expect(s.slots[8]!.id).toBe(a);
    expect(s.slots[9]!.id).toBe(b);
    expect(s.slots[14]!.id).toBe(c);
    for (const i of [16, 21, 22]) expect(s.slots[i]).toBeNull();
  });

  test('from a covered cell moves the anchor unit', () => {
    const { s, big } = board(8);
    expect(mv(s, { type: 'move', from: 15, to: 0 })).toBeNull();
    expect(s.slots[0]).toBe(big);
    expect(s.slots[8]).toBeNull();
  });

  test('covered from carries the anchor unit id through the stale check', () => {
    const { s, big } = board(8);
    expect(mv(s, { type: 'move', from: 15, to: 0, unitId: big.id + 1000 })).toBe('staleUnit');
    expect(s.slots[8]).toBe(big);
    expect(mv(s, { type: 'move', from: 15, to: 0, unitId: big.id })).toBeNull();
    expect(s.slots[0]).toBe(big);
  });

  test('wire move from a covered cell carries the anchor id', () => {
    const { s, big } = board(8);
    const w = toWire({ type: 'move', from: 15, to: 0 }, s);
    expect(w.args).toMatchObject({ from: 15, unitId: big.id });
  });

  test('refusals leave the board untouched', () => {
    const { s } = board(8);
    placeUnitForTest(s, 'jipsin', 0);
    placeUnitForTest(s, BIG_ID, 3);
    const before = structuredClone(s.slots);
    expect(mv(s, { type: 'move', from: 8, to: 5 })).toBe('closedSlot');
    expect(mv(s, { type: 'move', from: 8, to: 18 })).toBe('closedSlot');
    expect(mv(s, { type: 'move', from: 8, to: 9 })).toBe('blocked');
    expect(mv(s, { type: 'move', from: 8, to: 2 })).toBe('blocked');
    expect(mv(s, { type: 'move', from: 0, to: 4 })).toBe('blocked');
    expect(mv(s, { type: 'move', from: 0, to: 15 })).toBe('blocked');
    expect(s.slots).toEqual(before);
  });

  test('a small unit moved onto a 2x2 anchor is refused', () => {
    const { s } = board(8);
    placeUnitForTest(s, 'jipsin', 5);
    placeUnitForTest(s, 'jipsin', 0);
    placeUnitForTest(s, BIG_ID, 3);
    const before = structuredClone(s.slots);
    expect(mv(s, { type: 'move', from: 5, to: 8 })).toBe('blocked');
    expect(mv(s, { type: 'move', from: 0, to: 3 })).toBe('blocked');
    expect(s.slots).toEqual(before);
  });

  test('a closed cell in the target block is refused', () => {
    const { s } = board(8);
    s.open[1] = false;
    const before = structuredClone(s.slots);
    expect(mv(s, { type: 'move', from: 8, to: 0 })).toBe('closedSlot');
    expect(s.slots).toEqual(before);
  });

  test('small units still swap as before', () => {
    const { s } = board(8);
    const a = placeUnitForTest(s, 'jipsin', 0).id;
    const b = placeUnitForTest(s, 'jipsin', 1).id;
    expect(mv(s, { type: 'move', from: 0, to: 1 })).toBeNull();
    expect(s.slots[0]!.id).toBe(b);
    expect(s.slots[1]!.id).toBe(a);
    expect(idsOf(s)).toContain(a);
  });

  test('moveOnBoard runs the same rule on a board of plain unit views', () => {
    const slots: ({ id: number; defId: string } | null)[] = new Array(24).fill(null);
    slots[8] = { id: 1, defId: 'B' };
    slots[2] = { id: 2, defId: 's' };
    slots[3] = { id: 3, defId: 's' };
    slots[10] = { id: 4, defId: 's' };
    const open = new Array(24).fill(true);
    const b = { slots, open, grid: { cols: 6, rows: 4 }, isBig: (id: string) => id === 'B' };
    expect(boardOwners(b).filter(o => o === 8)).toHaveLength(4);
    expect(moveOnBoard(b, 10, 9)).toBe('blocked');
    open[4] = false;
    expect(moveOnBoard(b, 15, 3)).toBe('closedSlot');
    open[4] = true;
    expect(slots.map(u => u?.id ?? null)).toEqual(Object.assign(new Array(24).fill(null), { 2: 2, 3: 3, 8: 1, 10: 4 }));
    expect(moveOnBoard(b, 15, 2)).toBeNull();
    expect(slots[2]!.id).toBe(1);
    expect([slots[14]!.id, slots[15]!.id]).toEqual([2, 3]);
    expect(slots[8]).toBeNull();
    expect(moveOnBoard(b, 10, 16)).toBeNull();
    expect(slots[16]!.id).toBe(4);
  });

  test('freeBlocks skips blocks with a closed cell', () => {
    const s = createGame(dataWithBigUnit(), 1);
    s.open.fill(true);
    expect(freeBlocks(s)).toContain(0);
    s.open[7] = false;
    const blocks = freeBlocks(s);
    for (const a of [0, 1, 6, 7]) expect(blocks).not.toContain(a);
    expect(blocks).toContain(2);
  });
});

describe('combining a grade 7', () => {
  const MATS = ['bihyeongrang', 'bangmangidokkaebi', 'gamtudokkaebi'];
  function board(round: number, cells: number[]) {
    const s = createGame(withoutMarketLock(dataWithBigUnit()), 1);
    forceRound(s, round);
    s.coins = 500;
    s.buckwheat = 5;
    cells.forEach((c, i) => placeUnitForTest(s, MATS[i]!, c));
    return s;
  }
  const combine = (s: GameState, events: GameEvent[] = []) => applyCommand(s, { type: 'combine', result: BIG_ID }, events);

  test('locked before round 51 and nothing changes', () => {
    const s = board(50, [8, 9, 14]);
    expect(combine(s)).toBe('locked');
    expect(s.coins).toBe(500);
    expect(s.buckwheat).toBe(5);
    expect(s.slots.filter(Boolean)).toHaveLength(3);
    expect(combineLockRound(s, BIG_ID)).toBe(51);
    expect(combineLockRound(s, MATS[0]!)).toBeNull();
  });
  test('round 51 opens it and lands on the block holding a material', () => {
    const s = board(51, [8, 9, 14]);
    placeUnitForTest(s, 'jipsin', 15);
    const events: any[] = [];
    expect(combineLockRound(s, BIG_ID)).toBeNull();
    expect(combine(s, events)).toBeNull();
    expect(s.slots[15]!.defId).toBe('jipsin');
    expect(s.slots[2]!.defId).toBe(BIG_ID);
    expect(s.slots.filter(Boolean)).toHaveLength(2);
    expect(s.coins).toBe(350);
    expect(s.buckwheat).toBe(3);
    expect(events.find(e => e.type === 'combine').slot).toBe(2);
  });
  test('locked is reported before a cost shortfall', () => {
    const locked = board(50, [8, 9, 14]);
    locked.coins = 0;
    expect(combine(locked)).toBe('locked');
    const open = board(51, [8, 9, 14]);
    open.coins = 150;
    expect(combine(open)).toBeNull();
    expect(open.coins).toBe(0);
  });
  test('the preview agrees with the command', () => {
    const s = board(51, [8, 9, 14]);
    placeUnitForTest(s, 'jipsin', 15);
    const plan = combinePlan(s, BIG_ID)!;
    expect(plan.resultSlot).toBe(2);
    expect(plan.board.sort((a, b) => a - b)).toEqual([8, 9, 14]);
    expect(combinePlan(s, BIG_ID, 8)!.resultSlot).toBe(2);
    const copy = structuredClone(s);
    const events: GameEvent[] = [];
    expect(applyCommand(copy, { type: 'combine', result: BIG_ID }, events)).toBeNull();
    expect((events.find(e => e.type === 'combine') as { slot: number }).slot).toBe(plan.resultSlot);
  });
  test('a covered cell resolves like the command does', () => {
    const s = board(51, [8, 9, 14]);
    placeUnitForTest(s, BIG_ID, 0);
    expect(ownerSlot(s, 1)).toBe(0);
    expect(combinePlan(s, BIG_ID, 1)).toBeNull();
    expect(applyCommand(s, { type: 'combine', result: BIG_ID, slot: 1 }, [])).toBe('missingMaterials');
  });
  test('scattered materials with no free block are refused untouched', () => {
    const s = board(51, [0, 4, 21]);
    for (let i = 0; i < s.slots.length; i++) {
      if (s.open[i] && !s.slots[i]) placeUnitForTest(s, 'jipsin', i);
    }
    const before = JSON.stringify(s.slots);
    expect(freeBlocks(s, new Set([0, 4, 21]))).toEqual([]);
    expect(combine(s)).toBe('noBigSlot');
    expect(combinePlan(s, BIG_ID)!.resultSlot).toBeNull();
    expect(JSON.stringify(s.slots)).toBe(before);
    expect(s.coins).toBe(500);
  });
  test('a charmed copy is used last', () => {
    const s = board(51, [8, 9, 14]);
    placeUnitForTest(s, 'jipsin', 15);
    const charmed = placeUnitForTest(s, 'bihyeongrang', 0);
    charmed.item = 'x';
    expect(combine(s)).toBeNull();
    expect(s.slots[0]).toBe(charmed);
    expect(s.slots[0]!.item).toBe('x');
    expect(s.slots[8]).toBeNull();
    expect(s.slots[2]!.defId).toBe(BIG_ID);
  });
  test('only a charmed copy: it is used and its item goes with it', () => {
    const s = board(51, [8, 9, 14]);
    s.slots[8]!.item = 'x';
    expect(combinePlan(s, BIG_ID)!.resultSlot).toBe(8);
    expect(combine(s)).toBeNull();
    expect(s.slots[8]!.defId).toBe(BIG_ID);
    expect(s.slots[8]!.item).toBeUndefined();
  });
  test('a bare stored copy is used before a charmed board copy', () => {
    const s = board(51, [0, 9, 14]);
    placeUnitForTest(s, 'jipsin', 15);
    s.slots[0]!.item = 'x';
    const stored = placeUnitForTest(s, 'bihyeongrang', 20);
    s.slots[20] = null;
    s.storage = [stored];
    expect(storedMaterials(s, BIG_ID)).toBe(1);
    expect(combine(s)).toBeNull();
    expect(s.storage).toEqual([]);
    expect(s.slots[0]!.item).toBe('x');
    expect(s.slots[0]!.defId).toBe('bihyeongrang');
    expect(s.slots[9]).toBeNull();
    expect(s.slots[14]).toBeNull();
    expect(s.slots[2]!.defId).toBe(BIG_ID);
  });
  test('a charmed stored copy is used when nothing bare is left', () => {
    const s = board(51, []);
    placeUnitForTest(s, 'bangmangidokkaebi', 9);
    placeUnitForTest(s, 'gamtudokkaebi', 14);
    const stored = placeUnitForTest(s, 'bihyeongrang', 20);
    stored.item = 'x';
    s.slots[20] = null;
    s.storage = [stored];
    expect(combine(s)).toBeNull();
    expect(s.storage).toEqual([]);
    expect(s.slots[8]!.defId).toBe(BIG_ID);
    expect(s.slots.filter(Boolean)).toHaveLength(1);
  });
});
