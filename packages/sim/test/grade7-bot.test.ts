import { describe, expect, test } from 'vitest';
import {
  applyCommand, blockCells, coverOwners, createGame, isBigDef, laneOf, loadGameData, unitDefFast,
  type Command, type GameState,
} from '@dorandi/logic';
import { forceRound, placeUnitForTest } from '@dorandi/logic/testing';
import { emptyOpenSlots, followBoss, normalBot, placementFix } from '../src/bots';
import { bigRoom, centreBlock, centreMove } from '../src/stage3/bigBot';
import { combineGainAll, prepareRound } from '../src/stage3/combineGain';
import { GRADE7_FROM, targetBot } from '../src/stage3/targetBot';
import { shredPlacement } from '../src/stage3/shred';
import { auraPlacement } from '../src/stage3/synergy';
import { grade7Markdown, grade7Run } from '../src/stage3/grade7';
import { hardStage3, laneRun, matchHash } from './grade7-runs';

const d3 = loadGameData('stage3');
const BIG = 'cheonhadaejanggun';
const MATS = ['bihyeongrang', 'bangmangidokkaebi', 'gamtudokkaebi'];
const FILLER = d3.units.find(u => u.grade === 2 && !u.hidden)!.id;
const POLICY = { quests: true, tame: true, jige: true, hunts: true };

function board(round: number, units: [string, number][], fill = false): GameState {
  const s = createGame(d3, 1);
  forceRound(s, round);
  s.coins = 500;
  s.buckwheat = 5;
  s.tokens = 0;
  for (const [id, i] of units) placeUnitForTest(s, id, i);
  if (fill) for (let i = 0; i < s.slots.length; i++) if (!s.slots[i]) placeUnitForTest(s, FILLER, i);
  return s;
}

function apply(s: GameState, cmds: Command[]): void {
  for (const c of cmds) expect(applyCommand(s, c, []), JSON.stringify(c)).toBeNull();
}

const bigAt = (s: GameState) => s.slots.findIndex(u => u?.defId === BIG);

describe('grade 7 bot helpers', () => {
  test('the centre block is anchor 8', () => {
    expect(centreBlock(createGame(d3, 1))).toBe(8);
  });

  test('bigRoom makes a free 2x2 block on a full board with the materials apart, selling no grade 6', () => {
    const s = board(51, [[MATS[0]!, 0], [MATS[1]!, 5], [MATS[2]!, 23]], true);
    const sixes = () => s.slots.filter(u => u && unitDefFast(d3, u.defId).grade >= 6).length;
    const room = bigRoom(s, BIG)!;
    expect(room).not.toBeNull();
    expect(room.length).toBeGreaterThan(0);
    apply(s, room);
    expect(sixes()).toBe(3);
    apply(s, [{ type: 'combine', result: BIG }]);
    expect(bigAt(s)).toBeGreaterThanOrEqual(0);
  });

  test('bigRoom is empty when a block is already free and null without the materials', () => {
    const s = board(51, MATS.map((m, i) => [m, i] as [string, number]));
    expect(bigRoom(s, BIG)).toEqual([]);
    expect(bigRoom(board(51, [[MATS[0]!, 0]]), BIG)).toBeNull();
  });

  test('bigRoom never sells a protected unit', () => {
    const s = board(51, [[MATS[0]!, 0], [MATS[1]!, 5], [MATS[2]!, 23]], true);
    const protect = new Set(s.slots.map((u, i) => (u && u.defId === FILLER ? i : -1)).filter(i => i >= 0));
    const room = bigRoom(s, BIG, protect);
    expect(room?.some(c => c.type === 'sell') ?? false).toBe(false);
  });

  test('centreMove sends a 2x2 unit to block 8 and leaves it when another 2x2 unit is there', () => {
    const s = board(55, []);
    placeUnitForTest(s, BIG, 0);
    expect(centreMove(s)).toEqual({ type: 'move', from: 0, to: 8 });
    apply(s, [centreMove(s)!]);
    expect(bigAt(s)).toBe(8);
    expect(centreMove(s)).toBeNull();
    const two = board(55, []);
    placeUnitForTest(two, BIG, 8);
    placeUnitForTest(two, BIG, 0);
    expect(centreMove(two)).toBeNull();
  });

  test('free-cell helpers skip the cells under a 2x2 unit and never move it', () => {
    const s = board(55, []);
    placeUnitForTest(s, BIG, 0);
    const covered = blockCells(laneOf(s), 0)!;
    expect(emptyOpenSlots(s).some(i => covered.includes(i))).toBe(false);
    expect(placementFix(s)).toBeNull();
    placeUnitForTest(s, 'gireumteul', 2);
    const fix = placementFix(s);
    if (fix?.type === 'move') expect(covered).not.toContain(fix.to);
    for (const c of followBoss(s)) if (c.type === 'move') expect(covered).not.toContain(c.to);
  });

  test('shred and aura placement measure from the 2x2 footprint and never aim at a covered cell', () => {
    const s = board(55, [['yaktanggi', 23]]);
    placeUnitForTest(s, BIG, 0);
    const move = shredPlacement(s, 23, 'magical');
    if (move) expect(blockCells(laneOf(s), 0)).not.toContain(move.to);
    // edge cell 22 is within the aura radius of cell 15 of the block at 8 but not of its anchor
    const aura = d3.units.find(u => u.grade <= 5 && u.skills.some(k => k.trigger.kind === 'aura' && k.effects.some(e => e.kind === 'auraAttackPower' && e.damageType === 'magical')))!;
    const a = board(55, [[aura.id, 22]]);
    placeUnitForTest(a, BIG, 8);
    expect(auraPlacement(a)).toBeNull();
  });

  test('normal bot never picks a 2x2 recipe', () => {
    const s = board(55, MATS.map((m, i) => [m, i] as [string, number]));
    expect(normalBot().decide(s).some(c => c.type === 'combine' && c.result === BIG)).toBe(false);
  });

  test('combine gain skips the locked grade 7 and prepares it when unlocked', () => {
    expect(combineGainAll(d3, { seeds: 1, results: [BIG] })).toEqual([]);
    const open = structuredClone(d3);
    open.balance.grade7FromRound = 0;
    const s = prepareRound(open, MATS, 1, BIG);
    const at = bigAt(s);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(blockCells(laneOf(s), at)).not.toBeNull();
  });
});

