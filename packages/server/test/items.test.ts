import { beforeEach, describe, expect, it } from 'vitest';
import { PULSES } from '../src/engine/loop';
import { attackOf, defenseOf } from '../src/engine/combat';
import { weaponTypeOf } from '../src/engine/rules';
import { upgradeCharData } from '../src/store/migrate';
import type { CharData } from '../src/store/types';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

/** One character in the temple of the city, on the real data. */
async function hero(cls = 'warrior', name = 'Davi') {
  const made = makeGame();
  const c = new TestClient(made.gateway, made.game);
  await c.create(`${name.toLowerCase()}@example.com`, name, 'human', cls);
  const p = [...made.game.world.players.values()][0]!;
  c.clear();
  return { ...made, c, p };
}

/** Sends commands one after the other. */
async function run(c: TestClient, ...cmds: string[]): Promise<void> {
  for (const cmd of cmds) await c.cmd(cmd);
}

describe('what a character carries', () => {
  it('starts with the kit of its class in the bag', async () => {
    const { c, p } = await hero();
    await c.cmd('inventario');
    const text = c.text();
    expect(text[0]).toMatch(/^Você carrega \(peso 7\.5 de \d+\)$/);
    // What would change the character's numbers says so at the end of its line.
    expect(text).toEqual(expect.arrayContaining(['  um pão dormido', '  um odre de couro', '  uma tocha', '  uma túnica de aprendiz  defesa +1', '  uma espada de treino  dano +1,5']));
    expect(p.inventory.map((i) => i.key)).toContain('school:training-sword');
    // Lines of the bag carry what a tap offers.
    const sword = c.last('text')!.lines.find((l) => l.s.includes('espada'))!;
    expect(sword.a?.map((a) => a.cmd)).toEqual(['vestir espada', 'olhar espada', 'largar espada']);
  });

  it('gives each class its own weapon', async () => {
    const { p } = await hero('mage', 'Lia');
    expect(p.inventory.map((i) => i.key)).toContain('school:training-staff');
    expect(p.inventory.map((i) => i.key)).not.toContain('school:training-sword');
  });

  it('wears, wields and removes, and the numbers follow', async () => {
    const { c, p, game } = await hero();
    await run(c, 'ficha');
    expect(c.text().find((l) => l.startsWith('Defesa'))).toMatch(/^Defesa +1 /);
    c.clear();
    await run(c, 'vestir tunica', 'empunhar espada', 'equipamento');
    expect(c.text()).toEqual(expect.arrayContaining(['Você veste uma túnica de aprendiz.', 'Você empunha uma espada de treino.']));
    expect(c.text().some((l) => l.includes('no tronco') && l.includes('túnica'))).toBe(true);
    expect(c.text().some((l) => l.includes('empunhando') && l.includes('espada'))).toBe(true);
    expect(p.equipment.wield?.key).toBe('school:training-sword');
    expect(p.inventory.some((i) => i.key === 'school:training-sword')).toBe(false);
    // The miniature shows the weapon in the hand.
    expect(game.world.entityView(p, p).mini.held).toBe('sword');
    c.clear();
    await run(c, 'ficha');
    expect(c.text().find((l) => l.startsWith('Defesa'))).toMatch(/^Defesa +2 /);
    await run(c, 'remover tudo');
    expect(p.equipment).toEqual({});
    expect(game.world.entityView(p, p).mini.held).toBe('none');
    c.clear();
    await run(c, 'vestir tudo');
    expect(Object.keys(p.equipment).sort()).toEqual(['body', 'light', 'wield']);
  });

  it('swaps what is already in the place', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:training-dagger')!);
    await run(c, 'empunhar espada', 'empunhar adaga');
    expect(p.equipment.wield?.key).toBe('school:training-dagger');
    expect(p.inventory.map((i) => i.key)).toContain('school:training-sword');
  });

  it('refuses a piece above the level or wrong for the class', async () => {
    const { c, p, game } = await hero('mage', 'Lia');
    p.inventory.push(game.world.makeItem('valdoren:iron-helm')!, game.world.makeItem('valdoren:wooden-shield')!);
    await run(c, 'vestir elmo', 'vestir escudo');
    expect(c.text()).toEqual(['Um elmo de ferro pede nível 3. Você está no 1.', 'Gente da sua classe não sabe usar um escudo de madeira.']);
  });

  it('drops, sees on the floor and takes back', async () => {
    const { c, p, game } = await hero();
    await run(c, 'largar pao');
    expect(p.room.items.map((i) => i.key)).toEqual(['school:bread']);
    const pile = c.last('entities')!.list.find((e) => e.kind === 'item')!;
    expect(pile).toMatchObject({ name: 'Pão dormido', icon: 'food', actions: [{ cmd: 'pegar pao' }, { cmd: 'olhar pao' }] });
    c.clear();
    await run(c, 'olhar');
    expect(c.text()).toContain('Um pão dormido espera por alguém com fome.');
    await run(c, 'pegar pao');
    expect(p.room.items).toEqual([]);
    expect(c.last('entities')!.list.some((e) => e.kind === 'item')).toBe(false);
    c.clear();
    await run(c, 'pegar pao', 'largar nada', 'pegar tudo');
    expect(c.text()).toEqual(['Você não vê isso aqui.', 'Você não carrega isso.', 'Não há nada para pegar aqui.']);
    void game;
  });

  it('sweeps away what was dropped, after a while', async () => {
    const { c, p, game } = await hero();
    await run(c, 'largar pao');
    for (let i = 0; i < PULSES.tick * game.data.tables.litterTicks; i++) game.loop.step();
    expect(p.room.items).toEqual([]);
  });

  it('does not let anyone carry more than the strength allows', async () => {
    const { c, p, game } = await hero();
    const anvil = game.world.makeItem('valdoren:leather-jerkin')!;
    Object.defineProperty(anvil, 'weight', { get: () => 500 });
    p.room.items.push(anvil);
    await run(c, 'pegar gibao');
    expect(c.text()).toEqual(['Um gibão de couro é peso demais para você agora.']);
  });

  it('keeps things in a bag and takes them out', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:backpack')!);
    await run(c, 'colocar pao mochila', 'colocar tocha mochila', 'olhar mochila');
    expect(c.text()).toEqual(expect.arrayContaining(['Você guarda um pão dormido em uma mochila de lona.', 'Dentro:', '  um pão dormido', '  uma tocha']));
    expect(p.inventory.some((i) => i.key === 'school:bread')).toBe(false);
    c.clear();
    await run(c, 'pegar pao mochila', 'colocar mochila mochila');
    expect(c.text()).toEqual(['Você pega um pão dormido de uma mochila de lona.', 'Você não carrega isso.']);
    expect(p.inventory.some((i) => i.key === 'school:bread')).toBe(true);
  });

  it('hands objects and gold to another player', async () => {
    const { c, p, game, gateway } = await hero();
    const other = new TestClient(gateway, game, '10.0.0.2');
    await other.create('lia@example.com', 'Lia', 'elf', 'mage', 'ela');
    const lia = game.world.findPlayer('Lia')!;
    c.clear();
    other.clear();
    await run(c, 'dar pao lia', 'dar 5 ouro lia', 'dar 500 ouro lia');
    expect(c.text()).toEqual(['Você entrega um pão dormido a Lia.', 'Você entrega 5 de ouro a Lia.', 'Você tem 10 de ouro na bolsa.']);
    expect(other.text()).toEqual(['Davi entrega um pão dormido a você.', 'Davi entrega 5 de ouro a você.']);
    expect(lia.inventory.filter((i) => i.key === 'school:bread')).toHaveLength(2);
    expect([p.data.gold, lia.data.gold]).toEqual([10, 20]);
  });

  it('survives leaving and coming back', async () => {
    const { c, game, gateway } = await hero();
    await run(c, 'vestir tunica', 'largar pao', 'sair');
    const again = new TestClient(gateway, game);
    await again.hello('davi@example.com');
    await again.cmd('1');
    const p = game.world.findPlayer('Davi')!;
    expect(p.equipment.body?.key).toBe('school:apprentice-tunic');
    expect(p.inventory.map((i) => i.key).sort()).toEqual(['school:torch', 'school:training-sword', 'school:waterskin']);
  });

  it('brings a character saved before objects existed up to date', () => {
    const { game } = makeGame();
    const old = { schemaVersion: 1, gold: 15 } as unknown as CharData;
    const data = upgradeCharData(old, game.data.tables, 'thief');
    expect(data.schemaVersion).toBe(6);
    expect(data.inventory.map((i) => i.key)).toContain('school:training-dagger');
    expect(data).toMatchObject({ equipment: {}, hunger: 40, thirst: 40, wimpy: 0, corpses: [], kills: 0, deaths: 0 });
  });
});

