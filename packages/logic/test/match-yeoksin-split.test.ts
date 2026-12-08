import { describe, expect, test } from 'vitest';
import {
  applyFull, applyLane, applyTick, buildFull, buildTick, createMatch, diffViews, gateDeadlineTick, MatchStreamer, laneOf, loadGameData, matchHash, roundStartTick, stepMatch, yeoksinCopies,
  type GameData, type MatchState, type StepMatchResult,
} from '../src/index';
import { jumpToTick, placeUnitForTest, stepMatchUntil } from '../src/testing';

const d3: GameData = structuredClone(loadGameData('stage3'));
d3.coop!.splitAt = 0.3;
const Y1 = d3.coop!.yeoksin[0]!;
const STAY = d3.coop!.staySeconds * 20;

/** A match whose first 역신 has just entered ring[0]. */
const atStage1 = (seats: number[], data: GameData = d3, options = {}): MatchState => {
  const m = createMatch(data, 1, seats, options);
  jumpToTick(m, roundStartTick(data, Y1.startRound));
  stepMatch(m, []);
  return m;
};
const setHp = (m: MatchState, hp: number) => {
  m.yeoksin!.enemy.hp = hp;
  for (const [, e] of yeoksinCopies(m)) e.hp = hp;
};
/** Fills every slot of a lane with a long-range unit. */
const arm = (m: MatchState, seat: number) => {
  const lane = m.lanes[seat]!;
  for (let i = 0; i < lane.slots.length; i++) { lane.open[i] = true; placeUnitForTest(lane, 'gamtudokkaebi', i); }
};
const fire = (m: MatchState) => {
  for (const s of m.ring) for (const u of m.lanes[s]!.slots) if (u) u.cooldown = 0;
};
const clear = (m: MatchState) => {
  for (const s of m.ring) m.lanes[s]!.enemies = m.lanes[s]!.enemies.filter(e => e.id < 0);
};
const step = (m: MatchState, inputs: Parameters<typeof stepMatch>[1] = []): StepMatchResult => { clear(m); fire(m); return stepMatch(m, inputs); };
/** Steps until `done` holds for a step result (at most `max` steps); returns that result. */
const stepUntil = (m: MatchState, done: (r: StepMatchResult) => boolean, max = 400): StepMatchResult => {
  for (let i = 0; i < max; i++) { const r = step(m); if (done(r)) return r; }
  throw new Error('condition never held');
};
const enterSeats = (r: StepMatchResult) => r.events.flatMap(e => (e.type === 'yeoksinEnter' ? [e.seat] : []));
const seatsOf = (m: MatchState) => yeoksinCopies(m).map(([s]) => s);
const splitAtThreshold = (m: MatchState) => { setHp(m, Math.floor(m.yeoksin!.enemy.maxHp * 0.3)); return step(m); };