describe('grade 7 target bot', () => {
  const bot = (grade7: boolean) => targetBot(1, { policy: { ...POLICY, grade7 } });

  test('from round 30 it aims at the grade 7; off it never does', () => {
    expect(GRADE7_FROM).toBe(30);
    const s = board(GRADE7_FROM, []);
    const on = bot(true);
    on.decide(s);
    expect(MATS).toContain(on.currentTarget());
    const ready = board(GRADE7_FROM, MATS.map((m, i) => [m, i] as [string, number]));
    const all = bot(true);
    all.decide(ready);
    expect(all.currentTarget()).toBe(BIG);
    const early = bot(true);
    early.decide(board(GRADE7_FROM - 1, []));
    expect(early.currentTarget()).not.toBe(BIG);
    const off = bot(false);
    off.decide(s);
    expect(off.currentTarget()).not.toBe(BIG);
  });

  test('waits for round 51, then clears a block and combines in one decision', () => {
    const units: [string, number][] = [[MATS[0]!, 0], [MATS[1]!, 5], [MATS[2]!, 23]];
    const locked = board(50, units, true);
    const b50 = bot(true);
    expect(b50.decide(locked).some(c => c.type === 'combine' && c.result === BIG)).toBe(false);
    const s = board(51, units, true);
    const b = bot(true);
    const cmds = b.decide(s);
    expect(cmds.some(c => c.type === 'combine' && c.result === BIG)).toBe(true);
    for (const c of cmds) applyCommand(s, c, []);
    expect(bigAt(s)).toBeGreaterThanOrEqual(0);
    for (let k = 0; k < 3 && bigAt(s) !== 8; k++) for (const c of b.decide(s)) applyCommand(s, c, []);
    expect(bigAt(s)).toBe(8);
  });

  test('off, it never combines the grade 7 even with the materials after round 51', () => {
    const s = board(55, MATS.map((m, i) => [m, i] as [string, number]));
    expect(bot(false).decide(s).some(c => c.type === 'combine' && c.result === BIG)).toBe(false);
  });
});

describe('grade 7 in whole games', () => {
  const hard = hardStage3();

  test('one lane with grade7 on: the grade 7 is made from round 51 and ends on block 8', () => {
    const run = laneRun(hard, 2, 'target', true);
    const made = run.log.flatMap(l => l.events.filter(e => e.type === 'combine' && isBigDef(unitDefFast(hard, e.defId))).map(() => l.round));
    expect(made.length).toBeGreaterThan(0);
    for (const r of made) expect(r).toBeGreaterThanOrEqual(51);
    const s = run.state;
    expect(s.slots[8]?.defId).toBe(BIG);
    expect(coverOwners(s).filter(o => o === 8).length).toBe(4);
  }, 120_000);

  // hashes taken at 3e36c91 (before the grade 7 bot) with the same helpers
  test('grade7 off plays exactly as before on lanes', async () => {
    const golden: ['target' | 'switch', number, string][] = [
      ['target', 1, '26d78c22'], ['target', 2, 'ecd43e45'], ['target', 3, '29f4bdc1'],
      ['switch', 1, 'c00071b7'], ['switch', 2, '2f570878'], ['switch', 3, 'b1955fee'],
    ];
    for (const [kind, seed, hash] of golden) {
      expect(laneRun(hard, seed, kind, false).hash, `${kind} ${seed}`).toBe(hash);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(laneRun(hard, seed, kind).hash, `${kind} ${seed} default`).toBe(hash);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }, 300_000);

  test('grade7 off plays exactly as before in six-seat matches', async () => {
    // The final match state in the hash carries the data, so the grade 7 stats the golden was taken with are pinned;
    // a grade7-off match never builds the grade 7, so its stats cannot change the play.
    // Re-taken when the stage 3 yeoksin split reached main: with only main's logic files reverted the old values came back.
    const golden = structuredClone(hard);
    const big = golden.units.find(u => u.id === BIG)!;
    big.factor = 4.36;
    big.skills = [{ trigger: { kind: 'always' }, effects: [{ kind: 'splash', radius: 1.5, mult: 0.5 }] }];
    expect(matchHash(golden, 1, 'target')).toBe('b88441d6');
    // vitest's worker RPC times out after a fixed 60 s; two matches in one synchronous block can pass that under load
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(matchHash(golden, 1, 'switch')).toBe('6b3e1c9c');
  }, 300_000);

  test('grade7Run gives a row per seat and the markdown has an off and an on line per bot', async () => {
    const off = grade7Run(hard, 1, 'target', false);
    await new Promise(resolve => setTimeout(resolve, 0));
    const on = grade7Run(hard, 1, 'target', true);
    expect(off.length).toBe(6);
    expect(on.length).toBe(6);
    for (const r of off) expect(r.grade7Round).toBeNull();
    for (const r of on) if (r.grade7Round !== null) expect(r.grade7Round).toBeGreaterThanOrEqual(51);
    const md = grade7Markdown([...off, ...on], hard);
    expect(md.split('\n').filter(l => l.startsWith('| target')).length).toBe(2);
  }, 300_000);
});
