// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildFull, createMatch, loadGameData, roundStartTick, type FullMsg } from '@dorandi/logic';
import { jumpToTick, placeUnitForTest, stepMatchUntil, withoutMarketLock } from '@dorandi/logic/testing';
import { NetClient } from '../src/net/NetClient';
import { NetDriver } from '../src/net/NetDriver';
import { gameAudio } from '../src/audio/engine';
import { watchSupport } from '../src/online/models';
import { PEEK_REFUSED_TEXT } from '../src/online/peek';
import { onlineActions } from '../src/online/spirit';
import { mountUi } from '../src/ui/mount';
import { FakeRoom, STAGE_HTML, data, key, press } from './fixtures/net';

class FakeScene {
  selectedId: number | null = null;
  storageCovered = false;
  pulseHeld = false;
  shakeJangseung = false;
  reduceEffects = false;
  onFrame?: () => void;
  onToast?: (text: string, color: number) => void;
  onSelect(): void {}
  onEvents(): void {}
  showGambleResult(_tier?: string, _text?: string, _unitId?: number): void {}
  showGambleNotice(): void {}
  showBirth = vi.fn();
  hideBirth = vi.fn();
  setNoticeSpan = vi.fn();
}

let clock = 1000;
const listeners: [string, EventListenerOrEventListenerObject][] = [];
beforeEach(() => {
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
    listeners.push([type, fn]);
    add(type, fn, o);
  });
  document.body.innerHTML = STAGE_HTML;
  clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.spyOn(gameAudio, 'play').mockImplementation(() => {});
});
afterEach(() => {
  for (const [type, fn] of listeners.splice(0)) window.removeEventListener(type, fn);
  vi.restoreAllMocks();
});

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const DANGER = data.coop!.danger;

function peekFull(watching: number, ownCount?: number): { full: FullMsg; unitId: number } {
  const match = createMatch(data, 7, [1, 2, 3, 4]);
  placeUnitForTest(match.lanes[2]!, 'sotlid', 0);
  stepMatchUntil(match, 700);
  const full = buildFull(match, 1, { watching, names: { 1: '하나', 2: 'two', 3: '셋', 4: '넷' }, key: 'k', n: 0 });
  full.rows = full.rows.map(r => (r.seat === 4 ? { ...r, status: 'spirit' as const } : r.seat === 1 && ownCount !== undefined ? { ...r, count: ownCount } : r));
  const unitId = match.lanes[2]!.slots.find(s => s)!.id;
  return { full, unitId };
}

function mountOnline(full: FullMsg) {
  const room = new FakeRoom();
  const net = new NetClient(room, full.dataVersion);
  room.emit('full', full);
  watchSupport(net, () => clock);
  const driver = new NetDriver(net, data, () => clock);
  driver.update(16);
  const scene = new FakeScene();
  mountUi(driver, scene as never, {}, { online: true, view: () => net.view, data, actions: onlineActions(net) });
  const frame = (ms = 150): void => { clock += ms; driver.update(16); scene.onFrame?.(); };
  frame();
  return { scene, frame };
}

const rowButtons = (): string[] => Array.from(document.querySelectorAll<HTMLElement>('#left button.lane-row.pickable')).map(b => b.dataset.arg!);

test('a living player can press the other living rows; the own row only while peeking; spirit rows never', () => {
  mountOnline(peekFull(1).full);
  expect(rowButtons()).toEqual(['2', '3']);
  expect($('#left [data-arg="4"]')).toBeNull();
  expect(document.body.textContent).not.toContain('보는 중');
  document.body.innerHTML = STAGE_HTML;
  mountOnline(peekFull(2).full);
  expect(rowButtons()).toEqual(['1', '3']);
  expect($('#left .lane-row.watching')!.tagName).toBe('DIV');
  expect($('#left .lane-row.watching .status')!.textContent).toBe('보는 중');
  expect($('#left .lane-row.me')!.getAttribute('data-action')).toBe('watch');
});

