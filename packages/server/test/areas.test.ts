import { beforeEach, describe, expect, it } from 'vitest';
import { PULSES } from '../src/engine/loop';
import type { Game } from '../src/game';
import type { Player } from '../src/world/player';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type Made = ReturnType<typeof makeGame>;

async function join(made: Made, name: string, cls = 'warrior', level = 12, ip = '10.0.0.1') {
  const c = new TestClient(made.gateway, made.game, ip);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', cls);
  const p = made.game.world.findPlayer(name)!;
  p.rec.level = level;
  Object.assign(p.data, { maxHp: 900, hp: 900, maxMana: 300, mana: 300, maxMove: 600, move: 600 });
  c.clear();
  return { c, p };
}

function go(game: Game, p: Player, room: string): void {
  game.world.place(p, game.world.rooms.get(room)!);
}

const rounds = (game: Game, n: number): void => {
  for (let i = 0; i < PULSES.round * n; i++) game.loop.step();
};

/** Brings down, one blow each, whatever in the room matches `wanted` (or everything). */
async function clear(made: Made, c: TestClient, p: Player, wanted?: string): Promise<void> {
  const left = () => [...p.room.mobs].filter((m) => !m.isNpc && (!wanted || m.key === wanted));
  for (let i = 0; i < 30 && left().length; i++) {
    for (const mob of p.room.mobs) if (!mob.isNpc) mob.hp = 1;
    p.data.hp = p.data.maxHp;
    p.dazed = 0;
    if (!p.fighting) await c.cmd(`matar ${left()[0]!.def.keywords[0]}`);
    rounds(made.game, 1);
  }
  expect(left()).toHaveLength(0);
}

