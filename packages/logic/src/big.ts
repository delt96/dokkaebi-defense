import type { GameState, Unit, UnitDef } from './types';
import { cellDistance, dist, laneOf, type Lane, type Vec2 } from './lane';
import { unitDefFast } from './units';

export function isBigDef(def: Pick<UnitDef, 'grade'>): boolean {
  return def.grade >= 7;
}

export function blockCells(lane: Pick<Lane, 'cols' | 'rows'>, anchor: number): number[] | null {
  const { cols, rows } = lane;
  if (anchor < 0 || anchor >= cols * rows) return null;
  if (anchor % cols === cols - 1 || Math.floor(anchor / cols) === rows - 1) return null;
  return [anchor, anchor + 1, anchor + cols, anchor + cols + 1];
}

export function blockCenter(lane: Lane, anchor: number): Vec2 {
  const a = lane.cells[anchor]!;
  const d = lane.cells[anchor + lane.cols + 1]!;
  return { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 };
}

/** A board as the move rule sees it, so the client can predict with the same code on the units it was sent. */
export interface Board<U extends { defId: string } = Unit> {
  slots: (U | null)[];
  open: readonly boolean[];
  grid: Pick<Lane, 'cols' | 'rows'>;
  isBig(defId: string): boolean;
}

export function boardOf(state: GameState): Board {
  return { slots: state.slots, open: state.open, grid: laneOf(state), isBig: id => isBigDef(unitDefFast(state.data, id)) };
}

export function boardOwners<U extends { defId: string }>(b: Board<U>): number[] {
  const owners = new Array<number>(b.slots.length).fill(-1);
  for (let i = 0; i < b.slots.length; i++) {
    const u = b.slots[i];
    if (!u) continue;
    owners[i] = i;
    if (!b.isBig(u.defId)) continue;
    for (const c of blockCells(b.grid, i) ?? []) owners[c] = i;
  }
  return owners;
}

export function coverOwners(state: GameState): number[] {
  return boardOwners(boardOf(state));
}

export function ownerSlot(state: GameState, i: number): number {
  const o = coverOwners(state)[i];
  return o === undefined || o < 0 ? i : o;
}

export function isFreeCell(state: GameState, i: number): boolean {
  return !!state.open[i] && !state.slots[i] && coverOwners(state)[i] === -1;
}

export function hasFreeCell(state: GameState): boolean {
  const owners = coverOwners(state);
  return state.slots.some((u, i) => !u && state.open[i] && owners[i] === -1);
}

export function footprint(state: GameState, slot: number): number[] {
  const u = state.slots[slot];
  if (!u || !isBigDef(unitDefFast(state.data, u.defId))) return [slot];
  return blockCells(laneOf(state), slot) ?? [slot];
}

export function unitOrigin(state: GameState, slot: number): Vec2 {
  const lane = laneOf(state);
  const u = state.slots[slot];
  if (u && isBigDef(unitDefFast(state.data, u.defId)) && blockCells(lane, slot)) return blockCenter(lane, slot);
  const c = lane.cells[slot]!;
  return { x: c.x, y: c.y };
}

export function freeBlocks(state: GameState, freed: ReadonlySet<number> = new Set()): number[] {
  const lane = laneOf(state);
  const owners = coverOwners(state);
  const out: number[] = [];
  for (let a = 0; a < lane.cols * lane.rows; a++) {
    const cells = blockCells(lane, a);
    if (!cells) continue;
    if (cells.every(c => state.open[c] && (freed.has(c) || (!state.slots[c] && owners[c] === -1)))) out.push(a);
  }
  return out;
}

export function nearestBlock(lane: Lane, p: Vec2): number {
  let best = -1;
  let bestD = Infinity;
  for (let a = 0; a < lane.cols * lane.rows; a++) {
    if (!blockCells(lane, a)) continue;
    const d = dist(blockCenter(lane, a), p);
    if (d < bestD - 1e-12) { bestD = d; best = a; }
  }
  return best;
}

export function slotDistance(state: GameState, a: number, b: number): number {
  const lane = laneOf(state);
  const fa = footprint(state, a);
  const fb = footprint(state, b);
  if (fa.length === 1 && fb.length === 1) return cellDistance(lane, a, b);
  let best = Infinity;
  for (const x of fa) for (const y of fb) best = Math.min(best, cellDistance(lane, x, y));
  return best;
}

export function pickBigBlock(state: GameState, used: ReadonlySet<number>): number | null {
  const lane = laneOf(state);
  const mid = { x: lane.frame.cols / 2, y: lane.frame.rows / 2 };
  let best: number | null = null;
  let bestKey: [number, number] = [0, 0];
  for (const a of freeBlocks(state, used)) {
    const touches = blockCells(lane, a)!.some(c => used.has(c)) ? 0 : 1;
    const key: [number, number] = [touches, dist(blockCenter(lane, a), mid)];
    if (best === null || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1] - 1e-12)) { best = a; bestKey = key; }
  }
  return best;
}

export function combineLockRound(state: GameState, result: string): number | null {
  const from = state.data.balance.grade7FromRound;
  if (from === undefined || !isBigDef(unitDefFast(state.data, result))) return null;
  return state.round < from ? from : null;
}