describe('hunger, thirst and light', () => {
  it('gets hungry and thirsty with time, and eats and drinks', async () => {
    const { c, p, game } = await hero();
    await run(c, 'comer pao', 'beber');
    expect(c.text()).toEqual(['Você está de barriga cheia.', 'Você não está com sede.']);
    p.data.hunger = 1;
    p.data.thirst = 1;
    c.clear();
    for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    expect(c.text().filter((line) => /aperta de verdade/.test(line))).toHaveLength(2);
    expect(c.last('vitals')!.notes).toEqual(['faminto', 'sedento']);
    c.clear();
    await run(c, 'comer pao', 'beber');
    expect(c.text()).toEqual(['Você come um pão dormido.', 'Você bebe um gole de um odre de couro.']);
    expect([p.data.hunger, p.data.thirst]).toEqual([14, 10]);
    expect(p.inventory.find((i) => i.key === 'school:waterskin')!.charge).toBe(5);
    // A loaf is a meal; one gulp only takes the edge off the thirst.
    expect(c.last('vitals')!.notes).toEqual(['com sede']);
    await run(c, 'beber');
    expect(c.last('vitals')!.notes).toBeUndefined();
  });

  it('drinks from a fountain and fills the waterskin there', async () => {
    const { c, p } = await hero();
    const skin = p.inventory.find((i) => i.key === 'school:waterskin')!;
    skin.charge = 0;
    p.data.thirst = 3;
    await run(c, 'beber odre', 'beber fonte', 'encher odre', 'encher odre');
    expect(c.text()).toEqual([
      'Um odre de couro está vazio. ENCHER ODRE numa fonte resolve.',
      'Você bebe até matar a sede. A água é fresca e boa.',
      'Você enche um odre de couro.',
      'Um odre de couro já está cheio.',
    ]);
    expect(p.data.thirst).toBe(40);
    expect(skin.charge).toBe(6);
    await run(c, 'sul', 'leste');
    c.clear();
    await run(c, 'beber fonte', 'encher');
    expect(c.text()).toEqual(['Não há água para beber aqui.', 'Não há água aqui para encher nada.']);
  });

  it('recovers faster lying down and slower on an empty stomach', async () => {
    const { p, game, c } = await hero();
    const tick = (): void => {
      for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    };
    p.data.hp = 1;
    tick();
    const standing = p.data.hp - 1;
    p.data.hp = 1;
    await run(c, 'dormir');
    tick();
    const sleeping = p.data.hp - 1;
    p.data.hp = 1;
    p.data.hunger = 0;
    tick();
    const starving = p.data.hp - 1;
    expect(standing).toBeGreaterThan(0);
    expect(sleeping).toBeGreaterThan(standing * 2);
    expect(starving).toBeLessThan(sleeping);
  });

  it('goes through five levels of hunger, each with its own weight', async () => {
    const { c, p, game } = await hero();
    const tick = (): void => {
      for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    };
    /** Life won back in one tick at a given hunger, standing. */
    const back = (hunger: number): number => {
      p.data.hunger = hunger + 1; // The tick recovers first and only then takes a point of hunger.
      p.data.thirst = 20;
      p.data.hp = 1;
      tick();
      return p.data.hp - 1;
    };
    const maxHp = p.maxHp;
    const [full, fine, hungry, famished] = [back(36), back(20), back(6), back(-4)];
    expect(full).toBeGreaterThanOrEqual(fine);
    expect(fine).toBeGreaterThanOrEqual(hungry);
    expect(hungry).toBeGreaterThanOrEqual(famished);
    expect(full).toBeGreaterThan(famished);

    // Attack falls with the two worst levels of hunger; defence with the two worst of thirst.
    p.data.hunger = 20;
    p.data.thirst = 20;
    const attack = attackOf(game, p);
    const defense = defenseOf(game, p);
    p.data.hunger = -3;
    p.data.thirst = -3;
    expect([attackOf(game, p), defenseOf(game, p)]).toEqual([attack - 1, defense - 1]);
    p.data.hunger = -10;
    p.data.thirst = -10;
    expect([attackOf(game, p), defenseOf(game, p)]).toEqual([attack - 2, defense - 2]);

    // Falling into the last level is announced, and from then on life goes away each minute.
    p.data.hunger = -9;
    p.data.thirst = 20;
    p.data.hp = maxHp;
    c.clear();
    tick();
    expect(c.text().some((line) => line.startsWith('Você está morrendo de fome!'))).toBe(true);
    expect(c.last('vitals')!.notes).toEqual(['morrendo de fome']);
    expect(p.data.hp).toBe(maxHp - Math.max(1, Math.round(maxHp * 0.05)));
    c.clear();
    tick();
    expect(c.text()).toContain('A fome consome você. COMA alguma coisa já.');
    expect(p.data.hunger).toBe(-10);

    // It never takes the last point of life, and nothing comes back while it lasts.
    p.data.hp = 2;
    tick();
    tick();
    expect(p.data.hp).toBe(1);

    // One loaf is enough to leave the worst levels: eating starts from empty, not from below it.
    c.clear();
    await run(c, 'comer pao');
    expect(p.data.hunger).toBe(14);
    expect(c.last('vitals')!.notes).toBeUndefined();
  });

  it('dries out the same way: thirst holds mana and movement, and the last level takes life', async () => {
    const { c, p, game } = await hero();
    const tick = (): void => {
      for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    };
    p.data.hunger = 20;
    p.data.thirst = -10;
    p.data.mana = 0;
    p.data.move = 1;
    p.data.hp = p.maxHp;
    tick();
    expect([p.data.mana, p.data.move]).toEqual([0, 1]);
    expect(p.data.hp).toBeLessThan(p.maxHp);
    expect(c.last('vitals')!.notes).toEqual(['desidratado']);
    await run(c, 'beber');
    expect(p.data.thirst).toBe(10);
    expect(c.last('vitals')!.notes).toEqual(['com sede']);
  });

  it('burns a torch down to nothing', async () => {
    const { c, p, game } = await hero();
    await run(c, 'segurar tocha');
    const torch = p.equipment.light!;
    torch.charge = 4;
    c.clear();
    for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    expect(c.text()).toContain('Uma tocha tremula, quase no fim.');
    for (let i = 0; i < PULSES.tick * 3; i++) game.loop.step();
    expect(c.text()).toContain('Uma tocha se apaga de vez.');
    expect(p.equipment.light).toBeUndefined();
    expect(p.hasLight).toBe(false);
  });

  it('drinks a potion and recites a scroll home', async () => {
    const { c, p, game } = await hero();
    p.inventory.push(game.world.makeItem('school:lume-vial')!, game.world.makeItem('school:recall-scroll')!);
    p.data.hp = 2;
    await run(c, 'sul', 'tomar frasco');
    expect(p.data.hp).toBe(17);
    expect(c.msgs.some((m) => m.t === 'fx' && m.fx === 'heal')).toBe(true);
    c.clear();
    await run(c, 'recitar pergaminho', 'tomar pao');
    expect(p.room.id).toBe('valdoren:temple');
    expect(c.text()).toEqual(expect.arrayContaining(['O mundo dobra, e você está no Templo da Fonte.', 'Um pão dormido não é de tomar.']));
    expect(p.inventory.some((i) => i.key === 'school:recall-scroll')).toBe(false);
  });
});

