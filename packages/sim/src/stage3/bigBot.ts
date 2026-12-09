import {
  blockCells, blockCenter, combinePlan, coverOwners, dist, isBigDef, isFreeCell, laneOf, nearestBlock, unitDefFast,
  type Command, type GameState,
} from '@dorandi/logic';

/** The 2x2 block nearest the middle of the board (anchor 8 on the 6x4 board). */
export function centreBlock(state: GameState): number {
  const lane = laneOf(state);
  return nearestBlock(lane, { x: lane.frame.cols / 2, y: lane.frame.rows / 2 });
}

const isBigAt = (state: GameState, slot: number) => {
  const u = state.slots[slot];
  return !!u && isBigDef(unitDefFast(state.data, u.defId));
};

/**
 * Commands that leave a free 2x2 block for the `result` combine once its materials are taken: [] when one is already
 * there, null when the materials are missing or no block can be cleared. It picks the block needing the fewest sales,
 * then the fewest moves, then the one nearest the middle; swaps single-copy materials into it, moves the other units
 * in it to free cells outside, and sells what is left (below grade 6 and not in `protect`), swapping a grade 6 out
 * for a sellable unit first.
 */
export function bigRoom(state: GameState, result: string, protect: ReadonlySet<number> = new Set()): Command[] | null {
  const plan = combinePlan(state, result);
  if (!plan) return null;
  if (plan.resultSlot !== null) return [];
  const lane = laneOf(state);
  const owners = coverOwners(state);
  const mats = new Set(plan.board);
  const copies = (id: string) => state.slots.filter(u => u?.defId === id).length;
  // the game takes the last bare copy of a material, so only a single copy can be moved and still be the one taken
  const movable = plan.board.filter(m => copies(state.slots[m]!.defId) === 1);
  const freeCells = state.slots.map((_, i) => i).filter(i => isFreeCell(state, i));
  const mid = { x: lane.frame.cols / 2, y: lane.frame.rows / 2 };

  let best: { anchor: number; key: [number, number, number] } | null = null;
  for (let a = 0; a < lane.cols * lane.rows; a++) {
    const cells = blockCells(lane, a);
    if (!cells || !cells.every(c => state.open[c]) || cells.some(c => owners[c]! >= 0 && isBigAt(state, owners[c]!))) continue;
    const blockers = cells.filter(c => state.slots[c] && !mats.has(c)).length;
    const helpers = movable.filter(m => !cells.includes(m)).length + freeCells.filter(f => !cells.includes(f)).length;
    const key: [number, number, number] = [Math.max(0, blockers - helpers), blockers, dist(blockCenter(lane, a), mid)];
    if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && (key[1] < best.key[1] || (key[1] === best.key[1] && key[2] < best.key[2] - 1e-12)))) {
      best = { anchor: a, key };
    }
  }
  if (!best) return null;

  const cells = blockCells(lane, best.anchor)!;
  const slots = [...state.slots];
  const sim: GameState = { ...state, slots };
  const keep = new Set([...protect].map(i => state.slots[i]?.id));
  const outside = (i: number) => !cells.includes(i) && !mats.has(i);
  const sellable = (i: number) => {
    const u = slots[i];
    return !!u && !keep.has(u.id) && unitDefFast(state.data, u.defId).grade < 6;
  };
  const swap = (a: number, b: number) => { const t = slots[a]!; slots[a] = slots[b]!; slots[b] = t; };
  const cmds: Command[] = [];
  const pending = movable.filter(m => !cells.includes(m));
  for (const o of cells) {
    if (!slots[o] || mats.has(o)) continue;
    const m = pending.shift();
    if (m !== undefined) {
      cmds.push({ type: 'move', from: m, to: o });
      swap(m, o);
      mats.delete(m);
      mats.add(o);
      continue;
    }
    const f = slots.findIndex((_, i) => outside(i) && isFreeCell(sim, i));
    if (f >= 0) {
      cmds.push({ type: 'move', from: o, to: f });
      slots[f] = slots[o]!;
      slots[o] = null;
      continue;
    }
    if (!sellable(o)) {
      let x = -1;
      for (let i = 0; i < slots.length; i++) {
        if (!outside(i) || !sellable(i)) continue;
        if (x < 0 || unitDefFast(state.data, slots[i]!.defId).grade < unitDefFast(state.data, slots[x]!.defId).grade) x = i;
      }
      if (x < 0) return null;
      cmds.push({ type: 'move', from: o, to: x });
      swap(o, x);
    }
    cmds.push({ type: 'sell', slot: o });
    slots[o] = null;
  }
  return combinePlan(sim, result)?.resultSlot != null ? cmds : null;
}

/** Moves a 2x2 unit that is not on the centre block there, unless another 2x2 unit holds a cell of that block. */
export function centreMove(state: GameState): Command | null {
  const centre = centreBlock(state);
  const cells = blockCells(laneOf(state), centre);
  if (!cells || !cells.every(c => state.open[c])) return null;
  if (isBigAt(state, centre)) return null;
  const from = state.slots.findIndex((_, i) => isBigAt(state, i));
  if (from < 0) return null;
  const owners = coverOwners(state);
  return cells.some(c => owners[c]! >= 0 && owners[c] !== from && isBigAt(state, owners[c]!)) ? null : { type: 'move', from, to: centre };
}
