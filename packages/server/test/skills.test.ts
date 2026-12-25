import type { EntitiesMsg, FxMsg, SkillsMsg, VitalsMsg } from '@aurinor/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { SUBJECTS, type MobDef } from '../src/data/schema';
import { lessonCost, subjectOf, subjectsTaught } from '../src/engine/rules';
import { join as joinGroup } from '../src/engine/group';
import { burnFires } from '../src/engine/crafts';
import { classSkills } from '../src/engine/skills';
import { PULSES } from '../src/engine/loop';
import type { Game } from '../src/game';
import { upgradeCharData } from '../src/store/migrate';
import type { CharData } from '../src/store/types';
import { hasFlag } from '../src/world/affects';
import { Mob } from '../src/world/mob';
import type { Room } from '../src/world/world';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type Made = ReturnType<typeof makeGame>;

/** Adds a character of a class to a game: at the given level, in full health, knowing everything its class teaches. */
async function join(made: Made, name: string, cls: string, level = 15, ip = '10.0.0.1') {
  const c = new TestClient(made.gateway, made.game, ip);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', cls);
  const p = made.game.world.findPlayer(name)!;
  p.rec.level = level;
  Object.assign(p.data, { maxHp: 200, hp: 200, maxMana: 200, mana: 200, maxMove: 200, move: 200 });
  for (const s of classSkills(made.game, cls)) p.data.skills[s.id] = 100;
  c.clear();
  return { c, p };
}

/** One character alone in a room, with dice that always roll the middle. */
async function hero(cls: string, room = 'school:yard', level = 15) {
  const made = makeGame({}, room);
  made.game.rng = () => 0.5;
  const { c, p } = await join(made, 'Davi', cls, level);
  const rounds = (n: number): void => {
    for (let i = 0; i < PULSES.round * n; i++) made.game.loop.step();
  };
  const ticks = (n: number): void => {
    for (let i = 0; i < PULSES.tick * n; i++) made.game.loop.step();
  };
  return { ...made, c, p, rounds, ticks };
}

/** Puts a creature of a given level in a room, outside the area's resets. */
function spawn(game: Game, room: Room, level: number, more: Partial<MobDef> = {}): Mob {
  const base = game.data.areas.find((a) => a.id === 'school')!.mobs['cellar-rat']!;
  const def: MobDef = { ...base, name: 'um lobo cinzento', label: undefined, keywords: ['lobo'], level, hp: undefined, gold: [5, 5], loot: [], flags: [], ...more };
  const mob = new Mob('school:test-wolf', def, room, 999, game.data.tables);
  room.mobs.add(mob);
  return mob;
}

const fx = (c: TestClient): string[] => c.msgs.filter((m): m is FxMsg => m.t === 'fx').map((m) => m.fx);

describe('the data', () => {
  const { game } = makeGame();
  const { data } = game;

  it('gives every class at least eight skills, one of them at level 1', () => {
    for (const cls of Object.keys(data.classes)) {
      const list = classSkills(game, cls);
      expect(list.length, cls).toBeGreaterThanOrEqual(8);
      expect(list[0]!.level, cls).toBe(1);
      expect(list.every((s) => s.level <= data.tables.levelCap), cls).toBe(true);
    }
  });

  it('gives every subject one master in the city, for every class, and a start at the school', () => {
    const teachers = data.areas.flatMap((a) => Object.values(a.mobs).filter((m) => m.teaches).map((m) => ({ area: a.id, mob: m })));
    for (const cls of Object.keys(data.classes)) {
      for (const subject of SUBJECTS) {
        if (!Object.values(data.skills).some((def) => def.classes[cls] !== undefined && subjectOf(def) === subject)) continue;
        const city = teachers.filter((t) => t.area === 'valdoren' && t.mob.teaches!.upTo === undefined && subjectsTaught(t.mob, cls).includes(subject));
        expect(city.map((t) => t.mob.name), `${cls} ${subject}`).toEqual([{ skill: 'a batedora Lysa', spell: 'Mestre Orvalen', weapon: 'a capitã Maera', craft: 'Hroda, a Ursa' }[subject]]);
        // The school begins everything but the trades, which are a thing of the road.
        expect(teachers.some((t) => t.area === 'school' && subjectsTaught(t.mob, cls).includes(subject)), `${cls} ${subject}`).toBe(subject !== 'craft');
      }
    }
    // One master to a subject: nobody in the city teaches a class everything any more.
    expect(teachers.filter((t) => t.area === 'valdoren').map((t) => t.mob.teaches!.subjects)).toEqual([['weapon'], ['spell'], ['skill'], ['craft']]);
  });

  it('keeps skill names apart from command words', () => {
    const words = new Set(game.commands.words());
    for (const skill of Object.values(data.skills)) {
      for (const name of [skill.name, ...skill.aliases]) expect(words.has(name.split(' ')[0]!), name).toBe(false);
    }
  });

  it('brings an older character up to date: no effects, and the practices everyone now starts with', () => {
    const old = { schemaVersion: 2, practices: 1, skills: {} } as unknown as CharData;
    const now = upgradeCharData(old, data.tables, 'mage', data.skills);
    expect(now).toMatchObject({ schemaVersion: 6, quests: {}, affects: [], practices: 1 + data.tables.creation.startPractices });
    // Whoever was already playing fought with whatever came to hand: every family the class trains starts as a first weapon does.
    expect(now.skills).toEqual({ daggers: 50, staves: 50 });
  });
});

