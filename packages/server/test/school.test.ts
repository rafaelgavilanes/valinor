import type { EntitiesMsg, EntityMsg } from '@aurinor/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PULSES } from '../src/engine/loop';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

/** One newcomer on the real data: starts where the tables say. */
async function newcomer(name = 'Ana', email = 'ana@example.com') {
  const ctx = makeGame({}, null);
  const c = new TestClient(ctx.gateway, ctx.game);
  await c.create(email, name);
  return { ...ctx, c };
}

const names = (m: EntitiesMsg | undefined) => m?.list.map((e) => e.name) ?? [];

describe('the school', () => {
  it('receives newcomers at its gate, with the gatekeeper in the scene', async () => {
    const { c } = await newcomer();
    expect(c.last('room')).toMatchObject({ id: 'school:entrance', name: 'Portão dos Aprendizes', scene: { kind: 'gate' } });
    expect(c.text()).toContain('Halrik, o porteiro, masca um talo de capim encostado no portão.');
    const halrik = c.last('entities')!.list.find((e) => e.kind === 'npc')!;
    expect(halrik).toMatchObject({ name: 'Halrik', mini: { body: 'humanoid', held: 'spear' } });
    // He has a quest for whoever has just arrived, and says so before anything else.
    expect(halrik.quest).toBe('offer');
    expect(halrik.actions[0]).toEqual({ cmd: 'falar halrik', label: 'Missão' });
  });

  it('lets a veteran reach the temple in four steps, warns once, and closes behind for good', async () => {
    const { c, game } = await newcomer();
    await c.cmd('falar halrik');
    await c.cmd('aceitar');
    for (const step of ['n', 'n', 'n']) await c.cmd(step);
    c.clear();
    await c.cmd('leste');
    expect(c.last('room')).toBeUndefined();
    expect(c.text()).toHaveLength(1);
    expect(c.text()[0]).toMatch(/não se volta|não volta|não abre/);
    await c.cmd('leste');
    expect(c.last('room')).toMatchObject({ id: 'valdoren:temple' });
    expect(c.text()).toContain('Atrás de você, a passagem se fecha. Por ali não se volta.');
    // What was left undone there leaves the diary: there is no way to finish it.
    expect(Object.keys(game.world.findPlayer('Ana')!.data.quests)).toEqual([]);
    c.clear();
    await c.cmd('oeste');
    expect(c.text()).toEqual(['Você não pode ir nessa direção.']);
    c.clear();
    await c.cmd('areas');
    expect(c.text().some((l) => l.includes('Pátio dos Aprendizes'))).toBe(false);
  });

  it('has every teacher say each line in turn and then start over', async () => {
    const { c } = await newcomer();
    // The quest he offers comes first; with that settled, he is back to his usual lines.
    await c.cmd('falar halrik');
    await c.cmd('aceitar');
    c.clear();
    await c.cmd('falar halrik');
    expect(c.text()[0]).toMatch(/^Halrik diz: 'Chegou agora\?/);
    expect(c.text()[1]).toBe('(FALAR HALRIK de novo para ouvir o resto.)');
    await c.cmd('falar porteiro');
    await c.cmd('falar');
    c.clear();
    await c.cmd('falar halrik');
    expect(c.text()[0]).toMatch(/^Halrik diz: 'Chegou agora\?/);
  });

  it('answers when nobody like that is around', async () => {
    const { c, gateway, game } = await newcomer();
    const beto = new TestClient(gateway, game, '10.0.0.2');
    await beto.create('beto@example.com', 'Beto');
    c.clear();
    await c.cmd('falar dragao');
    expect(c.text()).toEqual(['Não há ninguém assim para conversar aqui.']);
    c.clear();
    await c.cmd('falar beto');
    expect(c.text()[0]).toContain('DIZER');
  });

  it('describes creatures and the details of a room', async () => {
    const { c } = await newcomer();
    c.clear();
    await c.cmd('olhar halrik');
    expect(c.text()[0]).toMatch(/^Magro, comprido/);
    c.clear();
    await c.cmd('olhar placa');
    expect(c.text()).toContain('"Bem-vindo ao Pátio dos Aprendizes."');
    c.clear();
    await c.cmd('olhar 2.halrik');
    expect(c.text()).toEqual(['Você não vê isso aqui.']);
  });

  it('hides a dark room until the character holds a light', async () => {
    const { c } = await newcomer();
    for (const step of ['n', 'o', 'b']) await c.cmd(step);
    expect(c.last('room')).toMatchObject({ id: 'school:cellar', dark: true });
    expect(c.last('entities')!.list.map((e) => e.kind)).toEqual(['player']);
    expect(c.text()).toContain('Escuridão');
    expect(c.last('vitals')!.notes).toContain('no escuro');
    c.clear();
    await c.cmd('olhar gato');
    expect(c.text()).toEqual(['Está escuro demais para ver qualquer coisa.']);

    c.clear();
    await c.cmd('segurar tocha');
    expect(c.text()).toContain('Você acende e ergue uma tocha.');
    expect(c.text()).toContain('Porão da Despensa');
    expect(c.last('room')).toMatchObject({ id: 'school:cellar', dark: false, gloom: true });
    const cat = c.last('entities')!.list.find((e) => e.name === 'Gato')!;
    expect(cat).toMatchObject({ kind: 'npc', mini: { body: 'quadruped' }, actions: [{ cmd: 'olhar gato', label: 'Olhar' }] });
    expect(c.last('entities')!.list.filter((e) => e.kind === 'mob').map((e) => e.name)).toEqual(['Ratazana', 'Ratazana', 'Ratazana']);
    c.clear();
    await c.cmd('falar gato');
    expect(c.text()).toEqual(['Um gato preto não tem nada a dizer.']);

    c.clear();
    await c.cmd('remover tocha');
    expect(c.last('room')).toMatchObject({ dark: true });
  });

  it('lets a dwarf see in the dark', async () => {
    const { gateway, game } = makeGame({}, null);
    const c = new TestClient(gateway, game);
    await c.create('durin@test', 'Borin', 'dwarf');
    for (const step of ['n', 'o', 'b']) await c.cmd(step);
    expect(c.last('room')).toMatchObject({ id: 'school:cellar', dark: false });
    expect(c.text()).toContain('Porão da Despensa');
  });
});

describe('the minimap', () => {
  it('sends only the rooms the character has visited in the current area', async () => {
    const { c } = await newcomer();
    expect(c.last('map')).toEqual({
      t: 'map',
      area: 'Pátio dos Aprendizes',
      here: 'school:entrance',
      // The porter at the gate has the first quest to give: the room wears its mark.
      rooms: [{ id: 'school:entrance', name: 'Portão dos Aprendizes', x: 0, y: 0, z: 0, exits: ['north'], quest: 'offer' }],
    });
    await c.cmd('norte');
    await c.cmd('oeste');
    const map = c.last('map')!;
    expect(map.here).toBe('school:storeroom');
    expect(map.rooms.map((r) => r.id)).toEqual(['school:entrance', 'school:courtyard', 'school:storeroom']);
    expect(map.rooms[2]).toMatchObject({ x: -1, y: -1, z: 0, exits: ['east', 'down'] });
    for (const step of ['l', 'n', 'n', 'l', 'l']) await c.cmd(step);
    // In the city the map starts over: the school rooms are not part of it.
    expect(c.last('map')).toMatchObject({ area: 'Valdoren', rooms: [{ id: 'valdoren:temple' }] });
  });
});

describe('positions', () => {
  it('agrees with the character\'s gender: sentada, Elfa Maga', async () => {
    const { game, gateway } = makeGame({}, null);
    const c = new TestClient(gateway, game);
    await c.create('lia@example.com', 'Lia', 'elfa', 'maga', 'ela');
    const beto = new TestClient(gateway, game);
    await beto.create('beto@example.com', 'Beto');
    await c.cmd('sentar');
    expect(c.last('vitals')).toMatchObject({ position: 'sentada' });
    c.clear();
    await c.cmd('sentar');
    expect(c.text()).toEqual(['Você já está sentada.']);
    beto.clear();
    await beto.cmd('olhar lia');
    expect(beto.text()[0]).toMatch(/^Lia, Elfa Maga de nível 1/);
    await beto.cmd('olhar');
    expect(beto.text()).toContain('Lia está aqui, sentada.');
  });

  it('keeps a seated character from walking and shows the pose to everyone', async () => {
    const { c, gateway, game } = await newcomer();
    const beto = new TestClient(gateway, game, '10.0.0.2');
    await beto.create('beto@example.com', 'Beto');
    c.clear();
    beto.clear();
    await c.cmd('sentar');
    expect(c.text()).toEqual(['Você se senta.']);
    expect(beto.text()).toEqual(['Ana se senta.']);
    expect(c.last('vitals')).toMatchObject({ position: 'sentado' });
    const seen = beto.last('entity') as EntityMsg;
    expect(seen).toMatchObject({ op: 'update', entity: { name: 'Ana', pose: 'sit', state: 'sentado' } });
    expect((c.last('entity') as EntityMsg).entity).toMatchObject({ self: true, pose: 'sit' });
    c.clear();
    await c.cmd('norte');
    expect(c.text()).toEqual(['Levante-se primeiro.']);
    await c.cmd('levantar');
    await c.cmd('norte');
    expect(c.last('room')).toMatchObject({ id: 'school:courtyard' });
  });

  it('makes a sleeper deaf and blind until waking up', async () => {
    const { c, gateway, game } = await newcomer();
    const beto = new TestClient(gateway, game, '10.0.0.2');
    await beto.create('beto@example.com', 'Beto');
    await c.cmd('dormir');
    c.clear();
    await beto.cmd('dizer acorda!');
    expect(c.text()).toEqual([]);
    await c.cmd('olhar');
    expect(c.text()).toEqual(['Você está dormindo. Digite ACORDAR primeiro.']);
    c.clear();
    await c.cmd('ficha');
    expect(c.text().slice(0, 2)).toEqual(['Ana', 'Humano Guerreiro · nível 1']);
    beto.clear();
    await beto.cmd('olhar');
    expect(beto.text()).toContain('Ana está aqui, dormindo.');
    c.clear();
    await c.cmd('acordar');
    expect(c.text()).toEqual(['Você acorda e se levanta.']);
    expect(c.last('vitals')).toMatchObject({ position: 'em pé' });
  });

  it('never brings a character back into the world asleep', async () => {
    const { c, gateway, game } = await newcomer();
    await c.cmd('dormir');
    await c.cmd('sair');
    const again = new TestClient(gateway, game);
    await again.hello('ana@example.com');
    await again.cmd('1');
    expect(again.last('vitals')).toMatchObject({ position: 'em pé' });
    expect(again.text()).toContain('Portão dos Aprendizes');
  });
});

describe('area resets', () => {
  it('brings back a creature that is gone and tells whoever is in the room', async () => {
    const { c, game } = await newcomer();
    const room = game.world.rooms.get('school:entrance')!;
    const [halrik] = [...room.mobs];
    room.mobs.delete(halrik!);
    c.clear();
    // The school resets every 5 ticks.
    for (let i = 0; i < PULSES.tick * 5; i++) game.loop.step();
    expect(names(c.last('entities'))).toEqual([]);
    expect(c.last('entity')).toMatchObject({ op: 'enter', entity: { name: 'Halrik', kind: 'npc' } });
    expect(c.text()).toContain('Halrik chega.');
    expect(room.mobs.size).toBe(1);
    // A second reset finds nothing missing.
    for (let i = 0; i < PULSES.tick * 5; i++) game.loop.step();
    expect(room.mobs.size).toBe(1);
  });
});
