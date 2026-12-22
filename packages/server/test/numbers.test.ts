import { beforeEach, describe, expect, it } from 'vitest';
import { creationInput, creationMenu, startCreation } from '../src/account/creation';
import { attackOf, defenseOf } from '../src/engine/combat';
import { numbersOf, odds, tryOn } from '../src/engine/numbers';
import { hitChance } from '../src/engine/rules';
import { Mob } from '../src/world/mob';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

/** One character on the real data: a human warrior with the recommended attributes (Força 16, Destreza 12). */
async function hero(cls = 'warrior', name = 'Davi', room = 'valdoren:temple') {
  const made = makeGame({}, room);
  const c = new TestClient(made.gateway, made.game);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', cls);
  const p = [...made.game.world.players.values()][0]!;
  c.clear();
  return { ...made, c, p };
}

async function say(c: TestClient, ...cmds: string[]): Promise<string[]> {
  c.clear();
  for (const cmd of cmds) await c.cmd(cmd);
  return c.text();
}

describe('what a piece is worth, told when it goes on and comes off', () => {
  it('says what changed after wearing, wielding and removing', async () => {
    const { c } = await hero();
    expect(await say(c, 'vestir tunica')).toEqual([
      'Você veste uma túnica de aprendiz.',
      'Defesa 1 → 2',
      'Uma criatura do seu nível passa a acertar 60% dos golpes em você. Eram 63%.',
    ]);
    // The number that went up is green, the one it came from is quiet.
    expect(c.last('text')!.lines[1]!.r).toEqual([{ c: 'label', s: 'Defesa ' }, { c: 'dim', s: '1 → ' }, { c: 'good', s: '2' }]);
    expect(await say(c, 'empunhar espada')).toEqual(['Você empunha uma espada de treino.', 'Dano 4 a 6 → 4 a 9']);
    // A torch lights the way and changes no number: nothing is said.
    expect(await say(c, 'segurar tocha')).toEqual(['Você acende e ergue uma tocha.']);
    const off = await say(c, 'remover tudo');
    expect(off.slice(-2)).toEqual(['Defesa 2 → 1 · Dano 4 a 9 → 4 a 6', 'Uma criatura do seu nível passa a acertar 63% dos golpes em você. Eram 60%.']);
    expect(c.last('text')!.lines.at(-2)!.r!.filter((piece) => piece.c === 'bad').map((piece) => piece.s)).toEqual(['1', '4 a 6']);
  });

  it('puts several pieces on at once and tells the sum of them', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:leather-cap')!, game.world.makeItem('school:graduate-ring')!);
    const text = await say(c, 'vestir tudo');
    expect(text.at(-2)).toBe('Defesa 1 → 3 · Dano 4 a 6 → 4 a 9 · Vida máxima 20 → 25');
    expect(text.at(-1)).toBe('Uma criatura do seu nível passa a acertar 57% dos golpes em você. Eram 63%.');
  });

  it('tells the truth about the blows: the percentages are the ones the fight uses', async () => {
    const { p, game } = await hero();
    const rat = [...game.world.rooms.values()].flatMap((room) => [...room.mobs]).find((m) => m instanceof Mob && m.level === p.level && m.def.attack === undefined && m.def.defense === undefined)!;
    expect(rat).toBeDefined();
    const said = odds(game, numbersOf(game, p), p.level);
    expect(said.hit).toBe(hitChance(game.data.tables, attackOf(game, p), rat.defense));
    expect(said.hurt).toBe(hitChance(game.data.tables, rat.attack, defenseOf(game, p)));
  });
});

