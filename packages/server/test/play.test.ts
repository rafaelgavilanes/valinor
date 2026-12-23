import { beforeEach, describe, expect, it } from 'vitest';
import { defenseOf, rollDamage } from '../src/engine/combat';
import { autoTip } from '../src/engine/advice';
import { improve } from '../src/engine/skills';
import { xpToNext } from '../src/engine/rules';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

async function start(room = 'oldwood:fork-trail', cls = 'warrior') {
  const made = makeGame({}, room);
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', 'human', cls);
  const p = [...made.game.world.players.values()][0]!;
  const say = async (cmd: string): Promise<string[]> => {
    c.clear();
    await c.cmd(cmd);
    return c.text();
  };
  const go = (id: string): void => made.game.world.place(p, made.game.world.rooms.get(id)!);
  return { ...made, c, p, say, go };
}

describe('fighting styles', () => {
  it('lists the three styles and marks the one in use', async () => {
    const { say } = await start();
    expect(await say('estilo')).toEqual([
      'Estilo de luta',
      '  defensivo  defesa +3, dano −20%',
      '▸ padrão     sem vantagem para nenhum lado',
      '  agressivo  defesa −3, dano +20%',
      'ESTILO AGRESSIVO troca, e vale no meio da luta.',
    ]);
  });

  it('trades defence for damage, and back', async () => {
    const { game, p, say } = await start();
    game.rng = () => 0.5;
    const defence = defenseOf(game, p);
    const damage = rollDamage(game, p);
    expect(await say('estilo agressivo')).toEqual(['Você passa a lutar no estilo agressivo: defesa −3, dano +20%.']);
    expect(defenseOf(game, p)).toBe(defence - 3);
    expect(rollDamage(game, p)).toBe(Math.round(damage * 1.2));
    await say('estilo def');
    expect(defenseOf(game, p)).toBe(defence + 3);
    expect(rollDamage(game, p)).toBe(Math.max(1, Math.round(damage * 0.8)));
    expect(await say('estilo padrao')).toEqual(['Você passa a lutar no estilo padrão: sem vantagem para nenhum lado.']);
    expect(p.data.style).toBeUndefined();
    expect(await say('estilo padrao')).toEqual(['Você já luta no estilo padrão.']);
    expect(await say('estilo torto')).toEqual(['Que estilo? DEFENSIVO, PADRÃO ou AGRESSIVO.']);
  });
});

describe('regions, dice and the way of speaking', () => {
  it('lists the regions by level, with the way from where the character stands', async () => {
    const { say } = await start();
    expect(await say('areas')).toEqual([
      'Regiões de Aurinor',
      '  Pátio dos Aprendizes  níveis 1 a 2',
      '      a 7 salas: norte, norte, norte, norte…',
      '  Bosque Velho          níveis 1 a 5',
      '      você está aqui',
      '  Valdoren              todos os níveis',
      '      a 3 salas: norte, norte, norte',
      '  Brejo da Garoa        níveis 5 a 10',
      '      a 8 salas: norte, norte, norte, norte…',
      '  Furnas de Grukk       níveis 10 a 15',
      '      a 7 salas: sul, sul, sul, sul…',
      'Em verde, as do seu nível. O caminho é contado de onde você está.',
    ]);
  });

  it('rolls a die in front of everybody', async () => {
    const { game, gateway, say } = await start('valdoren:square');
    const other = new TestClient(gateway, game);
    await other.create('bia@example.com', 'Bia', 'human', 'mage');
    game.rng = () => 0.5;
    other.clear();
    expect(await say('rolar')).toEqual(['Você rola um dado de 6 lados: 4.']);
    expect(other.text()).toEqual(['Davi rola um dado de 6 lados: 4.']);
    expect(await say('rolar 20')).toEqual(['Você rola um dado de 20 lados: 11.']);
    expect(await say('rolar 1000')).toEqual(['Rolar um dado de quantos lados? De 2 a 100: ROLAR 20. Sem número, são 6.']);
  });

  it('asks, exclaims or says, by the end of the sentence', async () => {
    const { say } = await start();
    expect(await say('dizer Alguém viu o lobo?')).toEqual(["Você pergunta: 'Alguém viu o lobo?'"]);
    expect(await say('dizer Cuidado!')).toEqual(["Você exclama: 'Cuidado!'"]);
    expect(await say('dizer Vou para o norte.')).toEqual(["Você diz: 'Vou para o norte.'"]);
  });
});

