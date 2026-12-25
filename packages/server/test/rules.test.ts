import { beforeEach, describe, expect, it } from 'vitest';
import type { MobDef } from '../src/data/schema';
import { attackOf, die, flee, hurt, knockDown, oneAttack, startFight } from '../src/engine/combat';
import { PULSES } from '../src/engine/loop';
import { mindEdge, mindHit, troubleMind } from '../src/engine/mind';
import { fadePrey, preyEdge, preyKinds, rememberKill, timesKilled } from '../src/engine/prey';
import { damageFactor, kindOf, repeatFactor, saveChance, wakeOdds, xpToNext } from '../src/engine/rules';
import { knownPassive, passiveOdds } from '../src/engine/skills';
import { worldTick } from '../src/engine/tick';
import { mendPrice, wearDown } from '../src/engine/wear';
import { upgradeCharData } from '../src/store/migrate';
import type { CharData } from '../src/store/types';
import { Mob } from '../src/world/mob';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

async function hero(cls = 'warrior', room = 'oldwood:fork-trail', level = 8, race = 'human') {
  const made = makeGame({}, room);
  const { game, gateway } = made;
  game.rng = () => 0.5;
  const join = async (name: string, of: string, as = race) => {
    const c = new TestClient(gateway, game, `10.0.0.${name.length}`);
    await c.create(`${name.toLowerCase()}@example.com`, name, as, of);
    const p = game.world.findPlayer(name)!;
    p.rec.level = level;
    Object.assign(p.data, { maxHp: 200, hp: 200, maxMana: 200, mana: 200, maxMove: 200, move: 200 });
    c.clear();
    const say = async (cmd: string): Promise<string[]> => {
      c.clear();
      await c.cmd(cmd);
      return c.text();
    };
    return { c, p, say };
  };
  const me = await join('Davi', cls);
  const { p } = me;
  const def = (key: string): MobDef => {
    const [area, id] = key.split(':');
    return game.data.areas.find((a) => a.id === area)!.mobs[id!]!;
  };
  const alone = (): void => {
    for (const m of [...p.room.mobs]) p.room.mobs.delete(m);
  };
  const spawn = (key: string, more: Partial<MobDef> = {}): Mob => {
    alone();
    const mob = new Mob(key, { ...def(key), flags: [], moves: [], attacks: [], ...more }, p.room, 999, game.data.tables);
    p.room.mobs.add(mob);
    return mob;
  };
  const steps = (n: number): void => {
    for (let i = 0; i < n; i++) game.loop.step();
  };
  const tables = game.data.tables;
  return { ...made, ...me, join, def, alone, spawn, steps, tables };
}

describe('the die of twenty', () => {
  it('never lands on a 0, always on a 19, and counts attack against defense in between', async () => {
    const { game, p, spawn } = await hero();
    const wolf = spawn('oldwood:wolf', { hp: 5000, defense: 0 });
    const lands = (die: number): boolean => {
      const before = wolf.hp;
      game.rng = () => (die + 0.5) / 20;
      oneAttack(game, p, wolf);
      return wolf.hp < before;
    };
    const attack = attackOf(game, p);
    expect([lands(0), lands(19)]).toEqual([false, true]);
    expect([lands(9 - attack), lands(10 - attack)]).toEqual([false, true]);
  });

  it('counts double on who sleeps, and cannot miss', async () => {
    const { game, p, spawn } = await hero();
    const wolf = spawn('oldwood:wolf', { hp: 5000, defense: 200 });
    game.rng = () => 0;
    const taken = (): number => {
      const before = wolf.hp;
      oneAttack(game, p, wolf);
      return before - wolf.hp;
    };
    expect(taken()).toBe(0);
    wolf.affects.push({ id: 'x', name: 'sono', ticks: 5, flags: ['sleep'] });
    expect(taken()).toBeGreaterThan(0);
  });

  it('feels each kind of damage by the nature of the creature', async () => {
    const { tables, def } = await hero();
    // Bones mind the club more than the point; and a training dummy is no creature at all.
    const bones = def('furnas:castellan');
    expect(kindOf(bones)).toBe('undead');
    expect(damageFactor(tables, bones, 'holy')).toBeCloseTo(1.2);
    expect(kindOf(def('school:scarecrow'))).toBeNull();
    expect(damageFactor(tables, def('school:scarecrow'), 'fire')).toBe(1);
    expect(damageFactor(tables, { ...def('oldwood:wolf'), resist: ['energy'], weak: [] }, 'energy')).toBeCloseTo(0.8);
  });

  it('gives a creature about even odds of shrugging off half of a spell, by level', async () => {
    const { tables } = await hero();
    expect([saveChance(tables, 8, 8, true), saveChance(tables, 10, 8, true), saveChance(tables, 4, 8, true)]).toEqual([50, 60, 30]);
    expect([saveChance(tables, 50, 1, true), saveChance(tables, 1, 50, true)]).toEqual([95, 5]);
  });

  it('dodges and parries at half of what is known, more or less by the difference of level', async () => {
    const { game, p, spawn } = await hero('thief');
    p.data.skills.dodge = 80;
    const against = (level: number): number => passiveOdds(game, p, 'dodge', spawn('oldwood:wolf', { level }));
    expect(against(4) - against(8)).toBe(4);
    expect(against(12) - against(8)).toBe(-4);
    expect(against(8)).toBeGreaterThanOrEqual(45);
    expect(against(8)).toBeLessThanOrEqual(55);
  });
});

