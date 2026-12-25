import { beforeEach, describe, expect, it } from 'vitest';
import type { Card, CardPart, ServerMsg, TextLine } from '@aurinor/shared';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

type TextMsg = Extract<ServerMsg, { t: 'text' }>;

async function player() {
  const ctx = makeGame();
  const ana = new TestClient(ctx.gateway, ctx.game);
  await ana.create('ana@example.com', 'Ana', 'humana', 'guerreira', 'ela');
  ana.clear();
  return { ...ctx, ana, p: [...ctx.game.world.players.values()][0]! };
}

const lines = (c: TestClient): TextLine[] => c.msgs.filter((m): m is TextMsg => m.t === 'text').flatMap((m) => m.lines);

/** The help pages a client received since the last clear, in order. */
const cards = (c: TestClient): Card[] => lines(c).flatMap((l) => (l.card ? [l.card] : []));

function parts<K extends CardPart['k']>(card: Card, k: K): Array<Extract<CardPart, { k: K }>> {
  return card.parts.filter((p): p is Extract<CardPart, { k: K }> => p.k === k);
}

describe('long answers as coloured text', () => {
  it('prints the sheet in columns, every piece with its colour', async () => {
    const { ana, p } = await player();
    p.data.hp = 13;
    p.data.xp = 120;
    await ana.cmd('ficha');
    expect(ana.text()).toEqual([
      'Ana',
      'Humana Guerreira · nível 1',
      'Vida        ███████░░░  13/20',
      'Mana        ██████████  100/100',
      'Movimento   ██████████  100/100',
      'Experiência ████░░░░░░  120/300',
      '            faltam 180 para o nível 2',
      'Atributos',
      'Força          16  +3 ataque e dano',
      'Destreza       12  +1 defesa e fuga',
      'Constituição   13  +1 vida por nível',
      'Inteligência   10  +0 quanto você aprende',
      'Sabedoria      11  +0 práticas por nível',
      'Combate',
      'Ataque          4   Abates          0',
      'Defesa          1   Mortes          0',
      'Dano         4 a 6 por golpe',
      'Carga        7.5 de 100',
      'De onde vem cada número: ATRIBUTOS',
      'Posses',
      'Ouro           15   No banco        0',
      'Práticas        3',
      'Alinhamento  neutro (0)  bom a partir de 350',
      'Renome       0  sem renome',
      'Corpo',
      'Fome  bem alimentada',
      '      vida volta 25% mais rápido',
      'Sede  bem hidratada',
      '      mana e movimento voltam 25% mais rápido',
    ]);
    const all = lines(ana);
    expect(all.some((l) => l.card)).toBe(false);
    // The pieces of a line say the same as its text, and carry the colours.
    for (const line of all) expect(line.r!.map((piece) => piece.s).join('')).toBe(line.s);
    expect(all[2]!.r).toEqual([
      { c: 'label', s: 'Vida        ' },
      { c: 'hp', s: '███████' },
      { c: 'dim', s: '░░░' },
      { c: 'value', s: '  13/20' },
    ]);
    expect(all.find((l) => l.s === 'Atributos')!.r).toEqual([{ c: 'head', s: 'Atributos' }]);
    // An attribute carries its bonus in the colour of what it is worth, and the line under the numbers opens the whole account.
    expect(all.find((l) => l.s.startsWith('Força'))!.r!.slice(2)).toEqual([{ c: 'good', s: '  +3' }, { c: 'dim', s: ' ataque e dano' }]);
    expect(all.find((l) => l.s.startsWith('Sabedoria'))!.r![2]).toEqual({ c: 'dim', s: '  +0' });
    expect(all.find((l) => l.s.startsWith('De onde vem'))!.a).toEqual([{ cmd: 'atributos', label: 'Ver de onde vem' }]);
    expect(all.find((l) => l.s.startsWith('Fome'))!.r![1]).toEqual({ c: 'good', s: 'bem alimentada' });
  });

  it('never draws a bar as empty while something is left, nor as full while something is missing', async () => {
    const { ana, p } = await player();
    p.data.hp = 1;
    p.data.mana = p.maxMana - 1;
    await ana.cmd('ficha');
    expect(ana.text()[2]).toBe('Vida        █░░░░░░░░░  1/20');
    expect(ana.text()[3]).toBe('Mana        █████████░  99/100');
  });

  it('says on the sheet when the character is hungry, thirsty or set to flee', async () => {
    const { ana, p } = await player();
    p.data.hunger = 0;
    p.data.thirst = 0;
    p.data.wimpy = 5;
    await ana.cmd('ficha');
    expect(ana.text().slice(-5)).toEqual(['Fome  faminta', '      vida volta pela metade · ataque −1', 'Sede  sedenta', '      mana e movimento voltam pela metade · defesa −1', 'Covardia     foge abaixo de 5 de vida']);
    expect(lines(ana).find((l) => l.s.startsWith('Fome'))!.r![1]).toEqual({ c: 'bad', s: 'faminta' });
  });

  it('lists the skills as lines that can be tapped', async () => {
    const { ana } = await player();
    await ana.cmd('pericias');
    const all = lines(ana);
    expect(all[0]!.s).toBe('O que Guerreira aprende');
    expect(all[1]!.s).toBe('Perícias');
    expect(all[2]).toMatchObject({ s: ' 1 Chutar             1 prática, 5 ouro', a: [{ cmd: 'praticar chutar', label: 'Aprender' }, { cmd: 'ajuda chutar', label: 'O que faz' }] });
    expect(all[3]).toMatchObject({ c: 'system', s: ' 3 Resgatar           nível 3       5 mov', a: [{ label: 'O que faz' }] });
  });

  it('prints who is online and the quest diary as text', async () => {
    const { ana } = await player();
    await ana.cmd('quem');
    expect(ana.text()).toEqual(['Aventureiros em Aurinor', '  [ 1 Humana Guerreira] Ana (você)', 'Só você on-line agora.']);
    ana.clear();
    await ana.cmd('missoes');
    expect(ana.text()[0]).toBe('Diário de missões');
    expect(cards(ana)).toEqual([]);
  });
});

describe('help pages', () => {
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
    await ana.cmd('ajuda chutar');
    const [skill] = cards(ana);
    expect(skill!.title).toBe('Chutar');
    expect(parts(skill!, 'head').map((h) => h.s)).toEqual(['Quem aprende']);
    expect(parts(skill!, 'rows')[0]!.items.some((r) => /^nível \d+$/.test(r.r ?? ''))).toBe(true);
    expect(parts(skill!, 'chips')[0]!.items).toEqual([{ cmd: 'ajuda', label: 'Todos os temas' }]);
  });

  it('does not show a help page again after a reconnection', async () => {
    const { ana, p } = await player();
    await ana.cmd('ajuda');
    await ana.cmd('olhar');
    expect(p.replay().some((line) => line.card)).toBe(false);
    expect(p.replay().length).toBeGreaterThan(0);
  });
});
