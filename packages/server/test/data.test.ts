import { describe, expect, it } from 'vitest';
import { loadGameData, validateData } from '../src/data/loader';
import * as schema from '../src/data/schema';
import { mobXp, xpToNext } from '../src/engine/rules';
import { layoutArea } from '../src/world/layout';
import { DATA_DIR } from './helpers';

function loadBroken() {
  const broken = structuredClone(loadGameData(DATA_DIR).data);
  return { broken, city: broken.areas.find((a) => a.id === 'valdoren')!, school: broken.areas.find((a) => a.id === 'school')! };
}

describe('game data', () => {
  it('loads without errors or warnings', () => {
    const { data, warnings } = loadGameData(DATA_DIR);
    expect(warnings).toEqual([]);
    expect(Object.keys(data.races)).toHaveLength(7);
    expect(Object.keys(data.classes)).toHaveLength(8);
  });

  it('reports an exit that leads nowhere', () => {
    const { broken, city } = loadBroken();
    city.rooms['temple']!.exits.east = 'nowhere';
    const problems = validateData(broken);
    expect(problems.some((p) => p.level === 'error' && p.where === 'valdoren:temple' && p.message.includes('não existe'))).toBe(true);
  });

  it('warns about a one-way exit and an unreachable room', () => {
    const { broken, city } = loadBroken();
    delete city.rooms['forge']!.exits.west;
    city.rooms['island'] = { name: 'Ilha', desc: 'Só água em volta.', exits: {}, extras: [], scene: { kind: 'clearing' }, dark: false, safe: false, water: false, inn: false };
    const problems = validateData(broken);
    expect(problems.some((p) => p.level === 'warning' && p.where === 'valdoren:square' && p.message.includes('não há volta'))).toBe(true);
    expect(problems.some((p) => p.level === 'warning' && p.where === 'valdoren:island')).toBe(true);
  });

  it('reports a room without a scene', () => {
    const { broken, city } = loadBroken();
    delete city.rooms['forge']!.scene;
    expect(validateData(broken).some((p) => p.level === 'error' && p.message === 'sala sem cena')).toBe(true);
  });

  it('warns about a piece standing on an exit marker or on the player', () => {
    const { broken, school } = loadBroken();
    school.rooms['entrance']!.scene!.props!.push({ piece: 'barrel', at: [0.2, -3.2] }, { piece: 'crate', at: [0, 1] }, { piece: 'rug', at: [0, 1] });
    const warnings = validateData(broken).filter((p) => p.level === 'warning' && p.where === 'school:entrance');
    expect(warnings.map((w) => w.message)).toEqual([expect.stringContaining('seta da saída norte'), expect.stringContaining('lugar do jogador')]);
  });

  it('reports a reset that names a creature or a room that does not exist', () => {
    const { broken, school } = loadBroken();
    school.resets.push({ mob: 'dragon', room: 'entrance', max: 1 }, { mob: 'gatekeeper', room: 'moon', max: 1 });
    const errors = validateData(broken).filter((p) => p.level === 'error');
    expect(errors.some((p) => p.message.includes('"dragon"'))).toBe(true);
    expect(errors.some((p) => p.message.includes('"moon"'))).toBe(true);
  });

  it('warns about a creature no reset places and about rooms that share a map cell', () => {
    const { broken, school } = loadBroken();
    school.resets = school.resets.filter((r) => !('mob' in r) || r.mob !== 'cellar-cat');
    // A second room east of the entrance would sit on top of nothing; one north of it lands on the courtyard.
    school.rooms['twin'] = { name: 'Gêmea', desc: 'Igual.', exits: { south: 'lane' }, extras: [], scene: { kind: 'street' }, dark: false, safe: false, water: false, inn: false };
    school.rooms['lane']!.exits.north = 'twin';
    const warnings = validateData(broken).filter((p) => p.level === 'warning');
    expect(warnings.some((p) => p.where === 'school › mobs.cellar-cat')).toBe(true);
    expect(warnings.some((p) => p.where === 'school:twin' && p.message.includes('mesmo ponto do mapa'))).toBe(true);
  });

  it('refuses scenery the client cannot build', () => {
    const { areaSchema } = schema;
    const base = { id: 'x', name: 'X', levels: [1, 1], rooms: { a: { name: 'A', desc: 'a', scene: { kind: 'forest' } } } };
    expect(areaSchema.safeParse(base).success).toBe(true);
    const withProp = (prop: unknown) => ({ ...base, rooms: { a: { ...base.rooms.a, scene: { kind: 'forest', props: [prop] } } } });
    expect(areaSchema.safeParse(withProp({ piece: 'tree', at: [1, 1] })).success).toBe(true);
    expect(areaSchema.safeParse(withProp({ piece: 'spaceship', at: [1, 1] })).success).toBe(false);
    expect(areaSchema.safeParse(withProp({ piece: 'tree', at: [9, 1] })).success).toBe(false);
    expect(areaSchema.safeParse(withProp({ piece: 'banner', at: [0, 0], color: 'red' })).success).toBe(false);
    expect(areaSchema.safeParse({ ...base, rooms: { a: { name: 'A', desc: 'a', scene: { kind: 'volcano' } } } }).success).toBe(false);
  });
});

describe('area map', () => {
  it('places rooms on a grid by following the exits', () => {
    const school = loadGameData(DATA_DIR).data.areas.find((a) => a.id === 'school')!;
    const { cells, overlaps } = layoutArea(school);
    expect(overlaps).toEqual([]);
    expect(cells.size).toBe(15);
    const at = (id: string) => cells.get(id)!;
    expect(at('entrance')).toEqual({ x: 0, y: 0, z: 0 });
    expect(at('courtyard')).toEqual({ x: 0, y: -1, z: 0 });
    expect(at('belfry')).toEqual({ x: 0, y: -1, z: 1 });
    expect(at('cellar')).toEqual({ x: -2, y: -1, z: -1 });
    expect(at('arch')).toEqual({ x: 0, y: -3, z: 0 });
    expect(at('shop')).toEqual({ x: 2, y: -1, z: 0 });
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