describe('yeoksin split', () => {
  test('without splitAt the 역신 keeps touring at 10% hp', () => {
    const d2 = loadGameData('stage2');
    const m = createMatch(d2, 1, [1, 2]); jumpToTick(m, 4600); stepMatch(m, []);
    m.yeoksin!.enemy.hp = Math.floor(m.yeoksin!.enemy.maxHp * 0.1);
    const r = stepMatch(m, []);
    expect(m.yeoksin!.split).toBeNull();
    expect(r.events.some(e => e.type === 'yeoksinSplit')).toBe(false);
  });

  test('a 역신 at 30% splits at the end of its lane combat: new copies elsewhere, the holding lane keeps its own', () => {
    const m = atStage1([1, 2, 3]);
    expect(m.yeoksin!.seat).toBe(1);
    const held = m.yeoksin!.enemy;
    const r = splitAtThreshold(m);
    expect(r.events).toContainEqual({ type: 'yeoksinSplit', stage: 1, seats: [1, 2, 3] });
    expect(enterSeats(r)).toEqual([2, 3]);
    expect(m.lanes[1]!.enemies.find(e => e.id === -1)).toBe(held);
    expect(m.yeoksin).toMatchObject({ seat: null, split: { tick: r.tick } });
    expect(seatsOf(m)).toEqual([1, 2, 3]);
  });

  test('shared hp: a hit in one lane lowers every copy; credit goes to the lane that hit', () => {
    const m = atStage1([1, 2, 3]);
    splitAtThreshold(m);
    setHp(m, 1e9);
    arm(m, 2);
    const before = m.yeoksin!.enemy.hp;
    const credit1 = m.seats[1]!.yeoksinDamage[0]!;
    stepUntil(m, r => r.lanes[2]!.events.some(e => e.type === 'damage' && e.enemyId === -1));
    const pool = m.yeoksin!.enemy.hp;
    expect(pool).toBeLessThan(before);
    for (const [, e] of yeoksinCopies(m)) expect(e.hp).toBe(pool);
    expect(m.seats[2]!.yeoksinDamage[0]).toBe(before - pool);
    expect(m.seats[1]!.yeoksinDamage[0]).toBe(credit1);
  });

  test('copies keep walking past one lap and never move on', () => {
    const m = atStage1([1, 2, 3]);
    splitAtThreshold(m);
    setHp(m, 1e9);
    for (let i = 0; i < STAY * 2; i++) step(m);
    expect(seatsOf(m)).toEqual([1, 2, 3]);
    expect(yeoksinCopies(m).find(([s]) => s === 2)![1].d).toBeGreaterThan(laneOf(m).perimeter);
  });

  test('the deadline round start splits a 역신 still above 30%', () => {
    const m = atStage1([1, 2, 3]);
    setHp(m, 1e9);
    const start = roundStartTick(d3, Y1.deadlineRound);
    const r = stepUntil(m, x => x.tick === start, 10_000);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'yeoksinSplit', stage: 1 }));
    expect(seatsOf(m)).toEqual([1, 2, 3]);
  });

  test('the shared hp reaching 0 kills every copy on that tick, rewards once, names the finishing seat', () => {
    const m = atStage1([1, 2, 3]);
    splitAtThreshold(m);
    setHp(m, 1);
    arm(m, 3);
    const coins1 = m.lanes[1]!.coins;
    const r = stepUntil(m, x => x.events.some(e => e.type === 'yeoksinKilled'));
    expect(seatsOf(m)).toEqual([]);
    for (const s of [1, 2]) expect(r.lanes[s]!.events).toContainEqual({ type: 'kill', enemyId: -1 });
    const killed = r.events.filter(e => e.type === 'yeoksinKilled');
    expect(killed).toEqual([{ type: 'yeoksinKilled', stage: 1, seat: 3, topSeat: expect.any(Number) }]);
    const top = (killed[0] as { topSeat: number }).topSeat;
    expect(m.lanes[1]!.coins - coins1).toBe(15 + (top === 1 ? 10 : 0));
    for (const s of [1, 2, 3]) expect(m.lanes[s]!.enemies.some(e => e.id === -1)).toBe(false);
  });

  test('a kill straight through the threshold does not split', () => {
    const m = atStage1([1, 2, 3]);
    m.yeoksin!.enemy.maxHp = 100;
    m.yeoksin!.enemy.hp = 31;
    arm(m, 1);
    const r = stepUntil(m, x => x.events.some(e => e.type === 'yeoksinKilled'));
    expect(r.events.some(e => e.type === 'yeoksinSplit')).toBe(false);
  });

  test("an eliminated seat's copy goes with its lane; a lone survivor keeps one copy", () => {
    const m = atStage1([1, 2, 3]);
    splitAtThreshold(m);
    setHp(m, 1e9);
    step(m, [{ seat: 2, seq: 1, cmd: { type: 'forfeit' } }, { seat: 3, seq: 1, cmd: { type: 'forfeit' } }]);
    expect(seatsOf(m)).toEqual([1]);
    for (const s of [2, 3]) expect(m.lanes[s]!.enemies.some(e => e.id === -1)).toBe(false);
    step(m);
    expect(seatsOf(m)).toEqual([1]);
    expect(m.yeoksin!.enemy.hp).toBe(1e9);
  });

  test('no holding lane: a deadline split with the touring lane just eliminated enters every alive lane', () => {
    const m = atStage1([1, 2, 3]);
    setHp(m, 1e9);
    const start = roundStartTick(d3, Y1.deadlineRound);
    while (m.tick < start) step(m);
    const holder = m.yeoksin!.seat!;
    const r = step(m, [{ seat: holder, seq: 1, cmd: { type: 'forfeit' } }]);
    const alive = [1, 2, 3].filter(s => s !== holder);
    expect(enterSeats(r)).toEqual(alive);
    expect(seatsOf(m)).toEqual(alive);
  });

  test('a 1-player match splits with no enter event and its copy unchanged', () => {
    const m = atStage1([1]);
    const held = m.yeoksin!.enemy;
    const r = splitAtThreshold(m);
    expect(r.events.some(e => e.type === 'yeoksinSplit')).toBe(true);
    expect(enterSeats(r)).toEqual([]);
    expect(yeoksinCopies(m)).toEqual([[1, held]]);
  });

  test('noGate: every copy leaves at the deadline tick', () => {
    const m = atStage1([1, 2, 3], d3, { noGate: true });
    splitAtThreshold(m);
    setHp(m, 1e9);
    stepMatchUntil(m, gateDeadlineTick(d3, 1) + 1, { clearEnemies: true });
    expect(m.yeoksin).toBeNull();
    for (const s of [1, 2, 3]) expect(m.lanes[s]!.enemies.some(e => e.id === -1)).toBe(false);
  });

  test('replaying a split match gives the same hash', () => {
    const run = () => {
      const m = atStage1([1, 2, 3]);
      arm(m, 2);
      splitAtThreshold(m);
      for (let i = 0; i < 300; i++) step(m);
      return matchHash(m);
    };
    expect(run()).toBe(run());
  });
});

