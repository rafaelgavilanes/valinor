import type { Tables } from '../data/schema';
import type { Mob } from '../world/mob';
import type { Player } from '../world/player';

export type Standing = 'good' | 'evil' | 'neutral';

export const STANDING_NAME: Record<Standing, string> = { good: 'bom', evil: 'mau', neutral: 'neutro' };

export function standing(tables: Tables, align: number): Standing {
  if (align >= tables.alignment.good) return 'good';
  if (align <= tables.alignment.evil) return 'evil';
  return 'neutral';
}

/** A creature whose death pulls its killer towards good. */
export function isEvil(tables: Tables, mob: Mob): boolean {
  return mob.def.align <= tables.alignment.creature;
}

/** What being good adds to the attack of `p` against this creature. */
export function smite(tables: Tables, p: Player, mob: Mob): number {
  return standing(tables, p.data.align) === 'good' && isEvil(tables, mob) ? tables.alignment.smite : 0;
}

/** What each standing is worth, in the words of the sheet. */
export function standingEffect(tables: Tables, s: Standing): string {
  const a = tables.alignment;
  if (s === 'good') return `ataque +${a.smite} contra criatura má; o templo cobra ${Math.round(a.templeGood * 100)}%`;
  if (s === 'evil') return `o templo cobra ${a.templeEvil} vezes o preço`;
  return `bom a partir de ${a.good}`;
}

/** Moves the alignment of `p` and tells when it crosses a line. */
export function shiftAlign(tables: Tables, p: Player, by: number): void {
  if (!by) return;
  const before = standing(tables, p.data.align);
  p.data.align = Math.max(-1000, Math.min(1000, p.data.align + by));
  p.dirty = true;
  const after = standing(tables, p.data.align);
  if (after === before) return;
  if (after === 'good') p.line('good', `O vale passa a ver você como gente de bem: ${standingEffect(tables, after)}.`);
  else if (after === 'evil') p.line('bad', `O vale passa a ver você como gente má: ${standingEffect(tables, after)}.`);
  else p.line('system', 'O vale volta a ver você como neutro.');
}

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
