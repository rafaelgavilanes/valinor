import { beforeEach, describe, expect, it } from 'vitest';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

async function start(room = 'oldwood:fork-trail') {
  const made = makeGame({}, room);
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', 'human', 'warrior');
  const p = [...made.game.world.players.values()][0]!;
  const say = async (cmd: string): Promise<string[]> => {
    c.clear();
    await c.cmd(cmd);
    return c.text();
  };
  return { ...made, c, p, say };
}

describe('settings and the small commands around them', () => {
  it('lists the settings with their standard, and turns each on and off', async () => {
    const { p, say } = await start();
    expect(await say('config')).toEqual([
      'Seus ajustes',
      '  Ouro automático   ligado     CONFIG OURO',
      '  Saque automático  ligado     CONFIG SAQUE',
      '  Descrição breve   desligado  CONFIG BREVE',
      '  Dano em números   desligado  CONFIG DANO',
      '  Dicas             ligado     CONFIG DICAS',
      'CONFIG <nome> liga e desliga. Toque numa linha para trocar.',
    ]);
    expect(await say('config breve')).toEqual(['Descrição breve: ligado. Ao andar, você vê só o nome da sala, as saídas e quem está nela. OLHAR mostra o texto inteiro.']);
    expect(await say('config saque desligar')).toEqual(['Saque automático: desligado. O que a criatura carregava fica no corpo: PEGAR TUDO CORPO.']);
    expect(p.data.config).toEqual({ brief: true, loot: false });
    expect(await say('config nada')).toEqual(['Não conheço esse ajuste. São estes: OURO, SAQUE, BREVE, DANO, DICAS.']);
  });

  it('leaves the description of the room out of a step in brief mode, and OLHAR still shows it', async () => {
    const { say } = await start();
    const full = await say('norte');
    expect(full.slice(0, 2)).toEqual(['Você segue para o norte.', 'Orla do Bosque']);
    expect(full[2]).toMatch(/^.{80,}/);
    await say('config breve');
    const brief = await say('sul');
    expect(brief.slice(0, 3)).toEqual(['Você segue para o sul.', 'Trilha da Forquilha', '[ Saídas: norte, sul, leste, oeste ]']);
    expect((await say('olhar'))[1]).toMatch(/^A trilha chega a um PINHEIRO/);
  });

  it('says where the character is and who is around, and peeks into the rooms next door', async () => {
    const { game, gateway, say } = await start();
    expect(await say('onde')).toEqual(['Bosque Velho · para os níveis 1 a 5', '  Você            Trilha da Forquilha', 'Nenhum outro aventureiro por aqui. QUEM mostra quem está no jogo.']);
    const other = new TestClient(gateway, game);
    await other.create('ana@example.com', 'Ana', 'elf', 'mage');
    await other.cmd('norte');
    expect(await say('onde')).toEqual(['Bosque Velho · para os níveis 1 a 5', '  Você            Trilha da Forquilha', '  Ana             Orla do Bosque']);
    const seen = await say('espiar');
    expect(seen[0]).toBe('Você espia em volta');
    expect(seen.find((l) => l.startsWith('  norte'))).toMatch(/^ {2}norte {3}Orla do Bosque: .*Ana$/);
    expect(seen).toHaveLength(5);
  });

  it('tells the time and when the creatures of the region come back', async () => {
    const { say } = await start();
    const lines = await say('hora');
    expect(lines[0]).toMatch(/^São \d\d:\d\d, hora de Brasília\.$/);
    expect(lines[1]).toBe('Davi já jogou 0 min ao todo.');
    expect(lines[2]).toMatch(/^Bosque Velho se refaz em uns \d+ minutos: as criaturas voltam\.$/);
  });

  it('puts a title beside the name in QUEM and a description on a look', async () => {
    const { game, gateway, say } = await start();
    expect(await say('titulo o Caça-Ratos')).toEqual(['Pronto. Em QUEM você aparece como: Davi o Caça-Ratos']);
    expect((await say('quem'))[1]).toBe('  [ 1 Humano Guerreiro] Davi o Caça-Ratos (você)');
    expect(await say(`titulo ${'x'.repeat(41)}`)).toEqual(['O título cabe em 40 letras. Esse tem 41.']);
    await say('descricao Alto, de barba ruiva e um dente de ouro.');
    const other = new TestClient(gateway, game);
    await other.create('ana@example.com', 'Ana', 'elf', 'mage');
    other.clear();
    await other.cmd('olhar davi');
    expect(other.text().slice(0, 2)).toEqual(['Davi, Humano Guerreiro de nível 1.', 'Alto, de barba ruiva e um dente de ouro.']);
    expect(await say('titulo nenhum')).toEqual(['Título apagado.']);
    expect(await say('quem')).toContain('  [ 1 Humano Guerreiro] Davi (você)');
  });

  it('sends the last command again with REPETIR or !', async () => {
    const { say } = await start();
    expect(await say('repetir')).toEqual(['Você ainda não deu nenhum comando para repetir.']);
    expect(await say('hora')).toHaveLength(3);
    const again = await say('!');
    expect(again[0]).toBe('> hora');
    expect(again).toHaveLength(4);
    // Repeating does not become the command to repeat.
    expect((await say('repetir'))[0]).toBe('> hora');
  });
});