describe('yeoksin split view', () => {
  const names = { 1: 'a', 2: 'b', 3: 'c' };
  test('the view marks the split, each new copy lane gets an enter batch, damage lists each seat', () => {
    const m = atStage1([1, 2, 3]);
    const streamer = new MatchStreamer(m);
    m.seats[1]!.yeoksinDamage[0] = 40;
    setHp(m, Math.floor(m.yeoksin!.enemy.maxHp * 0.3));
    clear(m);
    const out = streamer.afterStep(stepMatch(m, []));
    const view = buildTick(m, names, 1);
    expect(view.yeoksin).toMatchObject({ split: true, seat: null, nextSeat: null, damage: [40, 0, 0, 0, 0, 0] });
    for (const s of [2, 3]) expect(out.lanes[s]).toContainEqual(expect.objectContaining({ t: 'enter', id: -1 }));
    expect(out.lanes[1]!.some(e => e.t === 'enter')).toBe(false);
  });
  test('touring, the view is not split and still names the seat', () => {
    const m = atStage1([1, 2, 3]);
    expect(buildTick(m, names, 1).yeoksin).toMatchObject({ split: false, seat: 1, nextSeat: 2 });
  });
  test('a full view mid-split shows a copy in every alive lane', () => {
    const m = atStage1([1, 2, 3]);
    splitAtThreshold(m);
    for (const s of [1, 2, 3]) {
      const full = buildFull(m, 2, { watching: s, names, key: 'k', n: 0 });
      expect(full.yeoksin!.split).toBe(true);
      expect(full.lane.enemies.some(e => e.id === -1 && e.shared)).toBe(true);
    }
  });
  test('a streamed view of a lane that never hits the copy still shows the shared hp, as a fresh full view does', () => {
    const m = atStage1([1, 2, 3]);
    for (const s of [1, 3]) arm(m, s);
    m.yeoksin!.enemy.maxHp = 1e8;
    setHp(m, 0.3e8 + 1000);
    const streamer = new MatchStreamer(m);
    let n = 0;
    const view = applyFull(buildFull(m, 2, { watching: 2, names, key: 'k', n }));
    let split = false;
    for (let i = 0; i < 60 && m.yeoksin; i++) {
      const r = step(m);
      const out = streamer.afterStep(r);
      n++;
      applyTick(view, buildTick(m, names, n));
      applyLane(view, { n, seat: 2, batches: [{ tick: r.tick, events: out.lanes[2]! }] });
      split ||= r.events.some(e => e.type === 'yeoksinSplit');
    }
    expect(split).toBe(true);
    expect(view.lane.enemies.find(e => e.id === -1)!.hp).toBe(m.yeoksin!.enemy.hp);
    // the test driver clears ordinary enemies on the server without a stream event, so compare the 역신 and the top only
    const diff = diffViews(view, applyFull(buildFull(m, 2, { watching: 2, names, key: 'k', n })));
    expect(diff.filter(p => !/^lane\.enemies\[id=\d+\]$/.test(p))).toEqual([]);
  });
  test('a kill mid-split sends a kill event to every copy lane', () => {
    const m = atStage1([1, 2, 3]);
    splitAtThreshold(m);
    const streamer = new MatchStreamer(m);
    setHp(m, 1);
    arm(m, 3);
    let out: ReturnType<MatchStreamer['afterStep']> | null = null;
    for (let i = 0; i < 400 && m.yeoksin; i++) out = streamer.afterStep(step(m));
    for (const s of [1, 2, 3]) expect(out!.lanes[s]).toContainEqual({ t: 'kill', id: -1 });
  });
});
