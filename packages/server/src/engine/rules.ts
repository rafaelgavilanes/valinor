import type { Tables } from '../data/schema';

/** Experience needed to go from `level` to `level + 1`. */
export function xpToNext(tables: Tables, level: number): number {
  const { cubic, square, linear } = tables.xpToNext;
  return cubic * level ** 3 + square * level ** 2 + linear * level;
}

/** Experience a creature of the given level is worth, before level-difference and group adjustments. */
export function mobXp(tables: Tables, level: number): number {
  const { base, linear, square } = tables.mobXp;
  return base + linear * level + square * level ** 2;
}

/** Attribute bonus: (value - 10) / 2, rounded down. */
export function attrBonus(value: number): number {
  return Math.floor((value - 10) / 2);
}
