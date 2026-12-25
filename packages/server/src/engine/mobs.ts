import { DIRECTIONS, type Direction } from '@aurinor/shared';
import type { Game } from '../game';
import { hasFlag } from '../world/affects';
import type { Mob } from '../world/mob';
import type { Room } from '../world/world';
import { startFight } from './combat';
import { between, chance } from './rules';
import { mayWalk, walkMob } from './walk';

/** Every round: creatures that attack on sight pick somebody. Half the time they hesitate, which gives a walker a chance to pass. */
export function aggression(game: Game): void {
  const { world } = game;
  for (const room of world.rooms.values()) {
    if (!room.players.size || room.def.safe) continue;
    for (const mob of [...room.mobs]) {
      if (mob.fighting || mob.hp <= 0 || mob.asleep || !mob.has('aggressive') || !chance(game.rng, 50)) continue;
      // Whoever hides is not there to be attacked; whoever treads lightly is noticed one time in four. The fallen are left alone.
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
  for (const from of [...game.world.rooms.values()]) {
    for (const mob of [...from.mobs]) {
      if (mob.fighting || mob.asleep || mob.hunting || !mob.has('wander') || mob.has('sentinel') || !chance(game.rng, 20)) continue;
      const options = DIRECTIONS.filter((dir) => mayWalk(game, mob, dir));
      if (options.length) walkMob(game, mob, options[between(game.rng, 0, options.length - 1)]!);
    }
  }
}

/** The first step of the shortest way a creature can walk from where it is to `dest`, inside its area. Null when there is none. */
function stepTo(game: Game, mob: Mob, dest: Room): Direction | null {
  const { rooms } = game.world;
  const first = new Map<Room, Direction | null>([[mob.room, null]]);
  const queue = [mob.room];
  for (const room of queue) {
    if (room === dest) return first.get(room) ?? null;
    for (const dir of DIRECTIONS) {
      const exit = room.exits[dir];
      const to = exit && !exit.closed && !exit.hidden ? rooms.get(exit.to) : undefined;
      if (!to || first.has(to) || to.areaId !== mob.areaId || to.def.safe || to.def.inn) continue;
      first.set(to, first.get(room) ?? dir);
      queue.push(to);
    }
  }
  return null;
}

/**
 * Creatures go after who ran from them, a room at a time, and attack again when they get there. They stop at the edge of
 * their area, at a shut door and where nobody fights, or when they tire of it; and then those that do not wander go home.
 */
export function hunt(game: Game): void {
  const { world } = game;
  for (const room of [...world.rooms.values()]) {
    for (const mob of [...room.mobs]) {
      if (mob.fighting || mob.asleep || mob.hp <= 0) continue;
      if (mob.dazed > 0) {
        mob.dazed--;
        continue;
      }
      const prey = mob.hunting;
      if (!prey) {
        const away = mob.strayed && mob.room !== mob.home;
        const back = away ? stepTo(game, mob, mob.home) : null;
        if (back) walkMob(game, mob, back);
        else mob.strayed = false;
        continue;
      }
      if (prey.gone || prey.hp <= 0 || hasFlag(prey, 'hidden') || mob.huntSteps <= 0) {
        mob.hunting = null;
        continue;
      }
      if (prey.room === mob.room) {
        mob.hunting = null;
        prey.line('bad', `${mob.Name} alcança você!`);
        world.toRoom(mob.room, 'mob', `${mob.Name} alcança ${prey.name}!`, [prey]);
        startFight(game, mob, prey);
        continue;
      }
      const dir = stepTo(game, mob, prey.room);
      if (!dir) {
        mob.hunting = null;
        continue;
      }
      mob.huntSteps--;
      mob.strayed = !mob.has('wander');
      walkMob(game, mob, dir, 'sai farejando', 'chega no rastro de alguém, vindo');
    }
  }
}