describe('shops, the bank and the inn', () => {
  it('lists, sells and buys back for less', async () => {
    const { c, p } = await hero();
    await run(c, 'lista');
    expect(c.text()).toEqual(['Não há loja aqui.']);
    await run(c, 'sul', 'leste', 'norte');
    c.clear();
    await run(c, 'lista');
    expect(c.text()[0]).toBe('Odran tem à venda · preço em ouro');
    const line = c.last('text')!.lines.find((l) => l.s.includes('escudo de madeira'))!;
    // Each line ends with what the piece would change on this character.
    expect(line.s).toBe('   35  um escudo de madeira  defesa +2');
    expect(line.r!.at(-1)).toEqual({ c: 'good', s: 'defesa +2' });
    expect(line.a).toEqual([{ cmd: 'lista escudo', label: 'Ver' }, { cmd: 'comprar escudo', label: 'Comprar por 35' }]);
    expect(c.text().some((l) => l.includes('elmo de ferro') && l.endsWith('pede nível 3'))).toBe(true);
    c.clear();
    await run(c, 'comprar escudo', 'comprar dragao');
    expect(c.text()).toEqual(["Odran diz: 'São 35 de ouro, e você tem 15.'", "Odran diz: 'Isso eu não tenho, freguês. Peça a LISTA.'"]);
    p.data.gold = 100;
    c.clear();
    await run(c, 'comprar escudo', 'avaliar escudo', 'vender escudo', 'vender pao');
    expect(c.text()).toEqual([
      'Você compra um escudo de madeira por 35 de ouro.',
      "Odran diz: 'Por um escudo de madeira eu pago 14 de ouro.'",
      'Você vende um escudo de madeira por 14 de ouro.',
      "Odran diz: 'Isso não me serve, freguês.'",
    ]);
    expect(p.data.gold).toBe(79);
    expect(c.last('vitals')!.gold).toBe(79);
  });

  it('buys several at once and offers the shop on a tap', async () => {
    const { gateway, game } = makeGame({}, 'school:shop');
    const c = new TestClient(gateway, game);
    await c.create('davi@example.com', 'Davi');
    const p = game.world.findPlayer('Davi')!;
    const vessa = c.last('entities')!.list.find((e) => e.name === 'Vessa')!;
    expect(vessa.actions.map((a) => a.cmd)).toEqual(['lista', 'falar vessa', 'olhar vessa']);
    c.clear();
    await run(c, 'comprar 3 pao');
    expect(c.text()).toEqual(['Você compra 3 × um pão dormido por 9 de ouro.']);
    expect(p.inventory.filter((i) => i.key === 'school:bread')).toHaveLength(4);
    c.clear();
    await run(c, 'inventario');
    expect(c.text()).toContain('  (4) um pão dormido');
  });

  it('keeps gold in the bank', async () => {
    const { c, p } = await hero();
    await run(c, 'depositar 5');
    expect(c.text()).toEqual(['Não há banco aqui.']);
    await run(c, 'sul', 'leste', 'leste', 'norte', 'norte', 'oeste');
    c.clear();
    await run(c, 'depositar 10', 'depositar 10', 'sacar 4', 'sacar tudo', 'sacar 1', 'depositar x', 'saldo');
    expect(c.text()).toEqual([
      'Corvin conta as moedas duas vezes e anota no livro. Depositado: 10. Saldo: 10.',
      'Você tem 5 de ouro na bolsa.',
      'Corvin conta as moedas na sua mão. Sacado: 4. Saldo: 6.',
      'Corvin conta as moedas na sua mão. Sacado: 6. Saldo: 0.',
      'Seu saldo é de 0 de ouro.',
      'Use DEPOSITAR <quantia> ou DEPOSITAR TUDO.',
      'Corvin confere o livro: você tem 0 de ouro guardado e 15 na bolsa.',
    ]);
    expect([p.data.gold, p.data.bank]).toEqual([15, 0]);
  });

  it('rents a room: only who paid goes up, and rest counts double there', async () => {
    const { c, p, game } = await hero();
    await run(c, 'sul', 'oeste', 'oeste');
    c.clear();
    await run(c, 'cima');
    expect(c.text()).toEqual(['Os quartos são de quem pagou. Para pagar o seu, ALUGAR.']);
    c.clear();
    await run(c, 'alugar', 'alugar', 'cima');
    expect(c.text()[0]).toMatch(/^Brenna guarda as 5 moedas/);
    expect(c.text()[1]).toBe("Brenna diz: 'Seu quarto está pago por mais 30 minutos. É só subir.'");
    expect(p.room.id).toBe('valdoren:tavern-rooms');
    expect(p.data.gold).toBe(10);
    p.data.hp = 1;
    for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    const inRoom = p.data.hp - 1;
    await run(c, 'baixo');
    p.data.hp = 1;
    for (let i = 0; i < PULSES.tick; i++) game.loop.step();
    expect(inRoom).toBeGreaterThan(p.data.hp - 1);
    expect(p.data.inn).toBe(28);
  });
});

