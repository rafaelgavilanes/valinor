import { SUBJECTS, WEAPON_TYPES, type ClassDef, type CreatureKind, type DamageKind, type MobDef, type ObjectDef, type SkillDef, type Subject, type Tables, type WeaponType } from '../data/schema';

/** A source of numbers in [0, 1). The game uses Math.random; tests and the simulator pass their own. */
export type Rng = () => number;

/** Whole number from `min` to `max`, both included. */
export function between(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function roll(rng: Rng, count: number, sides: number): number {
  let total = 0;
  for (let i = 0; i < count; i++) total += between(rng, 1, sides);
  return total;
}

export function chance(rng: Rng, percent: number): boolean {
  return rng() * 100 < percent;
}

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

/**
 * What a creature's level does to its worth for someone of `level`: a stronger one pays 10% more per level, up to 50%;
 * a weaker one 15% less per level, and nothing from eight levels down.
 */
export function killFactor(level: number, mobLevel: number): number {
  const diff = mobLevel - level;
  if (diff <= -8) return 0;
  return diff >= 0 ? 1 + Math.min(0.5, diff * 0.1) : Math.max(0, 1 + diff * 0.15);
}

export function killXp(base: number, level: number, mobLevel: number): number {
  return Math.round(base * killFactor(level, mobLevel));
}

export function mobHp(tables: Tables, level: number): number {
  const { base, linear, square } = tables.mobHp;
  return Math.floor(base + linear * level + square * level ** 2);
}

/** Damage dice of a creature of the given level, as [count, sides, bonus]. */
export function mobDamage(tables: Tables, level: number): [number, number, number] {
  const { sides, sidesPerLevel, bonusPerLevel } = tables.mobDamage;
  return [1, Math.max(2, Math.round(sides + sidesPerLevel * level)), Math.floor(bonusPerLevel * level)];
}

/** Attack a creature of the given level is born with, when its area file does not say. */
export function mobAttack(tables: Tables, level: number): number {
  return Math.round(tables.mobAttack.base + tables.mobAttack.perLevel * level);
}

/** Defense a creature of the given level is born with, when its area file does not say. */
export function mobDefense(level: number): number {
  return level + 2;
}

/** What a value of an attribute gives, in one of the columns of `attributes`. */
export function attrGives(tables: Tables, column: keyof Tables['attributes'], value: number): number {
  return tables.attributes[column][Math.max(0, Math.min(25, Math.floor(value)))]!;
}

/** The least the die of 20, from 0 to 19, has to show for a blow to land. A 0 always misses and a 19 always lands. */
export function hitNeeds(tables: Tables, attack: number, defense: number): number {
  return Math.max(1, Math.min(19, Math.round(10 + defense / tables.combat.armorStep - attack)));
}

/** Chance to land a blow, in percent. */
export function hitChance(tables: Tables, attack: number, defense: number): number {
  return (20 - hitNeeds(tables, attack, defense)) * 5;
}

/** Points of the die a class has from training alone, at a level. */
export function classAttack(cls: ClassDef | undefined, level: number): number {
  const [from, to] = cls?.aim ?? [18, 10];
  return 20 - (from + (level * (to - from)) / 32);
}

export function carryLimit(tables: Tables, str: number): number {
  return tables.carry.base + tables.carry.perStr * str;
}

/** What the movement of a step or of a round is multiplied by, for who carries `load` of `limit`. */
export function loadFactor(tables: Tables, load: number, limit: number): number {
  return tables.carry.steps.find(([share]) => load >= limit * share)?.[1] ?? 1;
}

/**
 * Which of the 24 words says how hard a blow landed, from 0 (nothing) to 23, by the share of the victim's whole life it took.
 * The same blow sounds a little worse on who is already hurt.
 */
export function blowWord(damage: number, hp: number, maxHp: number): number {
  const top = Math.max(1, maxHp);
  const share = (damage * 1000) / top + (50 - (Math.max(0, hp) * 50) / top);
  if (damage <= 0) return 0;
  if (share <= 100) return Math.max(1, Math.min(11, 1 + Math.floor(share / 10)));
  if (share <= 200) return 11 + Math.floor((share - 100) / 20);
  if (share <= 900) return 16 + Math.floor((share - 200) / 100);
  return 23;
}

/** How someone looks, by the health left. */
export function conditionText(hp: number, maxHp: number): string {
  const share = hp / Math.max(1, maxHp);
  if (share >= 1) return 'em plena forma';
  if (share >= 0.75) return 'com alguns arranhões';
  if (share >= 0.5) return 'com ferimentos';
  if (share >= 0.25) return 'sangrando muito';
  return 'quase morrendo';
}

/** The family a weapon belongs to, which is the proficiency that counts when it is in the hand. Null for what is no weapon. */
export function weaponTypeOf(def: ObjectDef): WeaponType | null {
  if (!def.weapon) return null;
  return def.weapon.type ?? WEAPON_TYPES.find((t) => t === def.held) ?? null;
}

/** The points of the die a proficiency adds or takes away, from how well the family is known. Nobody pays for it before level `from`. */
export function proficiencyBonus(tables: Tables, known: number, level: number): number {
  const { from, center, step } = tables.weapons;
  return level < from ? 0 : Math.trunc((known - center) / step);
}

/** Which of the three things to learn a skill is: the handling of a weapon, a spell, or a skill used by name (the passive ones with them). */
export function subjectOf(def: SkillDef): Subject {
  return def.weapon ? 'weapon' : def.craft ? 'craft' : def.kind === 'spell' ? 'spell' : 'skill';
}

/** A reference written in an area's file, as the global key of the thing: "id" is of that area, "área:id" of another. */
export function refKey(areaId: string, ref: string): string {
  return ref.includes(':') ? ref : `${areaId}:${ref}`;
}

/** How far a class can ever take a skill, in percent. */
export function capOf(tables: Tables, def: SkillDef, cls: string): number {
  return def.caps[cls] ?? tables.practice.cap;
}

/** How far a master takes it, before use has to do the rest. */
export function masterLimit(tables: Tables, def: SkillDef, cls: string): number {
  return Math.floor(capOf(tables, def, cls) * tables.practice.masterShare);
}

/** How well a thing is known after one practice with a master, from `known`. */
export function learnAt(tables: Tables, int: number, known: number, limit: number): number {
  return Math.max(known, Math.min(limit, known + attrGives(tables, 'intLearn', int)));
}

/** The chance in percent of one use teaching anything at all. The less there is left to learn, the rarer it gets. */
export function learnOdds(tables: Tables, known: number): number {
  return Math.max(0, Math.min(100, 100 - known + tables.practice.slack));
}

/** The points one use teaches. Getting it wrong is worth one at most; getting it right may be worth `right`. */
export function lessonOfUse(tables: Tables, rng: Rng, known: number, success: boolean): number {
  // One roll decides both: the best rolls teach the most.
  const luck = rng() * 100;
  if (luck >= learnOdds(tables, known)) return 0;
  return success && luck < 100 - known ? tables.practice.right : 1;
}

/** What a creature is, for whoever is better against its kind. Null for what is no creature, like a training dummy. */
export function kindOf(def: MobDef): CreatureKind | null {
  if (def.flags.includes('passive') || def.flags.includes('npc')) return null;
  if (def.kind) return def.kind;
  if (def.flags.includes('undead')) return 'undead';
  switch (def.mini.body) {
    case 'humanoid':
      return 'people';
    case 'goblin':
      return 'goblin';
    case 'skeleton':
      return 'undead';
    case 'blob':
    case 'wisp':
      return 'monster';
    default:
      return 'animal';
  }
}

/** The subjects a master teaches to a class, in the order of the lists. Empty for who teaches that class nothing. */
export function subjectsTaught(mob: MobDef, cls: string): Subject[] {
  const t = mob.teaches;
  if (!t || (t.classes && !t.classes.includes(cls))) return [];
  return SUBJECTS.filter((s) => !t.subjects || t.subjects.includes(s));
}

/** What a kind of damage is multiplied by on a creature: less when it resists, more when it is weak to it. */
export function damageFactor(tables: Tables, def: MobDef, kind: DamageKind): number {
  const t = tables.damageKinds;
  const nature = kindOf(def);
  const born = nature ? t.by[nature] : undefined;
  let factor = 1;
  if (def.resist.includes(kind) || born?.resist.includes(kind)) factor *= t.resist;
  if (def.weak.includes(kind) || born?.weak.includes(kind)) factor *= t.weak;
  return factor;
}

/** The chance in percent of `level` taking only half of an attack spell cast at `by`. */
export function saveChance(tables: Tables, level: number, by: number, creature: boolean): number {
  const t = tables.saves;
  const edge = level - by - (creature && by > t.veteran ? t.veteranEdge : 0);
  return Math.max(t.min, Math.min(t.max, t.base + edge * t.perLevel));
}

/** What killing a creature is still worth to who has killed `times` of it lately, from 1 down to 0. */
export function repeatFactor(tables: Tables, times: number): number {
  const { limit, half, third } = tables.repeat;
  if (times >= limit) return 0;
  return ((limit - times) / limit) * (times > third ? 1 / 3 : times > half ? 1 / 2 : 1);
}

/** The chance in percent of whoever fell lightly mending a point, instead of losing one. */
export function wakeOdds(tables: Tables, con: number): number {
  const { odds, perCon, oddsMax } = tables.faint;
  return Math.min(oddsMax, odds + Math.max(0, con - 10) * perCon);
}
