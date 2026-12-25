import { beforeEach, describe, expect, it } from 'vitest';
import { creationInput, creationMenu, startCreation } from '../src/account/creation';
import { attackOf, defenseOf } from '../src/engine/combat';
import { numbersOf, odds, tryOn } from '../src/engine/numbers';
import { capOf, hitChance, learnAt, learnOdds, lessonOfUse, masterLimit } from '../src/engine/rules';
import { practiceWeapon } from '../src/engine/skills';
import { starterSkills } from '../src/store/migrate';
import { Mob } from '../src/world/mob';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

/** One character on the real data: a human warrior with the recommended attributes (Força 17, Destreza 11). */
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
      'Defesa 0 → 1',
      'Uma criatura do seu nível passa a acertar 55% dos golpes em você. Eram 60%.',
    ]);
    // The number that went up is green, the one it came from is quiet.
    expect(c.last('text')!.lines[1]!.r).toEqual([{ c: 'label', s: 'Defesa ' }, { c: 'dim', s: '0 → ' }, { c: 'good', s: '1' }]);
    expect(await say(c, 'empunhar espada')).toEqual(['Você empunha uma espada de treino.', 'Dano 4 a 6 → 4 a 9']);
    // A torch lights the way and changes no number: nothing is said.
    expect(await say(c, 'segurar tocha')).toEqual(['Você acende e ergue uma tocha.']);
    const off = await say(c, 'remover tudo');
    expect(off.slice(-2)).toEqual(['Defesa 1 → 0 · Dano 4 a 9 → 4 a 6', 'Uma criatura do seu nível passa a acertar 60% dos golpes em você. Eram 55%.']);
    expect(c.last('text')!.lines.at(-2)!.r!.filter((piece) => piece.c === 'bad').map((piece) => piece.s)).toEqual(['0', '4 a 6']);
  });

  it('puts several pieces on at once and tells the sum of them', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:leather-cap')!, game.world.makeItem('school:graduate-ring')!);
    const text = await say(c, 'vestir tudo');
    expect(text.at(-2)).toBe('Defesa 0 → 2 · Dano 4 a 6 → 4 a 9 · Vida máxima 20 → 25');
    expect(text.at(-1)).toBe('Uma criatura do seu nível passa a acertar 55% dos golpes em você. Eram 60%.');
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
    // What is in the place first, then the numbers, then the verdict.
    expect(text.slice(-4)).toEqual(['Você não usa nada no tronco.', 'Com esta peça: Defesa 0 → 1', 'Uma criatura do seu nível passa a acertar 55% dos golpes em você. Eram 60%.', 'Ajuda você.']);
    expect(c.last('text')!.lines.at(-1)!.r).toEqual([{ c: 'good', s: 'Ajuda você.' }]);
    // In the place of another. A newcomer pays nothing for a weapon never practiced; from level 6 on, it does.
    p.inventory.push(game.world.makeItem('school:training-dagger')!);
    await say(c, 'empunhar espada');
    const dagger = await say(c, 'olhar adaga');
    expect(dagger).toContain('Arma perfurante. Proficiência: adagas. Cada golpe tira de 1 a 4 de vida (1d4), mais o que a sua Força soma.');
    expect(dagger.slice(-3)).toEqual(['Sua arma agora: uma espada de treino (dano 1 a 6).', 'Trocando por esta peça: Dano 4 a 9 → 4 a 7', 'Não ajuda: você fica pior do que está.']);
    expect(c.last('text')!.lines.at(-1)!.r).toEqual([{ c: 'bad', s: 'Não ajuda: você fica pior do que está.' }]);
    // Looking moved nothing.
    expect(p.equipment.wield?.key).toBe('school:training-sword');
    expect(p.inventory.map((i) => i.key)).toContain('school:training-dagger');
  });

  it('says what a piece in use is giving', async () => {
    const { c } = await hero();
    await say(c, 'vestir tunica');
    expect(await say(c, 'olhar tunica')).toContain('Em uso. O que dá a você: Defesa 0 → 1');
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
      'No fim da linha: o que muda em você, contra o que você usa agora.',
      'Você tem 15 de ouro. LISTA <objeto> compara com o que você usa; COMPRAR <objeto> leva; VENDER <objeto> passa adiante o que sobrou.',
    ]);
    const cap = c.last('text')!.lines.find((l) => l.s.includes('gorro'))!;
    expect(cap.a).toEqual([{ cmd: 'lista gorro', label: 'Ver' }, { cmd: 'comprar gorro', label: 'Comprar por 8' }]);
  });

  it('shows one thing whole before it is paid for', async () => {
    const { c, p } = await hero('warrior', 'Davi', 'school:shop');
    expect(await say(c, 'lista gorro')).toEqual([
      'Um gorro de couro · à venda por 8 de ouro',
      'Couro fervido, forrado de lã. Não é bonito. É melhor que a cabeça nua.',
      'Defesa 1. Cada 2 pontos de defesa tiram 5% da chance de acertarem você.',
      'Um gorro de couro veste-se na cabeça.',
      'Peso 1.',
      'Você não usa nada na cabeça.',
      'Com esta peça: Defesa 0 → 1',
      'Uma criatura do seu nível passa a acertar 55% dos golpes em você. Eram 60%.',
      'Ajuda você.',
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
    const same = await say(c, 'lista gorro');
    expect(same).toContain('Você usa na cabeça: um gorro de couro (defesa 1).');
    expect(same).toContain('Não ajuda: dá no mesmo que o que você usa hoje.');
  });

  it('lets OLHAR and COMPARAR reach what the shop sells, against what is in use', async () => {
    const { c, p } = await hero('warrior', 'Davi', 'valdoren:forge');
    await say(c, 'empunhar espada');
    // OLHAR on something of the shelf is the same as LISTA on it.
    const look = await say(c, 'olhar maca');
    expect(look[0]).toBe('Uma maça de ferro · à venda por 55 de ouro');
    expect(look).toContain('Uma maça de ferro pede nível 2. Você está no 1.');
    expect(look).toContain('Não serve para você agora.');
    p.rec.level = 2;
    // COMPARAR leaves the description out: what is in the hand, what changes, and whether it helps.
    expect(await say(c, 'comparar maca')).toEqual([
      'Uma maça de ferro · dano 3 a 7',
      'Sua arma agora: uma espada de treino (dano 1 a 6).',
      'Trocando por esta peça: Dano 4 a 9 → 6 a 10',
      'Ajuda você: é melhor do que o que você usa hoje.',
    ]);
    // The sword on the shelf, against the sword in the hand.
    expect(await say(c, 'comparar espada')).toEqual([
      'Uma espada curta · dano 2 a 8',
      'Sua proficiência em espadas: 17%. Só pesa no ataque do nível 6 em diante.',
      'Sua arma agora: uma espada de treino (dano 1 a 6).',
      'Trocando por esta peça: Dano 4 a 9 → 5 a 11',
      'Ajuda você: é melhor do que o que você usa hoje.',
    ]);
    expect(c.last('text')!.lines.at(-1)!.r).toEqual([{ c: 'good', s: 'Ajuda você: é melhor do que o que você usa hoje.' }]);
    expect(await say(c, 'comparar pao')).toEqual(['Um pão dormido não é de vestir nem de empunhar: não há com o que comparar.']);
    expect(await say(c, 'comparar dragao')).toEqual(['Você não vê isso aqui, nem na bolsa.']);
    // Nothing was bought, nothing changed hands.
    expect(p.data.gold).toBe(15);
    expect(p.equipment.wield?.key).toBe('school:training-sword');
  });
});