test('at the danger count of own enemies the other rows show blocked', () => {
  mountOnline(peekFull(1, DANGER).full);
  const rows = Array.from(document.querySelectorAll<HTMLElement>('#left button.pickable'));
  expect(rows.map(b => b.dataset.arg)).toEqual(['2', '3']);
  for (const b of rows) {
    expect(b.classList.contains('blocked')).toBe(true);
    expect(b.getAttribute('aria-disabled')).toBe('true');
  }
  document.body.innerHTML = STAGE_HTML;
  mountOnline(peekFull(1, DANGER - 1).full);
  expect(document.querySelectorAll('#left .blocked')).toHaveLength(0);
  expect(document.querySelectorAll('#left [aria-disabled]')).toHaveLength(0);
});

test('while peeking, the own row is never blocked', () => {
  mountOnline(peekFull(2, DANGER).full);
  expect($('#left .lane-row.me')!.classList.contains('blocked')).toBe(false);
});

test('a selected unit on the peeked lane shows a view-only card', () => {
  const { full, unitId } = peekFull(2);
  const { scene, frame } = mountOnline(full);
  scene.selectedId = unitId;
  frame();
  expect($('#bottom')!.textContent).toContain('2번 two의 유닛 · 보기만 할 수 있습니다');
  expect($('#bottom [data-action]')).toBeNull();
  expect($('#bottom')!.textContent).not.toContain('공격');
});

