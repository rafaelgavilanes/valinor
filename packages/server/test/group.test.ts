import type { EntitiesMsg, GroupMsg, QuestsMsg } from '@aurinor/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MobDef, QuestDef } from '../src/data/schema';
import { PULSES } from '../src/engine/loop';
import type { Game } from '../src/game';
import { upgradeCharData } from '../src/store/migrate';
import type { CharData } from '../src/store/types';
import { Mob } from '../src/world/mob';
import type { Room } from '../src/world/world';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type Made = ReturnType<typeof makeGame>;

async function join(made: Made, name: string, cls = 'warrior', level = 3, ip = '10.0.0.1') {
  const c = new TestClient(made.gateway, made.game, ip);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', cls);
  const p = made.game.world.findPlayer(name)!;
  p.rec.level = level;
  Object.assign(p.data, { maxHp: 200, hp: 200, maxMana: 200, mana: 200, maxMove: 200, move: 200 });
  c.clear();
  return { c, p };
}

/** Three characters in the same room: Davi and Lia, who will group, and Otto, who stays out. */
async function three(room = 'school:yard') {
  const made = makeGame({}, room);
  made.game.rng = () => 0.5;
  const davi = await join(made, 'Davi', 'warrior', 3, '10.0.0.1');
  const lia = await join(made, 'Lia', 'cleric', 3, '10.0.0.2');
  const otto = await join(made, 'Otto', 'warrior', 3, '10.0.0.3');
  const rounds = (n: number): void => {
    for (let i = 0; i < PULSES.round * n; i++) made.game.loop.step();
  };
  const clear = (): void => [davi, lia, otto].forEach((x) => x.c.clear());
  clear();
  return { ...made, davi, lia, otto, rounds, clear };
}

async function grouped(room = 'school:yard') {
  const all = await three(room);
  await all.lia.c.cmd('seguir davi');
  await all.davi.c.cmd('agrupar tudo');
  all.clear();
  return all;
}

function spawn(game: Game, room: Room, level: number, more: Partial<MobDef> = {}): Mob {
  const base = game.data.areas.find((a) => a.id === 'school')!.mobs['cellar-rat']!;
  const def: MobDef = { ...base, name: 'um lobo cinzento', label: undefined, keywords: ['lobo'], level, hp: 1, gold: [10, 10], loot: [], flags: [], ...more };
  const mob = new Mob('school:test-wolf', def, room, 999, game.data.tables);
  room.mobs.add(mob);
  return mob;
}

const group = (c: TestClient): string[] => (c.last('group') as GroupMsg | undefined)?.members.map((m) => `${m.name}${m.leader ? '*' : ''}`) ?? [];

