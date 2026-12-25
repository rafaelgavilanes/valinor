import { beforeEach, describe, expect, it } from 'vitest';
import { levelUp } from '../src/engine/advance';
import { PULSES } from '../src/engine/loop';
import { upgradeCharData } from '../src/store/migrate';
import type { CharData } from '../src/store/types';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

async function start(room = 'valdoren:south-gate', level = 1) {
  const made = makeGame({}, room);
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', 'human', 'warrior');
  const p = [...made.game.world.players.values()][0]!;
  p.rec.level = level;
  if (level > 1) Object.assign(p.data, { maxHp: 900, hp: 900, maxMove: 600, move: 600 });
  const say = async (cmd: string): Promise<string[]> => {
    c.clear();
    await c.cmd(cmd);
    return c.text();
  };
  const go = (id: string): void => made.game.world.place(p, made.game.world.rooms.get(id)!);
  /** Brings down, one blow each, `count` creatures of this key, wherever they live. */
  const hunt = async (key: string, count: number): Promise<void> => {
    const { world } = made.game;
    // A creature at its last breath may run instead of dying: the hunt follows it until the kill is counted.
    const wanted = p.data.kills + count;
    for (let n = 0; n < count * 8 && p.data.kills < wanted; n++) {
      let room = [...world.rooms.values()].find((r) => [...r.mobs].some((m) => m.key === key));
      if (!room) {
        world.resetArea(key.split(':')[0]!);
        room = [...world.rooms.values()].find((r) => [...r.mobs].some((m) => m.key === key))!;
      }
      go(room.id);
      const target = [...p.room.mobs].find((m) => m.key === key)!;
      for (let i = 0; i < 40 && p.room.mobs.has(target); i++) {
        target.hp = 1;
        p.data.hp = p.data.maxHp;
        p.dazed = 0;
        if (!p.fighting) await c.cmd(`matar ${target.def.keywords[0]}`);
        for (let k = 0; k < PULSES.round; k++) made.game.loop.step();
      }
      // Out of there before the rest of the room joins in.
      go('valdoren:temple');
      for (let k = 0; k < PULSES.round; k++) made.game.loop.step();
    }
  };
  return { ...made, c, p, say, go, hunt };
}

describe('attribute points', () => {
  it('come with the birth of the character, and no level gives more', async () => {
    const { game, p, say } = await start();
    for (let n = 0; n < 6; n++) levelUp(game, p);
    expect(p.level).toBe(7);
    expect(p.data.attrPoints ?? 0).toBe(0);
    await say('olhar');
    expect((await say('melhorar')).at(-1)).toBe('Você não tem pontos para gastar. Os atributos são os que você escolheu ao nascer: de lá para cá, só equipamento e magias somam.');
  });

  it('can still be spent by whoever had some saved from before', async () => {
    const { p, say } = await start();
    p.data.attrPoints = 2;
    expect((await say('melhorar')).at(-1)).toBe('Você tem 2 pontos para gastar. MELHORAR FORÇA, ou toque numa linha. Não dá para desfazer.');
    expect((await say('melhorar con'))[0]).toBe('Constituição: 14 → 15. Agora: vida +1 por nível, 18 por minuto no descanso.');
    expect(p.data.attrs.con).toBe(15);
    // No attribute goes past the ceiling.
    p.data.attrs.str = 20;
    expect(await say('melhorar forca')).toEqual(['Força já está no máximo, 20.']);
    expect(p.data.attrPoints).toBe(1);
  });

  it('are handed once to a character saved before they existed, for the levels already behind it', async () => {
    const { game, p } = await start();
    const old = { ...structuredClone(p.data), schemaVersion: 5 } as unknown as CharData;
    expect(upgradeCharData(old, game.data.tables, 'warrior', game.data.skills, 10)).toMatchObject({ schemaVersion: 7, attrPoints: 3 });
    // Read again, nothing is handed twice.
    expect(upgradeCharData(old, game.data.tables, 'warrior', game.data.skills, 10).attrPoints).toBe(3);
  });
});

