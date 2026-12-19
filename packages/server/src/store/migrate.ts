import type { Tables } from '../data/schema';
import type { SavedItem } from '../world/item';
import type { CharData } from './types';

/** What a new character of the given class carries. */
export function starterKit(tables: Tables, cls: string): SavedItem[] {
  const { all, byClass } = tables.creation.kit;
  return [...all, ...(byClass[cls] ?? [])].map((key) => ({ key }));
}

/** Brings a character saved by an older version of the game up to the current shape. */
export function upgradeCharData(data: CharData, tables: Tables, cls: string): CharData {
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
  return data;
}