describe('fleeing, damage in numbers and mastery', () => {
  it('shows the damage of each blow to whoever asked for numbers', async () => {
    const { game, p, say } = await start();
    game.rng = () => 0.5;
    await say('empunhar espada');
    const mob = [...p.room.mobs][0] ?? [...game.world.rooms.get('oldwood:fork-trail')!.mobs][0];
    expect(await say('config dano')).toEqual(['Dano em números: ligado. Cada golpe mostra entre colchetes quanto tirou.']);
    if (!mob) return;
    const lines = await say(`matar ${mob.handle}`);
    expect(lines.some((l) => /^Você .* \[\d+\]$/.test(l))).toBe(true);
  });

  it('pays experience for mastering a skill', async () => {
    const { game, p, c } = await start();
    const id = Object.keys(p.data.skills)[0]!;
    p.data.skills[id] = 99;
    game.rng = () => 0;
    c.clear();
    const before = p.data.xp;
    improve(game, p, id, game.data.skills[id]!);
    await c.cmd('hora');
    const prize = Math.floor(xpToNext(game.data.tables, 1) * 0.1);
    expect(p.data.skills[id]).toBe(100);
    expect(c.text().slice(0, 2)).toEqual([`Você domina ${game.data.skills[id]!.name} por completo!`, `Você ganha ${prize} pontos de experiência.`]);
    expect(p.data.xp).toBe(before + prize);
  });
});