describe('what a piece is worth, before it goes on', () => {
  it('compares a piece in the bag with what the character uses now', async () => {
    const { c, p, game } = await hero();
    const text = await say(c, 'olhar tunica');
    expect(text).toContain('Em você: Defesa 1 → 2');
    expect(text).toContain('Uma criatura do seu nível passa a acertar 60% dos golpes em você. Eram 63%.');
    // In the place of another: the dagger goes by Dexterity, which this warrior has less of.
    p.inventory.push(game.world.makeItem('school:training-dagger')!);
    await say(c, 'empunhar espada');
    const dagger = await say(c, 'olhar adaga');
    expect(dagger).toContain('Arma perfurante. Cada golpe tira de 1 a 4 de vida (1d4), mais o seu bônus de Destreza.');
    expect(dagger).toContain('No lugar de uma espada de treino: Ataque 4 → 2 · Dano 4 a 9 → 2 a 5');
    expect(dagger).toContain('Numa criatura do seu nível, você passa a acertar 57% dos golpes. Eram 63%.');
    // Looking moved nothing.
    expect(p.equipment.wield?.key).toBe('school:training-sword');
    expect(p.inventory.map((i) => i.key)).toContain('school:training-dagger');
  });

  it('says what a piece in use is giving', async () => {
    const { c } = await hero();
    await say(c, 'vestir tunica');
    expect(await say(c, 'olhar tunica')).toContain('Em uso. O que dá a você: Defesa 1 → 2');
  });

  it('says why a piece cannot be used instead of what it would give', async () => {
    const { c, p, game } = await hero('mage', 'Lia');
    p.inventory.push(game.world.makeItem('valdoren:iron-helm')!, game.world.makeItem('valdoren:wooden-shield')!);
    expect(await say(c, 'olhar elmo')).toContain('Um elmo de ferro pede nível 3. Você está no 1.');
    expect(await say(c, 'olhar escudo')).toContain('Gente da sua classe não sabe usar um escudo de madeira.');
    // And in the bag neither carries the promise of a number.
    const bag = await say(c, 'inventario');
    expect(bag).toContain('  um elmo de ferro');
    expect(bag).toContain('  um escudo de madeira');
  });

  it('reads the numbers with the piece on without leaving a trace', async () => {
    const { p, game } = await hero();
    const tunic = p.inventory.find((i) => i.key === 'school:apprentice-tunic')!;
    p.dirty = false;
    const fit = tryOn(game, p, tunic)!;
    expect(fit.with.defense - fit.without.defense).toBe(1);
    expect(fit.worn).toBe(false);
    expect(p.equipment).toEqual({});
    expect(p.inventory).toContain(tunic);
    expect(p.dirty).toBe(false);
  });

  it('says what food, drink, potions and scrolls do', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:lume-vial')!, game.world.makeItem('school:recall-scroll')!);
    expect(await say(c, 'olhar frasco')).toContain('Tomar devolve 15 de vida na hora.');
    expect(await say(c, 'olhar pergaminho')).toContain('Recitar leva você de volta ao templo (Templo da Fonte), de onde estiver.');
    expect((await say(c, 'olhar pao')).some((l) => /^Dá para comer\. Segura a fome por \d+ minutos\.$/.test(l))).toBe(true);
    expect((await say(c, 'olhar odre')).some((l) => l.endsWith('Cada gole segura a sede por 10 minutos.'))).toBe(true);
  });
});

describe('the shop shelf', () => {
  it('ends every line with what the thing does', async () => {
    const { c } = await hero('warrior', 'Davi', 'school:shop');
    const text = await say(c, 'lista');
    expect(text).toEqual([
      'Vessa tem à venda · preço em ouro',
      '    3  um pão dormido  comida',
      '    8  um odre de couro  6 goles',
      '    4  uma tocha  luz',
      '    8  um gorro de couro  defesa +1',
      '    7  um par de sandálias reforçadas  defesa +1',
      '   12  uma mochila de lona  cabem 30',
      '   14  um frasco de água do lume  cura 15',
      '   20  um pergaminho de retorno  volta ao templo',
      'Você tem 15 de ouro. LISTA <objeto> mostra o que ele faz; COMPRAR <objeto> leva; VENDER <objeto> passa adiante o que sobrou.',
    ]);
    const cap = c.last('text')!.lines.find((l) => l.s.includes('gorro'))!;
    expect(cap.a).toEqual([{ cmd: 'lista gorro', label: 'Ver' }, { cmd: 'comprar gorro', label: 'Comprar por 8' }]);
  });

  it('shows one thing whole before it is paid for', async () => {
    const { c, p } = await hero('warrior', 'Davi', 'school:shop');
    expect(await say(c, 'lista gorro')).toEqual([
      'Um gorro de couro · 8 de ouro',
      'Couro fervido, forrado de lã. Não é bonito. É melhor que a cabeça nua.',
      'Defesa 1. Cada ponto de defesa tira 3% da chance de acertarem você.',
      'Um gorro de couro veste-se na cabeça.',
      'Peso 1.',
      'Em você: Defesa 1 → 2',
      'Uma criatura do seu nível passa a acertar 60% dos golpes em você. Eram 63%.',
      'COMPRAR GORRO leva por 8 de ouro. Você tem 15.',
    ]);
    expect(c.last('text')!.lines.at(-1)!.a).toEqual([{ cmd: 'comprar gorro', label: 'Comprar por 8' }]);
    // Too dear: the last line says by how much, and offers nothing to tap.
    const scroll = await say(c, 'lista pergaminho');
    expect(scroll.at(-1)).toBe('Custa 20 de ouro. Você tem 15: faltam 5.');
    expect(c.last('text')!.lines.at(-1)!.a).toBeUndefined();
    expect(await say(c, 'lista dragao')).toEqual(["Vessa diz: 'Isso eu não tenho, freguês. Peça a LISTA.'"]);
    // Looking is free and puts nothing in the bag.
    expect(p.data.gold).toBe(15);
    expect(p.inventory.some((i) => i.key === 'school:leather-cap')).toBe(false);
  });

  it('compares the shelf with what is already worn', async () => {
    const { c, p, game } = await hero('warrior', 'Davi', 'school:shop');
    p.inventory.push(game.world.makeItem('school:leather-cap')!);
    await say(c, 'vestir gorro');
    const text = await say(c, 'lista');
    expect(text).toContain('    8  um gorro de couro  igual ao seu');
    expect(await say(c, 'lista gorro')).toContain('No lugar de um gorro de couro: não muda nada.');
  });
});

