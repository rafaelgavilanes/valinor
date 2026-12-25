import type { Game } from '../game';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';
import { kindOf } from './rules';

/**
 * What a character remembers of the creatures it kills, newest first. Hunting the same one again and again teaches less each
 * time, and makes it easier to hit. The memory is short: other creatures push the old ones out, and time wears it down.
 */

/** How many different creatures a character of this level keeps in mind. */
export function preyKinds(level: number): number {
  return Math.max(2, Math.min(25, Math.floor((level + 3) / 2)));
}

export function timesKilled(p: Player, key: string): number {
  return p.data.prey?.find(([k]) => k === key)?.[1] ?? 0;
}

export function rememberKill(game: Game, p: Player, key: string): void {
  const times = Math.min(game.data.tables.repeat.limit, timesKilled(p, key) + 1);
  p.data.prey = [[key, times] as [string, number], ...(p.data.prey ?? []).filter(([k]) => k !== key)].slice(0, preyKinds(p.level));
  p.dirty = true;
}

/** Every few minutes each memory loses one kill. */
export function fadePrey(p: Player): void {
  if (!p.data.prey?.length) return;
  p.data.prey = p.data.prey.map(([k, n]) => [k, n - 1] as [string, number]).filter(([, n]) => n > 0);
  p.dirty = true;
}

/** Points of the die that knowing a creature is worth to who is brighter than it. */
export function preyEdge(game: Game, p: Player, mob: Mob): number {
  const { mobInt, repeat } = game.data.tables;
  const kind = kindOf(mob.def);
  const edge = kind ? p.attr('int') - (mobInt[kind] ?? 10) : 0;
  return edge > 0 ? Math.floor((edge * timesKilled(p, mob.key)) / repeat.ease) : 0;
}
