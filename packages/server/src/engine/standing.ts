import type { Tables } from '../data/schema';
import type { Player } from '../world/player';

/** The name of the step of renown `renown` stands on. */
export function renownRank(tables: Tables, renown: number): string {
  return [...tables.renown.ranks].sort((a, b) => b.at - a.at).find((r) => renown >= r.at)?.name ?? tables.renown.ranks[0]!.name;
}

export function gainRenown(tables: Tables, p: Player, by: number): void {
  if (by <= 0) return;
  const before = renownRank(tables, p.data.renown ?? 0);
  p.data.renown = (p.data.renown ?? 0) + by;
  p.dirty = true;
  const after = renownRank(tables, p.data.renown);
  p.line('good', `Renome +${by}: agora ${p.data.renown}.${after !== before ? ` Você passa a ser ${after}.` : ''}`);
}
