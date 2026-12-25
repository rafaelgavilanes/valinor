import { SUBJECTS, WEAPON_TYPES, type Attrs, type ClassDef, type CreatureKind, type MobDef, type ObjectDef, type SkillDef, type Subject, type Tables, type WeaponType } from '../data/schema';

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
 * What a kill is worth to someone of `level`: a stronger creature pays 10% more per level, up to 50%;
 * a weaker one 15% less per level, and nothing from eight levels down.
 */
export function killXp(base: number, level: number, mobLevel: number): number {
  const diff = mobLevel - level;
  const factor = diff >= 0 ? 1 + Math.min(0.5, diff * 0.1) : Math.max(0, 1 + diff * 0.15);
  return diff <= -8 ? 0 : Math.round(base * factor);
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

/** Attribute bonus: (value - 10) / 2, rounded down. */
export function attrBonus(value: number): number {
  return Math.floor((value - 10) / 2);
}

/** Chance to land a blow, in percent. */
export function hitChance(tables: Tables, attack: number, defense: number): number {
  const { baseHit, hitPerPoint, minHit, maxHit } = tables.combat;
  return Math.max(minHit, Math.min(maxHit, baseHit + hitPerPoint * (attack - defense)));
}

/** A character's attack before equipment: level by the class factor, plus strength, or dexterity with a piercing weapon. */
export function playerAttack(cls: ClassDef | undefined, level: number, attrs: Attrs, piercing: boolean): number {
  return Math.floor(level * (cls?.attackFactor ?? 0.5)) + attrBonus(piercing ? attrs.dex : attrs.str);
}

export function carryLimit(tables: Tables, str: number): number {
  return tables.carry.base + tables.carry.perStr * str;
}

/** From which share of the victim's health on a blow climbs to the next word. */
const BLOW_STEPS = [0.04, 0.08, 0.14, 0.22, 0.3, 0.4] as const;

/** How hard a blow landed, from 0 (a scratch) to 6 (close to half a life), by the share of the victim's health it took. */
export function blowTier(damage: number, victimMaxHp: number): number {
  const share = damage / Math.max(1, victimMaxHp);
  return BLOW_STEPS.filter((s) => share >= s).length;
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

/** The attack a proficiency adds or takes away, from how well the family is known (0 to 100). Only a family never learned takes any. */
export function proficiencyBonus(tables: Tables, known: number): number {
  const { step, base, max } = tables.weapons;
  return known <= 0 ? base : Math.max(0, Math.min(max, Math.floor(known / step) + base));
}

/** Which of the three things to learn a skill is: the handling of a weapon, a spell, or a skill used by name (the passive ones with them). */
export function subjectOf(def: SkillDef): Subject {
  return def.weapon ? 'weapon' : def.craft ? 'craft' : def.kind === 'spell' ? 'spell' : 'skill';
}

/** A reference written in an area's file, as the global key of the thing: "id" is of that area, "área:id" of another. */
export function refKey(areaId: string, ref: string): string {
  return ref.includes(':') ? ref : `${areaId}:${ref}`;
}

/** What a lesson costs: practices by how advanced the thing is, and gold by its level. A master who teaches for free charges no gold. */
export function lessonCost(tables: Tables, level: number, free = false): { sessions: number; gold: number } {
  const t = tables.practice;
  return { sessions: 1 + Math.floor(level / t.sessionsEvery), gold: free ? 0 : level * t.goldPerLevel };
}

/** How well a thing is known right after the lesson: the quicker the mind, the further ahead it starts. */
export function learnAt(tables: Tables, int: number): number {
  const { startMin, startMax, intMin, intMax } = tables.practice;
  const share = Math.max(0, Math.min(1, (int - intMin) / (intMax - intMin)));
  return Math.round(startMin + (startMax - startMin) * share);
}

/** How far below what is already known a try may fall and still teach something. A quick mind has more room. */
function slackOf(tables: Tables, int: number): number {
  return tables.practice.slack + 2 * Math.max(0, attrBonus(int));
}

/** The chance in percent of one use teaching anything at all. The less there is left to learn, the rarer it gets. */
export function learnOdds(tables: Tables, known: number, int: number): number {
  return Math.max(0, Math.min(100, 100 - known + slackOf(tables, int)));
}

/** The points one use teaches. Getting it wrong is worth one at most; getting it right may be worth `right`. */
export function lessonOfUse(tables: Tables, rng: Rng, known: number, int: number, success: boolean): number {
  // One roll decides both: the best rolls teach the most.
  const luck = rng() * 100;
  if (luck >= learnOdds(tables, known, int)) return 0;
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