describe('running away', () => {
  it('costs a little experience, never more than was gained in the level', async () => {
    const { game, p, spawn, c } = await hero();
    const toll = Math.floor(xpToNext(game.data.tables, 8) * 0.02);
    spawn('oldwood:wolf', { hp: 500, flags: ['sentinel'] });
    p.data.xp = toll + 100;
    p.fighting = [...p.room.mobs][0]!;
    // North is the first of the ten ways.
    game.rng = () => 0.05;
    expect(flee(game, p)).toBe(true);
    expect(p.data.xp).toBe(100);
    p.flush();
    expect(c.text()).toContain(`A fuga custou ${toll} pontos de experiência.`);
    spawn('oldwood:wolf', { hp: 500, flags: ['sentinel'] });
    p.fighting = [...p.room.mobs][0]!;
    game.rng = () => ([0.05, 0.15, 0.25, 0.35] as const)[(p.room.exits.north ? 0 : p.room.exits.south ? 1 : p.room.exits.east ? 2 : 3)]!;
    expect(flee(game, p)).toBe(true);
    expect(p.data.xp).toBe(0);
  });

  it('is not the end of it: the creature comes after, attacks again, and goes home when it gives up', async () => {
    const { game, p, spawn, steps, alone, c } = await hero();
    const home = p.room;
    const wolf = spawn('oldwood:wolf', { hp: 500 });
    startFight(game, wolf, p);
    startFight(game, p, wolf);
    game.rng = () => 0.05;
    expect(flee(game, p)).toBe(true);
    expect(wolf.hunting).toBe(p);
    alone();
    game.rng = () => 0.5;
    c.clear();
    steps(PULSES.hunt * 3);
    expect(wolf.room).toBe(p.room);
    expect(wolf.fighting).toBe(p);
    expect(c.text().some((l) => l.endsWith('alcança você!'))).toBe(true);
    // Out of its reach, it gives up and walks back.
    p.fighting = null;
    wolf.fighting = null;
    wolf.hunting = p;
    game.world.place(p, game.world.rooms.get('valdoren:temple')!);
    steps(PULSES.hunt * 6);
    expect(wolf.hunting).toBeNull();
    expect(wolf.room).toBe(home);
  });
});

