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
    expect(Object.keys(data.races)).toHaveLength(5);
    expect(Object.keys(data.classes)).toHaveLength(6);
  });

  it('reports an exit that leads nowhere', () => {
    const { broken, city } = loadBroken();
    city.rooms['temple']!.exits.east = 'nowhere';
    const problems = validateData(broken);
    expect(problems.some((p) => p.level === 'error' && p.where === 'valdoren:temple' && p.message.includes('não existe'))).toBe(true);
  });

  it('warns about a one-way exit and an unreachable room', () => {
    const { broken, city } = loadBroken();
    delete city.rooms['crafts-street']!.exits.west;
    city.rooms['island'] = { name: 'Ilha', desc: 'Só água em volta.', exits: {}, extras: [], scene: { kind: 'clearing' }, dark: false, safe: false, water: false, fire: false, inn: false };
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
    // North of the storeroom and west of the practice hall are the same cell of the map.
    school.rooms['twin'] = { name: 'Gêmea', desc: 'Igual.', exits: { south: 'storeroom' }, extras: [], scene: { kind: 'street' }, dark: false, safe: false, water: false, fire: false, inn: false };
    school.rooms['storeroom']!.exits.north = 'twin';
    school.rooms['other'] = { ...school.rooms['twin']!, name: 'Outra', exits: { east: 'practice-hall' } };
    school.rooms['practice-hall']!.exits.west = 'other';
    const warnings = validateData(broken).filter((p) => p.level === 'warning');
    expect(warnings.some((p) => p.where === 'school › mobs.cellar-cat')).toBe(true);
    expect(warnings.some((p) => ['school:twin', 'school:other'].includes(p.where) && p.message.includes('mesmo ponto do mapa'))).toBe(true);
  });

  it('warns about two rooms of an area that would be drawn the same', () => {
    const { broken, school } = loadBroken();
    school.rooms['courtyard']!.scene = { kind: 'road', mood: 'dusk', props: [{ piece: 'oak', at: [-3, -2] }, { piece: 'cart', at: [2, -2] }] };
    school.rooms['storeroom']!.scene = { kind: 'road', mood: 'dusk', props: [{ piece: 'cart', at: [-2, 2] }, { piece: 'oak', at: [3, -3] }] };
    const twins = validateData(broken).filter((p) => p.level === 'warning' && p.message.includes('a cena é igual'));
    expect(twins.map((p) => p.where)).toContain('school:storeroom');
    school.rooms['storeroom']!.scene!.mood = 'mist';
    expect(validateData(broken).some((p) => p.where === 'school:storeroom' && p.message.includes('a cena é igual'))).toBe(false);
  });

  it('accepts the hour, the surfaces and the air of a scene, and refuses what the client does not know', () => {
    const { areaSchema } = schema;
    const room = (scene: unknown) => ({ id: 'x', name: 'X', levels: [1, 1], rooms: { a: { name: 'A', desc: 'a', scene } } });
    expect(areaSchema.safeParse(room({ kind: 'graveyard', mood: 'dusk', floor: 'moss', rim: 'fence', trees: 'dead', tint: '#7a5448', growth: 1.5, air: ['mist', 'fireflies'] })).success).toBe(true);
    expect(areaSchema.safeParse(room({ kind: 'hall', walls: 'marble', floor: 'tiles', props: [{ piece: 'tapestry', at: [1, -3.9], color: '#2e6a8a' }] })).success).toBe(true);
    expect(areaSchema.safeParse(room({ kind: 'forest', mood: 'noon' })).success).toBe(false);
    expect(areaSchema.safeParse(room({ kind: 'forest', floor: 'lava' })).success).toBe(false);
    expect(areaSchema.safeParse(room({ kind: 'forest', growth: 5 })).success).toBe(false);
    expect(areaSchema.safeParse(room({ kind: 'forest', air: ['mist', 'dust', 'rain', 'snow'] })).success).toBe(false);
    expect(areaSchema.safeParse(room({ kind: 'forest', tint: 'green' })).success).toBe(false);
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
    expect(cells.size).toBe(8);
    const at = (id: string) => cells.get(id)!;
    expect(at('entrance')).toEqual({ x: 0, y: 0, z: 0 });
    expect(at('courtyard')).toEqual({ x: 0, y: -1, z: 0 });
    expect(at('cellar')).toEqual({ x: -1, y: -1, z: -1 });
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
    expect(mobXp(tables, 1)).toBe(65);
    expect(mobXp(tables, 15)).toBe(1997);
  });

  it('takes about 4.5 × n same-level creatures to gain a level', () => {
    for (let n = 1; n < 50; n++) expect(xpToNext(tables, n) / mobXp(tables, n) / n).toBeCloseTo(4.4, 0);
  });
});
