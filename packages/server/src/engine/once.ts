import type { Game } from '../game';
import type { Item } from '../world/item';
import type { Player } from '../world/player';
import type { Room } from '../world/world';
import { active } from './quests';

/**
 * Prizes that the world puts back at every reset (what a reset leaves on a floor with `once`, and
 * everything buried) are found a single time by each character. Without this, whoever took the prize
 * would only have to wait for the next reset, take it again and sell it, for as long as it paid.
 *
 * The world still puts the prize back, for the next character to arrive. To the one who already found
 * it, it is simply not there: not in the room, not under the ground.
 */
export function hasFound(game: Game, p: Player, item: Item): boolean {
  if (item.once === undefined || !p.data.found?.includes(item.once)) return false;
  // A quest under way that asks for this very object lets it be found again: whoever lost or sold it is not stuck.
  return !active(game, p).some(({ step }) => step.goal.kind === 'deliver' && step.goal.object === item.key && p.inventory.filter((i) => i.key === item.key).length < step.goal.count);
}

/** The prize is now in the character's hands: it becomes an ordinary object, and the character will not see another. */
export function markFound(p: Player, item: Item): void {
  if (item.once === undefined) return;
  p.data.found ??= [];
  if (!p.data.found.includes(item.once)) p.data.found.push(item.once);
  delete item.once;
  p.dirty = true;
}

/** What lies on the floor of a room, as far as this character is concerned. */
export function floorFor(game: Game, p: Player, room: Room): Item[] {
  return room.items.filter((i) => !hasFound(game, p, i));
}
