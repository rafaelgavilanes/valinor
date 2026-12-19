import type { Direction } from '@aurinor/shared';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE } from '../text/pt';
import type { Player } from '../world/player';
import { look } from './look';
import type { CommandDef } from './registry';

export function move(game: Game, p: Player, dir: Direction): void {
  const { world } = game;
  const exit = p.room.exits[dir];
  const dest = exit ? world.rooms.get(exit.to) : undefined;
  if (!dest) {
    p.line('plain', 'Você não pode ir nessa direção.');
    return;
  }
  if (p.data.position !== 'standing') {
    p.line('plain', 'Levante-se primeiro.');
    return;
  }
  const from = p.room;
  world.toRoom(from, 'player', `${p.name} parte ${DIR_TEXT[dir].toward}.`, [p]);
  world.announceEntity(p, 'leave', dir, from);
  world.place(p, dest);
  p.line('echo', `Você segue ${DIR_TEXT[dir].toward}.`);
  world.toRoom(dest, 'player', `${p.name} chega ${DIR_TEXT[OPPOSITE[dir]].from}.`, [p]);
  world.announceEntity(p, 'enter', OPPOSITE[dir]);
  look(game, p);
  world.sendScene(p);
}

// Portuguese first; the English words are there for hands trained on older MUDs.
const DIRS: Array<[Direction, string, string[]]> = [
  ['north', 'norte', ['n', 'north']],
  ['south', 'sul', ['s', 'south']],
  ['east', 'leste', ['l', 'e', 'east']],
  ['west', 'oeste', ['o', 'w', 'west']],
  ['up', 'cima', ['c', 'subir', 'up']],
  ['down', 'baixo', ['b', 'descer', 'down']],
];

export const movementCommands: CommandDef[] = DIRS.map(([dir, name, aliases]) => ({
  name,
  aliases,
  run: ({ game, player }) => move(game, player, dir),
}));