describe('the shelf of the smith, by steps', () => {
  it('shows each class the pieces of its level, with the next step ahead, and the whole shelf on request', async () => {
    const made = makeGame({}, 'valdoren:forge');
    const c = new TestClient(made.gateway, made.game);
    await c.create('davi@example.com', 'Davi', 'human', 'warrior');
    const p = [...made.game.world.players.values()][0]!;
    const names = async (cmd = 'lista'): Promise<string[]> => {
      c.clear();
      await c.cmd(cmd);
      return c.text().filter((l) => /^ +\d+ {2}/.test(l)).map((l) => l.replace(/^ +\d+ {2}/, '').split('  ')[0]!);
    };
    // A beginner sees the first step: now with a hammer and a spear, and no staff the warrior never learns... a staff is for anyone.
    expect(await names()).toEqual(['uma espada curta', 'uma maça de ferro', 'um martelo de forja', 'uma adaga de aço', 'uma lança de freixo', 'um cajado de carvalho ferrado', 'um gibão de couro', 'um escudo de madeira', 'um elmo de ferro', 'um par de botas de couro']);
    expect(c.text()).toContain('Ficaram de fora 20 peças que não servem para você agora. LISTA TUDO mostra a prateleira inteira.');
    // At level 7 the second step took the place of the first, and the armour of level 8 is in sight.
    p.rec.level = 7;
    const mid = await names();
    expect(mid).toContain('um martelo de guerra');
    expect(mid).toContain('uma cota de malha');
    expect(mid).not.toContain('um martelo de forja');
    expect(mid).not.toContain('um malho de bigorna');
    // At level 12, the third.
    p.rec.level = 12;
    expect(await names()).toEqual(['uma cota de malha', 'um elmo de aço', 'um escudo de ferro', 'umas grevas de couro fervido', 'uns braçais de aço', 'umas luvas de malha', 'umas botas de estrada ferradas', 'uma espada longa de aço', 'uma maça-estrela', 'um malho de bigorna', 'um estilete de aço azulado', 'uma partasana', 'um cajado de ponta de lume']);
    expect(await names('lista tudo')).toHaveLength(30);
    // What is off the list can still be bought by name.
    p.data.gold = 100;
    c.clear();
    await c.cmd('comprar lanca');
    expect(p.inventory.some((i) => i.key === 'valdoren:ash-spear')).toBe(true);
    // A mage is not shown what a mage cannot wield.
    p.rec.cls = 'mage';
    p.rec.level = 6;
    const mage = await names();
    expect(mage).toEqual(expect.arrayContaining(['um punhal de guarda', 'um cajado ferrado', 'uma túnica acolchoada']));
    expect(mage).not.toContain('uma espada larga');
  });

  it('gives every family of weapon a piece to buy at each step', async () => {
    const { game } = makeGame();
    const stock = game.world.shops.get('valdoren:smith')!.stock.map((key) => game.world.objects.get(key)!);
    for (const level of [2, 6, 11]) {
      const families = stock.filter((def) => def.weapon && def.level === level).map((def) => weaponTypeOf(def)).sort();
      expect(families, `level ${level}`).toEqual(['dagger', 'hammer', 'mace', 'spear', 'staff', 'sword']);
    }
  });
});
