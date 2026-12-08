import { boardOwners, isBigDef, laneOf, moveOnBoard, pickStored, unitDefFast, type Board, type GameData, type ShopView, type UnitView } from '@dorandi/logic';

/** A command sent to the server that has no ack yet (wire form plus seq). */
export interface PendingCmd { seq: number; type: string; args?: Record<string, unknown> }

const slotArg = (cmd: PendingCmd, name: string): number | null => {
  const v = cmd.args?.[name];
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
};

export type BoardRules = Pick<Board, 'grid' | 'isBig'>;

export function boardRules(data: GameData): BoardRules {
  return { grid: laneOf({ data }), isBig: id => isBigDef(unitDefFast(data, id)) };
}

const ONE_CELL = (cells: number): BoardRules => ({ grid: { cols: cells, rows: 1 }, isBig: () => false });

/** The board predicted units are laid on; without rules every unit takes one cell. */
export function unitBoard(units: (UnitView | null)[], open: readonly boolean[], rules: BoardRules | null): Board<UnitView> {
  return { slots: units, open, ...(rules ?? ONE_CELL(units.length)) };
}

/**
 * The server's board with the pending moves and attaches applied in order, moves by the logic's own rule (moveOnBoard);
 * a move whose units no longer match, or that the rule refuses, or an attach whose unit left its slot, is skipped.
 */
export function predictUnits(
  server: (UnitView | null)[], open: boolean[], pending: PendingCmd[], rules: BoardRules | null = null,
): (UnitView | null)[] {
  const units = server.slice();
  const board = unitBoard(units, open, rules);
  for (const cmd of pending) {
    if (cmd.type === 'attachItem') {
      const slot = slotArg(cmd, 'slot');
      const at = slot === null ? -1 : boardOwners(board)[slot] ?? -1;
      const unit = at < 0 ? null : units[at];
      const item = cmd.args?.item;
      if (unit && unit.id === cmd.args?.unitId && typeof item === 'string') units[at] = { ...unit, item };
      continue;
    }
    if (cmd.type !== 'move') continue;
    const from = slotArg(cmd, 'from');
    const to = slotArg(cmd, 'to');
    if (from === null || to === null || from < 0 || from >= units.length) continue;
    // the server checks both ids first (staleUnit): `from` by the unit covering it, `to` by the cell itself (null = empty)
    const owner = boardOwners(board)[from]!;
    if ((owner < 0 ? null : units[owner]!.id) !== cmd.args?.unitId) continue;
    const toUnitId = cmd.args?.toUnitId;
    if (toUnitId !== undefined && (units[to]?.id ?? null) !== toUnitId) continue;
    moveOnBoard(board, from, to);
  }
  return units;
}

/**
 * The server's storage less the units that pending take-outs and sales will remove, picked by the same rule the
 * server uses (pickStored). A pending store adds nothing here: its unit stays on the board, faded, until the server answers.
 */
export function predictStorage(server: UnitView[] | undefined, pending: PendingCmd[]): UnitView[] | undefined {
  if (!server) return undefined;
  const units = server.slice();
  for (const cmd of pending) {
    if (cmd.type !== 'retrieve' && cmd.type !== 'sellStored') continue;
    const at = pickStored(units, cmd.args?.defId);
    if (at >= 0) units.splice(at, 1);
  }
  return units;
}

export function predictShop(server: ShopView, pending: PendingCmd[]): ShopView {
  const used = new Map<string, number>();
  for (const cmd of pending) {
    const item = cmd.args?.item;
    if (cmd.type === 'attachItem' && typeof item === 'string') used.set(item, (used.get(item) ?? 0) + 1);
  }
  if (!used.size) return server;
  return { items: server.items.map(i => (used.has(i.id) ? { ...i, held: Math.max(0, i.held - used.get(i.id)!) } : i)) };
}

/** Summons the player can still press: server tokens minus summons not yet acked. */
export function summonsLeft(tokens: number, pending: PendingCmd[]): number {
  const waiting = pending.filter(c => c.type === 'summon').length;
  return Math.max(0, tokens - waiting);
}

/** Slots dimmed while a combine, sell or store on them waits for its ack. */
export function dimmedSlots(pending: PendingCmd[]): Set<number> {
  const out = new Set<number>();
  for (const cmd of pending) {
    if (cmd.type !== 'combine' && cmd.type !== 'sell' && cmd.type !== 'store') continue;
    const slot = slotArg(cmd, 'slot');
    if (slot !== null) out.add(slot);
  }
  return out;
}
