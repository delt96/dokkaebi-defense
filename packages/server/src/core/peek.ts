import { countNormalEnemies, type LaneBatch, type LaneEvent, type MatchEvent, type MatchState, type PeekBackReason } from '@dorandi/logic';

export function peekReturnReason(match: MatchState, seat: number, watched: number, events: readonly MatchEvent[]): PeekBackReason | null {
  if (countNormalEnemies(match.lanes[seat]!) >= match.data.coop!.danger) return 'danger';
  if (events.some(ev => ev.type === 'bossSpawn' && ev.seat === seat)) return 'boss';
  if (events.some(ev => (ev.type === 'yeoksinEnter' && ev.seat === seat) || (ev.type === 'yeoksinSplit' && ev.seats.includes(seat)))) return 'yeoksin';
  if (!match.seats[watched]?.alive) return 'fallen';
  return null;
}

// Notes are economy results addressed to a lane's owner, so the watched lane's notes must not reach the peeker.
export function peekBatches(watched: readonly LaneBatch[], own: readonly LaneBatch[]): LaneBatch[] {
  const isNote = (ev: LaneEvent) => ev.t === 'note';
  const byTick = new Map<number, LaneEvent[]>();
  const slot = (tick: number) => {
    let events = byTick.get(tick);
    if (!events) byTick.set(tick, events = []);
    return events;
  };
  for (const b of watched) slot(b.tick).push(...b.events.filter(ev => !isNote(ev)));
  for (const b of own) slot(b.tick).push(...b.events.filter(isNote));
  return [...byTick].sort((a, b) => a[0] - b[0]).map(([tick, events]) => ({ tick, events }));
}
