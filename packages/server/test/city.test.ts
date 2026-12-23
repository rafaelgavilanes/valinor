import type { EntitiesMsg, QuestsMsg } from '@aurinor/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PULSES } from '../src/engine/loop';
import { onKill } from '../src/engine/quests';
import type { Game } from '../src/game';
import type { Player } from '../src/world/player';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type Made = ReturnType<typeof makeGame>;

async function join(made: Made, name: string, cls = 'warrior', level = 5, ip = '10.0.0.1') {
  const c = new TestClient(made.gateway, made.game, ip);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', cls);
  const p = made.game.world.findPlayer(name)!;
  p.rec.level = level;
  Object.assign(p.data, { maxHp: 400, hp: 400, maxMana: 200, mana: 200, maxMove: 400, move: 400 });
  c.clear();
  return { c, p };
}

function go(game: Game, p: Player, room: string): void {
  game.world.place(p, game.world.rooms.get(`valdoren:${room}`)!);
}

function give(game: Game, p: Player, key: string, n = 1): void {
  for (let i = 0; i < n; i++) p.inventory.push(game.world.makeItem(`valdoren:${key}`)!);
}

const rounds = (game: Game, n: number): void => {
  for (let i = 0; i < PULSES.round * n; i++) game.loop.step();
};

const tracker = (c: TestClient) => (c.last('quests') as QuestsMsg | undefined)?.list ?? [];
const mark = (c: TestClient, name: string) => (c.last('entities') as EntitiesMsg).list.find((e) => e.name === name)?.quest;

describe('Valdoren', () => {
  it('has twenty-five rooms inside the walls and twenty under them, and every one can be reached on foot from the square', () => {
    const { game } = makeGame();
    const city = [...game.world.rooms.values()].filter((r) => r.areaId === 'valdoren');
    expect(city).toHaveLength(45);
    const seen = new Set(['valdoren:square']);
    const queue = ['valdoren:square'];
    while (queue.length) {
      const room = game.world.rooms.get(queue.shift()!)!;
      for (const exit of Object.values(room.exits)) {
        if (!exit || seen.has(exit.to) || !exit.to.startsWith('valdoren:')) continue;
        seen.add(exit.to);
        queue.push(exit.to);
      }
    }
    expect(city.filter((r) => !seen.has(r.id)).map((r) => r.id)).toEqual([]);
  });

  it('keeps the streets safe and the galleries dangerous', () => {
    const { game } = makeGame();
    const room = (id: string) => game.world.rooms.get(`valdoren:${id}`)!;
    for (const id of ['square', 'market-street', 'crafts-street', 'east-gate', 'lume-tower', 'grate-lane']) expect(room(id).def.safe, id).toBe(true);
    for (const id of ['gallery-mouth', 'market-gallery', 'cask-gallery', 'well-bottom', 'cistern', 'rat-court', 'sluice', 'lower-stair', 'smugglers-den', 'turbid-heart']) expect(room(id).def.safe, id).toBeFalsy();
    expect([...room('rat-court').mobs].map((m) => m.key).sort()).toEqual(['valdoren:rat-guard', 'valdoren:rat-guard', 'valdoren:rat-king']);
  });

  it('has a counter to buy from in the forge, the store, the botica, the scroll shop, the bakery and the tavern', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi');
    for (const [room, ware] of [
      ['forge', 'espada curta'],
      ['general-store', 'lamparina'],
      ['apothecary', 'poção de cura'],
      ['scroll-shop', 'pergaminho'],
      ['bakery', 'bolo de mel'],
      ['tavern', 'ensopado'],
    ] as const) {
      go(made.game, p, room);
      c.clear();
      await c.cmd('lista');
      expect(c.text().some((l) => l.includes(ware)), `${room}: ${c.text().join(' | ')}`).toBe(true);
    }
  });

  it('walks from the square down to the court of the rat king', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 30);
    go(made.game, p, 'square');
    await c.cmd('segurar tocha');
    for (const step of ['oeste', 'oeste', 'norte', 'abrir baixo', 'baixo', 'sul', 'leste', 'leste', 'sul', 'leste']) {
      // Whatever jumps on the way is put down, and the step is tried again.
      for (let tries = 0; tries < 8; tries++) {
        const from = p.room;
        await c.cmd(step);
        if (!p.fighting && (p.room !== from || step.startsWith('abrir'))) break;
        for (const mob of p.room.mobs) if (!mob.isNpc) mob.hp = 1;
        rounds(made.game, 2);
      }
    }
    expect(p.room.id, c.text().slice(-12).join(' | ')).toBe('valdoren:rat-court');
  });
});

