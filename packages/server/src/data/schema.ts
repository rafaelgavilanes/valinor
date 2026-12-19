import { DIRECTIONS, SCENE_KINDS } from '@aurinor/shared';
import { z } from 'zod';

const slug = z.string().regex(/^[a-z][a-z0-9-]*$/, 'use letras minúsculas, números e hífen');
const dir = z.enum(DIRECTIONS);

export const ATTRS = ['str', 'int', 'wis', 'dex', 'con'] as const;
export type Attr = (typeof ATTRS)[number];
export type Attrs = Record<Attr, number>;
const attr = z.enum(ATTRS);

export const sceneSchema = z
  .object({
    kind: z.enum(SCENE_KINDS),
    seed: z.number().int().optional(),
    paths: z.array(dir).optional(),
    props: z
      .array(
        z
          .object({
            piece: z.string(),
            at: z.tuple([z.number(), z.number()]),
            scale: z.number().positive().optional(),
            rot: z.number().optional(),
            color: z.string().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

const exitSchema = z.union([
  z.string(),
  z.object({ to: z.string(), door: z.boolean().optional(), locked: z.boolean().optional(), key: z.string().optional() }).strict(),
]);

const roomSchema = z
  .object({
    name: z.string().min(1),
    desc: z.string().min(1),
    exits: z.partialRecord(dir, exitSchema).default({}),
    scene: sceneSchema.optional(),
    dark: z.boolean().default(false),
    safe: z.boolean().default(false),
  })
  .strict();

export const areaSchema = z
  .object({
    id: slug,
    name: z.string().min(1),
    levels: z.tuple([z.number().int(), z.number().int()]),
    reset: z.object({ everyTicks: z.number().int().positive() }).strict().optional(),
    rooms: z.record(slug, roomSchema),
    // Filled in by later milestones. Declared so that area files can already carry them.
    mobs: z.record(slug, z.unknown()).default({}),
    objects: z.record(slug, z.unknown()).default({}),
    resets: z.array(z.unknown()).default([]),
    shops: z.array(z.unknown()).default([]),
    quests: z.array(z.unknown()).default([]),
  })
  .strict();
export type AreaDef = z.infer<typeof areaSchema>;
export type RoomDef = z.infer<typeof roomSchema>;

const raceSchema = z
  .object({
    name: z.string(),
    plural: z.string(),
    desc: z.string(),
    mods: z.partialRecord(attr, z.number().int()).default({}),
    extraPoints: z.number().int().default(0),
    perk: z.string(),
  })
  .strict();
export type RaceDef = z.infer<typeof raceSchema>;
export const racesSchema = z.record(slug, raceSchema);

const range = z.tuple([z.number().int(), z.number().int()]);
const classSchema = z
  .object({
    name: z.string(),
    role: z.string(),
    desc: z.string(),
    primary: attr,
    hp: range,
    mana: range,
    attackFactor: z.number().positive(),
    guild: z.string(),
    /** Suggested split of the creation points, offered as a one-tap choice. */
    suggested: z.partialRecord(attr, z.number().int().nonnegative()),
  })
  .strict();
export type ClassDef = z.infer<typeof classSchema>;
export const classesSchema = z.record(slug, classSchema);

export const tablesSchema = z
  .object({
    levelCap: z.number().int().positive(),
    maxLevel: z.number().int().positive(),
    creation: z
      .object({
        baseAttribute: z.number().int(),
        points: z.number().int(),
        maxBeforeRace: z.number().int(),
        minAttribute: z.number().int(),
        startHp: z.number().int(),
        startMana: z.number().int(),
        startMove: z.number().int(),
        startGold: z.number().int(),
        startRoom: z.string(),
      })
      .strict(),
    charactersPerAccount: z.number().int().positive(),
    xpToNext: z.object({ cubic: z.number(), square: z.number(), linear: z.number() }).strict(),
    mobXp: z.object({ base: z.number(), linear: z.number(), square: z.number() }).strict(),
  })
  .strict();
export type Tables = z.infer<typeof tablesSchema>;

const helpTopicSchema = z
  .object({
    id: slug,
    title: z.string(),
    /** Commands this topic documents. Every command must appear in exactly one topic. */
    commands: z.array(z.string()).default([]),
    admin: z.boolean().default(false),
    text: z.string().min(1),
  })
  .strict();
export type HelpTopic = z.infer<typeof helpTopicSchema>;
export const helpSchema = z.array(helpTopicSchema);

export interface GameData {
  races: Record<string, RaceDef>;
  classes: Record<string, ClassDef>;
  tables: Tables;
  help: HelpTopic[];
  areas: AreaDef[];
}
