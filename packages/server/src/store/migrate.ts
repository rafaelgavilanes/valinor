import type { GameData, Tables } from '../data/schema';
import { capOf, learnAt, masterLimit, weaponTypeOf } from '../engine/rules';
import type { SavedItem } from '../world/item';
import type { CharData } from './types';

/** What a new character of the given class carries. */
export function starterKit(tables: Tables, cls: string): SavedItem[] {
  const { all, byClass } = tables.creation.kit;
  return [...all, ...(byClass[cls] ?? [])].map((key) => ({ key }));
}

/** The proficiencies a class trains, by the id of the skill, with the family each one is. */
function weaponSkills(skills: GameData['skills'], cls: string): Array<{ id: string; type: string; level: number }> {
  return Object.entries(skills).flatMap(([id, def]) => (def.weapon && def.classes[cls] !== undefined ? [{ id, type: def.weapon, level: def.classes[cls]! }] : []));
}

/** What a new character already knows: the handling of the weapon it is born with, as far as one practice goes. */
export function starterSkills(data: GameData, cls: string, int: number): Record<string, number> {
  const known: Record<string, number> = {};
  for (const { key } of starterKit(data.tables, cls)) {
    const [area, id] = key.split(':');
    const def = data.areas.find((a) => a.id === area)?.objects[id ?? ''];
    const type = def ? weaponTypeOf(def) : null;
    const skill = weaponSkills(data.skills, cls).find((s) => s.type === type && s.level <= 1);
    if (skill) known[skill.id] = learnAt(data.tables, int, 0, masterLimit(data.tables, data.skills[skill.id]!, cls));
  }
  return known;
}

/** Brings a character saved by an older version of the game up to the current shape. */
export function upgradeCharData(data: CharData, tables: Tables, cls: string, skills: GameData['skills'] = {}, level = 1): CharData {
  const old = data as Omit<Partial<CharData>, 'schemaVersion'> & { schemaVersion: number };
  if (old.schemaVersion < 2) {
    // Version 1 (M1 and M2) knew nothing of objects, hunger or death.
    old.inventory = starterKit(tables, cls);
    old.equipment = {};
    old.hunger = tables.needs.max;
    old.thirst = tables.needs.max;
    old.wimpy = 0;
    old.inn = 0;
    old.corpses = [];
    old.kills = 0;
    old.deaths = 0;
    old.schemaVersion = 2;
  }
  if (old.schemaVersion < 3) {
    // Version 2 (M3) had no skills to learn: the practices a new character starts with were never handed out.
    old.affects = [];
    old.skills ??= {};
    old.practices = (old.practices ?? 0) + tables.creation.startPractices;
    old.schemaVersion = 3;
  }
  if (old.schemaVersion < 4) {
    // Version 3 (M4) had no quests.
    old.quests = {};
    old.schemaVersion = 4;
  }
  if (old.schemaVersion < 5) {
    // Version 4 had no proficiency with weapons. Whoever was already out there fought with whatever came to hand: every family of the class starts as well known as a first lesson can leave it.
    old.skills ??= {};
    for (const { id } of weaponSkills(skills, cls)) old.skills[id] = Math.max(old.skills[id] ?? 0, 50);
    old.schemaVersion = 5;
  }
  if (old.schemaVersion < 6) {
    // Version 5 had no attribute points: whoever already climbed receives the ones of the levels behind.
    old.attrPoints = (old.attrPoints ?? 0) + Math.floor(level / 3);
    old.schemaVersion = 6;
  }
  if (old.schemaVersion < 7) {
    // Version 6 had alignment and fighting styles, a longer hunger, and no cap by class: what was learned stays, up to the cap.
    const gone = old as { align?: unknown; style?: unknown };
    delete gone.align;
    delete gone.style;
    old.mind = 0;
    old.hunger = Math.max(0, Math.min(tables.needs.max, old.hunger ?? tables.needs.max));
    old.thirst = Math.max(0, Math.min(tables.needs.max, old.thirst ?? tables.needs.max));
    old.skills ??= {};
    for (const [id, known] of Object.entries(old.skills)) {
      const def = skills[id];
      if (def) old.skills[id] = Math.min(known, capOf(tables, def, cls));
    }
    old.schemaVersion = 7;
  }
  return data;
}
