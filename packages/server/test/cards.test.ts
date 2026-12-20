import { beforeEach, describe, expect, it } from 'vitest';
import type { Card, CardPart, ServerMsg } from '@aurinor/shared';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type TextMsg = Extract<ServerMsg, { t: 'text' }>;

async function player() {
  const ctx = makeGame();
  const ana = new TestClient(ctx.gateway, ctx.game);
  await ana.create('ana@example.com', 'Ana', 'humana', 'guerreira', 'ela');
  ana.clear();
  return { ...ctx, ana };
}

/** The cards a client received since the last clear, in order. */
function cards(c: TestClient): Card[] {
  return c.msgs.filter((m): m is TextMsg => m.t === 'text').flatMap((m) => m.lines.flatMap((l) => (l.card ? [l.card] : [])));
}

function parts<K extends CardPart['k']>(card: Card, k: K): Array<Extract<CardPart, { k: K }>> {
  return card.parts.filter((p): p is Extract<CardPart, { k: K }> => p.k === k);
}

describe('long answers laid out as cards', () => {
  it('sends the sheet as bars and groups of numbers, with the old lines as plain text', async () => {
    const { ana } = await player();
    await ana.cmd('ficha');
    const [card] = cards(ana);
    expect(card).toMatchObject({ title: 'Ana', sub: 'Humana Guerreira · nível 1' });
    const bars = parts(card!, 'bars')[0]!.items;
    expect(bars.map((b) => b.l)).toEqual(['Vida', 'Mana', 'Movimento', 'Experiência']);
    expect(bars[0]).toMatchObject({ v: 20, max: 20, tone: 'hp' });
    expect(bars[3]!.note).toMatch(/^0 de \d+ · faltam \d+ para o nível 2$/);
    expect(parts(card!, 'head').map((h) => h.s)).toEqual(['Atributos', 'Combate', 'Posses', 'Corpo']);
    expect(parts(card!, 'rows')[0]!.items).toEqual([
      { l: 'Fome', r: 'bem alimentada', s: 'vida volta 25% mais rápido' },
      { l: 'Sede', r: 'bem hidratada', s: 'mana e movimento voltam 25% mais rápido' },
    ]);
    const [attrs, combat, goods] = parts(card!, 'stats');
    expect(attrs!.items.map((s) => s.l)).toEqual(['Força', 'Inteligência', 'Sabedoria', 'Destreza', 'Constituição']);
    expect(combat!.items.map((s) => s.l)).toEqual(['Ataque', 'Defesa', 'Carga', 'Abates', 'Mortes']);
    expect(goods!.items.map((s) => s.l)).toEqual(['Ouro', 'No banco', 'Práticas', 'Alinhamento']);
    expect(parts(card!, 'note')).toEqual([]);
    // Whoever reads only text still gets every number.
    expect(ana.text()[0]).toBe('Ana, Humana Guerreira — nível 1');
    expect(ana.text()[1]).toMatch(/^Vida 20\/20 {3}Mana \d+\/\d+ {3}Movimento \d+\/\d+$/);
  });

  it('says on the sheet when the character is hungry or thirsty', async () => {
    const { ana, game } = await player();
    const p = [...game.world.players.values()][0]!;
    p.data.hunger = 0;
    p.data.thirst = 0;
    await ana.cmd('ficha');
    const card = cards(ana)[0]!;
    expect(parts(card, 'head').map((h) => h.s)).toContain('Corpo');
    expect(parts(card, 'rows')[0]!.items).toEqual([
      { l: 'Fome', r: 'faminta', s: 'vida volta pela metade · ataque −1' },
      { l: 'Sede', r: 'sedenta', s: 'mana e movimento voltam pela metade · defesa −1' },
    ]);
    expect(ana.text().at(-1)).toBe('Sede: sedenta (mana e movimento voltam pela metade · defesa −1)');
  });

  it('lists the help themes as rows that open each one', async () => {
    const { ana, game } = await player();
    await ana.cmd('ajuda');
    const [index] = cards(ana);
    const rows = parts(index!, 'rows')[0]!.items;
    const open = game.data.help.filter((t) => !t.admin);
    expect(rows).toHaveLength(open.length);
    expect(rows.every((r) => r.a?.length === 1 && r.a[0]!.cmd.startsWith('ajuda '))).toBe(true);
    expect(rows.some((r) => r.a![0]!.cmd === 'ajuda admin')).toBe(false);
    ana.clear();
    await ana.cmd(rows[0]!.a![0]!.cmd);
    const [topic] = cards(ana);
    expect(topic!.title).toBe(open[0]!.title);
    expect(parts(topic!, 'text').length).toBeGreaterThan(0);
    expect(parts(topic!, 'chips')[0]!.items).toEqual([{ cmd: 'ajuda', label: 'Todos os temas' }]);
  });

  it('explains a skill with its cost and who learns it', async () => {
    const { ana } = await player();
    await ana.cmd('pericias');
    const [list] = cards(ana);
    const rows = parts(list!, 'rows')[0]!.items;
    expect(rows.length).toBeGreaterThan(3);
    const first = rows[0]!;
    expect(first.a!.at(-1)).toMatchObject({ label: 'O que faz' });
    ana.clear();
    await ana.cmd(first.a!.at(-1)!.cmd);
    const [skill] = cards(ana);
    expect(skill!.title).toBe(first.l);
    expect(parts(skill!, 'head').map((h) => h.s)).toEqual(['Quem aprende']);
    expect(parts(skill!, 'rows')[0]!.items.some((r) => /^nível \d+$/.test(r.r ?? ''))).toBe(true);
  });

  it('lays out who is online and the quest diary', async () => {
    const { ana } = await player();
    await ana.cmd('quem');
    expect(cards(ana)[0]).toMatchObject({ title: 'Aventureiros em Aurinor', sub: 'Só você on-line agora.', parts: [{ k: 'rows', items: [{ l: 'Ana (você)', s: 'Humana Guerreira', r: 'nível 1' }] }] });
    ana.clear();
    await ana.cmd('missoes');
    expect(cards(ana)[0]!.title).toBe('Diário de missões');
  });
});
