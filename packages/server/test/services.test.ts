import { beforeEach, describe, expect, it } from 'vitest';
import { addAffect } from '../src/engine/affects';
import { hasFlag } from '../src/world/affects';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

async function hero(room: string) {
  const made = makeGame({}, room);
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', 'human', 'warrior');
  const p = [...made.game.world.players.values()][0]!;
  c.clear();
  return { ...made, c, p };
}

const poison = { id: 'test-poison', name: 'veneno de teste', ticks: 5, dot: 2, flags: ['poison' as const] };

describe('the healer of the school', () => {
  it('heals and takes poison away from an apprentice who talks to her', async () => {
    const { c, p, game } = await hero('school:courtyard');
    p.data.hp = 3;
    addAffect(game, p, { ...poison });
    c.clear();
    await c.cmd('falar naeve');
    expect(p.data.hp).toBe(p.maxHp);
    expect(hasFlag(p, 'poison')).toBe(false);
    expect(c.text()).toContain('Mestra Naeve cuida dos seus ferimentos. Você está com a vida cheia.');
    expect(c.last('vitals')).toMatchObject({ hp: p.maxHp });
    // Healed, she goes back to small talk.
    c.clear();
    await c.cmd('falar naeve');
    expect(c.text().some((line) => line.startsWith("Mestra Naeve diz: 'Machucou, vem falar comigo."))).toBe(true);
    expect(c.text().some((line) => line.includes('cuida dos seus ferimentos'))).toBe(false);
  });

  it('sends a graduate to the temple instead', async () => {
    const { c, p } = await hero('school:courtyard');
    p.rec.level = 6;
    p.data.hp = 3;
    await c.cmd('falar naeve');
    expect(p.data.hp).toBe(3);
    expect(c.text().some((line) => line.startsWith("Mestra Naeve diz: 'Você já se formou"))).toBe(true);
  });
});

describe('the cook of the school', () => {
  it('hands a loaf to whoever carries none, and only one', async () => {
    const { c, p } = await hero('school:courtyard');
    const loaves = (): number => p.inventory.filter((i) => i.key === 'school:bread').length;
    p.inventory = p.inventory.filter((i) => i.key !== 'school:bread');
    await c.cmd('falar maelis');
    expect(loaves()).toBe(1);
    expect(c.text()).toContain('Maelis dá um pão dormido a você.');
    c.clear();
    await c.cmd('falar maelis');
    expect(loaves()).toBe(1);
    expect(c.text().some((line) => line.startsWith("Maelis diz: 'Senta aí."))).toBe(true);
  });
});

describe('antidote', () => {
  it('is sold by the herbalist and by the hermit, and falls from spiders and vipers', async () => {
    const { game } = await hero('school:courtyard');
    const sellers = game.data.areas.flatMap((a) => a.shops.filter((s) => s.sells.some((r) => r.endsWith('antidote'))).map((s) => `${a.id}:${s.keeper}`));
    expect(sellers.sort()).toEqual(['marsh:hermit', 'valdoren:herbalist']);
    const droppers = game.data.areas.flatMap((a) => Object.entries(a.mobs).filter(([, m]) => m.loot.some((l) => l.item.endsWith('antidote'))).map(([id]) => `${a.id}:${id}`));
    expect(droppers.sort()).toEqual(['marsh:bog-viper', 'oldwood:weaver', 'oldwood:wood-spider', 'valdoren:pale-centipede']);
  });

  it('takes the poison out of the blood, and says so when there was none', async () => {
    const { c, p, game } = await hero('school:courtyard');
    for (let i = 0; i < 2; i++) p.inventory.push(game.world.makeItem('valdoren:antidote')!);
    addAffect(game, p, { ...poison });
    c.clear();
    await c.cmd('tomar antidoto');
    expect(hasFlag(p, 'poison')).toBe(false);
    expect(c.text()).toContain('O amargo desce queimando, e o que envenenava você larga o seu sangue.');
    c.clear();
    await c.cmd('tomar antidoto');
    expect(c.text()).toContain('Não havia nada para tirar. O gosto, pelo menos, fica.');
    expect(p.inventory.some((i) => i.key === 'valdoren:antidote')).toBe(false);
  });
});
