import type { Direction } from '@aurinor/shared';
import { exitTarget } from '../data/refs';
import type { AreaDef } from '../data/schema';

export interface Cell {
  x: number;
  y: number;
  z: number;
}

const STEP: Record<Direction, [number, number, number]> = {
  north: [0, -1, 0],
  south: [0, 1, 0],
  east: [1, 0, 0],
  west: [-1, 0, 0],
  up: [0, 0, 1],
  down: [0, 0, -1],
};

export interface AreaLayout {
  /** Grid position of each room of the area, by local room id. */
  cells: Map<string, Cell>;
  /** Pairs of rooms that landed on the same cell: the minimap would draw one over the other. */
  overlaps: Array<[string, string]>;
}

/**
 * Places the rooms of an area on a grid by walking its exits from the first room:
 * north is one cell up, east one cell right, up and down change floor.
 * Rooms not reachable inside the area start their own island further east.
 */
export function layoutArea(area: AreaDef): AreaLayout {
  const cells = new Map<string, Cell>();
  const taken = new Map<string, string>();
  const overlaps: Array<[string, string]> = [];
  let islandX = 0;

  const put = (id: string, cell: Cell): void => {
    cells.set(id, cell);
    const key = `${cell.x},${cell.y},${cell.z}`;
    const other = taken.get(key);
    if (other) overlaps.push([other, id]);
    else taken.set(key, id);
  };

  for (const start of Object.keys(area.rooms)) {
    if (cells.has(start)) continue;
    put(start, { x: islandX, y: 0, z: 0 });
    const queue = [start];
    while (queue.length) {
      const id = queue.shift()!;
      const at = cells.get(id)!;
      for (const [dir, step] of Object.entries(STEP) as Array<[Direction, [number, number, number]]>) {
        const target = exitTarget(area.rooms[id]!.exits[dir]);
        // Exits to other areas are not part of this map.
        if (!target || target.includes(':') || !area.rooms[target] || cells.has(target)) continue;
        put(target, { x: at.x + step[0], y: at.y + step[1], z: at.z + step[2] });
        queue.push(target);
      }
    }
    islandX = Math.max(...[...cells.values()].map((c) => c.x)) + 3;
  }
  return { cells, overlaps };
}