describe('groups', () => {
  it('forms when the companions follow and the leader takes them in', async () => {
    const { davi, lia, otto } = await three();
    await lia.c.cmd('seguir davi');
    expect(lia.c.text()).toContain('Você passa a seguir Davi.');
    expect(davi.c.text()).toContain('Lia passa a seguir você.');
    expect(otto.c.text()).toContain('Lia passa a seguir Davi.');
    expect(lia.p.group).toBeNull();
    await davi.c.cmd('agrupar tudo');
    expect(davi.c.text()).toContain('Lia entra para o grupo.');
    expect(lia.c.text()).toContain('Você agora faz parte do grupo de Davi.');
    expect(group(davi.c)).toEqual(['Davi*', 'Lia']);
    expect(group(lia.c)).toEqual(['Davi*', 'Lia']);
    expect(otto.c.last('group')).toBeUndefined();
    davi.c.clear();
    await davi.c.cmd('grupo');
    expect(davi.c.text()[0]).toBe('Grupo de Davi');
    expect(davi.c.text().slice(1, 5)).toEqual(['★ Davi, Guerreiro de nível 3', '    vida 200/200  mana 200/200  mov 200/200', '  Lia, Clérigo de nível 3', '    vida 200/200  mana 200/200  mov 200/200']);
    for (const line of davi.c.text().slice(0, 5)) expect(line.length).toBeLessThanOrEqual(45);
  });

  it('also forms from an invitation: following is how it is accepted', async () => {
    const { davi, lia } = await three();
    await davi.c.cmd('agrupar lia');
    expect(davi.c.text()).toContain('Você chama Lia para o grupo. Falta Lia seguir você.');
    const invite = lia.c.msgs.flatMap((m) => (m.t === 'text' ? m.lines : [])).find((l) => l.s.startsWith('Davi chama você'));
    expect(invite?.a).toEqual([{ cmd: 'seguir Davi', label: 'Seguir Davi' }]);
    await lia.c.cmd('seguir davi');
    expect(group(lia.c)).toEqual(['Davi*', 'Lia']);
  });

  it('marks companions in the scene and offers the right taps on other characters', async () => {
    const { davi, lia, otto } = await three();
    const view = (c: TestClient, name: string) => (c.last('entities') as EntitiesMsg).list.find((e) => e.name === name)!;
    await davi.c.cmd('olhar');
    await lia.c.cmd('seguir davi');
    // Lia follows Davi but is not in yet: Davi is offered to take her in, Otto to call her.
    expect(view(davi.c, 'Lia').actions.map((a) => a.label)).toContain('Pôr no grupo');
    await davi.c.cmd('agrupar lia');
    expect(view(davi.c, 'Lia').grouped).toBe(true);
    expect(view(lia.c, 'Davi').grouped).toBe(true);
    expect(view(otto.c, 'Lia').grouped).toBeUndefined();
    expect(view(lia.c, 'Davi').actions.map((a) => a.cmd)).toContain('seguir eu');
    expect(view(otto.c, 'Davi').actions.map((a) => a.cmd)).toEqual(expect.arrayContaining(['seguir Davi', 'acenar Davi', 'olhar Davi']));
  });

  it('refuses a circle of followers and a second leader', async () => {
    const { davi, lia, otto } = await three();
    await lia.c.cmd('seguir davi');
    await davi.c.cmd('seguir lia');
    expect(davi.c.text().at(-1)).toBe('Lia já segue você: um dos dois tem de ir na frente.');
    await davi.c.cmd('agrupar tudo');
    await lia.c.cmd('agrupar otto');
    expect(lia.c.text().at(-1)).toBe('Quem monta o grupo é Davi, que vai na frente.');
    void otto;
  });

  it('walks together: whoever follows goes where the leader goes', async () => {
    const { game, davi, lia, otto } = await grouped('school:courtyard');
    await davi.c.cmd('leste');
    expect(davi.p.room.id).toBe('school:yard');
    expect(lia.p.room.id).toBe('school:yard');
    expect(otto.p.room.id).toBe('school:courtyard');
    expect(lia.c.text()).toContain('Davi parte para o leste, e você vai atrás.');
    // Sitting down, the follower stays behind and is told why.
    await lia.c.cmd('sentar');
    lia.c.clear();
    await davi.c.cmd('oeste');
    expect(lia.p.room.id).toBe('school:yard');
    expect(lia.c.text()).toContain('Levante-se primeiro.');
    // The panel shows who is not in the room any more.
    expect((davi.c.last('group') as GroupMsg).members.find((m) => m.name === 'Lia')!.here).toBe(false);
    void game;
  });

  it('pays each blow to who gave it, and splits what the death is worth among the companions', async () => {
    const { game, davi, lia, otto, rounds } = await grouped();
    spawn(game, davi.p.room, 3);
    await davi.c.cmd('matar lobo');
    rounds(1);
    // A level 3 creature is worth 173. The blows are worth 85% of it, and Davi gave the only one; the other 15% is split in
    // two, and Lia, who did not get to fight, has half of her part.
    expect(davi.p.data.xp).toBe(147 + 13);
    expect(lia.p.data.xp).toBe(6);
    expect(otto.p.data.xp).toBe(0);
    expect(lia.c.text()).toContain('Você ganha 6 pontos de experiência.');
    expect(davi.p.data.kills).toBe(1);
    expect(lia.p.data.kills).toBe(0);
  });

  it('gives the whole kill to whoever fights alone, and nothing to who is too far from the leader', async () => {
    const { game, davi, lia, otto, rounds } = await grouped();
    spawn(game, otto.p.room, 3);
    await otto.c.cmd('matar lobo');
    rounds(1);
    expect(otto.p.data.xp).toBe(173);
    expect(davi.p.data.xp).toBe(0);
    // A leader eleven levels above: Lia has what her own blow is worth, and no part of the death.
    davi.p.rec.level = 14;
    const wolf = spawn(game, davi.p.room, 3);
    await davi.c.cmd('matar lobo');
    rounds(1);
    expect(wolf.hp).toBeLessThanOrEqual(0);
    expect(lia.p.data.xp).toBe(0);
  });

  it('splits the gold a creature carried among the companions in the room', async () => {
    const { game, davi, lia, otto, rounds } = await grouped();
    const before = davi.p.data.gold;
    spawn(game, davi.p.room, 3, { gold: [11, 11] });
    await davi.c.cmd('matar lobo');
    rounds(1);
    await davi.c.cmd('pegar tudo corpo');
    expect(davi.p.data.gold).toBe(before + 6);
    expect(lia.p.data.gold).toBe(before + 5);
    expect(otto.p.data.gold).toBe(before);
    expect(lia.c.text()).toContain('Davi divide o ouro: 5 para você.');
    davi.c.clear();
    await davi.c.cmd('dividir 10');
    expect(davi.c.text()).toContain('Você divide o ouro com o grupo: 5 para cada um.');
    expect(lia.p.data.gold).toBe(before + 10);
    await otto.c.cmd('dividir 10');
    expect(otto.c.text().at(-1)).toBe('Não há companheiro de grupo aqui para dividir.');
  });

  it('joins a companion in a fight without being told, unless asked not to', async () => {
    const { game, davi, lia, otto, rounds } = await grouped();
    const wolf = spawn(game, davi.p.room, 3, { hp: 500 });
    await davi.c.cmd('matar lobo');
    rounds(1);
    expect(lia.p.fighting).toBe(wolf);
    expect(lia.c.text()).toContain('Você entra na luta ao lado de Davi!');
    expect(otto.p.fighting).toBeNull();
    await otto.c.cmd('ajudar davi');
    expect(otto.p.fighting).toBe(wolf);
    // With it turned off, the companion waits for the command.
    game.world.rooms.get('school:yard')!.mobs.delete(wolf);
    rounds(1);
    await lia.c.cmd('autoajuda desligar');
    const other = spawn(game, davi.p.room, 3, { hp: 500 });
    await davi.c.cmd('matar lobo');
    rounds(2);
    expect(lia.p.fighting).toBeNull();
    await lia.c.cmd('ajudar');
    expect(lia.p.fighting).toBe(other);
  });

  it('talks among itself wherever each one is', async () => {
    const { davi, lia, otto } = await grouped('school:courtyard');
    await lia.c.cmd('seguir eu');
    await lia.c.cmd('agrupar');
    expect(lia.p.group).toBeNull();
    // Leaving the leader is leaving the group: with two, the group is over.
    expect(davi.c.text()).toContain('Lia saiu do grupo. O grupo se desfez.');
    await lia.c.cmd('seguir davi');
    await davi.c.cmd('agrupar lia');
    await lia.c.cmd('sentar');
    await davi.c.cmd('leste');
    lia.c.clear();
    otto.c.clear();
    await davi.c.cmd(';alguém aí?');
    expect(davi.c.text()).toContain('[Grupo] Você: alguém aí?');
    expect(lia.c.text()).toContain('[Grupo] Davi: alguém aí?');
    expect(otto.c.text()).toEqual([]);
    await otto.c.cmd('gconversa oi');
    expect(otto.c.text().at(-1)).toBe('Você não está em grupo.');
  });

  it('comes apart when the leader says so or leaves the world', async () => {
    const { game, davi, lia } = await grouped();
    await davi.c.cmd('desagrupar');
    expect(lia.p.group).toBeNull();
    expect(lia.c.text()).toContain('Davi desfez o grupo.');
    expect((lia.c.last('group') as GroupMsg).members).toEqual([]);
    await davi.c.cmd('agrupar tudo');
    expect(lia.p.group).not.toBeNull();
    await davi.c.cmd('sair');
    expect(lia.p.group).toBeNull();
    expect(lia.p.following).toBeNull();
    expect(lia.c.text()).toContain('Davi se foi. Você não segue mais ninguém.');
    void game;
  });

  it('lets a companion open the body of a fallen one', async () => {
    const { game, davi, lia, otto } = await grouped();
    const { die } = await import('../src/engine/combat');
    die(game, davi.p, null);
    // The body went to the temple with its owner: the companions walk there.
    for (const o of [lia, otto]) game.world.place(o.p, davi.p.room);
    await otto.c.cmd('pegar tudo corpo');
    expect(otto.c.text().at(-1)).toBe('Esse corpo não é seu. Só quem o deixou, ou alguém do grupo dele, pode mexer nele.');
    lia.c.clear();
    await lia.c.cmd('pegar tudo corpo');
    expect(lia.c.text().some((l) => l.startsWith('Você pega'))).toBe(true);
  });
});

