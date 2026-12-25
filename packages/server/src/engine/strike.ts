import type { Attr, CreatureKind, GameData } from '../data/schema';
import type { Game } from '../game';
import { isPlayer, type Being } from '../world/being';
import { attrBonus, chance, kindOf } from './rules';

/** Each kind of creature, as it reads after "contra". */
export const KIND_NAME: Record<CreatureKind, string> = { animal: 'animais', goblin: 'goblins', people: 'gente', undead: 'mortos-vivos', monster: 'monstros' };

/** One creature of the kind: "É um animal." */
export const KIND_ONE: Record<CreatureKind, string> = { animal: 'um animal', goblin: 'um goblin', people: 'gente', undead: 'um morto-vivo', monster: 'um monstro' };

/** How much more damage, in percent, a race and a class deal to each kind of creature they fight best. */
export function foesOf(data: GameData, race: string, cls: string): Map<CreatureKind, number> {
  const out = new Map<CreatureKind, number>();
  for (const foe of [data.races[race]?.foe, data.classes[cls]?.foe]) if (foe) out.set(foe, (out.get(foe) ?? 0) + data.tables.foeBonus);
  return out;
}

/** The same for one creature: zero when it is nobody's favourite. */
export function foeEdge(game: Game, a: Being, v: Being): number {
  if (!isPlayer(a) || isPlayer(v)) return 0;
  const kind = kindOf(v.def);
  return kind ? (foesOf(game.data, a.rec.race, a.rec.cls).get(kind) ?? 0) : 0;
}

/** The chance in percent of a critical hit. A blow goes by dexterity, a spell by the attribute behind it. */
export function critChance(game: Game, b: Being, attr: Attr = 'dex'): number {
  const { base, perBonus, mob } = game.data.tables.crit;
  if (!isPlayer(b)) return mob;
  return base + (game.data.classes[b.rec.cls]?.crit ?? 0) + perBonus * Math.max(0, attrBonus(b.attr(attr)));
}

/** What the damage of a hit becomes, after the edge against the kind of creature and the luck of a critical hit. */
export function strike(game: Game, a: Being, v: Being, damage: number, attr?: Attr): { amount: number; crit: boolean } {
  const edge = foeEdge(game, a, v);
  // The edge is always felt, even by whoever still hits for three or four.
  const sharp = edge > 0 ? damage + Math.max(1, (damage * edge) / 100) : damage;
  const crit = chance(game.rng, critChance(game, a, attr));
  return { amount: Math.max(1, Math.round(crit ? sharp * game.data.tables.crit.times : sharp)), crit };
}