describe('learning', () => {
  it('learns a skill from a master once, and from then on only by using it', async () => {
    const { c, p, game } = await hero('warrior', 'school:practice-hall', 1);
    p.data.skills = {};
    p.data.practices = 4;
    await c.cmd('praticar');
    expect(c.text()[0]).toBe('Mestre Aldric ensina perícias e armas');
    // What is not learned shows the price of the lesson. The school charges no gold.
    expect(c.text()).toContain(' 1 Chutar             1 prática');
    expect(c.text()).toContain('Práticas: 4 · Ouro: 15. PRATICAR <nome> paga a aula, que aqui não custa ouro. Depois dela, só o uso melhora.');
    // The trades are not a thing of the school.
    expect(c.text().at(-1)).toBe('O resto é com outro mestre. Em Valdoren: ofícios com Hroda, a Ursa (Tenda do Urso).');
    // The school only teaches the beginning.
    expect(c.text().some((l) => l.includes('Resgatar'))).toBe(false);
    c.clear();
    await c.cmd('praticar chutar');
    expect(c.text()).toEqual(['Mestre Aldric ensina você: chutar. (25%)', 'Para usar: CHUTAR <alvo>. Ela sobe com o uso: errar ensina, acertar ensina mais. Custou 1 prática.']);
    expect(p.data.practices).toBe(3);
    expect(p.data.gold).toBe(15);
    expect(c.last('skills')!.list.map((s) => s.cmd)).toEqual(['chutar']);
    // The master has no second lesson to give.
    c.clear();
    await c.cmd('praticar chutar');
    expect(c.text()).toEqual(["Mestre Aldric diz: 'Chutar você já sabe. Daqui em diante é usar: só o uso melhora.'"]);
    expect(p.data.practices).toBe(3);
    expect(p.data.skills.kick).toBe(25);
    await c.cmd('praticar resgatar');
    expect(c.text().at(-1)).toBe("Mestre Aldric diz: 'Isso já passa do que eu ensino. Em Valdoren: perícias com a batedora Lysa (Casa dos Batedores).'");
    p.data.practices = 0;
    p.data.skills = {};
    c.clear();
    await c.cmd('praticar chutar');
    expect(c.text()).toEqual(['Você não tem práticas sobrando. Cada nível novo traz mais.']);
  });

  it('grows with use from the first lesson on, and a miss teaches too', async () => {
    const { c, p, game } = await hero('warrior', 'school:yard', 1);
    p.data.skills = { kick: 50 };
    // The kick misses, and the hand learns from it all the same.
    const dice = [0.999, 0];
    game.rng = () => dice.shift() ?? 0.5;
    await c.cmd('chutar espantalho');
    expect(c.text()).toContain('Você aprende com o erro: chutar. (53%)');
    // The kick makes its user wait three rounds: each use is worth three lessons.
    expect(p.data.skills.kick).toBe(53);
    // One that lands teaches more.
    p.cooldowns.clear();
    p.wait = 0;
    c.clear();
    game.rng = () => 0.2;
    await c.cmd('chutar espantalho');
    expect(c.text()).toContain('Você está melhorando em chutar. (59%)');
  });

  it('charges practices and gold for a lesson in the city, more for what is more advanced', async () => {
    const { c, p, game } = await hero('warrior', 'valdoren:scouts-house', 6);
    const { data } = game;
    p.data.skills = {};
    p.data.practices = 3;
    p.data.gold = 20;
    expect(lessonCost(data.tables, 1)).toEqual({ sessions: 1, gold: 5 });
    expect(lessonCost(data.tables, 5)).toEqual({ sessions: 2, gold: 25 });
    expect(lessonCost(data.tables, 12)).toEqual({ sessions: 3, gold: 60 });
    expect(lessonCost(data.tables, 12, true)).toEqual({ sessions: 3, gold: 0 });
    await c.cmd('praticar');
    expect(c.text()).toContain(' 5 Derrubar           2 práticas, 25 ouro');
    c.clear();
    await c.cmd('praticar derrubar');
    expect(c.text()).toEqual(["A batedora Lysa diz: 'A aula de derrubar custa 25 de ouro, e você tem 20. Volte quando tiver.'"]);
    p.data.gold = 40;
    c.clear();
    await c.cmd('praticar derrubar');
    expect(c.text()).toEqual(['A batedora Lysa ensina você: derrubar. (25%)', 'Para usar: DERRUBAR <alvo>. Ela sobe com o uso: errar ensina, acertar ensina mais. Custou 2 práticas e 25 de ouro.']);
    expect(p.data).toMatchObject({ practices: 1, gold: 15 });
    c.clear();
    await c.cmd('praticar chutar');
    await c.cmd('praticar resgatar');
    expect(c.text().at(-1)).toBe('Você não tem práticas sobrando. Cada nível novo traz mais.');
    p.data.practices = 1;
    p.data.gold = 100;
    p.rec.level = 7;
    c.clear();
    await c.cmd('praticar segundo ataque');
    expect(c.text()).toEqual(['A aula de segundo ataque pede 2 práticas, e você tem 1. Cada nível novo traz mais.']);
  });

  it('needs the master of the right subject, and the right level', async () => {
    const { c, p, game } = await hero('mage', 'valdoren:barracks', 1);
    p.data.skills = {};
    // The master of arms teaches a mage its weapons, and sends it to the tower for the rest.
    await c.cmd('praticar centelha');
    expect(c.text()[0]).toBe("A capitã Maera diz: 'Isso não é comigo. Em Valdoren: magias com Mestre Orvalen (Torre do Lume).'");
    game.world.place(p, game.world.rooms.get('valdoren:lume-tower')!);
    c.clear();
    await c.cmd('praticar labareda');
    expect(c.text()).toEqual(["Mestre Orvalen diz: 'Volte no nível 5. Cada coisa a seu tempo.'"]);
    game.world.place(p, game.world.rooms.get('valdoren:square')!);
    c.clear();
    await c.cmd('praticar centelha');
    expect(c.text()[0]).toContain('Aqui não há mestre');
  });

  it('has one master for each thing in the city: weapons, skills and spells, whatever the class', async () => {
    const made = makeGame({}, 'valdoren:barracks');
    made.game.rng = () => 0.5;
    const { game } = made;
    const student = async (name: string, cls: string, skills: Record<string, number>) => {
      const { c, p } = await join(made, name, cls, 4);
      Object.assign(p.data, { skills, practices: 5, gold: 100 });
      const go = (room: string) => game.world.place(p, game.world.rooms.get(room)!);
      const say = async (cmd: string) => {
        c.clear();
        await c.cmd(cmd);
        return c.text();
      };
      return { p, go, say };
    };
    // A warrior: the master of arms lists the weapons only, and says where the rest is taught.
    const davi = await student('Davi', 'warrior', { swords: 50 });
    const arms = await davi.say('praticar');
    expect(arms.at(-1)).toBe('O resto é com outro mestre. Em Valdoren: perícias com a batedora Lysa (Casa dos Batedores) e ofícios com Hroda, a Ursa (Tenda do Urso).');
    expect(arms[0]).toBe('A capitã Maera ensina armas');
    expect(arms.some((l) => l.includes('Espadas'))).toBe(true);
    expect(arms.some((l) => l.includes('Chutar'))).toBe(false);
    expect(await davi.say('praticar espadas')).toEqual(["A capitã Maera diz: 'Espadas você já sabe. Daqui em diante é usar: só o uso melhora.'"]);
    expect(await davi.say('praticar macas')).toEqual(['A capitã Maera ensina você: maças. (25%)', 'Com uma arma dessa família na mão: ataque +0. Ela sobe a cada golpe, e mais com os que acertam. Custou 1 prática e 5 de ouro.']);
    expect(await davi.say('praticar chutar')).toEqual(["A capitã Maera diz: 'Isso não é comigo. Em Valdoren: perícias com a batedora Lysa (Casa dos Batedores).'"]);
    davi.go('valdoren:scouts-house');
    expect((await davi.say('praticar'))[0]).toBe('A batedora Lysa ensina perícias');
    expect(await davi.say('praticar chutar')).toEqual(['A batedora Lysa ensina você: chutar. (25%)', 'Para usar: CHUTAR <alvo>. Ela sobe com o uso: errar ensina, acertar ensina mais. Custou 1 prática e 5 de ouro.']);
    expect(davi.p.data.practices).toBe(3);
    // A cleric: the same master of arms sends the spells to the tower.
    const bia = await student('Bia', 'cleric', { maces: 50 });
    const armsOfBia = await bia.say('praticar');
    expect(armsOfBia.at(-1)).toBe('O resto é com outro mestre. Em Valdoren: magias com Mestre Orvalen (Torre do Lume) e ofícios com Hroda, a Ursa (Tenda do Urso).');
    expect(armsOfBia.some((l) => l.includes('Alívio'))).toBe(false);
    expect(await bia.say('praticar alivio')).toEqual(["A capitã Maera diz: 'Isso não é comigo. Em Valdoren: magias com Mestre Orvalen (Torre do Lume).'"]);
    bia.go('valdoren:lume-tower');
    expect((await bia.say('praticar'))[0]).toBe('Mestre Orvalen ensina magias');
    expect((await bia.say('praticar alivio'))[0]).toBe('Mestre Orvalen ensina você: alívio. (31%)'); // a cleric's Wisdom gives a better start
    expect(bia.p.data.practices).toBe(4);
    // The old house of a class is still there, and nobody teaches in it.
    bia.go('valdoren:chapel');
    const chapel = await bia.say('praticar');
    expect(chapel).toHaveLength(1);
    expect(chapel[0]).toMatch(/^Aqui não há mestre\. Em Valdoren: .*magias com Mestre Orvalen \(Torre do Lume\).* e ofícios com Hroda, a Ursa \(Tenda do Urso\)\./);
  });

  it('offers PRATICAR on a master only to who has something to learn there', async () => {
    const { c, p, game } = await hero('warrior', 'valdoren:lume-tower', 1);
    const taps = () => game.world.mobView([...p.room.mobs].find((m) => m.def.teaches)!, p).actions.map((a) => a.cmd);
    // A warrior casts nothing: the master of spells has no lesson for it.
    expect(taps()).not.toContain('praticar');
    c.clear();
    await c.cmd('praticar');
    expect(c.text()).toEqual(['Mestre Orvalen não tem o que ensinar à sua classe. Em Valdoren: perícias com a batedora Lysa (Casa dos Batedores), armas com a capitã Maera (Quartel da Muralha) e ofícios com Hroda, a Ursa (Tenda do Urso).']);
    game.world.place(p, game.world.rooms.get('valdoren:barracks')!);
    expect(taps()).toContain('praticar');
  });

  it('lists what the class learns, and explains each skill from its own data', async () => {
    const { c } = await hero('thief', 'valdoren:temple', 3);
    await c.cmd('pericias');
    const lines = c.text();
    expect(lines[0]).toBe('O que Ladino aprende');
    // Each thing in its own list: a thief casts nothing, so there is no list of spells.
    expect(lines.filter((l) => /^(Perícias|Magias|Armas|Ofícios)( ·|$)/.test(l))).toEqual(['Perícias', 'Armas · quanto você sabe de cada família', 'Ofícios']);
    expect(lines.some((l) => l.includes('Apunhalar') && l.includes('100%'))).toBe(true);
    expect(lines.some((l) => l.includes('Esconder') && l.includes('nível 4'))).toBe(true);
    c.clear();
    await c.cmd('ajuda apunhalar');
    expect(c.text()[0]).toBe('Apunhalar — perícia');
    expect(c.text().at(-1)).toBe('Como usar: APUNHALAR <alvo>. Custa 5 de movimento.');
    c.clear();
    await c.cmd('ajuda casca de pedra');
    expect(c.text()[0]).toBe('Casca de pedra — magia');
    c.clear();
    await c.cmd('ajuda pericias');
    expect(c.text()[0]).toBe('Perícias, magias e armas');
  });
});

