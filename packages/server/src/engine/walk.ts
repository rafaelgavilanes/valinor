import type { Direction } from '@aurinor/shared';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE } from '../text/pt';
import type { Mob } from '../world/mob';

/** A creature takes a step. The words are the verbs of leaving and of arriving: "parte", "chega". */
export function walkMob(game: Game, mob: Mob, dir: Direction, leaves = 'parte', arrives = 'chega'): void {
  const { world } = game;
  const from = mob.room;
  const dest = world.rooms.get(from.exits[dir]!.to)!;
  world.toRoom(from, 'mob', `${mob.Name} ${leaves} ${DIR_TEXT[dir].toward}.`);
  world.announceMob(mob, 'leave', dir, from);
  from.mobs.delete(mob);
  dest.mobs.add(mob);
  mob.room = dest;
  world.toRoom(dest, 'mob', `${mob.Name} ${arrives} ${DIR_TEXT[OPPOSITE[dir]].from}.`);
  world.announceMob(mob, 'enter', OPPOSITE[dir]);
}

/** Whether a creature may go through this exit: inside its area, no shut door, and never where nobody fights. */
export function mayWalk(game: Game, mob: Mob, dir: Direction): boolean {
  const exit = mob.room.exits[dir];
  const dest = exit && !exit.closed && !exit.hidden ? game.world.rooms.get(exit.to) : undefined;
  return !!dest && dest.areaId === mob.areaId && !dest.def.safe && !dest.def.inn;
}