describe('falling faint', () => {
  it('comes round alone from a light fall when the dice are kind', async () => {
    const { game, p, spawn, steps, c, alone } = await hero();
    const wolf = spawn('oldwood:wolf');
    startFight(game, wolf, p);
    p.data.hp = 5;
    c.clear();
    hurt(game, p, 6, wolf);
    p.flush();
    expect(p.data).toMatchObject({ hp: -1, position: 'fainted', deaths: 0 });
    expect(c.text().at(-1)).toBe('Você cai sob um lobo cinzento e desmaia. A ferida é rasa: com sorte, você volta a si.');
    // The creature loses interest in who no longer moves.
    expect(wolf.fighting).toBeNull();
    alone();
    steps(game.data.tables.faint.seconds * 10 * 3);
    expect(p.data).toMatchObject({ hp: 1, position: 'standing', deaths: 0 });
  });

  it('gets worse from a light fall when they are not, and then faster near the end', async () => {
    const { game, p, steps, c, alone } = await hero();
    alone();
    hurt(game, p, 201, null);
    game.rng = () => 0.99;
    c.clear();
    const lives: number[] = [];
    for (let n = 0; n < 8 && p.data.deaths === 0; n++) {
      steps(game.data.tables.faint.seconds * 10);
      if (p.data.deaths === 0) lives.push(p.data.hp);
    }
    expect(lives).toEqual([-2, -3, -4, -5, -6, -10]);
    expect(p.data.deaths).toBe(1);
    expect(c.text()).toContain('A ferida se abre. Agora só um socorro salva você.');
  });

  it('rolls better for a tough body, within a limit', async () => {
    const { tables } = await hero();
    expect([8, 10, 14, 17, 25].map((con) => wakeOdds(tables, con))).toEqual([70, 70, 78, 84, 90]);
  });

  it('fades away from a deep one, unless a companion helps in time', async () => {
    const { game, p, say, join, steps, alone } = await hero();
    alone();
    const lia = await join('Lia', 'cleric');
    lia.p.data.skills.aid = 100;
    hurt(game, p, 204, null);
    expect(p.data).toMatchObject({ hp: -4, position: 'fainted' });
    // Nothing gets through but the few words of who is on the ground.
    expect((await say('norte'))[0]).toMatch(/desmai|sentidos/);
    lia.c.clear();
    await lia.c.cmd('socorrer davi');
    expect(p.data).toMatchObject({ hp: 1, position: 'standing', deaths: 0 });

    // Deeper than that, hands are not enough. A healing spell still is.
    hurt(game, p, 9, null);
    expect(p.data.hp).toBe(-8);
    lia.p.wait = 0;
    lia.c.clear();
    await lia.c.cmd('socorrer davi');
    expect(lia.c.text().slice(-1)).toEqual(['A ferida de Davi é funda demais para as suas mãos. Só uma magia de cura ainda alcança.']);
    lia.p.data.skills['light-heal'] = 100;
    const heal = Object.entries(game.data.skills).find(([, d]) => d.classes.cleric === 1 && d.effects.some((e) => e.type === 'heal'))!;
    lia.p.data.skills[heal[0]] = 100;
    await lia.c.cmd(`conjurar ${heal[1].name} davi`);
    expect(p.data.position).toBe('standing');
    expect(p.data.hp).toBeGreaterThan(0);

    // And nobody around, it ends.
    game.world.place(lia.p, game.world.rooms.get('valdoren:temple')!);
    hurt(game, p, p.data.hp + 9, null);
    expect(p.data.position).toBe('fainted');
    steps(game.data.tables.faint.seconds * 10 * 3);
    expect(p.data.deaths).toBe(1);
  });

  it('dies at once from a blow that goes far past zero, and by its own will with DESISTIR', async () => {
    const { game, p, say, alone } = await hero();
    alone();
    expect((await say('desistir'))[0]).toMatch(/^Você está vivo e inteiro/);
    hurt(game, p, 201, null);
    expect((await say('desistir')).at(-1)).toBe('Ainda não é o fim: com sorte, você volta a si.');
    p.data.hp = -6;
    await say('desistir');
    expect(p.data.deaths).toBe(1);
    p.data.hp = 10;
    hurt(game, p, 30, null);
    expect(p.data.deaths).toBe(2);
  });
});

describe('the state of the mind', () => {
  it('gives two points of the die with a clear head, and takes them back as it clouds', async () => {
    const { p, tables } = await hero();
    const at = (mind: number): number[] => {
      p.data.mind = mind;
      return [mindHit(tables, p), mindEdge(tables, p)];
    };
    expect([at(0), at(-10), at(-40), at(40)]).toEqual([[2, 10], [1, 0], [-2, -30], [-2, -30]]);
  });

  it('sinks with trouble, says so, and clears with rest', async () => {
    const { game, p, c } = await hero('warrior', 'valdoren:temple');
    game.rng = () => 0.99;
    p.data.mind = -28;
    troubleMind(game, p, 3);
    p.flush();
    expect(p.data.mind).toBe(-31);
    expect(c.text()).toContain('A cabeça começa a pesar.');
    p.data.position = 'sleeping';
    worldTick(game);
    expect(p.data.mind).toBe(-26);
    // On an empty stomach the rest does not reach the head.
    p.data.hunger = 0;
    worldTick(game);
    expect(p.data.mind).toBeLessThanOrEqual(-26);
  });
});