describe('using a skill', () => {
  it('kicks on top of the round, spends movement and waits for the cooldown', async () => {
    const { c, p, game, rounds } = await hero('warrior');
    const wolf = spawn(game, p.room, 15);
    await c.cmd('chutar lobo');
    expect(c.text()).toEqual(['Seu chute pega um lobo cinzento em cheio.']);
    expect(wolf.hp).toBeLessThan(wolf.maxHp);
    expect(p.data.move).toBe(197);
    expect(p.fighting).toBe(wolf);
    expect(wolf.fighting).toBe(p);
    expect(c.last('skills')!.list.find((s) => s.id === 'kick')).toMatchObject({ cmd: 'chutar', move: 3, target: 'enemy', wait: 3 });
    // The skill takes its time: the next command waits for the round to pass.
    c.clear();
    await c.cmd('chutar');
    expect(c.text().join(' ')).not.toContain('Ainda não');
    rounds(1);
    expect(c.text().join(' ')).toContain('Ainda não: chutar fica pronta em 2 rodadas.');
    rounds(3);
    c.clear();
    const before = wolf.hp;
    await c.cmd('chutar');
    expect(c.text()[0]).toBe('Seu chute pega um lobo cinzento em cheio.');
    expect(wolf.hp).toBeLessThan(before);
  });

  it('tells apart what is not learned, what belongs to another class and what is still too advanced', async () => {
    const { c, p } = await hero('warrior', 'school:yard', 2);
    p.data.skills = {};
    await c.cmd('chutar espantalho');
    await c.cmd('derrubar espantalho');
    await c.cmd('apunhalar espantalho');
    await c.cmd('conjurar centelha espantalho');
    await c.cmd('conjurar abracadabra');
    await c.cmd('segundo ataque');
    expect(c.text()).toEqual([
      'Você ainda não aprendeu chutar. Procure quem ensina perícias e use PRATICAR CHUTAR.',
      'Derrubar só se aprende no nível 5.',
      'Apunhalar é coisa de Ladino.',
      'Centelha é coisa de Mago.',
      'Você não conhece magia com esse nome. MAGIAS mostra as suas.',
      'Segundo ataque só se aprende no nível 7.',
    ]);
  });

  it('fails when the dice say so, and a failed attack still starts the fight', async () => {
    const { c, p, game } = await hero('warrior');
    const wolf = spawn(game, p.room, 15);
    game.rng = () => 0.99;
    await c.cmd('chutar lobo');
    expect(c.text()).toEqual(['Seu chute passa longe de um lobo cinzento.']);
    expect(wolf.hp).toBe(wolf.maxHp);
    expect(p.fighting).toBe(wolf);
    expect(p.data.move).toBe(197);
  });

  it('knocks a creature down for the rounds the skill says', async () => {
    const { c, p, game, rounds } = await hero('warrior');
    const wolf = spawn(game, p.room, 15, { hp: 5000 });
    await c.cmd('derrubar lobo');
    expect(wolf.dazed).toBe(2);
    c.clear();
    rounds(2);
    expect(c.text().filter((l) => l.includes('lobo cinzento tenta se levantar') || l.includes('lobo cinzento se põe de pé'))).toHaveLength(2);
    expect(p.data.hp).toBe(200);
    rounds(1);
    expect(p.data.hp).toBeLessThan(200);
  });

  it('strikes twice in a round with the second attack', async () => {
    const { c, p, game, rounds } = await hero('warrior');
    spawn(game, p.room, 15, { hp: 5000 });
    await c.cmd('matar lobo');
    c.clear();
    rounds(1);
    expect(c.text().filter((l) => l.startsWith('Você ') && l.includes('lobo cinzento'))).toHaveLength(2);
    p.data.skills['second-attack'] = 0;
    c.clear();
    rounds(1);
    expect(c.text().filter((l) => l.startsWith('Você ') && l.includes('lobo cinzento'))).toHaveLength(1);
  });

  it('dodges and parries some of the blows', async () => {
    const { c, p, game, rounds } = await hero('thief');
    spawn(game, p.room, 15, { hp: 5000 });
    game.rng = () => 0.1;
    await c.cmd('matar lobo');
    rounds(1);
    expect(c.text()).toContain('Você se esquiva do golpe de um lobo cinzento.');
    expect(p.data.hp).toBe(200);
  });

  it('opens a fight from behind with a pointed weapon, and only then', async () => {
    const { c, p, game } = await hero('thief');
    const wolf = spawn(game, p.room, 15, { hp: 5000 });
    await c.cmd('apunhalar lobo');
    expect(c.text()).toEqual(['Para apunhalar você precisa de uma arma na mão.']);
    await c.cmd('empunhar adaga');
    c.clear();
    await c.cmd('apunhalar lobo');
    expect(c.text()[0]).toBe('Você chega por trás e enterra a lâmina em um lobo cinzento!');
    // Level 15: the blow of the dagger, 2 + 0.15 × 15 times over.
    const blow = 5000 - wolf.hp;
    expect(blow).toBeGreaterThan(12);
    c.clear();
    await c.cmd('apunhalar lobo');
    expect(c.text()).toEqual([]);
    for (let i = 0; i < PULSES.round; i++) game.loop.step();
    expect(c.text()).toContain('No meio da luta não dá para usar apunhalar.');
  });

  it('lifts the gold of a creature, once', async () => {
    const { c, p, game } = await hero('thief');
    const wolf = spawn(game, p.room, 5);
    const gold = p.data.gold;
    await c.cmd('furtar lobo');
    expect(p.data.gold).toBeGreaterThan(gold);
    expect(wolf.fighting).toBeNull();
    for (let i = 0; i < PULSES.round * 4; i++) game.loop.step();
    c.clear();
    await c.cmd('furtar lobo');
    expect(c.text().at(-1)).toBe('Você apalpa os bolsos de um lobo cinzento e não acha nada.');
  });
});

