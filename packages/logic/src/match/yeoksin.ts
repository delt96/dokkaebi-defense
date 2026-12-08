import type { CoopDef, Enemy, GameData, GameEvent, YeoksinStageDef } from '../types';
import type { MatchState, StepMatchResult } from './types';
import { toTicks } from '../flow';
import { laneOf } from '../lane';
import { roundStartTick } from './schedule';

const coopOf = (data: GameData): CoopDef => {
  if (!data.coop) throw new Error('yeoksin needs stage 2 data (coop is missing)');
  return data.coop;
};

function stageDef(data: GameData, stage: number): YeoksinStageDef {
  const def = coopOf(data).yeoksin.find(y => y.stage === stage);
  if (!def) throw new Error(`no yeoksin stage ${stage}`);
  return def;
}

/** Max hp of a stage, fixed by the number of players who started the match. */
export function yeoksinMaxHp(data: GameData, starters: number, stage: number): number {
  const coop = coopOf(data);
  return Math.round(stageDef(data, stage).baseHp * (1 + coop.hpPerExtraPlayer * (starters - 1)));
}

/** Last tick of the stage's deadline round: the gate is judged at the end of this tick. */
export function gateDeadlineTick(data: GameData, stage: number): number {
  return roundStartTick(data, stageDef(data, stage).deadlineRound + 1) - 1;
}

/** First living seat after `from` going round the ring; `from` itself if it is the only one alive. */
export function nextAliveSeat(match: MatchState, from: number): number | null {
  let wrap: number | null = null;
  for (const s of match.ring) {
    if (!match.seats[s]!.alive) continue;
    if (s > from) return s;
    if (wrap === null) wrap = s;
  }
  return wrap;
}

const stayTicks = (data: GameData): number => toTicks(coopOf(data).staySeconds);

/** Lane events of one seat this tick (the same batch step.ts fills). */
const laneEvents = (ctx: StepMatchResult, seat: number): GameEvent[] =>
  (ctx.lanes[seat] ??= { events: [], combatStart: 0, newFires: [] }).events;

/** Takes `e` out of a lane and drops the streaks on it; false when it was not there. */
function removeFrom(match: MatchState, seat: number, e: Enemy): boolean {
  const lane = match.lanes[seat]!;
  for (const unit of lane.slots) if (unit?.streak?.enemyId === e.id) delete unit.streak;
  const i = lane.enemies.indexOf(e);
  if (i < 0) return false;
  lane.enemies.splice(i, 1);
  return true;
}

/** The 역신 on each lane right now, in ring order: one while it tours, one per living lane once it has split. */
export function yeoksinCopies(match: MatchState): [number, Enemy][] {
  const y = match.yeoksin;
  if (!y) return [];
  const out: [number, Enemy][] = [];
  for (const seat of match.ring) {
    const e = match.lanes[seat]!.enemies.find(x => x.id === y.enemy.id);
    if (e) out.push([seat, e]);
  }
  return out;
}

/**
 * Splits the touring 역신 into every living lane. The lane holding it keeps its enemy as is (position, vulns); the others
 * get a fresh copy at the gate. `y.enemy` becomes a detached pool that carries the shared hp from here on.
 */
function split(match: MatchState, ctx: StepMatchResult): void {
  const y = match.yeoksin!;
  const t = ctx.tick;
  const held = y.enemy;
  let holder = y.seat;
  if (holder !== null && !match.seats[holder]!.alive) {
    if (removeFrom(match, holder, held)) ctx.events.push({ type: 'yeoksinLeave', stage: y.stage, seat: holder });
    holder = null;
  }
  const fresh = (): Enemy => ({
    id: held.id, defId: held.defId, hp: held.hp, maxHp: held.maxHp, d: 0, boss: false, round: held.round,
    stunTicks: 0, slow: null, vulns: {}, dots: {}, fireHit: {},
  });
  const enter: Record<number, number> = {};
  if (holder !== null) enter[holder] = y.enterTick;
  for (const seat of match.ring) {
    if (seat === holder || !match.seats[seat]!.alive) continue;
    match.lanes[seat]!.enemies.push(fresh());
    enter[seat] = t;
    ctx.events.push({ type: 'yeoksinEnter', stage: y.stage, seat, from: null, enterTick: t, hp: held.hp, maxHp: held.maxHp });
  }
  y.enemy = fresh();
  y.seat = null;
  y.split = { tick: t, enter };
  ctx.events.push({ type: 'yeoksinSplit', stage: y.stage, seats: match.ring.filter(s => enter[s] !== undefined) });
}

function moveTo(match: MatchState, to: number | null, ctx: StepMatchResult): void {
  const y = match.yeoksin!;
  const e = y.enemy;
  const from = y.seat;
  if (from !== null && removeFrom(match, from, e)) ctx.events.push({ type: 'yeoksinLeave', stage: y.stage, seat: from });
  delete e.vulnCaster;
  e.vulns = {};
  e.dots = {};
  e.fireHit = {};
  y.seat = to;
  if (to === null) return;
  match.lanes[to]!.enemies.push(e);
  e.d = 0;
  y.enterTick = ctx.tick;
  ctx.events.push({ type: 'yeoksinEnter', stage: y.stage, seat: to, from, enterTick: ctx.tick, hp: e.hp, maxHp: e.maxHp });
}