describe('hunting the same creature', () => {
  it('teaches less each time, and nothing in the end', async () => {
    const { tables } = await hero();
    expect([0, 10, 20].map((n) => repeatFactor(tables, n))).toEqual([1, 0.5, 0]);
    const all = Array.from({ length: 21 }, (_, n) => repeatFactor(tables, n));
    expect(all).toEqual([...all].sort((a, b) => b - a));
  });

  it('makes it easier to hit for who is brighter than it, and is forgotten with time and variety', async () => {
    const { game, p, spawn } = await hero('mage');
    const wolf = spawn('oldwood:wolf');
    expect(preyEdge(game, p, wolf)).toBe(0);
    for (let n = 0; n < 20; n++) rememberKill(game, p, wolf.key);
    expect(preyEdge(game, p, wolf)).toBeGreaterThan(0);
    fadePrey(p);
    expect(timesKilled(p, wolf.key)).toBe(19);
    for (let n = 0; n < preyKinds(p.level); n++) rememberKill(game, p, `other:${n}`);
    expect(timesKilled(p, wolf.key)).toBe(0);
  });
});

describe('experience by the blow', () => {
  it('pays for the life taken as the fight goes, tells it when the fight stops, and never pays a life twice', async () => {
    const { game, p, spawn, c } = await hero();
    const wolf = spawn('oldwood:wolf', { level: 8, hp: 100, xp: 200 });
    hurt(game, wolf, 50, p);
    expect(p.data.xp).toBe(85);
    // It heals and is hurt again: one whole life is all it pays.
    for (let n = 0; n < 4; n++) {
      wolf.hp = 100;
      hurt(game, wolf, 80, p);
    }
    expect(p.data.xp).toBe(170);
    c.clear();
    hurt(game, wolf, 500, p);
    p.flush();
    expect(p.data.xp).toBe(200);
    expect(c.text()).toContain('Você ganha 200 pontos de experiência.');
  });
});

describe('gear that wears', () => {
  it('takes harm from heavy blows, protects less, and is mended by the smith', async () => {
    const { game, p, say } = await hero('warrior', 'valdoren:forge');
    const helm = game.world.makeItem('valdoren:iron-helm')!;
    p.equipment.head = helm;
    const whole = p.mod('armor');
    const { EQUIP_POSITIONS } = await import('../src/world/item');
    const place = (EQUIP_POSITIONS.indexOf('head') + 0.5) / EQUIP_POSITIONS.length;
    const dice = [place, 0];
    game.rng = () => dice.shift() ?? 0;
    wearDown(game, p, 200);
    expect(helm.wear).toBe(1);
    // A light blow does nothing to it.
    dice.push(place, 0);
    wearDown(game, p, 1);
    expect(helm.wear).toBe(1);
    helm.wear = helm.toughness;
    expect(helm.broken).toBe(true);
    expect(p.mod('armor')).toBeLessThan(whole);

    const price = mendPrice(game, helm);
    p.data.gold = price - 1;
    p.flush();
    expect((await say('consertar elmo'))[0]).toContain(`São ${price} de ouro`);
    p.data.gold = price;
    expect((await say('consertar elmo'))[0]).toContain('volta como novidade');
    expect(helm.wear).toBe(0);
    expect(p.data.gold).toBe(0);
    expect(p.mod('armor')).toBe(whole);
    expect((await say('consertar'))[0]).toContain('Está tudo inteiro');
  });

  it('is asked for where there is a smith', async () => {
    const { say } = await hero('warrior', 'valdoren:temple');
    expect(await say('consertar')).toEqual(['Aqui ninguém conserta nada. Procure um ferreiro.']);
  });
});

describe('two weapons', () => {
  it('needs the skill, a weapon in the first hand and the other hand free, and then strikes with both', async () => {
    const { game, p, say, spawn } = await hero('warrior', 'oldwood:fork-trail', 12);
    p.inventory.push(game.world.makeItem('valdoren:steel-dagger')!);
    expect((await say('duas adaga'))[0]).toBe('Lutar com duas armas é perícia que se aprende. A sua classe aprende no nível 11.');
    p.data.skills['dual-wield'] = 85;
    expect((await say('duas adaga'))[0]).toBe('Primeiro uma arma na mão principal: EMPUNHAR <arma>.');
    await say('empunhar espada');
    expect((await say('duas adaga'))[0]).toBe('Você empunha na outra mão uma adaga de aço.');
    expect(p.equipment.dual?.key).toBe('valdoren:steel-dagger');
    const wolf = spawn('oldwood:wolf', { hp: 5000, defense: 0 });
    for (const kind of ['second-attack', 'third-attack'] as const) expect(knownPassive(game, p, kind)).toBeNull();
    await say('matar lobo');
    const { combatRound } = await import('../src/engine/combat');
    await say('hora');
    game.rng = () => 0.6;
    combatRound(game);
    const lines = await say('hora');
    expect(lines.filter((l) => /^Você .* um lobo cinzento[.!]$/.test(l))).toHaveLength(2);
    // Taking the first one off, the second moves over.
    wolf.fighting = p.fighting = null;
    p.data.position = 'standing';
    await say('remover espada');
    expect(p.equipment.wield?.key).toBe('valdoren:steel-dagger');
    expect(p.equipment.dual).toBeUndefined();
  });
});

