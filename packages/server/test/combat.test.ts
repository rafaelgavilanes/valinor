import type { FxMsg } from '@aurinor/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { gainXp } from '../src/engine/advance';
import { die, fleeWay } from '../src/engine/combat';
import { PULSES } from '../src/engine/loop';
import { blowWord, hitChance, hitNeeds, loadFactor, killXp, mobAttack, mobDamage, mobHp, mobXp } from '../src/engine/rules';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

/** A warrior at a room of the school, with dice that always roll the middle: a die of 20 at 10. */
async function fighter(room: string, name = 'Davi') {
  const made = makeGame({}, room);
  made.game.rng = () => 0.5;
  const c = new TestClient(made.gateway, made.game);
  await c.create(`${name.toLowerCase()}@example.com`, name);
  const p = made.game.world.findPlayer(name)!;
  const rounds = (n: number): void => {
    for (let i = 0; i < PULSES.round * n; i++) made.game.loop.step();
  };
  const ticks = (n: number): void => {
    for (let i = 0; i < PULSES.tick * n; i++) made.game.loop.step();
  };
  c.clear();
  return { ...made, c, p, rounds, ticks };
}

const fx = (c: TestClient): string[] => c.msgs.filter((m): m is FxMsg => m.t === 'fx').map((m) => m.fx);

describe('the rules', () => {
  const { game } = makeGame();
  const t = game.data.tables;

  it('follows the tables of the design', () => {
    expect([1, 2, 3, 4, 5, 10, 15, 20, 50].map((l) => mobHp(t, l))).toEqual([15, 23, 32, 43, 55, 133, 240, 378, 1833]);
    expect([1, 5, 15].map((l) => mobXp(t, l))).toEqual([65, 337, 1997]);
    expect(mobDamage(t, 1)).toEqual([1, 4, 1]);
    expect(mobDamage(t, 10)).toEqual([1, 13, 10]);
    expect([1, 5, 10, 15].map((l) => mobAttack(t, l))).toEqual([2, 6, 11, 16]);
  });

  it('keeps the chance to hit between 5% and 95%', () => {
    // A die of 20: with nothing on either side, half of the blows land. A point of attack is a point of the die; defense takes two.
    expect(hitChance(t, 0, 0)).toBe(50);
    expect(hitChance(t, 5, 0)).toBe(75);
    expect(hitChance(t, 5, 4)).toBe(65);
    // The worst roll always misses and the best always lands.
    expect(hitNeeds(t, 40, 0)).toBe(1);
    expect(hitChance(t, 40, 0)).toBe(95);
    expect(hitChance(t, 0, 80)).toBe(5);
  });

  it('pays more for a stronger creature and nothing for a much weaker one', () => {
    expect(killXp(100, 5, 5)).toBe(100);
    expect(killXp(100, 5, 7)).toBe(120);
    expect(killXp(100, 5, 15)).toBe(150);
    expect(killXp(100, 5, 3)).toBe(70);
    expect(killXp(100, 10, 2)).toBe(0);
  });

  it('names a blow by the share of health it takes, a little louder on who is already hurt', () => {
    expect([0, 1, 3, 6, 10, 14, 20, 30, 50, 80, 100].map((d) => blowWord(d, 100, 100))).toEqual([0, 2, 4, 7, 11, 13, 16, 17, 19, 22, 23]);
    expect(blowWord(3, 10, 100)).toBeGreaterThan(blowWord(3, 100, 100));
  });

  it('runs blind: eight tries, each one way out of ten', () => {
    let rolls = 0;
    const always = (value: number) => () => (rolls++, value);
    expect(fleeWay(always(0.05), 8, (d) => d === 'north')).toBe('north');
    expect(rolls).toBe(1);
    rolls = 0;
    // Six of the ten are ways of this world; the rest is running against a wall.
    expect(fleeWay(always(0.95), 8, () => true)).toBeNull();
    expect(rolls).toBe(8);
  });

  it('makes a loaded bag heavier on the legs', () => {
    expect([0, 0.5, 0.99, 1].map((share) => loadFactor(t, 100 * share, 100))).toEqual([1, 1, expect.any(Number), expect.any(Number)]);
    expect(loadFactor(t, 99, 100)).toBeGreaterThan(1);
  });
});

