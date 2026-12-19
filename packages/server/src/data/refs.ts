import type { Direction } from '@aurinor/shared';
import type { AreaDef } from './schema';

/** Splits "area:room" (or a bare "room" inside `areaId`) into a global room id. */
export function roomRef(areaId: string, ref: string): string {
  return ref.includes(':') ? ref : `${areaId}:${ref}`;
}

export function exitTarget(exit: AreaDef['rooms'][string]['exits'][Direction]): string | null {
  if (!exit) return null;
  return typeof exit === 'string' ? exit : exit.to;
}
