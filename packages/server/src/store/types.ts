import type { Prefs } from '@aurinor/shared';
import type { Attrs } from '../data/schema';
import type { Affect } from '../world/affects';
import type { EquipPos, SavedItem } from '../world/item';

export type Role = 'player' | 'admin';

export interface Account {
  id: string;
  role: Role;
  banned: boolean;
}

export type Position = 'standing' | 'sitting' | 'resting' | 'sleeping' | 'fighting' | 'fainted';

/** Everything about a character that lives in the `data` jsonb column. Bump `schemaVersion` when the shape changes. */
/** What a character left behind when it died, until somebody fetches it or it falls apart. */
export interface SavedCorpse {
  id: string;
  roomId: string;
  /** When it falls apart, as a timestamp. */
  expiresAt: number;
  gold: number;
  items: SavedItem[];
}

/** A contract of the guard: so many kills of one creature, for a pay agreed beforehand. */
export interface Contract {
  /** Creature key ("area:id"). */
  mob: string;
  need: number;
  n: number;
  gold: number;
  xp: number;
}

export interface CharData {
  schemaVersion: 7;
  /** Absent in characters created before the question existed: read as 'm'. */
  gender?: 'm' | 'f';
  attrs: Attrs;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  move: number;
  maxMove: number;
  xp: number;
  gold: number;
  bank: number;
  practices: number;
  skills: Record<string, number>;
  roomId: string;
  position: Position;
  aliases: Record<string, string>;
  prompt: string | null;
  visited: string[];
  createdAt: string;
  playedSeconds: number;
  inventory: SavedItem[];
  equipment: Partial<Record<EquipPos, SavedItem>>;
  /** Ticks of food and of water left. */
  hunger: number;
  thirst: number;
  /** Health below which the character runs from a fight by itself. 0 turns it off. */
  wimpy: number;
  /** Ticks of rented room left. */
  inn: number;
  corpses: SavedCorpse[];
  kills: number;
  deaths: number;
  /** The room chosen to wake in after dying (ABRIGO). Absent: the temple. */
  home?: string;
  /** Temporary effects in force, with the ticks each has left. */
  affects: Affect[];
  /** Quests taken, by quest key ("area:id"). */
  quests: Record<string, QuestState>;
  /** False when the character only joins a companion's fight on command. Absent reads as true. */
  autoAssist?: boolean;
  /** What CONFIG turned on or off. What is absent reads as the standard of each setting. */
  config?: { gold?: boolean; loot?: boolean; brief?: boolean; damage?: boolean; tips?: boolean };
  /** State of the mind, from -100 (exhausted) to 100 (delirious). Best at 0. See engine/mind.ts. */
  mind: number;
  /** The creatures it killed lately, newest first, with how many of each. See engine/prey.ts. */
  prey?: Array<[key: string, times: number]>;
  /** Attribute points still to spend with MELHORAR: from the time when levels gave them. */
  attrPoints?: number;
  /** Renown: contracts fulfilled and bosses brought down. */
  renown?: number;
  /** The prizes of the world this character already found: each is found a single time. */
  found?: string[];
  /** What the character keeps in its chest at the bank, safe from death. */
  vault?: SavedItem[];
  /** The animal that walks with the character: which kind, and the name it was given. */
  pet?: { kind: string; name: string };
  /** The contract of the guard under way. */
  contract?: Contract;
  /** What goes beside the name in QUEM, and what others read on a look. */
  title?: string;
  desc?: string;
  /** How the player likes the screen: chosen buttons, sound. Absent until the player changes something. */
  prefs?: Prefs;
}

export interface QuestState {
  /** Index of the step the character is at. */
  step: number;
  /** Count of the current step: creatures killed so far. */
  n: number;
  /** Kills of creatures that a later step asks for, by creature key, kept until that step comes. */
  ahead?: Record<string, number>;
  done?: boolean;
}

export interface CharSummary {
  id: string;
  name: string;
  race: string;
  cls: string;
  level: number;
  gender?: 'm' | 'f';
}

export interface CharRecord extends CharSummary {
  accountId: string;
  data: CharData;
}

export class NameTakenError extends Error {
  constructor() {
    super('name taken');
  }
}

/** Persistence boundary. Production uses Supabase; development, tests and the simulation use a local file. */
export interface Store {
  getAccount(id: string): Promise<Account | null>;
  createAccount(id: string, role: Role): Promise<Account>;
  setRole(id: string, role: Role): Promise<void>;
  touchAccount(id: string): Promise<void>;
  isInvited(email: string): Promise<boolean>;
  addInvite(email: string, byAccountId: string): Promise<void>;
  listCharacters(accountId: string): Promise<CharSummary[]>;
  loadCharacter(id: string): Promise<CharRecord | null>;
  isNameTaken(name: string): Promise<boolean>;
  /** Throws NameTakenError when another character already has the name. */
  createCharacter(rec: Omit<CharRecord, 'id'>): Promise<CharRecord>;
  saveCharacter(rec: CharRecord): Promise<void>;
  /** Takes a character out of its account for good and frees its name. False when it is not of that account. */
  deleteCharacter(id: string, accountId: string): Promise<boolean>;
  logAdmin(accountId: string, character: string, command: string): Promise<void>;
  close(): Promise<void>;
}