describe('spells', () => {
  it('gives the ranger a few spells of the woods beside the skills: on itself and on the enemy', async () => {
    const { c, p, game } = await hero('ranger', 'school:yard', 10);
    await c.cmd('pericias');
    // A ranger now has the four lists: it is the one class that fights by skill and also casts.
    expect(c.text().filter((l) => /^(Perícias|Magias|Armas|Ofícios)( ·|$)/.test(l))).toEqual(['Perícias', 'Magias', 'Armas · quanto você sabe de cada família', 'Ofícios']);
    const ranger = Object.entries(game.data.skills).filter(([, def]) => def.kind === 'spell' && def.classes.ranger !== undefined);
    expect(ranger.map(([, def]) => `${def.name} ${def.classes.ranger}`).sort()).toEqual(['casca de carvalho 10', 'cegueira 7', 'seiva 5']);
    expect(game.data.skills.maces!.classes.ranger).toBe(1);

    p.data.hp = 100;
    c.clear();
    await c.cmd('conjurar seiva');
    expect(c.text()).toEqual(['Suas feridas se fecham como casca nova.']);
    expect(p.data.hp).toBeGreaterThan(100);
    p.wait = 0;
    c.clear();
    await c.cmd('conjurar casca de carvalho');
    expect(c.text()).toEqual(['Sua pele escurece e engrossa como casca de carvalho.']);
    expect(p.mod('armor')).toBeGreaterThanOrEqual(4);
    const wolf = spawn(game, p.room, 5, { hp: 5000 });
    p.wait = 0;
    c.clear();
    await c.cmd('conjurar cegueira lobo');
    expect(c.text()).toEqual(['Os olhos de um lobo cinzento se turvam, e os golpes começam a sair no vazio.']);
    expect(wolf.affects.map((a) => a.name)).toEqual(['cegueira']);
    expect(wolf.affects[0]!.mods).toMatchObject({ hit: -4, armor: -2 });
  });

  it('casts on the creature named, on the opponent when none is named, and burns half the mana on a failure', async () => {
    const { c, p, game, rounds } = await hero('mage');
    const wolf = spawn(game, p.room, 15, { hp: 5000 });
    await c.cmd('conjurar centelha lobo');
    expect(c.text()).toEqual(['Uma centelha salta da sua mão e estala em um lobo cinzento.']);
    expect(fx(c)).toContain('cast');
    expect(p.data.mana).toBe(195);
    // 1d6 at the middle is 4, plus the level, plus the bonus of intelligence.
    expect(5000 - wolf.hp).toBeGreaterThanOrEqual(19);
    rounds(1);
    c.clear();
    await c.cmd('cj corisco');
    expect(c.text()[0]).toBe('Um corisco rasga o ar e explode em um lobo cinzento!');
    rounds(1);
    // A spell known by heart never fails; one half learned does.
    p.data.skills.flame = 50;
    game.rng = () => 0.99;
    const mana = p.data.mana;
    c.clear();
    await c.cmd('conjurar labareda');
    expect(c.text()).toContain('Você perde a concentração, e labareda se desfaz.');
    expect(p.data.mana).toBe(mana - 6);
  });

  it('refuses a spell without the mana for it', async () => {
    const { c, p, game } = await hero('mage');
    spawn(game, p.room, 15);
    p.data.mana = 3;
    await c.cmd('conjurar centelha lobo');
    expect(c.text()).toEqual(['Você não tem mana para centelha. (precisa de 5, tem 3)']);
  });

  it('answers to the name of the spell alone, and to a name of more than one word with a target', async () => {
    const made = makeGame({}, 'valdoren:temple');
    made.game.rng = () => 0.5;
    const { c, p } = await join(made, 'Davi', 'mage');
    const { c: friend, p: lia } = await join(made, 'Lia', 'warrior', 15, '10.0.0.2');
    c.clear();
    await c.cmd('conjurar casca de pedra lia');
    expect(c.text()).toEqual(['A pele de Lia ganha um tom de pedra.']);
    expect(friend.text()).toContain('Davi toca o seu ombro, e sua pele endurece como seixo de rio.');
    expect(lia.affects.map((a) => a.name)).toEqual(['casca de pedra']);
    for (let i = 0; i < PULSES.round; i++) made.game.loop.step();
    c.clear();
    await c.cmd('casca');
    expect(c.text()).toEqual(['Sua pele endurece como seixo de rio.']);
    expect(p.affects).toHaveLength(1);
  });

  it('heals the caster or a companion', async () => {
    const made = makeGame({}, 'valdoren:temple');
    made.game.rng = () => 0.5;
    const { c, p } = await join(made, 'Davi', 'cleric');
    const { p: lia } = await join(made, 'Lia', 'warrior', 15, '10.0.0.2');
    p.data.hp = 100;
    lia.data.hp = 100;
    c.clear();
    await c.cmd('conjurar alivio');
    expect(c.text()).toEqual(['Um calor bom corre pelo seu corpo, e os cortes se fecham.']);
    // 1d8 at the middle is 5, plus one per level.
    expect(p.data.hp).toBe(120);
    expect(fx(c)).toContain('heal');
    for (let i = 0; i < PULSES.round; i++) made.game.loop.step();
    await c.cmd('conjurar cura lia');
    expect(lia.data.hp).toBe(100 + 15 + 30);
    for (let i = 0; i < PULSES.round; i++) made.game.loop.step();
    p.data.hp = 100;
    lia.data.hp = 100;
    // A group spell reaches the companions in the room, and nobody else.
    await c.cmd('conjurar roda de cura');
    expect(p.data.hp).toBeGreaterThan(100);
    expect(lia.data.hp).toBe(100);
    for (let i = 0; i < PULSES.round * 3; i++) made.game.loop.step();
    joinGroup(made.game, p, lia);
    p.data.hp = 100;
    await c.cmd('conjurar roda de cura');
    expect(p.data.hp).toBeGreaterThan(100);
    expect(lia.data.hp).toBeGreaterThan(100);
  });

  it('blesses for a while, shows it in EFEITOS and on the status bar, and lets it wear off', async () => {
    const { c, p, ticks, rounds } = await hero('cleric', 'valdoren:temple');
    const before = p.mod('hit');
    await c.cmd('conjurar bencao');
    expect(p.mod('hit')).toBe(before + 2);
    expect((c.last('vitals') as VitalsMsg).affects).toEqual([{ name: 'bênção', ticks: 8 }]);
    rounds(1);
    c.clear();
    await c.cmd('efeitos');
    expect(c.text()).toEqual(['Efeitos sobre você', '  Bênção                 cerca de 8 minutos', '    ataque +2, defesa +1']);
    c.clear();
    ticks(8);
    expect(c.text()).toContain('A bênção que acompanhava você se desfaz.');
    expect(p.mod('hit')).toBe(before);
    expect(p.affects).toEqual([]);
  });

  it('takes its share off every blow with a protection', async () => {
    const { c, p, game, rounds } = await hero('cleric');
    spawn(game, p.room, 15, { hp: 5000, damage: [1, 1, 19] });
    await c.cmd('matar lobo');
    rounds(1);
    expect(p.data.hp).toBe(180);
    await c.cmd('conjurar amparo');
    rounds(1);
    p.data.hp = 200;
    rounds(1);
    // Thirty percent off twenty.
    expect(p.data.hp).toBe(186);
  });

  it('puts a creature to sleep, and the first blow on it counts double', async () => {
    const { c, p, game, rounds } = await hero('mage');
    const wolf = spawn(game, p.room, 10, { hp: 5000, flags: ['aggressive'] });
    await c.cmd('conjurar torpor lobo');
    expect(c.text()).toEqual(['Os olhos de um lobo cinzento pesam, e o corpo cede.']);
    expect(wolf.asleep).toBe(true);
    expect(p.fighting).toBeNull();
    expect((c.last('entity')!.entity!)).toMatchObject({ pose: 'sleep', state: 'dormindo' });
    rounds(3);
    // Asleep, it does not attack whoever stands next to it.
    expect(wolf.fighting).toBeNull();
    c.clear();
    await c.cmd('conjurar torpor lobo');
    expect(c.text()).toEqual(['Um lobo cinzento já está dormindo.']);
    await c.cmd('matar lobo');
    expect(c.text()).toContain('Um lobo cinzento acorda!');
    expect(wolf.asleep).toBe(false);
    expect(wolf.fighting).toBe(p);
    // Bare hands: 1d3 at the middle is 2, twice.
    expect(5000 - wolf.hp).toBeGreaterThanOrEqual(4);
  });

  it('rains on every creature of the room', async () => {
    const { c, p, game } = await hero('mage');
    const a = spawn(game, p.room, 15, { hp: 5000 });
    const b = spawn(game, p.room, 15, { hp: 5000 });
    await c.cmd('conjurar chuva de pedras');
    expect(a.hp).toBeLessThan(5000);
    expect(b.hp).toBeLessThan(5000);
    expect(a.fighting).toBe(p);
    expect(b.fighting).toBe(p);
    // The scarecrows were standing there too.
    expect([...p.room.mobs].filter((m) => m.key === 'school:scarecrow').every((m) => m.hp < m.maxHp || m.hp <= 0)).toBe(true);
  });

  it('makes bread and water out of a prayer, and takes the cleric home with a word', async () => {
    const { c, p, rounds, game } = await hero('cleric', 'school:yard');
    await c.cmd('conjurar fartura');
    expect(p.inventory.map((i) => i.key)).toEqual(expect.arrayContaining(['valdoren:lume-bread', 'valdoren:spring-flask']));
    rounds(1);
    // In the school the word only gets as far as its courtyard: nobody leaves it that way.
    await c.cmd('conjurar palavra de retorno');
    expect(p.room.id).toBe('school:courtyard');
    game.world.place(p, game.world.rooms.get('valdoren:south-gate')!);
    p.data.mana = 200;
    rounds(3);
    await c.cmd('conjurar palavra de retorno');
    expect(p.room.id).toBe('valdoren:temple');
  });

  it('lights a dark room with a spell of light', async () => {
    const { c, p } = await hero('mage', 'school:cellar');
    expect(c.last('room')).toBeUndefined();
    await c.cmd('olhar');
    expect(c.text()).toContain('Escuridão');
    c.clear();
    await c.cmd('conjurar lume');
    expect(hasFlag(p, 'light')).toBe(true);
    expect(c.last('room')).toMatchObject({ dark: false });
  });
});

