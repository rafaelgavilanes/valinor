import { describe, expect, it } from 'vitest';
import { loadGameData, validateData } from '../src/data/loader';
import { mobXp, xpToNext } from '../src/engine/rules';
import { DATA_DIR } from './helpers';

describe('game data', () => {
  it('loads without errors or warnings', () => {
    const { data, warnings } = loadGameData(DATA_DIR);
    expect(warnings).toEqual([]);
    expect(Object.keys(data.races)).toHaveLength(4);
    expect(Object.keys(data.classes)).toHaveLength(4);
  });

  it('reports an exit that leads nowhere', () => {
    const { data } = loadGameData(DATA_DIR);
    const broken = structuredClone(data);
    broken.areas[0]!.rooms['temple']!.exits.east = 'nowhere';
    const problems = validateData(broken);
    expect(problems.some((p) => p.level === 'error' && p.where === 'valdoren:temple' && p.message.includes('não existe'))).toBe(true);
  });

  it('warns about a one-way exit and an unreachable room', () => {
    const { data } = loadGameData(DATA_DIR);
    const broken = structuredClone(data);
    delete broken.areas[0]!.rooms['forge']!.exits.west;
    broken.areas[0]!.rooms['island'] = { name: 'Ilha', desc: 'Só água em volta.', exits: {}, scene: { kind: 'clearing' }, dark: false, safe: false };
    const problems = validateData(broken);
    expect(problems.some((p) => p.level === 'warning' && p.where === 'valdoren:square' && p.message.includes('não há volta'))).toBe(true);
    expect(problems.some((p) => p.level === 'warning' && p.where === 'valdoren:island')).toBe(true);
  });

  it('reports a room without a scene', () => {
    const { data } = loadGameData(DATA_DIR);
    const broken = structuredClone(data);
    delete broken.areas[0]!.rooms['forge']!.scene;
    expect(validateData(broken).some((p) => p.level === 'error' && p.message === 'sala sem cena')).toBe(true);
  });
});

describe('experience tables', () => {
  const { tables } = loadGameData(DATA_DIR).data;

  it('match the design document', () => {
    expect(xpToNext(tables, 1)).toBe(300);
    expect(xpToNext(tables, 2)).toBe(1020);
    expect(xpToNext(tables, 10)).toBe(43500);
    expect(xpToNext(tables, 15)).toBe(130500);
    expect(mobXp(tables, 1)).toBe(50);
    expect(mobXp(tables, 15)).toBe(1450);
  });

  it('takes 6 × n same-level creatures to gain a level', () => {
    for (let n = 1; n < 50; n++) expect(xpToNext(tables, n) / mobXp(tables, n)).toBeCloseTo(6 * n, 6);
  });
});
