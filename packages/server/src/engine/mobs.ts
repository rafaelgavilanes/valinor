import { DIRECTIONS } from '@aurinor/shared';
import type { Game } from '../game';
import { DIR_TEXT, OPPOSITE } from '../text/pt';
import { hasFlag } from '../world/affects';
import { startFight } from './combat';
import { between, chance } from './rules';

/** Every round: creatures that attack on sight pick somebody. Half the time they hesitate, which gives a walker a chance to pass. */
export function aggression(game: Game): void {
  const { world } = game;
  for (const room of world.rooms.values()) {
    if (!room.players.size || room.def.safe) continue;
    for (const mob of [...room.mobs]) {
      if (mob.fighting || mob.hp <= 0 || mob.asleep || !mob.has('aggressive') || !chance(game.rng, 50)) continue;
      // Whoever hides is not there to be attacked; whoever treads lightly is noticed one time in four.
      const prey = [...room.players].filter((p) => p.hp > 0 && !hasFlag(p, 'hidden') && !(hasFlag(p, 'sneak') && chance(game.rng, 75)));
      if (!prey.length) continue;
      const victim = prey[between(game.rng, 0, prey.length - 1)]!;
      victim.line('bad', `${mob.Name} avança sobre você!`);
      world.toRoom(room, 'mob', `${mob.Name} avança sobre ${victim.name}!`, [victim]);
      startFight(game, mob, victim);
    }
  }
}

/** Every few seconds: creatures that wander take a step, inside their area and away from where nobody fights. */
export function wander(game: Game): void {
  const { world } = game;
  for (const from of [...world.rooms.values()]) {
    for (const mob of [...from.mobs]) {
      if (mob.fighting || mob.asleep || !mob.has('wander') || mob.has('sentinel') || !chance(game.rng, 20)) continue;
      const options = DIRECTIONS.filter((dir) => {
        const exit = from.exits[dir];
        const dest = exit && !exit.closed && !exit.hidden ? world.rooms.get(exit.to) : undefined;
        return dest && dest.areaId === mob.areaId && !dest.def.safe && !dest.def.inn;
      });
      if (!options.length) continue;
      const dir = options[between(game.rng, 0, options.length - 1)]!;
      const dest = world.rooms.get(from.exits[dir]!.to)!;
      world.toRoom(from, 'mob', `${mob.Name} parte ${DIR_TEXT[dir].toward}.`);
      world.announceMob(mob, 'leave', dir, from);
      from.mobs.delete(mob);
      dest.mobs.add(mob);
      mob.room = dest;
      world.toRoom(dest, 'mob', `${mob.Name} chega ${DIR_TEXT[OPPOSITE[dir]].from}.`);
      world.announceMob(mob, 'enter', OPPOSITE[dir]);
    }
  }
}
