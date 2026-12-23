import { beforeEach, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@aurinor/shared';
import { clock, makeGame, settle, TestClient } from './helpers';

beforeEach(() => clock.install());

async function twoPlayers() {
  const ctx = makeGame();
  const ana = new TestClient(ctx.gateway, ctx.game);
  const beto = new TestClient(ctx.gateway, ctx.game, '10.0.0.2');
  await ana.create('ana@example.com', 'Ana', 'humana', 'guerreira', 'ela');
  await beto.create('beto@example.com', 'Beto', 'anao', 'clerigo');
  ana.clear();
  beto.clear();
  return { ...ctx, ana, beto };
}

describe('login and character creation', () => {
  it('shows the account menu, creates a character and enters the world', async () => {
    const { game, gateway } = makeGame();
    const c = new TestClient(gateway, game);
    await c.hello('ana@example.com');
    expect(c.last('welcome')).toMatchObject({ game: 'Aurinor', role: 'player' });
    expect(c.last('menu')).toMatchObject({ id: 'account' });
    for (const text of ['novo', 'Ana', 'ela', 'humana', 'guerreira', 'recomendado', 'pronto', 'criar']) await c.cmd(text);
    expect(c.last('room')).toMatchObject({ id: 'valdoren:temple', name: 'Templo da Fonte' });
    expect(c.last('vitals')).toMatchObject({ name: 'Ana', level: 1, hp: 20 });
    expect(c.last('entities')!.list).toEqual([expect.objectContaining({ name: 'Acólito Teodric' }), expect.objectContaining({ name: 'Ana', self: true })]);
    expect(c.text().join('\n')).toContain('Bem-vinda a Aurinor, Ana');
  });

  it('refuses a bad token and an old protocol', async () => {
    const { game, gateway } = makeGame();
    const a = new TestClient(gateway, game);
    await a.send({ t: 'hello', protocol: PROTOCOL_VERSION, token: 'not-a-token' });
    expect(a.last('bye')).toMatchObject({ reason: 'auth' });
    expect(a.closed).toBe(true);
    const b = new TestClient(gateway, game);
    await b.send({ t: 'hello', protocol: 99, token: 'dev:x@example.com' });
    expect(b.last('bye')).toMatchObject({ reason: 'protocol' });
  });

  it('only lets invited e-mails in when signup is closed, and makes admins from the config', async () => {
    const { game, gateway, store } = makeGame({ openSignup: false, adminEmails: ['chefe@example.com'] });
    const stranger = new TestClient(gateway, game);
    await stranger.hello('estranho@example.com');
    expect(stranger.last('bye')).toMatchObject({ reason: 'not-invited' });

    const admin = new TestClient(gateway, game);
    await admin.create('chefe@example.com', 'Chefe');
    expect(admin.last('welcome')).toMatchObject({ role: 'admin' });
    await admin.cmd('convidar Amigo@Example.com');
    expect(await store.isInvited('amigo@example.com')).toBe(true);

    const friend = new TestClient(gateway, game, '10.0.0.3');
    await friend.hello('amigo@example.com');
    expect(friend.last('menu')).toMatchObject({ id: 'account' });
  });

  it('limits the number of characters per account', async () => {
    const { game, gateway } = makeGame();
    const c = new TestClient(gateway, game);
    await c.create('ana@example.com', 'Ana');
    for (const name of ['Bia', 'Davi']) {
      await c.cmd('sair');
      for (const text of ['novo', name, 'ele', 'halfling', 'ladino', 'recomendado', 'pronto', 'criar']) await c.cmd(text);
    }
    await c.cmd('sair');
    const menu = c.last('menu')!;
    expect(menu.options.filter((o) => o.cmd !== 'novo' && o.cmd !== 'apagar').map((o) => o.label)).toEqual(['Ana', 'Bia', 'Davi']);
    expect(menu.options.find((o) => o.cmd === 'novo')!.disabled).toBe(true);
    await c.cmd('novo');
    expect(c.last('menu')!.id).toBe('account');
  });

  it('deletes a character only after its name is written out, and frees the name', async () => {
    const { game, gateway } = makeGame();
    const c = new TestClient(gateway, game);
    await c.create('ana@example.com', 'Ana');
    await c.cmd('sair');
    for (const text of ['novo', 'Bia', 'ela', 'elfa', 'maga', 'recomendado', 'pronto', 'criar', 'sair']) await c.cmd(text);
    const labels = () => c.last('menu')!.options.map((o) => o.label);
    expect(labels()).toEqual(['Ana', 'Bia', 'Apagar personagem', 'Criar personagem']);

    // Which one, then its name. Going back or a wrong name deletes nothing.
    await c.cmd('apagar');
    expect(c.last('menu')).toMatchObject({ id: 'delete-pick', title: 'Apagar personagem' });
    expect(labels()).toEqual(['Ana', 'Bia', 'Voltar']);
    await c.cmd('2');
    expect(c.last('menu')).toMatchObject({ id: 'delete-confirm', title: 'Apagar Bia?', input: { maxLength: 12 } });
    expect(c.last('menu')!.lines).toEqual([
      'Bia, Elfa Maga, nível 1.',
      'Não tem volta: somem o personagem, o que ele carrega e o que guardou no banco e no baú.',
      'Para confirmar, escreva o nome: Bia.',
    ]);
    await c.cmd('Ana');
    expect(c.last('menu')).toMatchObject({ id: 'delete-confirm', error: 'O nome não confere. Nada foi apagado.' });
    await c.cmd('voltar');
    expect(c.last('menu')!.id).toBe('delete-pick');
    await c.cmd('voltar');
    expect(labels()).toEqual(['Ana', 'Bia', 'Apagar personagem', 'Criar personagem']);

    await c.cmd('apagar');
    await c.cmd('bia');
    await c.cmd('bia');
    expect(c.last('menu')!.id).toBe('account');
    expect(labels()).toEqual(['Ana', 'Apagar personagem', 'Criar personagem']);
    expect(await game.store.isNameTaken('Bia')).toBe(false);

    // With one character left there is no list: the question is the name, and Voltar returns to the account.
    await c.cmd('apagar');
    expect(c.last('menu')).toMatchObject({ id: 'delete-confirm', title: 'Apagar Ana?' });
    await c.cmd('voltar');
    expect(c.last('menu')!.id).toBe('account');
  });

  it('deletes only a character of the own account', async () => {
    const { ana, beto, game } = await twoPlayers();
    // Beto, at his menu, cannot name Ana's character.
    await beto.cmd('sair');
    await beto.cmd('apagar');
    await beto.cmd('Ana');
    expect(beto.last('menu')).toMatchObject({ id: 'delete-confirm', title: 'Apagar Beto?', error: 'O nome não confere. Nada foi apagado.' });
    expect(game.world.findPlayer('Ana')).not.toBeNull();
    const anaId = game.world.findPlayer('Ana')!.rec.id;
    expect(await game.store.deleteCharacter(anaId, beto.conn.account!.id)).toBe(false);
    expect(await game.store.loadCharacter(anaId)).not.toBeNull();

  });

  it('never loads a character that belongs to another account', async () => {
    const { ana, beto, game } = await twoPlayers();
    await beto.cmd('sair');
    // Beto's menu lists only his own character; asking for index 2 or for "Ana" gets nothing.
    await beto.cmd('2');
    await beto.cmd('Ana');
    expect(beto.last('menu')!.id).toBe('account');
    expect(game.world.players.size).toBe(1);
    expect(ana.conn.player!.name).toBe('Ana');
  });
});

describe('walking and talking', () => {
  it('moves between rooms and tells both rooms about it', async () => {
    const { ana, beto } = await twoPlayers();
    await ana.cmd('s');
    expect(ana.last('room')).toMatchObject({ id: 'valdoren:square' });
    expect(ana.text()).toContain('Você segue para o sul.');
    expect(beto.text()).toContain('Ana parte para o sul.');
    expect(beto.msgs).toContainEqual(expect.objectContaining({ t: 'entity', op: 'leave', dir: 'south' }));
    beto.clear();
    await beto.cmd('sul');
    expect(ana.text()).toContain('Beto chega do norte.');
    expect(ana.msgs).toContainEqual(expect.objectContaining({ t: 'entity', op: 'enter', dir: 'north' }));
    expect(beto.text()).toContain('Ana está aqui.');
    expect(beto.last('entities')!.list.map((e) => e.name).sort()).toEqual(['Ana', 'Beto']);
  });

  it('refuses a direction without an exit', async () => {
    const { ana } = await twoPlayers();
    await ana.cmd('leste');
    expect(ana.text()).toContain('Você não pode ir nessa direção.');
    expect(ana.last('room')).toBeUndefined();
  });

  it('keeps "dizer" inside the room and sends "conversa" to everyone', async () => {
    const { ana, beto } = await twoPlayers();
    await ana.cmd("'Olá, Beto!");
    expect(ana.text()).toContain("Você exclama: 'Olá, Beto!'");
    expect(beto.text()).toContain("Ana exclama: 'Olá, Beto!'");
    await beto.cmd('s');
    beto.clear();
    await ana.cmd('dizer Cadê você?');
    expect(beto.text()).toEqual([]);
    await ana.cmd('.Estou no templo');
    expect(beto.text()).toContain('[Conversa] Ana: Estou no templo');
    await ana.cmd('gritar Volta!');
    expect(beto.text()).toContain("Ana grita: 'Volta!'");
  });

  it('whispers across rooms and replies to the last whisper', async () => {
    const { ana, beto } = await twoPlayers();
    await beto.cmd('s');
    await ana.cmd('sussurrar bet Tudo bem?');
    expect(beto.text()).toContain("Ana sussurra para você: 'Tudo bem?'");
    await beto.cmd('responder Tudo!');
    expect(ana.text()).toContain("Beto sussurra para você: 'Tudo!'");
  });

  it('treats player text as plain text and strips control characters', async () => {
    const { ana, beto } = await twoPlayers();
    await ana.cmd('dizer <img src=x onerror=alert(1)>\u0007\u202e fim');
    expect(beto.text()).toContain("Ana diz: '<img src=x onerror=alert(1)> fim'");
  });

  it('lists who is online and describes another player', async () => {
    const { ana, beto } = await twoPlayers();
    await ana.cmd('quem');
    expect(ana.text().join('\n')).toMatch(/Humana Guerreira\] Ana \(você\)[\s\S]*Anão Clérigo\] Beto[\s\S]*2 on-line\./);
    await ana.cmd('olhar beto');
    expect(ana.text()).toContain('Beto, Anão Clérigo de nível 1.');
    expect(beto.text()).toContain('Ana olha para você.');
  });

  it('answers unknown commands and explains the known ones', async () => {
    const { ana } = await twoPlayers();
    await ana.cmd('xyzzy');
    expect(ana.text()).toContain('Hã? Digite AJUDA para ver os comandos.');
    await ana.cmd('ajuda sus');
    expect(ana.text().join('\n')).toContain('SUSSURRAR <jogador> <texto>');
    await ana.cmd('ajuda convidar');
    expect(ana.text()).toContain('Não há ajuda sobre isso. Digite AJUDA para ver os temas.');
  });

  it('stores aliases with the character and runs them', async () => {
    const { ana, beto, store } = await twoPlayers();
    await ana.cmd('alias oi dizer Olá, pessoal!');
    await ana.cmd('oi');
    expect(beto.text()).toContain("Ana exclama: 'Olá, pessoal!'");
    await ana.cmd('salvar');
    const saved = await store.loadCharacter(ana.conn.player!.id);
    expect(saved!.data.aliases).toEqual({ oi: 'dizer Olá, pessoal!' });
    await ana.cmd('alias alias sair');
    expect(ana.text()).toContain('Esse nome não pode virar apelido.');
  });
});