describe('the valley beyond the gates', () => {
  it('has five areas, and every room can be reached on foot from the square', () => {
    const { game } = makeGame();
    expect(game.data.areas.map((a) => a.id).sort()).toEqual(['furnas', 'marsh', 'oldwood', 'school', 'valdoren']);
    const seen = new Set(['valdoren:square']);
    const queue = ['valdoren:square'];
    while (queue.length) {
      const room = game.world.rooms.get(queue.shift()!)!;
      for (const exit of Object.values(room.exits)) {
        if (!exit || seen.has(exit.to)) continue;
        seen.add(exit.to);
        queue.push(exit.to);
      }
    }
    const all = [...game.world.rooms.values()];
    expect(all.length).toBeGreaterThanOrEqual(120);
    expect(all.filter((r) => !seen.has(r.id)).map((r) => r.id)).toEqual([]);
    const count = (area: string) => all.filter((r) => r.areaId === area).length;
    expect([count('oldwood'), count('marsh'), count('furnas')]).toEqual([20, 22, 25]);
  });

  it('opens the South and East gates, and the cave at the back of the wood goes down to the Furnas', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi');
    go(made.game, p, 'valdoren:south-gate');
    await c.cmd('sul');
    expect(p.room.id).toBe('oldwood:south-road');
    await c.cmd('norte');
    expect(p.room.id).toBe('valdoren:south-gate');
    go(made.game, p, 'valdoren:east-gate');
    await c.cmd('leste');
    expect(p.room.id).toBe('marsh:causeway');
    await c.cmd('oeste');
    expect(p.room.id).toBe('valdoren:east-gate');
    go(made.game, p, 'valdoren:north-gate');
    await c.cmd('norte');
    expect(p.room.id).toBe('valdoren:north-gate');
    go(made.game, p, 'oldwood:cave-mouth');
    await clear(made, c, p);
    await c.cmd('descer');
    expect(p.room.id).toBe('furnas:entrance');
    await c.cmd('subir');
    expect(p.room.id).toBe('oldwood:cave-mouth');
  });

  it('gives each hunting ground creatures of its own levels, and a safe place to breathe', () => {
    const { game } = makeGame();
    const levels = (area: string) => {
      const list = [...game.world.rooms.values()].filter((r) => r.areaId === area).flatMap((r) => [...r.mobs].filter((m) => !m.isNpc).map((m) => m.level));
      return [Math.min(...list), Math.max(...list), list.length];
    };
    const [woodLow, woodHigh, woodCount] = levels('oldwood');
    const [marshLow, marshHigh, marshCount] = levels('marsh');
    const [furnasLow, furnasHigh, furnasCount] = levels('furnas');
    expect([woodLow, woodHigh]).toEqual([1, 6]);
    expect([marshLow, marshHigh]).toEqual([5, 10]);
    expect([furnasLow, furnasHigh]).toEqual([10, 17]);
    for (const n of [woodCount, marshCount, furnasCount]) expect(n).toBeGreaterThanOrEqual(30);
    for (const id of ['oldwood:south-road', 'oldwood:woodcutter-hut', 'marsh:hermit-hut', 'furnas:guard-post']) expect(game.world.rooms.get(id)!.def.safe, id).toBe(true);
  });

  it('offers the easiest quest first, whatever the file it comes from', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 6);
    go(made.game, p, 'valdoren:south-gate');
    await c.cmd('falar raddock');
    expect(c.text()).toContain('Missão oferecida: Ronda dos Portões. Para aceitar: ACEITAR.');
    await c.cmd('recusar');
    p.data.quests['valdoren:rounds'] = { step: 0, n: 0, done: true };
    c.clear();
    await c.cmd('falar raddock');
    expect(c.text()).toContain('Missão oferecida: Olhos na trilha. Para aceitar: ACEITAR.');
  });

  it('Erva-da-lua: the herb is picked from the marsh floor and taken to the botica', async () => {
    const made = makeGame();
    const { c, p } = await join(made, 'Davi', 'warrior', 8);
    for (const key of ['valdoren:salve', 'valdoren:remedies']) p.data.quests[key] = { step: 0, n: 0, done: true };
    go(made.game, p, 'valdoren:apothecary');
    await c.cmd('falar maevra');
    expect(c.text()).toContain('Missão oferecida: Erva-da-lua. Para aceitar: ACEITAR.');
    await c.cmd('aceitar');
    for (const room of ['marsh:snake-roots', 'marsh:old-shrine', 'marsh:viper-nest']) {
      go(made.game, p, room);
      await clear(made, c, p);
      await c.cmd('pegar tudo');
    }
    expect(p.inventory.filter((i) => i.key === 'marsh:moon-herb').length).toBeGreaterThanOrEqual(4);
    go(made.game, p, 'valdoren:apothecary');
    c.clear();
    await c.cmd('falar maevra');
    expect(c.text()).toContain('Missão cumprida: Erva-da-lua!');
    expect(p.inventory.filter((i) => i.key === 'valdoren:healing-potion')).toHaveLength(2);
  });

  it('O Sino Rachado: the letter to the hermit, the chief of the bandits and the sour vein', async () => {
    const made = makeGame();
    made.game.rng = () => 0.5;
    const { c, p } = await join(made, 'Davi', 'warrior', 12);
    p.data.quests['valdoren:restless-water'] = { step: 0, n: 0, done: true };
    const caldren = async () => {
      go(made.game, p, 'valdoren:cloister');
      c.clear();
      await c.cmd('falar caldren');
    };

    // 1. The letter.
    await caldren();
    expect(c.text()).toContain('Missão oferecida: O Sino Rachado — o recado. Para aceitar: ACEITAR.');
    await c.cmd('aceitar');
    expect(p.inventory.some((i) => i.key === 'valdoren:sealed-letter')).toBe(true);
    go(made.game, p, 'marsh:hermit-hut');
    c.clear();
    await c.cmd('falar olmar');
    expect(c.text()[0]).toBe('Você entrega uma carta lacrada do templo a Olmar.');
    expect(p.inventory.some((i) => i.key === 'valdoren:sealed-letter')).toBe(false);
    await caldren();
    expect(c.text()).toContain('Missão cumprida: O Sino Rachado — o recado!');

    // 2. The clapper. The chief bars the way out while the fight is young.
    await caldren();
    expect(c.text()).toContain('Missão oferecida: O Sino Rachado — o badalo. Para aceitar: ACEITAR.');
    await c.cmd('aceitar');
    await c.cmd('empunhar espada');
    go(made.game, p, 'marsh:chief-tent');
    await c.cmd('matar rasco');
    c.clear();
    await c.cmd('fugir');
    expect(c.text().join('\n')).toContain('barra a saída! Não dá para fugir agora.');
    await clear(made, c, p);
    expect(p.data.quests['valdoren:bell-clapper']).toEqual({ step: 1, n: 0 });
    const corpse = p.room.items.find((i) => i.corpse && i.contents.some((x) => x.key === 'marsh:bell-clapper'));
    expect(corpse, 'the clapper is in the corpse of the chief').toBeTruthy();
    const practices = p.data.practices;
    await caldren();
    expect(c.text()).toContain('Missão cumprida: O Sino Rachado — o badalo!');
    expect(p.data.practices).toBe(practices + 1);

    // 3. The vein.
    await caldren();
    expect(c.text()).toContain('Missão oferecida: O Sino Rachado — o veio. Para aceitar: ACEITAR.');
    await c.cmd('aceitar');
    go(made.game, p, 'furnas:lume-vein');
    expect(p.data.quests['valdoren:bell-vein']!.step).toBe(1);
    await clear(made, c, p, 'furnas:lume-wraith');
    expect(p.data.quests['valdoren:bell-vein']).toEqual({ step: 2, n: 0 });
    await caldren();
    expect(c.text()).toContain('Missão cumprida: O Sino Rachado — o veio!');
    expect(c.text()).toContain('Você recebe uma medalha da Fonte.');
    await c.cmd('vestir medalha');
    expect(p.equipment.neck?.key).toBe('valdoren:fountain-medal');
  });

  it('A Caneca de Prata: Grukk calls his guard, falls to a group, and the innkeeper pays each one', async () => {
    const made = makeGame();
    made.game.rng = () => 0.5;
    const davi = await join(made, 'Davi', 'warrior', 15, '10.0.0.1');
    const lia = await join(made, 'Lia', 'cleric', 15, '10.0.0.2');
    for (const { c, p } of [davi, lia]) {
      go(made.game, p, 'valdoren:tavern');
      const keeper = [...p.room.mobs].find((m) => m.key === 'valdoren:innkeeper')!;
      await c.cmd(`falar ${keeper.def.keywords[0]}`);
      expect(c.text()).toContain('Missão oferecida: A Caneca de Prata. Para aceitar: ACEITAR.');
      await c.cmd('aceitar');
    }
    await lia.c.cmd('seguir davi');
    await davi.c.cmd('agrupar lia');
    await davi.c.cmd('empunhar espada');
    for (const { p } of [davi, lia]) go(made.game, p, 'furnas:throne');
    const throne = davi.p.room;
    const grukk = [...throne.mobs].find((m) => m.key === 'furnas:grukk')!;
    expect(grukk.level).toBe(17);
    await davi.c.cmd('matar grukk');
    grukk.hp = Math.floor(grukk.maxHp * 0.7);
    davi.c.clear();
    rounds(made.game, 2);
    // Below three quarters of his health the king calls two of his own.
    expect([...throne.mobs].filter((m) => m.key === 'furnas:grukk-guard').length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 40 && throne.mobs.size; i++) {
      for (const mob of throne.mobs) mob.hp = 1;
      for (const { p } of [davi, lia]) {
        p.data.hp = p.data.maxHp;
        p.dazed = 0;
      }
      if (!davi.p.fighting) await davi.c.cmd(`matar ${[...throne.mobs][0]!.def.keywords[0]}`);
      rounds(made.game, 1);
    }
    expect(throne.mobs.size).toBe(0);
    for (const { p } of [davi, lia]) expect(p.data.quests['furnas:silver-mug']).toEqual({ step: 1, n: 0 });
    for (const { c, p } of [davi, lia]) {
      go(made.game, p, 'valdoren:tavern');
      const keeper = [...p.room.mobs].find((m) => m.key === 'valdoren:innkeeper')!;
      c.clear();
      await c.cmd(`falar ${keeper.def.keywords[0]}`);
      expect(c.text()).toContain('Missão cumprida: A Caneca de Prata!');
    }
  });
});
