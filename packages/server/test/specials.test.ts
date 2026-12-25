import { beforeEach, describe, expect, it } from 'vitest';
import type { MobDef } from '../src/data/schema';
import { PULSES } from '../src/engine/loop';
import { worldTick } from '../src/engine/tick';
import type { Game } from '../src/game';
import { hasFlag } from '../src/world/affects';
import { Mob } from '../src/world/mob';
import type { Room } from '../src/world/world';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type Made = ReturnType<typeof makeGame>;

async function join(made: Made, name: string, ip = '10.0.0.1') {
  const c = new TestClient(made.gateway, made.game, ip);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', 'warrior');
  const p = made.game.world.findPlayer(name)!;
  p.rec.level = 10;
  Object.assign(p.data, { maxHp: 500, hp: 500, maxMana: 100, mana: 100, maxMove: 200, move: 200 });
  c.clear();
  return { c, p };
}

function spawn(game: Game, room: Room, more: Partial<MobDef>): Mob {
  const base = game.data.areas.find((a) => a.id === 'school')!.mobs['cellar-rat']!;
  const def: MobDef = { ...base, name: 'um ogro', label: undefined, keywords: ['ogro'], level: 8, hp: 400, damage: [1, 1, 9], gold: [0, 0], loot: [], flags: ['sentinel'], attacks: [], ...more };
  const mob = new Mob('school:test-ogre', def, room, 999, game.data.tables);
  room.mobs.add(mob);
  return mob;
}

async function arena(more: Partial<MobDef>) {
  const made = makeGame({}, 'school:yard');
  made.game.rng = () => 0.5;
  const davi = await join(made, 'Davi', '10.0.0.1');
  const lia = await join(made, 'Lia', '10.0.0.2');
  for (const m of [...davi.p.room.mobs]) davi.p.room.mobs.delete(m);
  const ogre = spawn(made.game, davi.p.room, more);
  const rounds = (n: number): void => {
    for (let i = 0; i < PULSES.round * n; i++) made.game.loop.step();
  };
  const clear = (): void => [davi, lia].forEach((x) => x.c.clear());
  return { ...made, davi, lia, ogre, rounds, clear };
}

describe("a creature's own blows", () => {
  it('poisons with a bite, and waits before biting again', async () => {
    const { game, davi, ogre, rounds } = await arena({
      attacks: [
        {
          name: 'mordida venenosa',
          chance: 100,
          target: 'enemy',
          cooldown: 3,
          effects: [
            { type: 'damage', dice: [1, 1], perLevel: 1, weapon: false, times: 1, timesPerLevel: 0, save: false, backstab: false },
            { type: 'affect', on: 'target', name: 'veneno', ticks: 3, ticksPerLevel: 0, flags: ['poison'], dot: 4, dotPerLevel: 0, resist: false },
          ],
          msg: { room: '$n crava as presas em $N.', victim: '$n crava as presas em você.' },
        },
      ],
    });
    await davi.c.cmd('matar ogro');
    davi.c.clear();
    rounds(1);
    expect(davi.c.text()).toContain('Um ogro crava as presas em você.');
    expect(davi.p.hp).toBeLessThanOrEqual(500 - 9);
    expect(hasFlag(davi.p, 'poison')).toBe(true);
    expect(davi.p.affects.find((a) => a.name === 'veneno')).toMatchObject({ dot: 4, ticks: 3 });
    expect(ogre.cooldowns.get('mordida venenosa')).toBeGreaterThan(0);
    davi.c.clear();
    rounds(2);
    expect(davi.c.text().some((l) => l.includes('crava as presas'))).toBe(false);
    expect(davi.c.text().some((l) => /^Um ogro .+ você[.!]$/.test(l))).toBe(true);
    rounds(2);
    expect(davi.c.text().some((l) => l.includes('crava as presas'))).toBe(true);
    // The poison bites at the turn of the minute, and never kills.
    ogre.fighting = null;
    davi.p.fighting = null;
    davi.c.clear();
    worldTick(game);
    game.loop.step();
    expect(davi.c.text()).toContain('O veneno queima por dentro.');
  });

  it('heals itself only when it is badly hurt', async () => {
    const { davi, ogre, rounds } = await arena({
      attacks: [{ name: 'canto de cura', chance: 100, target: 'self', below: 40, cooldown: 0, effects: [{ type: 'heal', dice: [1, 1], perLevel: 5 }], msg: { room: '$n entoa um canto rouco, e as feridas se fecham.' } }],
    });
    await davi.c.cmd('matar ogro');
    ogre.hp = 300;
    davi.c.clear();
    rounds(1);
    expect(davi.c.text().some((l) => l.includes('canto rouco'))).toBe(false);
    ogre.hp = 100;
    rounds(1);
    expect(davi.c.text()).toContain('Um ogro entoa um canto rouco, e as feridas se fecham.');
    expect(ogre.hp).toBeGreaterThan(100);
  });

  it('roars over everybody in the fight and knocks them down', async () => {
    const { davi, lia, rounds } = await arena({
      attacks: [
        {
          name: 'berro',
          chance: 100,
          target: 'all',
          cooldown: 0,
          effects: [
            { type: 'damage', dice: [1, 1], perLevel: 2, weapon: false, times: 1, timesPerLevel: 0, save: false, backstab: false },
            { type: 'daze', rounds: 1 },
          ],
          msg: { room: '$n solta um berro que faz o chão tremer!' },
        },
      ],
    });
    davi.c.clear();
    lia.c.clear();
    await davi.c.cmd('matar ogro');
    await lia.c.cmd('matar ogro');
    rounds(2);
    for (const { c, p } of [davi, lia]) {
      expect(c.text()).toContain('Um ogro solta um berro que faz o chão tremer!');
      expect(c.text()).toContain('Você vai ao chão!');
      expect(p.hp).toBeLessThanOrEqual(500 - 17);
    }
  });
});