describe('hiding and sneaking', () => {
  it('takes a hidden character out of the picture of the others until it moves or speaks', async () => {
    const made = makeGame({}, 'valdoren:temple');
    made.game.rng = () => 0.5;
    const { c, p } = await join(made, 'Davi', 'thief');
    const { c: other } = await join(made, 'Lia', 'warrior', 15, '10.0.0.2');
    other.clear();
    c.clear();
    await c.cmd('esconder');
    expect(c.text()).toEqual(['Você se encolhe num canto escuro e some de vista.']);
    expect(hasFlag(p, 'hidden')).toBe(true);
    expect(other.msgs).toContainEqual(expect.objectContaining({ t: 'entity', op: 'leave', id: `p:${p.id}` }));
    other.clear();
    await other.cmd('olhar');
    expect(other.text().join(' ')).not.toContain('Davi');
    expect((other.last('entities') as EntitiesMsg).list.map((e) => e.name)).not.toContain('Davi');
    await other.cmd('olhar davi');
    expect(other.text().at(-1)).toBe('Você não vê isso aqui.');
    // The one who hides still sees itself.
    for (let i = 0; i < PULSES.round; i++) made.game.loop.step();
    await c.cmd('olhar');
    expect((c.last('entities') as EntitiesMsg).list.find((e) => e.self)).toMatchObject({ state: 'escondido' });
    other.clear();
    c.clear();
    await c.cmd('dizer buu');
    expect(c.text()).toContain('Você sai das sombras.');
    expect(hasFlag(p, 'hidden')).toBe(false);
    expect(other.msgs).toContainEqual(expect.objectContaining({ t: 'entity', op: 'enter', id: `p:${p.id}` }));
  });

  it('keeps creatures that attack on sight off a hidden character, and mostly off a sneaking one', async () => {
    const { c, p, game, rounds } = await hero('thief');
    const wolf = spawn(game, p.room, 5, { flags: ['aggressive'], hp: 5000 });
    game.rng = () => 0.4;
    await c.cmd('esgueirar');
    rounds(5);
    expect(wolf.fighting).toBeNull();
    await c.cmd('esconder');
    p.data.affects = p.data.affects.filter((a) => !a.flags?.includes('sneak'));
    rounds(5);
    expect(wolf.fighting).toBeNull();
    await c.cmd('dizer ei');
    rounds(1);
    expect(wolf.fighting).toBe(p);
  });
});