describe('advice', () => {
  it('tells the one thing most worth doing, and changes with the state of the character', async () => {
    const { p, say, go } = await start('school:entrance');
    expect(await say('dica')).toEqual(['Dica: Você está de mãos vazias. EMPUNHAR ESPADA põe a arma na mão.']);
    await say('empunhar espada');
    p.data.hunger = 0;
    expect(await say('dica')).toEqual(['Dica: Você está com fome. COMER PAO resolve.']);
    p.data.hunger = 40;
    p.data.hp = 1;
    expect((await say('dica'))[0]).toMatch(/^Dica: Você está ferido\. DESCANSAR ou DORMIR/);
    p.data.hp = p.maxHp;
    p.data.attrPoints = 1;
    expect(await say('dica')).toEqual(['Dica: Você tem ponto de atributo para gastar. MELHORAR mostra onde.']);
    delete p.data.attrPoints;
    const tip = (await say('dica'))[0]!;
    expect(tip).toMatch(/^Dica: (Você tem \d+ práticas?|.* tem uma missão para você|Missão ")/);
    go('valdoren:square');
    expect((await say('dica'))[0]).toMatch(/^Dica: /);
  });

  it('speaks up by itself to a newcomer who stands idle, once for each piece of advice', async () => {
    const { game, p, c, say } = await start('school:entrance');
    c.clear();
    autoTip(game, p);
    expect(c.text()).toEqual([]);
    p.lastInputAt = Date.now() - 100_000;
    autoTip(game, p);
    autoTip(game, p);
    expect((await say('hora')).slice(0, 2)).toEqual(['Dica: Você está de mãos vazias. EMPUNHAR ESPADA põe a arma na mão.', '(DICA pede outra quando quiser. CONFIG DICAS desliga as automáticas.)']);
    expect((await say('config dicas'))[0]).toBe('Dicas: desligado. O jogo não sugere mais nada sozinho. DICA continua valendo.');
    p.lastTip = '';
    p.lastInputAt = Date.now() - 100_000;
    autoTip(game, p);
    expect(p.lastTip).toBe('');
  });
});

describe('the chest at the bank', () => {
  it('keeps objects, hands them back and survives death', async () => {
    const { game, p, say } = await start('valdoren:bank');
    const { die } = await import('../src/engine/combat');
    const carried = p.inventory.length;
    expect(await say('bau')).toEqual(['Seu baú no banco · 0 de 20', '  Vazio.', 'GUARDAR <objeto> põe no baú, SACAR <objeto> tira. O que está nele não se perde na morte.']);
    const banker = [...p.room.mobs].find((m) => m.has('banker'))!;
    expect(await say('guardar espada')).toEqual([`${banker.Name} tranca uma espada de treino no seu baú. (1 de 20)`]);
    expect(p.inventory).toHaveLength(carried - 1);
    expect(p.data.vault).toEqual([{ key: 'school:training-sword' }]);
    expect(await say('bau')).toEqual(['Seu baú no banco · 1 de 20', '  uma espada de treino', 'GUARDAR <objeto> põe no baú, SACAR <objeto> tira. O que está nele não se perde na morte.']);
    expect((await say('saldo')).at(-1)).toBe('No seu baú há 1 objeto. BAU mostra.');
    die(game, p, null);
    game.world.place(p, game.world.rooms.get('valdoren:bank')!);
    expect(p.inventory).toEqual([]);
    await say('hora');
    expect(await say('sacar espada')).toEqual([`${banker.Name} destranca o seu baú e lhe entrega uma espada de treino.`]);
    expect(p.inventory.map((i) => i.key)).toEqual(['school:training-sword']);
    expect(p.data.vault).toEqual([]);
    expect(await say('sacar escudo')).toEqual(['Use SACAR <quantia> ou SACAR TUDO. O seu baú está vazio.']);
  });

  it('is only opened at the bank, and has a size', async () => {
    const { game, p, say, go } = await start('valdoren:square');
    expect(await say('guardar espada')).toEqual(['Use COLOCAR <objeto> <recipiente>. Exemplo: COLOCAR PAO MOCHILA. No banco, GUARDAR <objeto> põe no seu baú.']);
    expect((await say('bau')).at(-1)).toBe('Para mexer nele, só no banco.');
    go('valdoren:bank');
    p.data.vault = Array.from({ length: game.data.tables.vault.slots }, () => ({ key: 'school:torch' }));
    expect((await say('guardar espada'))[0]).toMatch(/Seu baú está cheio: são 20 objetos/);
  });
});

describe('the riddle of the smuggler', () => {
  it('is walked from the scratched strip to the boots: a hidden way, an inscription and a hole in the right ground', async () => {
    const { game, p, say, go } = await start('oldwood:woodcutter-hut');
    game.rng = () => 0;
    p.rec.level = 4;
    p.data.skills.digging = 100;
    for (const q of ['oldwood:fangs-and-hides']) p.data.quests[q] = { step: 0, n: 0, done: true };
    expect(await say('falar edrun')).toContain('Missão oferecida: A Herança do Mão-Leve. Para aceitar: ACEITAR.');
    expect(await say('aceitar')).toContain('Você recebe uma tira de couro riscada.');
    expect((await say('olhar tira'))[0]).toContain('quem dá as costas ao sol que se deita / entra na minha casa sem bater.');

    // The way behind the willow is in no list until it is walked.
    go('oldwood:brook');
    expect((await say('saidas'))[0]).toBe('[ Saídas: sul, oeste ]');
    expect(await say('olhar leste')).toEqual(['Não há saída nessa direção.']);
    expect((await say('espiar')).some((l) => l.includes('leste'))).toBe(false);
    const found = await say('leste');
    expect(p.room.id).toBe('oldwood:smuggler-grotto');
    expect(found).toContain('Você achou uma passagem escondida! Daqui em diante ela aparece entre as saídas.');
    expect(found).toContain('Então era aqui. Uma gruta seca, um catre, caixotes vazios. E alguma coisa riscada na parede.');
    expect((await say('olhar inscricao'))[0]).toContain('aos pés da pedra que perdeu o seu deus');
    await say('oeste');
    expect((await say('saidas'))[0]).toBe('[ Saídas: sul, leste, oeste ]');

    // The box is in the ground of the fallen chapel, for whoever is on the quest.
    go('oldwood:ruined-shrine');
    for (const m of [...p.room.mobs]) p.room.mobs.delete(m);
    const dug = await say('cavar');
    expect(dug).toContain('Suas mãos batem em alguma coisa. Você desenterra uma caixa de ferro sem fechadura!');
    expect(p.inventory.some((i) => i.key === 'oldwood:smuggler-strongbox')).toBe(true);
    p.wait = 0;
    p.cooldowns.clear();
    p.data.move = p.maxMove;
    expect(await say('cavar')).toContain('Você abre um bom buraco e não acha nada. Não há nada enterrado aqui.');

    go('oldwood:woodcutter-hut');
    p.wait = 0;
    const end = await say('falar edrun');
    expect(end).toContain('Missão cumprida: A Herança do Mão-Leve!');
    expect(end).toContain('Você recebe as botas de Tasso Mão-Leve.');
    expect(p.data.quests['oldwood:smugglers-legacy']).toMatchObject({ done: true });
  });

  it('keeps the hidden way out of the advice, and something under the floor of the grotto for the curious', async () => {
    const { game, p, say, go } = await start('oldwood:brook');
    const { routeTo } = await import('../src/engine/paths');
    expect(routeTo(game, p.room, (r) => r.id === 'oldwood:smuggler-grotto')).toBeNull();
    game.rng = () => 0;
    p.rec.level = 3;
    p.data.skills.digging = 100;
    go('oldwood:smuggler-grotto');
    expect(await say('cavar')).toContain('Suas mãos batem em alguma coisa. Você desenterra uma bolsinha de couro apodrecido!');
  });
});
