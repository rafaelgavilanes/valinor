import { beforeEach, describe, expect, it } from 'vitest';
import type { MobDef } from '../src/data/schema';
import { flee, hurt } from '../src/engine/combat';
import { payBlows } from '../src/engine/group';
import { kindOf } from '../src/engine/rules';
import { passive } from '../src/engine/skills';
import { critChance, foeEdge, foesOf, strike } from '../src/engine/strike';
import { Mob } from '../src/world/mob';
import { TestClient, clock, makeGame } from './helpers';

beforeEach(() => clock.install());

async function hero(race: string, cls: string, room = 'school:yard') {
  const made = makeGame({}, room);
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', race, cls);
  const p = [...made.game.world.players.values()][0]!;
  const spawn = (key: string, more: Partial<MobDef> = {}): Mob => {
    const [area, id] = key.split(':');
    const def = made.game.data.areas.find((a) => a.id === area)!.mobs[id!]!;
    const mob = new Mob(key, { ...def, ...more }, p.room, 999, made.game.data.tables);
    for (const other of [...p.room.mobs]) p.room.mobs.delete(other);
    p.room.mobs.add(mob);
    return mob;
  };
  c.clear();
  return { ...made, c, p, spawn };
}

describe('the kind of a creature', () => {
  it('follows the figure, the mark of the undead and what the file says', () => {
    const { data } = makeGame().game;
    const kind = (key: string) => {
      const [area, id] = key.split(':');
      return kindOf(data.areas.find((a) => a.id === area)!.mobs[id!]!);
    };
    expect(['oldwood:wolf', 'marsh:bullfrog', 'furnas:cave-bat', 'valdoren:rat-king'].map(kind)).toEqual(['animal', 'animal', 'animal', 'animal']);
    expect(['furnas:grukk', 'marsh:bandit', 'furnas:castellan', 'furnas:lume-wraith', 'valdoren:turbid'].map(kind)).toEqual(['goblin', 'people', 'undead', 'undead', 'monster']);
    // Neither a training dummy nor a townsperson is anybody's prey.
    expect(kind('school:scarecrow')).toBeNull();
  });
});

describe('the edge of a race and of a class', () => {
  it('adds up when both fight the same kind best', async () => {
    const { data } = makeGame().game;
    expect([...foesOf(data, 'dwarf', 'mage')]).toEqual([['animal', 10], ['monster', 10]]);
    expect([...foesOf(data, 'dwarf', 'ranger')]).toEqual([['animal', 20]]);
  });

  it('is told by CONSIDERAR and felt in the damage', async () => {
    const { game, c, p, spawn } = await hero('dwarf', 'ranger');
    const wolf = spawn('oldwood:wolf');
    expect(foeEdge(game, p, wolf)).toBe(20);
    await c.cmd('considerar lobo');
    expect(c.text()).toContain('É um animal. Você bate mais forte em animais: dano +20%.');
    game.rng = () => 0.99;
    expect(strike(game, p, wolf, 20)).toEqual({ amount: 24, crit: false });
    // Never less than one point, even in the weakest hand.
    expect(strike(game, p, wolf, 3).amount).toBe(4);
    const goblin = spawn('oldwood:goblin-scout');
    expect(strike(game, p, goblin, 20).amount).toBe(20);
    c.clear();
    await c.cmd('considerar batedor');
    expect(c.text()).toContain('É um goblin.');
    // Creatures have no favourites.
    expect(foeEdge(game, goblin, p)).toBe(0);
  });
});

describe('critical hits', () => {
  it('come more often to a quick hand and to the class that looks for them', async () => {
    const { game, p, spawn } = await hero('human', 'thief');
    p.data.attrs.dex = 16;
    // 5 of everyone, 5 of the class, 3 of dexterity.
    expect(critChance(game, p)).toBe(13);
    expect(critChance(game, spawn('oldwood:wolf'))).toBe(3);
  });

  it('double the damage and say so, in a blow and in a skill', async () => {
    const { game, c, p, spawn } = await hero('human', 'warrior');
    const wolf = spawn('oldwood:wolf', { hp: 500 });
    game.rng = () => 0;
    const plain = 1 + 3;
    await c.cmd('matar lobo');
    expect(c.text()).toContain('Você MASSACRA um lobo cinzento! Acerto crítico.');
    expect(wolf.maxHp - wolf.hp).toBe(plain * 2);
    p.data.skills.kick = 100;
    p.wait = 0;
    c.clear();
    await c.cmd('chutar lobo');
    expect(c.text().some((l) => l === 'Acerto crítico! Você MASSACRA um lobo cinzento.')).toBe(true);
    // The creature has its luck too.
    c.clear();
    game.round();
    p.flush();
    expect(c.text()).toContain('Um lobo cinzento MASSACRA você! Acerto crítico.');
  });

  it('stay out of a plain blow', async () => {
    const { game, c, spawn } = await hero('human', 'warrior');
    spawn('oldwood:wolf', { hp: 500 });
    game.rng = () => 0.5;
    await c.cmd('matar lobo');
    expect(c.text().some((l) => l.includes('MASSACRA'))).toBe(false);
  });
});