describe('peeking on the battle screen (stage 3)', () => {
  const d3 = withoutMarketLock(loadGameData('stage3'));
  const names = { 1: '하나', 2: 'two', 3: '셋' };

  /** Seat 1 at the start of round 3 with coins to spend; seat 2 has a sotlid at slot 0. */
  function full3(watching: number, ownCount?: number): FullMsg {
    const match = createMatch(d3, 5, [1, 2, 3]);
    jumpToTick(match, roundStartTick(d3, 3) + 1);
    placeUnitForTest(match.lanes[2]!, 'sotlid', 0);
    match.lanes[1]!.coins = 500;
    const full = buildFull(match, 1, { watching, names, key: 'k', n: 0 });
    if (ownCount !== undefined) full.rows = full.rows.map(r => (r.seat === 1 ? { ...r, count: ownCount } : r));
    return full;
  }
  function mount3(full: FullMsg) {
    const room = new FakeRoom();
    const net = new NetClient(room, full.dataVersion);
    room.emit('full', full);
    watchSupport(net, () => clock);
    const driver = new NetDriver(net, d3, () => clock);
    driver.update(16);
    const scene = new FakeScene();
    mountUi(driver, scene as never, {}, { online: true, view: () => net.view, data: d3, actions: onlineActions(net) });
    const frame = (ms = 150): void => { clock += ms; driver.update(16); scene.onFrame?.(); };
    frame();
    return { room, net, driver, scene, frame };
  }
  const row = (seat: number) => $(`#left button.lane-row[data-arg="${seat}"]`);
  const cmds = (room: FakeRoom) => room.sent.filter(s => s.type === 'cmd');
  const watches = (room: FakeRoom) => room.sent.filter(s => s.type === 'watch');
  /** A watch press from any button (the spirit list, the band), as the rows never offer the watched lane. */
  const pressWatch = (seat: number) => {
    const b = document.createElement('button');
    b.dataset.action = 'watch';
    b.dataset.arg = String(seat);
    $('#left')!.append(b);
    press(b);
  };

  test('pressing a row peeks; the band and H come back; H does nothing on the own lane', () => {
    const { room, frame } = mount3(full3(1));
    expect($('#peek-band')!.textContent).toBe('');
    press(row(2));
    expect(room.sent.at(-1)).toEqual({ type: 'watch', msg: { seat: 2 } });
    room.emit('full', full3(2)); frame();
    expect($('#peek-band')!.textContent).toContain('2번 two 고개 보는 중');
    expect($('#peek-band [data-action="watch"]')!.textContent).toBe('내 고개로 H');
    key('KeyH');
    expect(room.sent.at(-1)).toEqual({ type: 'watch', msg: { seat: 1 } });
    room.emit('full', full3(1)); frame();
    const n = room.sent.length;
    key('KeyH');
    expect(room.sent.length).toBe(n);
    expect($('#peek-band')!.textContent).toBe('');
  });

  test('the band button goes back to the own lane', () => {
    const { room } = mount3(full3(2));
    press($('#peek-band [data-action="watch"]'));
    expect(room.sent.at(-1)).toEqual({ type: 'watch', msg: { seat: 1 } });
  });

  test('a press on the lane already watched sends nothing', () => {
    const { room } = mount3(full3(2));
    pressWatch(2);
    expect(watches(room)).toHaveLength(0);
    pressWatch(3);
    expect(watches(room)).toEqual([{ type: 'watch', msg: { seat: 3 } }]);
  });

  test('H works with the market window open', () => {
    const { room } = mount3(full3(2));
    key('KeyB');
    expect($('#win-right .econ-panel')).not.toBeNull();
    key('KeyH');
    expect(room.sent.at(-1)).toEqual({ type: 'watch', msg: { seat: 1 } });
  });

  test('while peeking the right panel stays mine: Space summons, E opens 강화, the market buys', () => {
    const { room } = mount3(full3(2));
    expect($('#right [data-action="summon"]')).not.toBeNull();
    expect($('#right .sv-watch')).toBeNull();
    key('Space');
    expect(room.cmds('summon')).toHaveLength(1);
    key('KeyE');
    expect($('#win-right .upgrades')).not.toBeNull();
    press($('#win-right [data-action="upgrade"]'));
    expect(room.cmds('upgrade')).toHaveLength(1);
    key('KeyB');
    const panel = $('#win-right .econ-panel')!;
    expect(panel.textContent).not.toContain('관전 중에는 살 수 없어요');
    const stake = panel.querySelector<HTMLButtonElement>('[data-action="gambleCoins"]')!;
    expect(stake.disabled).toBe(false);
    press(stake);
    expect(room.cmds('gambleCoins')).toHaveLength(1);
  });

  test('board keys send nothing while peeking', () => {
    const { room, net, scene, frame } = mount3(full3(2));
    scene.selectedId = net.view!.lane.units.find(u => u)!.id;
    frame();
    expect($('#bottom')!.textContent).toContain('2번 two의 유닛');
    for (const code of ['KeyS', 'Delete', 'KeyZ', 'KeyX', 'KeyC', 'KeyM', 'KeyR', 'KeyT', 'KeyA', 'KeyG', 'Tab']) { key(code); frame(); }
    expect(cmds(room)).toHaveLength(0);
    expect($('#storage')!.innerHTML).toBe('');
  });

  test('a blocked row is refused on the spot and nothing is sent', () => {
    const { room, frame } = mount3(full3(1, d3.coop!.danger));
    vi.mocked(gameAudio.play).mockClear();
    press(row(2));
    frame(0);
    expect(watches(room)).toHaveLength(0);
    expect($('#slot-say')!.textContent).toBe(PEEK_REFUSED_TEXT);
    expect(gameAudio.play).toHaveBeenCalledWith('error');
  });

  test('a blocked player can still go back to the own lane', () => {
    const { room } = mount3(full3(2, d3.coop!.danger));
    key('KeyH');
    expect(room.sent.at(-1)).toEqual({ type: 'watch', msg: { seat: 1 } });
  });

  test('a peekBack notice shows its reason; a peekRefused notice is a refusal', () => {
    const { room, frame } = mount3(full3(2));
    room.emit('notice', { kind: 'peekBack', reason: 'danger', seat: 2 });
    room.emit('full', full3(1));
    frame();
    expect(document.body.textContent).toContain('내 고개 잡귀가 많아 돌아왔습니다');
    vi.mocked(gameAudio.play).mockClear();
    room.emit('notice', { kind: 'peekRefused' });
    frame(0);
    expect($('#slot-say')!.textContent).toBe(PEEK_REFUSED_TEXT);
    expect(gameAudio.play).toHaveBeenCalledWith('error');
  });

  test('the own tame chance never puts a T button on the peeked lane (enemy ids repeat across lanes)', () => {
    const match = createMatch(d3, 5, [1, 2, 3]);
    stepMatchUntil(match, 700);
    const full = buildFull(match, 1, { watching: 2, names, key: 'k', n: 0 });
    const enemy = full.lane.enemies[0]!;
    full.mine.econ!.tame = [{
      enemyId: enemy.id, defId: enemy.defId, unit: 'sotlid', cost: { coins: 1 }, needs: null, chance: 0.5, readyTick: 0, deadlineTick: 1e9, why: null,
    }];
    mount3(full);
    expect($('#tame-anchor')!.innerHTML).toBe('');
  });

  test('a hunt chip stays while peeking, without health, though its enemy id is not on the lane on screen', () => {
    const full = full3(2);
    const target = d3.economy!.hunts!.targets[0]!;
    full.mine.econ!.hunts = [{
      enemy: target.enemy, fromRound: 1, level: 1, best: 0, hp: 100, fee: 10, reward: { coins: 10, buckwheat: 0 },
      enemyId: 9999, deadlineTick: full.clock.tick + 400, readyTick: 0, last: null, why: null,
    }];
    mount3(full);
    const chip = $('#econ-bottom')!.textContent!;
    expect(chip).toContain('초 남음');
    expect(chip).not.toContain('체력');
  });

  /** Every open cell of the board filled with a sotlid (ids from 900). */
  const fillBoard = (b: { units: ({ id: number; defId: string } | null)[]; open: boolean[] }) => {
    b.units = b.units.map((u, i) => (b.open[i] ? u ?? { id: 900 + i, defId: 'sotlid' } : u));
  };

  test('the summon button follows the own board while peeking, not the watched one', () => {
    const fullPeeked = full3(2);
    fullPeeked.mine.tokens = 3;
    fillBoard(fullPeeked.lane);
    mount3(fullPeeked);
    expect($('#right [data-action="summon"]')!.hasAttribute('disabled')).toBe(false);
    expect($('#right .need-slot')).toBeNull();
    document.body.innerHTML = STAGE_HTML;
    const fullMine = full3(2);
    fullMine.mine.tokens = 3;
    fillBoard(fullMine.mine);
    mount3(fullMine);
    expect($('#right [data-action="summon"]')!.hasAttribute('disabled')).toBe(true);
    expect($('#right .need-slot')!.textContent).toBe('빈칸 필요');
  });

  test.each([[2, false], [1, true]])('watching %i: a drawn unit is marked on the board -> %s', (watching, marked) => {
    const full = full3(watching);
    const unitId = full.lane.units.find(u => u)?.id ?? 77;
    const { room, net, scene, frame } = mount3(full);
    const shown = vi.spyOn(scene, 'showGambleResult');
    const view = net.view!;
    const ev = { type: 'gambleUnit', table: 'small', buckwheatCost: 1, consolation: 0, jige: false, result: 1, defId: 'sotlid', unitId };
    room.emit('lane', { n: view.n, seat: watching, batches: [{ tick: view.lane.tick + 1, events: [{ t: 'note', ev }] }] });
    for (let i = 0; i < 12; i++) frame();
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown.mock.calls[0]![2]).toBe(marked ? unitId : undefined);
  });

  const gambleNote = { t: 'note', ev: { type: 'gambleCoins', stake: 10, multiplier: 2, payout: 20 } };

  test('my own gamble rolls while peeking', () => {
    const { room, net, frame } = mount3(full3(2));
    key('KeyB');
    const view = net.view!;
    room.emit('lane', { n: view.n, seat: 2, batches: [{ tick: view.lane.tick + 1, events: [gambleNote] }] });
    frame();
    expect(gameAudio.play).toHaveBeenCalledWith('dice');
    expect($('#win-right .gamble-reveal.rolling')).not.toBeNull();
  });

  test('a roll keeps going across a switch to another lane', () => {
    const { room, net, frame } = mount3(full3(1));
    key('KeyB');
    const view = net.view!;
    room.emit('lane', { n: view.n, seat: 1, batches: [{ tick: view.lane.tick + 1, events: [gambleNote] }] });
    frame();
    expect($('#win-right .gamble-reveal.rolling')).not.toBeNull();
    room.emit('full', full3(2));
    frame();
    expect($('#win-right .gamble-reveal.rolling')).not.toBeNull();
  });

  test('the return reason stays on the band spot for 2.5 s even when a fallen banner holds the top slot', () => {
    const { room, net, frame } = mount3(full3(2));
    const view = net.view!;
    view.rows = view.rows.map(r => (r.seat === 2 ? { ...r, status: 'spirit' as const, cause: 'limit' as const, eliminatedTick: view.clock.tick } : r));
    frame();
    expect($('#round-banner')!.textContent).toContain('2 two 님이 쓰러졌습니다');
    room.emit('notice', { kind: 'peekBack', reason: 'fallen', seat: 2 });
    room.emit('full', full3(1));
    frame();
    expect($('#peek-band')!.textContent).toContain('2번 two 고개가 뚫려 돌아왔습니다');
    expect($('#peek-band button')).toBeNull();
    frame(2000);
    expect($('#peek-band')!.textContent).toContain('고개가 뚫려 돌아왔습니다');
    frame(1000);
    expect($('#peek-band')!.textContent).toBe('');
  });

  test('peeking again clears the return reason', () => {
    const { room, frame } = mount3(full3(2));
    room.emit('notice', { kind: 'peekBack', reason: 'danger', seat: 2 });
    room.emit('full', full3(1));
    frame();
    expect($('#peek-band')!.textContent).toContain('내 고개 잡귀가 많아 돌아왔습니다');
    room.emit('full', full3(2));
    frame();
    expect($('#peek-band')!.textContent).toContain('고개 보는 중');
    expect($('#peek-band')!.textContent).not.toContain('돌아왔습니다');
  });

  test('T while peeking says where to tame and sends nothing', () => {
    const match = createMatch(d3, 5, [1, 2, 3]);
    stepMatchUntil(match, 700);
    const full = buildFull(match, 1, { watching: 2, names, key: 'k', n: 0 });
    const enemy = full.lane.enemies[0]!;
    full.mine.econ!.tame = [{
      enemyId: enemy.id, defId: enemy.defId, unit: 'sotlid', cost: { coins: 1 }, needs: null, chance: 0.5, readyTick: 0, deadlineTick: 1e9, why: null,
    }];
    const { room, frame } = mount3(full);
    vi.mocked(gameAudio.play).mockClear();
    key('KeyT');
    frame(0);
    expect($('#slot-say')!.textContent).toBe('내 고개에서 길들일 수 있습니다');
    expect(gameAudio.play).toHaveBeenCalledWith('error');
    expect(cmds(room)).toHaveLength(0);
  });

  test('the gamble history looks up cells on the own board while peeking', () => {
    const full = full3(2);
    const cell = full.mine.units.findIndex((u, i) => !u && full.mine.open[i]);
    full.mine.units[cell] = { id: 901, defId: 'sotlid' };
    const { room, net, frame } = mount3(full);
    key('KeyB');
    const view = net.view!;
    const ev = { type: 'gambleUnit', table: 'small', defId: 'sotlid', unitId: 901, consolation: 0, jige: false };
    room.emit('lane', { n: view.n, seat: 2, batches: [{ tick: view.lane.tick + 1, events: [{ t: 'note', ev }] }] });
    for (let i = 0; i < 12; i++) frame();
    press($('#win-right .gamble-history-toggle')!);
    frame();
    expect($('#win-right .gamble-history')!.textContent).toContain('칸 보기');
  });

  test('the dex marks materials by the own board while peeking, not the watched one', () => {
    const { frame } = mount3(full3(2));
    const open = document.createElement('button');
    open.dataset.action = 'openDex';
    $('#left')!.append(open);
    press(open);
    frame();
    const chips = Array.from(document.querySelectorAll('#modal .dex-mats'));
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.some(c => c.textContent!.includes('✓'))).toBe(false);
  });
});