describe('socials', () => {
  it('has at least thirty, each with a line for whoever does it and one for the room', async () => {
    const { game } = makeGame();
    const all = Object.values(game.data.socials);
    expect(all.length).toBeGreaterThanOrEqual(30);
    for (const s of all) expect(s.none.room).toContain('$n');
  });

  it('plays a gesture alone, at a character and at a creature', async () => {
    const { game, davi, lia, otto } = await three();
    await davi.c.cmd('sorrir');
    expect(davi.c.text()).toEqual(['Você sorri.']);
    expect(lia.c.text()).toEqual(['Davi sorri.']);
    await davi.c.cmd('acenar lia');
    expect(davi.c.text().at(-1)).toBe('Você acena para Lia.');
    expect(lia.c.text().at(-1)).toBe('Davi acena para você.');
    expect(otto.c.text().at(-1)).toBe('Davi acena para Lia.');
    spawn(game, davi.p.room, 1);
    await davi.c.cmd('encarar lobo');
    expect(davi.c.text().at(-1)).toBe('Você encara um lobo cinzento sem piscar.');
    expect(lia.c.text().at(-1)).toBe('Davi encara um lobo cinzento sem piscar.');
    await davi.c.cmd('acenar ninguem');
    expect(davi.c.text().at(-1)).toBe('Não há ninguém assim aqui.');
  });

  it('answers to the beginning of the word and to its English name, and bends to the gender of who does it', async () => {
    const made = makeGame({}, 'school:yard');
    const c = new TestClient(made.gateway, made.game);
    await c.create('nara@example.com', 'Nara', 'human', 'mage', 'ela');
    c.clear();
    await c.cmd('garg');
    expect(c.text()).toEqual(['Você gargalha até perder o fôlego.']);
    await c.cmd('blush');
    expect(c.text().at(-1)).toBe('Você fica vermelha até as orelhas.');
    // A command keeps its abbreviation: "so" is not SORRIR.
    await c.cmd('sociais');
    expect(c.text().some((l) => l.includes('sorrir'))).toBe(true);
  });

  it('keeps the words of gestures out of character names', async () => {
    const made = makeGame();
    const c = new TestClient(made.gateway, made.game);
    await c.hello('x@example.com');
    await c.cmd('novo');
    await c.cmd('Sorrir');
    expect(c.last('menu')?.error).toBeTruthy();
  });
});