describe('where each number comes from', () => {
  it('opens the account of the attributes, the attack, the defense and the damage', async () => {
    const { c } = await hero();
    await say(c, 'vestir tunica', 'empunhar espada');
    const text = await say(c, 'atributos');
    expect(text).toEqual(
      expect.arrayContaining([
        'Força 16  bônus +3',
        'Ataque e dano (corte, impacto, punhos) +3',
        'Carga máxima 100 de peso',
        'Destreza 12  bônus +1',
        'Defesa +1',
        'Chance de FUGIR 65%',
        'Constituição 13  bônus +1',
        'Vida a cada nível +1',
        'Inteligência 10  bônus +0',
        'Cada PRATICAR rende 25%',
        'Ataque 4',
        'Guerreiro de nível 1: 1 · Força +3',
        'Você acerta 63% dos golpes numa criatura do seu nível. Cada ponto de ataque vale 3%.',
        'Defesa 2',
        'armadura 1 · Destreza +1',
        'Uma criatura do seu nível acerta 60% dos golpes em você. Cada ponto de defesa tira 3%.',
        'Dano 4 a 9 por golpe',
        'uma espada de treino 1d6 · Força +3',
      ]),
    );
    // Body first, then mind: the order of the sheet.
    const heads = c.last('text')!.lines.filter((l) => l.r?.[0]?.c === 'head').map((l) => l.r![0]!.s);
    expect(heads).toEqual(['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Ataque', 'Defesa', 'Dano']);
  });

  it('shows a mage what the mind is for', async () => {
    const { c } = await hero('mage', 'Lia');
    const text = await say(c, 'atributos');
    expect(text).toContain('Mana a cada nível +3');
    expect(text.some((l) => /^Dano de centelha.* \+3$/.test(l))).toBe(true);
    expect(text).toContain('Cada PRATICAR rende 34%');
    await say(c, 'ficha');
    expect(c.text()).toContain('Inteligência   17  +3 mana por nível');
  });

  it('adds up everything worn under EQUIPAMENTO', async () => {
    const { c } = await hero();
    expect(await say(c, 'equipamento')).toEqual(['Você está usando', '  Nada. VESTIR <peça> e EMPUNHAR <arma> resolvem isso.']);
    await say(c, 'vestir tunica', 'empunhar espada');
    expect((await say(c, 'equipamento')).slice(-2)).toEqual(['Tudo isso soma em você: defesa +1, dano +1,5', 'OLHAR <peça> mostra o que cada uma dá.']);
  });

  it('explains every attribute on the creation screen, for the class chosen', async () => {
    const { data } = makeGame().game;
    const creation = startCreation();
    for (const input of ['Brena', 'ela', 'humano', 'clerigo', 'recomendado']) await creationInput(creation, input, data, { isNameTaken: async () => false, commandWords: [] });
    const lines = creationMenu(creation, data).lines;
    expect(lines).toContain('SAB · Sabedoria 17 (+3): mana por nível, dano das magias. É o principal da classe.');
    expect(lines).toContain('FOR · Força 11 (+0): ataque e dano, peso que carrega.');
    expect(lines.some((l) => l.startsWith('O que conta é o bônus entre parênteses: +1 a cada 2 pontos acima de 10.'))).toBe(true);
  });
});