describe('the words of a blow', () => {
  it('go by the weapon and by the share of life it takes', async () => {
    const { game, c, p, spawn } = await hero('human', 'warrior');
    game.rng = () => 0.45;
    p.data.skills.daggers = 100;
    const say = async (weapon: string | null, hp: number): Promise<string> => {
      delete p.equipment.wield;
      if (weapon) p.equipment.wield = game.world.makeItem(weapon)!;
      p.fighting = null;
      p.wait = 0;
      spawn('oldwood:wolf', { hp });
      c.clear();
      await c.cmd('matar lobo');
      return c.text().find((l) => /^Você (?!parte)/.test(l))!;
    };
    expect(await say('school:training-sword', 500)).toBe('Você arranha um lobo cinzento.');
    expect(await say('school:training-sword', 50)).toBe('Você fere um lobo cinzento.');
    expect(await say('school:training-dagger', 25)).toMatch(/^Você (fere|fura|perfura) um lobo cinzento[.!]$/);
    expect(await say('school:training-mace', 500)).toBe('Você cutuca um lobo cinzento.');
    expect(await say(null, 500)).toBe('Você cutuca um lobo cinzento.');
    // Close to half a life in one plain blow is a massacre too, with no luck in it.
    expect(await say('school:training-sword', 15)).toBe('Você MASSACRA um lobo cinzento!');
  });
});

describe('dodging and parrying', () => {
  it('come easier against who is weaker, and harder against who is stronger', async () => {
    const { game, p, spawn } = await hero('human', 'ranger');
    p.rec.level = 8;
    p.data.skills.dodge = 100;
    const dodges = (level: number, luck: number): boolean => {
      game.rng = () => luck;
      return passive(game, p, 'dodge', spawn('oldwood:wolf', { level }));
    };
    expect([dodges(8, 0.29), dodges(8, 0.31)]).toEqual([true, false]);
    expect([dodges(4, 0.33), dodges(4, 0.35)]).toEqual([true, false]);
    expect([dodges(12, 0.25), dodges(12, 0.27)]).toEqual([true, false]);
  });
});

describe('a fight left halfway', () => {
  it('pays for the health taken, once, and takes it off what the kill is worth', async () => {
    const { game, p, c, spawn } = await hero('human', 'warrior');
    p.rec.level = 5;
    const wolf = spawn('oldwood:wolf', { level: 5, hp: 100, xp: 200 });
    hurt(game, wolf, 50, p);
    expect(p.data.xp).toBe(0);
    c.clear();
    payBlows(game, p, p.room);
    p.flush();
    // Half the health, and blows are worth half the creature.
    expect(p.data.xp).toBe(50);
    expect(c.text()).toEqual(['A luta não terminou, mas ensinou alguma coisa.', 'Você ganha 50 pontos de experiência.']);
    payBlows(game, p, p.room);
    expect(p.data.xp).toBe(50);
    // It heals, and is hurt again: never more than one whole life is paid this way.
    for (let i = 0; i < 5; i++) {
      wolf.hp = 100;
      hurt(game, wolf, 80, p);
      payBlows(game, p, p.room);
    }
    expect(p.data.xp).toBe(100);
    hurt(game, wolf, 500, p);
    expect(p.data.xp).toBe(200);
  });

  it('is paid on running away, and a training dummy pays nothing', async () => {
    const { game, p, c, spawn } = await hero('human', 'warrior', 'school:yard');
    const wolf = spawn('oldwood:wolf', { level: 1, hp: 100, xp: 200 });
    game.rng = () => 0.3;
    hurt(game, wolf, 50, p);
    p.fighting = wolf;
    c.clear();
    expect(flee(game, p)).toBe(true);
    expect(p.data.xp).toBe(50);
    p.data.xp = 0;
    const dummy = spawn('school:scarecrow');
    hurt(game, dummy, 5, p);
    payBlows(game, p, p.room);
    expect(p.data.xp).toBe(0);
  });
});
