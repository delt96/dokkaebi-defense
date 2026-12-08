import {
  createMatch, isBigDef, laneSeed, roundStartTick, stepMatch, unitDefFast, type GameData,
} from '@dorandi/logic';
import { centreBlock } from './bigBot';
import { EconDriver } from './econDriver';
import { configData, econPolicy, makeBot, SEATS, STANDARD_CONFIGS } from './econRun';
import { quantile, timeoutMedian } from './report';

export type Grade7Bot = 'target' | 'switch';

export interface Grade7Row {
  seed: number; bot: Grade7Bot; grade7: boolean; seat: number; finished: boolean; endRound: number;
  /** Round of the seat's first grade 7 combine (null: never made). */
  grade7Round: number | null;
  /** A grade 7 is held at the end, and one is on the centre block. */
  holds7: boolean; centred: boolean;
  /** Seconds to kill the round 60 lane boss (null: not killed, or the seat was out before round 60). */
  boss60: number | null;
  reached60: boolean;
}

const MAX_TICKS = 400_000;
const LATE_FROM = 65;

/** One six-seat match on the bot's full-q2 config with defeat on, every seat with the grade 7 policy `grade7`. */
export function grade7Run(data: GameData, seed: number, bot: Grade7Bot, grade7: boolean): Grade7Row[] {
  const c = { ...STANDARD_CONFIGS.find(x => x.name === `${bot}-full-q2`)!, noDefeat: false };
  const d = configData(data, c, seed);
  const match = createMatch(d, seed, SEATS, {});
  const policy = { ...econPolicy(c), grade7 };
  const driver = new EconDriver(match, SEATS.map(s => makeBot(c.bot, laneSeed(seed, s), policy)), c.gamble);
  const made = new Map<number, number>();
  while (match.result === null && match.tick < MAX_TICKS) {
    const r = stepMatch(match, driver.inputs());
    for (const [key, step] of Object.entries(r.lanes)) {
      const s = Number(key);
      if (made.has(s)) continue;
      if (step.events.some(e => e.type === 'combine' && isBigDef(unitDefFast(d, e.defId)))) made.set(s, match.round);
    }
  }
  return SEATS.map(s => {
    const lane = match.lanes[s]!;
    const seatResult = match.result?.seats.find(x => x.seat === s);
    const stat = lane.stats.find(x => x.round === 60);
    const centre = lane.slots[centreBlock(lane)];
    return {
      seed, bot, grade7, seat: s,
      finished: seatResult?.outcome === 'finished',
      endRound: seatResult?.round ?? match.round,
      grade7Round: made.get(s) ?? null,
      holds7: lane.slots.some(u => !!u && isBigDef(unitDefFast(d, u.defId))),
      centred: !!centre && isBigDef(unitDefFast(d, centre.defId)),
      boss60: stat?.bossKillSeconds ?? null,
      reached60: stat !== undefined,
    };
  });
}

const pct = (n: number, of: number) => (of ? `${((n / of) * 100).toFixed(0)}% (${n}/${of})` : '-');

/**
 * One line per bot and grade 7 setting: median grade 7 round over the seats that made one (the share that did apart),
 * finish rate, seats out in rounds 65-70, the round 60 boss kill time (median over seats that reached round 60, a
 * failed kill counted at the round's length), and the finish rate among seats that reached round 65.
 */
export function grade7Markdown(rows: Grade7Row[], data: GameData): string {
  const limit60 = (roundStartTick(data, 61) - roundStartTick(data, 60)) / 20;
  const out = [
    '| 봇 | 7등급 | 판 수 | 자리 | 7등급 완성 중간값 | 완성 비율 | 완주 보유 중 가운데 | 완주율 | 65~70R 탈락 | 60R 보스 시간 중간값(초) | 60R 보스 못 잡음 | 65R 도달 자리 중 완주 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  const keys = [...new Set(rows.map(r => `${r.bot}|${r.grade7}`))];
  for (const k of keys) {
    const rs = rows.filter(r => `${r.bot}|${r.grade7}` === k);
    const seeds = new Set(rs.map(r => r.seed)).size;
    const done = rs.filter(r => r.grade7Round !== null);
    const med = quantile(done.map(r => r.grade7Round!), 0.5);
    const late = rs.filter(r => !r.finished && r.endRound >= LATE_FROM).length;
    const reached = rs.filter(r => r.reached60);
    const boss = timeoutMedian(reached.map(r => r.boss60), limit60);
    const missed = reached.filter(r => r.boss60 === null).length;
    const at65 = rs.filter(r => r.finished || r.endRound >= LATE_FROM);
    const held = rs.filter(r => r.finished && r.holds7);
    out.push(`| ${rs[0]!.bot} | ${rs[0]!.grade7 ? '켬' : '끔'} | ${seeds} | ${rs.length} | ${med === null ? '없음' : `R${med}`} | ${pct(done.length, rs.length)} | ${pct(held.filter(r => r.centred).length, held.length)} | ${pct(rs.filter(r => r.finished).length, rs.length)} | ${late} | ${boss === null ? '-' : boss.toFixed(1)} | ${pct(missed, reached.length)} | ${pct(at65.filter(r => r.finished).length, at65.length)} |`);
  }
  return out.join('\n');
}
