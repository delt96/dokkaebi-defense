import {
  chainHash, createGame, createMatch, laneSeed, loadGameData, step, stepMatch, waveOf,
  type Command, type GameData, type GameEvent, type GameState,
} from '@dorandi/logic';
import { switchBot, type EconPolicy } from '../src/stage3/econBot';
import { EconDriver } from '../src/stage3/econDriver';
import { configData, econPolicy, makeBot, SEATS, STANDARD_CONFIGS } from '../src/stage3/econRun';
import { targetBot } from '../src/stage3/targetBot';

export const hardStage3 = (): GameData => {
  const d = loadGameData('stage3');
  d.balance.defaultDifficulty = 'hard';
  return d;
};

const POLICY: EconPolicy = { quests: true, tame: true, jige: true, hunts: true };

export interface LaneRun { hash: string; state: GameState; log: { round: number; tick: number; events: GameEvent[] }[] }

/**
 * One stage 3 lane to the end with the bot deciding every 10 ticks, no defeat (the limit lifted and a lane boss alive
 * at its round end removed). The hash chains every decision's commands and the final state.
 */
export function laneRun(data: GameData, seed: number, kind: 'target' | 'switch', grade7?: boolean): LaneRun {
  const d = structuredClone(data);
  d.balance.limit = 1e9;
  const s = createGame(d, seed);
  const policy = grade7 === undefined ? POLICY : { ...POLICY, grade7 };
  const bot = kind === 'switch' ? switchBot(seed, policy) : targetBot(seed, { policy });
  let hash = '';
  const log: LaneRun['log'] = [];
  while (s.phase !== 'ended' && s.tick < 400_000) {
    if (s.phase === 'round' && s.tick >= s.roundEndTick && waveOf(s, s.round).type === 'boss') {
      s.enemies = s.enemies.filter(e => !(e.boss && e.hp > 0));
    }
    const cmds: Command[] = s.tick % 10 === 0 ? bot.decide(s) : [];
    if (cmds.length) hash = chainHash(hash, cmds);
    const r = step(s, cmds);
    if (r.events.length) log.push({ round: s.round, tick: s.tick, events: r.events });
  }
  return { hash: chainHash(hash, s), state: s, log };
}

/** A six-seat full-q2 match with defeat on; the hash chains every input and the final match state. */
export function matchHash(data: GameData, seed: number, kind: 'target' | 'switch'): string {
  const c = { ...STANDARD_CONFIGS.find(x => x.name === `${kind}-full-q2`)!, noDefeat: false };
  const d = configData(data, c, seed);
  const m = createMatch(d, seed, SEATS, {});
  const driver = new EconDriver(m, SEATS.map(s => makeBot(c.bot, laneSeed(seed, s), econPolicy(c))), c.gamble);
  let hash = '';
  while (m.result === null && m.tick < 400_000) {
    const inputs = driver.inputs();
    if (inputs.length) hash = chainHash(hash, inputs);
    stepMatch(m, inputs);
  }
  return chainHash(hash, m);
}