describe('contracts of the guard and renown', () => {
  it('draws a creature of the size of the character, counts the kills and pays in gold, experience and renown', async () => {
    const { game, p, c, say, go, hunt } = await start('valdoren:south-gate', 3);
    game.rng = () => 0;
    const offer = await say('contrato');
    const contract = p.data.contract!;
    const [areaId, id] = contract.mob.split(':') as [string, string];
    const area = game.data.areas.find((a) => a.id === areaId)!;
    const def = area.mobs[id]!;
    expect(def.level).toBeLessThanOrEqual(3);
    expect(contract).toMatchObject({ need: 4, n: 0, gold: 4 * def.level * 4 });
    expect(offer).toEqual([
      `O sargento Raddock diz: 'Tem serviço. ${def.name.charAt(0).toUpperCase()}${def.name.slice(1)}: 4 a menos, e a guarda paga. Lugar: ${area.name}.'`,
      `Contrato aceito: ${def.name}, 4 abates (${area.name}).`,
      `Paga ${contract.gold} de ouro, ${contract.xp} de experiência e renome +1 (você é sem renome). CONTRATO mostra o andamento.`,
    ]);
    expect(c.last('quests')).toMatchObject({ list: [{ id: 'contract', name: 'Contrato da guarda', progress: '0/4' }] });
    game.rng = () => 0.5;
    c.clear();
    await hunt(contract.mob, 3);
    expect(c.text()).toContain('[Contrato da guarda] 3 de 4.');
    expect(await say('contrato')).toEqual(['Contrato da guarda', `Alvo: ${def.name}, 4 abates (${area.name}). 3 de 4`, `Paga ${contract.gold} de ouro, ${contract.xp} de experiência e renome +1. CONTRATO ABANDONAR rasga.`]);
    c.clear();
    await hunt(contract.mob, 1);
    expect(c.text()).toContain('[Contrato da guarda] Cumprido. Leve a notícia a quem contratou: CONTRATO.');
    expect(await say('contrato')).toEqual(['Contrato cumprido. Quem paga é o sargento Raddock, no Portão Sul de Valdoren.']);
    go('valdoren:south-gate');
    const gold = p.data.gold;
    const paid = await say('contrato');
    expect(paid.slice(0, 2)).toEqual(["O sargento Raddock diz: 'Serviço feito, serviço pago.'", `Você recebe ${contract.gold} de ouro.`]);
    expect(paid).toContain(`Você ganha ${contract.xp} pontos de experiência.`);
    expect(paid).toContain('Renome +1: agora 1.');
    expect(p.data.gold).toBe(gold + contract.gold);
    expect(p.data.contract).toBeUndefined();
    expect(c.last('quests')).toMatchObject({ list: [] });
    // Another one right away, and it can be torn up.
    await say('contrato');
    expect(p.data.contract).toBeDefined();
    expect(await say('contrato abandonar')).toEqual(['Você rasga o contrato. A guarda tem outro quando você quiser: CONTRATO.']);
    expect(p.data.contract).toBeUndefined();
  });

  it('gives the one at the last level something to do: contracts near the top, paid in gold and renown', async () => {
    const { game, p, say } = await start('valdoren:south-gate', 15);
    for (let n = 0; n < 20; n++) {
      delete p.data.contract;
      await say('contrato');
      const [areaId, id] = p.data.contract!.mob.split(':') as [string, string];
      const def = game.data.areas.find((a) => a.id === areaId)!.mobs[id]!;
      expect(def.level).toBeGreaterThanOrEqual(12);
      expect(def.flags).not.toContain('boss');
    }
    p.data.contract!.n = p.data.contract!.need;
    p.data.renown = 2;
    const paid = await say('contrato');
    expect(paid.some((l) => l.includes('pontos de experiência'))).toBe(false);
    expect(paid.at(-1)).toBe('Renome +1: agora 3. Você passa a ser conhecido da guarda.');
    expect(await say('ficha')).toContain('Renome       3  conhecido da guarda');
    expect((await say('quem'))[1]).toBe('  [15 Humano Guerreiro] Davi · conhecido da guarda (você)');
  });

  it('pays renown to everyone who brings a boss down', async () => {
    const { p, c, hunt } = await start('valdoren:south-gate', 15);
    p.equipment.light = undefined;
    c.clear();
    await hunt('valdoren:rat-king', 1);
    expect(c.text()).toContain('Renome +2: agora 2.');
    expect(p.data.renown).toBe(2);
  });

  it('says where contracts are given to who asks far from the gate', async () => {
    const { say } = await start('valdoren:temple', 5);
    expect(await say('contrato')).toEqual(['Contrato quem dá é o sargento Raddock, no Portão Sul de Valdoren.']);
  });
});