describe('where each number comes from', () => {
  it('opens the account of the attributes, the attack, the defense and the damage', async () => {
    const { c } = await hero();
    await say(c, 'vestir tunica', 'empunhar espada');
    const text = await say(c, 'atributos');
    expect(text).toEqual(
      expect.arrayContaining([
        'Força 17',
        'Acerto e dano, peso que carrega. Acerto +2, dano +3, carrega 105.',
        'Destreza 11',
        'Constituição 14',
        'Vida por nível, vida que volta no descanso, cabeça firme. Vida +0 por nível, 17 por minuto no descanso.',
        'Inteligência 10',
        'Quanto cada prática ensina, mana, conhecer a caça. Cada prática ensina 17%, mana.',
        'Sabedoria 10',
        'Ataque 6',
        'Guerreiro de nível 1: 2 · Força +2 · cabeça +2',
        'Você acerta 70% dos golpes numa criatura do seu nível. O golpe é um dado de 20, e cada ponto de ataque vale 5%.',
        'Defesa 1',
        'armadura 1',
        'Uma criatura do seu nível acerta 55% dos golpes em você. Cada 2 pontos de defesa tiram 5%.',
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
    expect(text).toContain('Quanto cada prática ensina, mana, conhecer a caça. Cada prática ensina 37%, mana.');
    await say(c, 'ficha');
    expect(c.text()).toContain('Inteligência  17  cada prática ensina 37%, mana');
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
    expect(lines).toContain('SAB · Sabedoria 16: 3 práticas por nível, mana. É o principal da classe.');
    expect(lines).toContain('FOR · Força 11: acerto +0, dano +0, carrega 75.');
    expect(lines.some((l) => l.includes('Os níveis não dão atributo: depois daqui, só o equipamento e as magias.'))).toBe(true);
  });
});

describe('proficiency with weapons', () => {
  it('gives every new character a first lesson in the weapon it is born with, and in no other', () => {
    const { data } = makeGame().game;
    const born = Object.fromEntries(Object.keys(data.classes).map((cls) => [cls, starterSkills(data, cls, 10)]));
    expect(born).toEqual({
      warrior: { swords: 17 },
      mage: { staves: 17 },
      cleric: { maces: 17 },
      thief: { daggers: 17 },
      ranger: { swords: 17 },
      druid: { staves: 17 },
    });
  });

  it('lists the families the class trains after the skills, each with the attack it gives', async () => {
    const { c } = await hero();
    const text = await say(c, 'pericias');
    const at = text.indexOf('Armas · pesa do nível 6 em diante');
    expect(at).toBeGreaterThan(0);
    expect(text.slice(at + 1, at + 6)).toEqual([
      ' 1 Adagas     a aprender',
      ' 1 Espadas    17%',
      ' 1 Lanças     a aprender',
      ' 1 Maças      a aprender',
      ' 1 Martelos   a aprender',
    ]);
    // A warrior trains no staves: the family is not on its list.
    expect(text.some((l) => l.includes('Cajados'))).toBe(false);
  });

  it('adds to the attack what the hand knows of the weapon in it', async () => {
    const { c, p, game } = await hero();
    await say(c, 'empunhar espada');
    // Up to level 5 nobody pays for what it does not know, nor gains for what it does.
    const easy = attackOf(game, p);
    p.data.skills.swords = 95;
    expect(attackOf(game, p)).toBe(easy);
    p.rec.level = 6;
    p.data.skills.swords = 50;
    const base = attackOf(game, p);
    for (const [known, bonus] of [[0, -5], [19, -3], [45, 0], [50, 0], [60, 1], [75, 2], [95, 4]] as const) {
      p.data.skills.swords = known;
      expect(attackOf(game, p) - base, `${known}%`).toBe(bonus);
    }
    // Bare hands are nobody's trade.
    p.data.skills.swords = 100;
    await say(c, 'remover espada');
    expect(attackOf(game, p)).toBe(base);
  });

  it('tells where the attack went when a weapon of another family goes in the hand', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:training-mace')!);
    p.rec.level = 6;
    p.data.skills.swords = 60;
    await say(c, 'empunhar espada');
    const swap = await say(c, 'empunhar maca');
    expect(swap.slice(0, 2)).toEqual(['Você guarda uma espada de treino.', 'Você empunha uma maça de treino.']);
    expect(swap[2]).toMatch(/^Ataque 9 → 3 · /);
    expect(swap.at(-1)).toBe('Você nunca praticou maças: ataque −5 com esta arma. Quem ensina armas resolve isso.');
    await say(c, 'ficha');
    expect(c.text()).toContain('Arma         maças 0%  ataque −5');
    const account = await say(c, 'atributos');
    expect(account).toContain('Guerreiro de nível 6: 4 · Força +2 · proficiência em maças −5 · cabeça +2');
    expect(account).toContain('Proficiência em maças: 0%. Até o nível 5 não pesa; do 6 em diante, quem nunca praticou tem −5 de ataque, 50% dá +0, 75% dá +2 e 95% dá +4. Cada 4 pontos mexem 1 no dano.');
  });

  it('says so when the class never trains the family', async () => {
    const { c, p, game } = await hero('cleric', 'Brena');
    p.inventory.push(game.world.makeItem('school:training-dagger')!);
    expect(await say(c, 'olhar adaga')).toContain('Sua classe não treina adagas. Do nível 6 em diante, isso pesa no ataque.');
    p.rec.level = 6;
    expect(await say(c, 'olhar adaga')).toContain('Sua classe não treina adagas: ataque −5 com esta arma.');
  });

  it('is begun by the master, up to a fifth of what the class can reach, and grows with every blow from there on', async () => {
    const { c, p, game } = await hero('warrior', 'Davi', 'school:practice-hall');
    await say(c, 'empunhar espada');
    expect(await say(c, 'praticar espadas')).toEqual([
      'Você pratica espadas com Mestre Aldric: 17% → 19%. (Práticas: 2)',
      'Ela sobe a cada golpe com uma arma dessa família, e pesa no ataque do nível 6 em diante. Daqui em diante só o uso melhora: errar ensina, acertar ensina mais.',
    ]);
    expect(await say(c, 'praticar espadas')).toEqual(["Mestre Aldric diz: 'O que eu tinha para ensinar de espadas, você já sabe. Daqui em diante é usar: o uso leva você até 95%.'"]);
    expect(p.data.practices).toBe(2);
    expect(await say(c, 'praticar cajados')).toEqual(['Mestre Aldric não conhece nada com esse nome que sirva à sua classe. PRATICAR sozinho mostra a lista.']);
    // With the dice on its side, a blow that lands teaches two points, and one that misses teaches one.
    game.rng = () => 0;
    c.clear();
    practiceWeapon(game, p, true);
    expect(p.data.skills.swords).toBe(21);
    practiceWeapon(game, p, false);
    expect(p.data.skills.swords).toBe(22);
    // A family never learned teaches nothing by blows alone: the first lesson is the master's.
    p.inventory.push(game.world.makeItem('school:training-mace')!);
    await say(c, 'empunhar maca');
    practiceWeapon(game, p, true);
    expect(p.data.skills.maces ?? 0).toBe(0);
    // A practice, and no gold.
    const gold = p.data.gold;
    expect((await say(c, 'praticar macas'))[0]).toBe('Você pratica maças com Mestre Aldric: 17%. (Práticas: 1)');
    expect(p.data.gold).toBe(gold);
  });

  it('learns with a practice what intelligence allows, and with the master no more than a fifth of the way', () => {
    const { tables: t, skills } = makeGame({}).game.data;
    expect([8, 10, 13, 17, 18].map((int) => learnAt(t, int, 0, 100))).toEqual([expect.any(Number), 17, 25, 37, expect.any(Number)]);
    expect(learnAt(t, 17, 0, 19)).toBe(19);
    expect(capOf(t, skills.swords!, 'warrior')).toBe(95);
    expect(masterLimit(t, skills.swords!, 'warrior')).toBe(19);
  });

  it('teaches one point for a miss and up to two for a hit, more rarely the more is known', () => {
    const t = makeGame({}).game.data.tables;
    const lesson = (luck: number, known: number, success: boolean): number => lessonOfUse(t, () => luck, known, success);
    const odds = [20, 50, 75, 90].map((known) => learnOdds(t, known));
    expect(odds).toEqual([...odds].sort((a, b) => b - a));
    expect(odds[3]).toBeGreaterThan(0);
    expect([lesson(0.1, 50, true), lesson(0.99, 50, true)]).toEqual([2, 0]);
    expect([lesson(0.1, 50, false), lesson(0.99, 50, false)]).toEqual([1, 0]);
  });

  it('explains itself under AJUDA', async () => {
    const { c } = await hero();
    const text = await say(c, 'ajuda espadas');
    expect(text[0]).toBe('Espadas — proficiência em arma');
    expect(text.at(-1)).toContain('do 6 em diante, quem nunca praticou tem −5 de ataque');
  });

  it('gives a staff a point of defense, for whoever fights with one', async () => {
    const { c } = await hero('mage', 'Lia');
    expect(await say(c, 'empunhar cajado')).toEqual([
      'Você empunha um cajado de treino.',
      'Defesa 0 → 1 · Dano 1 a 3 → 1 a 4',
      'Uma criatura do seu nível passa a acertar 55% dos golpes em você. Eram 60%.',
    ]);
  });
});
