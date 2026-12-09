import { describe, expect, test } from 'vitest';
import {
  applyFull, applyLane, applyMine, applyTick, buildFull, diffViews, loadGameData, matchHash, replayMatch, toWire,
  type Ack, type ClientView, type TickMsg,
} from '@dorandi/logic';
import { placeUnitForTest, spawnEnemyForTest } from '@dorandi/logic/testing';
import { normalBot, type Bot } from '@dorandi/sim/src/bots';
import { spiritSupport } from '@dorandi/sim/src/coop';
import { FakeLink, send, started, tickOnce, ticks, type Started } from './helpers';

/** A client view built only from what the link received, brought up to date on each call. */
function viewer(l: FakeLink): () => ClientView {
  let view = applyFull(l.last('full'));
  let seen = l.sent.length;
  return () => {
    for (const { type, msg } of l.sent.slice(seen)) {
      if (type === 'full') view = applyFull(msg);
      else if (type === 'tick') expect(applyTick(view, msg)).toBe('ok');
      else if (type === 'lane') expect(applyLane(view, msg)).not.toBe('gap');
      else if (type === 'mine') applyMine(view, msg);
      else if (type === 'result') view.result = structuredClone(msg.result);
    }
    seen = l.sent.length;
    return view;
  };
}

function crowd(core: Started['core'], seat: number, n: number): void {
  for (let i = 0; i < n; i++) spawnEnemyForTest(core.match!.lanes[seat]!, 'japgwi', 0, 1e9);
}

/** What a fresh full for this seat would look like right now. */
function serverView(r: Started, seat: number): ClientView {
  const { core } = r;
  return applyFull(buildFull(core.match!, seat, { watching: core.watching[seat]!, names: core.names, key: core.keys[seat]!, n: core.n }));
}

