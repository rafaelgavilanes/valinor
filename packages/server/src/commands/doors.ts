import { DIRECTIONS, type Direction } from '@aurinor/shared';
import { parseDirection } from '../engine/skills';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE } from '../text/pt';
import type { Player } from '../world/player';
import type { Exit } from '../world/world';
import type { CommandDef } from './registry';

/** The door the player means: a direction, or the only door of the room. */
function whichDoor(p: Player, args: string[], verb: string): { dir: Direction; exit: Exit } | null {
  const doors = DIRECTIONS.filter((d) => p.room.exits[d]?.door);
  const word = args.find((a) => a !== 'porta' && a !== 'portao' && a !== 'alcapao');
  const dir = word ? parseDirection(word) : doors.length === 1 ? doors[0]! : null;
  if (!dir) {
    p.line('plain', doors.length ? `${verb} qual porta? Exemplo: ${verb.toUpperCase()} ${DIR_TEXT[doors[0]!].name.toUpperCase()}.` : 'Não há porta nenhuma aqui.');
    return null;
  }
  const exit = p.room.exits[dir];
  if (!exit?.door) {
    p.line('plain', 'Não há porta nessa direção.');
    return null;
  }
  return { dir, exit };
}

/** Tells both sides of the wall what happened to the door. */
function tellDoor(game: Game, p: Player, dir: Direction, exit: Exit, here: string, there: string): void {
  game.world.toRoom(p.room, 'plain', here, [p]);
  const other = game.world.rooms.get(exit.to);
  if (other && other !== p.room && other.exits[OPPOSITE[dir]]?.door) game.world.toRoom(other, 'plain', there);
}

function hasKey(p: Player, exit: Exit): boolean {
  return exit.key !== undefined && (p.inventory.some((i) => i.key === exit.key) || p.equipment.hold?.key === exit.key);
}

function standing(p: Player): boolean {
  if (p.data.position === 'standing' || p.data.position === 'fighting') return true;
  p.line('plain', 'Levante-se primeiro.');
  return false;
}

export const doorCommands: CommandDef[] = [
  {
    name: 'abrir',
    aliases: ['abre', 'open'],
    run({ game, player: p, args }) {
      if (!standing(p)) return;
      const door = whichDoor(p, args, 'Abrir');
      if (!door) return;
      const { dir, exit } = door;
      if (!exit.closed) return p.line('plain', 'Já está aberta.');
      if (exit.locked) {
        if (!hasKey(p, exit)) return p.line('plain', 'Está trancada, e você não tem a chave.');
        // Whoever carries the key does not need two commands.
        p.line('plain', 'Você gira a chave na fechadura.');
      }
      game.world.setDoor(p.room, dir, false, false);
      p.line('plain', `Você abre a porta ${DIR_TEXT[dir].from}.`);
      tellDoor(game, p, dir, exit, `${p.name} abre a porta ${DIR_TEXT[dir].from}.`, `A porta ${DIR_TEXT[OPPOSITE[dir]].from} se abre.`);
    },
  },
  {
    name: 'fechar',
    aliases: ['fecha', 'close'],
    run({ game, player: p, args }) {
      if (!standing(p)) return;
      const door = whichDoor(p, args, 'Fechar');
      if (!door) return;
      const { dir, exit } = door;
      if (exit.closed) return p.line('plain', 'Já está fechada.');
      game.world.setDoor(p.room, dir, true, false);
      p.line('plain', `Você fecha a porta ${DIR_TEXT[dir].from}.`);
      tellDoor(game, p, dir, exit, `${p.name} fecha a porta ${DIR_TEXT[dir].from}.`, `A porta ${DIR_TEXT[OPPOSITE[dir]].from} se fecha.`);
    },
  },
  {
    name: 'trancar',
    aliases: ['tranca', 'lock'],
    run({ game, player: p, args }) {
      if (!standing(p)) return;
      const door = whichDoor(p, args, 'Trancar');
      if (!door) return;
      const { dir, exit } = door;
      if (exit.locked) return p.line('plain', 'Já está trancada.');
      if (!exit.key) return p.line('plain', 'Essa porta não tem fechadura.');
      if (!hasKey(p, exit)) return p.line('plain', 'Você não tem a chave dessa porta.');
      game.world.setDoor(p.room, dir, true, true);
      p.line('plain', `Você ${exit.closed ? '' : 'fecha e '}tranca a porta ${DIR_TEXT[dir].from}.`);
      tellDoor(game, p, dir, exit, `${p.name} tranca a porta ${DIR_TEXT[dir].from}.`, `Uma chave gira na porta ${DIR_TEXT[OPPOSITE[dir]].from}.`);
    },
  },
  {
    name: 'destrancar',
    aliases: ['destranca', 'unlock'],
    run({ game, player: p, args }) {
      if (!standing(p)) return;
      const door = whichDoor(p, args, 'Destrancar');
      if (!door) return;
      const { dir, exit } = door;
      if (!exit.locked) return p.line('plain', exit.closed ? 'Não está trancada. Basta ABRIR.' : 'A porta está aberta.');
      if (!hasKey(p, exit)) return p.line('plain', 'Você não tem a chave dessa porta.');
      game.world.setDoor(p.room, dir, true, false);
      p.line('plain', `Você destranca a porta ${DIR_TEXT[dir].from}.`);
      tellDoor(game, p, dir, exit, `${p.name} destranca a porta ${DIR_TEXT[dir].from}.`, `Uma chave gira na porta ${DIR_TEXT[OPPOSITE[dir]].from}.`);
    },
  },
];
