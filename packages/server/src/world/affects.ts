import type { AffectFlag, ItemMod } from '../data/schema';

/** A temporary effect on a character or creature: a blessing, a poison, a spell of sleep. */
export interface Affect {
  /** The skill it came from. A second dose of the same skill replaces the first. */
  id: string;
  /** As EFEITOS shows it. */
  name: string;
  /** Ticks left. */
  ticks: number;
  mods?: Partial<Record<ItemMod, number>>;
  flags?: AffectFlag[];
  /** Percentage taken off every blow received. */
  absorb?: number;
  /** Health lost each tick. */
  dot?: number;
  /** Character id of whoever caused it, so that a creature dying of poison still counts as a kill. */
  by?: string;
  wearOff?: string;
}

interface Affected {
  affects: Affect[];
}

export function hasFlag(b: Affected, flag: AffectFlag): boolean {
  return b.affects.some((a) => a.flags?.includes(flag));
}

/** Sum of a bonus over every effect, rounded: half points from level scaling add up before they count. */
export function affectMod(b: Affected, name: ItemMod): number {
  let total = 0;
  for (const a of b.affects) total += a.mods?.[name] ?? 0;
  return Math.round(total);
}

/** The strongest protection in force, as a percentage. */
export function absorbOf(b: Affected): number {
  let best = 0;
  for (const a of b.affects) best = Math.max(best, a.absorb ?? 0);
  return best;
}