describe('quests of the city', () => {
  it('Unguento para o Jorren: the jar is handed over, carried and delivered', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 1);
    go(made.game, p, 'apothecary');
    await c.cmd('olhar');
    expect(mark(c, 'Maevra')).toBe('offer');
    await c.cmd('falar maevra');
    await c.cmd('aceitar');
    expect(c.text()).toContain('Você recebe um pote de unguento.');
    expect(p.inventory.some((i) => i.key === 'valdoren:salve-jar')).toBe(true);
    go(made.game, p, 'grate-lane');
    await c.cmd('olhar');
    expect(mark(c, 'Jorren')).toBe('step');
    c.clear();
    await c.cmd('falar jorren');
    expect(c.text()[0]).toBe('Você entrega um pote de unguento a Jorren.');
    expect(c.text()[1]).toMatch(/^Jorren diz: 'Da Maevra\?/);
    expect(p.inventory.some((i) => i.key === 'valdoren:salve-jar')).toBe(false);
    go(made.game, p, 'apothecary');
    c.clear();
    await c.cmd('falar maevra');
    expect(c.text()).toContain('Missão cumprida: Unguento para o Jorren!');
    expect(c.text()).toContain('Você recebe uma poção de cura.');
    expect(p.data.quests['valdoren:salve']!.done).toBe(true);
  });

  it('Encomenda da Botica: comes after the first, and counts what was brought', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 2);
    go(made.game, p, 'apothecary');
    await c.cmd('falar maevra');
    expect(c.text()).toContain('Missão oferecida: Unguento para o Jorren. Para aceitar: ACEITAR.');
    p.data.quests['valdoren:salve'] = { step: 0, n: 0, done: true };
    p.offered = null;
    c.clear();
    await c.cmd('falar maevra');
    expect(c.text()).toContain('Missão oferecida: Encomenda da Botica. Para aceitar: ACEITAR.');
    await c.cmd('aceitar');
    give(made.game, p, 'well-rat-pelt', 1);
    c.clear();
    await c.cmd('falar maevra');
    expect(c.text()[0]).toBe("Maevra diz: 'Ainda falta: você trouxe 1 de 3.'");
    give(made.game, p, 'well-rat-pelt', 2);
    give(made.game, p, 'beetle-shell', 2);
    await c.cmd('falar maevra');
    expect(p.data.quests['valdoren:remedies']).toEqual({ step: 1, n: 0 });
    expect(p.inventory.some((i) => i.key === 'valdoren:well-rat-pelt')).toBe(false);
    await c.cmd('falar maevra');
    expect(c.text()).toContain('Missão cumprida: Encomenda da Botica!');
    expect(p.inventory.some((i) => i.key === 'valdoren:beetle-shell')).toBe(false);
  });

  it('Ronda da Cidade: three places to set foot in, then back to the sergeant', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 1);
    go(made.game, p, 'south-gate');
    await c.cmd('falar raddock');
    await c.cmd('aceitar');
    go(made.game, p, 'barracks');
    expect(p.data.quests['valdoren:rounds']).toEqual({ step: 0, n: 0 });
    for (const room of ['east-gate', 'lume-tower', 'barracks']) go(made.game, p, room);
    expect(p.data.quests['valdoren:rounds']).toEqual({ step: 3, n: 0 });
    await c.cmd('missoes');
    expect(tracker(c)[0]!.step).toMatch(/^Volte ao Portão Sul/);
    go(made.game, p, 'south-gate');
    const gold = p.data.gold;
    await c.cmd('falar raddock');
    expect(c.text()).toContain('Missão cumprida: Ronda da Cidade!');
    expect(p.data.gold).toBe(gold + 25);
  });

  it('Limpeza das Galerias: is only for level two and up, and hands a torch', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 1);
    go(made.game, p, 'grate-lane');
    await c.cmd('olhar');
    expect(mark(c, 'Jorren')).toBeUndefined();
    p.rec.level = 2;
    await c.cmd('olhar');
    expect(mark(c, 'Jorren')).toBe('offer');
    const torches = p.inventory.filter((i) => i.key === 'school:torch').length;
    await c.cmd('falar jorren');
    await c.cmd('aceitar');
    expect(p.inventory.filter((i) => i.key === 'school:torch').length).toBe(torches + 1);
    expect(tracker(c)[0]).toMatchObject({ name: 'Limpeza das Galerias', progress: '0/6' });
  });

  it('counts a creature killed before its step came', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 3);
    go(made.game, p, 'grate-lane');
    await c.cmd('falar jorren');
    await c.cmd('aceitar');
    const mob = (room: string, key: string) => [...made.game.world.rooms.get(`valdoren:${room}`)!.mobs].find((m) => m.key === `valdoren:${key}`)!;
    for (let i = 0; i < 2; i++) onKill(made.game, [p], mob('market-gallery', 'muck-beetle'));
    expect(p.data.quests['valdoren:sweep']).toEqual({ step: 0, n: 0, ahead: { 'valdoren:muck-beetle': 2 } });
    c.clear();
    for (let i = 0; i < 6; i++) onKill(made.game, [p], mob('market-gallery', 'gallery-rat'));
    expect(p.data.quests['valdoren:sweep']).toEqual({ step: 1, n: 2 });
    made.game.loop.step();
    expect(c.text().at(-1)).toMatch(/^\[Limpeza das Galerias\] Mate três besouros-de-fossa\..*\(2 de 3\)$/);
    // With all of them already down, the step goes by on its own.
    p.data.quests['valdoren:sweep'] = { step: 0, n: 5, ahead: { 'valdoren:muck-beetle': 3 } };
    onKill(made.game, [p], mob('market-gallery', 'gallery-rat'));
    expect(p.data.quests['valdoren:sweep']).toEqual({ step: 2, n: 0 });
  });

  it('O Rei dos Ratos: a group brings the king down, and each one is paid by the sergeant', async () => {
    const made = makeGame();
    made.game.rng = () => 0.5;
    const davi = await join(made, 'Davi', 'warrior', 6, '10.0.0.1');
    const lia = await join(made, 'Lia', 'warrior', 6, '10.0.0.2');
    for (const { c, p } of [davi, lia]) {
      p.data.quests['valdoren:sweep'] = { step: 0, n: 0, done: true };
      go(made.game, p, 'grate-lane');
      await c.cmd('falar jorren');
      expect(c.text()).toContain('Missão oferecida: O Rei dos Ratos. Para aceitar: ACEITAR.');
      await c.cmd('aceitar');
    }
    await lia.c.cmd('seguir davi');
    await davi.c.cmd('agrupar lia');
    for (const { c, p } of [davi, lia]) {
      await c.cmd('empunhar espada');
      await c.cmd('segurar tocha');
      go(made.game, p, 'rat-court');
    }
    const court = made.game.world.rooms.get('valdoren:rat-court')!;
    for (const mob of court.mobs) mob.hp = 1;
    for (let i = 0; i < 12 && [...court.mobs].length; i++) {
      if (!davi.p.fighting && court.mobs.size) await davi.c.cmd(`matar ${[...court.mobs][0]!.def.keywords[0]}`);
      rounds(made.game, 1);
    }
    expect(court.mobs.size).toBe(0);
    // The king fell before his guards: the kill was kept, and the step was not asked for again.
    for (const { p } of [davi, lia]) expect(p.data.quests['valdoren:crooked-tooth']).toEqual({ step: 2, n: 0 });
    expect(court.items.some((i) => i.corpse) || davi.p.inventory.length > 0).toBe(true);
    for (const { c, p } of [davi, lia]) {
      const practices = p.data.practices;
      go(made.game, p, 'south-gate');
      c.clear();
      await c.cmd('falar raddock');
      expect(c.text()).toContain('Missão cumprida: O Rei dos Ratos!');
      expect(c.text()).toContain('Você ganha 1 prática.');
      expect(p.data.practices).toBe(practices + 1);
    }
  });

  it('Água Inquieta: the well, the slimes and the priest', async () => {
    const made = makeGame();
    made.game.rng = () => 0.5;
    const { c, p } = await join(made, 'Davi', 'warrior', 6);
    go(made.game, p, 'cloister');
    // At level 6 the priest speaks of the bell first, and of the well to who asks again.
    await c.cmd('falar caldren');
    await c.cmd('falar caldren');
    expect(c.text()).toContain('Missão oferecida: Água Inquieta. Para aceitar: ACEITAR.');
    await c.cmd('aceitar');
    await c.cmd('empunhar espada');
    await c.cmd('segurar tocha');
    go(made.game, p, 'well-bottom');
    expect(p.data.quests['valdoren:restless-water']).toEqual({ step: 1, n: 0 });
    for (const mob of p.room.mobs) mob.hp = 1;
    for (let i = 0; i < 6 && p.room.mobs.size; i++) rounds(made.game, 1);
    go(made.game, p, 'cistern');
    for (let i = 0; i < 14 && p.data.quests['valdoren:restless-water']!.step === 1; i++) {
      for (const mob of p.room.mobs) mob.hp = 1;
      if (!p.fighting && p.room.mobs.size) await c.cmd(`matar ${[...p.room.mobs][0]!.def.keywords[0]}`);
      rounds(made.game, 1);
    }
    expect(p.data.quests['valdoren:restless-water']).toEqual({ step: 2, n: 0 });
    go(made.game, p, 'cloister');
    c.clear();
    await c.cmd('falar caldren');
    expect(c.text()).toContain('Missão cumprida: Água Inquieta!');
    expect(p.inventory.filter((i) => i.key === 'valdoren:mending-scroll')).toHaveLength(2);
  });
});