describe('poison', () => {
  it('poisons with a coated blade: the creature weakens, and the poison bites every tick', async () => {
    const { c, p, game, rounds } = await hero('thief');
    const wolf = spawn(game, p.room, 15, { hp: 5000 });
    await c.cmd('empunhar adaga');
    await c.cmd('envenenar');
    expect(hasFlag(p, 'venom')).toBe(true);
    rounds(1);
    game.rng = () => 0.2;
    c.clear();
    await c.cmd('matar lobo');
    expect(c.text()).toContain('O veneno da sua lâmina entra no sangue de um lobo cinzento.');
    expect(hasFlag(wolf, 'poison')).toBe(true);
    // A level 15 creature attacks at 1 + 1.6 × 15 = 25.
    expect(wolf.attack).toBe(25 - 2);
    // Out of the fight, the poison goes on working, and the kill still counts.
    p.fighting = null;
    wolf.fighting = null;
    p.data.position = 'standing';
    wolf.hp = 10;
    game.world.place(p, game.world.rooms.get('school:courtyard')!);
    const kills = p.data.kills;
    for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    expect(wolf.room.mobs.has(wolf)).toBe(false);
    expect(p.data.kills).toBe(kills + 1);
  });

  it('cures poison with the right spell', async () => {
    const { c, p } = await hero('cleric', 'valdoren:temple');
    p.data.affects.push({ id: 'venom', name: 'veneno', ticks: 5, flags: ['poison'], dot: 3 });
    await c.cmd('conjurar purificar');
    expect(c.text()).toEqual(['O veneno sai de você num suor frio.']);
    expect(p.affects).toEqual([]);
  });

  it('bites a poisoned character every tick, without ever killing it', async () => {
    const { c, p, ticks } = await hero('warrior', 'valdoren:temple');
    p.data.affects.push({ id: 'venom', name: 'veneno', ticks: 2, flags: ['poison'], dot: 500 });
    ticks(1);
    expect(c.text()).toContain('O veneno queima por dentro.');
    expect(p.data.hp).toBeGreaterThanOrEqual(1);
    expect(p.data.hp).toBeLessThan(60);
    expect((c.last('vitals') as VitalsMsg).notes).toContain('envenenado');
  });
});

describe('in a group', () => {
  async function party() {
    const made = makeGame({}, 'school:yard');
    made.game.rng = () => 0.5;
    const tank = await join(made, 'Davi', 'warrior');
    const mage = await join(made, 'Lia', 'mage', 15, '10.0.0.2');
    const wolf = spawn(made.game, tank.p.room, 15, { hp: 5000 });
    const rounds = (n: number): void => {
      for (let i = 0; i < PULSES.round * n; i++) made.game.loop.step();
    };
    return { ...made, tank, mage, wolf, rounds };
  }

  it('rescues a companion: the creature turns to the rescuer', async () => {
    const { tank, mage, wolf, rounds } = await party();
    await mage.c.cmd('conjurar centelha lobo');
    expect(wolf.fighting).toBe(mage.p);
    await tank.c.cmd('resgatar lia');
    expect(tank.c.text()).toContain('Você se põe na frente de Lia!');
    expect(mage.c.text()).toContain('Davi se põe na sua frente!');
    expect(wolf.fighting).toBe(tank.p);
    expect(tank.p.fighting).toBe(wolf);
    rounds(3);
    tank.c.clear();
    await tank.c.cmd('resgatar lia');
    expect(tank.c.text().at(-1)).toBe('Ninguém está atacando Lia.');
  });

  it('provokes a creature away from whoever it was attacking', async () => {
    const { tank, mage, wolf } = await party();
    await mage.c.cmd('conjurar centelha lobo');
    await tank.c.cmd('provocar lobo');
    expect(wolf.fighting).toBe(tank.p);
  });

  it('offers the skills a character knows when a creature or a companion is tapped', async () => {
    const { tank, mage, game } = await party();
    await mage.c.cmd('olhar');
    const list = (mage.c.last('entities') as EntitiesMsg).list;
    const wolfView = list.find((e) => e.name === 'Lobo cinzento')!;
    expect(wolfView.actions.map((a) => a.label)).toEqual(['Atacar', 'Torpor', 'Corisco', 'Quebranto', 'Medir forças', 'Olhar']);
    expect(wolfView.actions.some((a) => a.cmd === 'conjurar corisco lobo')).toBe(true);
    expect(list.find((e) => e.name === 'Davi')!.actions.map((a) => a.cmd)).toContain('conjurar casca de pedra Davi');
    void tank;
    void game;
  });
});

describe('doors', () => {
  it('stops whoever walks into a closed door, opens with the key and shuts again with the area', async () => {
    const { c, p, game, ticks } = await hero('warrior', 'valdoren:alley', 1);
    await c.cmd('olhar');
    expect(c.text()).toContain('[ Saídas: sul, oeste, baixo (porta trancada) ]');
    expect(c.last('room')!.exits).toContainEqual({ dir: 'down', door: 'locked' });
    c.clear();
    await c.cmd('baixo');
    await c.cmd('abrir baixo');
    await c.cmd('destrancar');
    expect(c.text()).toEqual(['A porta de baixo está trancada.', 'Está trancada, e você não tem a chave.', 'Você não tem a chave dessa porta.']);
    p.inventory.push(game.world.makeItem('valdoren:storeroom-key')!);
    c.clear();
    await c.cmd('destrancar baixo');
    await c.cmd('abrir');
    expect(c.text()).toEqual(['Você destranca a porta de baixo.', 'Você abre a porta de baixo.']);
    expect(c.last('room')!.exits).toContainEqual({ dir: 'down', door: 'open' });
    await c.cmd('baixo');
    expect(p.room.id).toBe('valdoren:storeroom');
    // The other side of the wall changed with it.
    expect(p.room.exits.up).toMatchObject({ closed: false, locked: false });
    await c.cmd('fechar cima');
    await c.cmd('trancar cima');
    expect(game.world.rooms.get('valdoren:alley')!.exits.down).toMatchObject({ closed: true, locked: true });
    await c.cmd('abrir cima');
    await c.cmd('cima');
    expect(p.room.id).toBe('valdoren:alley');
    // Nobody around: the next reset of the area shuts and locks it again.
    game.world.place(p, game.world.rooms.get('valdoren:square')!);
    ticks(game.data.areas.find((a) => a.id === 'valdoren')!.reset?.everyTicks ?? 5);
    expect(game.world.rooms.get('valdoren:alley')!.exits.down).toMatchObject({ closed: true, locked: true });
  });

  it('lets a thief through a lock without the key', async () => {
    const { c, p } = await hero('thief', 'valdoren:alley');
    await c.cmd('gazua');
    await c.cmd('gazua sul');
    expect(c.text()).toEqual(['Em que direção? Exemplo: GAZUA NORTE.', 'Não há porta nessa direção.']);
    c.clear();
    await c.cmd('gazua baixo');
    expect(c.text()).toEqual(['Um estalo seco: a fechadura da porta de baixo cede. Agora é só ABRIR.']);
    expect(p.room.exits.down).toMatchObject({ closed: true, locked: false });
  });
});

