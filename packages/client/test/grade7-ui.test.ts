// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { createGame, loadGameData, type GameState } from '@dorandi/logic';
import { forceRound, placeUnitForTest } from '@dorandi/logic/testing';
import { boardMarks, helperModel, nextCombines, nextPick, rejectText, unitCard } from '../src/ui/models';
import { dexHtml } from '../src/ui/dex';
import { unitDetailsHtml } from '../src/ui/panels';

const d3 = loadGameData('stage3');
const BIG = 'cheonhadaejanggun';
const MATS = ['bihyeongrang', 'bangmangidokkaebi', 'gamtudokkaebi'];

function board(round: number, cells = [8, 9, 14]): GameState {
  const s = createGame(d3, 1);
  forceRound(s, round);
  s.open.fill(true);
  s.coins = 500;
  s.buckwheat = 5;
  cells.forEach((c, i) => placeUnitForTest(s, MATS[i]!, c));
  return s;
}

const row = (s: GameState) => helperModel(s).find(i => i.recipe === BIG);

describe('refusal texts', () => {
  test('the three grade 7 refusals, the lock number read from data', () => {
    expect(rejectText('locked', d3)).toBe('🔒 51라운드부터');
    expect(rejectText('noBigSlot')).toBe('빈 2×2 자리가 없어 7등급을 만들 수 없어요');
    expect(rejectText('blocked')).toBe('7등급 자리를 침범해요');
    const later = { ...d3, balance: { ...d3.balance, grade7FromRound: 60 } };
    expect(rejectText('locked', later)).toBe('🔒 60라운드부터');
  });
});

describe('helper list', () => {
  test('round 50 with all materials: the grade 7 row carries the lock', () => {
    expect(row(board(50))).toMatchObject({ short: '🔒 51라운드부터' });
  });
  test('round 51: no lock', () => {
    expect(row(board(51))?.short).toBeUndefined();
  });
  test('no free 2x2 block: the row says 자리 없음', () => {
    const s = board(51);
    for (let i = 0; i < s.slots.length; i++) if (!s.slots[i] && s.open[i]) placeUnitForTest(s, 'jipsin', i);
    expect(row(s)).toMatchObject({ short: '자리 없음' });
  });
});

describe('board marks and W for a grade 7', () => {
  test('a ready grade 7 is marked and picked through its materials', () => {
    const s = board(51);
    const list = nextCombines(s);
    const marks = boardMarks(s, list, null);
    expect(marks.triangles.every(t => s.slots[t] !== null)).toBe(true);
    const pick = nextPick(s, list, null);
    expect(pick).not.toBeNull();
    expect(s.slots[pick!.slot]).not.toBeNull();
  });
  test('a locked grade 7 is never ready', () => {
    const s = board(50);
    const list = nextCombines(s);
    expect(nextPick(s, list, null)).toBeNull();
    expect(boardMarks(s, list, null).triangles).toEqual([]);
  });
  test('a grade 7 with no free block is never ready', () => {
    const s = board(51);
    for (let i = 0; i < s.slots.length; i++) if (!s.slots[i] && s.open[i]) placeUnitForTest(s, 'jipsin', i);
    const list = nextCombines(s);
    expect(nextPick(s, list, null)?.result).not.toBe(BIG);
  });
});

describe('2x2 tag and range line', () => {
  test('the detail card tags a grade 7 and adds the reach line', () => {
    const s = createGame(d3, 1);
    forceRound(s, 51);
    s.open.fill(true);
    placeUnitForTest(s, BIG, 8);
    expect(unitCard(s, 8)!.big).toBe(true);
    const html = unitDetailsHtml(s, 8);
    expect(html).toContain('7등급 · 2×2칸');
    expect(html).toContain('판 가운데 2×2에서 길 전체에 닿음');
  });
  test('a small unit has neither', () => {
    const s = createGame(d3, 1);
    placeUnitForTest(s, 'jipsin', 0);
    const html = unitDetailsHtml(s, 0);
    expect(html).not.toContain('2×2');
  });
});

describe('dex', () => {
  test('a 7등급 chip comes from the data and the entry is tagged', () => {
    const html = dexHtml(d3, 'all', '', 1);
    expect(html).toContain('data-arg="7"');
    const entry = dexHtml(d3, '7', '', 60);
    expect(entry).toContain('7등급 · 2×2칸');
    expect(entry).toContain('판 가운데 2×2에서 길 전체에 닿음');
  });
  test('the combine cell is locked up to round 50 only', () => {
    expect(dexHtml(d3, '7', '', 50)).toContain('🔒 51라운드부터 조합');
    expect(dexHtml(d3, '7', '', 51)).not.toContain('🔒');
  });
});
