// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildFull, createMatch, type FullMsg } from '@dorandi/logic';
import { placeUnitForTest, stepMatchUntil } from '@dorandi/logic/testing';
import { NetClient } from '../src/net/NetClient';
import { NetDriver } from '../src/net/NetDriver';
import { gameAudio } from '../src/audio/engine';
import { watchSupport } from '../src/online/models';
import { onlineActions } from '../src/online/spirit';
import { mountUi } from '../src/ui/mount';
import { FakeRoom, STAGE_HTML, data } from './fixtures/net';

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
  showGambleResult(): void {}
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