describe('connections', () => {
  it('keeps the character in the world when the connection drops and replays on return', async () => {
    const { ana, beto, game, gateway } = await twoPlayers();
    await ana.cmd('s');
    ana.drop();
    game.loop.step();
    expect(game.world.players.size).toBe(2);
    await beto.cmd('s');
    expect(beto.text()).toContain('Ana está aqui. (sem conexão)');
    await beto.cmd('dizer Ana, acorda!');

    const back = new TestClient(gateway, game);
    await back.hello('ana@example.com');
    const replay = back.msgs.find((m) => m.t === 'text' && m.replay);
    expect(replay).toBeDefined();
    expect(back.text()).toContain("Beto exclama: 'Ana, acorda!'");
    expect(back.last('room')).toMatchObject({ id: 'valdoren:square' });
    expect(beto.text()).toContain('Ana recuperou a conexão.');
    await back.cmd('dizer Voltei');
    expect(beto.text()).toContain("Ana diz: 'Voltei'");
  });

  it('removes and saves a character whose player does not come back', async () => {
    const { ana, beto, game, store } = await twoPlayers();
    await ana.cmd('s');
    const id = ana.conn.player!.id;
    ana.drop();
    clock.advance(179_000);
    game.loop.step();
    expect(game.world.players.has(id)).toBe(true);
    clock.advance(2_000);
    game.loop.step();
    await settle();
    expect(game.world.players.has(id)).toBe(false);
    expect((await store.loadCharacter(id))!.data.roomId).toBe('valdoren:square');
    expect(beto.text()).toContain('[Ana saiu de Aurinor.]');
  });

  it('hands the character to a second device and closes the first', async () => {
    const { ana, game, gateway } = await twoPlayers();
    const phone = new TestClient(gateway, game, '10.0.0.9');
    await phone.hello('ana@example.com');
    expect(ana.last('bye')).toMatchObject({ reason: 'replaced' });
    expect(ana.closed).toBe(true);
    expect(game.world.players.size).toBe(2);
    await phone.cmd('s');
    expect(phone.last('room')).toMatchObject({ id: 'valdoren:square' });
    expect(game.world.players.get(phone.conn.player!.id)!.linkDeadAt).toBeNull();
  });

  it('saves on "sair" and comes back where the character was', async () => {
    const { ana, game } = await twoPlayers();
    await ana.cmd('s');
    await ana.cmd('o');
    await ana.cmd('o');
    await ana.cmd('sair');
    expect(ana.last('menu')).toMatchObject({ id: 'account' });
    expect(game.world.players.size).toBe(1);
    await ana.cmd('1');
    expect(ana.last('room')).toMatchObject({ id: 'valdoren:tavern' });
  });

  it('closes on malformed frames', async () => {
    const { game, gateway } = makeGame();
    for (const frame of ['not json', '{"t":"cmd"}', '{"t":"teleport","to":"x"}', '[]', '{"t":"cmd","text":42}']) {
      const c = new TestClient(gateway, game);
      c.raw(frame);
      expect(c.last('bye'), frame).toMatchObject({ reason: 'protocol' });
      expect(c.closed).toBe(true);
    }
  });

  it('refuses commands before the hello', async () => {
    const { game, gateway } = makeGame();
    const c = new TestClient(gateway, game);
    await c.cmd('olhar');
    expect(c.last('bye')).toMatchObject({ reason: 'protocol' });
  });

  it('slows down a client that floods, then disconnects it', async () => {
    const { ana, game } = await twoPlayers();
    clock.advance(5_000);
    for (let i = 0; i < 30; i++) ana.raw(JSON.stringify({ t: 'cmd', text: 'olhar' }));
    expect(ana.text()).toContain('Calma! Você está mandando comandos rápido demais.');
    expect(ana.conn.player!.queue.length).toBeLessThanOrEqual(12);
    expect(ana.closed).toBe(false);
    for (let i = 0; i < 80; i++) ana.raw(JSON.stringify({ t: 'cmd', text: 'olhar' }));
    expect(ana.last('bye')).toMatchObject({ reason: 'flood' });
    expect(ana.closed).toBe(true);
    game.loop.step();
  });

  it('survives a command that throws', async () => {
    const { ana, game } = await twoPlayers();
    game.commands.add({
      name: 'explodir',
      run() {
        throw new Error('boom');
      },
    });
    await ana.cmd('explodir');
    expect(ana.text()).toContain('Algo deu errado com esse comando. O erro foi registrado.');
    await ana.cmd('olhar');
    expect(ana.text()).toContain('Templo da Fonte');
  });
});