describe('match room', () => {
  test('commands go to the next tick and the mine ack arrives right after that tick', () => {
    const { core, deps, links: [a] } = started(['가']);
    send(core, 'a', 1, 'summon');
    expect(a!.all('mine').length).toBe(0);
    tickOnce(core, deps);
    expect(a!.last('mine')).toMatchObject({ tick: 0, acks: [{ seat: 1, seq: 1, tick: 0, ok: true }], tokens: 3 });
    expect(core.log).toEqual([{ tick: 0, inputs: [{ seat: 1, seq: 1, cmd: { type: 'summon' } }] }]);
  });
  test('a command after the tick closes is logged on the next tick', () => {
    const { core, deps } = started(['가']);
    tickOnce(core, deps); send(core, 'a', 1, 'summon'); tickOnce(core, deps);
    expect(core.log[0]!.tick).toBe(1);
  });
  test('same-tick combine/sell conflict applies once; the rejected one costs nothing', () => {
    const { core, deps, links: [a] } = started(['가']);
    const lane = core.match!.lanes[1]!;
    const s = placeUnitForTest(lane, 'sotlid', 0); const b = placeUnitForTest(lane, 'bujigaengi', 1);
    send(core, 'a', 1, 'combine', { result: 'gamasot', slot: 0, unitId: s.id });
    send(core, 'a', 2, 'sell', { slot: 1, unitId: b.id });
    tickOnce(core, deps);
    expect(a!.last('mine').acks.map((x: Ack) => (x.ok ? 'ok' : x.reason))).toEqual(['ok', 'staleUnit']);
    expect(lane.coins).toBe(0); expect(lane.slots[0]!.defId).toBe('gamasot');
  });
  test('storage commands round-trip: the owner sees its stack and a fresh full agrees', () => {
    const r = started(['가', '나']);
    const { core, deps, links: [a, b] } = r;
    const lane = core.match!.lanes[1]!;
    const ki = placeUnitForTest(lane, 'ki', 0); placeUnitForTest(lane, 'ki', 1); placeUnitForTest(lane, 'gamasot', 2);
    const seeA = viewer(a!);
    send(core, 'a', 1, 'store', toWire({ type: 'store', slot: 0 }, lane).args);
    send(core, 'a', 2, 'storeAll');
    send(core, 'a', 3, 'retrieve', { defId: 'gamasot', slot: 9 });
    send(core, 'a', 4, 'sellStored', { defId: 'ki' });
    send(core, 'a', 5, 'retrieve', { defId: 'ki', slot: 99 });
    tickOnce(core, deps);
    expect(a!.last('mine').acks.map((x: Ack) => (x.ok ? 'ok' : x.reason))).toEqual(['ok', 'ok', 'ok', 'ok', 'badArgs']);
    expect(a!.last('mine').storage).toEqual([{ id: ki.id, defId: 'ki' }]);
    expect(lane.slots[9]!.defId).toBe('gamasot');
    expect(b!.last('mine')?.storage).toBeUndefined();
    ticks(r, 2 + (core.match!.tick % 2));
    expect(diffViews(seeA(), serverView(r, 1))).toEqual([]);
  });
  test('duplicate seq is not re-run; seats come from the connection, not the payload', () => {
    const { core, deps, links: [, b] } = started(['가', '나']);
    send(core, 'a', 1, 'summon'); send(core, 'a', 1, 'summon');
    core.message('b', 'cmd', { seq: 1, type: 'summon', seat: 1 });
    tickOnce(core, deps);
    expect(core.match!.lanes[1]!.tokens).toBe(3);
    expect(b!.last('mine').acks).toEqual([{ seat: 2, seq: 1, tick: 0, ok: false, reason: 'badArgs' }]);
  });
  test('the 21st command in one tick is dropped without an ack', () => {
    const { core, deps, links: [a] } = started(['가']);
    for (let i = 1; i <= 21; i++) send(core, 'a', i, 'helperOpened');
    tickOnce(core, deps);
    expect(a!.last('mine').acks.length).toBe(20);
    expect(core.match!.lanes[1]!.helperOpens).toBe(20);
  });
  test('garbled messages never throw and only well-numbered ones get badArgs (review focus 4)', () => {
    const { core, deps, links: [a] } = started(['가']);
    for (const raw of [null, 'x', { seq: 1.5 }, { seq: 1, type: '__proto__' }, { seq: 2, type: 'move', args: { from: '3', to: 1, unitId: 1, toUnitId: null } }]) core.message('a', 'cmd', raw);
    core.message('a', 'nope', { x: 1 }); core.message('zzz', 'cmd', { seq: 1, type: 'summon' });
    tickOnce(core, deps);
    expect(a!.last('mine').acks.map((x: Ack) => (x.ok ? x.seq : `${x.seq}:${x.reason}`))).toEqual(['1:badArgs', '2:badArgs']);
    tickOnce(core, deps); expect(core.match!.tick).toBe(2);
  });
  test('a 2 s stall runs all 40 ticks and sends 20 numbered updates in order (review focus 2)', () => {
    const { core, deps, links: [a] } = started(['가']);
    deps.clock.t += 2000; core.advance();
    expect(core.match!.tick).toBe(40);
    expect(a!.all('tick').map((m: TickMsg) => m.n)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
  test('initial full + stream equals a new full; a skipped update is answered by resync', () => {
    const { core, deps, links: [a] } = started(['가', '나']);
    let view = applyFull(a!.last('full'));
    let seen = 0;
    const pump = () => { for (const { type, msg } of a!.sent.slice(seen)) {
      if (type === 'tick') applyTick(view, msg); if (type === 'lane') applyLane(view, msg); if (type === 'mine') applyMine(view, msg); }
      seen = a!.sent.length; };
    for (let i = 0; i < 300; i++) { if (i % 37 === 0) send(core, 'a', i / 37 + 1, 'summon'); tickOnce(core, deps); pump(); }
    core.message('a', 'resync', {});
    expect(diffViews(view, applyFull(a!.last('full')))).toEqual([]);
    view = applyFull(a!.last('full')); seen = a!.sent.length;
    tickOnce(core, deps); tickOnce(core, deps); a!.sent.splice(seen);
    tickOnce(core, deps); tickOnce(core, deps);
    expect(applyTick(view, a!.last('tick'))).toBe('gap');
  });
  for (const parity of ['even', 'odd'] as const) {
    test(`a match that ends on an ${parity} tick still sends the last tick and lane before the result`, () => {
      const r = started(['가', '나']);
      const { core, deps, links } = r;
      const views = links.map(viewer);
      const off = parity === 'even' ? 0 : 1;
      ticks(r, 4 + off);
      send(core, 'a', 1, 'forfeit'); tickOnce(core, deps);
      expect(core.match!.seats[1]!.alive).toBe(false);
      tickOnce(core, deps);
      const endTick = core.match!.tick;
      expect(endTick % 2).toBe(off);
      send(core, 'b', 1, 'forfeit'); tickOnce(core, deps);
      expect(core.phase).toBe('result');
      for (const [i, l] of links.entries()) {
        expect(l.sent.at(-1)!.type).toBe('result');
        const view = views[i]!();
        expect(view.clock.phase).toBe('ended');
        expect(view.clock.tick).toBe(endTick);
        expect(diffViews(view, serverView(r, i + 1))).toEqual([]);
      }
    });
  }
  test('watch: spirits follow the lowest living seat when theirs falls', () => {
    const r = started(['가', '나', '다']);
    const { core, deps, links: [, , c] } = r;
    const fulls = (l: FakeLink) => l.all('full').length;

    ticks(r, 3);

    // (2) c forfeits and is moved to the lowest living seat in that same tick
    const cFulls = fulls(c!);
    send(core, 'c', 1, 'forfeit'); tickOnce(core, deps);
    expect(core.match!.seats[3]!.alive).toBe(false);
    expect(fulls(c!)).toBe(cFulls + 1);
    expect(c!.last('full')).toMatchObject({ watching: 1 });
    const view = viewer(c!);

    // (3) a spirit picks another living seat: a full right away, then the stream keeps it exact
    core.message('c', 'watch', { seat: 2 });
    expect(fulls(c!)).toBe(cFulls + 2);
    expect(c!.last('full')).toMatchObject({ watching: 2 });
    expect(core.watching[3]).toBe(2);
    ticks(r, 30 + (core.match!.tick % 2));
    expect(core.match!.tick % 2).toBe(0);
    expect(view().watching).toBe(2);
    expect(diffViews(view(), serverView(r, 3))).toEqual([]);

    // (4) a fallen seat (itself), a missing seat, a string seat and null are all ignored
    for (const payload of [{ seat: 3 }, { seat: 9 }, { seat: '1' }, null]) {
      const before = fulls(c!);
      core.message('c', 'watch', payload);
      expect(fulls(c!), JSON.stringify(payload)).toBe(before);
      expect(core.watching[3]).toBe(2);
    }

    // (5) the watched seat falls: c is moved to seat 1 with a full, and the stream after it stays exact
    const before = fulls(c!);
    send(core, 'b', 1, 'forfeit'); tickOnce(core, deps);
    expect(core.match!.seats[2]!.alive).toBe(false);
    expect(fulls(c!)).toBe(before + 1);
    expect(c!.last('full')).toMatchObject({ watching: 1 });
    expect(core.watching[3]).toBe(1);
    ticks(r, 30 + (core.match!.tick % 2));
    expect(core.match!.tick % 2).toBe(0);
    expect(view().watching).toBe(1);
    expect(diffViews(view(), serverView(r, 3))).toEqual([]);
  });
  test('whole game: 6 normal bots through the room; clients match the server full every 100 ticks; replay matches', () => {
    const names = ['가', '나', '다', '라', '마', '바'];
    const { core, deps, links } = started(names);
    const match = core.match!;
    const ids = new Map<number, string>(links.map((l, i) => [i + 1, l.id]));
    const bots = new Map<number, Bot>(links.map((_, i) => [i + 1, normalBot()]));
    const seqs = new Map<number, number>(links.map((_, i) => [i + 1, 0]));
    const nextSeq = (seat: number) => { const n = seqs.get(seat)! + 1; seqs.set(seat, n); return n; };

    // Each link keeps its own client view, built only from the messages it received.
    const views = new Map<FakeLink, ClientView>();
    const seen = new Map<FakeLink, number>();
    for (const l of links) { views.set(l, applyFull(l.last('full'))); seen.set(l, l.sent.length); }
    const pump = (l: FakeLink) => {
      let view = views.get(l)!;
      for (const { type, msg } of l.sent.slice(seen.get(l)!)) {
        if (type === 'full') view = applyFull(msg);
        else if (type === 'tick') expect(applyTick(view, msg)).toBe('ok');
        else if (type === 'lane') expect(applyLane(view, msg)).not.toBe('gap');
        else if (type === 'mine') applyMine(view, msg);
        else if (type === 'result') view.result = structuredClone(msg.result);
      }
      views.set(l, view);
      seen.set(l, l.sent.length);
    };

    const hashes: [number, string][] = [];
    const mismatches: string[] = [];
    let watchChanges = 0;
    while (core.phase === 'playing') {
      const t = match.tick;
      if (t % 10 === 0) {
        for (const seat of match.ring) {
          if (match.seats[seat]!.alive) {
            for (const cmd of bots.get(seat)!.decide(match.lanes[seat]!)) {
              const w = toWire(cmd, match.lanes[seat]!);
              send(core, ids.get(seat)!, nextSeq(seat), w.type, w.args);
            }
          } else {
            const cmd = spiritSupport(match, seat);
            if (cmd && cmd.type === 'support') send(core, ids.get(seat)!, nextSeq(seat), 'support', { target: cmd.target });
          }
        }
      }
      if (t === 3000) send(core, 'f', nextSeq(6), 'forfeit');
      if (t === 4000 || t === 6000) {
        const before = views.get(links[5]!)!.watching;
        core.message('f', 'watch', { seat: t === 4000 ? 2 : 3 });
        pump(links[5]!);
        if (views.get(links[5]!)!.watching !== before) watchChanges++;
      }
      tickOnce(core, deps);
      for (const l of links) pump(l);
      if (match.tick % 100 === 0) {
        hashes.push([match.tick, matchHash(match)]);
        for (const l of links) {
          const view = views.get(l)!;
          const fresh = applyFull(buildFull(match, view.me.seat, { watching: view.watching, names: core.names, key: view.me.key, n: core.n }));
          const diff = diffViews(view, fresh);
          if (diff.length > 0) mismatches.push(`tick ${match.tick} seat ${view.me.seat}: ${diff.slice(0, 5).join(', ')}`);
        }
        expect(mismatches.slice(0, 3)).toEqual([]);
      }
    }
    if (match.tick % 100 !== 0) hashes.push([match.tick, matchHash(match)]);

    expect(core.phase).toBe('result');
    for (const l of links) {
      const view = views.get(l)!;
      expect(view.clock.phase).toBe('ended');
      expect(diffViews(view, serverView({ core, deps, links }, view.me.seat))).toEqual([]);
    }
    expect(match.seats[6]!.alive).toBe(false);
    expect(watchChanges).toBeGreaterThan(0);
    for (const l of links) expect(l.last('result')).toEqual({ result: match.result });
    expect(core.log.length).toBeGreaterThan(0);

    const replayed = replayMatch(loadGameData('stage2'), match.seed, match.ring, core.log);
    const firstDiff = replayed.findIndex((h, i) => h[0] !== hashes[i]?.[0] || h[1] !== hashes[i]?.[1]);
    const diffTick = firstDiff < 0 ? (replayed.length === hashes.length ? null : Math.min(replayed.length, hashes.length)) : replayed[firstDiff]![0];
    expect(diffTick, `replay first differs at tick ${diffTick}`).toBeNull();
  }, 300_000);
});

describe('peek', () => {
  const danger = (core: Started['core']) => core.match!.data.coop!.danger;
  test('a living seat peeks at a living lane, keeps its own mine stream, and comes back by pressing its own seat', () => {
    const r = started(['가', '나', '다']);
    const { core, deps, links: [a] } = r;
    ticks(r, 3);
    core.message('a', 'watch', { seat: 2 });
    expect(core.watching[1]).toBe(2);
    expect(a!.last('full')).toMatchObject({ watching: 2, me: { seat: 1 } });
    const view = viewer(a!);
    send(core, 'a', 1, 'summon'); tickOnce(core, deps);
    expect(a!.last('mine')).toMatchObject({ acks: [{ seat: 1, seq: 1, ok: true }] });
    ticks(r, 30 + (core.match!.tick % 2));
    expect(view().watching).toBe(2);
    expect(diffViews(view(), serverView(r, 1))).toEqual([]);
    core.message('a', 'watch', { seat: 1 });
    expect(a!.last('full')).toMatchObject({ watching: 1 });
    const logged = core.log.length;
    core.message('a', 'watch', { seat: 3 }); core.message('a', 'watch', { seat: 1 }); ticks(r, 2);
    expect(core.log.length).toBe(logged);
  });
  test('watch to the lane already on screen, a fallen seat, or an unknown seat sends no full', () => {
    const r = started(['가', '나', '다']);
    const { core, deps, links: [a] } = r;
    const fulls = () => a!.all('full').length;
    ticks(r, 3);
    core.message('a', 'watch', { seat: 1 });
    expect(fulls()).toBe(1);
    core.message('a', 'watch', { seat: 2 });
    const after = fulls();
    core.message('a', 'watch', { seat: 2 });
    expect(fulls()).toBe(after);
    send(core, 'c', 1, 'forfeit'); tickOnce(core, deps);
    expect(core.match!.seats[3]!.alive).toBe(false);
    for (const payload of [{ seat: 3 }, { seat: 9 }, { seat: '2' }, null]) {
      core.message('a', 'watch', payload);
      expect(fulls(), JSON.stringify(payload)).toBe(after);
    }
    expect(core.watching[1]).toBe(2);
  });
  test('refused at the danger count of own enemies, allowed one below', () => {
    const r = started(['가', '나', '다']);
    const { core, links: [a] } = r;
    crowd(core, 1, danger(core) - 1); core.message('a', 'watch', { seat: 2 });
    expect(core.watching[1]).toBe(2);
    core.message('a', 'watch', { seat: 1 });
    crowd(core, 1, 1);
    const fulls = a!.all('full').length;
    core.message('a', 'watch', { seat: 2 });
    expect(core.watching[1]).toBe(1);
    expect(a!.last('notice')).toEqual({ kind: 'peekRefused' });
    expect(a!.all('full').length).toBe(fulls);
  });
  test('sent back with a reason: own lane reaches danger, then the watched lane falls', () => {
    const r = started(['가', '나', '다']);
    const { core, deps, links: [a] } = r;
    core.message('a', 'watch', { seat: 2 }); crowd(core, 1, danger(core)); tickOnce(core, deps);
    expect(core.watching[1]).toBe(1);
    expect(a!.all('notice').at(-1)).toEqual({ kind: 'peekBack', reason: 'danger', seat: 2 });
    expect(a!.last('full')).toMatchObject({ watching: 1 });
    const types = a!.sent.map(m => m.type);
    expect(types.lastIndexOf('notice')).toBeLessThan(types.lastIndexOf('full'));

    const r2 = started(['가', '나', '다']);
    const { core: c2, deps: d2, links: [a2] } = r2;
    c2.message('a', 'watch', { seat: 2 });
    send(c2, 'b', 1, 'forfeit'); tickOnce(c2, d2);
    expect(c2.watching[1]).toBe(1);
    expect(a2!.all('notice').at(-1)).toEqual({ kind: 'peekBack', reason: 'fallen', seat: 2 });
    expect(a2!.last('full')).toMatchObject({ watching: 1 });
  });
  test('a peeking seat that falls becomes a spirit still watching that lane (no peekBack)', () => {
    const r = started(['가', '나', '다']);
    const { core, deps, links: [a] } = r;
    core.message('a', 'watch', { seat: 2 });
    send(core, 'a', 1, 'forfeit'); tickOnce(core, deps);
    expect(core.match!.seats[1]!.alive).toBe(false);
    expect(core.watching[1]).toBe(2);
    expect(a!.all('notice').some(n => n.kind === 'peekBack')).toBe(false);
  });
  test('a spirit watching another lane still receives that lane\'s note events', () => {
    const r = started(['가', '나', '다']);
    const { core, deps, links: [a] } = r;
    send(core, 'a', 1, 'forfeit'); tickOnce(core, deps);
    expect(core.match!.seats[1]!.alive).toBe(false);
    core.message('a', 'watch', { seat: 2 });
    (core as any).pending.get(2).push({ tick: 0, events: [{ t: 'note', ev: { type: 'gambleCoins' } }] });
    ticks(r, 2);
    expect(a!.last('lane').seat).toBe(2);
    const batches = a!.last('lane').batches as { events: { t: string }[] }[];
    expect(batches.some(b => b.events.some(e => e.t === 'note'))).toBe(true);
  });
  test('rejoin while peeking starts on the own lane', () => {
    const r = started(['가', '나', '다']);
    const { core, deps } = r;
    core.message('a', 'watch', { seat: 2 });
    const a2 = new FakeLink('a2');
    core.join(a2, { rejoinKey: core.keys[1] });
    expect(core.watching[1]).toBe(1);
    tickOnce(core, deps);
    expect(a2.last('full')).toMatchObject({ watching: 1 });
  });
});