describe('a fight', () => {
  it('goes by itself, round after round, until the scarecrow falls', async () => {
    const { c, p, game, rounds } = await fighter('school:yard');
    await c.cmd('empunhar espada');
    c.clear();
    await c.cmd('matar espantalho');
    // The first blow lands with the command: 1d6 at the middle is 4, plus 3 of strength.
    expect(c.text()).toEqual(['Você parte para cima de um espantalho de treino!', 'Você DILACERA um espantalho de treino!']);
    expect(p.data.position).toBe('fighting');
    expect(c.last('vitals')).toMatchObject({ position: 'lutando', target: { name: 'um espantalho de treino', hp: 61 } });
    const target = c.last('entity')!.entity!;
    expect(target).toMatchObject({ name: 'Espantalho', hp: 61 });
    await c.cmd('norte');
    await c.cmd('oeste');
    expect(c.text()).toContain('Você está no meio de uma luta! Para sair dela, FUGIR.');
    expect(p.room.id).toBe('school:yard');

    c.clear();
    rounds(2);
    expect(c.text()).toEqual([
      'Você MUTILA um espantalho de treino!',
      'Você está melhorando em espadas. (21%)',
      'Você MUTILA um espantalho de treino!',
      'O espantalho se desmancha num monte de palha. Alguém vai ter de remontar.',
      'Você ganha 20 pontos de experiência.',
    ]);
    expect(fx(c)).toEqual(['hit', 'hit', 'die']);
    expect(p.fighting).toBeNull();
    expect(p.data.position).toBe('standing');
    // Twenty of the scarecrow, and a little for having learned something of the sword.
    expect(p.data.xp).toBe(23);
    expect(p.data.kills).toBe(1);
    expect(c.last('vitals')!.target).toBeUndefined();
    expect([...p.room.mobs].filter((m) => m.key === 'school:scarecrow')).toHaveLength(1);
    // A dummy never hits back.
    expect(p.data.hp).toBe(p.maxHp);
    void game;
  });

  it('puts the scarecrow back at the next reset', async () => {
    const { c, p, rounds, ticks } = await fighter('school:yard');
    await c.cmd('matar espantalho');
    rounds(12);
    expect([...p.room.mobs].filter((m) => m.key === 'school:scarecrow')).toHaveLength(1);
    c.clear();
    ticks(3);
    expect([...p.room.mobs].filter((m) => m.key === 'school:scarecrow')).toHaveLength(2);
    expect(c.text()).toContain('Um espantalho de treino chega.');
  });

  it('refuses a fight with townspeople, with players and where nobody fights', async () => {
    const { c, game, gateway } = await fighter('school:yard');
    const other = new TestClient(gateway, game, '10.0.0.2');
    await other.create('lia@example.com', 'Lia');
    c.clear();
    await c.cmd('matar kelda');
    await c.cmd('matar lia');
    await c.cmd('matar davi');
    await c.cmd('matar dragao');
    await c.cmd('fugir');
    expect(c.text()).toEqual([
      'A sargento Kelda não é de briga, e a guarda não ia gostar.',
      'Nesta fase, aventureiros não lutam entre si.',
      'Bater em você mesmo não ajuda ninguém.',
      'Não há ninguém assim aqui.',
      'Você não está lutando.',
    ]);
  });

  it('measures a creature before the fight', async () => {
    const { c } = await fighter('school:yard');
    await c.cmd('considerar espantalho');
    await c.cmd('considerar kelda');
    expect(c.text()).toEqual(['Um espantalho de treino: Parece uma luta justa.', 'Um espantalho de treino está em plena forma.', 'A sargento Kelda não é de briga.']);
  });

  it('is fought back by a real creature, with a body and its spoils at the end', async () => {
    const { c, p, game, rounds } = await fighter('school:cellar');
    // By hand, as CONFIG allows: nothing comes out of the body by itself.
    await c.cmd('config ouro');
    await c.cmd('config saque');
    expect(p.data.config).toEqual({ gold: false, loot: false });
    await c.cmd('vestir tudo');
    c.clear();
    await c.cmd('matar ratazana');
    const rat = p.fighting!;
    expect(rat.fighting).toBe(p);
    // Sturdier than usual, so that it lives to bite.
    rat.hp = 24;
    rounds(1);
    // The rat bites: 1d4 at the middle is 3, plus 1 of its level.
    expect(c.text().some((l) => /^Uma ratazana \S+ você[.!]$/.test(l))).toBe(true);
    expect(p.data.hp).toBe(p.maxHp - 4);
    expect(c.last('vitals')!.hp).toBe(p.maxHp - 4);
    rounds(3);
    expect(c.text()).toContain('Uma ratazana tomba sem vida.');
    expect(c.text()).toContain('Você ganha 65 pontos de experiência.');
    const corpse = p.room.items.find((i) => i.corpse)!;
    expect(corpse.name).toBe('o corpo de uma ratazana');
    const view = c.last('entities')!.list.find((e) => e.kind === 'corpse')!;
    expect(view).toMatchObject({ icon: 'corpse', actions: [{ cmd: 'pegar tudo corpo', label: 'Pegar tudo' }, { cmd: 'olhar corpo' }] });
    // Coins at the middle of [0, 2] is 1; the tail drops at 60%.
    c.clear();
    await c.cmd('olhar corpo');
    expect(c.text()).toEqual(expect.arrayContaining(['Com ele:', '  1 de ouro', '  um rabo de ratazana']));
    c.clear();
    await c.cmd('pegar tudo corpo');
    expect(c.text()).toEqual(['Você pega 1 de ouro do corpo de uma ratazana.', 'Você pega um rabo de ratazana do corpo de uma ratazana.']);
    expect(p.data.gold).toBe(16);
    void game;
  });

  it('lets the corpse of a creature fall apart', async () => {
    const { c, p, rounds, ticks, game } = await fighter('school:cellar');
    await c.cmd('vestir tudo');
    await c.cmd('matar ratazana');
    rounds(3);
    expect(p.room.items.some((i) => i.corpse)).toBe(true);
    c.clear();
    ticks(game.data.tables.death.mobCorpseTicks);
    expect(p.room.items.some((i) => i.corpse)).toBe(false);
    expect(c.text()).toContain('O corpo de uma ratazana se desfaz.');
  });

  it('runs away, sometimes', async () => {
    const { c, p, game } = await fighter('school:cellar');
    await c.cmd('vestir tudo');
    await c.cmd('matar ratazana');
    const rat = p.fighting!;
    game.rng = () => 0.99;
    c.clear();
    await c.cmd('fugir');
    expect(c.text()).toEqual(['Você tenta fugir, mas não acha por onde!']);
    expect(p.fighting).toBe(rat);
    // With no breath left nobody runs.
    p.data.move = 0;
    c.clear();
    await c.cmd('fugir');
    expect(c.text()).toEqual(['Suas pernas não respondem: você está sem fôlego para correr!']);
    p.data.move = 50;
    // The way up is the fifth of the ten.
    game.rng = () => 0.45;
    p.data.xp = 100;
    c.clear();
    await c.cmd('fugir');
    expect(c.text()[0]).toBe('Você foge para cima!');
    // In the school running costs nothing.
    expect(p.data.xp).toBe(100);
    expect(p.room.id).toBe('school:storeroom');
    expect(p.fighting).toBeNull();
    expect(rat.fighting).toBeNull();
    expect(p.data.position).toBe('standing');
  });

  it('picks up the gold and the spoils of what it kills by itself, as the standard', async () => {
    const { c, p, rounds } = await fighter('school:cellar');
    await c.cmd('vestir tudo');
    await c.cmd('matar ratazana');
    c.clear();
    rounds(4);
    expect(c.text()).toContain('Uma ratazana tomba sem vida.');
    expect(c.text()).toEqual(expect.arrayContaining(['Você pega 1 de ouro do corpo de uma ratazana.', 'Você pega um rabo de ratazana do corpo de uma ratazana.']));
    expect(p.data.gold).toBe(16);
    expect(p.inventory.some((i) => i.key === 'school:rat-tail')).toBe(true);
    // The body stays, empty.
    expect(p.room.items.find((i) => i.corpse)!.contents).toEqual([]);
    // Only the gold, when the spoils are turned off.
    await c.cmd('config saque desligar');
    p.data.hp = p.maxHp;
    await c.cmd('matar ratazana');
    c.clear();
    rounds(4);
    expect(c.text().filter((l) => l.startsWith('Você pega'))).toEqual(['Você pega 1 de ouro do corpo de uma ratazana.']);
    // PEGAR TUDO reaches into the bodies too.
    c.clear();
    await c.cmd('pegar tudo');
    expect(c.text()).toEqual(['Você pega um rabo de ratazana do corpo de uma ratazana.']);
  });

  it('pays the healer of the temple by level, once past the first levels', async () => {
    const { c, p } = await fighter('valdoren:temple');
    const talk = async (): Promise<string[]> => {
      c.clear();
      await c.cmd('falar acolito');
      return c.text();
    };
    // A beginner pays nothing.
    p.data.hp = 5;
    expect(await talk()).toEqual(["O acólito Teodric diz: 'Senta aí na beira da bacia. A água da Fonte faz o trabalho, eu só seguro a atadura.'", 'O acólito Teodric cuida dos seus ferimentos. Você está com a vida cheia.']);
    expect(p.data.gold).toBe(15);
    // At level 8 it is 2 of gold a level: 16, and the purse holds 15.
    p.rec.level = 8;
    p.data.hp = 5;
    expect(await talk()).toEqual(["O acólito Teodric diz: 'Fechar isso custa 16 de ouro, e você tem 15. Sem ouro, o remédio é DESCANSAR ou DORMIR, que a vida volta sozinha.'"]);
    expect(p.data.hp).toBe(5);
    p.data.gold = 40;
    expect((await talk()).at(-1)).toBe('O acólito Teodric cuida dos seus ferimentos. Você está com a vida cheia. Custou 16 de ouro.');
    expect(p.data.gold).toBe(24);
    expect(p.data.hp).toBe(p.maxHp);
    // Whole, there is only talk.
    expect((await talk())[0]).toMatch(/^O acólito Teodric diz: 'Machucado, é só FALAR comigo/);
  });

  it('runs by itself when cowardice says so', async () => {
    const { c, p, game, rounds } = await fighter('school:cellar');
    await c.cmd('covardia 500');
    expect(c.text()[0]).toMatch(/^Certo\. Abaixo de 15 de vida, você tenta fugir por conta própria\. \(O limite para você é 15\.\)$/);
    await c.cmd('vestir tudo');
    p.data.hp = 8;
    await c.cmd('matar ratazana');
    p.fighting!.hp = 100;
    // The die shows 9, which lands nothing on either side, and the fifth way out of ten is the stair.
    game.rng = () => 0.45;
    rounds(3);
    expect(c.text()).toContain('A covardia fala mais alto!');
    expect(p.room.id).toBe('school:storeroom');
    expect(p.data.hp).toBeGreaterThan(0);
  });

  it('attacks on sight when the creature is aggressive, and its kind joins in', async () => {
    const { c, p, game, rounds } = await fighter('school:storeroom');
    game.data.areas.find((a) => a.id === 'school')!.mobs['cellar-rat']!.flags.push('aggressive', 'assist');
    game.rng = () => 0.3;
    await c.cmd('baixo');
    c.clear();
    rounds(2);
    expect(c.text().some((l) => l === 'Uma ratazana avança sobre você!')).toBe(true);
    expect(p.fighting).not.toBeNull();
    const rats = [...p.room.mobs].filter((m) => m.key === 'school:cellar-rat');
    expect(rats.every((m) => m.fighting === p)).toBe(true);
  });

  it('keeps the fight going while the connection is down', async () => {
    const { c, p, game, gateway, rounds } = await fighter('school:cellar');
    await c.cmd('vestir tudo');
    await c.cmd('matar ratazana');
    c.drop();
    rounds(3);
    expect(p.data.kills).toBe(1);
    const again = new TestClient(gateway, game);
    await again.hello('davi@example.com');
    await again.cmd('1');
    expect(again.text()).toContain('Uma ratazana tomba sem vida.');
  });
});

describe('levels', () => {
  it('raises the level when experience pays for it', async () => {
    const { c, p, game } = await fighter('school:yard');
    const before = { hp: p.data.maxHp, mana: p.data.maxMana, move: p.data.maxMove };
    p.data.hp = 3;
    gainXp(game, p, 350);
    game.loop.step();
    expect(p.level).toBe(2);
    expect(p.data.xp).toBe(50);
    expect(c.text()).toEqual(expect.arrayContaining(['Você ganha 350 pontos de experiência.', '*** Você alcançou o nível 2! ***']));
    // Warrior: 10 to 14 of health at the middle, plus constitution.
    expect(p.data.maxHp).toBe(before.hp + 13);
    // A warrior gains no mana, and the level refills nothing: what was missing is still missing.
    expect(p.data.maxMana).toBe(before.mana);
    expect(p.data.maxMove).toBeGreaterThan(before.move);
    expect(p.data.hp).toBeLessThan(p.data.maxHp);
    expect(p.data.practices).toBe(3 + 2);
    expect(fx(c)).toContain('level');
    expect(c.last('vitals')).toMatchObject({ level: 2, xp: 50, xpNext: 1020 });
  });

  it('stops at the cap of this phase', async () => {
    const { p, game } = await fighter('school:yard');
    gainXp(game, p, 60_000_000);
    expect(p.level).toBe(game.data.tables.levelCap);
  });
});

describe('death', () => {
  it('sends the character down the way of the dead, with the body waiting in the temple', async () => {
    const { c, p, game, rounds } = await fighter('valdoren:gallery-mouth');
    await c.cmd('vestir tudo');
    // The next bite goes past fainting.
    p.data.hp = 1;
    p.data.xp = 100;
    await c.cmd('matar ratazana');
    p.fighting!.hp = 100;
    Object.defineProperty(p.fighting!, 'damage', { value: [1, 1, 30] });
    c.clear();
    rounds(1);
    expect(c.text()).toEqual(expect.arrayContaining(['Uma ratazana-do-poço acaba com você. Você morreu!', 'Até o nível 3, morrer não custa experiência.', 'O seu corpo espera por você no Templo da Fonte, com tudo o que você carregava. É só seguir para o NORTE.']));
    expect(fx(c)).toContain('die');
    expect(p.room.id).toBe('passage:shore');
    expect(p.data).toMatchObject({ hp: 1, gold: 0, deaths: 1, position: 'standing' });
    expect(p.inventory).toEqual([]);
    expect(p.equipment).toEqual({});
    expect(p.fighting).toBeNull();
    expect(p.data.corpses).toHaveLength(1);
    // The body lies in the temple from the first moment, not in the gallery where the character fell.
    expect(p.data.corpses[0]).toMatchObject({ roomId: 'valdoren:temple', gold: 15 });
    const cellar = game.world.rooms.get('valdoren:gallery-mouth')!;
    const temple = game.world.rooms.get('valdoren:temple')!;
    expect([...cellar.mobs].every((m) => m.fighting === null)).toBe(true);
    expect(cellar.items.some((i) => i.corpse)).toBe(false);
    expect(temple.items.find((i) => i.corpse)!.contents).toHaveLength(5);
    // One way only: nobody turns back, and with no breath left the dead walk all the same.
    p.data.move = 0;
    for (const back of ['sul', 'fugir']) await c.cmd(back);
    expect(p.room.id).toBe('passage:shore');
    for (const room of ['passage:lanterns', 'passage:root-bridge', 'passage:spring-foot', 'valdoren:temple']) {
      c.clear();
      await c.cmd('norte');
      expect(p.room.id).toBe(room);
    }
    expect(c.text()).toContain('Você acorda no Templo da Fonte.');
    expect(c.text()).toContain('O seu corpo está aqui ao lado, com tudo o que você carregava. PEGAR TUDO CORPO.');
    // The acolyte of the temple heals who just came back, with no gold asked: the purse stayed in the body.
    expect(c.text()).toContain('FALAR TEODRIC enche a sua vida, de graça para quem acaba de voltar.');
    p.rec.level = 9;
    c.clear();
    await c.cmd('falar teodric');
    expect(c.text()).toEqual(["O acólito Teodric diz: 'Quem acaba de voltar não paga. Suas coisas estão no seu corpo, aqui ao lado: PEGAR TUDO CORPO.'", 'O acólito Teodric cuida dos seus ferimentos. Você está com a vida cheia.']);
    expect(p.data.hp).toBe(p.maxHp);
    p.rec.level = 1;

    c.clear();
    await c.cmd('pegar tudo corpo');
    expect(c.text()).toContain('O corpo vazio se desfaz em pó.');
    expect(p.inventory).toHaveLength(5);
    expect(p.data.gold).toBe(15);
    expect(p.data.corpses).toEqual([]);
    expect(temple.items.some((i) => i.corpse)).toBe(false);
  });

  it('keeps the body for its owner only', async () => {
    const { c, p, game, gateway, rounds } = await fighter('school:yard');
    void rounds;
    die(game, p, null);
    const other = new TestClient(gateway, game, '10.0.0.2');
    await other.create('lia@example.com', 'Lia');
    game.world.place([...game.world.players.values()].find((o) => o.name === 'Lia')!, p.room);
    other.clear();
    await other.cmd('pegar tudo corpo');
    await other.cmd('pegar corpo');
    expect(other.text()).toEqual(['Esse corpo não é seu. Só quem o deixou, ou alguém do grupo dele, pode mexer nele.', 'Um corpo não se leva embora. Para pegar o que está nele: PEGAR TUDO CORPO.']);
    void c;
  });

  it('wakes in the school whoever falls in the school, beside the body and with no walk', async () => {
    const { c, p, game } = await fighter('school:cellar');
    die(game, p, null);
    expect(p.room.id).toBe('school:courtyard');
    expect(p.data.corpses[0]).toMatchObject({ roomId: 'school:courtyard' });
    game.loop.step();
    expect(c.text()).toEqual(expect.arrayContaining(['Na escola, morrer não custa experiência.', 'Você acorda no Pátio Central.', 'FALAR NAEVE enche a sua vida, de graça para quem acaba de voltar.']));
    await c.cmd('pegar tudo corpo');
    expect(p.inventory).toHaveLength(5);
    // The school is not a place anybody can choose to wake in.
    c.clear();
    await c.cmd('abrigo aqui');
    expect(c.text()[0]).toMatch(/^Aqui ninguém acorda/);
  });

  it('keeps the way and the body for whoever leaves halfway', async () => {
    const { c, p, game, gateway } = await fighter('valdoren:gallery-mouth');
    die(game, p, null);
    await c.cmd('norte');
    await c.cmd('sair');
    const again = new TestClient(gateway, game);
    await again.hello('davi@example.com');
    await again.cmd('1');
    const back = game.world.findPlayer('Davi')!;
    expect(back.room.id).toBe('passage:lanterns');
    for (let i = 0; i < 3; i++) await again.cmd('norte');
    expect(back.room.id).toBe('valdoren:temple');
    await again.cmd('pegar tudo corpo');
    expect(back.inventory).toHaveLength(5);
  });

  it('wakes in the refuge that was chosen, and goes back to the temple when the map loses it', async () => {
    const { c, p, game } = await fighter('oldwood:woodcutter-hut');
    p.rec.level = 3;
    p.data.gold = 5;
    c.clear();
    await c.cmd('abrigo aqui');
    expect(c.text()).toEqual(['Marcar o abrigo aqui custa 6 de ouro, e você tem 5.']);
    p.data.gold = 10;
    c.clear();
    await c.cmd('abrigo aqui');
    expect(c.text()[0]).toBe('Pronto. Se você morrer, acorda na Cabana do Lenhador. Custou 6 de ouro.');
    expect(p.data).toMatchObject({ gold: 4, home: 'oldwood:woodcutter-hut' });
    c.clear();
    await c.cmd('abrigo aqui');
    expect(p.data.gold).toBe(4);
    game.world.place(p, game.world.rooms.get('oldwood:fork-trail')!);
    die(game, p, null);
    expect(p.data.corpses[0]).toMatchObject({ roomId: 'oldwood:woodcutter-hut' });
    for (let i = 0; i < 4; i++) await c.cmd('norte');
    expect(p.room.id).toBe('oldwood:woodcutter-hut');
    await c.cmd('falar edrun');
    expect(p.data.hp).toBe(p.maxHp);
    await c.cmd('pegar tudo corpo');
    // A word or a scroll still takes everybody to the city.
    p.data.home = 'oldwood:gone';
    c.clear();
    await c.cmd('abrigo');
    expect(c.text()[0]).toBe('Se você morrer, acorda no Templo da Fonte.');
  });

  it('puts whoever was in a room that is no longer on the map in the temple, or at the gate of the school', async () => {
    const { p, game } = await fighter('school:yard');
    expect(game.world.roomOr('valdoren:watchtower').id).toBe('valdoren:temple');
    expect(game.world.roomOr(`${game.world.startRoom().areaId}:gone`)).toBe(game.world.startRoom());
    void p;
  });

  it('takes the body out of the world with its owner and brings it back', async () => {
    const { c, p, game, gateway } = await fighter('valdoren:gallery-mouth');
    die(game, p, null);
    const yard = game.world.rooms.get('valdoren:temple')!; // where the body waits
    expect(yard.items.some((i) => i.corpse)).toBe(true);
    await c.cmd('sair');
    expect(yard.items.some((i) => i.corpse)).toBe(false);
    const again = new TestClient(gateway, game);
    await again.hello('davi@example.com');
    await again.cmd('1');
    const corpse = yard.items.find((i) => i.corpse)!;
    expect(corpse.contents).toHaveLength(5);
    expect(corpse.gold).toBe(15);
  });

  it('hands everything back when the body falls apart', async () => {
    const { c, p, game, ticks } = await fighter('valdoren:gallery-mouth');
    die(game, p, null);
    clock.advance(31 * 60_000);
    c.clear();
    ticks(1);
    expect(c.text()).toContain('Seu corpo se desfez. Um acólito do templo traz, sem dizer palavra, o que você carregava.');
    expect(p.inventory).toHaveLength(5);
    expect(p.data.gold).toBe(15);
    expect(p.data.corpses).toEqual([]);
    expect(game.world.rooms.get('valdoren:temple')!.items.some((i) => i.corpse)).toBe(false);
  });

  it('costs experience outside the school, from level 4 on', async () => {
    const { p, game, c } = await fighter('valdoren:temple');
    p.rec.level = 5;
    p.data.xp = 1000;
    die(game, p, null);
    game.loop.step();
    // Half of what was gained inside the level.
    expect(p.data.xp).toBe(500);
    expect(c.text()).toContain('Você perdeu 500 pontos de experiência.');
    p.rec.level = 3;
    p.data.xp = 1000;
    die(game, p, null);
    expect(p.data.xp).toBe(1000);
  });
});
