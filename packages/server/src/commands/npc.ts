import type { CommandDef } from './registry';

export const npcCommands: CommandDef[] = [
  {
    name: 'falar',
    aliases: ['conversar', 'talk'],
    run({ game, player: p, args }) {
      const talkers = [...p.room.mobs].filter((m) => m.def.talk.length);
      // With nobody named, the only one who has something to say answers.
      const mob = args.length ? game.world.findMob(p.room, args) : talkers.length === 1 ? talkers[0]! : null;
      if (!mob) {
        if (args.length && game.world.findPlayer(args[0]!, p.room.players)) {
          return p.line('plain', "Com outro jogador, use DIZER <texto> ou comece a linha com '.");
        }
        return p.line('plain', args.length ? 'Não há ninguém assim para conversar aqui.' : 'Falar com quem? Use FALAR <nome>.');
      }
      const lines = mob.def.talk;
      if (!lines.length) return p.line('plain', `${mob.Name} não tem nada a dizer.`);
      const index = p.talked.get(mob.key) ?? 0;
      p.talked.set(mob.key, (index + 1) % lines.length);
      p.line('npc', `${mob.Name} diz: '${lines[index]!.replace(/\s+/g, ' ').trim()}'`);
      if (lines.length > 1 && index < lines.length - 1) p.line('system', `(FALAR ${mob.handle.toUpperCase()} de novo para ouvir o resto.)`);
      game.world.toRoom(p.room, 'plain', `${p.name} conversa com ${mob.name}.`, [p]);
    },
  },
];