describe('the prompt', () => {
  it('closes every block of text with the line the player asked for', async () => {
    const { c, p, game } = await hero('warrior', 'valdoren:temple');
    await c.cmd('prompt ligar');
    expect(c.text()).toEqual(['Pronto. Sua linha de estado fica assim: <200/200pv 200/200mn 200/200mv>', '<200/200pv 200/200mn 200/200mv>']);
    c.clear();
    await c.cmd('prompt %h de %H, falta %x');
    await c.cmd('olhar');
    const text = c.msgs.filter((m) => m.t === 'text').at(-1)!;
    expect(text.t === 'text' && text.lines.at(-1)).toMatchObject({ c: 'prompt', s: '200 de 200, falta 0' });
    expect(game.world.vitalsView(p).xpNext).toBe(0);
    c.clear();
    await c.cmd('prompt desligar');
    expect(c.text()).toEqual(['Linha de estado desligada.']);
  });
});

describe('what goes to the client', () => {
  it('sends the list of skills on entering, and again when one is learned', async () => {
    const made = makeGame({}, 'school:practice-hall');
    const c = new TestClient(made.gateway, made.game);
    await c.create('davi@example.com', 'Davi', 'human', 'mage');
    expect((c.last('skills') as SkillsMsg).list).toEqual([]);
    await c.cmd('praticar centelha');
    expect((c.last('skills') as SkillsMsg).list).toEqual([{ id: 'spark', name: 'Centelha', cmd: 'conjurar centelha', kind: 'spell', mana: 5, target: 'enemy', wait: 0 }]);
  });
});

