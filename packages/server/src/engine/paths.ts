import type { Direction } from '@aurinor/shared';
import type { Game } from '../game';
import type { Room } from '../world/world';

/** The shortest way from `from` to the nearest room that passes the test, as the directions to walk. Doors count as ways. */
export function routeTo(game: Game, from: Room, wanted: (room: Room) => boolean): Direction[] | null {
  if (wanted(from)) return [];
  const came = new Map<string, { prev: string; dir: Direction }>();
  const seen = new Set([from.id]);
  let queue = [from];
  while (queue.length) {
    const next: Room[] = [];
    for (const room of queue) {
      for (const [dir, exit] of Object.entries(room.exits) as Array<[Direction, { to: string; hidden?: boolean }]>) {
        // A hidden way is for whoever finds it: no advice walks through one.
        const to = exit.hidden ? undefined : game.world.rooms.get(exit.to);
        if (!to || seen.has(to.id)) continue;
        seen.add(to.id);
        came.set(to.id, { prev: room.id, dir });
        if (wanted(to)) {
          const path: Direction[] = [];
          for (let at = to.id; at !== from.id; at = came.get(at)!.prev) path.unshift(came.get(at)!.dir);
          return path;
        }
        next.push(to);
      }
    }
    queue = next;
  }
  return null;
}