describe('the tricks of creatures', () => {
  it('knock a weapon out of the hand, but never out of the character', async () => {
    const { game, p, say, spawn } = await hero();
    await say('empunhar espada');
    p.data.skills = {};
    const thug = spawn('oldwood:wolf', { level: 12, hp: 5000, moves: ['disarm'], damage: [1, 1, 0] });
    p.fighting = thug;
    thug.fighting = p;
    const { combatRound } = await import('../src/engine/combat');
    for (let n = 0; n < 400 && p.equipment.wield; n++) {
      game.rng = Math.random;
      p.data.hp = 200;
      p.data.move = 200;
      combatRound(game);
    }
    expect(p.equipment.wield).toBeUndefined();
    expect(p.inventory.some((i) => i.key === 'school:training-sword')).toBe(true);
  });

  it('hold nobody on the ground for good: who has just got up keeps its feet for a while', async () => {
    const { game, p, spawn } = await hero();
    const wolf = spawn('oldwood:wolf', { hp: 5000 });
    expect(knockDown(game, wolf, 2)).toBe(true);
    expect(knockDown(game, wolf, 2)).toBe(false);
    const { combatRound } = await import('../src/engine/combat');
    p.fighting = wolf;
    wolf.fighting = p;
    game.rng = () => 0;
    combatRound(game);
    combatRound(game);
    expect(wolf.dazed).toBe(0);
    expect(wolf.steady).toBeGreaterThan(0);
    expect(knockDown(game, wolf, 2)).toBe(false);
    for (let n = 0; n < 3; n++) combatRound(game);
    expect(knockDown(game, wolf, 2)).toBe(true);
  });
});

describe('fighting and walking tire', () => {
  it('spends movement each round, and more under a load', async () => {
    const { game, p, spawn } = await hero();
    const wolf = spawn('oldwood:wolf', { hp: 5000, damage: [1, 1, 0] });
    const { combatRound } = await import('../src/engine/combat');
    const spent = (): number => {
      p.fighting = wolf;
      wolf.fighting = p;
      p.data.move = 200;
      combatRound(game);
      return 200 - p.data.move;
    };
    const light = spent();
    expect(light).toBeGreaterThan(0);
    while (p.load < 100) p.inventory.push(game.world.makeItem('valdoren:iron-mace') ?? game.world.makeItem('school:training-mace')!);
    expect(spent()).toBeGreaterThan(light);
  });
});

describe('prices and old characters', () => {
  it('charges each people its own price in the shops', async () => {
    const elf = await hero('mage', 'school:shop', 1, 'elf');
    const human = await hero('mage', 'school:shop', 1, 'human');
    const price = async (h: typeof elf): Promise<number> => Number((await h.say('lista')).find((l) => l.includes('pergaminho de retorno'))!.trim().split(/\s+/)[0]);
    const { races } = elf.game.data;
    expect(await price(human)).toBe(20);
    expect(await price(elf)).toBe(Math.round(20 * races.elf!.price));
  });

  it('brings a character of the old rules over: no alignment, no style, skills down to the cap of the class, everything earned kept', async () => {
    const { game, p } = await hero();
    const old = { ...structuredClone(p.data), schemaVersion: 6, align: 400, style: 'aggressive', hunger: 60, thirst: -5, attrPoints: 2, skills: { kick: 100, swords: 70 } } as unknown as CharData;
    delete (old as { mind?: number }).mind;
    const now = upgradeCharData(old, game.data.tables, 'warrior', game.data.skills, 8);
    expect(now).toMatchObject({ schemaVersion: 7, mind: 0, hunger: 48, thirst: 0, attrPoints: 2, skills: { kick: 85, swords: 70 }, attrs: p.data.attrs });
    expect(now).not.toHaveProperty('align');
    expect(now).not.toHaveProperty('style');
  });

  it('takes half of what was gained inside the level when a character dies past level 3', async () => {
    const { game, p } = await hero();
    p.data.xp = 1001;
    die(game, p, null);
    expect(p.data.xp).toBe(501);
    expect(p.level).toBe(8);
  });
});
