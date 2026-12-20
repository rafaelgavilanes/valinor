import { normalize } from '../text/pt';
import { Mob } from '../world/mob';
import { look } from './look';
import type { CommandDef } from './registry';

export const adminCommands: CommandDef[] = [
  {
    name: 'convidar',
    admin: true,
    async run({ game, player: p, rest }) {
      const email = rest.trim().toLowerCase();
      if (!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) return p.line('plain', 'Use CONVIDAR <e-mail>.');
      await game.store.addInvite(email, p.rec.accountId);
      p.line('good', `Convite registrado para ${email}. Agora a pessoa cria a conta na tela de entrada, com esse e-mail.`);
    },
  },
  {
    name: 'redefinir',
    aliases: ['novasenha'],
    admin: true,
    async run({ game, player: p, rest }) {
      const email = rest.trim().toLowerCase();
      if (!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) return p.line('plain', 'Use REDEFINIR <e-mail>. A conta recebe uma senha nova, que aparece só para você.');
      if (!game.resetPassword) return p.line('plain', 'Este servidor não usa senha: qualquer e-mail entra.');
      let password: string | null;
      try {
        password = await game.resetPassword(email);
      } catch (err) {
        console.error('[redefinir]', (err as Error).message);
        return p.line('bad', 'Não deu para trocar a senha agora. Tente de novo em instantes.');
      }
      if (!password) return p.line('plain', `Não há conta com o e-mail ${email}.`);
      p.line('good', `Senha nova de ${email}: ${password}`);
      p.line('plain', 'Passe para a pessoa por fora do jogo. A senha antiga deixou de valer.');
    },
  },
  {
    name: 'avisar',
    admin: true,
    run({ game, player: p, rest }) {
      if (!rest) return p.line('plain', 'Avisar o quê?');
      game.world.toAll('title', `*** Aviso: ${rest} ***`);
    },
  },
  {
    name: 'criar',
    aliases: ['create', 'load'],
    admin: true,
    run({ game, player: p, args }) {
      const [kind = '', ref = ''] = args;
      const key = ref.includes(':') ? ref : `${p.room.areaId}:${ref}`;
      const { world } = game;
      if (ref && 'criatura'.startsWith(kind) && kind) {
        const [areaId, local] = key.split(':') as [string, string];
        const def = game.data.areas.find((a) => a.id === areaId)?.mobs[local];
        if (!def) return p.line('plain', `Não existe a criatura "${key}". Use o id do arquivo de área, como valdoren:gallery-rat.`);
        // Born outside every reset: it stays until somebody kills it or the areas are reloaded.
        const mob = new Mob(key, def, p.room, -1, game.data.tables);
        p.room.mobs.add(mob);
        world.toRoom(p.room, 'mob', `${mob.Name} surge do nada.`);
        world.announceMob(mob, 'enter');
        return;
      }
      if (ref && 'objeto'.startsWith(kind) && kind) {
        const item = world.makeItem(key);
        if (!item) return p.line('plain', `Não existe o objeto "${key}". Use o id do arquivo de área, como valdoren:healing-potion.`);
        p.inventory.push(item);
        p.dirty = true;
        return p.line('item', `${item.Name} aparece nas suas mãos.`);
      }
      p.line('plain', 'Use CRIAR CRIATURA <id> ou CRIAR OBJETO <id>. O id é o do arquivo de área; sem a área na frente, vale a área onde você está.');
    },
  },
  {
    name: 'recarregar',
    aliases: ['reload'],
    admin: true,
    run({ game, player: p }) {
      const result = game.reload();
      if ('problems' in result) {
        p.line('bad', `Os arquivos têm ${result.problems.length} erro(s). Nada mudou no jogo.`);
        for (const problem of result.problems.slice(0, 12)) p.line('plain', `  ${problem.where}: ${problem.message}`);
        if (result.problems.length > 12) p.line('plain', `  e mais ${result.problems.length - 12}. NPM RUN VALIDATE mostra todos.`);
        return;
      }
      game.world.toAll('system', 'O mundo estremece por um instante. As áreas foram recarregadas.', [p]);
      p.line('good', `Áreas recarregadas: ${result.rooms} salas. As criaturas voltaram aos seus lugares.`);
      for (const w of result.warnings.slice(0, 8)) p.line('plain', `  aviso — ${w.where}: ${w.message}`);
      for (const other of game.world.players.values()) look(game, other);
    },
  },
  {
    name: 'desligar',
    aliases: ['shutdown', 'reiniciar'],
    admin: true,
    run({ game, player: p, args }) {
      const word = args[0] ?? '';
      if (['cancelar', 'nao', 'parar'].includes(word)) {
        if (!game.shutdownPending) return p.line('plain', 'Não há desligamento marcado.');
        game.scheduleShutdown(null);
        return game.world.toAll('title', '*** O reinício do servidor foi cancelado. ***');
      }
      if (word !== 'agora' && !/^\d{1,3}$/.test(word)) {
        return p.line('plain', 'Use DESLIGAR <minutos> (de 1 a 60), DESLIGAR AGORA ou DESLIGAR CANCELAR. Todos são avisados, e os personagens são salvos antes.');
      }
      const minutes = word === 'agora' ? 0 : Number(word);
      if (minutes > 60) return p.line('plain', 'No máximo 60 minutos.');
      if (minutes === 0) {
        game.world.toAll('title', '*** O servidor reinicia agora. ***');
        return game.scheduleShutdown(1 / 600);
      }
      game.scheduleShutdown(minutes);
      game.world.toAll('title', `*** O servidor reinicia em ${minutes} minuto${minutes === 1 ? '' : 's'}. Procure um lugar seguro. ***`);
    },
  },
  {
    name: 'ir',
    aliases: ['goto'],
    admin: true,
    run({ game, player: p, args }) {
      const q = args[0] ?? '';
      const { world } = game;
      const room =
        world.rooms.get(q) ??
        world.rooms.get(`${p.room.areaId}:${q}`) ??
        world.findPlayer(q)?.room ??
        [...world.rooms.values()].find((r) => normalize(r.name).includes(q));
      if (!q || !room) return p.line('plain', 'Use IR <sala> (id como valdoren:square, parte do nome, ou o nome de um jogador).');
      if (room === p.room) return p.line('plain', 'Você já está aqui.');
      const from = p.room;
      world.toRoom(from, 'player', `${p.name} some num clarão.`, [p]);
      world.announceEntity(p, 'leave', undefined, from);
      world.place(p, room);
      world.toRoom(room, 'player', `${p.name} surge num clarão.`, [p]);
      world.announceEntity(p, 'enter');
      look(game, p);
      world.sendScene(p);
    },
  },
];
