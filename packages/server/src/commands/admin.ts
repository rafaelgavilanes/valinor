import { normalize } from '../text/pt';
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
      p.line('good', `Convite registrado para ${email}. Agora é só a pessoa entrar com esse e-mail.`);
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