describe('quests', () => {
  const extra: Record<string, QuestDef> = {
    errand: {
      name: 'Palha para a sargento',
      giver: 'shopkeeper',
      level: 1,
      intro: 'A Kelda quer palha nova. Leve duas mãos cheias a ela.',
      steps: [
        { text: 'Leve dois punhados de palha à sargento Kelda.', goal: { deliver: 'straw', count: 2, to: 'sergeant' }, done: 'Serve. Agradeça à Vessa.', gives: [] },
        { text: 'Vá até a Sala de Treino.', goal: { visit: 'practice-hall' }, done: 'O piso range, como sempre.', gives: ['bread'] },
      ],
      reward: { xp: 40, gold: 7, practices: 1, items: [] },
    },
    sequel: {
      name: 'Mais palha',
      giver: 'shopkeeper',
      level: 1,
      after: 'errand',
      intro: 'Gostei de você. Tem mais.',
      steps: [{ text: 'Fale com a Vessa de novo.', goal: { talk: 'shopkeeper' }, gives: [] }],
      reward: { xp: 0, gold: 1, practices: 0, items: [] },
    },
  };

  async function student(room = 'school:entrance') {
    const made = makeGame({}, room);
    made.game.rng = () => 0.5;
    Object.assign(made.game.data.areas.find((a) => a.id === 'school')!.quests, extra);
    const { c, p } = await join(made, 'Davi', 'warrior', 1);
    const rounds = (n: number): void => {
      for (let i = 0; i < PULSES.round * n; i++) made.game.loop.step();
    };
    const mark = (name: string) => (c.last('entities') as EntitiesMsg).list.find((e) => e.name === name)?.quest;
    const tracker = () => (c.last('quests') as QuestsMsg | undefined)?.list ?? [];
    return { ...made, c, p, rounds, mark, tracker };
  }

  it('is offered by talking and taken with ACEITAR', async () => {
    const { c, p, mark, tracker } = await student();
    await c.cmd('olhar');
    expect(mark('Halrik')).toBe('offer');
    c.clear();
    await c.cmd('falar halrik');
    expect(c.text()[0]).toMatch(/^Halrik diz: 'Quer sair daqui sabendo se virar\?/);
    expect(c.text()).toContain('Missão oferecida: Formatura. Para aceitar: ACEITAR.');
    expect(p.data.quests).toEqual({});
    await c.cmd('aceitar');
    expect(c.text()).toContain('Missão aceita: Formatura');
    expect(p.data.quests['school:graduation']).toEqual({ step: 0, n: 0 });
    expect(mark('Halrik')).toBeUndefined();
    expect(tracker()).toEqual([expect.objectContaining({ id: 'school:graduation', name: 'Formatura', step: expect.stringContaining('espantalho') })]);
    c.clear();
    await c.cmd('aceitar');
    expect(c.text()[0]).toMatch(/^Ninguém aqui ofereceu missão/);
    await c.cmd('missoes');
    expect(c.text()).toContain('Formatura — passo 1 de 4');
  });

  it('walks the school quest to the end: kills, talks and the reward', async () => {
    const { game, c, p, rounds, mark, tracker } = await student();
    await c.cmd('falar halrik');
    await c.cmd('aceitar');
    for (const step of ['norte', 'leste']) await c.cmd(step);
    await c.cmd('empunhar espada');
    for (const mob of p.room.mobs) if (!mob.isNpc) mob.hp = 1;
    await c.cmd('matar espantalho');
    rounds(1);
    expect(p.data.quests['school:graduation']).toEqual({ step: 1, n: 0 });
    expect(c.text()).toContain('A palha voa para todo lado. A sargento Kelda quase sorri.');
    // Two rats: the count shows on the way.
    const cellar = game.world.rooms.get('school:cellar')!;
    game.world.place(p, cellar);
    for (const mob of cellar.mobs) if (!mob.isNpc) mob.hp = 1;
    p.data.position = 'standing';
    await c.cmd('segurar tocha');
    await c.cmd('matar ratazana');
    rounds(2);
    expect(c.text()).toContain('[Formatura] 1 de 2.');
    expect(tracker()[0]).toMatchObject({ progress: '1/2' });
    await c.cmd('matar ratazana');
    rounds(2);
    expect(p.data.quests['school:graduation']).toEqual({ step: 2, n: 0 });
    game.world.place(p, game.world.rooms.get('school:practice-hall')!);
    await c.cmd('olhar');
    expect(mark('Mestre Aldric')).toBe('step');
    c.clear();
    await c.cmd('falar aldric');
    expect(c.text()[0]).toMatch(/^Mestre Aldric diz: 'Espantalho e ratazana\?/);
    game.world.place(p, game.world.rooms.get('school:arch')!);
    const before = { xp: p.data.xp, gold: p.data.gold, level: p.level };
    c.clear();
    await c.cmd('falar ilvara');
    expect(c.text()).toContain('Missão cumprida: Formatura!');
    expect(c.text()).toContain('Você recebe um anel de formando.');
    expect(p.data.gold).toBe(before.gold + 30);
    expect(p.level > before.level || p.data.xp === before.xp + 200).toBe(true);
    expect(p.inventory.some((i) => i.key === 'school:graduate-ring')).toBe(true);
    expect(p.data.quests['school:graduation']!.done).toBe(true);
    expect(tracker()).toEqual([]);
    // With the quest behind, she is back to her own lines.
    c.clear();
    await c.cmd('falar ilvara');
    expect(c.text()[0]).toMatch(/^Mestra Ilvara diz: 'Então você chegou ao arco/);
    await c.cmd('missoes');
    expect(c.text()).toContain('Cumpridas: Formatura.');
  });

  it('counts a kill for every companion in the room', async () => {
    const made = makeGame({}, 'school:entrance');
    made.game.rng = () => 0.5;
    const davi = await join(made, 'Davi', 'warrior', 1, '10.0.0.1');
    const lia = await join(made, 'Lia', 'cleric', 1, '10.0.0.2');
    for (const x of [davi, lia]) {
      await x.c.cmd('falar halrik');
      await x.c.cmd('aceitar');
    }
    await lia.c.cmd('seguir davi');
    await davi.c.cmd('agrupar tudo');
    for (const step of ['norte', 'leste']) await davi.c.cmd(step);
    expect(lia.p.room.id).toBe('school:yard');
    for (const mob of davi.p.room.mobs) if (!mob.isNpc) mob.hp = 1;
    await davi.c.cmd('matar espantalho');
    for (let i = 0; i < PULSES.round; i++) made.game.loop.step();
    expect(davi.p.data.quests['school:graduation']!.step).toBe(1);
    expect(lia.p.data.quests['school:graduation']!.step).toBe(1);
  });

  it('takes a delivery, a visit and what a step hands out, and opens the next quest of a chain', async () => {
    const { game, c, p, tracker, mark } = await student('school:shop');
    await c.cmd('falar vessa');
    await c.cmd('aceitar');
    expect(tracker()[0]).toMatchObject({ name: 'Palha para a sargento', progress: '0/2' });
    game.world.place(p, game.world.rooms.get('school:yard')!);
    await c.cmd('olhar');
    expect(mark('Kelda')).toBe('step');
    c.clear();
    await c.cmd('falar kelda');
    expect(c.text()[0]).toBe("A sargento Kelda diz: 'Ainda falta: você trouxe 0 de 2.'");
    p.inventory.push(game.world.makeItem('school:straw')!, game.world.makeItem('school:straw')!, game.world.makeItem('school:straw')!);
    await c.cmd('inventario');
    expect(tracker()[0]).toMatchObject({ progress: '2/2' });
    c.clear();
    await c.cmd('falar kelda');
    expect(c.text()).toEqual(expect.arrayContaining(['Você entrega 2 × um punhado de palha a a sargento Kelda.', "A sargento Kelda diz: 'Serve. Agradeça à Vessa.'", '[Palha para a sargento] Vá até a Sala de Treino.', 'Você recebe um pão dormido.']));
    expect(p.inventory.filter((i) => i.key === 'school:straw')).toHaveLength(1);
    const practices = p.data.practices;
    await c.cmd('oeste');
    c.clear();
    await c.cmd('norte');
    expect(c.text()).toEqual(expect.arrayContaining(['O piso range, como sempre.', 'Missão cumprida: Palha para a sargento!', 'Você recebe 7 de ouro.', 'Você ganha 1 prática.']));
    expect(p.data.practices).toBe(practices + 1);
    // The sequel was closed until now.
    game.world.place(p, game.world.rooms.get('school:shop')!);
    c.clear();
    await c.cmd('falar vessa');
    expect(c.text()).toContain('Missão oferecida: Mais palha. Para aceitar: ACEITAR.');
  });

  it('can be given up and taken again', async () => {
    const { c, p, mark } = await student();
    await c.cmd('falar halrik');
    await c.cmd('aceitar');
    await c.cmd('abandonar formatura');
    expect(c.text().at(-1)).toBe('Você desiste de "Formatura". Quem a ofereceu pode oferecer de novo.');
    expect(p.data.quests).toEqual({});
    expect(mark('Halrik')).toBe('offer');
  });

  it('brings a character saved before quests existed up to date', () => {
    const { game } = makeGame();
    const old = { schemaVersion: 3, skills: {}, affects: [] } as unknown as CharData;
    expect(upgradeCharData(old, game.data.tables, 'mage')).toMatchObject({ schemaVersion: 7, quests: {} });
  });
});