export function yeoksinStep2(match: MatchState, ctx: StepMatchResult): void {
  const data = match.data;
  const t = ctx.tick;
  const y = match.yeoksin;
  if (y?.split) {
    for (const [seat, e] of yeoksinCopies(match)) {
      if (!match.seats[seat]!.alive && removeFrom(match, seat, e)) ctx.events.push({ type: 'yeoksinLeave', stage: y.stage, seat });
    }
  } else if (y && coopOf(data).splitAt !== undefined && t === roundStartTick(data, stageDef(data, y.stage).deadlineRound)) {
    split(match, ctx);
  } else if (y && y.seat !== null && (t === y.enterTick + stayTicks(data) || !match.seats[y.seat]!.alive)) {
    moveTo(match, nextAliveSeat(match, y.seat), ctx);
  }
  for (const def of coopOf(data).yeoksin) {
    if (t !== roundStartTick(data, def.startRound)) continue;
    const maxHp = yeoksinMaxHp(data, match.ring.length, def.stage);
    const enemy: Enemy = {
      id: -def.stage, defId: def.enemy, hp: maxHp, maxHp, d: 0, boss: false, round: def.startRound,
      stunTicks: 0, slow: null, vulns: {}, dots: {}, fireHit: {},
    };
    match.yeoksin = { stage: def.stage, enemy, seat: null, enterTick: t, split: null };
    ctx.events.push({ type: 'yeoksinSpawn', stage: def.stage, maxHp });
    const start = match.ring[def.startIndex % match.ring.length]!;
    moveTo(match, match.seats[start]!.alive ? start : nextAliveSeat(match, start), ctx);
  }
}

export function yeoksinPosition(match: MatchState, seat: number): void {
  const y = match.yeoksin;
  if (!y) return;
  const along = (enterTick: number) => (laneOf(match).perimeter * (match.tick - enterTick + 1)) / stayTicks(match.data);
  if (y.split) {
    // a copy keeps walking laps (the lane's pointAt wraps) until the shared hp runs out
    const at = y.split.enter[seat];
    const e = match.lanes[seat]!.enemies.find(x => x.id === y.enemy.id);
    if (at !== undefined && e) e.d = along(at);
    return;
  }
  if (y.seat === seat) y.enemy.d = along(y.enterTick);
}

export function yeoksinAfterLane(match: MatchState, seat: number, ctx: StepMatchResult): void {
  const y = match.yeoksin;
  if (!y || (y.split ? y.split.enter[seat] === undefined : y.seat !== seat)) return;
  const coop = coopOf(match.data);
  const pool = y.enemy;
  const step = ctx.lanes[seat];
  const hits: number[] = [];
  if (step) {
    for (let i = step.combatStart; i < step.events.length; i++) {
      const ev = step.events[i]!;
      if (ev.type === 'damage' && ev.enemyId === pool.id) hits.push(ev.amount);
    }
  }
  // touring, the pool is this lane's enemy and already took the hits; split, the pool is detached and takes them now
  let hp = y.split ? pool.hp : pool.hp + hits.reduce((a, b) => a + b, 0);
  let credit = 0;
  for (const amount of hits) {
    credit += Math.max(0, Math.min(amount, hp));
    hp -= amount;
  }
  match.seats[seat]!.yeoksinDamage[y.stage - 1]! += credit;
  if (y.split) {
    pool.hp = hp;
    for (const [, e] of yeoksinCopies(match)) e.hp = hp;
  }
  if (pool.hp > 0) {
    if (!y.split && coop.splitAt !== undefined && pool.hp <= coop.splitAt * pool.maxHp) split(match, ctx);
    return;
  }

  match.yeoksinKills = y.stage;
  const alive = match.ring.filter(s => match.seats[s]!.alive);
  for (const s of alive) {
    const lane = match.lanes[s]!;
    lane.coins += coop.killReward.coins;
    lane.buckwheat += coop.killReward.buckwheat;
  }
  let topSeat: number | null = null;
  if (match.ring.length >= 2) {
    let best = 0;
    for (const s of alive) {
      const dmg = match.seats[s]!.yeoksinDamage[y.stage - 1]!;
      if (dmg > best) { best = dmg; topSeat = s; }
    }
    if (topSeat !== null) match.lanes[topSeat]!.coins += coop.topDamageBonus;
  }
  // the finishing lane's combat already sent its kill; every other copy breaks on the same tick
  for (const [s, e] of yeoksinCopies(match)) {
    removeFrom(match, s, e);
    if (s !== seat) laneEvents(ctx, s).push({ type: 'kill', enemyId: e.id });
  }
  ctx.events.push({ type: 'yeoksinKilled', stage: y.stage, seat, topSeat });
  match.yeoksin = null;
}

/**
 * No-gate runs only: a yeoksin still alive at the end of its deadline tick leaves the board without a kill or reward,
 * so a missed gate counts as missed and the mask never walks into later rounds.
 */
export function expireMissedYeoksin(match: MatchState, ctx: StepMatchResult): void {
  const y = match.yeoksin;
  if (!y || ctx.tick !== gateDeadlineTick(match.data, y.stage)) return;
  if (y.split) {
    for (const [seat, e] of yeoksinCopies(match)) {
      if (removeFrom(match, seat, e)) ctx.events.push({ type: 'yeoksinLeave', stage: y.stage, seat });
    }
  } else moveTo(match, null, ctx);
  match.yeoksin = null;
}

export function gateFailed(match: MatchState, tick: number): boolean {
  const data = match.data;
  if (!data.coop) return false;
  return data.coop.yeoksin.some(y => gateDeadlineTick(data, y.stage) === tick && match.yeoksinKills < y.stage);
}