describe('trades, for outside a fight', () => {
  /** A level 5 mage with every trade learned, the tools in the bag and the dice on its side. */
  async function crafter(room: string) {
    const made = await hero('mage', room, 5);
    const { c, p, game } = made;
    for (const [id, def] of Object.entries(game.data.skills)) if (def.craft) p.data.skills[id] = 60;
    for (const key of ['valdoren:firewood', 'valdoren:fishing-rod', 'valdoren:shovel', 'valdoren:pickaxe']) p.inventory.push(game.world.makeItem(key)!);
    game.rng = () => 0.4;
    const say = async (cmd: string): Promise<string[]> => {
      p.wait = 0;
      p.cooldowns.clear();
      c.clear();
      await c.cmd(cmd);
      // What the use taught has tests of its own.
      return c.text().filter((l) => !/^Você (está melhorando em|aprende com o erro)/.test(l));
    };
    return { ...made, say };
  }

  it('opens the six trades to every class, on a list of their own, taught by one master', async () => {
    const { c, p, game } = await hero('mage', 'valdoren:bear-tent', 5);
    const crafts = Object.values(game.data.skills).filter((def) => def.craft);
    expect(crafts.map((def) => def.name).sort()).toEqual(['cavar', 'cozinhar', 'fatiar', 'fogueira', 'minerar', 'pescar']);
    for (const def of crafts) expect(Object.keys(def.classes).sort(), def.name).toEqual(Object.keys(game.data.classes).sort());
    p.data.gold = 100;
    p.data.skills = {};
    await c.cmd('praticar');
    expect(c.text()[0]).toBe('Hroda, a Ursa ensina ofícios');
    expect(c.text().slice(1, 8)).toEqual(['Ofícios', ' 1 Cozinhar           1 prática, 5 ouro', ' 1 Fatiar             1 prática, 5 ouro', ' 1 Fogueira           1 prática, 5 ouro', ' 2 Pescar             1 prática, 10 ouro', ' 3 Cavar              1 prática, 15 ouro', ' 4 Minerar            1 prática, 20 ouro']);
    c.clear();
    await c.cmd('praticar cozinhar');
    expect(c.text()).toEqual(['Hroda, a Ursa ensina você: cozinhar. (47%)', 'Para usar: COZINHAR <comida>. Ela sobe com o uso: errar ensina, acertar ensina mais. Custou 1 prática e 5 de ouro.']);
    // A trade is typed, never a button of the fight.
    expect(c.last('skills')!.list.some((s) => s.cmd === 'cozinhar')).toBe(false);
    // Not learned, it says where to go.
    c.clear();
    await c.cmd('pescar');
    expect(c.text()).toEqual(['Você ainda não aprendeu pescar. Procure quem ensina ofícios e use PRATICAR PESCAR.']);
  });

  it('carves the body of game, lights a fire and roasts the meat, which only then is food', async () => {
    const { p, game, say } = await crafter('oldwood:fork-trail');
    const room = p.room;
    const body = game.world.makeCorpse('um cervo', ['cervo']);
    body.corpse = { ticksLeft: 5, meat: 'valdoren:raw-meat' };
    room.items.push(body);
    // A staff is no blade.
    expect(await say('fatiar cervo')).toEqual(['Para fatiar você precisa de uma lâmina na mão: espada, adaga, faca.']);
    p.equipment.wield = game.world.makeItem('valdoren:steel-dagger')!;
    expect(await say('fatiar cervo')).toEqual(['Você abre o corpo de um cervo e tira um naco de carne crua.']);
    expect(await say('fatiar cervo')).toEqual(['Não há carne que se aproveite no corpo de um cervo.']);
    expect(await say('comer carne')).toEqual(['Um naco de carne crua está cru. COZINHAR CARNE primeiro, diante de um fogo.']);
    expect((await say('cozinhar carne'))[0]).toContain('Para cozinhar é preciso fogo');
    expect(await say('acender fogueira')).toEqual(['Você arma um feixe de lenha, sopra a brasa, e a fogueira pega. Dá para COZINHAR nela.']);
    expect(room.fire).toBe(game.data.tables.crafts.fireTicks);
    expect(await say('olhar')).toContain('Uma fogueira arde aqui.');
    expect(await say('acender fogueira')).toEqual(['Já há fogo aceso aqui.']);
    expect(await say('cozinhar carne')).toEqual(['Você vira um naco de carne crua no fogo até dourar. Agora é um naco de carne assada.']);
    p.data.hunger = 0;
    expect((await say('comer carne'))[0]).toContain('Você come um naco de carne assada.');
    // A campfire burns down by itself.
    room.fire = 1;
    burnFires(game);
    expect(room.fire).toBe(0);
    expect(await say('cozinhar')).toEqual(['A fogueira dá o último estalo e se apaga. Sobra a cinza.', 'Para cozinhar é preciso fogo: uma lareira, um braseiro, ou uma fogueira que você mesmo acende com ACENDER FOGUEIRA.']);
  });

  it('burns the food of who gets it wrong, and cooks at a hearth without lighting anything', async () => {
    const { p, game, say } = await crafter('valdoren:tavern');
    p.inventory.push(game.world.makeItem('valdoren:raw-fish')!);
    game.rng = () => 0.99;
    expect(await say('cozinhar peixe')).toEqual(['Você se distrai um instante, e um peixe cru vira carvão.']);
    expect(p.inventory.some((i) => i.key === 'valdoren:raw-fish' || i.key === 'valdoren:roast-fish')).toBe(false);
  });

  it('fishes where there is fish, with the rod in the hand', async () => {
    const { p, game, say } = await crafter('oldwood:brook');
    expect(await say('pescar')).toEqual(['Para pescar você precisa de uma vara de pescar na mão: SEGURAR VARA.']);
    await say('segurar vara');
    const move = p.data.move;
    expect(await say('pescar')).toEqual(['Um puxão na linha! Você tira um peixe cru da água.']);
    expect(p.data.move).toBe(move - 8);
    expect(p.inventory.at(-1)!.def.raw).toBe('roast-fish');
    game.world.place(p, game.world.rooms.get('oldwood:fork-trail')!);
    expect(await say('pescar')).toEqual(['Aqui não há onde pescar.']);
  });

  it('mines the old galleries with a pick, and digs up what the file or a player buried', async () => {
    const { p, game, say } = await crafter('furnas:scrap-heap');
    p.equipment.light = game.world.makeItem('valdoren:oil-lamp')!;
    expect(await say('minerar')).toEqual(['Para minerar você precisa de uma picareta na mão: SEGURAR PICARETA.']);
    await say('segurar picareta');
    expect(await say('minerar')).toEqual(['A rocha cede, e você solta uma pepita de cobre.']);
    game.world.place(p, game.world.rooms.get('marsh:old-shrine')!);
    // The file buried the silver of the altar here. Bare hands dig at half the chance: 60% of 0.5 is not enough for these dice.
    expect(p.room.buried.map((i) => i.key)).toEqual(['marsh:shrine-silver']);
    expect(await say('cavar')).toEqual(['Você cava com as mãos e não chega a lugar nenhum. Com uma pá na mão é bem mais fácil.']);
    await say('segurar pa');
    expect(p.equipment.hold?.key).toBe('valdoren:shovel');
    expect(await say('cavar')).toEqual(['A pá bate em alguma coisa. Você desenterra um cálice de prata enegrecida!']);
    expect(await say('cavar')).toEqual(['Você abre um bom buraco e não acha nada. Não há nada enterrado aqui.']);
    // What a player buries is out of sight until somebody digs.
    expect(await say('enterrar calice')).toEqual(['Você abre um buraco, põe um cálice de prata enegrecida dentro e alisa a terra por cima. Só CAVAR traz de volta.']);
    expect(p.room.items.some((i) => i.key === 'marsh:shrine-silver')).toBe(false);
    expect((await say('cavar'))[0]).toContain('Você desenterra um cálice de prata enegrecida!');
    // The reset of the area buries again what the file buries, once it is gone.
    game.world.resetArea('marsh');
    expect(p.room.buried.map((i) => i.key)).toEqual(['marsh:shrine-silver']);
  });

  it('lets each character find a prize of the world a single time, however often the area resets', async () => {
    const made = await crafter('valdoren:storeroom');
    const { c, p, game, say } = made;
    const names = () => {
      game.world.refreshRoom(p.room);
      p.flush();
      return c.last('entities')!.list.filter((e) => e.kind === 'item').map((e) => e.name);
    };
    const floor = () => p.room.items.map((i) => i.key).sort();
    p.equipment.light = game.world.makeItem('valdoren:oil-lamp')!;
    // The cellar of the tavern holds a keg and a stiletto, and the reset puts them back.
    await say('olhar');
    expect(names()).toEqual(['Barrilete de cerveja escura', 'Estilete de cabo de osso']);
    expect(await say('pegar estilete')).toEqual(['Você pega um estilete de cabo de osso.']);
    game.world.resetArea('valdoren');
    expect(floor()).toEqual(['valdoren:ale-keg', 'valdoren:stiletto']);
    // To whoever already took it, the new one is not there: not in the picture, not in the text, not to the hand.
    const seen = await say('olhar');
    expect(names()).toEqual(['Barrilete de cerveja escura']);
    expect(seen.some((l) => l.toLowerCase().includes('estilete'))).toBe(false);
    expect(await say('pegar estilete')).toEqual(['Você não vê isso aqui.']);
    expect(await say('pegar tudo')).toEqual(['Você pega um barrilete de cerveja escura.']);
    expect(floor()).toEqual(['valdoren:stiletto']);
    expect(p.data.found).toEqual(['valdoren:storeroom>valdoren:stiletto', 'valdoren:storeroom>valdoren:ale-keg']);
    game.world.resetArea('valdoren');
    expect(await say('pegar tudo')).toEqual(['Não há nada para pegar aqui.']);
    // The one in the hand is an ordinary object: dropped, it can be picked up again.
    await say('largar estilete');
    expect(await say('pegar estilete')).toEqual(['Você pega um estilete de cabo de osso.']);
    // The next character to arrive finds the prize waiting.
    const other = await join(made, 'Bia', 'thief', 5);
    game.world.place(other.p, p.room);
    other.c.clear();
    await other.c.cmd('pegar estilete');
    expect(other.c.text()).toEqual(['Você pega um estilete de cabo de osso.']);
    expect(floor()).toEqual(['valdoren:ale-keg']);

    // The same holds for what the file buries.
    game.world.place(p, game.world.rooms.get('marsh:old-shrine')!);
    await say('segurar pa');
    expect(await say('cavar')).toEqual(['A pá bate em alguma coisa. Você desenterra um cálice de prata enegrecida!']);
    game.world.resetArea('marsh');
    expect(p.room.buried.map((i) => i.key)).toEqual(['marsh:shrine-silver']);
    expect(await say('cavar')).toEqual(['Você abre um bom buraco e não acha nada. Não há nada enterrado aqui.']);
    expect(p.room.buried).toHaveLength(1);
    // Unless a quest under way asks for the object and the character no longer has it: nobody gets stuck.
    p.inventory = p.inventory.filter((i) => i.key !== 'marsh:shrine-silver');
    p.data.quests['marsh:what-the-mud-keeps'] = { step: 1, n: 0 };
    expect(await say('cavar')).toEqual(['A pá bate em alguma coisa. Você desenterra um cálice de prata enegrecida!']);
    game.world.resetArea('marsh');
    expect(await say('cavar')).toEqual(['Você abre um bom buraco e não acha nada. Não há nada enterrado aqui.']);
  });

  it('leaves meat only in the bodies of game', async () => {
    const { game } = await hero('warrior', 'oldwood:fork-trail', 15);
    const withMeat = game.data.areas.flatMap((a) => Object.entries(a.mobs).filter(([, m]) => m.meat).map(([id]) => `${a.id}:${id}`));
    expect(withMeat.sort()).toEqual(['furnas:cave-wolf', 'furnas:war-wolf', 'oldwood:boar', 'oldwood:old-boar', 'oldwood:stag', 'oldwood:wolf', 'oldwood:young-wolf']);
  });
});
