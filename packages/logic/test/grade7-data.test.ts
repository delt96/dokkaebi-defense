import { describe, expect, test } from 'vitest';
import { applyCommand, createGame, gamblePool, jigeCandidates, loadGameData, unitDef, validateData } from '../src/index';
import { forceRound, placeUnitForTest } from '../src/testing';

const ID = 'cheonhadaejanggun';
const d3 = loadGameData('stage3');

describe('the grade 7 unit in real data', () => {
  test('unit and recipe exist with the agreed shape', () => {
    expect(unitDef(d3, ID)).toMatchObject({ name: '천하대장군', grade: 7, damageType: 'magical', range: 4.5 });
    expect(unitDef(d3, ID).hidden).toBeFalsy();
    expect(unitDef(d3, ID).skills.some(s => s.trigger.kind === 'always' && s.effects.some(e => e.kind === 'splash' && e.radius === 1.5))).toBe(true);
    expect(d3.recipes.find(r => r.result === ID)).toEqual({
      result: ID, materials: ['bihyeongrang', 'bangmangidokkaebi', 'gamtudokkaebi'], cost: { buckwheat: 2, coins: 150 },
    });
    expect(d3.balance.grade7FromRound).toBe(51);
    expect(d3.balance.sellPrice).toHaveLength(7);
    expect(d3.balance.sellPrice[6]).toBe(400);
  });

  test('tuned firepower: a light single hit with a wide splash, so crowds fall faster than bosses', () => {
    expect(unitDef(d3, ID)).toMatchObject({ interval: 1, factor: 0.8 });
    expect(unitDef(d3, ID).skills).toEqual([{ trigger: { kind: 'always' }, effects: [{ kind: 'splash', radius: 1.5, mult: 2.5 }] }]);
  });

  test('stages 1 and 2 have no grade 7', () => {
    for (const s of [undefined, 'stage2'] as const) expect(loadGameData(s).units.some(u => u.grade >= 7)).toBe(false);
  });

  test('no random source can reach it', () => {
    const pools = [1, 2, 3, 4, 5, 6, 'hidden'] as const;
    for (const p of pools) expect(gamblePool(d3, p).some(u => u.id === ID)).toBe(false);
    const g = d3.economy!.market!.gamble!.units;
    for (const t of Object.values(g.tables)) for (const o of t.outcomes) expect(o.result === 0 || o.result === 'hidden' || o.result <= 6).toBe(true);
    expect(g.bigGrade).toBeLessThanOrEqual(6);
    for (const b of d3.balance.summonOddsByRound ?? []) expect(b.odds.length).toBeLessThanOrEqual(6);
    expect(d3.balance.summonOdds.length).toBeLessThanOrEqual(6);
    for (const drop of d3.economy!.drops ?? []) expect(drop.grade).toBeLessThanOrEqual(6);
    for (const t of d3.economy!.tame!.targets) expect(t.unit).not.toBe(ID);
    expect(d3.recipes.filter(r => r.kind === 'tame').some(r => r.result === ID)).toBe(false);
  });

  test('jige never offers or swaps it, even with a raised swap limit', () => {
    const data = structuredClone(d3);
    data.economy!.market!.maxSwapGrade = 9;
    for (const u of data.units) expect(jigeCandidates(data, u.id).some(c => c.id === ID)).toBe(false);
    expect(jigeCandidates(data, ID)).toEqual([]);
    const s = createGame(data, 1);
    forceRound(s, 1);
    const big = placeUnitForTest(s, ID, 8);
    s.econ!.jige = 3;
    expect(applyCommand(s, { type: 'jigeSwap', source: { zone: 'board', index: 8, unitId: big.id }, result: 'bihyeongrang' }, [])).toBe('badArgs');
    expect(s.slots[8]!.defId).toBe(ID);
    expect(s.econ!.jige).toBe(3);
  });

  test('validator accepts it', () => expect(validateData(d3).errors).toEqual([]));
});