describe('a chief', () => {
  it('calls its guard once at each mark of its health', async () => {
    const { game, davi, ogre, rounds } = await arena({ flags: ['sentinel', 'boss'], boss: { noFlee: 0, summon: { mob: 'cellar-rat', count: 2, at: [75, 50], text: '$n bate o pé, e dois guardas saltam das sombras!' } } });
    await davi.c.cmd('matar ogro');
    const guards = () => [...davi.p.room.mobs].filter((m) => m.calledBy === ogre);
    rounds(1);
    expect(guards()).toHaveLength(0);
    ogre.hp = 290;
    davi.c.clear();
    rounds(1);
    expect(davi.c.text()).toContain('Um ogro bate o pé, e dois guardas saltam das sombras!');
    expect(guards()).toHaveLength(2);
    expect(guards().every((m) => m.fighting === davi.p)).toBe(true);
    rounds(2);
    expect(guards().length).toBeLessThanOrEqual(2);
    ogre.hp = 150;
    for (const m of guards()) davi.p.room.mobs.delete(m);
    rounds(1);
    expect(guards()).toHaveLength(2);
    // The fight is over and the chief heals: the guards go home and the marks count again.
    davi.p.fighting = null;
    ogre.fighting = null;
    for (const m of guards()) m.fighting = null;
    ogre.hp = ogre.maxHp;
    worldTick(game);
    expect(guards()).toHaveLength(0);
    expect(ogre.called.size).toBe(0);
  });

  it('hits harder in its last stretch', async () => {
    const { davi, ogre, rounds } = await arena({ flags: ['sentinel', 'boss'], boss: { noFlee: 0, enrage: { below: 25, damage: 2, text: '$n urra, fora de si!' } } });
    await davi.c.cmd('matar ogro');
    davi.p.hp = 500;
    rounds(1);
    const calm = 500 - davi.p.hp;
    expect(calm).toBe(10);
    ogre.hp = 90;
    davi.p.hp = 500;
    davi.c.clear();
    rounds(1);
    expect(davi.c.text()).toContain('Um ogro urra, fora de si!');
    expect(500 - davi.p.hp).toBe(20);
  });

  it('lets nobody run in the first rounds', async () => {
    const { game, davi, rounds } = await arena({ flags: ['sentinel', 'boss'], boss: { noFlee: 3 } });
    await davi.c.cmd('matar ogro');
    davi.c.clear();
    await davi.c.cmd('fugir');
    expect(davi.c.text()).toContain('Um ogro barra a saída! Não dá para fugir agora.');
    expect(davi.p.room.id).toBe('school:yard');
    rounds(3);
    davi.c.clear();
    // The gate of the yard is to the west, the fourth way of the ten.
    game.rng = () => 0.35;
    await davi.c.cmd('fugir');
    expect(davi.p.room.id).not.toBe('school:yard');
  });
});
