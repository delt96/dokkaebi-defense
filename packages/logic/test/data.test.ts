import { describe, expect, test } from 'vitest';
import { dataSources, buildGameData, summonOddsForRound, loadGameData, unitDef, enemyDef, gradeDps, unitAttack, enemyHp } from '../src/data';
import { validateData as v } from '../src/validate';

const data = loadGameData();

describe('data', () => {
  test('22 units by grade and type', () => {
    const byGrade = [1, 2, 3, 4].map(g => data.units.filter(u => u.grade === g).length);
    expect(byGrade).toEqual([8, 6, 4, 4]);
    expect(data.units.filter(u => u.damageType === 'physical').length).toBe(11);
    expect(data.recipes.length).toBe(14);
  });
  test('jangdok recipe', () => {
    expect([...data.recipes.find(r => r.result === 'jangdok')!.materials].sort()).toEqual(['gamasot', 'ki', 'sotlid']);
  });
  test('derived numbers', () => {
    expect(unitAttack(unitDef(data, 'sotlid'), data.balance)).toBeCloseTo(13.2);
    expect(gradeDps(data.balance, 4)).toBeCloseTo(175.76);
    expect(enemyHp(enemyDef(data, 'japgwi'), 1, data.balance)).toBe(94);
    expect(enemyHp(enemyDef(data, 'japgwi'), 10, data.balance)).toBe(676);
    expect(enemyHp(enemyDef(data, 'japgwi'), 19, data.balance)).toBe(1649);
    expect(enemyHp(enemyDef(data, 'dueoksini'), 10, data.balance)).toBe(1014);
    expect(enemyHp(enemyDef(data, 'jinegaksi'), 10, data.balance)).toBe(5000);
  });
  test('coop.splitAt must lie strictly between 0 and 1', () => {
    for (const [at, ok] of [[0, false], [1, false], [0.3, true]] as const) {
      const d = structuredClone(loadGameData('stage3'));
      d.coop!.splitAt = at;
      expect(v(d).errors.includes('invalid coop.splitAt'), String(at)).toBe(!ok);
    }
  });
  test('shipped data validates with 4 one-sided warnings', () => {
    const r = v(data);
    expect(r.errors).toEqual([]);
    expect(r.warnings.length).toBe(4);
    for (const id of ['sotlid', 'dadeumi', 'horong', 'buchae']) expect(r.warnings.some(w => w.includes(id))).toBe(true);
  });
  test.each([
    [[], 'start at round 1'],
    [[{ fromRound: 2, odds: [1] }], 'start at round 1'],
    [[{ fromRound: 1, odds: [1] }, { fromRound: 1, odds: [1] }], 'strictly increasing'],
    [[{ fromRound: 1, odds: [0.75, 0.15] }], 'summing to 1'],
    [[{ fromRound: 1, odds: [1.5, -0.5] }], 'nonnegative'],
  ] as const)('rejects invalid summon bands %j', (bands, error) => {
    const bad = structuredClone(data);
    bad.balance.summonOddsByRound = bands.map(b => ({ ...b, odds: [...b.odds] }));
    expect(v(bad).errors.join(' ')).toContain(error);
  });
  test('older data sources use flat odds throughout the game', () => {
    const src = dataSources();
    delete src.stage1.balance.summonOddsByRound;
    delete src.stage3.balance.summonOddsByRound;
    for (const stage of ['stage1', 'stage2', 'stage3'] as const) {
      const legacy = buildGameData(stage, src);
      expect(v(legacy).errors).toEqual([]);
      for (const round of [0, 5, 60]) {
        expect(summonOddsForRound(legacy.balance, round)).toBe(legacy.balance.summonOdds);
      }
    }
  });
  test('validator catches broken data', () => {
    const bad = structuredClone(data);
    bad.recipes.push({ result: 'gamasot', materials: ['nope', 'ki'] });
    bad.recipes.find(r => r.result === 'jangdok')!.materials = ['sotlid', 'sotlid', 'ki', 'ki'];
    bad.recipes = bad.recipes.filter(r => r.result !== 'moru');
    const r = v(bad);
    expect(r.errors.some(e => e.includes('nope'))).toBe(true);
    expect(r.errors.some(e => e.includes('jangdok'))).toBe(true);
    expect(r.errors.some(e => e.includes('moru'))).toBe(true);
  });
});
